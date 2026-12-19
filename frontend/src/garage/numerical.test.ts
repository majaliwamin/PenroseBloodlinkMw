import {expect,it} from 'vitest';
import {beam,sweep,inspect,flow} from './numerical';
import {defaults,evaluate,type Solid} from './engineering';
const a:Solid={group:'frame',ring:[[0,0,1],[1,0,1],[1,1,1],[0,1,1]],depth:1};
it('captures a crossing with clear endpoints',()=>{
 const b:Solid={...a,ring:a.ring.map(([x,y,z])=>[x+3,y,z])};
 expect(sweep(a,b,[5,0,0])).toEqual({start:.4,end:.8});
 expect(sweep(a,b,[5,0,5])).toBeNull();
});
it('matches beam reference with several meshes',()=>{
 for(const n of [4,12,24]){
 const nodes=beam(defaults,n);
 expect(nodes[n].displacement).toBeCloseTo(evaluate(defaults).deflection,6);
 expect(nodes[0].stress).toBeCloseTo(evaluate(defaults).stress,5);
 }
});
it('guards uncertain measurements',()=>{
 expect(inspect(10,10.09,.1,.02)).toBe('Indeterminate');
 expect(inspect(10,10.01,.1,.02)).toBe('Within limits');
 expect(inspect(10,10.13,.1,.02)).toBe('Outside limits');
});
it('resolves an obstacle and develops a nonuniform flow',()=>{
 const r=flow([a],12,20);
 expect(r.occupied).toBeGreaterThan(0);
 expect(Math.max(...r.speed)).toBeGreaterThan(1);
 expect(r.speed[0]).toBeCloseTo(1,4);
});
