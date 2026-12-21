import { ARM_M } from './flightDynamics';
import { ROTOR_RADIUS } from './droneModelTypes';
/** Convert physical metres into the existing visual-model scene units uniformly. */
export function flightPresentation(xM:number,zM:number,altitudeM:number){
 const scale=ROTOR_RADIUS/ARM_M;
 const x=xM*scale,z=zM*scale,y=Math.max(0,altitudeM)*scale;
 return {x,y,z,cameraX:x,cameraZ:z,cameraY:y};
}
