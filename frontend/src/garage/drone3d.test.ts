import {describe,it,expect,vi} from 'vitest';
import * as THREE from 'three';
import {buildDrone,ROTOR_RADIUS} from './drone3d';
import {FlightSim,MOTOR_LAYOUT} from './flight';
import {MODEL_YAW} from './flightDynamics';
import {standard} from './model';
import {cleanVisualEdits,patchVisual,visualDefault} from './visualEdits';
const near=(a:THREE.Vector3,b:THREE.Vector3)=>expect(a.distanceTo(b)).toBeLessThan(1e-5);
const isDescendantOf=(object:THREE.Object3D,ancestor:THREE.Object3D)=>{for(let p:THREE.Object3D|null=object;p;p=p.parent)if(p===ancestor)return true;return false};
const visible=(o:THREE.Object3D)=>{for(let p:THREE.Object3D|null=o;p;p=p.parent)if(!p.visible)return false;return true};
describe('Shared 3D concept assembly integrity',()=>{
 it('renders the correct brand on the front identification decal and the live console',()=>{
  const surfaces:{width:number;height:number;lines:string[];getContext:()=>unknown}[]=[];
  vi.stubGlobal('document',{createElement:()=>{
    const lines:string[]=[];
    const ctx={scale:()=>{},fillText:(text:string)=>lines.push(text),clearRect:()=>{},fillRect:()=>{},beginPath:()=>{},roundRect:()=>{},fill:()=>{}};
    const canvas={width:0,height:0,lines,getContext:()=>ctx};surfaces.push(canvas);return canvas;
  }});
  try{
   const h=buildDrone();
   const decal=surfaces.find(c=>c.width===2048&&c.height===640)!;
   expect(decal.lines).toContain('PENROSE');expect(decal.lines).toContain('BloodlinkMw');
   const console=surfaces.find(c=>c.width===1024&&c.height===384)!;
   expect(console.lines).toContain('Penrose BloodlinkMw · SIM');
   h.setDisplayLines(['MOTORS STOPPED','SIMULATED']);
   expect(console.lines.filter(line=>line==='Penrose BloodlinkMw · SIM')).toHaveLength(2);
   expect(surfaces.flatMap(c=>c.lines).join(' ')).not.toMatch(/medi?lift\s*x2/i);
   h.dispose();
  }finally{vi.unstubAllGlobals()}
 },20000);
 it('mounts cameras and arm/motor aviation lights with red-left, green-right, white-front/rear, beacon, strobe and under-motor lamps',()=>{
  const h=buildDrone();expect(h.cameraLenses).toHaveLength(2);
  const nose=h.cameraLenses[0],down=h.cameraLenses[1];
  expect(nose.getWorldPosition(new THREE.Vector3()).x).toBeLessThan(-1);
  expect(down.getWorldPosition(new THREE.Vector3()).y).toBeLessThan(-1.2);
  const lamps:{mesh:THREE.Mesh;kind:string}[]=[];
  h.root.traverse(o=>{if(o instanceof THREE.Mesh&&o.name.startsWith('flight-light-'))lamps.push({mesh:o,kind:o.name.replace('flight-light-','')});});
  const by=(kind:string)=>lamps.filter(l=>l.kind===kind).map(l=>l.mesh);
  expect(by('left')).toHaveLength(7);expect(by('right')).toHaveLength(7);
  expect(by('left').filter(m=>m.userData.bellyLight==='left')).toHaveLength(1);expect(by('right').filter(m=>m.userData.bellyLight==='right')).toHaveLength(1);
  expect(by('front')).toHaveLength(2);expect(by('rear')).toHaveLength(2);
  expect(by('beacon')).toHaveLength(1);expect(by('strobe')).toHaveLength(1);expect(by('underMotor')).toHaveLength(6);
  for(const m of by('left'))expect(m.getWorldPosition(new THREE.Vector3()).z).toBeGreaterThan(0);
  for(const m of by('right'))expect(m.getWorldPosition(new THREE.Vector3()).z).toBeLessThan(0);
  for(const m of by('front'))expect(m.getWorldPosition(new THREE.Vector3()).x).toBeLessThan(0);
  for(const m of by('rear'))expect(m.getWorldPosition(new THREE.Vector3()).x).toBeGreaterThan(0);
  expect((by('left')[0].material as THREE.MeshStandardMaterial).emissive.getHex()).toBe(0xff2626);
  expect((by('right')[0].material as THREE.MeshStandardMaterial).emissive.getHex()).toBe(0x20ff62);
  const underLights=by('underMotor').map(m=>m.children.find(c=>c instanceof THREE.PointLight) as THREE.PointLight);
  for(const m of by('underMotor')){
    const p=m.getWorldPosition(new THREE.Vector3());
    expect(Math.hypot(p.x,p.z)).toBeGreaterThan(1.7);
    expect(p.y).toBeLessThan(0.25);
  }
  for(const m of by('underMotor'))expect(m.children.find(c=>c instanceof THREE.PointLight)).toBeTruthy();
  const on={left:1,right:1,front:1,rear:1,beacon:0,strobe:0,underMotor:1,greenPhase:0};
  h.setFlightLights({...on,night:false});
  for(const lamp of underLights)expect(lamp.intensity).toBeGreaterThan(0);
  for(const m of by('left')){
   expect((m.material as THREE.MeshStandardMaterial).emissiveIntensity).toBeGreaterThan(5);
   const glow=m.children.find(c=>c instanceof THREE.Sprite) as THREE.Sprite;
   expect(glow.visible).toBe(true);expect(glow.material.opacity).toBeGreaterThan(.7);
  }
  h.setFlightLights({left:0,right:0,front:0,rear:0,beacon:1,strobe:0,underMotor:0,greenPhase:1,night:true});
  for(const lamp of underLights)expect(lamp.intensity).toBe(0);
  expect((by('beacon')[0].material as THREE.MeshStandardMaterial).emissiveIntensity).toBeGreaterThan(0);
  expect((by('beacon')[0].material as THREE.MeshStandardMaterial).emissive.getHex()).toBe(0x20ff62);
  h.setFlightLights({left:0,right:0,front:0,rear:0,beacon:0,strobe:0,underMotor:0,greenPhase:0});
  for(const lamp of underLights)expect(lamp.intensity).toBe(0);
  for(const l of lamps)expect((l.mesh.material as THREE.MeshStandardMaterial).emissiveIntensity).toBe(0);
  for(const m of [...by('left'),...by('right')])expect(m.children.find(c=>c instanceof THREE.Sprite)?.visible).toBe(false);
  const relative=nose.getWorldPosition(new THREE.Vector3());h.root.rotation.y=.7;h.root.position.set(4,6,8);
  near(nose.getWorldPosition(new THREE.Vector3()),h.root.localToWorld(relative));h.dispose();
 });
 it('aligns six ESCs with their arm axes and keeps mount positions radially spaced',()=>{
  const h=buildDrone();
  for(let i=0;i<6;i++){const esc=h.detailTarget('esc:station-'+(i+1))!,motor=h.detailTarget('motors:station-'+(i+1))!;
   const radial=motor.position.clone().setY(0).normalize();
   near(new THREE.Vector3(1,0,0).applyQuaternion(esc.quaternion),radial);
   expect(esc.position.clone().setY(0).length()).toBeCloseTo(1.62);
   expect(motor.position.clone().setY(0).length()).toBeCloseTo(2.72);
  }h.dispose();
 });
 it('maps each flight motor channel to the matching physical rotor station and signed ESC rotation',()=>{
  const h=buildDrone();
  const expectedAngles=[30,90,150,210,270,330];
  const rpms=[600,1200,1800,2400,3000,3600];
  const dirs=[1,-1,1,-1,1,-1];
  const dt=.25;
  for(let i=0;i<6;i++){
   const motor=h.detailTarget('motors:station-'+(i+1))!;
   const esc=h.detailTarget('esc:station-'+(i+1))!;
   const rotor=h.rotorUnits[i];
   near(rotor.position,motor.position);
   expect(rotor.position.x).toBeCloseTo(2.72*Math.cos(expectedAngles[i]*Math.PI/180),5);
   expect(rotor.position.z).toBeCloseTo(2.72*Math.sin(expectedAngles[i]*Math.PI/180),5);
   const radial=motor.position.clone().setY(0).normalize();
   near(new THREE.Vector3(1,0,0).applyQuaternion(esc.quaternion),radial);
  }
  h.spinRotors(rpms,dirs,dt);
  for(let i=0;i<6;i++){
   const expected=(dirs[i]*rpms[i]/60*Math.PI*2*.055*dt)%(Math.PI*2);
   expect(h.rotorUnits[i].rotation.y).toBeCloseTo(expected,8);
  }
  h.dispose();
 });
 it('all schematic links terminate at host-owned anchors, including six ESC sets',()=>{
  const h=buildDrone();expect(h.connections.filter(c=>c.id.startsWith('phase-link'))).toHaveLength(18);expect(h.connections.filter(c=>c.id.startsWith('power-link'))).toHaveLength(12);expect(h.connections.filter(c=>c.id.startsWith('command-link'))).toHaveLength(6);
  for(const c of h.connections){expect(c.mesh.visible).toBe(true);expect(c.from.parent).toBeTruthy();expect(c.to.parent).toBeTruthy();const [a,b]=c.mesh.userData.endpoints as number[][];const parent=c.mesh.parent!;near(parent.localToWorld(new THREE.Vector3(...a)),c.from.getWorldPosition(new THREE.Vector3()));near(parent.localToWorld(new THREE.Vector3(...b)),c.to.getWorldPosition(new THREE.Vector3()));expect(c.mesh.geometry.attributes.position.count).toBeGreaterThan(0)}
  h.dispose();
 });
 it('tracks independent movement, hides a removed endpoint and restores the connection',()=>{
  const h=buildDrone();const c=h.connections.find(x=>x.id==='phase-link-1-0')!;const before=c.to.getWorldPosition(new THREE.Vector3());
  const other=h.detailTarget('motors:station-2')!.position.clone();
  h.setVisualEdits({'motors:station-1':{...visualDefault(),x:.4,angle:20}});
  expect(c.to.getWorldPosition(new THREE.Vector3()).distanceTo(before)).toBeGreaterThan(.2);near(h.detailTarget('motors:station-2')!.position,other);
  near(c.mesh.parent!.localToWorld(new THREE.Vector3(...c.mesh.userData.endpoints[1])),c.to.getWorldPosition(new THREE.Vector3()));
  h.setVisualEdits({'motors:station-1':{...visualDefault(),installed:false}});expect(c.mesh.visible).toBe(false);expect(visible(h.detailTarget('motors:station-2')!)).toBe(true);
  h.setVisualEdits({});expect(c.mesh.visible).toBe(true);
  h.setVisualEdits({[c.mesh.userData.component]:{...visualDefault(),installed:false}});expect(c.mesh.visible).toBe(false);h.setVisualEdits({});expect(c.mesh.visible).toBe(true);
  h.setExplode(1);expect(h.connections.every(x=>!x.mesh.visible)).toBe(true);h.setExplode(0);expect(c.mesh.visible).toBe(true);
  h.dispose();
 });
 it('allows single mesh selection and reversible finish/transform without altering its neighbours',()=>{
  const h=buildDrone();const a=h.components.find(c=>c.label==='motor 1 shaft')!,m=h.detailTarget(a.id) as THREE.Mesh;
  const pos=m.position.clone();const material=m.material;
  h.setVisualEdits({[a.id]:{...visualDefault(),x:.2,scale:1.2,color:'#ff0000',installed:false}});
  expect(m.visible).toBe(false);expect(m.position.x).toBeCloseTo(pos.x+.2);expect((m.material as THREE.MeshStandardMaterial).color.getHexString()).toBe('ff0000');
  h.setVisualEdits({});near(m.position,pos);expect(m.visible).toBe(true);expect(m.material).toBe(material);h.dispose();
 });
 it('physically anchors each payload handle, label, display and removable container to its moving drawer',()=>{
  const h=buildDrone();
  for(const code of ['C1','C2'] as const){
   const drawer=h.root.getObjectByName(code==='C1'?'Compartment 1 drawer':'Compartment 2 drawer')!;
   expect(drawer).toBeTruthy();
   const named=(suffix:string)=>h.root.getObjectByName('carrier-drawer-'+code+'-'+suffix)!;
   const door=named('front'),band=named('id-band'),label=named('label'),bezel=named('display-bezel'),display=named('display'),handle=named('handle');
   for(const part of [door,band,label,bezel,display,handle])expect(isDescendantOf(part,drawer)).toBe(true);
   for(const suffix of ['handle-mount','handle-fastener','handle-post','door-fastener','lock','key-slot','tamper-seal','seal-side','seal-edge','latch-keeper','tray','tray-side','tray-back','carriage']){
    const matches:string[]=[];h.root.traverse(o=>{if(o.name.startsWith('carrier-drawer-'+code+'-'+suffix))matches.push(o.name)});
    expect(matches.length,code+' '+suffix).toBeGreaterThan(0);
    for(const name of matches)expect(isDescendantOf(h.root.getObjectByName(name)!,drawer)).toBe(true);
   }
   const container=code==='C1'?h.partGroups.rbc:h.partGroups.platelets;
   expect(isDescendantOf(container,drawer)).toBe(true);
   const posts:string[]=[];h.root.traverse(o=>{if(o.name==='carrier-drawer-'+code+'-handle-post')posts.push(o.name)});
   expect(posts).toHaveLength(2);
   const handleWorld=handle.getWorldPosition(new THREE.Vector3());
   for(const post of h.root.children.length?drawer.children.filter(o=>o.name==='carrier-drawer-'+code+'-handle-post'):[]){
    expect(post.getWorldPosition(new THREE.Vector3()).distanceTo(handleWorld)).toBeLessThan(.24);
   }
  }
  h.setDrawers({C1:true,C2:false});for(let i=0;i<120;i++)h.update(.05);
  const c1=h.partGroups.rbc.getWorldPosition(new THREE.Vector3()),c2=h.partGroups.platelets.getWorldPosition(new THREE.Vector3());
  expect(c1.z-c2.z).toBeGreaterThan(.5);
  h.dispose();
 });
 it('isolates cargo independently of carrier and tracks drawer probe travel and sensor edits',()=>{
  const h=buildDrone();h.setVisibility([],'rbc');expect(visible(h.partGroups.rbc)).toBe(true);expect(h.partGroups.carrier.visible).toBe(false);
  h.setVisibility([],null);const c=h.connections.find(x=>x.id==='temperature-probe-link-0')!;const before=c.from.getWorldPosition(new THREE.Vector3());
  h.setDrawers({C1:true,C2:false});for(let i=0;i<120;i++)h.update(.05);expect(c.from.getWorldPosition(new THREE.Vector3()).distanceTo(before)).toBeGreaterThan(.5);
  near(c.mesh.parent!.localToWorld(new THREE.Vector3(...c.mesh.userData.endpoints[0])),c.from.getWorldPosition(new THREE.Vector3()));
  const beforeEdit=c.from.getWorldPosition(new THREE.Vector3());const parts=standard();parts.sensors.x=.2;h.setParts(parts);expect(c.from.getWorldPosition(new THREE.Vector3()).x).toBeCloseTo(beforeEdit.x+.2);
  parts.carrier.installed=false;h.setParts(parts);expect(visible(h.partGroups.rbc)).toBe(true);expect(c.mesh.visible).toBe(false);h.dispose();
 });
 it('seats all four shock coils at both ends and joins each piston to its skid clamp',()=>{
  const h=buildDrone();
  const mesh=(name:string,n:number)=>h.detailTarget('landing:'+name+':'+n) as THREE.Mesh;
  for(let n=1;n<=4;n++){
   const spring=mesh('landing-spring',n),upper=mesh('landing-upper-spring-seat',n),lower=mesh('landing-lower-spring-seat',n);
   const rod=mesh('landing-lower-strut',n),clamp=mesh('landing-skid-clamp',n),mount=mesh('landing-lower-seat-mount',n);
   const body=mesh('landing-damper-body',n);
   const path=(spring.geometry as THREE.TubeGeometry).parameters.path;
   for(const [t,seat] of [[0,upper],[1,lower]] as const){
    const end=seat.worldToLocal(spring.localToWorld(path.getPoint(t)));
    expect(Math.abs(end.y)).toBeLessThan(.023);
    expect(Math.hypot(end.x,end.z)+.016).toBeLessThan(.116);
   }
   const rodEnd=rod.localToWorld(new THREE.Vector3(0,(rod.geometry as THREE.CylinderGeometry).parameters.height/2,0));
   expect(rodEnd.distanceTo(clamp.getWorldPosition(new THREE.Vector3()))).toBeLessThan(.003);
   const mountEnd=mount.localToWorld(new THREE.Vector3(0,(mount.geometry as THREE.CylinderGeometry).parameters.height/2,0));
   near(mountEnd,clamp.getWorldPosition(new THREE.Vector3()));
   expect(body.position.distanceTo(upper.position)).toBeLessThan(.10);
   const skid=mesh('landing-skid',n<=2?1:2);
   expect(clamp.position.x).toBeCloseTo(skid.position.x);expect(clamp.position.y).toBeCloseTo(skid.position.y);
  }
  const id='landing:landing-spring:1';h.setVisualEdits({[id]:{...visualDefault(),installed:false}});expect(mesh('landing-spring',1).visible).toBe(false);expect(mesh('landing-spring',2).visible).toBe(true);
  h.setVisualEdits({});expect(mesh('landing-spring',1).visible).toBe(true);h.dispose();
 });
 it('provides stable identifiers for all modeled pieces and validates visual overrides',()=>{
  const a=buildDrone(),b=buildDrone();expect(a.components.length).toBeGreaterThan(350);expect(new Set(a.components.map(c=>c.id)).size).toBe(a.components.length);expect(a.components.map(c=>c.id)).toEqual(b.components.map(c=>c.id));expect(a.components.filter(c=>c.kind==='assembly'&&c.station!==undefined)).toHaveLength(24);expect(a.components.filter(c=>c.kind==='assembly').length).toBeGreaterThan(40);
  const ids=new Set(a.components.map(c=>c.id));for(const c of a.components){if(c.parentId)expect(ids.has(c.parentId)).toBe(true);if(c.kind==='connection'){expect(ids.has(c.fromId!)).toBe(true);expect(ids.has(c.toId!)).toBe(true);}}
  const valid=patchVisual({},'motors:station-3',{installed:false});expect(cleanVisualEdits(JSON.parse(JSON.stringify(valid)))).toEqual(valid);
  expect(cleanVisualEdits({'bad key':visualDefault(), 'motors:station-4':{...visualDefault(),scale:NaN}})).toEqual({});
  expect(patchVisual(valid,'motors:station-3',{installed:true})).toEqual({});a.dispose();b.dispose();
 });
});

describe('Service-access and enclosure model',()=>{
 it('lifts separate covers, isolates independent motherboard and IMU, and reseats exactly',()=>{
  const h=buildDrone();
  const get=(id:string)=>h.detailTarget(id)!;
  const roof=get('frame:module-roof'),pack=get('battery:module-cassette-cover'),imu=get('controller:module-imu');
  const r0=roof.position.clone(),p0=pack.position.clone();
  const closed={avionics:false,battery:false,esc:false,C1Lid:false,C2Lid:false};
  expect(h.isServiceClosed()).toBe(true);
  h.setAccess({...closed,avionics:true,battery:true,esc:true});for(let i=0;i<150;i++)h.update(.05);
  expect(h.isServiceClosed()).toBe(false);expect(roof.position.y-r0.y).toBeCloseTo(.82,2);expect(pack.position.y-p0.y).toBeCloseTo(.34,2);
  const before=imu.getWorldPosition(new THREE.Vector3());
  h.setVisualEdits({'controller:module-motherboard':{...visualDefault(),x:.25}});
  expect(imu.getWorldPosition(new THREE.Vector3()).x-before.x).toBeCloseTo(.25);
  h.setVisualEdits({'controller:module-imu':{...visualDefault(),installed:false}});expect(visible(imu)).toBe(false);
  h.setVisualEdits({});h.setAccess(closed);for(let i=0;i<180;i++)h.update(.05);
  near(roof.position,r0);near(pack.position,p0);expect(h.isServiceClosed()).toBe(true);h.dispose();
 });
 it('opens independent payload drawers and lifts inner lids only after full extension; closes lid before sliding in',()=>{
  const h=buildDrone();const closed={avionics:false,battery:false,esc:false,C1Lid:false,C2Lid:false};
  const lid=h.detailTarget('rbc:module-lid')!,other=h.detailTarget('platelets:module-lid')!;
  const base=lid.position.clone(),otherBase=other.position.clone();
  h.setAccess({...closed,C1Lid:true});for(let i=0;i<100;i++)h.update(.05);near(lid.position,base);
  h.setDrawers({C1:true,C2:false});for(let i=0;i<150;i++)h.update(.05);
  expect(lid.position.y-base.y).toBeCloseTo(.46,2);near(other.position,otherBase);
  const moving=lid.getWorldPosition(new THREE.Vector3());h.setDrawers({C1:false,C2:false});h.update(.05);expect(lid.getWorldPosition(new THREE.Vector3()).z).toBeCloseTo(moving.z,3);
  h.setAccess(closed);for(let i=0;i<180;i++)h.update(.05);near(lid.position,base);expect(h.isServiceClosed()).toBe(true);
  expect(h.components.filter(c=>c.label.startsWith('rbc side wall')).length).toBe(2);
  h.dispose();
 });
 it('encloses each harness in a separately removable sleeve, exposes it in inspection, and disconnects with hosts',()=>{
  const h=buildDrone();for(const c of h.connections){const sleeve=c.mesh.userData.sleeve as THREE.Mesh;expect(sleeve.visible).toBe(true);expect(sleeve.geometry.attributes.position.count).toBeGreaterThan(0);}
  const c=h.connections.find(c=>c.id==='phase-link-1-0')!,sleeve=c.mesh.userData.sleeve as THREE.Mesh;
  h.setViewMode('internal',.35);expect(sleeve.visible).toBe(false);expect(c.mesh.visible).toBe(true);
  h.setViewMode('standard',.35);expect(sleeve.visible).toBe(true);
  h.setVisualEdits({[sleeve.userData.component]:{...visualDefault(),installed:false}});expect(sleeve.visible).toBe(false);expect(c.mesh.visible).toBe(true);
  h.setVisualEdits({'esc:station-1':{...visualDefault(),installed:false}});expect(sleeve.visible).toBe(false);expect(c.mesh.visible).toBe(false);
  h.dispose();
 });
 it('keeps telescopic drawer rails aligned across repeated open-close cycles',()=>{
  const h=buildDrone();
  const rails:{mesh:THREE.Mesh;closedPosition:THREE.Vector3;closedScale:THREE.Vector3}[]=[];
  h.root.traverse(o=>{
   if(o instanceof THREE.Mesh&&/^carrier-drawer-C[12]-telescopic-rail$/.test(o.name)){
    rails.push({mesh:o,closedPosition:o.position.clone(),closedScale:o.scale.clone()});
   }
  });
  expect(rails).toHaveLength(4);
  const close=()=>{h.setDrawers({C1:false,C2:false});for(let i=0;i<180;i++)h.update(.05);};
  const open=()=>{h.setDrawers({C1:true,C2:true});for(let i=0;i<180;i++)h.update(.05);};
  const expectClosed=()=>{for(const r of rails){near(r.mesh.position,r.closedPosition);near(r.mesh.scale,r.closedScale);}};
  close();expectClosed();
  open();
  const firstOpen=rails.map(r=>({position:r.mesh.position.clone(),scale:r.mesh.scale.clone()}));
  for(let i=0;i<rails.length;i++){
   expect(rails[i].mesh.position.z).toBeGreaterThan(rails[i].closedPosition.z);
   expect(rails[i].mesh.scale.z).toBeGreaterThan(rails[i].closedScale.z);
  }
  close();expectClosed();
  open();
  for(let i=0;i<rails.length;i++){
   near(rails[i].mesh.position,firstOpen[i].position);
   near(rails[i].mesh.scale,firstOpen[i].scale);
  }
  close();expectClosed();h.dispose();
 });

});

describe('Aircraft structural geometry, payload and propulsion integrity',()=>{
 const named=(root:THREE.Object3D,name:string)=>{const out:THREE.Object3D[]=[];root.traverse(o=>{if(o.name===name)out.push(o)});return out;};
 const box=(o:THREE.Object3D)=>new THREE.Box3().setFromObject(o);
 const mesh=(h:ReturnType<typeof buildDrone>,name:string)=>{const o=h.root.getObjectByName(name);if(!o)throw new Error('Missing mesh '+name);return o;};
 const closed={avionics:false,battery:false,esc:false,C1Lid:false,C2Lid:false};
 const settle=(h:ReturnType<typeof buildDrone>,n=180)=>{for(let i=0;i<n;i++)h.update(.05);h.root.updateMatrixWorld(true);};

 it('closes the battery enclosure and seats beacon and strobe mounts on the roof cap',()=>{
  const h=buildDrone();h.root.updateMatrixWorld(true);
  const lid=box(mesh(h,'battery-enclosure-lid'));
  for(const name of ['battery-enclosure-left','battery-enclosure-right','battery-enclosure-back','battery-enclosure-front']){
   const wall=box(mesh(h,name));
   expect(wall.max.y).toBeGreaterThan(lid.min.y-.001);
   expect(wall.max.y).toBeLessThanOrEqual(lid.max.y);
  }
  const roofTop=box(mesh(h,'frame-top-cap')).max.y;
  for(const [mount,lamp] of [['aircraft-beacon-mount','flight-light-beacon'],['aircraft-strobe-mount','flight-light-strobe']] as const){
   const mountBox=box(mesh(h,mount));
   expect(mountBox.min.y).toBeLessThanOrEqual(roofTop+.001);
   expect(mountBox.max.y).toBeGreaterThan(roofTop);
   const lampY=mesh(h,lamp).getWorldPosition(new THREE.Vector3()).y;
   expect(lampY).toBeGreaterThan(mountBox.min.y);
   expect(lampY-mountBox.max.y).toBeLessThan(.05);
  }
  const roof0=box(mesh(h,'frame-top-cap')).min.y,beacon0=box(mesh(h,'aircraft-beacon-mount')).min.y,strobe0=box(mesh(h,'aircraft-strobe-mount')).min.y;
  h.setAccess({...closed,avionics:true});settle(h);
  const lift=box(mesh(h,'frame-top-cap')).min.y-roof0;
  expect(lift).toBeCloseTo(.82,2);
  expect(box(mesh(h,'aircraft-beacon-mount')).min.y-beacon0).toBeCloseTo(lift,2);
  expect(box(mesh(h,'aircraft-strobe-mount')).min.y-strobe0).toBeCloseTo(lift,2);
  h.setAccess(closed);settle(h,220);
  expect(h.isServiceClosed()).toBe(true);
  expect(box(mesh(h,'aircraft-beacon-mount')).min.y-beacon0).toBeCloseTo(0,4);
  expect(box(mesh(h,'aircraft-strobe-mount')).min.y-strobe0).toBeCloseTo(0,4);
  h.dispose();
 });

 it('seats arm position lamps on the raceway and under-motor lamps on the mounts',()=>{
  const h=buildDrone();h.root.updateMatrixWorld(true);
  for(let i=0;i<6;i++){
   const n=i+1;
   const lid=box(mesh(h,`arm-${i}-raceway-lid`));
   const tube=box(mesh(h,`arm-${i}-tube`));
   const nav=box(mesh(h,`arm-${i}-nav-light-housing`));
   expect(nav.min.y).toBeLessThanOrEqual(lid.max.y+.001);
   expect(nav.max.y).toBeGreaterThan(lid.max.y);
   for(const kind of ['front','rear']){
    const housing=h.root.getObjectByName(`arm-${i}-${kind}-light-housing`);
    if(!housing)continue;
    const b=box(housing);
    expect(b.min.y).toBeLessThanOrEqual(lid.max.y+.001);
    expect(b.max.y).toBeGreaterThan(lid.max.y);
    const arm=h.detailTarget('arms:station-'+n)!;
    const lamp=named(arm,'flight-light-'+kind)[0];
    expect(lamp).toBeTruthy();
    expect(lamp.getWorldPosition(new THREE.Vector3()).y).toBeGreaterThan(lid.max.y);
   }
   const motor=h.detailTarget('motors:station-'+n)!;
   const side=motor.position.z>0.05?'left':'right';
   const arm=h.detailTarget('arms:station-'+n)!;
   const sideLamps=named(arm,'flight-light-'+side);
   expect(sideLamps).toHaveLength(2);
   const lampY=sideLamps.map(o=>o.getWorldPosition(new THREE.Vector3()).y);
   expect(Math.max(...lampY)).toBeGreaterThan(lid.max.y);
   expect(Math.min(...lampY)).toBeLessThan(tube.min.y);
   const lowerMount=box(mesh(h,`arm-${i}-lower-nav-mount`));
   expect(lowerMount.min.y).toBeLessThan(tube.min.y);
   expect(lowerMount.max.y).toBeGreaterThan(tube.min.y);
   const mount=box(mesh(h,`arm-${i}-motor-mount`));
   const under=box(mesh(h,`arm-${i}-under-light-housing`));
   expect(under.max.y).toBeGreaterThanOrEqual(mount.min.y-.002);
   expect(under.max.y).toBeLessThan(mount.min.y+.02);
   expect(under.min.y).toBeLessThan(mount.min.y);
  }
  const lid0=box(mesh(h,'arm-0-raceway-lid')).min.y,esc0=box(mesh(h,'esc-1-case-floor')).min.y,lower0=box(mesh(h,'arm-0-lower-nav-mount')).min.y,nav0=box(mesh(h,'arm-0-nav-light-housing')).min.y;
  h.setAccess({...closed,esc:true});settle(h);
  expect(box(mesh(h,'arm-0-raceway-lid')).min.y-lid0).toBeCloseTo(.27,2);
  expect(box(mesh(h,'esc-1-case-floor')).min.y-esc0).toBeCloseTo(.27,2);
  expect(box(mesh(h,'arm-0-lower-nav-mount')).min.y-lower0).toBeCloseTo(0,3);
  expect(box(mesh(h,'arm-0-nav-light-housing')).min.y-nav0).toBeCloseTo(.27,2);
  h.setAccess(closed);settle(h,220);expect(h.isServiceClosed()).toBe(true);
  expect(box(mesh(h,'esc-1-case-floor')).min.y-esc0).toBeCloseTo(0,4);
  h.dispose();
 });

 it('places forward obstacle pods on the forward faces, the environmental sensor aft and connects the camera gimbal',()=>{
  const h=buildDrone();h.root.updateMatrixWorld(true);
  const normalOf=(o:THREE.Object3D)=>new THREE.Vector3(0,0,1).applyQuaternion(o.getWorldQuaternion(new THREE.Quaternion()));
  const pods=named(h.root,'sensors-forward-pod');expect(pods).toHaveLength(2);
  for(const pod of pods){
   const p=pod.getWorldPosition(new THREE.Vector3());const n=normalOf(pod);
   expect(p.x).toBeLessThan(-.7);expect(n.x).toBeLessThan(-.5);expect(Math.abs(n.z)).toBeGreaterThan(.5);
   expect(box(pod).max.z).toBeLessThan(.75);
  }
  const lenses=named(h.root,'sensors-forward-lens');expect(lenses).toHaveLength(2);
  for(const lens of lenses){
   const p=lens.getWorldPosition(new THREE.Vector3());
   expect(p.x).toBeLessThan(-.75);expect(Math.abs(p.z)).toBeGreaterThan(.5);expect(normalOf(lens).x).toBeLessThan(-.5);
  }
  const env=named(h.root,'sensors-environment')[0];
  const envPos=env.getWorldPosition(new THREE.Vector3());const envNormal=normalOf(env);
  expect(envPos.x).toBeGreaterThan(.6);expect(envNormal.x).toBeGreaterThan(.5);
  const slots=named(h.root,'sensors-environment-slot');expect(slots).toHaveLength(3);
  for(const slot of slots){const out=slot.getWorldPosition(new THREE.Vector3()).sub(envPos).dot(envNormal);expect(out).toBeGreaterThan(.02);}
  const floor=box(mesh(h,'frame-lower-service-floor'));
  const mount=box(mesh(h,'sensors-camera-mount'));
  expect(mount.min.y).toBeLessThanOrEqual(floor.max.y+.001);
  expect(mount.max.y).toBeGreaterThan(floor.max.y);
  const housing=box(mesh(h,'sensors-camera-housing'));
  expect(housing.min.y).toBeGreaterThan(box(mesh(h,'carrier-top-shell')).max.y);
  const arms=named(h.root,'sensors-gimbal-arm');expect(arms).toHaveLength(2);
  for(const arm of arms){const b=box(arm);expect(b.max.z).toBeGreaterThan(housing.min.z);expect(b.min.z).toBeLessThan(housing.max.z);}
  expect(h.cameraLenses[0].getWorldPosition(new THREE.Vector3()).x).toBeLessThan(-1.1);
  h.dispose();
 });

 it('mounts navigation boards on posts clear of the battery enclosure and keeps them fixed when the roof opens',()=>{
  const h=buildDrone();h.root.updateMatrixWorld(true);
  const enclosure=new THREE.Box3();
  for(const name of ['battery-enclosure-left','battery-enclosure-right','battery-enclosure-back','battery-enclosure-front','battery-enclosure-lid']) enclosure.union(box(mesh(h,name)));
  const plateTop=box(mesh(h,'frame-electronics-plate')).max.y;
  for(const [board,prefix] of [
   ['navigation-gnss-receiver','navigation-gnss-receiver-standoff'],
   ['navigation-telemetry-module','navigation-radio-mount-standoff'],
   ['navigation-rc-receiver','navigation-rc-receiver-standoff'],
  ] as const){
   const boardBox=box(mesh(h,board));
   expect(enclosure.intersectsBox(boardBox)).toBe(false);
   const supportBottom=prefix.includes('radio-mount')?box(mesh(h,'navigation-radio-mount')).min.y:boardBox.min.y;
   if(prefix.includes('radio-mount'))expect(box(mesh(h,'navigation-radio-mount')).max.y).toBeCloseTo(boardBox.min.y,2);
   const posts:THREE.Object3D[]=[];h.root.traverse(o=>{if(o.name.startsWith(prefix+'-'))posts.push(o)});
   expect(posts).toHaveLength(4);
   for(const post of posts){
    const b=box(post);
    expect(b.min.y).toBeLessThanOrEqual(plateTop+.002);
    expect(b.max.y).toBeGreaterThanOrEqual(supportBottom-.002);
    expect(b.max.y).toBeLessThanOrEqual(boardBox.max.y);
   }
  }
  const before=box(mesh(h,'navigation-gnss-receiver')).min.y;
  h.setAccess({...closed,avionics:true});settle(h);
  expect(box(mesh(h,'navigation-gnss-receiver')).min.y-before).toBeCloseTo(0,4);
  expect(box(mesh(h,'navigation-rc-receiver-standoff-1')).max.y).toBeCloseTo(box(mesh(h,'navigation-rc-receiver')).min.y,2);
  h.setAccess(closed);settle(h,220);h.dispose();
 });

 it('supports C1 on its tray, keeps the C2 agitator below the inner floor and clears the ID bands',()=>{
  const h=buildDrone();h.root.updateMatrixWorld(true);
  const trayTop=box(mesh(h,'carrier-drawer-C1-tray')).max.y;
  const pad=box(mesh(h,'rbc-base-pad'));const container=box(mesh(h,'rbc-container'));
  expect(pad.min.y).toBeLessThanOrEqual(trayTop+.001);
  expect(pad.max.y).toBeGreaterThanOrEqual(container.min.y-.003);
  expect(pad.max.y).toBeLessThan(container.max.y);
  const floor=box(mesh(h,'platelets-inner-floor'));
  expect(box(mesh(h,'agitation-motor')).max.y).toBeLessThan(floor.min.y);
  expect(box(mesh(h,'agitation-weight')).max.y).toBeLessThan(floor.min.y);
  expect(box(mesh(h,'agitation-platform')).max.y).toBeGreaterThanOrEqual(box(mesh(h,'platelets-container')).min.y-.001);
  for(const code of ['C1','C2']){
   const band=box(mesh(h,`carrier-drawer-${code}-id-band`));
   expect(box(mesh(h,`carrier-drawer-${code}-lock`)).min.y).toBeGreaterThan(band.max.y);
   expect(box(mesh(h,`carrier-drawer-${code}-tamper-seal`)).min.y).toBeGreaterThan(band.max.y);
   expect(box(mesh(h,`carrier-drawer-${code}-label`)).max.y).toBeLessThanOrEqual(band.max.y);
  }
  h.dispose();
 });

 it('keeps compartment labels readable, high-contrast and independent, with flicker-free decal materials',()=>{
  type Surface={width:number;height:number;lines:string[];styles:string[];getContext:()=>unknown};
  const surfaces:Surface[]=[];
  vi.stubGlobal('document',{createElement:()=>{
   const lines:string[]=[],styles:string[]=[];
   const ctx={fillStyle:'',font:'',scale:()=>{},clearRect:()=>{},fillRect:()=>{},beginPath:()=>{},roundRect:()=>{},fill:()=>{},
    fillText:(text:string)=>{lines.push(text);styles.push(ctx.fillStyle);}};
   const canvas={width:0,height:0,lines,styles,getContext:()=>ctx};surfaces.push(canvas);return canvas;
  }});
  try{
   const h=buildDrone();
   const find=(w:number,hh:number,text:string)=>surfaces.find(s=>s.width===w&&s.height===hh&&s.lines.some(l=>l.includes(text)))!;
   const c1Band=find(1024,184,'C1 · RED CELLS'),c2Band=find(1024,184,'C2 · PLATELETS');
   expect(c1Band.styles[c1Band.lines.indexOf('C1 · RED CELLS')]).toBe('#ffffff');
   expect(c2Band.styles[c2Band.lines.indexOf('C2 · PLATELETS')]).toBe('#1a1206');
   expect(c2Band.lines).toContain('20–24 °C · AGITATED');
   const c1Label=find(512,168,'C1 · RBC'),c2Label=find(512,168,'C2 · PLT');
   expect(c1Label.lines).toContain('INSULATED CONTAINER');expect(c2Label.lines).toContain('INSULATED CONTAINER');
   const displays=surfaces.filter(s=>s.width===640&&s.height===224);
   expect(displays).toHaveLength(2);
   const [c1Display,c2Display]=displays;
   expect(c1Display.lines).toContain('SIM — no sensor');
   const c2Count=c2Display.lines.length;
   h.setCompartmentDisplay('C1',{text:'4.2 °C',ok:true});
   expect(c1Display.lines).toContain('C1 · RBC 2–10 °C');
   expect(c1Display.lines).toContain('4.2 °C');
   expect(c1Display.lines).toContain('SIMULATED / DEMO VALUE');
   expect(c2Display.lines.length).toBe(c2Count);
   expect(c2Display.lines).not.toContain('4.2 °C');
   h.setCompartmentDisplay('C2',{text:'22.1 °C',ok:true});
   expect(c2Display.lines).toContain('C2 · PLT 20–24 °C');
   expect(c2Display.lines).toContain('22.1 °C');
   for(const name of ['carrier-drawer-C1-label','carrier-drawer-C2-label','rbc-label','platelets-label']){
    const mat=mesh(h,name).material as THREE.MeshBasicMaterial;
    expect(mat.transparent).toBe(true);
    expect(mat.depthWrite).toBe(false);
    expect(mat.polygonOffset).toBe(true);
    expect(mat.alphaTest).toBeGreaterThan(0);
    expect(mat.map!.colorSpace).toBe(THREE.SRGBColorSpace);
    expect(mat.map!.anisotropy).toBeGreaterThanOrEqual(8);
   }
   const screen=mesh(h,'navigation-display').material as THREE.MeshStandardMaterial;
   expect(screen.emissiveIntensity).toBeGreaterThanOrEqual(1);
   expect(screen.map!.anisotropy).toBeGreaterThanOrEqual(8);
   h.dispose();
  }finally{vi.unstubAllGlobals();}
 },20000);

 it('wires each ESC to its own motor and aligns the station hardware',()=>{
  const yaw=new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0,1,0),MODEL_YAW);
  near(new THREE.Vector3(-1,0,0).applyQuaternion(yaw),new THREE.Vector3(0,0,-1));
  near(new THREE.Vector3(0,0,1).applyQuaternion(yaw),new THREE.Vector3(-1,0,0));
  const h=buildDrone();
  for(let i=0;i<6;i++){
   const n=i+1,layout=MOTOR_LAYOUT[i],a=layout.angleDeg*Math.PI/180;
   const motor=h.detailTarget('motors:station-'+n)!,esc=h.detailTarget('esc:station-'+n)!,prop=h.detailTarget('propellers:station-'+n)!;
   expect(motor.position.x).toBeCloseTo(ROTOR_RADIUS*Math.cos(a),5);
   expect(motor.position.z).toBeCloseTo(ROTOR_RADIUS*Math.sin(a),5);
   expect(esc.position.x).toBeCloseTo(1.62*Math.cos(a),5);
   expect(esc.position.z).toBeCloseTo(1.62*Math.sin(a),5);
   expect(esc.rotation.y).toBeCloseTo(-a,5);
   near(prop.position,motor.position);
   const blades=[...named(prop,'prop-'+n+'-blade-1'),...named(prop,'prop-'+n+'-blade--1')];
   expect(blades).toHaveLength(2);
   for(const blade of blades)expect(Math.sign((blade as THREE.Mesh).scale.z)).toBe(layout.dir>0?1:-1);
   const shaft=named(motor,'motor-'+n+'-shaft')[0];
   const shaftPos=shaft.getWorldPosition(new THREE.Vector3());
   expect(shaftPos.x).toBeCloseTo(motor.position.x,5);
   expect(shaftPos.z).toBeCloseTo(motor.position.z,5);
   const hubPos=named(prop,'prop-'+n+'-hub')[0].getWorldPosition(new THREE.Vector3());
   expect(hubPos.x).toBeCloseTo(motor.position.x,5);
   expect(hubPos.z).toBeCloseTo(motor.position.z,5);
   for(const j of [0,1,2]){
    const link=h.connections.find(c=>c.id==='phase-link-'+n+'-'+j)!;
    expect(link.from.parent!.name).toBe('esc-'+n+'-board');
    expect(link.to.parent!.name).toBe('motor-'+n+'-can');
   }
   for(const j of [0,1]){
    const link=h.connections.find(c=>c.id==='power-link-'+n+'-'+j)!;
    expect(link.from.parent!.name).toBe('battery-pdb');
    expect(link.to.parent!.name).toBe('esc-'+n+'-board');
   }
   const command=h.connections.find(c=>c.id==='command-link-'+n)!;
   expect(command.from.parent!.name).toBe('controller-fc-board');
   expect(command.to.parent!.name).toBe('esc-'+n+'-board');
  }
  h.dispose();
 });

 it('spins propellers from the flight controller RPM and direction commands',()=>{
  const sim=new FlightSim();expect(sim.start()).toBe(true);
  for(let i=0;i<700;i++)sim.step(.01);
  const ready=sim.snapshot();expect(ready.phase).toBe('READY');
  const a=buildDrone(),b=buildDrone();
  a.spinRotors(ready.motors.map(m=>m.rpm),ready.motors.map(m=>m.dir),.05);
  b.spinRotors(ready.motors.map((m,i)=>i===0?m.rpm*3:m.rpm),ready.motors.map(m=>m.dir),.05);
  const rA=a.rotorUnits.map(u=>u.rotation.y),rB=b.rotorUnits.map(u=>u.rotation.y);
  for(let i=0;i<6;i++){
   expect(Math.sign(rA[i])).toBe(ready.motors[i].dir);
   if(i===0)expect(Math.abs(rB[0])).toBeCloseTo(Math.abs(rA[0])*3,5);
   else expect(rB[i]).toBeCloseTo(rA[i],6);
  }
  expect(sim.requestTakeoff()).toBe(true);
  for(let i=0;i<100;i++)sim.step(.01);
  sim.setInputs({forward:1});
  for(let i=0;i<120;i++)sim.step(.01);
  const cruise=sim.snapshot();
  expect(new Set(cruise.motors.map(m=>Math.round(m.rpm))).size).toBeGreaterThan(1);
  expect(cruise.motors.map(m=>m.dir)).toEqual(ready.motors.map(m=>m.dir));
  a.spinRotors(cruise.motors.map(m=>m.rpm),cruise.motors.map(m=>m.dir),.05);
  expect(a.rotorUnits.every((u,i)=>Math.sign(u.rotation.y)===cruise.motors[i].dir)).toBe(true);
  a.spinRotors([0,0,0,0,0,0],[1,-1,1,-1,1,-1],.05);
  const frozen=a.rotorUnits.map(u=>u.rotation.y);
  a.spinRotors([0,0,0,0,0,0],[1,-1,1,-1,1,-1],.05);
  expect(a.rotorUnits.map(u=>u.rotation.y)).toEqual(frozen);
  a.dispose();b.dispose();
 },20000);
});
