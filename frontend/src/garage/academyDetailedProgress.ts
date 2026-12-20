import {detailed} from './academyDetailed';
import {evaluateLab,labs,type LabResult} from './academyDetailedLabs';
export type DetailedProgress={lessons:Record<string,number[]>;labs:Record<string,Record<string,number>>};
export const blankDetailed=():DetailedProgress=>({lessons:{},labs:{}});
export function scoreDetailed(id:string,answers:number[]):number{
 const l=detailed.flat().find(l=>l.id===id);
 return l?l.questions.filter((q,i)=>answers[i]===q.answer).length:0;
}
export function lessonPassed(id:string,answers:number[]|undefined):boolean{
 const l=detailed.flat().find(l=>l.id===id);
 return !!l&&!!answers&&answers.length===l.questions.length&&scoreDetailed(id,answers)===l.questions.length;
}
export function labPassed(id:number,values:Record<string,number>|undefined):boolean{
 const lab=labs[id-1];
 return !!lab&&!!values&&lab.controls.every(x=>Number.isFinite(values[x.key])&&values[x.key]>=x.min&&values[x.key]<=x.max)&&evaluateLab(id,values).passed;
}
export function restoreDetailed(raw:string|null):DetailedProgress{
 const out=blankDetailed();
 try{
  const p:unknown=JSON.parse(raw??'{}');
  if(!p||typeof p!=='object'||Array.isArray(p))return out;
  const data=p as Partial<DetailedProgress>;
  for(const l of detailed.flat()){
   const a=data.lessons?.[l.id];
   if(Array.isArray(a)&&lessonPassed(l.id,a))out.lessons[l.id]=[...a];
  }
  for(let i=1;i<=labs.length;i++){
   const v=data.labs?.[String(i)];
   if(v&&typeof v==='object'&&!Array.isArray(v)&&labPassed(i,v))out.labs[i]=Object.fromEntries(labs[i-1].controls.map(x=>[x.key,v[x.key]]));
  }
 }catch{/* invalid or unavailable storage is not completion */}
 return out;
}
export function detailedCounts(p:DetailedProgress){
 const lessonCount=detailed.flat().filter(l=>lessonPassed(l.id,p.lessons[l.id])).length;
 const labCount=labs.filter((_,i)=>labPassed(i+1,p.labs[i+1])).length;
 let modules=0;
 for(let i=0;i<detailed.length;i++){if(detailed[i].every(l=>lessonPassed(l.id,p.lessons[l.id]))&&labPassed(i+1,p.labs[i+1]))modules++;else break}
 return {lessonCount,labCount,modules};
}
export function recordLesson(p:DetailedProgress,id:string,a:number[]):DetailedProgress{
 return lessonPassed(id,a)?{...p,lessons:{...p.lessons,[id]:[...a]}}:p;
}
export function recordLab(p:DetailedProgress,id:number,v:Record<string,number>):DetailedProgress{
 return labPassed(id,v)?{...p,labs:{...p.labs,[id]:Object.fromEntries(labs[id-1].controls.map(c=>[c.key,v[c.key]]))}}:p;
}
