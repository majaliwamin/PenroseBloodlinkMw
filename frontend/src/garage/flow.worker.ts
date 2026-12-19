import {flow} from './numerical';
self.onmessage=({data})=>{
 try{self.postMessage(flow(data.items,data.grid,data.steps))}
 catch(e){self.postMessage({error:String(e)})}
};
