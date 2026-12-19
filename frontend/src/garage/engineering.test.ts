import {it,expect} from 'vitest';
import {defaults,evaluate,solids,overlap,collisions} from './engineering';
import {standard} from './model';
it('matches reference beam and quadratic drag',()=>{
 const r=evaluate({...defaults,width:10,height:10,span:100,force:10,modulus:100,wind:0,speed:10,density:1,area:1,cd:1});
 expect(r.drag).toBe(50);expect(r.power).toBe(500);expect(r.stress).toBeCloseTo(6);expect(r.deflection).toBeCloseTo(.04);
});
it('detects penetration and excludes touching and removed parts',()=>{
 const parts=standard(),items=solids(parts,100),a=items[0];
 expect(overlap(a,a)).toBe(true);
 expect(overlap(a,{...a,ring:a.ring.map(([x,y,z])=>[x,y,z+a.depth])})).toBe(false);
 parts.frame.installed=false;
 expect(solids(parts,100).some(b=>b.group==='frame')).toBe(false);
 expect(collisions(items).length).toBeGreaterThan(0);
});
