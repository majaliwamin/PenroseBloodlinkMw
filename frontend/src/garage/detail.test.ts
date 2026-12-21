import {it,expect} from 'vitest';
import {standard} from './model';
import {solids,defaults} from './engineering';
import {materials,volume} from './volume';
import {bladeFlow,timeline} from './transient';
const bodies=solids(standard(),100);
it('resolves blade surfaces and wall motion',()=>{
 const r=bladeFlow(bodies,0,900,10,0);
 expect(r.mask.some(Boolean)).toBe(true);
 expect(r.speed.some(x=>x>0)).toBe(true);
 expect(r.angle).toBeGreaterThan(0);
});
it('detects moving geometry interference',()=>{
 const p=standard();p.propellers.y=-.4;
 expect(timeline(solids(p,100),900,0).length).toBeGreaterThan(0);
});
it('solves a multi-material assembly',()=>{
 const r=volume(bodies,defaults);expect(r.joints).toBeGreaterThan(0);
 expect(r.tip).toBeGreaterThan(0);expect(r.residual).toBeLessThan(1e-5);
},30000);
import {firstContact} from './transient';
it('bounds sub-degree contact with clear integer endpoints',()=>{
 const point=(x:number,y:number):import('./engineering').Solid=>({group:'arms',depth:1,ring:[[x,y,1],[x+.0001,y,1],[x+.0001,y+.0001,1],[x,y+.0001,1]]});
 const t=Math.PI/360;
 const hit=firstContact(point(1,0),{x:0,y:0,lo:0,hi:1,r:1.1},point(Math.cos(t),Math.sin(t)),null,1,0);
 expect(hit).not.toBeNull();expect(hit!.lo).toBeGreaterThan(0);expect(hit!.hi).toBeLessThan(Math.PI/180);
});
it('advances all six moving boundaries a full turn',()=>{
 const r=bladeFlow(bodies,6,1200,80,0);
 expect(r.angle).toBeCloseTo(360);expect(r.ms).toBeCloseTo(50);
 expect(new Set(r.mask).size).toBe(7);expect(r.peaks.every(Number.isFinite)).toBe(true);
},120000);
it('resolves elastic landing supports and changes compliance with joint stiffness',()=>{
 const config={...materials,support:1,armE:38};
 const a=volume(bodies,defaults,config),b=volume(bodies,defaults,{...config,joint:25000});
 expect(a.supports).toBeGreaterThan(2);
 expect(Math.max(a.residual,b.residual)).toBeLessThan(1e-5);
 expect(a.tip).not.toBeCloseTo(b.tip,7);
},120000);


