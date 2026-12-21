/** Camera-space fit of an aircraft envelope, including perspective depth.
 * Unlike a bounding sphere, this does not waste vertical space around a flat hexacopter. */
export const ORBIT_FOV = 34;
export const FLIGHT_HOME_CAMERA = {yaw: -2.25, pitch: .26, zoom: 1.18};
type Point = {x:number;y:number;z:number};
export function orbitDistance(points: readonly Point[], aspect: number, yaw:number, pitch:number, zoom:number): number {
  const tanV=Math.tan(ORBIT_FOV*Math.PI/360);
  const tanH=tanV*Math.max(.1,aspect);
  const sinY=Math.sin(yaw),cosY=Math.cos(yaw),sinP=Math.sin(pitch),cosP=Math.cos(pitch);
  let required=1;
  for(const {x,y,z} of points){
    const radial=x*sinY+z*cosY;
    const depth=radial*cosP+y*sinP;
    const up=y*cosP-radial*sinP;
    const right=x*cosY-z*sinY;
    required=Math.max(required,depth+Math.abs(up)/tanV,depth+Math.abs(right)/tanH);
  }
  // At home the complete envelope fits. Zooming intentionally permits close inspection.
  return required*1.24/Math.max(.45,Math.min(2.6,zoom));
}
