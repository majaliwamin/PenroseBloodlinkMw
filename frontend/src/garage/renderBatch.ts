import * as THREE from 'three';
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js';

/** Batch identical, opaque rigid meshes without changing the actual model or its picking geometry.
 * Rotor batches are parented to their own motor station so their rotation remains independent. */
export function batchRigidMeshes(root:THREE.Group, rotors:readonly THREE.Group[]) {
  const anchors=new Set<THREE.Object3D>(rotors);
  const buckets=new Map<string,{anchor:THREE.Object3D;meshes:THREE.Mesh[]}>();
  root.updateMatrixWorld(true);
  root.traverseVisible(obj=>{
    if(!(obj instanceof THREE.Mesh)||obj instanceof THREE.InstancedMesh||obj.children.length||Array.isArray(obj.material)||obj.material.transparent||obj.material.clippingPlanes?.length||obj.layers.mask!==1)return;
    // Three.js InstancedMesh does not support negative determinant matrices.
    // Mirrored counter-rotating propellers must retain their normal mesh draw.
    if(obj.matrixWorld.determinant()<=0)return;
    let anchor:THREE.Object3D=root;
    for(let parent=obj.parent;parent&&parent!==root;parent=parent.parent)if(anchors.has(parent)){anchor=parent;break;}
    const key=[anchor.id,obj.geometry.id,obj.material.id,obj.castShadow,obj.receiveShadow,obj.renderOrder].join(':');
    const bucket=buckets.get(key);
    if(bucket)bucket.meshes.push(obj);else buckets.set(key,{anchor,meshes:[obj]});
  });
  const batches:{mesh:THREE.Mesh;originals:THREE.Mesh[];ownedGeometry:boolean}[]=[];
  const inverse=new THREE.Matrix4(),matrix=new THREE.Matrix4();
  let savedDrawCalls=0;
  for(const {anchor,meshes} of buckets.values()){
    if(meshes.length<2)continue;
    const first=meshes[0],batch=new THREE.InstancedMesh(first.geometry,first.material,meshes.length);
    inverse.copy(anchor.matrixWorld).invert();
    meshes.forEach((mesh,i)=>{
      batch.setMatrixAt(i,matrix.multiplyMatrices(inverse,mesh.matrixWorld));
      mesh.layers.set(1); // original remains available to raycasting and engineering inspection
    });
    batch.castShadow=first.castShadow;batch.receiveShadow=first.receiveShadow;batch.renderOrder=first.renderOrder;
    batch.layers.set(2);batch.instanceMatrix.needsUpdate=true;batch.computeBoundingSphere();
    anchor.add(batch);batches.push({mesh:batch,originals:meshes,ownedGeometry:false});savedDrawCalls+=meshes.length-1;
  }
  // Merge remaining unique geometry by material and rigid parent. Keep all vertices,
  // normals, UVs and triangles; cap new buffers to avoid memory spikes on phones.
  const unique=new Map<string,{anchor:THREE.Object3D;meshes:THREE.Mesh[]}>();
  root.traverseVisible(obj=>{
    if(!(obj instanceof THREE.Mesh)||obj instanceof THREE.InstancedMesh||obj.children.length||Array.isArray(obj.material)||obj.material.transparent||obj.material.clippingPlanes?.length||obj.layers.mask!==1)return;
    const g=obj.geometry;
    if(g.drawRange.start!==0||g.drawRange.count!==Infinity||Object.keys(g.morphAttributes).length||Object.values(g.attributes).some(a=>a instanceof THREE.InterleavedBufferAttribute))return;
    let anchor:THREE.Object3D=root;
    for(let parent=obj.parent;parent&&parent!==root;parent=parent.parent)if(anchors.has(parent)){anchor=parent;break;}
    if(obj.matrixWorld.determinant()<=0)return;
    const attributes=Object.keys(g.attributes).sort().map(name=>{const a=g.attributes[name];return [name,a.itemSize,a.normalized,a.array.constructor.name].join(':');}).join(',');
    const key=[anchor.id,obj.material.id,obj.castShadow,obj.receiveShadow,obj.renderOrder,!!g.index,attributes].join('|');
    const bucket=unique.get(key);if(bucket)bucket.meshes.push(obj);else unique.set(key,{anchor,meshes:[obj]});
  });
  const bytes=(g:THREE.BufferGeometry)=>Object.values(g.attributes).reduce((total,a)=>total+a.array.byteLength,0)+(g.index?.count??0)*4;
  const budget=8*1024*1024;
  let mergedBytes=0;
  for(const {anchor,meshes} of [...unique.values()].sort((a,b)=>b.meshes.length-a.meshes.length)){
    if(meshes.length<3)continue;
    const size=meshes.reduce((sum,m)=>sum+bytes(m.geometry),0);
    if(mergedBytes+size>budget)continue;
    inverse.copy(anchor.matrixWorld).invert();
    const copies=meshes.map(m=>m.geometry.clone().applyMatrix4(matrix.multiplyMatrices(inverse,m.matrixWorld)));
    const geometry=mergeGeometries(copies);
    for(const copy of copies)copy.dispose();
    if(!geometry)continue;
    geometry.computeBoundingSphere();
    const first=meshes[0],batch=new THREE.Mesh(geometry,first.material);
    batch.castShadow=first.castShadow;batch.receiveShadow=first.receiveShadow;batch.renderOrder=first.renderOrder;
    batch.layers.set(2);anchor.add(batch);
    for(const mesh of meshes)mesh.layers.set(1);
    batches.push({mesh:batch,originals:meshes,ownedGeometry:true});
    mergedBytes+=size;savedDrawCalls+=meshes.length-1;
  }
  // Local transforms are immutable until the next edit; original geometry remains
  // in place for exact picking and selection outlines.
  const frozen=new Map<THREE.Mesh,boolean>();
  for(const {originals} of batches)for(const mesh of originals){frozen.set(mesh,mesh.matrixAutoUpdate);mesh.matrixAutoUpdate=false;}
  return {savedDrawCalls,mergedBytes,dispose(){
    for(const {mesh,originals,ownedGeometry} of batches){mesh.removeFromParent();
      if(ownedGeometry)mesh.geometry.dispose();else if(mesh instanceof THREE.InstancedMesh)mesh.dispose();
      for(const original of originals)original.layers.set(0);
    }
    for(const [mesh,auto] of frozen)mesh.matrixAutoUpdate=auto;
  }};
}

