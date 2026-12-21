import {describe,it,expect} from 'vitest';
import {AdaptiveResolution,pixelRatioFor} from './adaptiveResolution';
describe('Adaptive resolution',()=>{
 it('caps mobile framebuffer pixel count without modifying camera aspect',()=>{
  const scale=pixelRatioFor(1920,1080,1,true);
  expect(1920*1080*scale**2).toBeCloseTo(480000);
  expect(pixelRatioFor(390,500,.8,true)).toBe(.8);
  expect(pixelRatioFor(1920,1080,.55,true,true)).toBe(1);
 });
 it('lowers resolution after sustained slow frames and never goes below its limit',()=>{
  const q=new AdaptiveResolution(false);
  for(let i=0;i<23;i++)expect(q.observe(35,49)).toBe(false);
  expect(q.observe(35,49)).toBe(true);expect(q.scale).toBe(.9);
  for(let i=0;i<240;i++)q.observe(35,50);
  expect(q.scale).toBe(.55);
 });
 it('recovers gradually only after sustained fast frames and clears idle samples',()=>{
  const q=new AdaptiveResolution(true);
  for(let i=0;i<23;i++)q.observe(35,49);
  q.reset();q.observe(5,33);expect(q.scale).toBe(.8);
  for(let i=0;i<72;i++)q.observe(5,33);
  expect(q.scale).toBe(.85);
 });
});
