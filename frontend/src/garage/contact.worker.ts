import {runContact} from './contact';
import type {Physical} from './physical';
self.onmessage=(e:MessageEvent<Physical>)=>{try{const a=runContact(e.data),b=runContact(e.data,1);self.postMessage({base:a,refined:b});}catch(e){self.postMessage({error:e instanceof Error?e.message:String(e)});}};
