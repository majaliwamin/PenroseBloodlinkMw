/** Display-only mapping. A 3 m training hover must visibly clear the floor.
 * Compress high altitudes for framing; retain actual simulated metres in telemetry. */
export function flightPresentation(xM:number,zM:number,altitudeM:number){
 const x=xM*.23,z=zM*.23;
 const y=1.5*Math.log1p(Math.max(0,altitudeM)/2);
 return {x,y,z,cameraX:x*.85,cameraZ:z*.85,cameraY:y*.65};
}
