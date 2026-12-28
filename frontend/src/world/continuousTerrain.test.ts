import {describe,it,expect} from 'vitest';
import * as THREE from 'three';
import {buildContinuousTerrain,terrainAxis,groundCenter} from './continuousTerrain';
import {createRegionProfile,terrainHeightAt,createVisualHeightSampler,visualTerrainSample,sampleTerrain} from './terrain';
import {locationById} from './geo';
import {MUST_LOCATION_ID,CAMPUS_BUILDINGS} from './mustCampus';
import {completeCampusMesh} from './mustCampusMeshes';
import {campusLanduse} from './campusLanduse';
import data from './mustCampusLanduse.json';
describe('continuous terrain raster surface',()=>{
 const profile=createRegionProfile(locationById(MUST_LOCATION_ID));
 it('covers eight kilometres on the first frame with one connected indexed surface and stable near-ground sampling',()=>{
  const {geometry,center}=buildContinuousTerrain(profile,0,0);
  geometry.computeBoundingBox();const b=geometry.boundingBox!;
  expect(b.max.x-b.min.x).toBe(8192);expect(b.max.z-b.min.z).toBe(8192);
  const axis=terrainAxis(0),n=axis.length;
  expect(geometry.index!.count).toBe((n-1)**2*6);
  expect(axis.every((x,i)=>i===0||x>axis[i-1])).toBe(true);
  const pos=geometry.getAttribute('position'),uv=geometry.getAttribute('uv');
  for(const [x,z] of [[0,0],[96,8],[-24,-16],[256,256]]){
    const i=axis.indexOf(z)*n+axis.indexOf(x);
    expect(pos.getY(i)).toBeCloseTo(terrainHeightAt(profile,x,z),4);
    expect(uv.getX(i)).toBe((x+center.x)/2);
  }
  expect(groundCenter(10,20)).toEqual({x:0,z:0});
  expect(groundCenter(80,20)).toEqual({x:128,z:0});geometry.dispose();
 },20000);
 it('keeps fast visual elevation and colour aligned with the original terrain samples',()=>{
   const sample=createVisualHeightSampler(profile);
   for(const [x,z] of [[0,0],[105,10],[-13.9,80.2],[333,215],[-490,310],[720,300]]){
     expect(sample(x,z)).toBeCloseTo(terrainHeightAt(profile,x,z),8);
     const fast=visualTerrainSample(profile,x,z),original=sampleTerrain(profile,x,z);
     expect(fast.heightM).toBeCloseTo(original.heightM,8);
     fast.color.forEach((v,i)=>expect(v).toBeCloseTo(original.color[i],8));
   }
 });
 it('loads all mapped buildings at once, retaining source footprints and land-use polygons',()=>{
  const map=completeCampusMesh(profile);
  expect(map.buildings).toBe(CAMPUS_BUILDINGS.length);
  expect(map.mesh).not.toBeNull();expect(map.mesh!.material).toBeInstanceOf(THREE.MeshStandardMaterial);
  expect((map.mesh!.material as THREE.MeshStandardMaterial).map).toBeTruthy();
  expect(map.mesh!.geometry.getAttribute('uv').count).toBe(map.mesh!.geometry.getAttribute('position').count);
  const pitch=data.find(p=>p.kind==='pitch')!;
  const x=pitch.points.reduce((a,v)=>a+v[0],0)/pitch.points.length,z=pitch.points.reduce((a,v)=>a+v[1],0)/pitch.points.length;
  expect(campusLanduse(x,z)).toBe('pitch');
  map.mesh!.geometry.dispose();(map.mesh!.material as THREE.Material).dispose();
 },20000);
});
