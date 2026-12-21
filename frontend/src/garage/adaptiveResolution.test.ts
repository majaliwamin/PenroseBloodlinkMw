import {describe,it,expect} from 'vitest';
import {AdaptiveResolution,pixelRatioFor} from './adaptiveResolution';

describe('Adaptive resolution',()=>{
 it('caps physical framebuffer pixels while preserving native device-pixel sharpness',()=>{
  const ratio=pixelRatioFor(1920,1080,1,true);
  expect(ratio).toBe(1); // Native CSS sharpness takes priority over the soft budget.
  expect(pixelRatioFor(390,500,.8,true)).toBe(1);
  expect(pixelRatioFor(1920,1080,.55,true,true)).toBe(1);
  expect(pixelRatioFor(390,500,.8,true,false,2)).toBe(1.6);
 });
 it('lowers resolution gradually after sustained slow frames and respects its floor',()=>{
  const q=new AdaptiveResolution(false);
  for(let i=0;i<23;i++)expect(q.observe(35,49)).toBe(false);
  expect(q.observe(35,49)).toBe(true);
  expect(q.scale).toBe(.95);
  for(let i=0;i<240;i++)q.observe(35,50);
  expect(q.scale).toBe(.7);
 });
 it('recovers gradually only after three sustained fast windows and clears idle samples',()=>{
  const q=new AdaptiveResolution(true);
  expect(q.scale).toBe(.9);
  for(let i=0;i<23;i++)q.observe(35,49);
  q.reset();
  q.observe(5,33);
  expect(q.scale).toBe(.9);
  for(let i=0;i<71;i++)q.observe(5,33);
  expect(q.scale).toBe(.925);
 });
});
