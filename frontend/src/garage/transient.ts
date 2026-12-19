import {section,hover} from './blade';
import {materials} from './volume';
import {type Solid} from './engineering';
import {gap,disks,type Disk} from './systems';
import type {Vec} from './model';

export const extra={...materials,phase:0,station:6,drawing:'',revision:'',instrument:'',calibration:'',datums:'',feature:'',reviewer:'',report:''};
export function turned(b:Solid,d:Disk,angle:number):Solid{
 const c=Math.cos(angle),s=Math.sin(angle);
 return {...b,ring:b.ring.map(([x,y,z])=>[d.x+c*(x-d.x)-s*(y-d.y),d.y+s*(x-d.x)+c*(y-d.y),z])};
}
// A separating axis at the midpoint certifies an entire interval when its
// gap exceeds the maximum combined arc travel of any two vertices.
export function firstContact(a:Solid,da:Disk,b:Solid,db:(Disk & {direction:number})|null,sign:number,phase:number,moving=true){
 const z=a.ring[0][2],w=b.ring[0][2];
 if(z-a.depth>w+1e-9||w-b.depth>z+1e-9)return null;
 function at(t:number){
   const left=turned(a,da,sign*t+(sign<0?phase:0));
   const right=db?turned(b,db,db.direction*t+(db.direction<0?phase:0)):b;
   let gap=-Infinity;
   for(const shape of [left,right])shape.ring.forEach(([x,y],i)=>{
     const [u,v]=shape.ring[(i+1)%shape.ring.length],length=Math.hypot(u-x,v-y);
     if(!length)return;
     const project=([p,q]:Vec)=>((y-v)*p+(u-x)*q)/length;
     const A=left.ring.map(project),B=right.ring.map(project);
     gap=Math.max(gap,Math.min(...A)-Math.max(...B),Math.min(...B)-Math.max(...A));
   });
   return gap;
 }
 const radius=(s:Solid,d:Disk)=>Math.max(...s.ring.map(([x,y])=>Math.hypot(x-d.x,y-d.y)));
 const rate=radius(a,da)+(db?radius(b,db):0);
 if(at(0)<=1e-9)return {lo:0,hi:0,confirmed:true};
 if(!moving)return null;
 let searches=0;
 function search(lo:number,hi:number):{lo:number;hi:number;confirmed:boolean}|null{
   const mid=(lo+hi)/2,g=at(mid);
   if(g>rate*(hi-lo)/2+1e-9)return null;
   if(hi-lo<1e-5||++searches>12000)return {lo,hi,confirmed:g<=0||at(hi)<=0};
   return search(lo,mid)??search(mid,hi);
 }
 return search(0,2*Math.PI);
}
export function timeline(items:Solid[],rpm:number,phase:number){
 const ds=disks(items),p=items.filter(b=>b.group==='propellers');
 if(ds.length!==6)throw Error('Install the six propellers first.');
 const events=new Map<string,{pair:string;ms:number;end:number;confirmed:boolean}>();
 const factor=rpm?60000/(2*Math.PI*rpm):0;
 ds.forEach((d,i)=>{
   for(const a of p.slice(i*3+1,i*3+3)){
     function check(b:Solid,name:string,other:(Disk & {direction:number})|null){
       const pair='Rotor '+(i+1)+' / '+name;
       const hit=firstContact(a,d,b,other,i%2?-1:1,phase*Math.PI/180,rpm>0);
       if(hit&&hit.lo*factor<(events.get(pair)?.ms??Infinity))events.set(pair,{pair,ms:hit.lo*factor,end:hit.hi*factor,confirmed:hit.confirmed});
     }
     for(const b of items)if(b.group!=='propellers'&&gap(d,b)<=1e-8)check(b,b.group,null);
     for(let j=i+1;j<ds.length;j++){
       const o=ds[j];
       if(Math.hypot(d.x-o.x,d.y-o.y)>d.r+o.r+1e-8)continue;
       for(const b of p.slice(j*3+1,j*3+3))check(b,'Rotor '+(j+1),{...o,direction:j%2?-1:1});
     }
   }
 });
 return [...events.values()].sort((a,b)=>a.ms-b.ms);
}
// D3Q19 domain for one or six moving rotors. Link bounce-back includes wall velocity.
export function bladeFlow(items:Solid[],station:number,rpm:number,steps:number,phase:number){
 const all=station===6,ds=disks(items),d=ds[all?0:station];
 if(!d||!rpm)throw Error('Install propellers and enter a positive RPM.');
 const p=items.filter(b=>b.group==='propellers');
 const rotors=all?ds:[d];
 if(all&&ds.length!==6)throw Error('Six installed rotors required');
 const N=all?65:49,Z=13,M=N*N*Z,H=(N-1)/2;
 const cx=rotors.reduce((s,r)=>s+r.x,0)/rotors.length,cy=rotors.reduce((s,r)=>s+r.y,0)/rotors.length;
 const h=Math.max(...rotors.map(r=>Math.max(Math.abs(r.x-cx),Math.abs(r.y-cy))+r.r))/(H-5);
 const maxR=Math.max(...rotors.map(r=>r.r))/h;
 const R=d.r/Math.hypot(1,.13),load=hover(R,rpm,1.225);
 if(load.tip>100)throw Error('Tip speed above 100 m/s. Reduce RPM for this low-speed model.');
 // Bound lattice Mach number and compute physical speed from actual angular advance.
 const target=.03+.035*Math.min(1,load.tip/25);
 if(all)steps=Math.ceil(2*Math.PI*maxR/target)+1;
 const omega=all?2*Math.PI/(steps-1):target/maxR;
 const scale=h/1000*rpm*Math.PI/(30*omega);
 const inflow=load.induced/scale;
 const centres=rotors.map((r,i)=>({x:H+(r.x-cx)/h,y:H+(r.y-cy)/h,sign:(all?i:station)%2?-1:1}));
 const peaks:number[]=[];
 const mid=(d.lo+d.hi)/2;
 const dirs:Vec[]=[];
 for(let i=-1;i<=1;i++)for(let j=-1;j<=1;j++)for(let k=-1;k<=1;k++)if(i*i+j*j+k*k<=2)dirs.push([i,j,k]);
 const weights=dirs.map(([x,y,z])=>[1/3,1/18,1/36][x*x+y*y+z*z]);
 const neighbor=new Int32Array(M*19);
 let f=new Float32Array(M*19),out=new Float32Array(M*19);
 const mask=new Uint8Array(M),speed=new Float32Array(M);
 for(let p=0;p<M;p++){
   f.set(weights,p*19);
   dirs.forEach(([x,y,z],i)=>{
     const a=p%N-x,b=Math.floor(p/N)%N-y,c=Math.floor(p/N/N)-z;
     neighbor[p*19+i]=a<0||b<0||c<0||a>=N||b>=N||c>=Z?-1:a+N*(b+N*c);
   });
 }
 for(let t=0;t<steps;t++){
   mask.fill(0);
   for(let index=0;index<rotors.length;index++){
     const d=rotors[index],centre=centres[index],base=3*(all?index:station);
     const radius=Math.ceil(d.r/h)+1;
     for(const blade of p.slice(base+1,base+3)){
     const b=turned(blade,d,centre.sign*omega*t+(centre.sign<0?phase*Math.PI/180:0));
     for(let x=Math.floor(centre.x)-radius;x<=centre.x+radius;x++)for(let y=Math.floor(centre.y)-radius;y<=centre.y+radius;y++){
       const px=cx+(x-H)*h,py=cy+(y-H)*h;
       const dx=(b.ring[3][0]-b.ring[0][0])/(.92*R),dy=(b.ring[3][1]-b.ring[0][1])/(.92*R);
       const r=((px-d.x)*dx+(py-d.y)*dy)/R;
       if(r<.08||r>1)continue;
       const {pitch,chord}=section(r),tangent=centre.sign*((py-d.y)*dx-(px-d.x)*dy);
       if(Math.abs(tangent)>.5*R*chord*Math.cos(pitch))continue;
       // Resolve the local pitched mean surface to the nearest lattice layer.
       const z=6+Math.round(tangent*Math.tan(pitch)/h);
       if(z>=0&&z<Z){
         const slot=x+N*(y+N*z);
         if(mask[slot]&&mask[slot]!==index+1)throw Error('Rotor boundaries share a cell. Check blade clearance.');
         mask[slot]=index+1;
       }
     }
     }
   }
   for(let p=0;p<M;p++){
     const j=p*19,x=p%N-H,y=Math.floor(p/N)%N-H;
     if(mask[p]){out.set(weights,j);speed[p]=0;continue}
     let rho=0,u=0,v=0,w=0;
     for(let i=0;i<19;i++){
       const q=neighbor[j+i],a=dirs[i][0],b=dirs[i][1],c=dirs[i][2];
       const wall=q>=0&&mask[q]?centres[mask[q]-1]:undefined;
       const value=q<0?weights[i]:wall?f[j+18-i]+6*weights[i]*omega*wall.sign*(b*(x+H-wall.x)-a*(y+H-wall.y)):f[q*19+i];
       out[j+i]=value;rho+=value;u+=a*value;v+=b*value;w+=c*value;
     }
     u/=rho;v/=rho;w/=rho;
     // Relax axial velocity toward hover inflow immediately below each disk.
     if(Math.floor(p/(N*N))===4&&centres.some(o=>(x+H-o.x)**2+(y+H-o.y)**2<=(R/h)**2))w+=.12*(-inflow-w);
     const sq=u*u+v*v+w*w;
     if(!Number.isFinite(sq)||sq>.25)throw Error('Unstable rotor solution');
     speed[p]=Math.sqrt(sq)*scale;
     for(let i=0;i<19;i++){
       const a=dirs[i][0]*u+dirs[i][1]*v+dirs[i][2]*w;
       out[j+i]+=(rho*weights[i]*(1+3*a+4.5*a*a-1.5*sq)-out[j+i])/.8;
     }
   }
   if(t%Math.ceil((steps-1)/12)===0||t===steps-1)peaks.push(speed.reduce((a,b)=>Math.max(a,b),0));
   [f,out]=[out,f];
 }
 return {tip:load.tip,peaks,steps,rotors:rotors.length,speed,mask,N,Z,h,mid,angle:omega*(steps-1)*180/Math.PI,ms:(steps-1)*Math.abs(omega)*60000/(2*Math.PI*rpm)};
}
