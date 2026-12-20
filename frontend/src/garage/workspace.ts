/** The workspace route is independent of the saved aircraft design. */
export const studioGroups = [
 {title:'Design & assembly',items:[
  {id:'assembly',label:'3D workbench',detail:'Concept assembly & component inspector',icon:'drone'},
  {id:'physical',label:'Aluminium assembly',detail:'Measured dimensions, materials and build records',icon:'wrench'},
  {id:'project',label:'Project & revisions',detail:'Aircraft selection, save, copy and history',icon:'clipboard'}]},
 {title:'Manufacturing',items:[
  {id:'manufacturing',label:'Manufacturing studio',detail:'Drawings, stock, cutting and assembly',icon:'wrench'},
  {id:'cad',label:'Advanced CAD',detail:'Solid geometry, exchange and tolerances',icon:'gear'},
  {id:'joints',label:'Precision joints',detail:'Fasteners, fits and assembly constraints',icon:'gear'}]},
 {title:'Engineering analysis',items:[
  {id:'studies',label:'Engineering studies',detail:'CFD, FEA, clearance and dimensions',icon:'bars'},
  {id:'contact',label:'Structural contact',detail:'Clamp mechanics, preload and fatigue',icon:'bars'},
  {id:'dynamics',label:'Structural dynamics',detail:'Modal, harmonic and transient analysis',icon:'bars'}]},
 {title:'Simulation & learning',items:[
  {id:'energy',label:'Energy bench',detail:'Virtual electrical load and endurance',icon:'battery'},
  {id:'academy',label:'Drone Academy',detail:'12 modules · 36 detailed lessons',icon:'clipboard'}]},
 {title:'Verification',items:[
  {id:'review',label:'Review & validation',detail:'Concept review, records and export',icon:'shield'}]}
] as const;
export type StudioId=typeof studioGroups[number]['items'][number]['id'];
export const studios=studioGroups.flatMap(group=>[...group.items]);
export function studioFromParams(params:URLSearchParams):StudioId{
 if(params.get('academy')==='1')return 'academy';
 const id=params.get('studio');
 return studios.find(item=>item.id===id)?.id??'assembly';
}
export function studioParams(params:URLSearchParams,id:StudioId){
 const next=new URLSearchParams(params);next.delete('academy');next.delete('studio');
 if(id==='academy')next.set('academy','1');else if(id!=='assembly')next.set('studio',id);
 return next;
}
