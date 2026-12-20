import {describe,expect,it} from 'vitest';
import {detailed} from './academyDetailed';
import {defaultValues,evaluateLab,labs} from './academyDetailedLabs';
import {blankDetailed,detailedCounts,recordLab,recordLesson,restoreDetailed} from './academyDetailedProgress';
describe('Expanded Academy curriculum',()=>{
 it('provides 36 structured lessons, 72 questions and unique identifiers',()=>{
  expect(detailed).toHaveLength(12);expect(detailed.flat()).toHaveLength(36);
  expect(new Set(detailed.flat().map(l=>l.id)).size).toBe(36);
  for(const m of detailed){expect(m).toHaveLength(3);for(const l of m){expect(l.sections).toHaveLength(3);expect(l.example.length).toBeGreaterThanOrEqual(2);expect(l.questions).toHaveLength(2);for(const q of l.questions){expect(q.options[q.answer]).toBeTruthy();expect(q.why).toBeTruthy()}}}
 });
 it.each(labs.map((_,i)=>[i+1]))('module %i laboratory has a reachable challenge and nonpassing default',(id)=>{
  expect(evaluateLab(id,defaultValues(id)).passed).toBe(false);
  expect(evaluateLab(id,labs[id-1].solution).passed).toBe(true);
  for(const control of labs[id-1].controls){const v=labs[id-1].solution[control.key];expect(v).toBeGreaterThanOrEqual(control.min);expect(v).toBeLessThanOrEqual(control.max);expect(Math.abs((v-control.min)/control.step-Math.round((v-control.min)/control.step))).toBeLessThan(1e-6)}
 });
 it('calculates hover, Ohm, energy, current and orientation examples',()=>{
  expect(evaluateLab(1,labs[0].solution).metrics[0].value).toBe('17.66 N');
  expect(evaluateLab(3,labs[2].solution).metrics[1].value).toBe('30.0 mA');
  expect(evaluateLab(5,labs[4].solution).metrics[2].value).toBe('18.00 min');
  expect(evaluateLab(6,labs[5].solution).metrics[2].value).toBe('1.30 A');
  expect(evaluateLab(8,labs[7].solution).metrics[0].value).toBe('1.00 m/s');
 });
 it('requires correct answers and successful labs, in module sequence',()=>{
  let p=blankDetailed();p=recordLesson(p,'1.1',[0,0]);expect(detailedCounts(p).lessonCount).toBe(0);
  p=recordLab(p,1,defaultValues(1));expect(detailedCounts(p).labCount).toBe(0);
  for(const l of detailed[1])p=recordLesson(p,l.id,l.questions.map(q=>q.answer));
  p=recordLab(p,2,labs[1].solution);expect(detailedCounts(p)).toEqual({lessonCount:3,labCount:1,modules:0});
  for(const l of detailed[0])p=recordLesson(p,l.id,l.questions.map(q=>q.answer));
  p=recordLab(p,1,labs[0].solution);expect(detailedCounts(p).modules).toBe(2);expect(restoreDetailed(JSON.stringify(p))).toEqual(p);
 });
 it('rejects invalid stored evidence and safely handles corrupted JSON',()=>{
  expect(restoreDetailed('bad')).toEqual(blankDetailed());
  expect(restoreDetailed(JSON.stringify({lessons:{'1.1':[2,2]},labs:{1:{m:1.8,t:Infinity,tilt:0},2:{rx:9,fc:1,esc:1}}}))).toEqual(blankDetailed());
 });
 it('all twelve sequential modules can be completed and restored',()=>{
  let p=blankDetailed();
  for(const l of detailed.flat())p=recordLesson(p,l.id,l.questions.map(q=>q.answer));
  labs.forEach((l,i)=>{p=recordLab(p,i+1,l.solution)});
  expect(detailedCounts(restoreDetailed(JSON.stringify(p)))).toEqual({lessonCount:36,labCount:12,modules:12});
 });
});
