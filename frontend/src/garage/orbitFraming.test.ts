import {describe,expect,it} from 'vitest';
import * as THREE from 'three';
import {FLIGHT_HOME_CAMERA,ORBIT_FOV,orbitDistance} from './orbitFraming';
const points=[-3.6,3.6].flatMap(x=>[-1.5,1.5].flatMap(y=>[-3.6,3.6].map(z=>new THREE.Vector3(x,y,z))));
const {yaw,pitch,zoom}=FLIGHT_HOME_CAMERA;
describe('flight camera framing',()=>{
  it('keeps the entire aircraft envelope comfortably within desktop and mobile home views',()=>{
    for(const [w,h] of [[1300,440],[320,420],[390,260],[740,220],[1920,1080]]){
      for(const heading of [0,.7,2]){
        const envelope=points.map(p=>p.clone().applyEuler(new THREE.Euler(.15,heading,.1)));
        const aspect=w/h, distance=orbitDistance(envelope,aspect,yaw,pitch,zoom);
        const camera=new THREE.PerspectiveCamera(ORBIT_FOV,aspect,.05,20000);
        camera.position.set(Math.sin(yaw)*Math.cos(pitch)*distance,Math.sin(pitch)*distance,Math.cos(yaw)*Math.cos(pitch)*distance);
        camera.lookAt(0,0,0);camera.updateMatrixWorld();
        const projected=envelope.map(p=>p.clone().project(camera));
        expect(projected.every(p=>Math.abs(p.x)<1&&Math.abs(p.y)<1)).toBe(true);
        expect(Math.max(...projected.map(p=>Math.max(Math.abs(p.x),Math.abs(p.y))))).toBeGreaterThan(.65);
      }
    }
  });
  it('keeps zoom and custom aircraft size proportional',()=>{
    expect(orbitDistance(points,2,yaw,pitch,2)).toBeCloseTo(orbitDistance(points,2,yaw,pitch,1)/2);
    expect(orbitDistance(points.map(p=>p.clone().multiplyScalar(2)),2,yaw,pitch,1)).toBeCloseTo(orbitDistance(points,2,yaw,pitch,1)*2);
  });
});
