/** Lazy WebGL implementation. Control dock and simulation mount before this module loads. */
import * as THREE from 'three';
import {batchRigidMeshes} from './renderBatch';
import {buildDrone,type DroneHandle} from './drone3d';
import {GROUND_Y,ROTOR_RADIUS,closedAccess,type ViewMode} from './droneModelTypes';
import {clamp,type Assembly,type PartId} from './model';
import {flight,PHASE_LABEL} from './flight';
import {ARM_M,MODEL_YAW} from './flightDynamics';
import {DEFAULT_AVIATION_LIGHT_SETTINGS,evaluateAviationLights,type AviationLightSettings} from '../world/aviationLights';
import {GroundLights} from '../world/groundLights';
import {WorldEnvironment} from '../world/environment';
import {flightPresentation,landedRootY} from './flightPresentation';
import type {VisualEdits} from './visualEdits';
import type {Garage3DProps} from './Garage3D';
import {FrameMeter,type FrameMetrics} from './frameMetrics';
import {AdaptiveResolution,pixelRatioFor} from './adaptiveResolution';
import {ORBIT_FOV,orbitDistance} from './orbitFraming';
import {daylightFactor} from '../world/weather';

/** Small studio/sky reflection map. Only the aircraft materials receive it;
 * its original geometry, colours, roughness and metalness remain unchanged. */
function aircraftReflection(): THREE.DataTexture {
  const width = 128, height = 64;
  const bytes = new Uint8Array(width * height * 4);
  for(let y=0;y<height;y++)for(let x=0;x<width;x++){
    const v=y/(height-1), u=x/width;
    const softbox=Math.pow(Math.max(0,Math.cos((u-.2)*2*Math.PI)),28)*Math.exp(-Math.pow((v-.62)*6,2));
    const rim=Math.pow(Math.max(0,Math.cos((u-.72)*2*Math.PI)),16)*Math.exp(-Math.pow((v-.72)*5,2));
    const sky=.23+.39*v, light=.48*softbox+.22*rim;
    const k=(y*width+x)*4;
    bytes[k]=Math.round(Math.min(1,sky+light)*255);
    bytes[k+1]=Math.round(Math.min(1,sky+light+.04)*255);
    bytes[k+2]=Math.round(Math.min(1,sky+light+.09)*255);
    bytes[k+3]=255;
  }
  const texture=new THREE.DataTexture(bytes,width,height,THREE.RGBAFormat);
  texture.colorSpace=THREE.SRGBColorSpace;
  texture.mapping=THREE.EquirectangularReflectionMapping;
  texture.needsUpdate=true;
  return texture;
}

const DEG=Math.PI/180;
function visibleChain(obj: THREE.Object3D): boolean {
  let o: THREE.Object3D | null = obj;
  while (o) { if (!o.visible) return false; o = o.parent; }
  return true;
}

function makeShadowTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 256; c.height = 256;
  const ctx = c.getContext('2d');
  if (ctx) {
    const g = ctx.createRadialGradient(128, 128, 8, 128, 128, 126);
    g.addColorStop(0, 'rgba(0,0,0,0.62)');
    g.addColorStop(0.45, 'rgba(0,0,0,0.3)');
    g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g; ctx.fillRect(0, 0, 256, 256);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function mountGarageRenderer(canvas:HTMLCanvasElement,propsRef:{current:Garage3DProps},pickRef:{current:((x:number,y:number)=>void)|null},redrawRef:{current:(()=>void)|null},setAvailable:(available:boolean)=>void,setLoading:(loading:boolean)=>void,setRenderScale:(scale:number)=>void,setMetrics:(metrics:FrameMetrics)=>void,startedAt:number){
    const meter=new FrameMeter(startedAt);
    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
    } catch {
      try { renderer = new THREE.WebGLRenderer({canvas, antialias:false, powerPreference:'low-power', failIfMajorPerformanceCaveat:false}); }
      catch { setAvailable(false);setLoading(false);return; }
    }
    setAvailable(true);
    const smallDevice=window.matchMedia('(pointer: coarse)').matches||window.innerWidth<820||(navigator.hardwareConcurrency||8)<=4;
    const quality=new AdaptiveResolution(smallDevice);
    renderer.setPixelRatio(1);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.18;
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.localClippingEnabled = true;

    const scene = new THREE.Scene();
    // Bright daylight studio backdrop; the flight world replaces it with sky and terrain.
    const studioBackground = new THREE.Color(0x7fa8cc);
    const studioFog = new THREE.Fog(0x7fa8cc, 130, 1500);
    scene.background = studioBackground.clone();
    scene.fog = studioFog;


    const cam = new THREE.PerspectiveCamera(ORBIT_FOV, 1.6, 0.05, 20000);

    // ---------- lighting: key with shadows, cool fill, rim and hemisphere ----------
    const hemi = new THREE.HemisphereLight(0xd8e8f8, 0x586674, 1.35);
    scene.add(hemi);
    const key = new THREE.DirectionalLight(0xffffff, 2.9);
    key.position.set(7, 12, 8);
    key.castShadow = true;
    const mapSize = smallDevice ? 512 : 1024;
    key.shadow.mapSize.set(mapSize, mapSize);
    key.shadow.camera.left = -6; key.shadow.camera.right = 6;
    key.shadow.camera.top = 6; key.shadow.camera.bottom = -6;
    key.shadow.camera.near = 1; key.shadow.camera.far = 260;
    key.shadow.bias = -0.0004;
    key.shadow.normalBias = 0.025;
    key.shadow.radius = 3;
    scene.add(key);
    scene.add(key.target);
    const fill = new THREE.DirectionalLight(0xa9cbed, 1.0);
    fill.position.set(-8, 5, -4);
    scene.add(fill);
    scene.add(fill.target);
    const rim = new THREE.DirectionalLight(0xe8f3ff, 1.25);
    rim.position.set(-4, 7, -10);
    scene.add(rim);
    scene.add(rim.target);
    const unitsPerMeter = ROTOR_RADIUS / ARM_M;
    const pools=new GroundLights(unitsPerMeter);
    const world = new WorldEnvironment(scene, renderer, unitsPerMeter, { hemi, key, fill, rim },pools);
    world.setStatsCallback((stats) => propsRef.current.onWorldStats?.(stats));

    // ---------- studio floor, grid and contact shadow ----------
    const floor = new THREE.Mesh(
      new THREE.CircleGeometry(42, 64),
      new THREE.MeshStandardMaterial({ color: 0x304358, roughness: 0.94, metalness: 0.02 }),
    );
    pools.attach(floor.material);
    floor.rotation.x = -Math.PI / 2;
    floor.position.y = GROUND_Y;
    floor.receiveShadow = true;
    floor.name = 'Garage floor';
    scene.add(floor);
    const grid = new THREE.GridHelper(80, 80, 0x70869d, 0x455c73);
    grid.position.y = GROUND_Y + 0.004;
    const gridMat = grid.material as THREE.Material;
    gridMat.transparent = true;
    gridMat.opacity = 0.42;
    scene.add(grid);
    const home=new THREE.Mesh(new THREE.RingGeometry(2.8,2.86,64),new THREE.MeshBasicMaterial({color:0x75b7c7,transparent:true,opacity:.7,side:THREE.DoubleSide}));
    home.rotation.x=-Math.PI/2;home.position.y=GROUND_Y+.012;scene.add(home);

    const shadowTex = makeShadowTexture();
    const contact = new THREE.Mesh(
      new THREE.PlaneGeometry(1, 1),
      new THREE.MeshBasicMaterial({ map: shadowTex, transparent: true, depthWrite: false, toneMapped: false }),
    );
    contact.rotation.x = -Math.PI / 2;
    contact.position.set(0, GROUND_Y + 0.008, 0);
    contact.scale.set(8.6, 6.2, 1);
    contact.name = 'Contact shadow';
    scene.add(contact);
    // Tight contact patches remain dark underneath the rubber feet even when
    // the broad coloured ground illumination is bright.
    const footGeometry=new THREE.PlaneGeometry(1,1);
    const footShadows=Array.from({length:4},()=>{
      const mesh=new THREE.Mesh(footGeometry,new THREE.MeshBasicMaterial({map:shadowTex,transparent:true,depthWrite:false,toneMapped:false}));
      mesh.rotation.x=-Math.PI/2;mesh.scale.set(1.08,1.08,1);mesh.visible=false;mesh.renderOrder=2;scene.add(mesh);return mesh;
    });
    // Explicit ground-projected rotor silhouettes supplement hardware shadows.
    const rotorShadowGeometry=new THREE.PlaneGeometry(1,1);
    const rotorShadowTexture=(()=>{const c=document.createElement('canvas');c.width=c.height=128;const ctx=c.getContext('2d')!;ctx.filter='blur(2px)';ctx.fillStyle='rgba(0,0,0,0.65)';ctx.beginPath();ctx.ellipse(64,64,60,5,0,0,Math.PI*2);ctx.fill();return new THREE.CanvasTexture(c);})();
    const rotorShadows=Array.from({length:6},()=>{const m=new THREE.Mesh(rotorShadowGeometry,new THREE.MeshBasicMaterial({map:rotorShadowTexture,transparent:true,depthWrite:false,polygonOffset:true,polygonOffsetFactor:-4,toneMapped:false}));m.rotation.x=-Math.PI/2;m.renderOrder=3;scene.add(m);return m;});
    const rotorShadowPosition=new THREE.Vector3();
    // A distinct body/arm silhouette remains visible even on devices where
    // hardware shadow maps are ineffective on streamed terrain.
    const bodyShadowCanvas=document.createElement('canvas');bodyShadowCanvas.width=bodyShadowCanvas.height=256;
    const bodyShadowContext=bodyShadowCanvas.getContext('2d');
    const bodyShadowTexture=new THREE.CanvasTexture(bodyShadowCanvas);
    const bodyShadow=new THREE.Mesh(new THREE.PlaneGeometry(1,1),new THREE.MeshBasicMaterial({map:bodyShadowTexture,transparent:true,depthWrite:false,toneMapped:false,polygonOffset:true,polygonOffsetFactor:-4}));
    bodyShadow.rotation.x=-Math.PI/2;bodyShadow.renderOrder=3;scene.add(bodyShadow);
    const bodyShadowCenter=new THREE.Vector3();
    const bodyShadowRotor=new THREE.Vector3();

    const footLocals:THREE.Vector3[]=[];
    const footWorld=new THREE.Vector3();

    // ---------- drone model ----------
    const handle: DroneHandle = buildDrone();
    scene.add(handle.root);
    let redBelly:THREE.Object3D|undefined,greenBelly:THREE.Object3D|undefined;
    handle.root.traverse(o=>{if(o.userData.bellyLight==='left')redBelly=o;if(o.userData.bellyLight==='right')greenBelly=o;});
    const redPosition=new THREE.Vector3(),greenPosition=new THREE.Vector3();
    const reflection=aircraftReflection();
    const aircraftMaterials=new Set<THREE.MeshStandardMaterial>();
    handle.root.traverse(object=>{
      if(!(object instanceof THREE.Mesh))return;
      for(const material of Array.isArray(object.material)?object.material:[object.material]){
        if(material instanceof THREE.MeshStandardMaterial){
          material.envMap=reflection;
          material.envMapIntensity=.8;
          aircraftMaterials.add(material);
        }
      }
    });
    let reflectionGain=-1;
    propsRef.current.onComponents?.(handle.components);
    const outline = new THREE.BoxHelper(handle.root, 0xbca7ff);
    outline.material.depthTest = false;
    outline.material.transparent = true;
    outline.material.opacity = 0.9;
    outline.renderOrder = 999;
    outline.visible = false;
    scene.add(outline);

    // ---------- sizing ----------
    let dirty = true;
    let width = 0, height = 0, ratio=0;
    const resize = () => {
      const rect = canvas.getBoundingClientRect();
      const w = Math.max(1, Math.round(rect.width)), h = Math.max(1, Math.round(rect.height));
      const nextRatio=pixelRatioFor(w,h,quality.scale,smallDevice,propsRef.current.fullResolution,window.devicePixelRatio||1);
      if(w===width&&h===height&&Math.abs(nextRatio-ratio)<.005)return;
      if(Math.abs(nextRatio-ratio)>=.005){ratio=nextRatio;renderer.setPixelRatio(ratio);setRenderScale(ratio);}
      width=w;height=h;dirty=true;
      renderer.setSize(w,h,false);cam.aspect=w/h;cam.updateProjectionMatrix();
    };
    resize();
    const observer = new ResizeObserver(resize);
    observer.observe(canvas);

    // ---------- picking and camera controls ----------
    const raycaster = new THREE.Raycaster();
    raycaster.layers.enable(1);cam.layers.enable(2);
    const ndc = new THREE.Vector2();
    const pick = (clientX: number, clientY: number) => {
      const rect = canvas.getBoundingClientRect();
      ndc.set(((clientX - rect.left) / rect.width) * 2 - 1, -((clientY - rect.top) / rect.height) * 2 + 1);
      raycaster.setFromCamera(ndc, cam);
      const hits = raycaster.intersectObject(handle.root, true);
      for (const hit of hits) {
        if (!visibleChain(hit.object)) continue;
        if(hit.object instanceof THREE.Mesh){
          const materials=Array.isArray(hit.object.material)?hit.object.material:[hit.object.material];
          if(materials.every((m:THREE.Material)=>m.opacity<.2||m.clippingPlanes?.some(plane=>plane.distanceToPoint(hit.point)<0)))continue;
        }
        let o: THREE.Object3D | null = hit.object;
        while (o && !o.userData.part) o = o.parent;
        const part = o?.userData.part as PartId | undefined;
        if (part) { const detail=o?.userData.component;if(detail&&propsRef.current.onSelectDetail)propsRef.current.onSelectDetail(detail,part);else propsRef.current.onSelect(part);return; }
      }
    };
    pickRef.current = pick;
    const onWheel = (event: WheelEvent) => {
      if(document.activeElement!==canvas&&!event.ctrlKey)return;
      event.preventDefault();
      propsRef.current.setCamera((c) => ({ ...c, zoom: clamp(c.zoom * Math.exp(-event.deltaY * 0.001), 0.5, 2.6) }));
    };
    canvas.addEventListener('wheel', onWheel, { passive: false });

    // ---------- render loop ----------
    let raf = 0;
    let last = performance.now();
    let inView = true;
    const io = new IntersectionObserver((entries) => { inView = entries.some((e) => e.isIntersecting); if(inView)dirty=true; }, { threshold: 0.01 });
    io.observe(canvas);
    const sim=propsRef.current.simulation??flight;
    let lastServiceClosed:boolean|undefined;
    const applied: { mode: string; section: number; explode: number; wireframe: boolean; hidden: string; isolate: string | null; parts: Assembly | undefined; visualEdits:VisualEdits|undefined; drawers: string; access:string; compC1: string; compC2: string; displayAt: number } = { mode: '', section: -1, explode: -1, wireframe: false, hidden: '', isolate: '', parts: undefined, visualEdits:undefined, drawers: '', access:'', compC1: '', compC2: '', displayAt: -1 };
    let batch:ReturnType<typeof batchRigidMeshes>|undefined;
    let firstDraw=true;
    let serviceAnimating=false, lastVisualState='', lastDisplay='';
    let batchKey='';
    const landingBox=new THREE.Box3(),landingLocal=new THREE.Box3(),inverse=new THREE.Matrix4(),corner=new THREE.Vector3();
    let boundsDirty=true;
    const aircraftBounds=new THREE.Box3(), aircraftCenter=new THREE.Vector3(), worldCenter=new THREE.Vector3(), localMatrix=new THREE.Matrix4();
    // Cache support points of the visible geometry rather than using the eight
    // empty corners of one oversized global box. Compact enough for every frame.
    const fitDirections:THREE.Vector3[]=[];
    for(let x=-2;x<=2;x++)for(let y=-2;y<=2;y++)for(let z=-2;z<=2;z++){
      if(x||y||z)fitDirections.push(new THREE.Vector3(x,y,z).normalize());
    }
    const fitLocals=fitDirections.map(()=>new THREE.Vector3());
    const fitCorners=fitDirections.map(()=>new THREE.Vector3());
    const fitScores=new Float64Array(fitDirections.length);
    const addFitPoint=(point:THREE.Vector3)=>{
      for(let i=0;i<fitDirections.length;i++){
        const score=point.dot(fitDirections[i]);
        if(score>fitScores[i]){fitScores[i]=score;fitLocals[i].copy(point);}
      }
    };
    const tmpBox = new THREE.Box3();
    const bodyYaw=new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0,1,0),MODEL_YAW);
    const rpmBuffer=new Array<number>(6),directionBuffer=new Array<number>(6);
    let outlined:THREE.Object3D|null=null;
    const lensOrigin=new THREE.Vector3(),lensDirection=new THREE.Vector3(),lensTarget=new THREE.Vector3(),lensAxis=new THREE.Vector3(0,0,1);

    const draw = (now: number, dt: number) => {
      const p = propsRef.current;

      // camera from orbit props
      const c = p.camera;
      const aspect = width / height;
      const s=sim.getState();
      const env=p.flightBound&&p.environment?{...p.environment,quality:p.environmentQuality??p.environment.quality}:undefined;
      const worldActive=Boolean(env?.enabled);
      let originX=s.xM,originZ=s.zM;
      if(worldActive&&env){
        const frame=world.update(env,s.xM,s.zM,s.simTimeSec);originX=frame.originX;originZ=frame.originZ;
        // Read-only flight telemetry drives visual grass downwash; no physics feedback.
        let rpmSum=0;for(const motor of s.motors)rpmSum+=Math.abs(motor.rpm);
        world.setRotorDownwash(s.xM,s.zM,s.altitudeM,clamp(rpmSum/(6*7000),0,1));
      }else world.deactivate();
      const pose=flightPresentation(s.xM,s.zM,s.altitudeM);
      const ax=worldActive?(s.xM-originX)*unitsPerMeter:pose.x;
      const az=worldActive?(s.zM-originZ)*unitsPerMeter:pose.z;
      const groundY=worldActive?world.landingSurfaceHeightM(s.xM,s.zM)*unitsPerMeter:0;
      const ay=worldActive?groundY-GROUND_Y+pose.y:pose.y;
      // viewing mode and visibility
      const mode: ViewMode = p.viewMode ?? (p.cutaway ? 'section' : p.explode > 0 ? 'exploded' : 'standard');
      const section = clamp(p.section ?? 0.35, 0, 1);
      // Restore the individual meshes before any editing, service motion or section changes.
      const structureChanged=applied.mode!==mode||applied.section!==section||applied.hidden!==p.hidden.join(',')||applied.isolate!==(p.isolate??(mode==='component'?p.selected:null))||applied.parts!==p.parts||applied.visualEdits!==p.visualEdits||applied.explode!==p.explode||applied.wireframe!==p.wireframe;
      const serviceRequested=Object.values(p.drawers??{}).some(Boolean)||Object.values(p.access??{}).some(Boolean);
      const batchAllowed=mode==='standard'&&!p.wireframe&&p.explode===0&&!serviceRequested;
      if(structureChanged||!batchAllowed){batch?.dispose();batch=undefined;batchKey='';}
      if(structureChanged)boundsDirty=true;
      handle.configure(()=>{
      if (applied.mode !== mode || applied.section !== section) {
        handle.setViewMode(mode, section);
        applied.mode = mode; applied.section = section;
      }
      const isolate = p.isolate ?? (mode === 'component' ? p.selected : null);
      const hiddenKey = p.hidden.join(',');
      if (applied.hidden !== hiddenKey || applied.isolate !== isolate) {
        handle.setVisibility(p.hidden, isolate);
        applied.hidden = hiddenKey; applied.isolate = isolate;
      }
      if (applied.parts !== p.parts) {
        handle.setParts(p.parts);
        applied.parts = p.parts;
      }
      if(applied.visualEdits!==p.visualEdits){handle.setVisualEdits(p.visualEdits??{});applied.visualEdits=p.visualEdits}
      if (applied.explode !== p.explode) {
        handle.setExplode(p.explode);
        applied.explode = p.explode;
      }
      if (applied.wireframe !== p.wireframe) {
        handle.setWireframe(p.wireframe);
        applied.wireframe = p.wireframe;
      }
      });
      const drawers = p.drawers ?? { C1: false, C2: false };
      const drawerKey = `${drawers.C1 ? 1 : 0}${drawers.C2 ? 1 : 0}`;
      if (applied.drawers !== drawerKey) {
        handle.setDrawers(drawers);
        applied.drawers = drawerKey;
      }
      const access=p.access??closedAccess();const accessKey=JSON.stringify(access);if(applied.access!==accessKey){handle.setAccess(access);applied.access=accessKey;}
      const c1 = p.compartments?.C1; const c2 = p.compartments?.C2;
      const c1Key = c1 ? `${c1.text}|${c1.ok ? 1 : 0}` : '';
      const c2Key = c2 ? `${c2.text}|${c2.ok ? 1 : 0}` : '';
      if (c1 && applied.compC1 !== c1Key) { handle.setCompartmentDisplay('C1', c1); applied.compC1 = c1Key; }
      if (c2 && applied.compC2 !== c2Key) { handle.setCompartmentDisplay('C2', c2); applied.compC2 = c2Key; }
      const wasServiceAnimating=serviceAnimating;
      serviceAnimating=handle.update(dt);
      if(wasServiceAnimating&&!serviceAnimating)boundsDirty=true;
      if(boundsDirty){
        handle.root.updateMatrixWorld(true);
        inverse.copy(handle.root.matrixWorld).invert();
        aircraftBounds.makeEmpty();landingLocal.makeEmpty();footLocals.length=0;fitScores.fill(-Infinity);
        handle.root.traverseVisible(obj=>{
          if(!(obj instanceof THREE.Mesh)||obj.layers.mask!==1)return;
          if(!obj.geometry.boundingBox)obj.geometry.computeBoundingBox();
          if(!obj.geometry.boundingBox)return;
          localMatrix.multiplyMatrices(inverse,obj.matrixWorld);
          const bounds=obj.geometry.boundingBox;
          aircraftBounds.union(landingBox.copy(bounds).applyMatrix4(localMatrix));
          if(p.flightBound){
            for(const x of [bounds.min.x,bounds.max.x])for(const y of [bounds.min.y,bounds.max.y])for(const z of [bounds.min.z,bounds.max.z]){
              corner.set(x,y,z).applyMatrix4(localMatrix);
              addFitPoint(corner);
            }
          }
        });
        handle.partGroups.landing.traverseVisible(obj=>{
          if(!(obj instanceof THREE.Mesh)||!obj.geometry.boundingBox)return;
          localMatrix.multiplyMatrices(inverse,obj.matrixWorld);
          landingBox.copy(obj.geometry.boundingBox).applyMatrix4(localMatrix);
          landingLocal.union(landingBox);
          if(obj.name.includes('landing-foot-pad')||obj.userData.component?.includes('landing-foot-pad')){
            landingBox.getCenter(corner);corner.y=landingBox.min.y;footLocals.push(corner.clone());
          }
        });
        if(!aircraftBounds.isEmpty()){
          aircraftBounds.getCenter(aircraftCenter);
          // Cover the full rotor sweep at every RPM, not only the parked blade angle.
          if(p.flightBound)for(const rotor of handle.rotorUnits){
            if(!visibleChain(rotor))continue;
            localMatrix.multiplyMatrices(inverse,rotor.matrixWorld);
            // Root-space rotor origin is stable; derive the sweep from its local blades.
            const rotorInverse=new THREE.Matrix4().copy(rotor.matrixWorld).invert();
            let radius=0,minY=Infinity,maxY=-Infinity;
            rotor.traverseVisible(obj=>{
              if(!(obj instanceof THREE.Mesh)||!obj.geometry.boundingBox)return;
              const bounds=obj.geometry.boundingBox,matrix=new THREE.Matrix4().multiplyMatrices(rotorInverse,obj.matrixWorld);
              for(const x of [bounds.min.x,bounds.max.x])for(const y of [bounds.min.y,bounds.max.y])for(const z of [bounds.min.z,bounds.max.z]){
                corner.set(x,y,z).applyMatrix4(matrix);
                radius=Math.max(radius,Math.hypot(corner.x,corner.z));minY=Math.min(minY,corner.y);maxY=Math.max(maxY,corner.y);
              }
            });
            if(!Number.isFinite(minY))continue;
            // Circumscribed ring includes the tips between successive samples.
            for(let i=0;i<16;i++)for(const y of [minY,maxY]){
              const angle=i*Math.PI/8,r=radius/Math.cos(Math.PI/16);
              corner.set(Math.cos(angle)*r,y,Math.sin(angle)*r).applyMatrix4(localMatrix);addFitPoint(corner);
            }
          }
        }
        boundsDirty=false;
      }
      if(batchAllowed&&handle.isServiceClosed()&&!serviceAnimating&&!batchKey){
        batch=batchRigidMeshes(handle.root,handle.rotorUnits);batchKey='ready';
      }
      const serviceClosed=handle.isServiceClosed();if(serviceClosed!==lastServiceClosed){lastServiceClosed=serviceClosed;p.onServiceClosedChange?.(serviceClosed);}

      // shared flight state: rotors always follow the store; pose only in Flight Control
      
      for(let i=0;i<s.motors.length;i++){rpmBuffer[i]=s.motors[i].rpm;directionBuffer[i]=s.motors[i].dir;}
      handle.spinRotors(rpmBuffer,directionBuffer,dt);
      handle.root.traverseVisible(obj=>{if(obj instanceof THREE.Mesh){obj.castShadow=true;}});
      let altitudeM = 0;
      if (p.flightBound) {
        altitudeM = s.altitudeM;
        handle.root.position.set(ax,landingLocal.isEmpty()?ay:landedRootY(worldActive?groundY:GROUND_Y,pose.y,landingLocal.min.y),az);
        handle.root.rotation.set(s.pitchDeg * DEG, -s.headingDeg * DEG, s.rollDeg * DEG, 'YXZ');
        handle.root.quaternion.multiply(bodyYaw);
      } else {
        handle.root.position.set(0, 0, 0);
        handle.root.rotation.set(0, 0, 0);
      }
      
      const lighting: AviationLightSettings = propsRef.current.lighting ?? DEFAULT_AVIATION_LIGHT_SETTINGS;
      const evaluated = evaluateAviationLights(now/1000, lighting, s.phase,Boolean(p.flightBound));
      handle.setFlightLights({ ...evaluated, night: lighting.night });
      floor.visible = !worldActive; grid.visible = !worldActive; home.visible = !worldActive;
      if (!worldActive) {
        hemi.color.setHex(0xd8e8f8); hemi.groundColor.setHex(0x586674); hemi.intensity = 1.35;
        key.color.setHex(0xffffff); fill.color.setHex(0xa9cbed); rim.color.setHex(0xe8f3ff);
        const sceneGain = lighting.night ? 0.13 : 1;
        hemi.intensity = lighting.night ? 0.22 : 1.35;
        key.intensity = 2.9 * sceneGain; fill.intensity = 1.0 * sceneGain; rim.intensity = 1.25 * sceneGain;
        scene.background = lighting.night ? new THREE.Color(0x071020) : studioBackground; scene.fog = lighting.night ? new THREE.Fog(0x071020, studioFog.near, studioFog.far) : studioFog;
        renderer.toneMappingExposure = lighting.night ? 1.02 : 1.18;
      }
      const nextGain=worldActive&&env ? .12+.68*daylightFactor(env.timeHours) : lighting.night ? .22 : .8;
      if(nextGain!==reflectionGain){
        reflectionGain=nextGain;
        for(const material of aircraftMaterials)material.envMapIntensity=nextGain;
      }
      if(p.flightBound){
        // Keep the rendered skid envelope above the same surface that is drawn.
        // Do not alter the simulation's AGL, dynamics, or controller state.
        if(!landingLocal.isEmpty() && altitudeM<3){
          handle.root.updateMatrix();let lift=0;
          for(const x of [landingLocal.min.x,landingLocal.max.x])for(const y of [landingLocal.min.y,landingLocal.max.y])for(const z of [landingLocal.min.z,landingLocal.max.z]){
            corner.set(x,y,z).applyMatrix4(handle.root.matrix);
            const surface=worldActive?world.landingSurfaceHeightM(originX+corner.x/unitsPerMeter,originZ+corner.z/unitsPerMeter)*unitsPerMeter:GROUND_Y;
            lift=Math.max(lift,surface-corner.y);
          }
          handle.root.position.y+=lift;
        }
        if(worldActive){
          const sun=world.getSunDirection();
          key.position.set(ax+sun.x*120,ay+sun.y*120,az+sun.z*120);key.target.position.set(ax,ay,az);
          fill.position.set(ax-60,ay+40,az-30);fill.target.position.set(ax,ay,az);
          rim.position.set(ax-40,ay+52,az-90);rim.target.position.set(ax,ay,az);
        } else {
          floor.position.x=pose.x;floor.position.z=pose.z;grid.position.x=Math.round(pose.x/2)*2;grid.position.z=Math.round(pose.z/2)*2;
          key.position.set(pose.x+7,pose.y+12,pose.z+8);key.target.position.set(pose.x,pose.y,pose.z);
        }
      }
      if(redBelly&&greenBelly){
        redBelly.getWorldPosition(redPosition);greenBelly.getWorldPosition(greenPosition);
        pools.update(redPosition,greenPosition,p.flightBound&&visibleChain(redBelly)?evaluated.left:0,p.flightBound&&visibleChain(greenBelly)?evaluated.right:0,lighting.night,evaluated.greenPhase>=.5);
      }
      contact.position.set(handle.root.position.x, (worldActive ? groundY + .02*unitsPerMeter : GROUND_Y + 0.008), handle.root.position.z);
      const spread = 1 + altitudeM * 0.018;
      contact.scale.set(8.6 * spread, 6.2 * spread, 1);
      // The black contact-shadow decal must not erase the coloured light pool.
      const lit=lighting.night&&p.flightBound?Math.max(evaluated.left,evaluated.right):0;
      (contact.material as THREE.MeshBasicMaterial).opacity = (.40-.18*lit) / (1 + altitudeM * 0.30);
      handle.root.updateWorldMatrix(true,false);
      bodyShadow.visible=Boolean(p.flightBound&&!lighting.night&&bodyShadowContext);
      if(bodyShadow.visible&&bodyShadowContext){
        const ctx=bodyShadowContext;
        handle.root.getWorldPosition(bodyShadowCenter);
        const span=ROTOR_RADIUS*7;
        const x=bodyShadowCenter.x,z=bodyShadowCenter.z;
        const y=worldActive?world.landingSurfaceHeightM(originX+x/unitsPerMeter,originZ+z/unitsPerMeter)*unitsPerMeter:GROUND_Y;
        bodyShadow.position.set(x,y+.045*unitsPerMeter,z);
        bodyShadow.scale.set(span,span,1);
        ctx.filter='none';ctx.clearRect(0,0,256,256);
        ctx.filter='blur(2px)';ctx.fillStyle='rgba(0,0,0,.65)';ctx.strokeStyle='rgba(0,0,0,.65)';ctx.lineCap='round';ctx.lineWidth=5;
        for(const rotor of handle.rotorUnits){
          if(!visibleChain(rotor))continue;
          rotor.getWorldPosition(bodyShadowRotor);
          const rx=128+(bodyShadowRotor.x-x)*256/span,rz=128+(bodyShadowRotor.z-z)*256/span;
          ctx.beginPath();ctx.moveTo(128,128);ctx.lineTo(rx,rz);ctx.stroke();
          ctx.beginPath();ctx.arc(rx,rz,5,0,Math.PI*2);ctx.fill();
        }
        ctx.save();ctx.translate(128,128);ctx.rotate(-s.headingDeg*DEG);ctx.fillRect(-25,-18,50,36);ctx.fillRect(-18,-24,36,48);ctx.restore();
        bodyShadowTexture.needsUpdate=true;
        bodyShadow.material.opacity=.24/(1+altitudeM*.30);
      }
      rotorShadows.forEach((mesh,i)=>{
        const rotor=handle.rotorUnits[i];mesh.visible=Boolean(p.flightBound&&rotor&&visibleChain(rotor)&&!lighting.night);
        if(!mesh.visible||!rotor)return;
        rotor.getWorldPosition(rotorShadowPosition);
        const x=rotorShadowPosition.x,z=rotorShadowPosition.z;
        const y=worldActive?world.landingSurfaceHeightM(originX+x/unitsPerMeter,originZ+z/unitsPerMeter)*unitsPerMeter:GROUND_Y;
        mesh.position.set(x,y+.035*unitsPerMeter,z);
        mesh.scale.set(ROTOR_RADIUS*2,ROTOR_RADIUS*2,1);
        mesh.rotation.z=rotor.rotation.y+s.headingDeg*DEG;
        mesh.material.opacity=.22/(1+altitudeM*.30);
      });
      footShadows.forEach((mesh,i)=>{
        const foot=footLocals[i];mesh.visible=Boolean(p.flightBound&&foot&&altitudeM<.25);
        if(!mesh.visible)return;
        footWorld.copy(foot).applyMatrix4(handle.root.matrixWorld);
        const y=worldActive?world.landingSurfaceHeightM(originX+footWorld.x/unitsPerMeter,originZ+footWorld.z/unitsPerMeter)*unitsPerMeter:GROUND_Y;
        mesh.position.set(footWorld.x,y+(worldActive?.02*unitsPerMeter:.012),footWorld.z);
        (mesh.material as THREE.MeshBasicMaterial).opacity=clamp(1-(footWorld.y-y)/(.25*unitsPerMeter),0,1);
      });

      if (now - applied.displayAt > 300) {
        applied.displayAt = now;
        const lines=[
          PHASE_LABEL[s.phase].toUpperCase(),
          `ALT ${s.altitudeM.toFixed(1)} m · ${s.speedMS.toFixed(1)} m/s · ${s.headingDeg.toFixed(0)}°`,
          `SIMULATED · BATT ${s.batteryPct.toFixed(0)}% · NO REAL AIRCRAFT`,
        ];
        const signature=lines.join('|');if(signature!==lastDisplay){lastDisplay=signature;handle.setDisplayLines(lines);}
      }

      // selection outline
      const target = p.selectedDetail?handle.detailTarget(p.selectedDetail):p.selected ? handle.partTarget(p.selected) : null;
      if (target && visibleChain(target) && !p.wireframe) {
        if(target!==outlined||structureChanged||serviceAnimating||p.flightBound||s.motors.some(m=>m.rpm>0)){
          tmpBox.setFromObject(target);
          outline.visible=!tmpBox.isEmpty();
          if(outline.visible)outline.setFromObject(target);
          outline.material.depthTest=false;
          outlined=target;
        }
      } else {
        outline.visible = false;outlined=null;
      }

      // Resolve the orbit after the aircraft pose and any ground clearance.
      // Fit to the visible aircraft, including its skids and blade tips.
      handle.root.updateWorldMatrix(true,false);
      worldCenter.copy(aircraftCenter).applyMatrix4(handle.root.matrixWorld);
      if(p.flightBound&&!aircraftBounds.isEmpty()){
        for(let i=0;i<fitCorners.length;i++)fitCorners[i].copy(fitLocals[i]).sub(aircraftCenter).applyQuaternion(handle.root.quaternion);
      }
      const campusOverview=worldActive&&p.campusOverview&&env?.locationId==='must-clinic'&&(!p.onboardView||p.onboardView==='orbit');
      const fitted = campusOverview ? unitsPerMeter*185*Math.max(1,1.1/aspect)/clamp(c.zoom,.5,2.6) : p.flightBound ? orbitDistance(fitCorners,aspect,c.yaw,c.pitch,c.zoom) :
        13.2 * clamp(1.5 / Math.max(.55,aspect),1,2.3) / clamp(c.zoom,.45,2.6);
      if(campusOverview)worldCenter.set((53-originX)*unitsPerMeter,(world.groundHeightM(53,5)+5)*unitsPerMeter,(5-originZ)*unitsPerMeter);
      if(!p.flightBound)worldCenter.set(0,-.08,0);
      cam.position.set(
        worldCenter.x+Math.cos(c.pitch)*Math.sin(c.yaw)*fitted,
        worldCenter.y+Math.sin(c.pitch)*fitted,
        worldCenter.z+Math.cos(c.pitch)*Math.cos(c.yaw)*fitted,
      );
      if(worldActive){
        const floorY=unitsPerMeter*world.groundHeightM(originX+cam.position.x/unitsPerMeter,originZ+cam.position.z/unitsPerMeter);
        cam.position.y=Math.max(cam.position.y,floorY+.55*unitsPerMeter);
      }
      cam.up.set(0,1,0);cam.lookAt(worldCenter);
      const view=p.onboardView;
      if(p.flightBound&&view==='chase'){
        const heading=s.headingDeg*DEG;
        cam.position.set(worldCenter.x-Math.sin(heading)*fitted*.8,worldCenter.y+fitted*.4,worldCenter.z+Math.cos(heading)*fitted*.8);
        if(worldActive)cam.position.y=Math.max(cam.position.y,unitsPerMeter*world.groundHeightM(originX+cam.position.x/unitsPerMeter,originZ+cam.position.z/unitsPerMeter)+unitsPerMeter);
        cam.lookAt(worldCenter);
      }
      const fov=view==='front'||view==='down'?p.onboardFov??70:ORBIT_FOV;const near=campusOverview?2:.05;if(cam.fov!==fov||cam.near!==near){cam.fov=fov;cam.near=near;cam.updateProjectionMatrix();}
      if(p.flightBound&&(view==='front'||view==='down')){
        const lens=handle.cameraLenses[view==='front'?0:1];
        if(lens&&visibleChain(lens)){
          const origin=lens.getWorldPosition(lensOrigin);
          const local=view==='front'?lensDirection.set(-1,0,0):lensDirection.set(0,-1,0);
          const angle=(p.onboardAngle??0)*DEG;
          local.applyAxisAngle(lensAxis,angle).applyQuaternion(handle.root.quaternion);
          cam.position.copy(origin).addScaledVector(local,.075);
          cam.up.set(0,view==='front'?1:0,view==='front'?0:1).applyQuaternion(handle.root.quaternion);
          cam.lookAt(lensTarget.copy(cam.position).add(local));
        }
      }else cam.up.set(0,1,0);
      world.syncCamera(cam);
      renderer.render(scene, cam);
      const metric=meter.draw(performance.now());if(metric)setMetrics(metric);
      if(firstDraw){firstDraw=false;setLoading(false);}
    };
    let previousActive=false,contextLost=false;
    const onContextLost=(event:Event)=>{event.preventDefault();contextLost=true;previousActive=false;quality.reset();setMetrics(meter.idle());setAvailable(false);setLoading(false);};
    const onContextRestored=()=>{contextLost=false;dirty=true;firstDraw=true;setAvailable(true);setLoading(true);};
    canvas.addEventListener('webglcontextlost',onContextLost);
    canvas.addEventListener('webglcontextrestored',onContextRestored);
    const loop = (now: number) => {
      raf = requestAnimationFrame(loop);
      if(contextLost||document.hidden||!inView){last=now;if(previousActive){quality.reset();setMetrics(meter.idle());}previousActive=false;return;}
      const s=sim.getState();
      const props=propsRef.current;
      const worldDriven=Boolean(props.flightBound&&props.environment?.enabled);
      const visualState=[s.phase,s.armed,s.altitudeM,s.xM,s.zM,s.headingDeg,s.pitchDeg,s.rollDeg,s.batteryPct.toFixed(0),sim.navLights,sim.beaconEnabled,sim.flashHz,(s.simTimeSec*sim.flashHz)%1<.25&&s.armed&&sim.beaconEnabled,JSON.stringify(props.lighting??null),props.environment?`${props.environment.weatherId}|${props.environment.timeHours}|${props.environment.lat}|${props.environment.lng}|${props.environment.kind}|${props.environmentQuality??props.environment.quality??''}`:''].join('|');
      if(!dirty&&!serviceAnimating&&!s.motors.some(m=>m.rpm>0)&&visualState===lastVisualState&&!worldDriven&&!props.lighting?.night){if(previousActive){quality.reset();setMetrics(meter.idle());}previousActive=false;return;}
      const spinning=s.motors.some(m=>m.rpm>0);
      const parkedWorld=worldDriven&&!spinning&&s.phase==='OFF'&&!dirty&&!serviceAnimating&&!world.hasPendingChunks();
      const intervalTarget=parkedWorld?1000/(props.lighting?.night?30:12):1000/(smallDevice?30:60);
      if(now-last<intervalTarget-1)return;
      const interval=now-last,dt=Math.min(.1,Math.max(0,interval/1000));last=now;
      const wasDirty=dirty,start=performance.now();
      dirty=false;lastVisualState=visualState;
      try{draw(now,dt);}catch(error){console.error('WebGL aircraft rendering failed',error);contextLost=true;setAvailable(false);setLoading(false);return;}
      // Ignore initial shader construction, idle gaps and edits. Adjust only display resolution.
      if((spinning||worldDriven&&s.phase!=='OFF')&&previousActive&&!wasDirty&&!propsRef.current.fullResolution&&interval<250&&quality.observe(performance.now()-start,interval))resize();
      previousActive=true;
    };
    // Draw once on demand so view changes (mode, explode, drawers, camera) show even when the loop is paused.
    redrawRef.current = () => { resize(); dirty=true; };
    raf = requestAnimationFrame(loop);

    return () => {
      cancelAnimationFrame(raf);
      redrawRef.current = null;
      observer.disconnect();
      io.disconnect();
      canvas.removeEventListener('wheel', onWheel);
      canvas.removeEventListener('webglcontextlost',onContextLost);canvas.removeEventListener('webglcontextrestored',onContextRestored);
      pickRef.current = null;
      world.dispose();
      batch?.dispose();
      handle.dispose();
      reflection.dispose();
      outline.geometry.dispose();
      (outline.material as THREE.Material).dispose();
      floor.geometry.dispose();
      (floor.material as THREE.Material).dispose();
      grid.geometry.dispose();home.geometry.dispose();home.material.dispose();
      gridMat.dispose();
      contact.geometry.dispose();
      (contact.material as THREE.Material).dispose();
      footGeometry.dispose();for(const mesh of footShadows)mesh.material.dispose();
      bodyShadow.geometry.dispose();bodyShadow.material.dispose();bodyShadowTexture.dispose();
      rotorShadowGeometry.dispose();rotorShadowTexture.dispose();for(const mesh of rotorShadows)mesh.material.dispose();
      shadowTex.dispose();
      renderer.dispose();
    };
}

