import {describe,it,expect} from 'vitest';
import * as THREE from 'three';
import {SoftwareRaster} from './softwareRaster';
import {buildDrone} from './drone3d';

const preview=(root:THREE.Object3D,width=160,height=100)=>{
 const camera=new THREE.PerspectiveCamera(34,width/height,.05,100);
 camera.position.set(-7,5,12);camera.lookAt(0,0,0);camera.updateMatrixWorld(true);
 root.updateMatrixWorld(true);
 const frame={width,height,data:new Uint8ClampedArray(width*height*4)} as ImageData;
 new SoftwareRaster().draw(root,camera,frame,false);return frame.data;
};
describe('CPU 3D fallback',()=>{
 it('rasterizes the original aircraft mesh rather than a substitute',()=>{
  const handle=buildDrone();
  try{
   const pixels=preview(handle.root);
   expect(pixels.filter((v,i)=>i%4===3&&v===255).length).toBeGreaterThan(200);
   expect(handle.components.length).toBeGreaterThan(350);
   expect(handle.rotorUnits).toHaveLength(6);
  }finally{handle.dispose();}
 },30000);
 it('honours mesh visibility',()=>{
  const mesh=new THREE.Mesh(new THREE.BoxGeometry(2,2,2),new THREE.MeshBasicMaterial({color:0xff0000}));
  expect(preview(mesh).some(v=>v>0)).toBe(true);
  mesh.visible=false;expect(preview(mesh).some(v=>v>0)).toBe(false);
  mesh.geometry.dispose();mesh.material.dispose();
 });
});
