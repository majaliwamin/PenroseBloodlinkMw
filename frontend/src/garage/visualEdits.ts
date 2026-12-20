/** Detailed model overrides are visual only; they do not alter engineering inputs. */
export type VisualEdit={installed:boolean;x:number;y:number;z:number;angle:number;scale:number;color:string};
export type VisualEdits=Record<string,VisualEdit>;
export type VisualComponent={id:string;part:import('./model').PartId;label:string;kind:'assembly'|'detail'|'connection';station?:number;parentId?:string;material?:string;fromId?:string;toId?:string;protects?:string};
export const visualDefault=():VisualEdit=>({installed:true,x:0,y:0,z:0,angle:0,scale:1,color:''});
export const visualKey=/^[a-zA-Z0-9:_.,-]{1,120}$/;
export function cleanVisualEdits(raw:unknown):VisualEdits{
 const out:VisualEdits={};
 if(!raw||typeof raw!=='object'||Array.isArray(raw))return out;
 for(const [id,item] of Object.entries(raw).slice(0,1500)){
  if(!visualKey.test(id)||!item||typeof item!=='object'||Array.isArray(item))continue;
  const e=item as Partial<VisualEdit>;
  if(typeof e.installed!=='boolean'||typeof e.color!=='string'||(e.color!==''&&!/^#[0-9a-fA-F]{6}$/.test(e.color)))continue;
  if(![e.x,e.y,e.z,e.angle,e.scale].every(n=>typeof n==='number'&&Number.isFinite(n)))continue;
  if(Math.abs(e.x!)>2||Math.abs(e.y!)>2||Math.abs(e.z!)>2||Math.abs(e.angle!)>180||e.scale!<.4||e.scale!>1.6)continue;
  out[id]={installed:e.installed,x:e.x!,y:e.y!,z:e.z!,angle:e.angle!,scale:e.scale!,color:e.color};
 }
 return out;
}
export function patchVisual(edits:VisualEdits,id:string,patch:Partial<VisualEdit>):VisualEdits{
 if(!visualKey.test(id))return edits;
 const next={...(edits[id]??visualDefault()),...patch};
 const valid=cleanVisualEdits({[id]:next})[id];if(!valid)return edits;
 if(JSON.stringify(valid)===JSON.stringify(visualDefault())){const copy={...edits};delete copy[id];return copy}
 return {...edits,[id]:valid};
}
