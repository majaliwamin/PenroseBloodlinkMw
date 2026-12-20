import {describe,it,expect} from 'vitest';
import {curriculum} from './academyCurriculum';
import {ASSEMBLY_STEPS,assemblyGroup,COMPONENTS,WIRING,LABS,MATH,grade,emptyEntry,restoreProgress,updateProgress,canComplete,initialFlight,flightStep,neutral,type Progress,type Flight,type Controls} from './academy';
import {items,newPhysical} from './physical';
describe('academy curriculum',()=>{
 it('has twelve sequential modules with three complete lessons, practical activities and distinct questions each',()=>{
  expect(curriculum.map(m=>m.id)).toEqual(Array.from({length:12},(_,i)=>i+1));
  for(const m of curriculum){expect(m.theory).toHaveLength(3);expect(m.practical).toHaveLength(3);expect(m.quiz).toHaveLength(3);expect(m.checkpoint).toBeTruthy();for(const q of m.quiz){expect(new Set(q.options).size).toBe(3);expect(q.options[q.correct]).toBe(q.explanation)}}
 });
 it('grades actual answers, including missing answers',()=>{for(const m of curriculum){expect(grade(m.id,m.quiz.map(q=>q.correct))).toBe(3);expect(grade(m.id,[])).toBe(0);expect(grade(m.id,m.quiz.map(q=>(q.correct+1)%3))).toBe(0)}expect(grade(0,[0,0,0])).toBe(0)});
 it('maps all current physical rows into virtual assembly groups and covers all eight component explanations',()=>{
  const groups=new Set(items(newPhysical().dimensions).map(r=>assemblyGroup(r.id)));
  expect(groups).toEqual(new Set(ASSEMBLY_STEPS.map(s=>s.id)));expect(COMPONENTS).toHaveLength(8);
 });
 it('uses unique symbolic wiring connections; all numeric examples have finite answers and units',()=>{expect(new Set(WIRING.map(p=>p[0])).size).toBe(WIRING.length);expect(new Set(WIRING.map(p=>p[1])).size).toBe(WIRING.length);expect(MATH.every(m=>Number.isFinite(m.answer)&&!!m.unit&&m.tolerance>0)).toBe(true)});
});
describe('learning-only progression',()=>{
 const full={read:true,passed:true,score:3,exercise:true,lab:true,complete:true,notes:''};
 it('rejects skipping previous modules and partial knowledge or lab work',()=>{
  expect(canComplete(2,full,{})).toBe(false);expect(canComplete(1,{...full,lab:false},{})).toBe(false);
  expect(canComplete(1,{...full,score:2},{})).toBe(false);expect(canComplete(1,{...full,exercise:false},{})).toBe(false);
 });
 it('permits all twelve in sequence and invalidates downstream completion if a prerequisite is withdrawn',()=>{
  let p:Progress={};for(const m of curriculum){expect(canComplete(m.id,full,p)).toBe(true);p=updateProgress(p,m.id,full)}
  expect(Object.values(p).filter(e=>e.complete)).toHaveLength(12);p=updateProgress(p,1,{read:false});
  expect(Object.values(p).some(e=>e.complete)).toBe(false);
 });
 it('handles malformed, out-of-order and exaggerated persisted data',()=>{
  expect(restoreProgress('{')).toEqual({});expect(restoreProgress('[]')).toEqual({});expect(restoreProgress(JSON.stringify({'2':full}))[2].complete).toBe(false);
  const p=restoreProgress(JSON.stringify({'1':{...full,passed:'yes',score:999,notes:'x'.repeat(2000)},'13':full}));
  expect(p[1].passed).toBe(false);expect(p[1].complete).toBe(false);expect(p[1].notes).toHaveLength(1500);expect(p[13]).toBeUndefined();
 });
 it('has explicit required practical virtual labs',()=>{expect(Object.keys(LABS).map(Number)).toEqual([1,2,3,4,5,6,8,9,10]);expect(emptyEntry().complete).toBe(false)});
});
function run(s:Flight,c:Controls,seconds:number){for(let n=0;n<seconds*20;n++)s=flightStep(s,c,.05);return s}
describe('simplified virtual trainer',()=>{
 it('can take off, hover and land, passing only after a proper landing',()=>{
  let s=run(initialFlight(),{...neutral,throttle:1},1.6);
  expect(s.alt).toBeGreaterThan(1);expect(s.alt).toBeLessThan(3);
  s=run(s,{...neutral,throttle:.5},8);expect(s.hovered).toBe(true);expect(s.passed).toBe(false);
  s=run(s,neutral,5);expect(s.alt).toBe(0);expect(s.passed).toBe(true);expect(s.failed).toBe(false);
 });
 it('does not pass ground idle or immediate landing',()=>{expect(run(initialFlight(),neutral,10).passed).toBe(false);const s=run(run(initialFlight(),{...neutral,throttle:1},1),neutral,3);expect(s.passed).toBe(false)});
 it('fails outside boundaries and stops moving after failure',()=>{const s=run(initialFlight(),{...neutral,throttle:1},15);expect(s.failed).toBe(true);expect(flightStep(s,neutral,.05)).toEqual(s)});
 it('rotates movement with heading and rejects nonfinite inputs',()=>{const s={...initialFlight(),alt:2,heading:90};const n=run(s,{...neutral,throttle:.5,pitch:1},1);expect(n.x).toBeGreaterThan(1);expect(Math.abs(n.y)).toBeLessThan(.001);expect(flightStep(s,{...neutral,yaw:NaN},.05)).toEqual(s)});
});
