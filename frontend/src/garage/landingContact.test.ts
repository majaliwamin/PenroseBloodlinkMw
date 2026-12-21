import {describe,it,expect} from 'vitest';
import * as THREE from 'three';
import {buildDrone} from './drone3d';
import {landedRootY,flightPresentation} from './flightPresentation';
import {evaluateAviationLights,DEFAULT_AVIATION_LIGHT_SETTINGS,navigationSweepLevel} from '../world/aviationLights';

import {campusPadLift,MUST_ARRIVAL,MUST_PAD_LIFT_M,MUST_PAD_MARK_LIFT_M} from '../world/mustCampus';

describe('landing contact and navigation sweep',()=>{
 it('uses the raised launch and arrival pad surface instead of the terrain',()=>{
   expect(campusPadLift(0,0)).toBe(MUST_PAD_LIFT_M);
   expect(campusPadLift(MUST_ARRIVAL.x,MUST_ARRIVAL.z)).toBe(MUST_PAD_LIFT_M);
   expect(campusPadLift(0,0,true)).toBe(MUST_PAD_MARK_LIFT_M);
   expect(campusPadLift(-20,0)).toBe(0);
 });
 it('seats the actual landing geometry on the floor at zero AGL and retains height on ascent',()=>{
   const h=buildDrone(); h.root.updateMatrixWorld(true);
   const gear=new THREE.Box3().setFromObject(h.partGroups.landing);
   const surface=2.3;
   h.root.position.y=landedRootY(surface,0,gear.min.y);
   h.root.updateMatrixWorld(true);
   expect(new THREE.Box3().setFromObject(h.partGroups.landing).min.y).toBeCloseTo(surface,6);
   const ascent=flightPresentation(0,0,2).y;
   h.root.position.y=landedRootY(surface,ascent,gear.min.y);
   h.root.updateMatrixWorld(true);
   expect(new THREE.Box3().setFromObject(h.partGroups.landing).min.y).toBeCloseTo(surface+ascent,6);
   h.dispose();
 });
 it('flashes actual rear, middle and front lamps of each colour in order, never both colours',()=>{
   const h=buildDrone();h.root.updateMatrixWorld(true);
   const lamps:THREE.Mesh[]=[];
   h.root.traverse(o=>{if(o instanceof THREE.Mesh&&/^flight-light-(left|right)$/.test(o.name))lamps.push(o)});
   for(const [i,t] of [.08,.25,.42,.58,.75,.92].entries()){
     const state=evaluateAviationLights(t,{...DEFAULT_AVIATION_LIGHT_SETTINGS,night:true,brightness:1},'OFF',true);
     h.setFlightLights({...state,night:true});
     expect(state.sweepStage).toBe(i%3);
     const active=lamps.filter(m=>(m.material as THREE.MeshStandardMaterial).emissiveIntensity>0);
     expect(active.length).toBeGreaterThan(0);
     for(const m of active){
       expect(m.name).toBe(i<3?'flight-light-left':'flight-light-right');
       expect(navigationSweepLevel(i%3,m.getWorldPosition(new THREE.Vector3()).x)).toBe(1);
     }
     expect(lamps.filter(m=>m.name===(i<3?'flight-light-right':'flight-light-left')).every(m=>(m.material as THREE.MeshStandardMaterial).emissiveIntensity===0)).toBe(true);
   }
   h.dispose();
 });
});
