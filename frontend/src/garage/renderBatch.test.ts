import {describe,it,expect} from 'vitest';
import * as THREE from 'three';
import {buildDrone} from './drone3d';
import {batchRigidMeshes} from './renderBatch';
import {historyPoints} from './flightHistory';

describe('Garage rendering performance',()=>{
  it('batches the actual aircraft without changing the original components',()=>{
    const h=buildDrone();
    const count=()=>{let n=0;h.root.traverseVisible(o=>{if(o instanceof THREE.Mesh&&(o.layers.mask&5))n++;});return n;};
    const before=count();
    const batch=batchRigidMeshes(h.root,h.rotorUnits);
    const after=count();
    console.log('Aircraft draw objects:',before,'→',after);
    expect(before-after).toBe(batch.savedDrawCalls);
    expect(after).toBeLessThan(before*.75);
    batch.dispose();expect(count()).toBe(before);h.dispose();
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
  it('calculates chart points for empty, constant and 300-sample histories',()=>{
    expect(historyPoints([],'altitude')).toBe('');
    const history=Array.from({length:300},(_,t)=>({t,altitude:t,speed:0,battery:100}));
    const result=historyPoints(history,'altitude').split(' ');
    expect(result).toHaveLength(300);expect(result[0]).toBe('0,58');expect(result.at(-1)).toBe('300,2');
    expect(historyPoints(history,'speed').split(' ')[0]).toBe('0,58');
  });
});
