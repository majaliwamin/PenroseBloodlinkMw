/** Uncalibrated concept-aircraft rigid-body model. Body axes: right +X, up +Y,
 * rear +Z; the visual airframe's original axes are mapped by -90° about Y.
 * Units: SI, radians internally. No hardware outputs. */
export const G = 9.81;
export const RAD = Math.PI / 180;
export const MODEL_YAW = -Math.PI / 2;
export const ARM_M = 0.62;
export const EMPTY_KG = 8;
export const THRUST_PER_RPM2 = 1.1e-6;
export const REACTION_ARM_M = 0.025;
export const BATTERY_AH = 10;
export const clampValue = (n:number,lo:number,hi:number)=>Math.max(lo,Math.min(hi,n));
export function rotorPosition(angleDeg:number) {
  const a=angleDeg*RAD;
  return {x:-ARM_M*Math.sin(a),z:ARM_M*Math.cos(a)};
}
export function massProperties(c1:number,c2:number){
  const mass=EMPTY_KG+c1+c2;
  // C1 is toward the nose, C2 toward the rear; both sit slightly left.
  return {mass,cx:-.05*(c1+c2)/mass,cz:.14*(c2-c1)/mass,
    ix:.9+(c1+c2)*.09,iy:1.5+(c1+c2)*.04,iz:.9+(c1+c2)*.07};
}
/** Allocate thrust, not RPM, so each channel realizes its requested wrench.
 * The six evenly spaced stations are orthogonal; compensate payload CG. */
export function mixThrust(total:number,tx:number,ty:number,tz:number,
  motors:readonly {angleDeg:number;dir:number}[],cx:number,cz:number,maxThrust:number){
  return motors.map(m=>{
    const {x,z}=rotorPosition(m.angleDeg);
    return clampValue(total/6-2*z*(tx-cz*total)/(6*ARM_M**2)
      +2*x*(tz+cx*total)/(6*ARM_M**2)-m.dir*ty/(6*REACTION_ARM_M),0,maxThrust);
  });
}
export function rotorWrench(motors:readonly {angleDeg:number;dir:number;thrustN:number}[],cx:number,cz:number){
  let lift=0,tx=0,ty=0,tz=0;
  for(const m of motors){const p=rotorPosition(m.angleDeg);lift+=m.thrustN;
    tx-=(p.z-cz)*m.thrustN;ty-=m.dir*REACTION_ARM_M*m.thrustN;tz+=(p.x-cx)*m.thrustN;}
  return {lift,tx,ty,tz};
}
/** Up vector of the same YXZ rotation used by the renderer. */
export function thrustDirection(pitch:number,roll:number,heading:number){
  const x=-Math.sin(roll),y=Math.cos(pitch)*Math.cos(roll),z=Math.sin(pitch)*Math.cos(roll);
  return {x:Math.cos(heading)*x-Math.sin(heading)*z,y,z:Math.sin(heading)*x+Math.cos(heading)*z};
}
