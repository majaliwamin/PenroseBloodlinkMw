import {describe,it,expect} from 'vitest';
import {FrameMeter} from './frameMetrics';
describe('device render metrics',()=>{
 it('measures first frame and active render cadence, excludes idle gaps',()=>{
  const meter=new FrameMeter(0);
  expect(meter.draw(750)).toEqual({firstFrameMs:750,fps:null,p95Ms:null});
  let result;
  for(let n=1;n<=30;n++)result=meter.draw(750+n*34);
  expect(result).toEqual({firstFrameMs:750,fps:29,p95Ms:34});
  expect(meter.idle()).toEqual({firstFrameMs:750,fps:null,p95Ms:null});
  expect(meter.draw(100000)).toBeUndefined();
 });
});
