import {cadSolids,cadSettings,solid,validateSolid,world,type Solid} from './cad';
import {shop,type Vec3,type Face} from './manufacturing';
import type {Physical,Item} from './physical';
export type Inspection={x:number;y:number;u:number;datum:string;instrument:string;reference:string;signature:string};
export type PrecisionPlan={mount:number;hole:number;hardware:boolean;headAF:number;headHeight:number;washerOD:number;washerID:number;washerThickness:number;nutAF:number;nutHeight:number;threadPitch:number;torque:number;kMin:number;kMax:number;mu:number;proofMPa:number;stiffnessRatio:number;axialLoad:number;shearLoad:number;positionTolerance:number;inspection:Record<string,Inspection>;motion:'fixed'|'slide'|'revolute'|'cylindrical';travel:number;rotation:number;moving:'plate'|'bolt'};
export const precisionDefaults=():PrecisionPlan=>({mount:0,hole:0,hardware:false,headAF:5.5,headHeight:2,washerOD:7,washerID:3.5,washerThickness:.5,nutAF:5.5,nutHeight:2.4,threadPitch:.5,torque:0,kMin:.15,kMax:.25,mu:.2,proofMPa:0,stiffnessRatio:.2,axialLoad:0,shearLoad:0,positionTolerance:.5,inspection:{},motion:'slide',travel:30,rotation:30,moving:'plate'});
export const precisionSettings=(p:Physical)=>p.precision??precisionDefaults();
const add=(a:Vec3,b:Vec3):Vec3=>[a[0]+b[0],a[1]+b[1],a[2]+b[2]];
const sub=(a:Vec3,b:Vec3):Vec3=>[a[0]-b[0],a[1]-b[1],a[2]-b[2]];
const mul=(a:Vec3,s:number):Vec3=>[a[0]*s,a[1]*s,a[2]*s];
const dot=(a:Vec3,b:Vec3)=>a[0]*b[0]+a[1]*b[1]+a[2]*b[2];
const cross=(a:Vec3,b:Vec3):Vec3=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];
const norm=(a:Vec3)=>Math.hypot(...a);
const unit=(a:Vec3)=>mul(a,1/norm(a));
const mean=(a:Vec3[])=>mul(a.reduce(add,[0,0,0]),1/a.length);
const EPS=1e-7;
type Bounds={lo:Vec3;hi:Vec3};
const bounds=(v:Vec3[]):Bounds=>({lo:[0,1,2].map(i=>Math.min(...v.map(x=>x[i]))) as Vec3,hi:[0,1,2].map(i=>Math.max(...v.map(x=>x[i]))) as Vec3});
const overlap=(a:Bounds,b:Bounds)=>a.lo.every((x,i)=>Math.min(a.hi[i],b.hi[i])-Math.max(x,b.lo[i])>EPS);
type Plane={n:Vec3;d:number};
export type Cell={faces:Face[];v:Vec3[];planes:Plane[];bounds:Bounds;volume:number};
function cell(faces:Face[]):Cell{
 const v=faces.flat(),center=mean(v),planes=faces.map(f=>{let n=unit(cross(sub(f[1],f[0]),sub(f[2],f[0])));if(dot(n,sub(center,f[0]))>0)n=mul(n,-1);return {n,d:dot(n,f[0])};});
 return {faces,v,planes,bounds:bounds(v),volume:polyVolume(faces)};
}
function polyVolume(f:Face[]){if(!f.length)return 0;const c=mean(f.flat());let v=0;for(const p of f)for(let i=1;i<p.length-1;i++)v+=Math.abs(dot(sub(p[0],c),cross(sub(p[i],c),sub(p[i+1],c))))/6;return v;}
const bridge=(a:Face,b:Face):Face[]=>a.map((v,i)=>[v,a[(i+1)%a.length],b[(i+1)%a.length],b[i]]);
// The CAD stock family consists of constant-section extrusions. Each cap triangle
// extrudes to a convex triangular prism; interiors are disjoint. Verify the volume
// before trusting this decomposition. Unknown geometry fails closed.
export function decompose(s:Solid):Cell[]{
 const axis=s.id.startsWith('arm-')||s.id.startsWith('skid-')?0:2;
 const z0=Math.min(...s.vertices.map(v=>v[axis])),z1=Math.max(...s.vertices.map(v=>v[axis]));
 const cap=s.triangles.filter(t=>t.every(i=>Math.abs(s.vertices[i][axis]-z0)<EPS));
 const cells=cap.map(t=>{
  const a=t.map(i=>[...s.vertices[i]] as Vec3),b=a.map(v=>{const q=[...v] as Vec3;q[axis]=z1;return q});
  return cell([a,b,...bridge(a,b)].map(f=>f.map(v=>world(s,v))));
 });
 const chk=validateSolid(s),sum=cells.reduce((v,c)=>v+c.volume,0);
 if(!chk.valid||!cells.length||Math.abs(sum-chk.mm3)>Math.max(1e-5,chk.mm3*1e-7))throw new Error('Unsupported or inconsistent extrusion: '+s.id);
 return cells;
}
function unique(a:Vec3[]){return a.filter((p,i)=>a.findIndex(q=>norm(sub(p,q))<EPS)===i);}
function clip(faces:Face[],plane:Plane):Face[]{
 const next:Face[]=[],cut:Vec3[]=[];
 let inside=false,outside=false;
 for(const f of faces){const p:Face=[];for(let i=0;i<f.length;i++){const a=f[i],b=f[(i+1)%f.length],da=dot(plane.n,a)-plane.d,db=dot(plane.n,b)-plane.d;
  if(da<=EPS){p.push(a);inside=true;}else outside=true;
  if((da>EPS)!==(db>EPS)){const q=add(a,mul(sub(b,a),da/(da-db)));p.push(q);cut.push(q);}
 }const u=unique(p);if(u.length>=3)next.push(u);}
 if(!inside)return [];
 if(outside){const ring=unique(cut);if(ring.length>=3){const c=mean(ring),u=unit(sub(ring[0],c)),v=cross(plane.n,u);ring.sort((a,b)=>Math.atan2(dot(sub(a,c),v),dot(sub(a,c),u))-Math.atan2(dot(sub(b,c),v),dot(sub(b,c),u)));next.push(ring);}}
 return next;
}
export function cellIntersection(a:Cell,b:Cell){if(!overlap(a.bounds,b.bounds))return 0;let f=a.faces;for(const p of b.planes){f=clip(f,p);if(!f.length)return 0;}return polyVolume(f);}
export function intersection(a:Cell[],b:Cell[]){let v=0;for(const p of a)for(const q of b)v+=cellIntersection(p,q);return v;}
export type Body={solid:Solid;cells:Cell[];bounds:Bounds};
export function bodies(solids:Solid[]):Body[]{return solids.map(s=>({solid:s,cells:decompose(s),bounds:bounds(s.vertices.map(v=>world(s,v)))}));}
export function exactPairs(bs:Body[]){const out:{a:string;b:string;mm3:number}[]=[];for(let i=0;i<bs.length;i++)for(let j=i+1;j<bs.length;j++){const a=bs[i],b=bs[j];if(!overlap(a.bounds,b.bounds))continue;const mm3=intersection(a.cells,b.cells);if(mm3>1e-6)out.push({a:a.solid.id,b:b.solid.id,mm3});}return out.sort((a,b)=>b.mm3-a.mm3);}
const ring=(radius:number,z:number,n=32):Face=>Array.from({length:n},(_,i)=>[radius*Math.cos(2*Math.PI*i/n),radius*Math.sin(2*Math.PI*i/n),z]);
function cylinder(radius:number,h:number,n=32,bore=0):Face[]{
 const outer=(z:number):Face=>n===6&&bore?ring(radius,z,6).flatMap((v,i,all)=>Array.from({length:6},(_,k)=>add(v,mul(sub(all[(i+1)%6],v),k/6)))):ring(radius,z,n);
 const a=outer(-h/2),b=outer(h/2);
 if(!bore)return [a,b,...bridge(a,b)];
 const inner=(z:number):Face=>a.map(v=>{const theta=Math.atan2(v[1],v[0]);return [bore*Math.cos(theta),bore*Math.sin(theta),z]});
 const c=inner(-h/2),d=inner(h/2);return [...bridge(a,b),...bridge(c,d),...bridge(a,c),...bridge(b,d)];
}
export function hardwareIssues(p:Physical){
 const c=cadSettings(p),j=precisionSettings(p),m=shop(p).mount,d=c.boltDiameter;
 const issues:string[]=[];
 if(!m.enabled)issues.push('Enable a valid provisional four-hole pattern.');
 if(j.washerID<=d||j.washerOD<=j.washerID)issues.push('Washer bore must exceed shaft and outside diameter must exceed bore.');
 if(j.headAF<=d||j.nutAF<=d*1.04)issues.push('Head/nut flats must exceed trial shaft/bore.');
 if(j.threadPitch>=d)issues.push('Thread pitch must be smaller than nominal diameter.');
 return issues;
}
export function trialFasteners(p:Physical,solids=cadSolids(p)):Solid[]{
 const j=precisionSettings(p),c=cadSettings(p),m=shop(p).mount;
 if(!j.hardware||hardwareIssues(p).length)return [];
 const plate=solids.find(s=>s.id==='mount-'+j.mount);if(!plate)return [];
 const d=c.boltDiameter,x=m.offsetX+(j.hole%2?1:-1)*m.pitchX/2+c.offsetX,y=m.offsetY+(j.hole>=2?1:-1)*m.pitchY/2+c.offsetY;
 const top=p.dimensions.mountThickness/2,under=top+j.washerThickness,lower=-top-j.washerThickness;
 const make=(id:string,r:number,h:number,z:number,n=32,bore=0)=>{const row:Item={...plate.row,id,name:id.replaceAll('-',' '),material:'steel',bounds:[2*r,2*r,h],center:world(plate,[x,y,z]),length:h,massG:0,size:'Trial hardware'};return solid(row,cylinder(r,h,n,bore));};
 // Head and shaft are touching sub-solids of one bolt; nut bore is schematic, no helical thread.
 return [make('trial-bolt-shaft',d/2,c.boltLength,under-c.boltLength/2),make('trial-bolt-head',j.headAF/Math.sqrt(3),j.headHeight,under+j.headHeight/2,6),
 make('trial-washer-upper',j.washerOD/2,j.washerThickness,top+j.washerThickness/2,32,j.washerID/2),
 make('trial-washer-lower',j.washerOD/2,j.washerThickness,-top-j.washerThickness/2,32,j.washerID/2),
 make('trial-nut',j.nutAF/Math.sqrt(3),j.nutHeight,lower-j.nutHeight/2,6,d*.52)];
}
export function mechanics(p:Physical){
 const j=precisionSettings(p),d=cadSettings(p).boltDiameter,area=Math.PI/4*(d-.9382*j.threadPitch)**2;
 const valid=j.kMin>0&&j.kMax>=j.kMin&&j.threadPitch<d&&area>0;
 if(!valid)return null;
 const low=j.torque*1000/(j.kMax*d),high=j.torque*1000/(j.kMin*d);
 const clamp=Math.max(0,low-(1-j.stiffnessRatio)*j.axialLoad),bolt=Math.max(high+j.stiffnessRatio*j.axialLoad,j.axialLoad),
  slip=j.mu*clamp,stress=bolt/area,proof=j.proofMPa*area,grip=p.dimensions.mountThickness+2*j.washerThickness,
  threadProjection=cadSettings(p).boltLength-grip-j.nutHeight;
 return {area,low,high,clamp,bolt,slip,stress,proof,grip,threadProjection,separation:clamp===0,slipRisk:j.shearLoad>slip,proofRisk:j.proofMPa>0?bolt>proof:null};
}
export function inspectionSignature(p:Physical){const m=shop(p).mount,j=precisionSettings(p);return JSON.stringify([p.dimensions.mountWidth,p.dimensions.mountThickness,m.enabled,m.pitchX,m.pitchY,m.diameter,m.offsetX,m.offsetY,j.positionTolerance]);}
export function positionCheck(r:Inspection,tolerance:number){const value=2*Math.hypot(r.x,r.y),u=2*r.u;return {value,lower:Math.max(0,value-u),upper:value+u,status:value+u<=tolerance?'Within draft position limit':value-u>tolerance?'Outside draft position limit':'Indeterminate'};}
// Continuous SAT for fixed orientation linear translation of convex cells. Open
// intervals exclude surface contact; crossing time is a numerical boundary.
function axes(a:Cell,b:Cell){
 const edge=(c:Cell)=>c.faces.flatMap(f=>f.map((v,i)=>sub(f[(i+1)%f.length],v)));
 return [...a.planes.map(p=>p.n),...b.planes.map(p=>p.n),...edge(a).flatMap(u=>edge(b).map(v=>cross(u,v)))].filter(n=>norm(n)>EPS).map(unit);
}
export function sweptInterval(a:Cell,b:Cell,delta:Vec3):[number,number]|null{
 const moved={lo:a.bounds.lo.map((v,i)=>Math.min(v,v+delta[i])) as Vec3,hi:a.bounds.hi.map((v,i)=>Math.max(v,v+delta[i])) as Vec3};
 if(!overlap(moved,b.bounds))return null;
 let low=0,high=1;
 for(const n of axes(a,b)){
  const av=a.v.map(v=>dot(n,v)),bv=b.v.map(v=>dot(n,v)),amin=Math.min(...av),amax=Math.max(...av),bmin=Math.min(...bv),bmax=Math.max(...bv),speed=dot(n,delta);
  if(Math.abs(speed)<EPS){if(amax<=bmin+EPS||bmax<=amin+EPS)return null;continue;}
  const t0=(bmin-amax+EPS)/speed,t1=(bmax-amin-EPS)/speed;
  low=Math.max(low,Math.min(t0,t1));high=Math.min(high,Math.max(t0,t1));if(high-low<=1e-10)return null;
 }return [low,high];
}
function pose(s:Solid,z:number,theta:number):Solid{return {...s,row:{...s.row,center:add(s.row.center,[0,0,z]),angle:s.row.angle+theta}};}
export function motionCheck(p:Physical,bs:Body[]){
 const j=precisionSettings(p),moving=bs.filter(b=>j.moving==='plate'?b.solid.id==='mount-'+j.mount:b.solid.id.startsWith('trial-bolt-'));
 if(!moving.length)return null;
 const fixed=bs.filter(b=>!moving.includes(b)),travel=j.motion==='slide'||j.motion==='cylindrical'?j.travel:0,rotation=j.motion==='revolute'||j.motion==='cylindrical'?j.rotation*Math.PI/180:0;
 // From displaced start to nominal assembled position, no arbitrary repositioning.
 const frames=Array.from({length:j.motion==='fixed'?1:21},(_,i)=>{const t=j.motion==='fixed'?1:i/20,mb=bodies(moving.map(b=>pose(b.solid,travel*(1-t),rotation*(1-t))));const hits=mb.flatMap(a=>fixed.flatMap(b=>{if(!overlap(a.bounds,b.bounds))return [];const v=intersection(a.cells,b.cells);return v>1e-6?[{id:b.solid.id,volume:v}]:[]}));return {t,count:hits.length,mm3:hits.reduce((v,h)=>v+h.volume,0),parts:[...new Set(hits.map(h=>h.id))]};});
 const swept:{part:string;first:number;last:number}[]=[];
 if(j.motion==='slide')for(const a of bodies(moving.map(b=>pose(b.solid,travel,0))))for(const b of fixed){let first=Infinity,last=-Infinity;for(const x of a.cells)for(const y of b.cells){const r=sweptInterval(x,y,[0,0,-travel]);if(r){first=Math.min(first,r[0]);last=Math.max(last,r[1]);}}if(first!==Infinity)swept.push({part:b.solid.id,first,last});}
 return {frames,swept,continuous:j.motion==='slide',sampled:j.motion==='revolute'||j.motion==='cylindrical'};
}
