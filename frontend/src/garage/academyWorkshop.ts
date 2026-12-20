import type {Assembly,PartId} from './model';
import type {VisualComponent,VisualEdits} from './visualEdits';
import type {FlightSnapshot} from './flight';
export const workshops=[
 {title:'Identify the complete aircraft',task:'Inspect airframe and rotor components in the 3D view; remove and restore one component.',part:'frame',kind:'assembly'},
 {title:'Component identification',task:'Remove, inspect and restore any individual model piece or rotor station.',kind:'assembly'},
 {title:'Electrical continuity',task:'Disconnect a power connection, choose its correct destination and reconnect. Run the simulated harness check.',kind:'wiring'},
 {title:'Mechanical assembly',task:'Disassemble an arm, motor plate or landing component, and restore it to its original position.',part:'arms',kind:'assembly'},
 {title:'Propulsion station',task:'Remove and restore a motor or blade, inspect it, and complete the virtual motor startup and stop sequence.',part:'motors',kind:'motor'},
 {title:'Wire the aircraft',task:'Disconnect a schematic harness link and reconnect its correct endpoint; verify the complete virtual harness.',kind:'wiring'},
 {title:'Avionics and IMU',task:'Open the avionics via Service access. Disconnect and reconnect a controller connection, then close the enclosure and run the virtual check.',kind:'wiring'},
 {title:'Take-off, hover and landing',task:'Pass the virtual assembly check, start the motors, take off, hover above 2 m, travel at least 3 m, land and stop.',kind:'flight'},
 {title:'Ground safety',task:'Open a cover, test why startup is blocked, then close all service access and verify the assembly.',kind:'safety'},
 {title:'Practical flight',task:'Take off, hover, translate, turn, return to the ground and stop the motors.',kind:'flight'},
 {title:'Navigation and payload',task:'Inspect the independent drawers and rehearse take-off, movement and landing without a simulated payload claim.',kind:'flight'},
 {title:'Maintenance and troubleshooting',task:'Introduce a missing connection, detect the fault, restore the link and verify the assembly.',kind:'wiring'}
] as const;
export function installedComponent(c:VisualComponent,components:readonly VisualComponent[],parts:Assembly,edits:VisualEdits):boolean{
 return installedWithMap(c,new Map(components.map(p=>[p.id,p])),parts,edits);
}
function installedWithMap(c:VisualComponent,byId:Map<string,VisualComponent>,parts:Assembly,edits:VisualEdits):boolean{
 let current:VisualComponent|undefined=c;
 const seen=new Set<string>();
 while(current){
  if(seen.has(current.id)||!parts[current.part].installed||edits[current.id]?.installed===false)return false;
  seen.add(current.id);
  if(!current.parentId)return true;
  current=byId.get(current.parentId);
 }
 return false;
}
export function checkAssembly(components:readonly VisualComponent[],parts:Assembly,edits:VisualEdits,serviceClosed:boolean){
 const byId=new Map(components.map(c=>[c.id,c]));
 const installed=(c:VisualComponent)=>installedWithMap(c,byId,parts,edits);
 const links=components.filter(c=>c.kind==='connection'&&!c.protects&&c.fromId&&c.toId);
 const broken=links.filter(c=>{const from=byId.get(c.fromId!),to=byId.get(c.toId!);return !installed(c)||!from||!to||!installed(from)||!installed(to)});
 const missing=components.filter(c=>!installed(c));
 const moved=Object.values(parts).some(e=>e.x||e.y||e.z||e.angle||e.scale!==1)||Object.values(edits).some(e=>e.x||e.y||e.z||e.angle||e.scale!==1);
 const groupsMissing=Object.values(parts).some(e=>!e.installed);
 return {links:links.length,broken,missing,moved:Boolean(moved),ready:components.length>0&&links.length>0&&!groupsMissing&&!missing.length&&!broken.length&&!moved&&serviceClosed};
}
export type FlightEvidence={airborne:boolean;hover:boolean;distance:boolean;turned:boolean;landed:boolean};
export const emptyEvidence=():FlightEvidence=>({airborne:false,hover:false,distance:false,turned:false,landed:false});
export function updateEvidence(e:FlightEvidence,s:FlightSnapshot):FlightEvidence{
 const airborne=e.airborne||s.altitudeM>=2;
 return {airborne,hover:e.hover||(s.phase==='FLYING'&&s.altitudeM>=2&&Math.abs(s.climbRateMS)<.2&&s.speedMS<.3),distance:e.distance||Math.hypot(s.xM,s.zM)>=3,turned:e.turned||Math.min(s.headingDeg,360-s.headingDeg)>=20,landed:e.landed||(airborne&&s.phase==='READY'&&s.grounded)};
}
export function restoreWorkshop(raw:string|null):number[]{try{const a=JSON.parse(raw??'[]');return Array.isArray(a)?[...new Set(a.filter(x=>Number.isInteger(x)&&x>=1&&x<=12))]:[]}catch{return []}}
