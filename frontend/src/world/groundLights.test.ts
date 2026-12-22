import {describe,it,expect} from 'vitest';
import {groundLightProfile,GroundLights} from './groundLights';
import {evaluateAviationLights,DEFAULT_AVIATION_LIGHT_SETTINGS} from './aviationLights';
import * as THREE from 'three';
import {skyPalette,WEATHER_PRESETS} from './weather';
describe('night render controls',()=>{
  it('flashes red and green together and fades ground illumination with height',()=>{
    const settings={...DEFAULT_AVIATION_LIGHT_SETTINGS,night:true};
    const a=evaluateAviationLights(.25,settings,'OFF'),b=evaluateAviationLights(.75,settings,'OFF');
    expect(a.left).toBeGreaterThan(0);expect(a.right).toBe(a.left);expect(a.greenPhase).toBe(0);
    expect(b.left).toBeGreaterThan(0);expect(b.right).toBe(b.left);expect(b.greenPhase).toBe(1);
    expect(groundLightProfile(1).strength).toBeGreaterThan(groundLightProfile(4).strength);
    expect(groundLightProfile(8).strength).toBe(0);
    expect(groundLightProfile(0).radiusM).toBeGreaterThan(1.5);
    const pool=new GroundLights(4);
    pool.update(new THREE.Vector3(1,2,3),new THREE.Vector3(4,5,6),a.left,a.right,true,false);
    expect(pool.left.value.toArray()).toEqual([1,2,3,a.left]);expect(pool.right.value.w).toBe(a.right);
    expect(pool.greenPhase.value).toBe(0);
    expect(pool.gain.value).toBe(5.6);
    pool.update(new THREE.Vector3(),new THREE.Vector3(),1,0,false,true);
    expect(pool.gain.value).toBeGreaterThan(1);expect(pool.greenPhase.value).toBe(1);
  });
  it('does not brighten night into daylight even during storms',()=>{
    for(const weather of Object.values(WEATHER_PRESETS)){
      const p=skyPalette(1,weather);
      expect(Math.max(...p.horizon)).toBeLessThan(.25);
      expect(p.sunIntensity).toBeLessThan(.4);
    }
  });
});
