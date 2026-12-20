import {describe,it,expect} from 'vitest';
import {newPhysical,items} from './physical';
import {localMesh,assemblyMesh,shop,cuttingPlan,optimizeBars,nestSheets,mountIssues,mountNetMass,disposition,type Inspection} from './manufacturing';
describe('manufacturing studio',()=>{
 it('matches physical dimensions and preserves hollow tube bores',()=>{
  const p=newPhysical(),d=p.dimensions,a=items(d).find(x=>x.id==='arm-0')!,faces=localMesh(a,d,shop(p).mount),v=faces.flat();
  expect(faces).toHaveLength(16);
  expect(Math.max(...v.map(x=>x[0]))-Math.min(...v.map(x=>x[0]))).toBe(d.armLength);
  expect(v.some(x=>Math.abs(x[1])===13&&Math.abs(x[2])===13)).toBe(true);
  const mesh=assemblyMesh(p);expect(new Set(mesh.filter(f=>f.id.startsWith('arm-')).map(f=>f.id)).size).toBe(6);
  expect(mesh.every(f=>f.points.every(p=>p.every(Number.isFinite)))).toBe(true);
 });
 it('builds round hollow tubes and wall panels, no hardware placeholders',()=>{
  const p=newPhysical(),d=p.dimensions,rows=items(d),m=shop(p).mount;
  expect(localMesh(rows.find(r=>r.id==='skid-0')!,d,m)).toHaveLength(128);
  expect(localMesh(rows.find(r=>r.id==='housing')!,d,m)).toHaveLength(36);
  expect(localMesh(rows.find(r=>r.id==='fastener-0')!,d,m)).toHaveLength(0);
 });
 it('supports an optional drilled plate with a finite mesh and exact circular removal estimate',()=>{
  const p=newPhysical(),d=p.dimensions,m={...shop(p).mount,enabled:true,offsetX:3};
  expect(mountIssues(d,m)).toEqual([]);
  const row=items(d).find(r=>r.id==='mount-0')!;
  const faces=localMesh(row,d,m);
  expect(faces.length).toBeGreaterThan(100);
  expect(faces.flat().every(v=>v.every(Number.isFinite))).toBe(true);
  expect(mountNetMass(d,m)).toBeCloseTo(row.massG-4*Math.PI*2**2*d.mountThickness*.0027);
  expect(mountIssues(d,{...m,offsetX:30})).not.toEqual([]);
 });
 it('finds minimum number of bars, accounts for kerf and trim, and flags unfit pieces',()=>{
  const r=optimizeBars([{id:'a',length:49},{id:'b',length:49},{id:'c',length:49},{id:'d',length:110}],110,3,2);
  expect(r.bars).toHaveLength(2);expect(r.unplaced.map(c=>c.id)).toEqual(['d']);
  expect(r.bars.every(b=>b.used+b.remaining===110)).toBe(true);
 });
 it('packs nonoverlapping rectangles within stock after trim',()=>{
  const r=nestSheets([{id:'a',width:70,length:30},{id:'b',width:30,length:60},{id:'c',width:300,length:300}],100,100,2,2);
  expect(r.unplaced.map(c=>c.id)).toEqual(['c']);
  for(const s of r.sheets){for(const a of s.placements){expect(a.x+a.width).toBeLessThanOrEqual(98);expect(a.y+a.length).toBeLessThanOrEqual(98);for(const b of s.placements.filter(x=>x!==a))expect(a.x+a.width<=b.x||b.x+b.width<=a.x||a.y+a.length<=b.y||b.y+b.length<=a.y).toBe(true);}}
  const p=cuttingPlan(newPhysical());expect(p.square.bars.flatMap(b=>b.cuts)).toHaveLength(6);expect(p.round.bars.flatMap(b=>b.cuts)).toHaveLength(6);
  expect(p.sheets.flatMap(g=>g.sheets.flatMap(s=>s.placements)).filter(c=>c.id.startsWith('housing-'))).toHaveLength(6);
 });
 it('distinguishes uncertainty, outside limits and stale nominal values',()=>{
  const r={nominal:100,tolerance:.5,actual:100.2,uncertainty:.1} as Inspection;
  expect(disposition(r,100,.5)).toBe('Within draft limits');
  expect(disposition({...r,actual:100.5},100,.5)).toBe('Indeterminate');
  expect(disposition({...r,actual:101},100,.5)).toBe('Outside draft limits');
  expect(disposition(r,101,.5)).toBe('Stale design / tolerance');
 });
});
