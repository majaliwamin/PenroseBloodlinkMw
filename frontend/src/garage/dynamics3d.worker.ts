import {runDynamics3d} from './dynamics3d';
import type {Physical} from './physical';
self.onmessage=(e:MessageEvent<Physical>)=>{try{self.postMessage({result:runDynamics3d(e.data)});}catch(e){self.postMessage({error:e instanceof Error?e.message:String(e)});}};
