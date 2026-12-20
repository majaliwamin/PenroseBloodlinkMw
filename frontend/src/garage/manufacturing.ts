import {items,physicalIssues,type Physical,type Item,type Dimensions} from './physical';
export type Vec3=[number,number,number];
export type Face=Vec3[];
export type Mount={enabled:boolean;pitchX:number;pitchY:number;diameter:number;offsetX:number;offsetY:number};
export type Inspection={nominal:number;tolerance:number;actual:number;uncertainty:number;instrument:string;calibration:string;reference:string;reviewer:string;date:string;notes:string};
export type Manufacturing={mount:Mount;stock:{squareLength:number;roundLength:number;sheetWidth:number;sheetLength:number;kerf:number;trim:number};inspections:Record<string,Inspection>};
export const manufacturingDefaults=():Manufacturing=>({mount:{enabled:false,pitchX:25,pitchY:25,diameter:4,offsetX:0,offsetY:0},stock:{squareLength:6000,roundLength:6000,sheetWidth:1200,sheetLength:2400,kerf:3,trim:5},inspections:{}});
export const shop=(p:Physical):Manufacturing=>p.manufacturing??manufacturingDefaults();
export function mountIssues(d:Dimensions,m:Mount):string[]{
 if(!m.enabled)return [];
 const issues:string[]=[];
 if(m.pitchX<=m.diameter||m.pitchY<=m.diameter)issues.push('Holes touch or overlap.');
 if(Math.abs(m.offsetX)+m.pitchX/2+m.diameter/2>=d.mountWidth/2||Math.abs(m.offsetY)+m.pitchY/2+m.diameter/2>=d.mountWidth/2)issues.push('A hole touches or crosses the plate edge.');
 return issues;
}
const rect=(x:number,y:number,z:number,w:number,h:number):Vec3[]=>[[x-w/2,y-h/2,z],[x+w/2,y-h/2,z],[x+w/2,y+h/2,z],[x-w/2,y+h/2,z]];
const connect=(a:Face,b:Face):Face[]=>a.map((v,i)=>[v,a[(i+1)%a.length],b[(i+1)%a.length],b[i]]);
function box(w:number,h:number,l:number,center:Vec3=[0,0,0]):Face[]{
 const a=rect(center[0],center[1],center[2]-l/2,w,h),b=rect(center[0],center[1],center[2]+l/2,w,h);
 return [a.slice().reverse(),b,...connect(a,b)];
}
function hollow(outerA:Face,outerB:Face,innerA:Face,innerB:Face):Face[]{
 return [...connect(outerA,outerB),...connect(innerB,innerA),...connect(innerA,outerA),...connect(outerB,innerB)];
}
function circle(radius:number,z:number,n=32):Face{return Array.from({length:n},(_,i)=>[radius*Math.cos(i*2*Math.PI/n),radius*Math.sin(i*2*Math.PI/n),z]);}
function squareTube(length:number,w:number,t:number):Face[]{
 const f=hollow(rect(0,0,-length/2,w,w),rect(0,0,length/2,w,w),rect(0,0,-length/2,w-2*t,w-2*t),rect(0,0,length/2,w-2*t,w-2*t));
 return f.map(face=>face.map(([x,y,z])=>[z,x,y]));
}
function roundTube(length:number,d:number,t:number,horizontal:boolean):Face[]{
 const f=hollow(circle(d/2,-length/2),circle(d/2,length/2),circle(d/2-t,-length/2),circle(d/2-t,length/2));
 return horizontal?f.map(face=>face.map(([x,y,z])=>[z,x,y])):f;
}
// A plate split into four rectangular cells, each with a circular opening.
// The radial mesh includes rays to each cell corner so the outside is exact,
// with 32-segment circular bores (additional rays at corners).
function boredPlate(w:number,t:number,m:Mount):Face[]{
 const faces:Face[]=[];
 const lo=-w/2,hi=w/2,z0=-t/2,z1=t/2;
 const outer0=rect(0,0,z0,w,w),outer1=rect(0,0,z1,w,w);
 faces.push(...connect(outer0,outer1));
 for(const sx of [-1,1])for(const sy of [-1,1]){
  const x=m.offsetX+sx*m.pitchX/2,y=m.offsetY+sy*m.pitchY/2;
  const x0=sx<0?lo:m.offsetX,x1=sx<0?m.offsetX:hi,y0=sy<0?lo:m.offsetY,y1=sy<0?m.offsetY:hi;
  const angles=Array.from({length:32},(_,i)=>i*Math.PI/16);
  for(const cx of [x0,x1])for(const cy of [y0,y1])angles.push((Math.atan2(cy-y,cx-x)+2*Math.PI)%(2*Math.PI));
  const a=[...new Set(angles)].sort((u,v)=>u-v);
  const ring=(z:number,inside:boolean):Face=>a.map(q=>{
    const u=Math.cos(q),v=Math.sin(q);
    const distance=inside?m.diameter/2:Math.min(Math.abs(u)<1e-12?Infinity:(u>0?x1-x:x0-x)/u,Math.abs(v)<1e-12?Infinity:(v>0?y1-y:y0-y)/v);
    return [x+distance*u,y+distance*v,z];
  });
  const o0=ring(z0,false),o1=ring(z1,false),i0=ring(z0,true),i1=ring(z1,true);
  faces.push(...connect(i0,o0),...connect(o1,i1),...connect(i1,i0));
 }
 return faces;
}
function enclosure(w:number,h:number,l:number,t:number):Face[]{
 // Exact outside and wall dimensions; closed shell consists of six non-overlapping panels.
 return [...box(w,h,t,[0,0,-(l-t)/2]),...box(w,h,t,[0,0,(l-t)/2]),
 ...box(t,h,l-2*t,[-(w-t)/2,0,0]),...box(t,h,l-2*t,[(w-t)/2,0,0]),
 ...box(w-2*t,t,l-2*t,[0,-(h-t)/2,0]),...box(w-2*t,t,l-2*t,[0,(h-t)/2,0])];
}
export function localMesh(row:Item,d:Dimensions,m:Mount):Face[]{
 const [x,y,z]=row.bounds;
 if(!x||!y||!z)return [];
 if(row.id.startsWith('arm-'))return squareTube(x,y,d.armWall);
 if(row.id.startsWith('skid-'))return roundTube(x,y,d.landingWall,true);
 if(row.id.startsWith('leg-'))return roundTube(z,x,d.landingWall,false);
 if(row.id.startsWith('mount-')&&m.enabled&&!mountIssues(d,m).length)return boredPlate(x,z,m);
 if(row.id==='housing'||row.id==='payload')return enclosure(x,y,z,row.id==='housing'?d.housingWall:d.payloadWall);
 return box(x,y,z);
}
export function assemblyMesh(p:Physical,explode=0){
 const d=p.dimensions,m=shop(p).mount;
 return items(d).flatMap(row=>localMesh(row,d,m).map(points=>({id:row.id,material:row.material,points:points.map(([x,y,z]):Vec3=>{
   const c=Math.cos(row.angle),s=Math.sin(row.angle);
   return [x*c-y*s+row.center[0]*(1+explode),x*s+y*c+row.center[1]*(1+explode),z+row.center[2]*(1+explode)];
 })})));
}
export function mountNetMass(d:Dimensions,m:Mount){return d.mountWidth**2*d.mountThickness*0.0027-(m.enabled&&!mountIssues(d,m).length?4*Math.PI*(m.diameter/2)**2*d.mountThickness*0.0027:0);}
export type Cut={id:string;length:number};
export type Bar={cuts:Cut[];used:number;remaining:number};
// Exact minimum bar count via bounded search, on the small (six-cut) profile groups.
export function optimizeBars(cuts:Cut[],stock:number,kerf:number,trim:number){
 const cap=stock-2*trim, sorted=[...cuts].sort((a,b)=>b.length-a.length||a.id.localeCompare(b.id));
 if(cap<=0||kerf<0||trim<0||stock<=0)return {bars:[] as Bar[],unplaced:sorted};
 const unplaced=sorted.filter(c=>c.length+kerf>cap+1e-8),valid=sorted.filter(c=>!unplaced.includes(c));
 let best:Cut[][]=valid.map(c=>[c]);
 const used=(bar:Cut[])=>bar.reduce((sum,c)=>sum+c.length+kerf,0);
 function visit(i:number,bins:Cut[][]){
  if(i===valid.length){if(bins.length<best.length)best=bins.map(b=>[...b]);return;}
  if(bins.length>=best.length)return;
  const c=valid[i],seen=new Set<number>();
  for(const bin of bins){const u=used(bin);if(seen.has(u)||u+c.length+kerf>cap+1e-8)continue;seen.add(u);bin.push(c);visit(i+1,bins);bin.pop();}
  bins.push([c]);visit(i+1,bins);bins.pop();
 }
 visit(0,[]);
 return {bars:best.map(cuts=>({cuts,used:used(cuts)+2*trim,remaining:Math.max(0,stock-used(cuts)-2*trim)})),unplaced};
}
type SheetCut={id:string;width:number;length:number};
type Placement=SheetCut&{x:number;y:number};
type Free={x:number;y:number;width:number;length:number};
type Sheet={placements:Placement[];free:Free[]};
function nestVariant(cuts:SheetCut[],width:number,length:number,kerf:number,trim:number,variant:number){
 const sheets:Sheet[]=[],unplaced:SheetCut[]=[];
 const W=width-2*trim,H=length-2*trim;
 const sorted=[...cuts].sort((a,b)=>(variant%3===0?b.width*b.length-a.width*a.length:variant%3===1?Math.max(b.width,b.length)-Math.max(a.width,a.length):Math.min(b.width,b.length)-Math.min(a.width,a.length))||a.id.localeCompare(b.id));
 for(const cut of sorted){
  if(W<=0||H<=0||kerf<0||trim<0){unplaced.push(cut);continue;}
  const orientations=[cut,{...cut,width:cut.length,length:cut.width}];if(variant>=6)orientations.reverse();
  const fit=(r:Free)=>orientations.find(o=>o.width+kerf<=r.width+1e-8&&o.length+kerf<=r.length+1e-8);
  let chosen:Sheet|undefined,freeIndex=-1,oriented:SheetCut|undefined;
  for(const sheet of sheets){freeIndex=sheet.free.findIndex(r=>!!fit(r));if(freeIndex!==-1){chosen=sheet;oriented=fit(sheet.free[freeIndex]);break;}}
  if(!chosen){const r={x:trim,y:trim,width:W,length:H};oriented=fit(r);if(!oriented){unplaced.push(cut);continue;}chosen={placements:[],free:[r]};sheets.push(chosen);freeIndex=0;}
  const o=oriented!,r=chosen.free.splice(freeIndex,1)[0],ow=o.width+kerf,oh=o.length+kerf;
  chosen.placements.push({...o,x:r.x,y:r.y});
  if(variant%6<3){
  if(r.width-ow>1e-8)chosen.free.push({x:r.x+ow,y:r.y,width:r.width-ow,length:oh});
  if(r.length-oh>1e-8)chosen.free.push({x:r.x,y:r.y+oh,width:r.width,length:r.length-oh});
  }else{
  if(r.width-ow>1e-8)chosen.free.push({x:r.x+ow,y:r.y,width:r.width-ow,length:r.length});
  if(r.length-oh>1e-8)chosen.free.push({x:r.x,y:r.y+oh,width:ow,length:r.length-oh});
  }
 }
 return {sheets,unplaced,waste:sheets.length*width*length-sheets.reduce((sum,s)=>sum+s.placements.reduce((v,c)=>v+c.width*c.length,0),0)};
}
export function nestSheets(cuts:SheetCut[],width:number,length:number,kerf:number,trim:number){
 return Array.from({length:12},(_,i)=>nestVariant(cuts,width,length,kerf,trim,i)).sort((a,b)=>a.unplaced.length-b.unplaced.length||a.sheets.length-b.sheets.length||a.waste-b.waste)[0];
}
export function cuttingPlan(p:Physical){
 const d=p.dimensions,s=shop(p).stock,rows=items(d);
 const square=optimizeBars(rows.filter(r=>r.id.startsWith('arm-')).map(r=>({id:r.id,length:r.length})),s.squareLength,s.kerf,s.trim);
 const round=optimizeBars(rows.filter(r=>r.id.startsWith('skid-')||r.id.startsWith('leg-')).map(r=>({id:r.id,length:r.length})),s.roundLength,s.kerf,s.trim);
 const groups:Record<string,SheetCut[]>={};
 const add=(key:string,id:string,w:number,l:number)=>{(groups[key]??=[]).push({id,width:w,length:l});};
 for(const r of rows){
  if(r.id==='housing'||r.id==='payload'){
   const [x,y,z]=r.bounds,t=r.id==='housing'?d.housingWall:d.payloadWall,key='ABS '+t+' mm';
   for(let i=0;i<2;i++){add(key,r.id+'-face-'+i,x,y);add(key,r.id+'-side-'+i,y,z-2*t);add(key,r.id+'-end-'+i,x-2*t,z-2*t);}
  }else if(r.id.startsWith('plate-')||r.id.startsWith('mount-')||r.id==='tray'||r.id.startsWith('pad-')){
   add((r.material==='rubber'?'Rubber ':'Aluminium ')+r.bounds[2]+' mm',r.id,r.bounds[0],r.bounds[1]);
  }
 }
 return {square,round,sheets:Object.entries(groups).map(([key,cuts])=>({key,...nestSheets(cuts,s.sheetWidth,s.sheetLength,s.kerf,s.trim)}))};
}
export function features(row:Item,d:Dimensions,m:Mount){
 const f=[{id:'length',label:'Primary length',nominal:row.length},{id:'width',label:'Width / outside diameter',nominal:row.id.startsWith('leg-')?row.bounds[0]:row.bounds[1]},{id:'height',label:'Height / thickness',nominal:row.bounds[2]}].filter(x=>x.nominal>0);
 if(row.id.startsWith('arm-'))f.push({id:'wall',label:'Tube wall',nominal:d.armWall});
 if(row.id.startsWith('skid-')||row.id.startsWith('leg-'))f.push({id:'wall',label:'Tube wall',nominal:d.landingWall});
 if(row.id==='housing'||row.id==='payload')f.push({id:'wall',label:'Shell wall',nominal:row.id==='housing'?d.housingWall:d.payloadWall});
 if(row.id.startsWith('mount-')&&m.enabled&&!mountIssues(d,m).length)f.push({id:'pitchX',label:'Hole pitch X',nominal:m.pitchX},{id:'pitchY',label:'Hole pitch Y',nominal:m.pitchY},{id:'diameter',label:'Hole diameter',nominal:m.diameter});
 return f;
}
export function disposition(r:Inspection,current:number,tolerance:number){
 if(r.nominal!==current||r.tolerance!==tolerance)return 'Stale design / tolerance';
 const delta=Math.abs(r.actual-r.nominal);
 if(delta+r.uncertainty<=r.tolerance)return 'Within draft limits';
 if(delta-r.uncertainty>r.tolerance)return 'Outside draft limits';
 return 'Indeterminate';
}
export function manufacturingIssues(p:Physical){return [...physicalIssues(p.dimensions),...mountIssues(p.dimensions,shop(p).mount)];}
