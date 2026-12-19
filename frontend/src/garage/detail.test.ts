import {it,expect} from 'vitest';
import {standard} from './model';
import {solids,defaults} from './engineering';
import {volume} from './volume';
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
it('solves a bonded solid assembly',()=>{
 const r=volume(bodies,defaults);
 expect(r.tip).toBeGreaterThan(0);expect(r.residual).toBeLessThan(.001);
},30000);
