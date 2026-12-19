import {it,expect} from 'vitest';
import {frame,rotor,disks,gap,conflicts,gdt,settings} from './systems';
import {defaults,solids,type Solid} from './engineering';
import {standard} from './model';
it('uses six disks and scales ideal thrust with rpm squared',()=>{
 const ds=disks(solids(standard(),100));expect(ds).toHaveLength(6);
 expect(rotor(ds[0],1200,.1,1).thrust).toBeCloseTo(4*rotor(ds[0],600,.1,1).thrust);
 expect(rotor(ds[0],0,.1,1).wake).toBe(0);
});
it('checks full rotation and vertical separation',()=>{
 const d={x:0,y:0,r:2,lo:0,hi:1};
 const b:Solid={group:'arms',ring:[[1,1,1],[2,1,1],[2,2,1],[1,2,1]],depth:1};
 expect(gap(d,b)).toBe(0);expect(gap({...d,lo:3,hi:4},b)).toBe(2);
 const p=standard();p.propellers.y=-.4;
 expect(conflicts(solids(p,100),0).length).toBeGreaterThan(0);
});
it('recovers exact arm root moment and symmetric deflections',()=>{
 const r=frame(defaults,100,1)!;expect(r.stress).toHaveLength(18);
 expect(r.stress[2].value).toBeCloseTo(6*defaults.force*defaults.span/(defaults.width*defaults.height**2),6);
 r.tips.forEach(v=>expect(v).toBeCloseTo(r.tips[0],7));
 expect(frame(defaults,100,2)!.tips[0]).toBeGreaterThan(r.tips[0]);
});
it('checks sampled position in a prealigned datum frame',()=>{
 expect(gdt(settings)).toBeNull();
 expect(gdt({...settings,points:'0,0,0\n0.1,0,1'})?.status).toBe('Indeterminate');
 expect(gdt({...settings,points:'0,0,0\n0.3,0.4,1'})?.position).toBe(1);
});
