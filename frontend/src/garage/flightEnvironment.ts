import * as THREE from 'three';
import {positiveModulo,wrapWorld} from './flightPresentation';

function random(seed:number){return ()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296;};}
export function skyLayout(seed:number){
 const r=random(seed);
 return {moon:{angle:2.59+(r()-.5)*.45,elevation:.075+r()*.12},stars:Array.from({length:520},()=>({angle:r()*Math.PI*2,elevation:.025+r()*1.54,size:.5+r()*.5})),clouds:Array.from({length:42},()=>({x:(r()-.5)*160,z:(r()-.5)*160,y:8+r()*20,w:12+r()*22,h:4+r()*7}))};
}
export function lightsOn(night:boolean,override:boolean|null){return override??!night;}
function texture(w:number,h:number,draw:(c:CanvasRenderingContext2D)=>void){
 const canvas=document.createElement('canvas');canvas.width=w;canvas.height=h;const c=canvas.getContext('2d');if(c)draw(c);
 const t=new THREE.CanvasTexture(canvas);t.colorSpace=THREE.SRGBColorSpace;return t;
}
function cloudTexture(seed:number){
 return texture(256,128,c=>{
  const r=random(seed);
  for(let i=0;i<40;i++){
   const x=38+r()*180,y=30+r()*58,rad=14+r()*34;
   const g=c.createRadialGradient(x,y,rad*.1,x,y,rad);
   g.addColorStop(0,'rgba(255,255,255,.74)');g.addColorStop(.48,'rgba(239,246,255,.44)');g.addColorStop(1,'rgba(200,219,236,0)');
   c.fillStyle=g;c.fillRect(x-rad,y-rad,rad*2,rad*2);
  }
 });
}
function moonTexture(){
 return texture(128,128,c=>{
  const halo=c.createRadialGradient(64,64,30,64,64,64);halo.addColorStop(0,'rgba(209,223,255,.24)');halo.addColorStop(1,'rgba(209,223,255,0)');c.fillStyle=halo;c.fillRect(0,0,128,128);
  c.save();c.beginPath();c.arc(64,64,32,0,Math.PI*2);c.clip();c.fillStyle='#f3f0dd';c.fillRect(30,30,68,68);
  const r=random(715);for(let i=0;i<38;i++){c.fillStyle='rgba(139,151,156,.15)';c.beginPath();c.ellipse(32+r()*64,32+r()*64,2+r()*9,2+r()*6,r()*3,0,Math.PI*2);c.fill();}c.restore();
 });
}
export function createFlightEnvironment(scene:THREE.Scene,root:THREE.Object3D,floor:THREE.Mesh<THREE.BufferGeometry,THREE.MeshStandardMaterial>){
 const sky=new THREE.Group();scene.add(sky);
 const seed=Math.floor(Math.random()*4294967296);
 let layout=skyLayout(seed);
 const skyMat=new THREE.ShaderMaterial({side:THREE.BackSide,depthWrite:false,uniforms:{night:{value:0}},vertexShader:'varying vec3 v; void main(){v=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0);}',fragmentShader:'varying vec3 v; uniform float night; void main(){float h=clamp(normalize(v).y,0.0,1.0);vec3 day=mix(vec3(.76,.87,.94),vec3(.18,.48,.80),pow(h,.65));vec3 dark=mix(vec3(.12,.19,.29),vec3(.008,.015,.055),pow(h,.5));gl_FragColor=vec4(mix(day,dark,night),1.0);}'});
 const dome=new THREE.Mesh(new THREE.SphereGeometry(115,28,18),skyMat);dome.renderOrder=-100;sky.add(dome);
 const cloudMaps=[cloudTexture(seed),cloudTexture(seed+1),cloudTexture(seed+2)];
 const clouds=layout.clouds.map((_,i)=>{const s=new THREE.Sprite(new THREE.SpriteMaterial({map:cloudMaps[i%3],transparent:true,depthWrite:false,opacity:.8,fog:false,toneMapped:false}));scene.add(s);return s;});
 const starGeom=new THREE.BufferGeometry();const starMat=new THREE.PointsMaterial({color:0xcddfff,size:.155,transparent:true,opacity:.85,depthWrite:false,fog:false,toneMapped:false});
 const stars=new THREE.Points(starGeom,starMat);sky.add(stars);
 const moonMap=moonTexture();const moon=new THREE.Sprite(new THREE.SpriteMaterial({map:moonMap,transparent:true,depthWrite:false,fog:false,toneMapped:false}));moon.scale.set(15,15,1);sky.add(moon);
 const project=(a:number,e:number,r:number)=>new THREE.Vector3(Math.sin(a)*Math.cos(e)*r,Math.sin(e)*r,Math.cos(a)*Math.cos(e)*r);
 const placeSky=()=>{starGeom.setFromPoints(layout.stars.map(s=>project(s.angle,s.elevation,94)));moon.position.copy(project(layout.moon.angle,layout.moon.elevation,88));};placeSky();
 // Flight-only visual lights mounted on both sides and beneath the landing frame.
 const leds=new THREE.Group();root.add(leds);
 const bulbGeometry=new THREE.SphereGeometry(.075,12,8);
 const glowMap=texture(64,64,c=>{const g=c.createRadialGradient(32,32,1,32,32,32);g.addColorStop(0,'rgba(255,255,255,.94)');g.addColorStop(.24,'rgba(255,255,255,.45)');g.addColorStop(1,'rgba(255,255,255,0)');c.fillStyle=g;c.fillRect(0,0,64,64);});
 const bulbs=[-1,1].flatMap(side=>[[-.0,-1.33,1.34*side],[-.85,.15,2.25*side],[.85,-1.31,1.34*side]].map(([z,y,x])=>{const color=side<0?0xff263e:0x20ff8c;const m=new THREE.MeshBasicMaterial({color,toneMapped:false});const mesh=new THREE.Mesh(bulbGeometry,m);mesh.position.set(x,y,z);leds.add(mesh);const glow=new THREE.Sprite(new THREE.SpriteMaterial({map:glowMap,color,transparent:true,depthWrite:false,blending:THREE.AdditiveBlending,toneMapped:false}));glow.position.copy(mesh.position);glow.scale.set(.55,.55,1);leds.add(glow);return {mesh,glow,color,side};}));
 const groundTex=texture(256,256,c=>{c.fillStyle='#819278';c.fillRect(0,0,256,256);const r=random(372);for(let i=0;i<3500;i++){c.fillStyle=r()>.5?'rgba(63,89,60,.14)':'rgba(194,201,148,.17)';c.fillRect(r()*256,r()*256,2+r()*7,1+r()*4);}c.strokeStyle='rgba(194,205,162,.25)';c.lineWidth=2;c.strokeRect(0,0,256,256);});
 groundTex.wrapS=groundTex.wrapT=THREE.RepeatWrapping;groundTex.repeat.set(20,20);
 let wasActive=false,lastNight=false,lastTime=0,session=0;
 return {
  update(active:boolean,night:boolean,enabled:boolean,x:number,z:number,cy:number,time:number){
   if(time<lastTime){layout=skyLayout(seed+(++session));placeSky();}lastTime=time;
   sky.visible=active;leds.visible=active&&enabled;stars.visible=moon.visible=active&&night;
   if(active!==wasActive||night!==lastNight){floor.material.map=active?groundTex:null;floor.material.color.set(active?(night?0x46596b:0xb4c6a1):0x1f2b3a);floor.material.needsUpdate=true;skyMat.uniforms.night.value=night?1:0;wasActive=active;lastNight=night;}
   sky.position.set(0,cy,0);
   groundTex.offset.set(positiveModulo(x/8.4,1),positiveModulo(-z/8.4,1));
   clouds.forEach((s,i)=>{const p=layout.clouds[i];s.visible=active;s.position.set(wrapWorld(p.x-x+time*.09,160),p.y,wrapWorld(p.z-z,160));s.scale.set(p.w,p.h,1);s.material.color.set(night?0x718398:0xffffff);s.material.opacity=night?.28:.86;});
   bulbs.forEach(({mesh,glow,color,side})=>{const on=positiveModulo(time+(side<0?0:.35),1.15)<.42;mesh.material.color.set(on?color:0x354047);glow.visible=on;});
  },
  dispose(){scene.remove(sky,...clouds);root.remove(leds);dome.geometry.dispose();skyMat.dispose();clouds.forEach(s=>s.material.dispose());cloudMaps.forEach(t=>t.dispose());starGeom.dispose();starMat.dispose();moon.material.dispose();moonMap.dispose();bulbGeometry.dispose();bulbs.forEach(b=>{b.mesh.material.dispose();b.glow.material.dispose();});glowMap.dispose();groundTex.dispose();}
 };
}
