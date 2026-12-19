import {describe,expect,it} from 'vitest';
import {buildModel,PARTS,rotate,dot,clamp,type ModelOptions} from './model';

const assembled:ModelOptions={explode:0,cutaway:false,isolate:null,hidden:[]};
describe('Garage concept model',()=>{
  it('creates finite 3D face geometry for every assembly with unique component ids',()=>{
    expect(new Set(PARTS.map(p=>p.id)).size).toBe(PARTS.length);
    const faces=buildModel(assembled);
    expect(new Set(faces.map(f=>f.part))).toEqual(new Set(PARTS.map(p=>p.id)));
    expect(faces.length).toBeGreaterThan(100);
    for(const f of faces){expect(f.points.length).toBeGreaterThanOrEqual(3);expect(f.points.every(v=>v.length===3&&v.every(Number.isFinite))).toBe(true);}
  });
  it('explodes assemblies without changing their identity or polygon count',()=>{
    const base=buildModel(assembled),exploded=buildModel({...assembled,explode:1});
    expect(exploded.map(f=>f.part)).toEqual(base.map(f=>f.part));
    expect(exploded).not.toEqual(base);
  });
  it('isolates or hides requested components without modifying other geometry',()=>{
    const base=buildModel(assembled);
    expect(buildModel({...assembled,isolate:'motors'})).toEqual(base.filter(f=>f.part==='motors'));
    expect(buildModel({...assembled,hidden:['carrier','frame']})).toEqual(base.filter(f=>!['carrier','frame'].includes(f.part)));
  });
  it('removes enclosure surfaces in cutaway but leaves internal chamber geometry intact',()=>{
    const base=buildModel(assembled),cutaway=buildModel({...assembled,cutaway:true});
    expect(cutaway.length).toBeLessThan(base.length);
    expect(cutaway.filter(f=>f.part==='rbc'||f.part==='platelets')).toEqual(base.filter(f=>f.part==='rbc'||f.part==='platelets'));
  });
  it('rotates points in three dimensions without changing vector length',()=>{
    const p:[number,number,number]=[2,3,4],r=rotate(p,.8,1.1);
    expect(dot(r,r)).toBeCloseTo(dot(p,p),10);expect(r).not.toEqual(p);
    expect(clamp(-2,0,1)).toBe(0);expect(clamp(3,0,1)).toBe(1);
  });
});

import {standard,transformModel,simulate,example} from './model';
it('applies component edits without changing the original',()=>{
  const parts=standard(),faces=buildModel(assembled);
  parts.frame.x=1;parts.arms.installed=false;
  const result=transformModel(faces,parts);
  expect(result.some(f=>f.part==='arms')).toBe(false);
  expect(result[0].points[0][0]).toBeCloseTo(faces[0].points[0][0]+1);
});
it('tracks energy exhaustion and missing components',()=>{
  const parts=standard();parts.esc.installed=false;
  expect(simulate(parts,example,15).percent).toBe(50);
  expect(simulate(parts,example,35).remaining).toBe(0);
  expect(simulate(parts,example,0).missing).toContain('Motor controllers');
});
