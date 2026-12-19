import type {Vec} from './model';

// A symmetric, closed trailing edge 12% section. Dimensions relative to radius.
export function section(r:number){
 const f=(r-.08)/.92;
 return {pitch:(32-23*f)*Math.PI/180,chord:.16+.10*Math.sin(Math.PI*f)-.08*f};
}
export function loft(sign:number){
 return Array.from({length:13},(_,i)=>{
   const r=.08+.92*i/12,{pitch,chord}=section(r);
   return Array.from({length:20},(_,j):Vec=>{
     const x=(1-Math.cos(j*Math.PI/10))/2;
     const z=(j<10?1:-1)*.6*(.2969*Math.sqrt(x)-.126*x-.3516*x*x+.2843*x**3-.1036*x**4);
     const y=.5-x;
     return [r,sign*chord*(y*Math.cos(pitch)-z*Math.sin(pitch)),chord*(y*Math.sin(pitch)+z*Math.cos(pitch))];
   });
 });
}

// Uniform hover inflow from blade-element thrust balanced against disk momentum.
export function hover(radiusMM:number,rpm:number,rho:number){
 const R=radiusMM/1000,omega=rpm*Math.PI/30,tip=omega*R;
 function integrate(v:number){
   let thrust=0,torque=0;
   const dr=.92*R/48;
   for(let i=0;i<48;i++){
     const r=.08*R+(i+.5)*dr,{pitch,chord}=section(r/R);
     const u=omega*r,phi=Math.atan2(v,u),alpha=pitch-phi;
     const cl=Math.max(-1.1,Math.min(1.1,2*Math.PI*alpha)),cd=.014+.025*cl**2;
     const q=rho*(u*u+v*v)*chord*R*dr; // two blades
     thrust+=q*(cl*Math.cos(phi)-cd*Math.sin(phi));
     torque+=r*q*(cl*Math.sin(phi)+cd*Math.cos(phi));
   }
   return {thrust,torque};
 }
 let low=0,high=tip;
 for(let i=0;i<36;i++){
   const mid=(low+high)/2;
   if(integrate(mid).thrust>2*rho*Math.PI*R*R*mid*mid)low=mid;else high=mid;
 }
 const induced=(low+high)/2,{thrust,torque}=integrate(induced);
 return {induced,thrust,torque,power:torque*omega,tip};
}
