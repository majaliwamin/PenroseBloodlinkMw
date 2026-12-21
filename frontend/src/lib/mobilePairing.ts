export type PairPurpose='flight'|'field';
export type PairSession={pair_id:string;expires_in_seconds:number;connect_url:string;qr_svg_data:string};
export type PhonePairing={pair_id:string;purpose:PairPurpose;device_token:string;server_time_ms:number;sequence:number;command_id:number;telemetry_sequence:number};
export class PairingError extends Error{constructor(public status:number,message:string){super(message);}}
export const pairingGone=(status:number)=>status===401||status===404||status===410;
const key=(purpose:PairPurpose,side:'phone'|'desktop')=>'penrose-mobile-pairing-v2:'+purpose+':'+side;
function read(key:string){try{return sessionStorage.getItem(key);}catch{return null;}}
function write(key:string,value:string|null){try{if(value===null)sessionStorage.removeItem(key);else sessionStorage.setItem(key,value);}catch{/* private browser storage unavailable */}}
export function forgetPhone(purpose:PairPurpose){write(key(purpose,'phone'),null);}
export function rememberDesktop(purpose:PairPurpose,pair:PairSession|null){write(key(purpose,'desktop'),pair?.pair_id??null);}
export function restoreDesktop(purpose:PairPurpose):PairSession|null{
 const pair_id=read(key(purpose,'desktop'));
 return pair_id?{pair_id,expires_in_seconds:0,connect_url:'',qr_svg_data:''}:null;
}
let pending:{code:string;promise:Promise<PhonePairing>}|null=null;
let resuming:{token:string;promise:Promise<PhonePairing>}|null=null;
export async function timedFetch(url:string,options:RequestInit,ms:number){
 const controller=new AbortController();const timer=setTimeout(()=>controller.abort(),ms);
 try{return await fetch(url,{...options,signal:controller.signal});}finally{clearTimeout(timer);}
}
async function post(path:string,body:unknown,token?:string){
 const response=await timedFetch('/api/mobile-pairing/'+path,{method:'POST',headers:{'Content-Type':'application/json',...(token?{Authorization:'Bearer '+token}:{})},body:JSON.stringify(body)},15000);
 const data=await response.json().catch(()=>({}));
 if(!response.ok)throw new PairingError(response.status,typeof data.detail==='string'?data.detail:'Connection unavailable.');
 return data;
}
export async function resumePhone(purpose:PairPurpose,token:string):Promise<PhonePairing>{
 const data=await post('resume',{},token);
 if(data.purpose!==purpose)throw new PairingError(400,'Incorrect pairing mode.');
 return {...data,device_token:token};
}
export async function openPhone(purpose:PairPurpose,code:string|null,label:string):Promise<PhonePairing>{
 if(code){
  if(pending?.code!==code){
   const promise=post('connect',{pairing_code:code,device_label:label}).then(data=>{
    if(data.purpose!==purpose)throw new PairingError(400,'Incorrect pairing mode.');
    write(key(purpose,'phone'),data.device_token);
    return {...data,sequence:0,command_id:0,telemetry_sequence:-1};
   });
   pending={code,promise};
   void promise.catch(()=>{if(pending?.code===code)pending=null;});
  }
  return pending.promise;
 }
 const token=read(key(purpose,'phone'));
 if(!token)throw new PairingError(410,'Scan a QR code from your desktop to pair this browser.');
 if(resuming?.token===token)return resuming.promise;
 const promise=resumePhone(purpose,token);resuming={token,promise};
 void promise.then(()=>{if(resuming?.promise===promise)resuming=null;},()=>{if(resuming?.promise===promise)resuming=null;});
 return promise;
}
