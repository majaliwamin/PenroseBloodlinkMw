import {describe,it,expect} from 'vitest';
import * as THREE from 'three';
import {PARTS} from './model';
import {physicalDefaults,newPhysical} from './physical';
import {MODERN_REFERENCES,nominalRotorClearance,ROTOR_REFERENCE} from './modernParts';
import {modernBladeGeometry,BLADE_ROOT_MM,helixAngle} from './modernBlade';
import {buildDrone,ROTOR_RADIUS} from './drone3d';
import {visualDefault} from './visualEdits';
describe('Modern component reference study',()=>{
 it('covers every part category with independent references and validation gates',()=>{
  expect(new Set(MODERN_REFERENCES.map(r=>r.part))).toEqual(new Set(PARTS.map(p=>p.id)));
  for(const r of MODERN_REFERENCES){expect(r.url).toMatch(/^https:\/\//);expect(r.verify.length).toBeGreaterThan(10)}
 });
 it('uses nominal dimensions without selecting real hardware',()=>{
  expect(newPhysical().dimensions.propDiameter).toBeNull();
  expect(nominalRotorClearance(physicalDefaults,22).gap).toBeCloseTo(91.2);
  expect(nominalRotorClearance(physicalDefaults,24).gap).toBeCloseTo(40.4);
  expect(nominalRotorClearance(physicalDefaults,26).gap).toBeCloseTo(-10.4);
  expect(nominalRotorClearance({...physicalDefaults,armLength:400},22).gap).toBeCloseTo(-8.8);
  expect(helixAngle(ROTOR_REFERENCE.pitchMm,50)).toBeGreaterThan(helixAngle(ROTOR_REFERENCE.pitchMm,250));
 });
 it('builds an original closed, outward-wound tapered blade inside the nominal rotor disk',()=>{
  const g=modernBladeGeometry(ROTOR_RADIUS),p=g.attributes.position,idx=g.index!;
  const edges=new Map<string,{n:number;direction:number}>();let volume=0,maxRadius=0;
  const a=new THREE.Vector3(),b=new THREE.Vector3(),c=new THREE.Vector3(),scale=ROTOR_RADIUS/650;
  for(let i=0;i<p.count;i++){
   maxRadius=Math.max(maxRadius,Math.hypot(p.getX(i)+BLADE_ROOT_MM*scale,p.getZ(i)));
   expect(Number.isFinite(g.attributes.normal.getY(i))).toBe(true);
  }
  expect(maxRadius).toBeCloseTo(ROTOR_REFERENCE.diameterMm/2*scale,5);
  for(let i=0;i<idx.count;i+=3){
   const ids=[idx.getX(i),idx.getX(i+1),idx.getX(i+2)];
   a.fromBufferAttribute(p,ids[0]);b.fromBufferAttribute(p,ids[1]);c.fromBufferAttribute(p,ids[2]);
   expect(new THREE.Triangle(a,b,c).getArea()).toBeGreaterThan(1e-10);
   volume+=a.dot(b.cross(c))/6;
   for(let j=0;j<3;j++){const x=ids[j],y=ids[(j+1)%3],key=[Math.min(x,y),Math.max(x,y)].join(':');const old=edges.get(key)??{n:0,direction:0};edges.set(key,{n:old.n+1,direction:old.direction+Math.sign(y-x)});}
  }
  expect(volume).toBeGreaterThan(0);expect([...edges.values()].every(e=>e.n===2&&e.direction===0)).toBe(true);g.dispose();
 });
 it('keeps all twelve blades removable, matched in pairs, and alternate-handed',()=>{
  const h=buildDrone();
  for(let i=1;i<=6;i++){
   const blades=h.components.filter(c=>c.id.startsWith(`propellers:prop-${i}-blade-`));
   expect(blades).toHaveLength(2);
   const target=h.detailTarget(blades[0].id)!;
   expect(target.scale.z).toBe(i%2===0?-1:1);
   h.setVisualEdits({[blades[0].id]:{...visualDefault(),installed:false}});
   expect(target.visible).toBe(false);expect(h.detailTarget(blades[1].id)!.visible).toBe(true);
   h.setVisualEdits({});
  }
  h.dispose();
 });
});
