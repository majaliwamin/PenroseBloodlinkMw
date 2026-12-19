import {loft} from './blade';
/** Original conceptual geometry in arbitrary scene units, never fabrication dimensions. */
export type Vec = [number, number, number];
export type PartId = 'frame' | 'arms' | 'motors' | 'propellers' | 'esc' | 'battery' | 'controller' | 'navigation' | 'landing' | 'carrier' | 'rbc' | 'platelets' | 'sensors' | 'agitation';
export interface Part {
  id: PartId; name: string; system: string; color: string; quantity: number;
  description: string; checks: string[];
}
export const PARTS: Part[] = [
  {id:'frame',name:'Central airframe',system:'Structure',color:'#d7e1eb',quantity:1,description:'Concept enclosure and mounting structure for the avionics and carrier.',checks:['Inspect model interfaces','Review mounting accessibility','Record structural review questions']},
  {id:'arms',name:'Motor support arms',system:'Structure',color:'#556779',quantity:6,description:'Radial supports connecting the conceptual central frame and motor assemblies.',checks:['Review connection interfaces','Check conceptual clearance','Record material validation questions']},
  {id:'landing',name:'Landing assembly',system:'Structure',color:'#8091a5',quantity:2,description:'Concept landing supports beneath the carrier, shown for access and clearance review.',checks:['Inspect carrier access','Review ground clearance concept']},
  {id:'motors',name:'Motor assemblies',system:'Propulsion',color:'#a1acb8',quantity:6,description:'Illustrative electric propulsion assemblies. No actual motor specifications are established.',checks:['Review assembly accessibility','Record compatibility questions']},
  {id:'propellers',name:'Propellers',system:'Propulsion',color:'#647587',quantity:6,description:'Twisted two-blade rotor with tapered 12% sections. Hover estimates are available under Rotor airflow.',checks:['Review visual clearance','Record guarding and inspection questions']},
  {id:'esc',name:'Motor controllers',system:'Electronics',color:'#526f9b',quantity:6,description:'Illustrative electronic speed-control modules associated with the propulsion system.',checks:['Review enclosure and access','Record electrical integration questions']},
  {id:'battery',name:'Battery module',system:'Electronics',color:'#d5a24b',quantity:1,description:'Concept power module for integration review. Capacity and voltage are not specified.',checks:['Review service access','Record power and thermal questions']},
  {id:'controller',name:'Flight controller',system:'Electronics',color:'#55b99e',quantity:1,description:'A visual placeholder for flight-control electronics, not an active flight controller.',checks:['Review access to avionics','Record integration questions']},
  {id:'navigation',name:'Navigation & communications',system:'Electronics',color:'#e5eaf6',quantity:1,description:'Illustrative antenna and navigation housing; no real navigation or radio connection.',checks:['Review mounting concept','Record communication review questions']},
  {id:'carrier',name:'Medical carrier enclosure',system:'Medical payload',color:'#c6d4e5',quantity:1,description:'Enclosed dual-compartment payload concept. Isolation and security require formal review.',checks:['Review separation of compartments','Review access and sealing concept']},
  {id:'rbc',name:'C1 · RBC compartment',system:'Medical payload',color:'#529fe3',quantity:1,description:'Concept red-cell compartment, linked to the demo aircraft C1 record when available.',checks:['Review conceptual separation','Record thermal validation questions']},
  {id:'platelets',name:'C2 · Platelet compartment',system:'Medical payload',color:'#df9a54',quantity:1,description:'Concept platelet compartment, linked to the demo aircraft C2 record when available.',checks:['Review conceptual separation','Record transport validation questions']},
  {id:'sensors',name:'Temperature probes',system:'Medical payload',color:'#61d6db',quantity:2,description:'Visual placeholders for two independent compartment sensors. Actual hardware is not connected.',checks:['Review sensor location concept','Record calibration review questions']},
  {id:'agitation',name:'Agitation module',system:'Medical payload',color:'#9979e5',quantity:1,description:'Illustrative platelet handling module. No clinical or mechanical validation is implied.',checks:['Review access and isolation','Record validation questions']},
];
export interface Face { points: Vec[]; part: PartId; color: string }
export const add = (a: Vec,b: Vec): Vec => [a[0]+b[0],a[1]+b[1],a[2]+b[2]];
export const sub = (a: Vec,b: Vec): Vec => [a[0]-b[0],a[1]-b[1],a[2]-b[2]];
export const cross = (a: Vec,b: Vec): Vec => [a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];
export const dot = (a: Vec,b: Vec) => a[0]*b[0]+a[1]*b[1]+a[2]*b[2];
export const norm = (v: Vec): Vec => {const m=Math.hypot(...v)||1;return [v[0]/m,v[1]/m,v[2]/m]};
const mul = (a: Vec,b: number): Vec => [a[0]*b,a[1]*b,a[2]*b];
export function rotate(v: Vec, yaw: number, pitch: number): Vec {
  const x=v[0]*Math.cos(yaw)-v[2]*Math.sin(yaw);
  const z=v[0]*Math.sin(yaw)+v[2]*Math.cos(yaw);
  return [x,v[1]*Math.cos(pitch)-z*Math.sin(pitch),v[1]*Math.sin(pitch)+z*Math.cos(pitch)];
}
export const clamp = (n:number,min:number,max:number) => Math.max(min,Math.min(max,n));
export interface ModelOptions { explode: number; cutaway: boolean; isolate: PartId | null; hidden: readonly PartId[]; envelopes?:boolean }
export function buildModel({explode,cutaway,isolate,hidden,envelopes}:ModelOptions):Face[]{
  const faces: Face[]=[];
  const e=clamp(explode,0,1);
  const visible = (part:PartId) => !hidden.includes(part) && (!isolate || isolate===part);
  const face=(part:PartId,points:Vec[],color?:string)=>{if(visible(part)) faces.push({part,points,color:color??PARTS.find(p=>p.id===part)!.color});};
  // Vertical 3D polygon prism, accepting a clockwise ring in the XZ plane.
  function prism(part:PartId,ring:[number,number][],bottom:number,top:number,color?:string){
    const lower:Vec[]=ring.map(([x,z])=>[x,bottom,z]);
    const upper:Vec[]=ring.map(([x,z])=>[x,top,z]);
    face(part,upper,color);face(part,[...lower].reverse(),color);
    for(let i=0;i<ring.length;i++){const j=(i+1)%ring.length;face(part,[lower[i],lower[j],upper[j],upper[i]],color)}
  }
  function box(part:PartId,c:Vec,w:number,h:number,d:number,color?:string,angle=0,bevel=0){
    const x=w/2,z=d/2,b=Math.min(bevel,x*.8,z*.8);
    const ring:[number,number][]=b? [[-x+b,-z],[-x,-z+b],[-x,z-b],[-x+b,z],[x-b,z],[x,z-b],[x,-z+b],[x-b,-z]]:[[-x,-z],[-x,z],[x,z],[x,-z]];
    prism(part,ring.map(([a,b])=>[c[0]+a*Math.cos(angle)-b*Math.sin(angle),c[2]+a*Math.sin(angle)+b*Math.cos(angle)]),c[1]-h/2,c[1]+h/2,color);
  }
  function cyl(part:PartId,c:Vec,r:number,h:number,color?:string,n=20){
    const ring:[number,number][]=Array.from({length:n},(_,i)=>[c[0]+r*Math.cos(-i*2*Math.PI/n),c[2]+r*Math.sin(-i*2*Math.PI/n)]);
    prism(part,ring,c[1]-h/2,c[1]+h/2,color);
  }
  function beam(part:PartId,a:Vec,b:Vec,w:number,h:number,color?:string){
    const d=sub(b,a); const length=Math.hypot(d[0],d[2]);
    if(length<.001){box(part,mul(add(a,b),.5),w,Math.abs(d[1]),h,color);return}
    box(part,mul(add(a,b),.5),length,h,w,color,Math.atan2(d[2],d[0]),.045);
  }
  // Frame plates, shell and electronics.
  box('frame',[0,.08,0],2.42,.20,1.85,'#495d70',0,.28);
  box('frame',[0,.28,0],2.3,.24,1.75,'#becfdf',0,.3);
  if(!cutaway) {
    box('frame',[0,.62+e*1.32,0],2.2,.39,1.63,'#d6e1ed',0,.35);
    box('frame',[0,.83+e*1.32,0],1.25,.06,.78,'#354759',0,.14);
    box('frame',[0,.87+e*1.32,.13],.86,.035,.12,'#a28afa');
  }
  box('controller',[-.39,.52+e*.68,.04],.65,.12,.73,'#3d9f86',0,.05);
  box('controller',[-.39,.62+e*.68,.04],.28,.08,.31,'#253c4b');
  for(let i=0;i<4;i++)box('controller',[-.63+i*.16,.625+e*.68,.28],.07,.035,.08,'#c5b68a');
  box('battery',[.42,.48+e*.35,0],.85,.36,1.16,'#c28e48',0,.08);
  for(let i=0;i<3;i++)box('battery',[.42,.67+e*.35,-.38+i*.38],.86,.035,.07,'#574d42');
  cyl('navigation',[0,.98+e*1.65,0],.065,.41,'#6e829a',12);
  cyl('navigation',[0,1.22+e*1.65,0],.37,.15,'#dbe7f1');
  cyl('navigation',[0,1.31+e*1.65,0],.27,.055,'#9aaabd');
  // Six illustrative arm/rotor positions, not a validated actual airframe layout.
  for(let i=0;i<6;i++){
    const a=i*Math.PI/3+Math.PI/6;
    const u:Vec=[Math.cos(a),0,Math.sin(a)];
    const m=mul(u,2.72+e*.62);
    beam('arms',add(mul(u,.85+e*.22),[0,.12,0]),add(m,[0,.12,0]),.25,.19,'#45596b');
    beam('arms',add(mul(u,1.15+e*.22),[0,.235,0]),add(m,[0,.235,0]),.10,.055,'#8499ad');
    box('esc',add(mul(u,1.67+e*.45),[0,.32+e*.36,0]),.55,.15,.28,'#576f9b',a,.055);
    cyl('motors',add(m,[0,.36+e*.30,0]),.265,.36,'#6b7f92');
    cyl('motors',add(m,[0,.56+e*.30,0]),.28,.095,'#a7b9ca');
    cyl('motors',add(m,[0,.43+e*.30,0]),.277,.055,'#3e5265');
    for(let k=0;k<6;k++){const t=k*Math.PI/3;cyl('motors',add(m,[.18*Math.cos(t),.62+e*.3,.18*Math.sin(t)]),.025,.025,'#243344',8)}
    const py=.69+e*.78;
    cyl('propellers',add(m,[0,py,0]),.11,.13,'#667a8d',12);
    for(let k=0;k<2;k++){
      const t=a+.62+k*Math.PI;
      const point=(x:number,z:number,y:number):Vec=>[m[0]+x*Math.cos(t)-z*Math.sin(t),py+y,m[2]+x*Math.sin(t)+z*Math.cos(t)];
      if(envelopes){
        const ring:[number,number][]=[[.08,-.13],[.08,.13],[1,.13],[1,-.13]];
        prism('propellers',ring.map(([x,z])=>{const [u,,v]=point(x,z,0);return [u,v]}),py-.06,py+.06);
        continue;
      }
      const rows=loft(i%2?-1:1).map(row=>row.map(([x,y,z])=>point(x,-y,z)));
      face('propellers',rows[0]);
      for(let j=1;j<rows.length;j++)rows[j].forEach((v,l)=>{
        const n=(l+1)%rows[j].length;
        face('propellers',[rows[j-1][l],v,rows[j][n],rows[j-1][n]],l<10?'#8097aa':'#506478');
      });
      face('propellers',[...rows[rows.length-1]].reverse());
    }
  }
  // Carrier cage, internal color-coded chambers, inspection cutaway.
  const cy=-.62-e*.53;
  box('carrier',[0,cy-.57,0],2.05,.16,1.45,'#8ea5b9',0,.13);
  box('carrier',[0,cy+.51,0],2.05,.18,1.45,'#c5d4e1',0,.13);
  for(const x of [-.96,.96])for(const z of [-.66,.66])box('carrier',[x,cy,z],.10,1,.10,'#839aaf');
  if(!cutaway){
    box('carrier',[0,cy,-.68-e*.25],1.98,1.01,.095,'#c6d4e5',0,.04);
    box('carrier',[-1.00-e*.46,cy,0],.12,.96,1.3,'#a8bacd',0,.04);
    box('carrier',[1.00+e*.46,cy,0],.12,.96,1.3,'#a8bacd',0,.04);
    // Two distinct front doors, separate from the chamber volumes.
    for(const [x,c] of [[-.49,'#619ad3'],[.49,'#cf9159']] as const){
      box('carrier',[x+Math.sign(x)*e*.22,cy,.70+e*.65],.92,.9,.13,'#d9e4ef',0,.05);
      box('carrier',[x+Math.sign(x)*e*.22,cy+.13,.78+e*.65],.72,.22,.035,c,0,.035);
      box('carrier',[x+Math.sign(x)*e*.22,cy-.21,.80+e*.65],.30,.065,.09,'#4b6178');
    }
  }
  box('rbc',[-.48-e*.5,cy-e*.13,.04+e*.22],.88,.83,1.2,'#4c95d7',0,.09);
  box('platelets',[.48+e*.5,cy-e*.13,.04+e*.22],.88,.83,1.2,'#d9934d',0,.09);
  for(const sign of [-1,1]){
    const x=sign*(.48+e*.5);
    cyl('sensors',[x,cy+.43+e*.22,.28+e*.22],.08,.33,'#64d4d9',12);
    cyl('sensors',[x,cy+.59+e*.22,.28+e*.22],.13,.10,'#b0fcff',12);
  }
  box('agitation',[.48+e*.5,cy-.41-e*.38,.04+e*.22],.74,.12,1.0,'#9274d6',0,.04);
  // Landing gear skids and stanchions.
  for(const sign of [-1,1]){
    const x=sign*(1.34+e*.45),y=-1.36-e*.65;
    for(const z of [-.61,.61])box('landing',[x,y+.68,z],.15,1.36,.14,'#566c80',0,.03);
    beam('landing',[x,y,-1.24],[x,y,1.24],.17,.15,'#8299ab');
    box('landing',[x,y,.0],.26,.08,1.57,'#43586a',0,.07);
  }
  return faces;
}

export type Edit={installed:boolean;scale:number;x:number;y:number;z:number;angle:number;color:string;mass:number};
export type Assembly=Record<PartId,Edit>;
export function standard():Assembly{
  return Object.fromEntries(PARTS.map(p=>[p.id,{installed:true,scale:1,x:0,y:0,z:0,angle:0,color:p.color,mass:100}])) as Assembly;
}
export function transformModel(faces:Face[],parts?:Assembly):Face[]{
  if(!parts)return faces;
  const bounds=new Map<PartId,{lo:Vec;hi:Vec}>();
  for(const f of faces){
    const b=bounds.get(f.part)??{lo:[Infinity,Infinity,Infinity] as Vec,hi:[-Infinity,-Infinity,-Infinity] as Vec};
    for(const v of f.points)for(let i=0;i<3;i++){
      b.lo[i]=Math.min(b.lo[i],v[i]);b.hi[i]=Math.max(b.hi[i],v[i]);
    }
    bounds.set(f.part,b);
  }
  return faces.filter(f=>parts[f.part].installed).map(f=>{
    const edit=parts[f.part],b=bounds.get(f.part)!;
    const pivot=mul(add(b.lo,b.hi),.5);
    const origin=add(pivot,[edit.x,edit.y,edit.z]);
    const color=edit.color===PARTS.find(p=>p.id===f.part)!.color?f.color:edit.color;
    return {...f,color,points:f.points.map(v=>add(origin,rotate(mul(sub(v,pivot),edit.scale),edit.angle*Math.PI/180,0)))};
  });
}
export const example={capacity:200,draw:400,duration:20,payload:250};
export function simulate(parts:Assembly,s:typeof example,minutes:number){
  const included=PARTS.filter(p=>parts[p.id].installed);
  const mass=included.reduce((sum,p)=>sum+parts[p.id].mass, s.payload);
  const missing=PARTS.filter(p=>!parts[p.id].installed).map(p=>p.name);
  const remaining=Math.max(0,s.capacity-s.draw*minutes/60);
  return {mass,missing,remaining,percent:remaining/s.capacity*100,emptyAt:s.capacity/s.draw*60};
}
