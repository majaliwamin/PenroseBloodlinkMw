/** Display-only mapping. A 3 m training hover must visibly clear the floor.
 * Compress high altitudes for framing; retain actual simulated metres in telemetry. */
export function flightPresentation(xM:number,zM:number,altitudeM:number){
 const x=xM*.23,z=zM*.23;
 const y=1.5*Math.log1p(Math.max(0,altitudeM)/2);
 return {x,y,z,cameraX:x*.85,cameraZ:z*.85,cameraY:y*.65};
}

/** Floating origin: keep the aircraft near the GPU origin, while the world scrolls
 * continuously under it. Absolute world distance is retained in FlightSim. */
export function flightWorldPosition(xM:number,zM:number,altitudeM:number){
 const p=flightPresentation(xM,zM,altitudeM);
 return {worldX:p.x,worldZ:p.z,y:p.y,cameraY:p.y*.75};
}
export const positiveModulo=(n:number,span:number)=>((n%span)+span)%span;
export const wrapWorld=(n:number,span:number)=>positiveModulo(n+span/2,span)-span/2;
