import {describe,it,expect,vi} from 'vitest';
import * as THREE from 'three';
import {buildDrone} from './drone3d';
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
