import {describe,it,expect} from 'vitest';
import * as THREE from 'three';
import {buildDrone} from './drone3d';
import {landedRootY,flightPresentation} from './flightPresentation';
import {evaluateAviationLights,DEFAULT_AVIATION_LIGHT_SETTINGS} from '../world/aviationLights';

import {campusPadLift,isOnCampusPad,MUST_ARRIVAL,MUST_PAD_HALF_X,MUST_PAD_HALF_Z,MUST_PAD_LIFT_M,MUST_PAD_RING_LIFT_M,MUST_PAD_MARK_LIFT_M} from '../world/mustCampus';

describe('landing contact and synchronized navigation flashes',()=>{
 it('uses the raised launch and arrival pad surface instead of the terrain',()=>{
   expect(campusPadLift(0,0)).toBe(MUST_PAD_LIFT_M);
   expect(campusPadLift(MUST_ARRIVAL.x,MUST_ARRIVAL.z)).toBe(MUST_PAD_LIFT_M);
   expect(campusPadLift(0,0,true)).toBe(MUST_PAD_MARK_LIFT_M);
   expect(campusPadLift(-20,0)).toBe(0);
 });
 it('replaces the circular pad with the rectangular campus plaza over the existing centres',()=>{
   for(const pad of [{x:0,z:0},MUST_ARRIVAL]){
     expect(isOnCampusPad(pad.x+MUST_PAD_HALF_X,pad.z+MUST_PAD_HALF_Z,pad)).toBe(true);
     expect(campusPadLift(pad.x+MUST_PAD_HALF_X,pad.z+MUST_PAD_HALF_Z)).toBe(MUST_PAD_LIFT_M);
     expect(campusPadLift(pad.x+MUST_PAD_HALF_X+.1,pad.z)).toBe(0);
     expect(campusPadLift(pad.x,pad.z+MUST_PAD_HALF_Z+.1)).toBe(0);
     expect(campusPadLift(pad.x+MUST_PAD_HALF_X-.2,pad.z,true)).toBe(MUST_PAD_RING_LIFT_M);
     expect(campusPadLift(pad.x+1.4,pad.z,true)).toBe(MUST_PAD_MARK_LIFT_M);
   }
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
 it('flashes every lamp red together then green together, never two colours',()=>{
   const h=buildDrone();h.root.updateMatrixWorld(true);
   const lamps:THREE.Mesh[]=[];
   h.root.traverse(o=>{if(o instanceof THREE.Mesh&&/^flight-light-(left|right|front|rear|beacon|strobe|underMotor)$/.test(o.name))lamps.push(o)});
   expect(lamps.length).toBeGreaterThan(10);
   for(const [i,t] of [0,.25,.499,.5,.75,.999].entries()){
     const state=evaluateAviationLights(t,{...DEFAULT_AVIATION_LIGHT_SETTINGS,night:true,brightness:1},'OFF',true);
     h.setFlightLights({...state,night:true});
     const colour=i<3?0xff2626:0x20ff62;
     expect(state.greenPhase).toBe(i<3?0:1);
     for(const m of lamps){
       const material=m.material as THREE.MeshStandardMaterial;
       expect(material.emissiveIntensity).toBeGreaterThan(0);
       expect(material.emissive.getHex()).toBe(colour);
       expect(material.color.getHex()).toBe(colour);
     }
   }
   h.dispose();
 });
});
