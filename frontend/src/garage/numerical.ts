import type {Solid,Study} from './engineering';
import type {Vec} from './model';

export function bounds(items:Solid[]){
 const lo=[Infinity,Infinity,Infinity],hi=lo.map(x=>-x);
 for(const a of items)for(const p of a.ring)for(let i=0;i<3;i++){
   lo[i]=Math.min(lo[i],p[i]-(i===2?a.depth:0));hi[i]=Math.max(hi[i],p[i]);
 }
 return {lo,hi,size:hi.map((x,i)=>x-lo[i])};
}
export function inspect(nominal:number,measured:number,tolerance:number,uncertainty:number){
 const error=Math.abs(measured-nominal);
 if(error+uncertainty<=tolerance+1e-9)return 'Within limits';
 return error-uncertainty>tolerance+1e-9?'Outside limits':'Indeterminate';
}
// Intersect the intervals of positive penetration on every separating axis.
export function sweep(a:Solid,b:Solid,d:Vec){
 let start=0,end=1;
 function interval(l:number,h:number,v:number){
   if(Math.abs(v)<1e-12)return l<0&&h>0;
   const u=l/v,w=h/v;
   start=Math.max(start,Math.min(u,w));end=Math.min(end,Math.max(u,w));
   return start<end;
 }
 const z=b.ring[0][2]-a.ring[0][2];
 if(!interval(z-b.depth,z+a.depth,d[2]))return null;
 for(const ring of [a.ring,b.ring])for(let i=0;i<ring.length;i++){
   const p=ring[i],q=ring[(i+1)%ring.length],x=p[1]-q[1],y=q[0]-p[0];
   const project=(v:Vec)=>x*v[0]+y*v[1];
   const u=a.ring.map(project),v=b.ring.map(project);
   if(!interval(Math.min(...v)-Math.max(...u),Math.max(...v)-Math.min(...u),project(d)))return null;
 }
 return {start,end};
}
// Hermite beam elements. Clamp node 0 by eliminating its two degrees of freedom.
export function beam(s:Study,n=12){
 const m=2*n,L=s.span/n,EI=s.modulus*1000*s.width*s.height**3/12;
 const K=Array.from({length:m},()=>new Float64Array(m+1));
 const local=[[12,6*L,-12,6*L],[6*L,4*L*L,-6*L,2*L*L],[-12,-6*L,12,-6*L],[6*L,2*L*L,-6*L,4*L*L]];
 for(let e=0;e<n;e++)for(let i=0;i<4;i++)for(let j=0;j<4;j++){
   const row=2*e+i-2,col=2*e+j-2;
   if(row>=0&&col>=0)K[row][col]+=EI/L**3*local[i][j];
 }
 K[m-2][m]=s.force;
 for(let i=0;i<m;i++){
   const pivot=K[i][i];
   if(!(pivot>0))throw Error('Ill-conditioned beam system');
   for(let j=i;j<=m;j++)K[i][j]/=pivot;
   for(let k=0;k<m;k++)if(k!==i){
     const f=K[k][i];for(let j=i;j<=m;j++)K[k][j]-=f*K[i][j];
   }
 }
 const u=[0,0,...K.map(r=>r[m])];
 return Array.from({length:n+1},(_,i)=>{
   const j=Math.min(i,n-1)*2,row=i===n?3:1;
   const moment=local[row].reduce((v,k,r)=>v+k*u[j+r],0)*EI/L**3;
   return {x:i*L,displacement:u[2*i],stress:Math.abs(moment)*6/(s.width*s.height**2)};
 });
}
// D3Q19 single-relaxation-time lattice Boltzmann, normalized lattice units.
export function flow(items:Solid[],N=32,steps=100){
 const {size,lo}=bounds(items),h=Math.max(...size)/(N*.56);
 const X=2*N,Y=N,Z=N,M=X*Y*Z;
 const mask=new Uint8Array(M);
 const offset=lo.map((v,i)=>v+size[i]/2-h*N*(i===0?.7:.5));
 for(const body of items){
   const {lo:l,hi:r}=bounds([body]);
   const min=l.map((v,i)=>Math.ceil((v-offset[i])/h-.5));
   const max=r.map((v,i)=>Math.floor((v-offset[i])/h-.5));
   for(let x=min[0];x<=max[0];x++)for(let y=min[1];y<=max[1];y++){
     const px=offset[0]+(x+.5)*h,py=offset[1]+(y+.5)*h;
     let inside=false;
     body.ring.forEach(([a,b],i)=>{
       const [c,d]=body.ring[(i+1)%body.ring.length];
       if((b>py)!==(d>py)&&px<a+(py-b)*(c-a)/(d-b))inside=!inside;
     });
     if(inside)for(let z=min[2];z<=max[2];z++)mask[x+X*(y+Y*z)]=1;
   }
 }
 const occupied=mask.reduce((a,b)=>a+b,0);
 if(!occupied)throw Error('No solids resolved at this grid size');
 const dirs:Vec[]=[];
 for(let i=-1;i<=1;i++)for(let j=-1;j<=1;j++)for(let k=-1;k<=1;k++)if(i*i+j*j+k*k<=2)dirs.push([i,j,k]);
 const weights=dirs.map(([a,b,c])=>[1/3,1/18,1/36][a*a+b*b+c*c]);
 const U=.045;
 const inlet=dirs.map(([x],i)=>weights[i]*(1+3*x*U+4.5*(x*U)**2-1.5*U*U));
 let f=new Float32Array(M*19),next=new Float32Array(M*19);
 const link=new Int32Array(M*19),speed=new Float32Array(M);
 for(let p=0;p<M;p++){
   const x=p%X,y=Math.floor(p/X)%Y,z=Math.floor(p/(X*Y));
   f.set(inlet,p*19);
   dirs.forEach(([a,b,c],i)=>{
     const q=x-a+X*((y-b+Y)%Y+Y*((z-c+Z)%Z));
     link[19*p+i]=x===0?-1:x===X-1?(p-1)*19+i:mask[q]?p*19+18-i:q*19+i;
   });
 }
 let change=0;
 for(let t=0;t<steps;t++){
   change=0;
   for(let p=0;p<M;p++){
     if(mask[p])continue;
     let rho=0,u=0,v=0,w=0;const j=19*p;
     for(let i=0;i<19;i++){
       const k=link[j+i],a=k<0?inlet[i]:f[k];
       next[j+i]=a;rho+=a;u+=a*dirs[i][0];v+=a*dirs[i][1];w+=a*dirs[i][2];
     }
     u/=rho;v/=rho;w/=rho;
     const sq=u*u+v*v+w*w,mag=Math.sqrt(sq)/U;
     if(!Number.isFinite(mag)||mag>10)throw Error('Unstable flow solution');
     change=Math.max(change,Math.abs(mag-speed[p]));speed[p]=mag;
     for(let i=0;i<19;i++){
       const a=dirs[i][0]*u+dirs[i][1]*v+dirs[i][2]*w;
       next[j+i]+=(rho*weights[i]*(1+3*a+4.5*a*a-1.5*sq)-next[j+i])/.8;
     }
   }
   [f,next]=[next,f];
 }
 return {speed,mask,occupied,change,N,h,steps};
}
