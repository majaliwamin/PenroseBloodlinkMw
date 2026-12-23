/**
 * Local, reproducible training scene. Map geometry: OpenStreetMap contributors
 * (ODbL); elevation: Copernicus DEM GLO-90 via Open-Meteo (CC BY 4.0).
 * See MUST-campus-sources.md. Heights, road widths, finishes and pads are
 * modelling estimates; this is neither a survey nor a real flight plan.
 */
import data from './mustCampusData.json';
export type CampusPoint = readonly [number, number];
export const MUST_LOCATION_ID = 'must-clinic';
export const MUST_CAMPUS = data;
export const MUST_CLINIC = data.clinic;
export const MUST_ARRIVAL = data.arrival;
// Campus plaza landing zone (replaces circular pad). Same centers/elevations; rectangular footprint.
export const MUST_PAD_HALF_X = 8;
export const MUST_PAD_HALF_Z = 6;
export const MUST_PAD_BORDER_M = 1.1;
/** Bounding radius used by vegetation/grass clearances around the rectangular plaza. */
export const MUST_PAD_RADIUS = Math.ceil(Math.hypot(MUST_PAD_HALF_X, MUST_PAD_HALF_Z));
export const MUST_PAD_LIFT_M=.018;
export const MUST_PAD_RING_LIFT_M=.028;
export const MUST_PAD_MARK_LIFT_M=.032;
export function isOnCampusPad(x:number,z:number,pad={x:0,z:0}):boolean{
  const dx=x-pad.x,dz=z-pad.z;
  return Math.abs(dx)<=MUST_PAD_HALF_X && Math.abs(dz)<=MUST_PAD_HALF_Z;
}
/** Shared with the pad mesh: physical deck and visual paint are separate. */
export function campusPadLift(x:number,z:number,includePaint=false):number {
  for(const pad of [{x:0,z:0},MUST_ARRIVAL]){
    if(!isOnCampusPad(x,z,pad))continue;
    if(!includePaint)return MUST_PAD_LIFT_M;
    const dx=x-pad.x,dz=z-pad.z;
    // Central H/landing mark.
    if((Math.abs(dx)>=1.1&&Math.abs(dx)<=1.7&&Math.abs(dz)<=2.2)||(Math.abs(dx)<=1.1&&Math.abs(dz)<=.35))return MUST_PAD_MARK_LIFT_M;
    // Brick-and-kerb border frame.
    if(Math.abs(dx)>MUST_PAD_HALF_X-MUST_PAD_BORDER_M||Math.abs(dz)>MUST_PAD_HALF_Z-MUST_PAD_BORDER_M)return MUST_PAD_RING_LIFT_M;
    return MUST_PAD_LIFT_M;
  }
  return 0;
}

export const MUST_REFERENCE_PHOTO = 'https://www.must.ac.mw/imgs/hospital/img-1.jpg';
export const MUST_REFERENCE_PAGE = 'https://www.must.ac.mw/students/health';
export const MUST_CRUISE_HEIGHT = 28;
const dem = data.dem;
const clamp = (value:number,min:number,max:number) => Math.max(min,Math.min(max,value));
const mix = (a:number,b:number,t:number) => a+(b-a)*t;
function smooth(t:number){t=clamp(t,0,1);return t*t*(3-2*t);}
export function campusElevation(x:number,z:number):number {
  const u=clamp((x-dem.minX)/dem.step,0,dem.n-1),v=clamp((z-dem.minZ)/dem.step,0,dem.n-1);
  const ix=Math.min(dem.n-2,Math.floor(u)),iz=Math.min(dem.n-2,Math.floor(v));
  const i=iz*dem.n+ix;
  return mix(mix(dem.values[i],dem.values[i+1],u-ix),mix(dem.values[i+dem.n],dem.values[i+dem.n+1],u-ix),v-iz);
}
export const MUST_DATUM_M = campusElevation(0,0);
export function campusCoverage(x:number,z:number):boolean {
  return x>=dem.minX&&z>=dem.minZ&&x<=dem.minX+(dem.n-1)*dem.step&&z<=dem.minZ+(dem.n-1)*dem.step;
}
/** DEM is stitched to procedural terrain outside the local extract. */
export function campusTerrain(x:number,z:number,procedural:number):number {
  const edge=Math.min(x-dem.minX,z-dem.minZ,dem.minX+(dem.n-1)*dem.step-x,dem.minZ+(dem.n-1)*dem.step-z);
  if(edge<=0)return procedural;
  let elevation=campusElevation(x,z)-MUST_DATUM_M;
  const launch=Math.hypot(x,z),arrival=Math.hypot(x-MUST_ARRIVAL.x,z-MUST_ARRIVAL.z);
  elevation=mix(0,elevation,smooth((launch-24)/24));
  elevation=mix(campusElevation(MUST_ARRIVAL.x,MUST_ARRIVAL.z)-MUST_DATUM_M,elevation,smooth((arrival-15)/18));
  return mix(procedural,elevation,smooth(edge/100));
}
export function segmentDistance(x:number,z:number,a:readonly number[],b:readonly number[]):number{
  const dx=b[0]-a[0],dz=b[1]-a[1],t=clamp(((x-a[0])*dx+(z-a[1])*dz)/(dx*dx+dz*dz||1),0,1);
  return Math.hypot(x-a[0]-dx*t,z-a[1]-dz*t);
}
export function pointInFootprint(x:number,z:number,points:readonly (readonly number[])[]):boolean{
  let inside=false;
  for(let i=0,j=points.length-1;i<points.length;j=i++){
    const a=points[i],b=points[j];
    if((a[1]>z)!==(b[1]>z)&&x<(b[0]-a[0])*(z-a[1])/(b[1]-a[1])+a[0])inside=!inside;
  }
  return inside;
}
const bounds=(points:readonly (readonly number[])[])=>({
  minX:Math.min(...points.map(p=>p[0])),maxX:Math.max(...points.map(p=>p[0])),
  minZ:Math.min(...points.map(p=>p[1])),maxZ:Math.max(...points.map(p=>p[1])),
});
export const CAMPUS_BUILDINGS=data.buildings.map(b=>({...b,...bounds(b.points)}));
export const CAMPUS_ROADS=data.roads.map(r=>({...r,...bounds(r.points)}));
const nearBounds=(x:number,z:number,b:ReturnType<typeof bounds>,margin:number)=>x>=b.minX-margin&&x<=b.maxX+margin&&z>=b.minZ-margin&&z<=b.maxZ+margin;
export function campusRoadDistance(x:number,z:number):number{
  let d=30;for(const r of CAMPUS_ROADS){if(!nearBounds(x,z,r,30))continue;for(let i=1;i<r.points.length;i++)d=Math.min(d,segmentDistance(x,z,r.points[i-1],r.points[i]));}return d;
}
export function campusClearOfStructures(x:number,z:number,margin=3):boolean{
  if(Math.hypot(x,z)<MUST_PAD_RADIUS+5||Math.hypot(x-MUST_ARRIVAL.x,z-MUST_ARRIVAL.z)<MUST_PAD_RADIUS+5)return false;
  if(campusRoadDistance(x,z)<margin+3)return false;
  for(const b of CAMPUS_BUILDINGS){if(!nearBounds(x,z,b,margin))continue;if(pointInFootprint(x,z,b.points)||b.points.some((a,i)=>segmentDistance(x,z,a,b.points[(i+1)%b.points.length])<margin))return false;}
  return true;
}

/** Straight-line training corridor clearance relative to local terrain.
 * Mapped building heights are estimated, so this is only a simulation guard. */
export function campusRouteClearance(from:{x:number;z:number},to:{x:number;z:number},margin=3):number {
  let required=10;
  const steps=Math.max(1,Math.ceil(Math.hypot(to.x-from.x,to.z-from.z)/2));
  for(let i=0;i<=steps;i++){
    const x=from.x+(to.x-from.x)*i/steps,z=from.z+(to.z-from.z)*i/steps;
    for(const b of CAMPUS_BUILDINGS){
      if(!nearBounds(x,z,b,margin))continue;
      if(pointInFootprint(x,z,b.points)||b.points.some((p,j)=>segmentDistance(x,z,p,b.points[(j+1)%b.points.length])<=margin))
        required=Math.max(required,b.height+margin+3);
    }
  }
  return required;
}
