import {cadSolids} from './cad';
import {bodies,exactPairs,motionCheck,trialFasteners} from './precision';
import type {Physical} from './physical';
self.onmessage=(e:MessageEvent<Physical>)=>{
 try{
  const p=e.data,parts=cadSolids(p);if(!parts.length)throw new Error('Resolve physical geometry or mount pattern first.');
  const hardware=trialFasteners(p,parts),solids=bodies([...parts,...hardware]);
  self.postMessage({pairs:exactPairs(solids),motion:motionCheck(p,solids),count:solids.length,hardware:hardware.length});
 }catch(e){self.postMessage({error:e instanceof Error?e.message:String(e)});}
};
