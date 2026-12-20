import {describe,it,expect} from 'vitest';
import {newPhysical} from './physical';
import {manufacturingDefaults,nestSheets} from './manufacturing';
import {cadSolids,cadDefaults,validateSolid,step,stl,dxf,joints,interference} from './cad';
describe('Advanced CAD draft solids',()=>{
 it('produces 39 closed connected manifold components, including separate shell panels',()=>{
  const p=newPhysical(),s=cadSolids(p);
  expect(s).toHaveLength(39);expect(s.every(x=>validateSolid(x).valid)).toBe(true);
  expect(validateSolid(s.find(x=>x.id==='arm-0')!).mm3).toBeCloseTo(500*(30**2-26**2),5);
  expect(s.filter(x=>x.id.startsWith('housing-')).reduce((v,x)=>v+validateSolid(x).mm3,0)).toBeCloseTo(120*100*50-116*96*46,5);
 });
 it('keeps offset hole meshes watertight and removes bore volume',()=>{
  const p=newPhysical();p.manufacturing=manufacturingDefaults();
  for(const [offsetX,offsetY] of [[0,0],[2,-1],[-7,8]]){
   p.manufacturing.mount={enabled:true,pitchX:25,pitchY:25,diameter:4,offsetX,offsetY};
   const s=cadSolids(p).find(x=>x.id==='mount-0')!,v=validateSolid(s);
   expect(v.valid).toBe(true);expect(v.mm3).toBeLessThan(65**2*4.5);expect(v.mm3).toBeGreaterThan((65**2-4*Math.PI*2**2)*4.5);
   expect(stl(s)).toContain('facet normal');expect(step([s])).toContain('MANIFOLD_SOLID_BREP');expect(dxf(s)).toContain('$INSUNITS');
  }
  p.manufacturing.mount.offsetX=50;expect(cadSolids(p)).toEqual([]);
 });
 it('blocks nonmanifold exports',()=>{const s=cadSolids(newPhysical())[0];s.triangles.pop();expect(validateSolid(s).valid).toBe(false);expect(()=>step([s])).toThrow();expect(()=>stl(s)).toThrow();expect(()=>dxf(s)).toThrow();});
 it('applies the axial mate and detects overlap versus contact',()=>{
  const p=newPhysical();p.cad=cadDefaults();let s=cadSolids(p),z=s.find(x=>x.id==='mount-0')!.row.center[2];expect(interference(s).find(h=>h.a==='arm-0'&&h.b==='mount-0')?.kind).toBe('contact');
  p.cad.mountGap=-1;s=cadSolids(p);expect(s.find(x=>x.id==='mount-0')!.row.center[2]).toBe(z-1);expect(interference(s).find(h=>h.a==='arm-0'&&h.b==='mount-0')?.kind).toBe('envelope overlap');
  p.cad.mountGap=2;expect(interference(cadSolids(p)).find(h=>h.a==='arm-0'&&h.b==='mount-0')).toBeUndefined();
 });
 it('screens worst-case bolt fit and flags axis offsets',()=>{const p=newPhysical();p.cad=cadDefaults();p.manufacturing=manufacturingDefaults();expect(joints(p).fit).toBe(false);p.manufacturing.mount.enabled=true;expect(joints(p).fit).toBe(true);p.cad.offsetX=1;expect(joints(p).fit).toBe(false);});
 it('nests every fitted cut inside trimmed bounds with kerf clearance',()=>{
  const cuts=Array.from({length:12},(_,i)=>({id:String(i),width:15+i*3,length:40-i*2})),r=nestSheets(cuts,100,100,2,3);
  expect(r.unplaced).toHaveLength(0);expect(r.sheets.flatMap(s=>s.placements)).toHaveLength(12);
  for(const s of r.sheets)for(const [i,a] of s.placements.entries()){expect(a.x).toBeGreaterThanOrEqual(3);expect(a.y).toBeGreaterThanOrEqual(3);expect(a.x+a.width+2).toBeLessThanOrEqual(97+1e-8);expect(a.y+a.length+2).toBeLessThanOrEqual(97+1e-8);for(const b of s.placements.slice(i+1))expect(a.x+a.width+2<=b.x+1e-8||b.x+b.width+2<=a.x+1e-8||a.y+a.length+2<=b.y+1e-8||b.y+b.length+2<=a.y+1e-8).toBe(true);}
 });
});
