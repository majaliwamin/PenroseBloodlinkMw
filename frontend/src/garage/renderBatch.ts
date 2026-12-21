import * as THREE from 'three';

/** Batch identical, opaque rigid meshes without changing the actual model or its picking geometry.
 * Rotor batches are parented to their own motor station so their rotation remains independent. */
export function batchRigidMeshes(root:THREE.Group, rotors:readonly THREE.Group[]) {
  const anchors=new Set<THREE.Object3D>(rotors);
  const buckets=new Map<string,{anchor:THREE.Object3D;meshes:THREE.Mesh[]}>();
  root.updateMatrixWorld(true);
  root.traverseVisible(obj=>{
    if(!(obj instanceof THREE.Mesh)||obj instanceof THREE.InstancedMesh||obj.children.length||Array.isArray(obj.material)||obj.material.transparent||obj.material.clippingPlanes?.length||obj.layers.mask!==1)return;
    let anchor:THREE.Object3D=root;
    for(let parent=obj.parent;parent&&parent!==root;parent=parent.parent)if(anchors.has(parent)){anchor=parent;break;}
    const key=[anchor.id,obj.geometry.id,obj.material.id,obj.castShadow,obj.receiveShadow,obj.renderOrder].join(':');
    const bucket=buckets.get(key);
    if(bucket)bucket.meshes.push(obj);else buckets.set(key,{anchor,meshes:[obj]});
  });
  const batches:{mesh:THREE.InstancedMesh;originals:THREE.Mesh[]}[]=[];
  const inverse=new THREE.Matrix4(),matrix=new THREE.Matrix4();
  let savedDrawCalls=0;
  for(const {anchor,meshes} of buckets.values()){
    if(meshes.length<3)continue;
    const first=meshes[0],batch=new THREE.InstancedMesh(first.geometry,first.material,meshes.length);
    inverse.copy(anchor.matrixWorld).invert();
    meshes.forEach((mesh,i)=>{
      batch.setMatrixAt(i,matrix.multiplyMatrices(inverse,mesh.matrixWorld));
      mesh.layers.set(1); // original remains available to raycasting and engineering inspection
    });
    batch.castShadow=first.castShadow;batch.receiveShadow=first.receiveShadow;batch.renderOrder=first.renderOrder;
    batch.layers.set(2);batch.instanceMatrix.needsUpdate=true;batch.computeBoundingSphere();
    anchor.add(batch);batches.push({mesh:batch,originals:meshes});savedDrawCalls+=meshes.length-1;
  }
  return {savedDrawCalls,dispose(){for(const {mesh,originals} of batches){mesh.removeFromParent();mesh.dispose();for(const original of originals)original.layers.set(0);}}};
}
