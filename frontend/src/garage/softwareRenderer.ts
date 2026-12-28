/** CPU-only preview of the original Three.js mesh assembly. No alternate aircraft assets. */
import * as THREE from 'three';
import {SoftwareRaster} from './softwareRaster';
import {buildDrone} from './drone3d';
import {closedAccess,GROUND_Y,ROTOR_RADIUS} from './droneModelTypes';
import {flight,PHASE_LABEL} from './flight';
import {MODEL_YAW,ARM_M} from './flightDynamics';
import {flightPresentation,landedRootY} from './flightPresentation';
import {orbitDistance,ORBIT_FOV} from './orbitFraming';
import {clamp,type PartId} from './model';
import {FrameMeter,type FrameMetrics} from './frameMetrics';
import {DEFAULT_AVIATION_LIGHT_SETTINGS,evaluateAviationLights} from '../world/aviationLights';
import {SoftwareWorld} from './softwareWorld';
import type {Garage3DProps} from './Garage3D';

const DEG=Math.PI/180;
function visible(obj:THREE.Object3D|null){while(obj){if(!obj.visible)return false;obj=obj.parent;}return true;}

export function mountSoftwareRenderer(canvas:HTMLCanvasElement,propsRef:{current:Garage3DProps},
 pickRef:{current:((x:number,y:number)=>void)|null},redrawRef:{current:(()=>void)|null},
 setLoading:(loading:boolean)=>void,setFailed:(failed:boolean)=>void,setMetrics:(metrics:FrameMetrics)=>void){
 const ctx=canvas.getContext('2d',{alpha:false,willReadFrequently:true});
 if(!ctx){setFailed(true);setLoading(false);return;}
 const started=performance.now(),meter=new FrameMeter(started),raster=new SoftwareRaster();
 const scene=new THREE.Scene(),handle=buildDrone(),camera=new THREE.PerspectiveCamera(ORBIT_FOV,1.6,.05,20000);
 scene.add(handle.root);camera.layers.enable(2);
 propsRef.current.onComponents?.(handle.components);
 const sim=propsRef.current.simulation??flight;
 const ray=new THREE.Raycaster(),ndc=new THREE.Vector2();ray.layers.enable(1);
 const center=new THREE.Vector3(),bounds=new THREE.Box3(),gear=new THREE.Box3(),yaw=new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0,1,0),MODEL_YAW);
 const projected=new THREE.Vector3();
 let dirty=true,raf=0,last=0,first=true,lastDisplay='',lastVisual='',moving=false,disposed=false,failed=false,interval=100;
 const world=new SoftwareWorld(ROTOR_RADIUS/ARM_M,()=>{dirty=true;});scene.add(world.group);
 let width=1,height=1;
 let applied:unknown[]=[];const displays:Partial<Record<'C1'|'C2',string>>={};
 const project=(x:number,y:number,z:number)=>{projected.set(x,y,z).project(camera);return {x:(projected.x+1)*width/2,y:(1-projected.y)*height/2,z:projected.z};};
 const resize=()=>{const rect=canvas.getBoundingClientRect();const ratio=Math.min(1,1000/Math.max(rect.width,rect.height,1));
  width=Math.max(1,Math.round(rect.width*ratio));height=Math.max(1,Math.round(rect.height*ratio));
  if(canvas.width!==width||canvas.height!==height){canvas.width=width;canvas.height=height;}camera.aspect=width/height;camera.updateProjectionMatrix();dirty=true;};
 const observer=new ResizeObserver(resize);observer.observe(canvas);resize();
 const wheel=(e:WheelEvent)=>{if(document.activeElement!==canvas&&!e.ctrlKey)return;e.preventDefault();propsRef.current.setCamera(c=>({...c,zoom:clamp(c.zoom*Math.exp(-e.deltaY*.001),.5,2.6)}));};
 canvas.addEventListener('wheel',wheel,{passive:false});
 pickRef.current=(x,y)=>{const r=canvas.getBoundingClientRect();ndc.set((x-r.left)/r.width*2-1,1-(y-r.top)/r.height*2);ray.setFromCamera(ndc,camera);
  for(const hit of ray.intersectObject(handle.root,true)){if(!visible(hit.object))continue;
   if(hit.object instanceof THREE.Mesh){const mats:THREE.Material[]=Array.isArray(hit.object.material)?hit.object.material:[hit.object.material];if(mats.every(m=>m.opacity<.2||m.clippingPlanes?.some(plane=>plane.distanceToPoint(hit.point)<0)))continue;}
   let obj:THREE.Object3D|null=hit.object;while(obj&&!obj.userData.part)obj=obj.parent;
   if(obj?.userData.part){const part=obj.userData.part as PartId,detail=obj.userData.component;
    if(detail&&propsRef.current.onSelectDetail)propsRef.current.onSelectDetail(detail,part);else propsRef.current.onSelect(part);break;}
  }};
 redrawRef.current=()=>{dirty=true;};
 const grid=(night:boolean,x:number,z:number)=>{
  const grad=ctx.createLinearGradient(0,0,0,height);grad.addColorStop(0,night?'#071326':'#7ca8cb');grad.addColorStop(1,night?'#15263a':'#344c63');ctx.fillStyle=grad;ctx.fillRect(0,0,width,height);
  ctx.strokeStyle=night?'#51647a80':'#b7c8d35c';ctx.lineWidth=.8;
  const baseX=Math.floor(x/2)*2,baseZ=Math.floor(z/2)*2;
  const line=(a:ReturnType<typeof project>,b:ReturnType<typeof project>)=>{if(a.z < -1||a.z>1||b.z < -1||b.z>1)return;ctx.moveTo(a.x,a.y);ctx.lineTo(b.x,b.y);};
  ctx.beginPath();for(let i=-20;i<=20;i++){const d=i*2;
   line(project(baseX+d,GROUND_Y,baseZ-40),project(baseX+d,GROUND_Y,baseZ+40));
   line(project(baseX-40,GROUND_Y,baseZ+d),project(baseX+40,GROUND_Y,baseZ+d));}ctx.stroke();
 };
 const render=(now:number,dt:number)=>{
  const p=propsRef.current,s=sim.getState(),mode=p.viewMode??(p.cutaway?'section':p.explode>0?'exploded':'standard');
  const key=[mode,p.section,p.hidden.join(','),p.isolate,p.selected,p.parts,p.visualEdits,p.explode,p.wireframe,JSON.stringify(p.drawers),JSON.stringify(p.access)];
  if(key.some((item,i)=>item!==applied[i])){
   handle.configure(()=>{handle.setViewMode(mode,clamp(p.section??.35,0,1));handle.setVisibility(p.hidden,p.isolate??(mode==='component'?p.selected:null));handle.setParts(p.parts);handle.setVisualEdits(p.visualEdits??{});handle.setExplode(p.explode);handle.setWireframe(p.wireframe);});
   handle.setDrawers(p.drawers??{C1:false,C2:false});handle.setAccess(p.access??closedAccess());applied=key;
  }
  for(const code of ['C1','C2'] as const){const display=p.compartments?.[code];if(display&&displays[code]!==JSON.stringify(display)){displays[code]=JSON.stringify(display);handle.setCompartmentDisplay(code,display);}}
  moving=handle.update(dt);p.onServiceClosedChange?.(handle.isServiceClosed());
  handle.spinRotors(s.motors.map(m=>m.rpm),s.motors.map(m=>m.dir),dt);
  const lighting=p.lighting??DEFAULT_AVIATION_LIGHT_SETTINGS;handle.setFlightLights({...evaluateAviationLights(now/1000,lighting,s.phase,Boolean(p.flightBound)),night:lighting.night});
  const lines=[PHASE_LABEL[s.phase].toUpperCase(),`ALT ${s.altitudeM.toFixed(1)} m · ${s.speedMS.toFixed(1)} m/s · ${s.headingDeg.toFixed(0)}°`,`SIMULATED · BATT ${s.batteryPct.toFixed(0)}% · NO REAL AIRCRAFT`];
  if(lines.join('|')!==lastDisplay){lastDisplay=lines.join('|');handle.setDisplayLines(lines);}
  handle.root.position.set(0,0,0);handle.root.rotation.set(0,0,0);handle.root.updateMatrixWorld(true);
  gear.setFromObject(handle.partGroups.landing);const pose=flightPresentation(s.xM,s.zM,s.altitudeM);
  const surface=p.flightBound?world.update(p.environment,s.xM,s.zM,now,p.onWorldStats,s.altitudeM):world.update(undefined,0,0,now);
  if(p.flightBound){handle.root.rotation.set(s.pitchDeg*DEG,-s.headingDeg*DEG,s.rollDeg*DEG,'YXZ');handle.root.quaternion.multiply(yaw);
   handle.root.position.set(pose.x,gear.isEmpty()?pose.y:landedRootY(surface??GROUND_Y,pose.y,gear.min.y),pose.z);}
  handle.root.updateMatrixWorld(true);
  bounds.setFromObject(handle.root);bounds.getCenter(center);
  if(!p.flightBound)center.set(0,-.08,0);
  const corners:THREE.Vector3[]=[];
  for(const x of [bounds.min.x,bounds.max.x])for(const y of [bounds.min.y,bounds.max.y])for(const z of [bounds.min.z,bounds.max.z])corners.push(new THREE.Vector3(x,y,z).sub(center));
  const c=p.camera,dist=orbitDistance(corners,camera.aspect,c.yaw,c.pitch,c.zoom);
  camera.position.set(center.x+Math.cos(c.pitch)*Math.sin(c.yaw)*dist,center.y+Math.sin(c.pitch)*dist,center.z+Math.cos(c.pitch)*Math.cos(c.yaw)*dist);
  camera.up.set(0,1,0);camera.lookAt(center);camera.updateMatrixWorld(true);
  if(world.group.visible){
   const grad=ctx.createLinearGradient(0,0,0,height);grad.addColorStop(0,lighting.night?'#071326':'#7faed8');grad.addColorStop(.55,lighting.night?'#172c45':'#c3d7e4');grad.addColorStop(1,lighting.night?'#293125':'#84925d');ctx.fillStyle=grad;ctx.fillRect(0,0,width,height);
  }else grid(Boolean(lighting.night),p.flightBound?pose.x:0,p.flightBound?pose.z:0);
  const frame=ctx.getImageData(0,0,width,height);scene.updateMatrixWorld(true);raster.draw(scene,camera,frame,Boolean(lighting.night));ctx.putImageData(frame,0,0);
  const metric=meter.draw(performance.now());if(metric)setMetrics(metric);
  if(first){first=false;setLoading(false);}
 };
 const loop=(now:number)=>{
  if(disposed||failed)return;raf=requestAnimationFrame(loop);
  if(document.hidden||now-last<interval)return;
  const p=propsRef.current,s=sim.getState(),signature=[s.phase,s.altitudeM,s.xM,s.zM,s.headingDeg,s.pitchDeg,s.rollDeg,s.batteryPct.toFixed(0)].join('|');
  if(!dirty&&!moving&&!s.motors.some(m=>m.rpm>0)&&signature===lastVisual&&!p.lighting?.night)return;
  const dt=Math.min(.2,Math.max(0,(now-last)/1000));last=now;lastVisual=signature;dirty=false;
  const at=performance.now();try{render(now,dt);interval=Math.max(100,Math.min(800,(performance.now()-at)*1.5));}
  catch(error){console.error('Software 3D preview failed',error);failed=true;setFailed(true);setLoading(false);}
 };
 raf=requestAnimationFrame(loop);
 return()=>{disposed=true;cancelAnimationFrame(raf);observer.disconnect();canvas.removeEventListener('wheel',wheel);pickRef.current=null;redrawRef.current=null;world.dispose();handle.dispose();};
}
