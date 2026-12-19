import type {Solid,Study} from './engineering';
import type {Vec} from './model';
import {bounds,inspect} from './numerical';

export const settings={rpm:1200,ct:.09,imbalance:1,clearance:1,tx:0,ty:0,zone:.2,guard:.01,points:''};
export type Settings=typeof settings;
export type Disk={x:number;y:number;r:number;lo:number;hi:number};
export function disks(items:Solid[]):Disk[]{
 // Propeller group is serialized as hub, blade A, blade B for each station.
 const p=items.filter(a=>a.group==='propellers');
 return p.filter((_,i)=>i%3===0).map((hub,i)=>{
   const box=bounds([hub]),x=(box.lo[0]+box.hi[0])/2,y=(box.lo[1]+box.hi[1])/2;
   const blades=p.slice(3*i+1,3*i+3),z=bounds(blades);
   return {x,y,r:Math.max(...blades.flatMap(b=>b.ring.map(v=>Math.hypot(v[0]-x,v[1]-y)))),lo:z.lo[2],hi:z.hi[2]};
 });
}
export function rotor(d:Disk,rpm:number,ct:number,rho:number){
 const diameter=d.r/500,area=Math.PI*(diameter/2)**2;
 const thrust=ct*rho*(rpm/60)**2*diameter**4;
 const induced=Math.sqrt(thrust/(2*rho*area));
 return {thrust,induced,wake:2*induced,power:induced*thrust};
}
export function gap(d:Disk,b:Solid){
 let dist=Infinity,inside=false;
 b.ring.forEach(([x,y],i)=>{
   const [u,v]=b.ring[(i+1)%b.ring.length],dx=u-x,dy=v-y;
   const t=Math.max(0,Math.min(1,((d.x-x)*dx+(d.y-y)*dy)/(dx*dx+dy*dy||1)));
   dist=Math.min(dist,Math.hypot(x+t*dx-d.x,y+t*dy-d.y));
   if((y>d.y)!==(v>d.y)&&d.x<x+dx*(d.y-y)/dy)inside=!inside;
 });
 const z=b.ring[0][2];
 return Math.hypot(inside?0:Math.max(0,dist-d.r),Math.max(0,d.lo-z,z-b.depth-d.hi));
}
export function conflicts(items:Solid[],limit:number){
 const ds=disks(items),rows:{pair:string;distance:number}[]=[];
 ds.forEach((d,i)=>{
   const nearest=new Map<string,number>();
   for(const b of items)if(b.group!=='propellers'){
     const value=gap(d,b);
     nearest.set(b.group,Math.min(nearest.get(b.group)??Infinity,value));
   }
   ds.slice(i+1).forEach((o,j)=>nearest.set('Rotor '+(i+j+2),Math.hypot(Math.max(0,Math.hypot(d.x-o.x,d.y-o.y)-d.r-o.r),Math.max(0,d.lo-o.hi,o.lo-d.hi))));
   for(const [name,distance] of nearest)if(distance<=limit+1e-8)rows.push({pair:'Rotor '+(i+1)+' / '+name,distance});
 });
 return rows.sort((a,b)=>a.distance-b.distance);
}

// Vertical grillage with deflection, X rotation and Y rotation per node.
// Nodes 0..5 are the central ring, 6..11 motor mounts. The centre is clamped.
export function frame(s:Study,radius:number,loadFactor:number){
 const n=36,K=Array.from({length:n},()=>new Float64Array(n+1));
 const E=s.modulus*1000,I=s.width*s.height**3/12;
 const a=Math.max(s.width,s.height),b=Math.min(s.width,s.height);
 const G=E/2.6,J=a*b**3*(1/3-.21*b/a*(1-b**4/(12*a**4)));
 const point=(i:number)=>{const r=i<0?0:i<6?radius:radius+s.span;return [r*Math.cos(i*Math.PI/3),r*Math.sin(i*Math.PI/3)]};
 const members:{name:string;moment:number[][]}[]=[];
 function connect(i:number,j:number,name:string){
   const [x,y]=point(i),[u,v]=point(j),L=Math.hypot(u-x,v-y),c=(u-x)/L,t=(v-y)/L;
   const T=Array.from({length:6},()=>new Float64Array(n));
   [i,j].forEach((node,k)=>{
     if(node<0)return;
     const r=k*3,l=node*3;
     T[r][l]=1;T[r+1][l+1]=t;T[r+1][l+2]=-c;
     T[r+2][l+1]=c;T[r+2][l+2]=t;
   });
   const B=Array.from({length:6},()=>Array(6).fill(0));
   const idx=[0,1,3,4];
   [[12,6*L,-12,6*L],[6*L,4*L*L,-6*L,2*L*L],[-12,-6*L,12,-6*L],[6*L,2*L*L,-6*L,4*L*L]].forEach((row,k)=>row.forEach((val,l)=>B[idx[k]][idx[l]]=val*E*I/L**3));
   B[2][2]=B[5][5]=G*J/L;B[2][5]=B[5][2]=-G*J/L;
   const local=B.map(row=>Array.from({length:n},(_,k)=>row.reduce((sum,val,l)=>sum+val*T[l][k],0)));
   for(let r=0;r<6;r++)for(let k=0;k<n;k++)if(T[r][k])for(let l=0;l<n;l++)K[k][l]+=T[r][k]*local[r][l];
   members.push({name,moment:[local[1],local[4]]});
 }
 for(let i=0;i<6;i++){
   connect(-1,i,'Spoke '+(i+1));connect(i,(i+1)%6,'Ring '+(i+1));connect(i,i+6,'Arm '+(i+1));
   K[3*(i+6)][n]=s.force*(i===0?loadFactor:1);
 }
 for(let i=0;i<n;i++){
   const pivot=K[i][i];if(!(pivot>0))return null;
   for(let j=i;j<=n;j++)K[i][j]/=pivot;
   for(let k=0;k<n;k++)if(k!==i){const f=K[k][i];for(let j=i;j<=n;j++)K[k][j]-=f*K[i][j]}
 }
 const stress=members.map(({name,moment})=>({name,value:Math.max(...moment.map(row=>Math.abs(row.reduce((sum,x,i)=>sum+x*K[i][n],0))))*s.height/(2*I)}));
 const tips=Array.from({length:6},(_,i)=>K[18+3*i][n]);
 return {stress,tips};
}
export function gdt(c:Settings){
 const rows=c.points.trim().split(/\r?\n/).map(line=>line.split(',').map(v=>v.trim()===''?NaN:Number(v)));
 if(rows.length<2||rows.some(row=>row.length!==3||row.some(x=>!Number.isFinite(x)||Math.abs(x)>1e6)))return null;
 const points=rows as Vec[];
 const [x,y,z]=points[0],last=points.at(-1)!;
 if(points.some((p,i)=>i>0&&p[2]<=points[i-1][2]))return null;
 const position=2*Math.max(...points.map(([a,b])=>Math.hypot(a-c.tx,b-c.ty)));
 const drift=Math.hypot(last[0]-x,last[1]-y);
 return {position,drift,span:last[2]-z,status:inspect(0,position,c.zone,c.guard)};
}
