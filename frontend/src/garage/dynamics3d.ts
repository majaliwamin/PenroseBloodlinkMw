import type {Physical} from './physical';
import {contactSettings} from './contact';
export type CalibrationRecord={specimen:string;date:string;instrument:string;evidence:string;role:'calibration'|'verification';measuredHz:number;uncertaintyHz:number;predictedHz:number;measuredMm:number;uncertaintyMm:number;predictedMm:number;signature:string};
export type DynamicsPlan={upperE:number;upperNu:number;upperYield:number;upperHardening:number;upperDensity:number;lowerE:number;lowerNu:number;lowerYield:number;lowerHardening:number;lowerDensity:number;lowerThickness:number;preload:number;normalLoad:number;shearLoad:number;penalty:number;boltAxialK:number;boltLateralK:number;mesh:number;steps:number;massScale:number;addedMass:number;damping:number;excitationHz:number;forceAmplitude:number;duration:number;records:CalibrationRecord[]};
export const dynamicsDefaults=():DynamicsPlan=>({upperE:70000,upperNu:.33,upperYield:240,upperHardening:1000,upperDensity:2700,lowerE:70000,lowerNu:.33,lowerYield:240,lowerHardening:1000,lowerDensity:2700,lowerThickness:5,preload:100,normalLoad:40,shearLoad:20,penalty:10000,boltAxialK:40000,boltLateralK:1000,mesh:1,steps:5,massScale:1,addedMass:0,damping:.03,excitationHz:100,forceAmplitude:10,duration:.005,records:[]});
export const dynamicsSettings=(p:Physical)=>p.dynamics3d??dynamicsDefaults();
export function dimensions3d(p:Physical){const c=contactSettings(p),d=dynamicsSettings(p),seat=c.kind==='arm'?p.dimensions.armWidth:p.dimensions.landingDiameter;return {width:seat,depth:c.depth,upper:c.thickness,lower:d.lowerThickness};}
export function dynamicsSignature(p:Physical){const {records,...j}=dynamicsSettings(p);return JSON.stringify(['tetra-contact-v1',dimensions3d(p),Object.entries(j).sort(([a],[b])=>a.localeCompare(b))]);}
type V3=[number,number,number];
type MatProps={E:number;nu:number;yield:number;H:number;density:number};
type Plastic={ep:number[];alpha:number};
const zero=(n:number)=>Array(n).fill(0) as number[];
const matrix=(n:number,m=n)=>Array.from({length:n},()=>zero(m));
const dot=(a:number[],b:number[])=>a.reduce((s,v,i)=>s+v*b[i],0);
const norm=(v:number[])=>Math.sqrt(dot(v,v));
const maxabs=(v:number[])=>Math.max(0,...v.map(Math.abs));
const mv=(a:number[][],v:number[])=>a.map(r=>dot(r,v));
const scale=(v:number[],s:number)=>v.map(x=>x*s);
const sub=(a:number[],b:number[])=>a.map((v,i)=>v-b[i]);
const cross=(a:number[],b:number[])=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];
const fresh=():Plastic=>({ep:zero(6),alpha:0});
function elasticity(m:MatProps){const G=m.E/(2*(1+m.nu)),l=m.E*m.nu/((1+m.nu)*(1-2*m.nu)),C=matrix(6);for(let i=0;i<3;i++)for(let j=0;j<3;j++)C[i][j]=l+(i===j?2*G:0);for(let i=3;i<6;i++)C[i][i]=G;return {G,C};}
export function vonMises(s:number[]){const p=(s[0]+s[1]+s[2])/3;return Math.sqrt(1.5*(s.slice(0,3).reduce((v,x)=>v+(x-p)**2,0)+2*s.slice(3).reduce((v,x)=>v+x*x,0)));}
export function radialReturn(strain:number[],old:Plastic,m:MatProps){
 const {G,C}=elasticity(m),trial=mv(C,sub(strain,old.ep)),q=vonMises(trial),f=q-m.yield-m.H*old.alpha;
 if(f<=1e-10)return {stress:trial,state:old,plastic:false};
 const p=(trial[0]+trial[1]+trial[2])/3,dev=trial.map((v,i)=>i<3?v-p:v),dg=f/(3*G+m.H),factor=1-3*G*dg/q;
 return {stress:dev.map((v,i)=>v*factor+(i<3?p:0)),state:{ep:old.ep.map((v,i)=>v+(i<3?1.5:3)*dg*dev[i]/q),alpha:old.alpha+dg},plastic:true};
}
function tangent(strain:number[],old:Plastic,m:MatProps,plastic:boolean){if(!plastic)return elasticity(m).C;const C=matrix(6),h=1e-8;for(let j=0;j<6;j++){const a=[...strain],b=[...strain];a[j]+=h;b[j]-=h;const s=radialReturn(a,old,m).stress,t=radialReturn(b,old,m).stress;for(let i=0;i<6;i++)C[i][j]=(s[i]-t[i])/(2*h);}return C;}
type Tet={ids:number[];dofs:number[];B:number[][];volume:number;material:MatProps;body:number;Ke:number[][]};
type Contact={upper:number;lower:number;area:number};
type Mesh={nodes:V3[];tets:Tet[];dof:number[][];nd:number;mass:number[];contacts:Contact[];bolts:number[];loads:{node:number;weight:number}[];fixed:number[];};
function stiffness(B:number[][],C:number[][],volume:number){const CB=matrix(6,12);for(let i=0;i<6;i++)for(let j=0;j<12;j++)for(let k=0;k<6;k++)CB[i][j]+=C[i][k]*B[k][j];const K=matrix(12);for(let i=0;i<12;i++)for(let j=0;j<12;j++)for(let k=0;k<6;k++)K[i][j]+=B[k][i]*CB[k][j]*volume;return K;}
function makeMesh(p:Physical,refine=0):Mesh{
 const j=dynamicsSettings(p),g=dimensions3d(p),n=j.mesh+refine,side=n+1,layer=side*side,block=layer*side,nodes:V3[]=[],fixed:number[]=[],tets:Tet[]=[],dof:number[][]=[],mass:number[]=[];
 const props:MatProps[]=[{E:j.lowerE,nu:j.lowerNu,yield:j.lowerYield,H:j.lowerHardening,density:j.lowerDensity},{E:j.upperE,nu:j.upperNu,yield:j.upperYield,H:j.upperHardening,density:j.upperDensity}];
 for(let b=0;b<2;b++)for(let z=0;z<=n;z++)for(let y=0;y<=n;y++)for(let x=0;x<=n;x++){const k=nodes.length;nodes.push([(x/n-.5)*g.width,(y/n-.5)*g.depth,b?z/n*g.upper:-g.lower+z/n*g.lower]);if(b===0&&z===0)fixed.push(k);}
 let nd=0;for(let i=0;i<nodes.length;i++){const a=fixed.includes(i)?[-1,-1,-1]:[nd++,nd++,nd++];dof.push(a);}
 mass.push(...zero(nd));
 const cubeTets=[[0,1,3,7],[0,3,2,7],[0,2,6,7],[0,6,4,7],[0,4,5,7],[0,5,1,7]];
 for(let b=0;b<2;b++)for(let z=0;z<n;z++)for(let y=0;y<n;y++)for(let x=0;x<n;x++){
  const a=b*block+z*layer+y*side+x,ids=[a,a+1,a+side,a+side+1,a+layer,a+layer+1,a+layer+side,a+layer+side+1];
  for(const tpl of cubeTets){
   const v=tpl.map(i=>ids[i]),[o,p1,p2,p3]=v.map(i=>nodes[i]),u=sub(p1,o),w=sub(p2,o),r=sub(p3,o),det=dot(u,cross(w,r)),volume=Math.abs(det)/6,
    g1=scale(cross(w,r),1/det),g2=scale(cross(r,u),1/det),g3=scale(cross(u,w),1/det),g0=g1.map((v,i)=>-v-g2[i]-g3[i]),gr=[g0,g1,g2,g3];
   const B=matrix(6,12);for(let i=0;i<4;i++){const [a,b,c]=gr[i],k=3*i;B[0][k]=a;B[1][k+1]=b;B[2][k+2]=c;B[3][k]=b;B[3][k+1]=a;B[4][k+1]=c;B[4][k+2]=b;B[5][k]=c;B[5][k+2]=a;}
   const ds=v.flatMap(i=>dof[i]),material=props[b],Ke=stiffness(B,elasticity(material).C,volume);
   tets.push({ids:v,dofs:ds,B,volume,material,body:b,Ke});
   const massPart=volume*material.density*1e-12*j.massScale/4;for(const d of ds)if(d>=0)mass[d]+=massPart;
  }
 }
 const contacts:Contact[]=[],loads:{node:number;weight:number}[]=[];
 for(let y=0;y<=n;y++)for(let x=0;x<=n;x++){
  const k=y*side+x,weight=(x===0||x===n?.5:1)*(y===0||y===n?.5:1)/n**2,upper=block+k,lower=n*layer+k,node=block+n*layer+k;
  contacts.push({upper,lower,area:g.width*g.depth*weight});loads.push({node,weight});for(const d of dof[node])mass[d]+=j.addedMass*1e-3*weight*j.massScale;
 }
 const top=block+n*layer,bolts=[top,top+n,top+n*side,top+n*side+n];
 return {nodes,tets,dof,nd,mass,contacts,bolts,loads,fixed};
}
export function dynamicsIssues(p:Physical){const j=dynamicsSettings(p),g=dimensions3d(p),issues:string[]=[];if(Object.values(g).some(x=>!Number.isFinite(x)||x<=0))issues.push('Invalid specimen dimensions.');if(Object.entries(j).some(([k,v])=>k!=='records'&&typeof v==='number'&&!Number.isFinite(v)))issues.push('Inputs must be finite.');if(j.upperE<=0||j.lowerE<=0||j.upperYield<=0||j.lowerYield<=0||j.upperHardening<0||j.lowerHardening<0||j.upperDensity<=0||j.lowerDensity<=0||j.upperNu<=0||j.upperNu>=.5||j.lowerNu<=0||j.lowerNu>=.5||j.penalty<=0||j.boltAxialK<=0||j.boltLateralK<=0||j.massScale<=0||j.addedMass<0||j.damping<=0||j.duration<=0||j.preload<0||!Number.isInteger(j.mesh)||j.mesh<1||j.mesh>2||!Number.isInteger(j.steps)||j.steps<2||j.steps>12)issues.push('Invalid numerical or material settings.');return issues;}
function gather(u:number[],ds:number[]){return ds.map(i=>i<0?0:u[i]);}
function addK(K:number[][],ds:number[],ke:number[][]){for(let i=0;i<ds.length;i++){if(ds[i]<0)continue;for(let k=0;k<ds.length;k++)if(ds[k]>=0)K[ds[i]][ds[k]]+=ke[i][k];}}
function addForce(R:number[],d:number,v:number){if(d>=0)R[d]+=v;}
function spring(K:number[][],a:number,b:number,k:number){if(a>=0)K[a][a]+=k;if(b>=0)K[b][b]+=k;if(a>=0&&b>=0){K[a][b]-=k;K[b][a]-=k;}}
function solve(A:number[][],rhs:number[]){const a=A.map((row,i)=>[...row,rhs[i]]),n=rhs.length;for(let k=0;k<n;k++){let p=k;for(let i=k+1;i<n;i++)if(Math.abs(a[i][k])>Math.abs(a[p][k]))p=i;if(Math.abs(a[p][k])<1e-9)return null;[a[k],a[p]]=[a[p],a[k]];for(let i=k+1;i<n;i++){const q=a[i][k]/a[k][k];if(q)for(let l=k+1;l<=n;l++)a[i][l]-=q*a[k][l];a[i][k]=0;}}
 const x=zero(n);for(let i=n-1;i>=0;i--){let v=a[i][n];for(let k=i+1;k<n;k++)v-=a[i][k]*x[k];x[i]=v/a[i][i];}return x.every(Number.isFinite)?x:null;}
type State={u:number[];plastic:Plastic[]};
function evaluate(m:Mesh,j:DynamicsPlan,u:number[],old:Plastic[],pre:number,normal:number,shear:number,withK=true,frozenElastic=false){
 const R=zero(m.nd),K=withK?matrix(m.nd):[],plastic:Plastic[]=[],stress:number[]=[],equiv:number[]=[],pressures:{upper:number;lower:number;pressure:number;gap:number;force:number}[]=[],boltForces:number[]=[];
 for(const [k,t] of m.tets.entries()){
  const strain=mv(t.B,gather(u,t.dofs)),s=radialReturn(strain,old[k],t.material);plastic.push(s.state);stress.push(vonMises(s.stress));equiv.push(s.state.alpha);
  for(let i=0;i<12;i++)addForce(R,t.dofs[i],t.B.reduce((v,row,l)=>v+row[i]*s.stress[l]*t.volume,0));
  if(withK)addK(K,t.dofs,frozenElastic||!s.plastic?t.Ke:stiffness(t.B,tangent(strain,old[k],t.material,true),t.volume));
 }
 for(const c of m.contacts){const a=m.dof[c.upper][2],b=m.dof[c.lower][2],gap=(u[a]??0)-(u[b]??0),k=j.penalty*c.area,N=Math.max(0,-k*gap);addForce(R,a,-N);addForce(R,b,N);if(withK&&gap<=0)spring(K,a,b,k);pressures.push({...c,pressure:N/c.area,gap,force:N});}
 for(const node of m.bolts){const [x,y,z]=m.dof[node],T=Math.max(0,pre+j.boltAxialK*u[z]);boltForces.push(T);addForce(R,z,T);addForce(R,x,j.boltLateralK*u[x]);addForce(R,y,j.boltLateralK*u[y]);if(withK){K[x][x]+=j.boltLateralK;K[y][y]+=j.boltLateralK;if(pre+j.boltAxialK*u[z]>=0)K[z][z]+=j.boltAxialK;}}
 for(const l of m.loads){const [x,,z]=m.dof[l.node];addForce(R,x,-shear*l.weight);addForce(R,z,-normal*l.weight);}
 return {R,K,plastic,stress,equiv,pressures,boltForces};
}
function increment(m:Mesh,j:DynamicsPlan,s:State,pre:number,normal:number,shear:number){
 let u=[...s.u],e=evaluate(m,j,u,s.plastic,pre,normal,shear),iter=0,tol=1e-6*Math.max(1,pre,Math.abs(normal),Math.abs(shear));
 for(;iter<35&&maxabs(e.R)>tol;iter++){const delta=solve(e.K,scale(e.R,-1));if(!delta)break;const residual=maxabs(e.R);let ok=false;for(let k=1;k>=1/256;k/=2){const next=u.map((v,i)=>v+k*delta[i]),trial=evaluate(m,j,next,s.plastic,pre,normal,shear,false);if(maxabs(trial.R)<residual||maxabs(trial.R)<=tol){u=next;e=evaluate(m,j,u,s.plastic,pre,normal,shear);ok=true;break;}}if(!ok)break;}
 const residual=maxabs(e.R);if(residual>tol)throw new Error('Increment failed to converge: residual '+residual.toExponential(3)+' N. Increase load increments or review parameters.');
 return {state:{u,plastic:e.plastic},e,residual,iter};
}
function observation(m:Mesh,s:State,e:ReturnType<typeof evaluate>){const displacement=m.loads.reduce((v,l)=>v+l.weight*s.u[m.dof[l.node][2]],0),shear=m.loads.reduce((v,l)=>v+l.weight*s.u[m.dof[l.node][0]],0);return {displacement,shear,peakStress:Math.max(...e.stress),maxPlastic:Math.max(...e.equiv),plasticCount:e.equiv.filter(x=>x>1e-10).length,contactForce:e.pressures.reduce((v,c)=>v+c.force,0),maxPenetration:Math.max(0,...e.pressures.map(c=>-c.gap)),maxGap:Math.max(0,...e.pressures.map(c=>c.gap)),boltForce:e.boltForces.reduce((v,c)=>v+c,0),stress:e.stress,plastic:e.equiv,pressures:e.pressures,boltForces:e.boltForces};}
function loadVector(m:Mesh){const f=zero(m.nd);for(const l of m.loads)f[m.dof[l.node][2]]=l.weight;return f;}
export function static3d(p:Physical,refine=0){
 const issues=dynamicsIssues(p);if(issues.length)throw new Error(issues.join(' '));const j=dynamicsSettings(p),m=makeMesh(p,refine);let s:State={u:zero(m.nd),plastic:m.tets.map(fresh)},e=evaluate(m,j,s.u,s.plastic,0,0,0),iterations=0,maxResidual=0;
 const history:{stage:string;fraction:number;displacement:number;stress:number;plastic:number;contact:number;residual:number}[]=[];
 const ramp=(stage:string,fraction:number,pre:number,N:number,S:number)=>{const x=increment(m,j,s,pre,N,S);s=x.state;e=x.e;iterations+=x.iter;maxResidual=Math.max(maxResidual,x.residual);const o=observation(m,s,e);history.push({stage,fraction,displacement:o.displacement,stress:o.peakStress,plastic:o.maxPlastic,contact:o.contactForce,residual:x.residual});};
 for(let i=1;i<=j.steps;i++)ramp('Preload',i/j.steps,j.preload*i/j.steps,0,0);
 const initial=observation(m,s,e);
 for(let i=1;i<=j.steps;i++)ramp('Load',i/j.steps,j.preload,j.normalLoad*i/j.steps,j.shearLoad*i/j.steps);
 const peak=observation(m,s,e),peakU=[...s.u],frozen=evaluate(m,j,s.u,s.plastic,j.preload,j.normalLoad,j.shearLoad,true,true);
 const lateral=m.bolts.reduce((v,i)=>v+j.boltLateralK*s.u[m.dof[i][0]],0),equilibrium={upperNormal:peak.boltForce-peak.contactForce-j.normalLoad,upperShear:lateral-j.shearLoad};
 for(let i=1;i<=j.steps;i++){const f=1-i/j.steps;ramp('Unload',f,j.preload,j.normalLoad*f,j.shearLoad*f);}
 const unload=observation(m,s,e),incremental=peak.displacement-initial.displacement;
 return {m,peak,initial,unload,peakU,frozenK:frozen.K,history,iterations,maxResidual,equilibrium,incremental,permanent:unload.displacement-initial.displacement};
}
function cholesky(A:number[][]){const n=A.length,L=matrix(n);for(let i=0;i<n;i++)for(let k=0;k<=i;k++){let s=A[i][k];for(let j=0;j<k;j++)s-=L[i][j]*L[k][j];if(i===k){if(!(s>1e-10))return null;L[i][k]=Math.sqrt(s);}else L[i][k]=s/L[k][k];}return L;}
function cholSolve(L:number[][],b:number[]){const n=b.length,y=zero(n),x=zero(n);for(let i=0;i<n;i++){let v=b[i];for(let k=0;k<i;k++)v-=L[i][k]*y[k];y[i]=v/L[i][i];}for(let i=n-1;i>=0;i--){let v=y[i];for(let k=i+1;k<n;k++)v-=L[k][i]*x[k];x[i]=v/L[i][i];}return x;}
function orth(v:number[],basis:number[][]){let x=[...v];for(let pass=0;pass<2;pass++)for(const b of basis){const q=dot(x,b);x=x.map((v,i)=>v-q*b[i]);}const d=norm(x);return d>1e-12?scale(x,1/d):null;}
// Symmetric Jacobi eigensolver for the small Rayleigh-Ritz matrix.
function jacobi(A:number[][]){const a=A.map(r=>[...r]),n=a.length,V=matrix(n);for(let i=0;i<n;i++)V[i][i]=1;
 for(let iter=0;iter<80*n*n;iter++){let p=0,q=1,max=0;for(let i=0;i<n;i++)for(let j=i+1;j<n;j++)if(Math.abs(a[i][j])>max){max=Math.abs(a[i][j]);p=i;q=j;}if(max<1e-12*Math.max(1,...a.map((r,i)=>Math.abs(r[i]))))break;const theta=.5*Math.atan2(2*a[p][q],a[q][q]-a[p][p]),c=Math.cos(theta),s=Math.sin(theta),ap=a[p][p],aq=a[q][q],off=a[p][q];
  for(let k=0;k<n;k++)if(k!==p&&k!==q){const kp=a[k][p],kq=a[k][q];a[k][p]=a[p][k]=c*kp-s*kq;a[k][q]=a[q][k]=s*kp+c*kq;}a[p][p]=c*c*ap-2*s*c*off+s*s*aq;a[q][q]=s*s*ap+2*s*c*off+c*c*aq;a[p][q]=a[q][p]=0;
  for(let k=0;k<n;k++){const vp=V[k][p],vq=V[k][q];V[k][p]=c*vp-s*vq;V[k][q]=s*vp+c*vq;}
 }return a.map((r,i)=>({value:r[i],vector:V.map(v=>v[i])})).sort((a,b)=>a.value-b.value);}
export function modes3d(K:number[][],mass:number[],count=4){
 const n=mass.length,root=mass.map(Math.sqrt),A=K.map((row,i)=>row.map((v,k)=>(v+K[k][i])/(2*root[i]*root[k]))),L=cholesky(A);if(!L)throw new Error('Linearized stiffness is not positive definite; modal analysis blocked.');
 const width=Math.min(n,count+4);let basis:number[][]=[];
 for(let k=0;k<width;k++){const v=orth(Array.from({length:n},(_,i)=>Math.sin((i+1)*(k+1)*1.319)+Math.cos((i+2)*(k+3)*.731)),basis);if(v)basis.push(v);}
 let modes:{lambda:number;frequency:number;vector:number[];residual:number}[]=[];
 for(let iteration=0;iteration<100;iteration++){
  const next:number[][]=[];for(const b of basis){const q=orth(cholSolve(L,b),next);if(q)next.push(q);}basis=next;
  const Aq=basis.map(b=>mv(A,b)),R=basis.map((v,i)=>basis.map((w,k)=>(dot(v,Aq[k])+dot(w,Aq[i]))/2)),ritz=jacobi(R);
  modes=ritz.slice(0,count).map(r=>{const q=zero(n);r.vector.forEach((v,k)=>basis[k].forEach((x,i)=>q[i]+=x*v));const lambda=r.value,residual=norm(sub(mv(A,q),scale(q,lambda)))/Math.max(1,Math.abs(lambda));return {lambda,frequency:Math.sqrt(Math.max(0,lambda))/(2*Math.PI),vector:q.map((v,i)=>v/root[i]),residual};});
  if(modes.length===count&&modes.every(m=>m.residual<1e-5))break;
 }
 return modes;
}
export function harmonicAmplitude(lambda:number,zeta:number,omega:number,force:number){return force/Math.hypot(lambda-omega*omega,2*zeta*Math.sqrt(lambda)*omega);}
export function newmark(lambda:number,zeta:number,force:(t:number)=>number,dt:number,steps:number){
 let u=0,v=0,a=force(0),c=2*zeta*Math.sqrt(lambda);const out=[u];
 for(let i=1;i<=steps;i++){const up=u+dt*v+dt*dt*.25*a,vp=v+dt*.5*a;const an=(force(i*dt)-c*vp-lambda*up)/(1+c*dt*.5+lambda*dt*dt*.25);u=up+dt*dt*.25*an;v=vp+dt*.5*an;a=an;out.push(u);}return out;
}
function dynamics(m:Mesh,K:number[][],j:DynamicsPlan){
 const modes=modes3d(K,m.mass),f=loadVector(m),accepted=modes.filter(x=>x.lambda>0&&x.residual<1e-3);
 if(accepted.length!==modes.length||!accepted.length)throw new Error('Modal residual too large; no verified dynamic result.');
 const participation=accepted.map(x=>dot(f,x.vector)),frequencies=[...new Set([...Array.from({length:81},(_,i)=>i/80*Math.max(j.excitationHz*1.5,accepted.at(-1)!.frequency*1.2)),j.excitationHz,...accepted.flatMap(x=>[.95*x.frequency,x.frequency,1.05*x.frequency])])].sort((a,b)=>a-b),harmonic=frequencies.map(hz=>{const omega=2*Math.PI*hz;let re=0,im=0;for(let k=0;k<accepted.length;k++){const l=accepted[k].lambda,a=l-omega*omega,b=2*j.damping*Math.sqrt(l)*omega,q=participation[k]**2*j.forceAmplitude;re+=q*a/(a*a+b*b);im-=q*b/(a*a+b*b);}return {hz,mm:Math.hypot(re,im)};});
 const maxHz=Math.max(j.excitationHz,accepted.at(-1)!.frequency),needed=Math.max(100,Math.ceil(j.duration*maxHz*24)),steps=Math.min(12000,needed),dt=j.duration/steps;
 const resolved=needed<=12000,series=resolved?accepted.map((x,i)=>newmark(x.lambda,j.damping,t=>participation[i]*j.forceAmplitude*Math.sin(2*Math.PI*j.excitationHz*t),dt,steps)):[];
 const transient=resolved?Array.from({length:steps+1},(_,i)=>({t:i*dt,mm:series.reduce((v,s,k)=>v+s[i]*participation[k],0)})):[],exactStatic=solve(K,f),staticFull=exactStatic?dot(f,exactStatic):null,staticModal=accepted.reduce((v,x,i)=>v+participation[i]**2/x.lambda,0);
 return {modes:accepted,participation,harmonic,transient,dt,steps,timeResolution:needed<=12000,staticFull,staticModal};
}
function summarize(s:ReturnType<typeof static3d>){return {nodes:s.m.nodes,tets:s.m.tets.map(t=>({ids:t.ids,body:t.body})),dof:s.m.dof,nd:s.m.nd,peak:s.peak,initial:s.initial,unload:s.unload,peakU:s.peakU,history:s.history,iterations:s.iterations,maxResidual:s.maxResidual,equilibrium:s.equilibrium,incremental:s.incremental,permanent:s.permanent};}
export function runDynamics3d(p:Physical){const a=static3d(p),b=static3d(p,1),j=dynamicsSettings(p),baseModes=modes3d(a.frozenK,a.m.mass),fine=dynamics(b.m,b.frozenK,j);return {base:summarize(a),refined:summarize(b),baseModes:baseModes.map(x=>({frequency:x.frequency,residual:x.residual})),dynamic:fine};}
export function calibrate(records:CalibrationRecord[],sig:string){const train=records.filter(r=>r.signature===sig&&r.role==='calibration'&&r.uncertaintyHz>0),holdout=records.filter(r=>r.signature===sig&&r.role==='verification');if(!train.length)return null;const w=train.map(r=>1/r.uncertaintyHz**2),den=train.reduce((v,r,i)=>v+w[i]*r.predictedHz**2,0);if(!(den>0))return null;const factor=train.reduce((v,r,i)=>v+w[i]*r.predictedHz*r.measuredHz,0)/den;if(!(factor>0))return null;const residuals=(rs:CalibrationRecord[])=>rs.map(r=>({specimen:r.specimen,actual:r.measuredHz,calibrated:r.predictedHz*factor,error:r.predictedHz*factor-r.measuredHz,uncertainty:r.uncertaintyHz}));return {factor,massMultiplier:1/(factor*factor),train:residuals(train),holdout:residuals(holdout)};}
export function patch3d(p:Physical){const m=makeMesh(p),strain=[.001,-.0002,.0004,.0003,-.0001,.0002],u=(v:V3)=>[strain[0]*v[0]+strain[3]*v[1]+strain[5]*v[2],strain[1]*v[1]+strain[4]*v[2],strain[2]*v[2]];return Math.max(...m.tets.flatMap(t=>mv(t.B,t.ids.flatMap(i=>u(m.nodes[i]))).map((v,i)=>Math.abs(v-strain[i]))));}
