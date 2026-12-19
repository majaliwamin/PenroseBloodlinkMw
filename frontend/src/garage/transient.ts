import {type Solid,overlap} from './engineering';
import {disks,type Disk} from './systems';
import type {Vec} from './model';

export const extra={phase:0,station:0,drawing:'',revision:'',instrument:'',calibration:'',datums:'',feature:'',reviewer:'',report:''};
export function turned(b:Solid,d:Disk,angle:number):Solid{
 const c=Math.cos(angle),s=Math.sin(angle);
 return {...b,ring:b.ring.map(([x,y,z])=>[d.x+c*(x-d.x)-s*(y-d.y),d.y+s*(x-d.x)+c*(y-d.y),z])};
}
export function timeline(items:Solid[],rpm:number,phase:number){
 const ds=disks(items),p=items.filter(b=>b.group==='propellers');
 const fixed=items.filter(b=>b.group!=='propellers');
 const events=new Map<string,{first:number;count:number}>();
 const steps=rpm?360:1;
 for(let n=0;n<steps;n++){
   const blades=ds.map((d,i)=>p.slice(3*i+1,3*i+3).map(b=>turned(b,d,(i%2?phase-n:n)*Math.PI/180)));
   const mark=(key:string)=>{
     const r=events.get(key)??{first:n,count:0};r.count++;events.set(key,r);
   };
   blades.forEach((pair,i)=>{
     const groups=new Set<string>();
     for(const b of fixed)if(pair.some(a=>overlap(a,b)))groups.add(b.group);
     for(const g of groups)mark('Rotor '+(i+1)+' / '+g);
     for(let j=i+1;j<blades.length;j++)if(pair.some(a=>blades[j].some(b=>overlap(a,b))))mark('Rotor '+(i+1)+' / Rotor '+(j+1));
   });
 }
 return [...events].map(([pair,v])=>({pair,...v,ms:rpm?v.first*60000/(rpm*360):0}));
}
// Local D3Q19 domain around one moving rotor. Link bounce-back includes wall velocity.
export function bladeFlow(items:Solid[],station:number,rpm:number,steps:number,phase:number){
 const d=disks(items)[station];
 if(!d||!rpm)throw Error('Install propellers and enter a positive RPM.');
 const blades=items.filter(b=>b.group==='propellers').slice(3*station+1,3*station+3);
 const N=49,Z=13,M=N*N*Z,H=24,h=d.r/18,omega=(station%2?-1:1)*.06/18;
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
   for(const blade of blades){
     const b=turned(blade,d,omega*t+(station%2?phase*Math.PI/180:0));
     for(let x=5;x<N-5;x++)for(let y=5;y<N-5;y++){
       const px=d.x+(x-H)*h,py=d.y+(y-H)*h;
       let inside=false;
       b.ring.forEach(([a,v],i)=>{
         const [u,w]=b.ring[(i+1)%b.ring.length];
         if((v>py)!==(w>py)&&px<a+(py-v)*(u-a)/(w-v))inside=!inside;
       });
       if(inside)for(let z=0;z<Z;z++)if(Math.abs((z-6)*h)<= (d.hi-d.lo)/2)mask[x+N*(y+N*z)]=1;
     }
   }
   for(let p=0;p<M;p++){
     const j=p*19,x=p%N-H,y=Math.floor(p/N)%N-H;
     if(mask[p]){out.set(weights,j);speed[p]=0;continue}
     let rho=0,u=0,v=0,w=0;
     for(let i=0;i<19;i++){
       const q=neighbor[j+i],[a,b,c]=dirs[i];
       const value=q<0?weights[i]:mask[q]?f[j+18-i]+6*weights[i]*omega*(b*x-a*y):f[q*19+i];
       out[j+i]=value;rho+=value;u+=a*value;v+=b*value;w+=c*value;
     }
     u/=rho;v/=rho;w/=rho;
     const sq=u*u+v*v+w*w;
     if(!Number.isFinite(sq)||sq>.25)throw Error('Unstable rotor solution');
     speed[p]=Math.sqrt(sq)/.06;
     for(let i=0;i<19;i++){
       const a=dirs[i][0]*u+dirs[i][1]*v+dirs[i][2]*w;
       out[j+i]+=(rho*weights[i]*(1+3*a+4.5*a*a-1.5*sq)-out[j+i])/.8;
     }
   }
   [f,out]=[out,f];
 }
 return {speed,mask,N,Z,h,mid,angle:omega*(steps-1)*180/Math.PI,ms:(steps-1)*Math.abs(omega)*60000/(2*Math.PI*rpm)};
}
