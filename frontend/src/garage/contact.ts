import type {Physical,Item} from './physical';
import {solid,type Solid} from './cad';
import type {Face,Vec3} from './manufacturing';
export type LoadRecord={specimen:string;date:string;instrument:string;evidence:string;normalN:number;shearN:number;measuredMm:number;uncertaintyMm:number;predictedMm:number;limitMm:number;signature:string};
export type ContactPlan={kind:'arm'|'landing';flange:number;depth:number;thickness:number;boltDiameter:number;holeDiameter:number;pitch:number;grip:number;plateE:number;poisson:number;plateYield:number;boltE:number;boltProof:number;boltUltimate:number;preload:number;normalPenalty:number;tangentPenalty:number;boltShearK:number;mu:number;normalLoad:number;shearLoad:number;mesh:number;steps:number;cycleMin:number;fatigueStrength:number;fatigueCycles:number;massKg:number;excitationHz:number;damping:number;records:LoadRecord[]};
export const contactDefaults=():ContactPlan=>({kind:'arm',flange:15,depth:30,thickness:5,boltDiameter:4,holeDiameter:4.5,pitch:.7,grip:40,plateE:70000,poisson:.33,plateYield:240,boltE:200000,boltProof:0,boltUltimate:0,preload:100,normalPenalty:10000,tangentPenalty:1000,boltShearK:1000,mu:.2,normalLoad:40,shearLoad:20,mesh:2,steps:10,cycleMin:0,fatigueStrength:0,fatigueCycles:100000,massKg:.1,excitationHz:0,damping:.05,records:[]});
export const contactSettings=(p:Physical)=>p.contact??contactDefaults();
export const contactSignature=(p:Physical)=>{const {records,...j}=contactSettings(p);return JSON.stringify(['contact-v1',p.dimensions.armWidth,p.dimensions.landingDiameter,Object.entries(j).sort(([a],[b])=>a.localeCompare(b))]);};
export function geometry(p:Physical){const j=contactSettings(p),seat=j.kind==='arm'?p.dimensions.armWidth:p.dimensions.landingDiameter,span=seat+2*j.flange,boltX=seat/2+j.flange/2;const contactWidth=j.kind==='arm'?seat:seat*.85,saddleHeight=j.kind==='landing'?3:0;return {seat,span,boltX,contactWidth,saddleHeight,stack:seat+2*j.thickness+2*saddleHeight};}
export function contactIssues(p:Physical){const j=contactSettings(p),g=geometry(p),a:string[]=[];
 if(Object.entries(j).some(([k,v])=>k!=='records'&&typeof v==='number'&&!Number.isFinite(v)))a.push('Inputs must be finite.');
 if(j.holeDiameter<=j.boltDiameter||j.holeDiameter>=Math.min(j.flange,j.depth))a.push('Hole must clear shaft and stay inside the flange and plate depth.');
 if(j.pitch>=j.boltDiameter)a.push('Thread pitch must be smaller than shaft diameter.');
 if(j.grip<=0||j.thickness<=0||g.seat<=0||j.flange<=0||j.depth<=0)a.push('Invalid clamp dimensions.');
 if(j.plateE<=0||j.boltE<=0||j.poisson<=0||j.poisson>=.5||j.normalPenalty<=0||j.tangentPenalty<=0||j.boltShearK<=0||j.massKg<=0||j.damping<=0||j.preload<0||j.mu<0)a.push('Invalid material or contact coefficient.');
 if(j.boltProof>0&&j.boltUltimate>0&&j.boltProof>j.boltUltimate)a.push('Proof stress cannot exceed ultimate stress.');
 return a;
}
const bridge=(a:Face,b:Face):Face[]=>a.map((v,i)=>[v,a[(i+1)%a.length],b[(i+1)%a.length],b[i]]);
// Two rectangular half-cells share a conforming centre seam. Each has a
// through-bore; external sidewalls exclude the shared seam.
function clampFaces(w:number,h:number,t:number,offset:number,diam:number):Face[]{
 const out:Face[]=[];
 for(const sign of [-1,1]){
  const lo=sign<0?-w/2:0,hi=sign<0?0:w/2,cx=sign*offset;
  const corners:Vec3[]=[[lo,-h/2,0],[hi,-h/2,0],[hi,h/2,0],[lo,h/2,0]];
  const perimeter=corners.flatMap((v,i)=>Array.from({length:12},(_,k)=>v.map((x,q)=>x+(corners[(i+1)%4][q]-x)*k/12) as Vec3));
  const outer=(z:number):Face=>perimeter.map(([x,y])=>[x,y,z]);
  const inner=(z:number):Face=>perimeter.map(([x,y])=>{const a=Math.atan2(y,x-cx);return [cx+diam/2*Math.cos(a),diam/2*Math.sin(a),z];});
  const a=outer(-t/2),b=outer(t/2),c=inner(-t/2),d=inner(t/2);
  out.push(...bridge(a,c),...bridge(b,d),...bridge(c,d));
  for(let i=0;i<a.length;i++){const k=(i+1)%a.length;if(!(Math.abs(a[i][0])<1e-9&&Math.abs(a[k][0])<1e-9))out.push([a[i],a[k],b[k],b[i]]);}
 }return out;
}
export function clampSolids(p:Physical):Solid[]{
 if(contactIssues(p).length)return [];
 const j=contactSettings(p),g=geometry(p),faces=clampFaces(g.span,j.depth,j.thickness,g.boltX,j.holeDiameter);
 const row=(id:string,z:number):Item=>({id,name:id,material:'aluminium',size:'Trial clamp plate',length:g.span,massG:0,center:[0,0,z],bounds:[g.span,j.depth,j.thickness],angle:0});
 const out=[solid(row('clamp-upper',(g.seat+j.thickness)/2+g.saddleHeight),faces),solid(row('clamp-lower',-(g.seat+j.thickness)/2-g.saddleHeight),faces)];
 if(j.kind==='landing')for(const sign of [-1,1]){
  const fs:Face[]=[],radius=g.seat/2,top=radius+g.saddleHeight;
  const xs=Array.from({length:25},(_,i)=>g.contactWidth*(i/24-.5));
  for(let i=0;i<xs.length-1;i++){
   const a=xs[i],b=xs[i+1],y=j.depth/2,za=Math.sqrt(radius*radius-a*a),zb=Math.sqrt(radius*radius-b*b);
   const v:Vec3[]=[[a,-y,za],[b,-y,zb],[b,y,zb],[a,y,za],[a,-y,top],[b,-y,top],[b,y,top],[a,y,top]];
   const facesIdx=[[0,1,2,3],[4,5,6,7],[0,1,5,4],[3,2,6,7]];
   if(i===0)facesIdx.push([0,3,7,4]);if(i===xs.length-2)facesIdx.push([1,2,6,5]);
   fs.push(...facesIdx.map(f=>f.map(k=>[v[k][0],v[k][1],sign*v[k][2]] as Vec3)));
  }
  out.push(solid({...row(sign>0?'landing-saddle-upper':'landing-saddle-lower',0),bounds:[g.contactWidth,j.depth,top-Math.sqrt(radius*radius-(g.contactWidth/2)**2)]},fs));
 }
 return out;
}
type Node=[number,number];
type Elem={ids:number[];dofs:number[];B:number[][];area:number};
type Mesh={nodes:Node[];elements:Elem[];K:number[][];D:number[][];contacts:{node:number;area:number}[];bolts:number[];loads:{node:number;weight:number}[];nd:number};
const zeros=(n:number)=>Array(n).fill(0) as number[];
const mat=(n:number,m=n)=>Array.from({length:n},()=>zeros(m));
const mv=(A:number[][],x:number[])=>A.map(r=>r.reduce((s,v,i)=>s+v*x[i],0));
function mesh(p:Physical,refine=0):Mesh{
 const j=contactSettings(p),g=geometry(p),n=Math.min(4,j.mesh+refine),ny=n+1;
 const breaks=[-g.span/2,-g.boltX,-g.contactWidth/2,0,g.contactWidth/2,g.boltX,g.span/2];
 const xs=breaks.slice(0,-1).flatMap((x,i)=>Array.from({length:n},(_,k)=>x+(breaks[i+1]-x)*k/n));xs.push(g.span/2);
 const nx=xs.length,nodes:Node[]=Array.from({length:ny+1},(_,i)=>xs.map(x=>[x,i*j.thickness/ny] as Node)).flat(),nd=nodes.length*2,K=mat(nd);
 const coef=j.plateE/(1-j.poisson*j.poisson),D=[[coef,coef*j.poisson,0],[coef*j.poisson,coef,0],[0,0,coef*(1-j.poisson)/2]],elements:Elem[]=[];
 for(let y=0;y<ny;y++)for(let x=0;x<nx-1;x++){
  const a=y*nx+x,b=a+1,c=a+nx,d=c+1;
  for(const ids of [[a,b,d],[a,d,c]]){
   const [[x1,y1],[x2,y2],[x3,y3]]=ids.map(i=>nodes[i]),twice=(x2-x1)*(y3-y1)-(x3-x1)*(y2-y1),area=twice/2,
    bx=[y2-y3,y3-y1,y1-y2].map(v=>v/twice),by=[x3-x2,x1-x3,x2-x1].map(v=>v/twice);
   const B=[bx.flatMap(v=>[v,0]),by.flatMap(v=>[0,v]),bx.flatMap((v,i)=>[by[i],v])],dofs=ids.flatMap(i=>[2*i,2*i+1]);
   for(let i=0;i<6;i++)for(let k=0;k<6;k++){let v=0;for(let r=0;r<3;r++)for(let s=0;s<3;s++)v+=B[r][i]*D[r][s]*B[s][k];K[dofs[i]][dofs[k]]+=v*area*j.depth;}
   elements.push({ids,dofs,B,area});
  }
 }
 const contacts:{node:number;area:number}[]=[],loads:{node:number;weight:number}[]=[];
 for(let k=2*n;k<=4*n;k++){const l=k===2*n?xs[k]:(xs[k-1]+xs[k])/2,r=k===4*n?xs[k]:(xs[k]+xs[k+1])/2;contacts.push({node:k,area:(r-l)*j.depth});loads.push({node:ny*nx+k,weight:(r-l)/g.contactWidth});}
 return {nodes,elements,K,D,contacts,bolts:[ny*nx+n,ny*nx+5*n],loads,nd};
}
// Verification hook: an affine displacement must reproduce the same constant
// strain in every CST and the continuum strain energy.
export function elasticPatch(p:Physical,ex=.001,ey=-.0002,gamma=.0004){
 const m=mesh(p),j=contactSettings(p),u=m.nodes.flatMap(([x,y])=>[ex*x+gamma*y,ey*y]),e=[ex,ey,gamma],s=mv(m.D,e);
 const error=Math.max(...m.elements.flatMap(t=>mv(t.B,t.dofs.map(i=>u[i])).map((v,i)=>Math.abs(v-e[i]))));
 const internal=mv(m.K,u),energy=.5*u.reduce((a,v,i)=>a+v*internal[i],0),expected=.5*e.reduce((a,v,i)=>a+v*s[i],0)*geometry(p).span*j.thickness*j.depth;
 return {error,energy,expected};
}
function solve(A:number[][],rhs:number[]):number[]|null{
 const a=A.map((r,i)=>[...r,rhs[i]]),n=rhs.length;
 for(let k=0;k<n;k++){let piv=k;for(let i=k+1;i<n;i++)if(Math.abs(a[i][k])>Math.abs(a[piv][k]))piv=i;
  if(Math.abs(a[piv][k])<1e-8)return null;[a[k],a[piv]]=[a[piv],a[k]];
  for(let i=k+1;i<n;i++){const q=a[i][k]/a[k][k];if(!q)continue;for(let l=k+1;l<=n;l++)a[i][l]-=q*a[k][l];a[i][k]=0;}
 }
 const x=zeros(n);for(let k=n-1;k>=0;k--){let v=a[k][n];for(let i=k+1;i<n;i++)v-=a[k][i]*x[i];x[k]=v/a[k][k];}return x.every(Number.isFinite)?x:null;
}
type State={u:number[];slip:number[]};
type Surface={node:number;pressure:number;normal:number;shear:number;gap:number;slipping:boolean};
type Bolt={tension:number;shear:number;axialMPa:number;shearMPa:number;vmMPa:number;bearingMPa:number};
function evaluate(m:Mesh,j:ContactPlan,u:number[],oldSlip:number[],preload:number,normal:number,shear:number,tangent=true){
 const R=mv(m.K,u),J=tangent?m.K.map(a=>[...a]):[],slip=[...oldSlip],contacts:Surface[]=[],bolts:Bolt[]=[];
 const area=Math.PI/4*(j.boltDiameter-.9382*j.pitch)**2,kb=j.boltE*area/j.grip,shaft=Math.PI*j.boltDiameter*j.boltDiameter/4;
 for(const [i,c] of m.contacts.entries()){
  const x=2*c.node,y=x+1,kn=j.normalPenalty*c.area,kt=j.tangentPenalty*c.area,gap=u[y],N=Math.max(0,-kn*gap),lim=j.mu*N,trial=kt*(u[x]-oldSlip[i]),q=Math.min(lim,Math.max(-lim,trial)),slipping=Math.abs(trial)>lim+1e-8;
  R[y]-=N;R[x]+=q;
  if(tangent&&gap<=0){J[y][y]+=kn;if(slipping)J[x][y]-=Math.sign(trial)*j.mu*kn;else J[x][x]+=kt;}
  slip[i]=u[x]-q/kt;contacts.push({node:c.node,pressure:N/c.area,normal:N,shear:q,gap,slipping:N>0&&slipping});
 }
 for(const node of m.bolts){const x=2*node,y=x+1,T=Math.max(0,preload+kb*u[y]),S=j.boltShearK*u[x];R[y]+=T;R[x]+=S;
  if(tangent){if(preload+kb*u[y]>=0)J[y][y]+=kb;J[x][x]+=j.boltShearK;}
  const axialMPa=T/area,shearMPa=S/shaft;bolts.push({tension:T,shear:S,axialMPa,shearMPa,vmMPa:Math.hypot(axialMPa,Math.sqrt(3)*shearMPa),bearingMPa:Math.abs(S)/(j.boltDiameter*j.thickness)});
 }
 for(const l of m.loads){R[2*l.node]-=shear*l.weight;R[2*l.node+1]-=normal*l.weight;}
 return {R,J,slip,contacts,bolts};
}
const maxAbs=(v:number[])=>Math.max(0,...v.map(Math.abs));
function increment(m:Mesh,j:ContactPlan,state:State,preload:number,normal:number,shear:number){
 let u=[...state.u],ev=evaluate(m,j,u,state.slip,preload,normal,shear),iterations=0;
 const tolerance=1e-6*Math.max(1,preload,Math.abs(normal),Math.abs(shear));
 for(;iterations<45&&maxAbs(ev.R)>tolerance;iterations++){
  const du=solve(ev.J,ev.R.map(v=>-v));if(!du)break;
  const before=maxAbs(ev.R);let accepted=false;
  for(let scale=1;scale>=1/256;scale/=2){const next=u.map((v,i)=>v+scale*du[i]),check=evaluate(m,j,next,state.slip,preload,normal,shear,false);
   if(maxAbs(check.R)<before||maxAbs(check.R)<=tolerance){u=next;ev=evaluate(m,j,u,state.slip,preload,normal,shear);accepted=true;break;}
  }if(!accepted)break;
 }
 const residual=maxAbs(ev.R),converged=residual<=tolerance;
 return {state:{u,slip:ev.slip},ev,iterations,residual,converged};
}
function response(m:Mesh,j:ContactPlan,state:State,ev:ReturnType<typeof evaluate>){
 const stress=m.elements.map(e=>{const [sx,sy,t]=mv(m.D,mv(e.B,e.dofs.map(i=>state.u[i])));return Math.sqrt(Math.max(0,sx*sx-sx*sy+sy*sy+3*t*t));});
 const displacement=m.loads.reduce((v,l)=>v+l.weight*state.u[2*l.node+1],0),horizontal=m.loads.reduce((v,l)=>v+l.weight*state.u[2*l.node],0);
 return {stress,peakMPa:Math.max(...stress),displacement,horizontal,contacts:ev.contacts,bolts:ev.bolts,clamp:ev.contacts.reduce((v,c)=>v+c.normal,0),maxPressure:Math.max(...ev.contacts.map(c=>c.pressure)),maxGap:Math.max(0,...ev.contacts.map(c=>c.gap)),maxPenetration:Math.max(0,...ev.contacts.map(c=>-c.gap)),maxSlip: maxAbs(state.slip)};
}
export function classifyRecord(r:LoadRecord,signature:string){const delta=Math.abs(r.measuredMm-r.predictedMm);return {delta,status:r.signature!==signature?'Stale model / setup':delta+r.uncertaintyMm<=r.limitMm?'Within entered comparison limit':delta-r.uncertaintyMm>r.limitMm?'Outside entered comparison limit':'Indeterminate'};}
export function runContact(p:Physical,refine=0){
 const issues=contactIssues(p);if(issues.length)throw new Error(issues.join(' '));const j=contactSettings(p),m=mesh(p,refine);
 let state:State={u:zeros(m.nd),slip:zeros(m.contacts.length)},iterations=0,peakResidual=0,ev=evaluate(m,j,state.u,state.slip,0,0,0);
 const history:{stage:string;fraction:number;normal:number;shear:number;displacement:number;clamp:number;peakMPa:number;boltN:number;slipping:number;residual:number}[]=[];
 const ramp=(stage:string,fraction:number,preload:number,normal:number,shear:number)=>{
  const r=increment(m,j,state,preload,normal,shear);iterations+=r.iterations;peakResidual=Math.max(peakResidual,r.residual);
  if(!r.converged)throw new Error('Nonlinear solver did not converge at '+stage+' '+Math.round(fraction*100)+'% (residual '+r.residual.toPrecision(3)+' N). No validated result; revise assumptions or use smaller increments.');
  state=r.state;ev=r.ev;const x=response(m,j,state,ev);history.push({stage,fraction,normal,shear,displacement:x.displacement,clamp:x.clamp,peakMPa:x.peakMPa,boltN:Math.max(...x.bolts.map(b=>b.tension)),slipping:x.contacts.filter(c=>c.slipping).length,residual:r.residual});
 };
 for(let i=1;i<=j.steps;i++)ramp('Preload',i/j.steps,j.preload*i/j.steps,0,0);
 const initial=response(m,j,state,ev);
 for(let i=1;i<=j.steps;i++)ramp('Apply load',i/j.steps,j.preload,j.normalLoad*i/j.steps,j.shearLoad*i/j.steps);
 const peak=response(m,j,state,ev),peakU=[...state.u];
 const equilibrium={normalError:peak.bolts.reduce((v,b)=>v+b.tension,0)-peak.clamp-j.normalLoad,shearError:peak.bolts.reduce((v,b)=>v+b.shear,0)+peak.contacts.reduce((v,c)=>v+c.shear,0)-j.shearLoad};
 // Small perturbation tangent at operating state (holding committed friction history); not modal FEA.
 const tangent=evaluate(m,j,state.u,state.slip,j.preload,j.normalLoad,j.shearLoad),force=zeros(m.nd);for(const l of m.loads)force[2*l.node+1]=l.weight;
 const du=solve(tangent.J,force),compliance=du?m.loads.reduce((v,l)=>v+l.weight*du[2*l.node+1],0):0;
 const stiffness=compliance>0?1/compliance:null,frequency=stiffness?Math.sqrt(stiffness*1000/j.massKg)/(2*Math.PI):null,ratio=frequency?j.excitationHz/frequency:null,
  amplification=ratio===null?null:1/Math.hypot(1-ratio*ratio,2*j.damping*ratio);
 for(let i=1;i<=j.steps;i++){const f=1-(1-j.cycleMin)*i/j.steps;ramp('Unload',f,j.preload,j.normalLoad*f,j.shearLoad*f);}
 const low=response(m,j,state,ev);
 const fatigue=peak.bolts.map((b,i)=>{const a=low.bolts[i].axialMPa,mean=(a+b.axialMPa)/2,alternating=Math.abs(a-b.axialMPa)/2;return {mean,alternating,utilization:j.fatigueStrength>0&&j.boltUltimate>0?alternating/j.fatigueStrength+mean/j.boltUltimate:null};});
 return {mesh:{nodes:m.nodes,elements:m.elements.map(e=>e.ids),dofs:m.nd},peakU,initial,peak,low,history,iterations,peakResidual,equilibrium,fatigue,vibration:{stiffness,frequency,amplification,ratio},incrementalDisplacement:peak.displacement-initial.displacement,residualDisplacement:low.displacement-initial.displacement};
}
