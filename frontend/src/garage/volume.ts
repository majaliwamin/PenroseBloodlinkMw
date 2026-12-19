import {bounds} from './numerical';
import type {Solid,Study} from './engineering';
// Voxelized assembly with compliant interfaces. Six linear tetrahedra share a cube diagonal.
export const materials={frameNu:.3,armNu:.28,motorNu:.31,caseNu:.35,bolt:0,boltE:200,areaNode:2,grip:8,boltNu:.3,armE:45,caseE:3,motorE:110,joint:50000,support:0,pad:10000};
export function jointRates(c:typeof materials){
 const axial=1000*c.boltE*c.areaNode/c.grip;
 const shear=axial/(2*(1+c.boltNu));
 return c.bolt?[shear,shear,axial]:[c.joint,c.joint,c.joint];
}
export function volume(items:Solid[],s:Study,c=materials){
 const rates=jointRates(c);
 const solids=items.filter(a=>a.group!=='propellers');
 if(!solids.some(a=>a.group==='frame')||!solids.some(a=>a.group==='motors'))throw Error('Install frame and motors first.');
 const {lo,size}=bounds(solids),h=Math.max(...size)/32;
 const cells=new Map<number,Set<string>>();
 const id=(x:number,y:number,z:number)=>x+64*y+4096*z;
 for(const b of solids){
   const box=bounds([b]);
   const l=box.lo.map((v,i)=>Math.floor((v-lo[i])/h)),r=box.hi.map((v,i)=>Math.ceil((v-lo[i])/h));
   for(let x=l[0];x<r[0];x++)for(let y=l[1];y<r[1];y++){
     const px=lo[0]+(x+.5)*h,py=lo[1]+(y+.5)*h;
     let inside=false;
     b.ring.forEach(([a,v],i)=>{
       const [u,w]=b.ring[(i+1)%b.ring.length];
       if((v>py)!==(w>py)&&px<a+(py-v)*(u-a)/(w-v))inside=!inside;
     });
     if(inside)for(let z=l[2];z<r[2];z++){
       const k=id(x,y,z);if(!cells.has(k))cells.set(k,new Set());cells.get(k)!.add(b.group);
     }
   }
 }
 const root=[...cells.keys()].find(k=>cells.get(k)!.has('frame'));
 if(root===undefined)throw Error('Frame unresolved at this mesh size.');
 const connected=new Set([root]);
 for(const k of connected)for(const delta of [1,-1,64,-64,4096,-4096])if(cells.has(k+delta))connected.add(k+delta);
 const core=bounds(solids.filter(a=>a.group==="frame"));
 const nodes=new Map<number,number>(),fixed=new Set<number>(),loaded=new Set<number>();
 const owner=(k:number)=>[...cells.get(k)!][0];
 const classes=(g:string)=>g==='arms'||g==='landing'?1:g==='motors'?2:g==='frame'?0:3;
 const stiffness=[s.modulus,c.armE,c.motorE,c.caseE];
 const templatesByMaterial=stiffness.map((mod,index)=>{
 const nu=[c.frameNu,c.armNu,c.motorNu,c.caseNu][index],E=mod*1000,mu=E/(2*(1+nu)),lambda=E*nu/((1+nu)*(1-2*nu));
 const axes=[1,64,4096];
 const templates=[];
 for(let a=0;a<3;a++)for(let b=0;b<3;b++)if(a!==b){
   const c=3-a-b;
   const g:number[][]=Array.from({length:4},()=>[0,0,0]);
   [a,b,c].forEach((axis,i)=>{g[i][axis]=-1/h;g[i+1][axis]=1/h});
   const K=new Float64Array(144);
   for(let i=0;i<12;i++)for(let j=0;j<12;j++){
     const u=g[Math.floor(i/3)],v=g[Math.floor(j/3)],x=i%3,y=j%3;
     K[i*12+j]=h**3/6*(lambda*u[x]*v[y]+mu*u[y]*v[x]+(x===y?mu*(u[0]*v[0]+u[1]*v[1]+u[2]*v[2]):0));
   }
   templates.push({g,K,mu,offset:[0,axes[a],axes[a]+axes[b],4161]});
 }
 return templates;
 });
 const elements:{d:number[];t:typeof templatesByMaterial[number][number];cell:number}[]=[];
 const links=new Map<string,[number,number]>();
 const geography=new Map<number,Map<string,number>>();
 const feet=new Map<number,number>();
 for(const k of connected)for(const t of templatesByMaterial[classes(owner(k))]){
   const d:number[]=[];
   for(const o of t.offset){
     const key=k+o;
     const group=owner(k);
     const at=geography.get(key)??new Map<string,number>();
     if(!at.has(group)){
       const next=nodes.size;
       for(const other of at.values())links.set(other+'-'+next,[other,next]);
       at.set(group,next);nodes.set(next,key);geography.set(key,at);
     }
     const i=at.get(group)!;
     if(group==='landing')feet.set(i,Math.floor(key/4096));
     if(!c.support&&group==="frame"&&Math.hypot(lo[0]+(key%64)*h-core.lo[0]-core.size[0]/2,lo[1]+(Math.floor(key/64)%64)*h-core.lo[1]-core.size[1]/2)<1.6*h)fixed.add(i);
     if(group==='motors')loaded.add(i);
     d.push(i*3,i*3+1,i*3+2);
   }
   elements.push({d,t,cell:k});
 }
 const pads=new Set<number>();
 if(c.support){
   const bottom=Math.min(...feet.values());
   for(const [i,z] of feet)if(z===bottom)pads.add(i);
 }
 if(fixed.size+pads.size<3)throw Error("Support is absent or unresolved. Check assembly geometry.");
 for(const i of fixed)loaded.delete(i);
 if(!loaded.size)throw Error('No motor load path connected to frame at this resolution.');
 const n=3*nodes.size,vec=()=>new Float64Array(n);
 const u=vec(),r=vec(),p=vec(),diag=vec(),q=vec();
 for(const i of loaded)r[i*3+2]=6*s.force/loaded.size;
 for(const {d,t} of elements)for(let j=0;j<12;j++)diag[d[j]]+=t.K[j*13];
 for(const [i,j] of links.values())for(let a=0;a<3;a++){
   diag[3*i+a]+=rates[a];diag[3*j+a]+=rates[a];
 }
 for(const i of pads)for(let a=0;a<3;a++)diag[3*i+a]+=c.pad;
 let rz=0;
 for(let i=0;i<n;i++){p[i]=r[i]/diag[i];rz+=p[i]*r[i]}
 const initial=rz;
 let iter=0;
 for(;iter<4500&&rz>initial*1e-10;iter++){
   q.fill(0);
   for(const {d,t} of elements)for(let j=0;j<12;j++){
     let v=0;for(let k=0;k<12;k++)v+=t.K[j*12+k]*p[d[k]];
     q[d[j]]+=v;
   }
   for(const [i,j] of links.values())for(let a=0;a<3;a++){
     const f=rates[a]*(p[3*i+a]-p[3*j+a]);
     q[3*i+a]+=f;q[3*j+a]-=f;
   }
   for(const i of pads)for(let a=0;a<3;a++)q[3*i+a]+=c.pad*p[3*i+a];
   for(const i of fixed)q.fill(0,i*3,i*3+3);
   let pq=0;for(let i=0;i<n;i++)pq+=p[i]*q[i];
   if(!(pq>0))throw Error('Singular stiffness system');
   const alpha=rz/pq;let next=0;
   for(let i=0;i<n;i++){u[i]+=alpha*p[i];r[i]-=alpha*q[i];next+=r[i]*r[i]/diag[i]}
   for(let i=0;i<n;i++)p[i]=r[i]/diag[i]+next/rz*p[i];
   rz=next;
 }
 const peaks=new Map<string,number>();
 for(const {d,t,cell} of elements){
   const grad=(i:number,j:number)=>t.g.reduce((v,g,k)=>v+g[j]*u[d[k*3+i]],0);
   const a=grad(0,0),b=grad(1,1),c=grad(2,2);
   const shear=(i:number,j:number)=>(grad(i,j)+grad(j,i))**2;
   const vm=t.mu*Math.sqrt(2*((a-b)**2+(b-c)**2+(c-a)**2)+3*(shear(0,1)+shear(1,2)+shear(2,0)));
   const group=owner(cell);peaks.set(group,Math.max(peaks.get(group)??0,vm));
 }
 let tip=0;for(let i=0;i<n;i+=3)tip=Math.max(tip,Math.hypot(u[i],u[i+1],u[i+2]));
 return {joints:links.size,supports:fixed.size+pads.size,tip,h,iter,residual:Math.sqrt(rz/initial),peaks:[...peaks],omitted:cells.size-connected.size,elements:elements.length,nodes:n/3,missing:[...new Set(solids.map(b=>b.group))].filter(g=>!peaks.has(g))};
}
