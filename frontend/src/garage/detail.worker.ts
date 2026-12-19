import {volume} from './volume';
import {bladeFlow,timeline} from './transient';
self.onmessage=({data:d})=>{
 try{
   const {items,c,s,tab}=d;
   self.postMessage(tab===12?bladeFlow(items,c.station,c.rpm,c.steps,c.phase):tab===13?volume(items,s,c):timeline(items,c.rpm,c.phase));
 }catch(e){self.postMessage({error:String(e)})}
};
