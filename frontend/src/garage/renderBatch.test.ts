import {describe,it,expect} from 'vitest';
import * as THREE from 'three';
import {buildDrone} from './drone3d';
import {batchRigidMeshes} from './renderBatch';
import {historyPoints} from './flightHistory';

describe('Garage rendering performance',()=>{
  it('batches the actual aircraft without changing the original components',()=>{
    const h=buildDrone();
    const count=()=>{let n=0;h.root.traverseVisible(o=>{if(o instanceof THREE.Mesh&&(o.layers.mask&5))n++;});return n;};
    const triangles=()=>{let n=0;h.root.traverseVisible(o=>{if(o instanceof THREE.Mesh&&(o.layers.mask&5))n+=(o.geometry.index?.count??o.geometry.attributes.position.count)/3*(o instanceof THREE.InstancedMesh?o.count:1);});return n;};
    const before=count(),triangleBefore=triangles();
    const batch=batchRigidMeshes(h.root,h.rotorUnits);
    const after=count();
    console.log('Aircraft draw objects:',before,'→',after,'triangles',triangleBefore,'→',triangles(),'merged buffer bytes',batch.mergedBytes);
    expect(triangles()).toBe(triangleBefore);expect(batch.mergedBytes).toBeLessThanOrEqual(8*1024*1024);
    expect(before-after).toBe(batch.savedDrawCalls);
    expect(after).toBeLessThan(586*.8);
    batch.dispose();expect(count()).toBe(before);expect(triangles()).toBe(triangleBefore);h.dispose();
  },20000);
  it('preserves individual rotor transforms and original raycast geometry',()=>{
    const root=new THREE.Group(),rotor=new THREE.Group();root.add(rotor);
    const geometry=new THREE.BoxGeometry(.1,.1,.1),mat=new THREE.MeshBasicMaterial();
    const originals=Array.from({length:4},(_,i)=>{const m=new THREE.Mesh(geometry,mat);m.position.set(i+1,0,0);rotor.add(m);return m});
    const batch=batchRigidMeshes(root,[rotor]);
    const instances=rotor.children.find(x=>x instanceof THREE.InstancedMesh) as THREE.InstancedMesh;
    expect(instances.count).toBe(4);rotor.rotation.y=Math.PI/2;root.updateMatrixWorld(true);
    const matrix=new THREE.Matrix4();instances.getMatrixAt(2,matrix);
    const pos=new THREE.Vector3().setFromMatrixPosition(matrix).applyMatrix4(instances.matrixWorld);
    expect(pos.distanceTo(originals[2].getWorldPosition(new THREE.Vector3()))).toBeLessThan(1e-6);
    expect(originals.every(m=>m.layers.mask===2)).toBe(true);
    batch.dispose();expect(originals.every(m=>m.layers.mask===1)).toBe(true);
    geometry.dispose();mat.dispose();
  });
  it('retains mirrored propellers as ordinary meshes instead of unsupported negative instances',()=>{
    const root=new THREE.Group(),rotor=new THREE.Group();root.add(rotor);
    const geometry=new THREE.BoxGeometry(.1,.1,1),mat=new THREE.MeshStandardMaterial();
    const mirrors=Array.from({length:2},(_,i)=>{const mesh=new THREE.Mesh(geometry,mat);mesh.position.x=i;mesh.scale.z=-1;rotor.add(mesh);return mesh});
    const normals=Array.from({length:2},(_,i)=>{const mesh=new THREE.Mesh(geometry,mat);mesh.position.x=i;rotor.add(mesh);return mesh});
    const batching=batchRigidMeshes(root,[rotor]);
    expect(mirrors.every(mesh=>mesh.layers.mask===1&&mesh.scale.z===-1)).toBe(true);
    expect(normals.every(mesh=>mesh.layers.mask===2)).toBe(true);
    const instances=rotor.children.find(x=>x instanceof THREE.InstancedMesh) as THREE.InstancedMesh;
    const matrix=new THREE.Matrix4();
    for(let i=0;i<instances.count;i++){instances.getMatrixAt(i,matrix);expect(matrix.determinant()).toBeGreaterThan(0);}
    batching.dispose();
    expect(mirrors.every(mesh=>mesh.layers.mask===1)).toBe(true);
    geometry.dispose();mat.dispose();
  });
  it('merges distinct geometry without changing world-space vertices or individual picking',()=>{
    const root=new THREE.Group(),rotor=new THREE.Group();
    root.add(rotor);rotor.position.set(1,2,3);
    const mat=new THREE.MeshBasicMaterial();
    const originals=Array.from({length:3},(_,i)=>{
      const mesh=new THREE.Mesh(new THREE.BoxGeometry(.1+i*.1,.1,.1),mat);
      mesh.position.set(i+1,0,0);mesh.rotation.z=i*.3;rotor.add(mesh);return mesh;
    });
    root.updateMatrixWorld(true);
    const vertices=originals.flatMap(m=>Array.from({length:m.geometry.attributes.position.count},(_,i)=>new THREE.Vector3().fromBufferAttribute(m.geometry.attributes.position,i).applyMatrix4(m.matrixWorld)));
    const batching=batchRigidMeshes(root,[rotor]);
    expect(batching.savedDrawCalls).toBe(2);
    const merged=rotor.children.find(o=>o instanceof THREE.Mesh&&o.layers.mask===4) as THREE.Mesh;
    root.updateMatrixWorld(true);
    const attribute=merged.geometry.attributes.position;
    expect(attribute.count).toBe(vertices.length);
    vertices.forEach((v,i)=>expect(v.distanceTo(new THREE.Vector3().fromBufferAttribute(attribute,i).applyMatrix4(merged.matrixWorld))).toBeLessThan(1e-6));
    expect(originals.every(m=>m.layers.mask===2&&!m.matrixAutoUpdate)).toBe(true);
    batching.dispose();
    expect(originals.every(m=>m.layers.mask===1&&m.matrixAutoUpdate)).toBe(true);
    for(const m of originals)m.geometry.dispose();mat.dispose();
  });
  it('calculates chart points for empty, constant and 300-sample histories',()=>{
    expect(historyPoints([],'altitude')).toBe('');
    const history=Array.from({length:300},(_,t)=>({t,altitude:t,speed:0,battery:100}));
    const result=historyPoints(history,'altitude').split(' ');
    expect(result).toHaveLength(300);expect(result[0]).toBe('0,58');expect(result.at(-1)).toBe('300,2');
    expect(historyPoints(history,'speed').split(' ')[0]).toBe('0,58');
  });
});

