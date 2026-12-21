/**
 * WebGL (three.js) viewport for the Garage engineering workbench and Virtual Flight control.
 * Shows the same Penrose BloodlinkMw model and the same shared flight state in both pages.
 */
import { useEffect, useRef, useState } from 'react';
import type { KeyboardEvent, PointerEvent, ReactNode } from 'react';
import * as THREE from 'three';
import {batchRigidMeshes} from './renderBatch';
import { buildDrone, GROUND_Y, closedAccess, type ServiceAccess, type CompartmentDisplay, type DroneHandle, type ViewMode } from './drone3d';
import { clamp, type Assembly, type ModelOptions, type PartId } from './model';
import { acquireFlightTicker, flight, PHASE_LABEL, type FlightSim } from './flight';
import { HOME_CAMERA, type Camera } from './DroneViewport';
import type {VisualComponent,VisualEdits} from './visualEdits';
import './Garage3D.css';
import {MODEL_YAW} from './flightDynamics';
import {flightPresentation} from './flightPresentation';
import {enterViewportFullscreen} from './viewportFullscreen';

export interface Garage3DProps extends ModelOptions {
  parts?: Assembly;
  visualEdits?:VisualEdits;
  onComponents?:(items:readonly VisualComponent[])=>void;
  selectedDetail?:string|null;
  onSelectDetail?:(id:string,part:PartId)=>void;
  camera: Camera;
  setCamera: (c: Camera | ((c: Camera) => Camera)) => void;
  selected: PartId | null;
  onSelect: (id: PartId) => void;
  wireframe: boolean;
  viewMode?: ViewMode;
  section?: number;
  drawers?: { C1: boolean; C2: boolean };
  onDrawersChange?:(drawers:{C1:boolean;C2:boolean})=>void;
  access?:ServiceAccess;
  onAccessChange?:(access:ServiceAccess)=>void;
  serviceLocked?:boolean;
  onServiceClosedChange?:(closed:boolean)=>void;
  compartments?: { C1?: CompartmentDisplay; C2?: CompartmentDisplay };
  /** Apply the shared virtual flight pose (altitude, attitude, position) and rotor animation to the model. */
  flightBound?: boolean;
  /** Isolated training store. Default remains the shared Garage flight store. */
  simulation?:FlightSim;
  flightControls?:ReactNode;
  onboardView?:'orbit'|'front'|'down';
  onboardFov?:number;
  onboardAngle?:number;
}

const DEG = Math.PI / 180;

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

export function Garage3D(props: Garage3DProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const viewportRef = useRef<HTMLDivElement>(null);
  const fullscreenButton = useRef<HTMLButtonElement>(null);
  const [nativeFullscreen, setNativeFullscreen] = useState(false);
  const [expandedFallback, setExpandedFallback] = useState(false);
  const fullscreenBusy = useRef(false);
  const mounted = useRef(false);
  const expanded = nativeFullscreen || expandedFallback;

  useEffect(() => {
    mounted.current = true;
    const sync = () => {
      setNativeFullscreen(document.fullscreenElement === viewportRef.current);
      requestAnimationFrame(() => redrawRef.current?.());
    };
    document.addEventListener('fullscreenchange', sync);
    return () => {
      mounted.current = false;
      document.removeEventListener('fullscreenchange', sync);
    };
  }, []);

  useEffect(() => {
    if (!expandedFallback) return;
    const oldOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const exit = (event: globalThis.KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        setExpandedFallback(false);
        fullscreenButton.current?.focus({preventScroll:true});
      }
    };
    document.addEventListener('keydown', exit);
    return () => {
      document.removeEventListener('keydown', exit);
      document.body.style.overflow = oldOverflow;
    };
  }, [expandedFallback]);

  useEffect(() => {
    const frame = requestAnimationFrame(() => redrawRef.current?.());
    return () => cancelAnimationFrame(frame);
  }, [expanded]);

  const toggleFullscreen = async () => {
    const viewport = viewportRef.current;
    if (!viewport || fullscreenBusy.current) return;
    if (expandedFallback) { setExpandedFallback(false); return; }
    fullscreenBusy.current = true;
    try {
      if (document.fullscreenElement === viewport) {
        try { await document.exitFullscreen(); } catch { /* Keep the active native state; browser Escape remains available. */ }
      } else {
        const result = await enterViewportFullscreen(viewport, document);
        if (result==='fallback' && mounted.current) setExpandedFallback(true);
      }
    } finally {
      fullscreenBusy.current = false;
    }
  };
  const propsRef = useRef(props);
  propsRef.current = props;
  const [available, setAvailable] = useState(true);
  const [loading,setLoading]=useState(true);
  const pointers = useRef(new Map<number, { x: number; y: number }>());
  const drag = useRef<{ id: number; sx: number; sy: number; lx: number; ly: number; moved: boolean } | null>(null);
  const pinchDist = useRef<number | null>(null);
  const pickRef = useRef<((clientX: number, clientY: number) => void) | null>(null);
  const redrawRef = useRef<(() => void) | null>(null);

  // Simulation time belongs to the shared store, not to the WebGL renderer.
  // In a browser without WebGL the same controls and diagnostics must still run.
  useEffect(() => acquireFlightTicker(props.simulation??flight), [props.simulation]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    setLoading(true);
    const initialize=()=>{
    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' });
    } catch {
      setAvailable(false);setLoading(false);
      return;
    }
    setAvailable(true);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1));
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.05;
    renderer.shadowMap.enabled = false;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.localClippingEnabled = true;

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0x16212f);
    scene.fog = new THREE.Fog(0x16212f, 70, 800);


    const cam = new THREE.PerspectiveCamera(34, 1.6, 0.03, 1000);

    // ---------- lighting: key with shadows, cool fill, rim and hemisphere ----------
    scene.add(new THREE.HemisphereLight(0xbfd6f2, 0x27313f, 0.95));
    const key = new THREE.DirectionalLight(0xffffff, 2.5);
    key.position.set(7, 12, 8);
    key.castShadow = false;
    const mapSize = 512;
    key.shadow.mapSize.set(mapSize, mapSize);
    key.shadow.camera.left = -6; key.shadow.camera.right = 6;
    key.shadow.camera.top = 6; key.shadow.camera.bottom = -6;
    key.shadow.camera.near = 1; key.shadow.camera.far = 40;
    key.shadow.bias = -0.0004;
    key.shadow.normalBias = 0.025;
    key.shadow.radius = 3;
    scene.add(key);
    const fill = new THREE.DirectionalLight(0x8fb6e6, 0.65);
    fill.position.set(-8, 5, -4);
    scene.add(fill);
    const rim = new THREE.DirectionalLight(0xd8e6ff, 0.8);
    rim.position.set(-4, 7, -10);
    scene.add(rim);

    // ---------- studio floor, grid and contact shadow ----------
    const floor = new THREE.Mesh(
      new THREE.CircleGeometry(42, 64),
      new THREE.MeshStandardMaterial({ color: 0x1f2b3a, roughness: 0.94, metalness: 0.02 }),
    );
    floor.rotation.x = -Math.PI / 2;
    floor.position.y = GROUND_Y;
    floor.receiveShadow = true;
    floor.name = 'Garage floor';
    scene.add(floor);
    const grid = new THREE.GridHelper(80, 80, 0x4c6584, 0x2d3f55);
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

    // ---------- drone model ----------
    const handle: DroneHandle = buildDrone();
    scene.add(handle.root);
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
    let width = 0, height = 0;
    const resize = () => {
      const rect = canvas.getBoundingClientRect();
      const w = Math.max(1, Math.round(rect.width)), h = Math.max(1, Math.round(rect.height));
      if (w === width && h === height) return;
      width = w; height = h; dirty = true;
      renderer.setSize(w, h, false);
      cam.aspect = w / h;
      cam.updateProjectionMatrix();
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
    const tmpBox = new THREE.Box3();

    const draw = (now: number, dt: number) => {
      const p = propsRef.current;

      // camera from orbit props
      const c = p.camera;
      const aspect = width / height;
      const fit = clamp(1.5 / Math.max(0.55, aspect), 1, 2.3);
      const dist = (13.2 * fit) / clamp(c.zoom, 0.45, 2.6);
      const s=sim.getState();
      const pose=flightPresentation(s.xM,s.zM,s.altitudeM);
      const cx=p.flightBound?pose.cameraX:0,cz=p.flightBound?pose.cameraZ:0;
      const ty = -0.08+(p.flightBound?pose.cameraY:0);
      cam.position.set(
        cx+Math.cos(c.pitch) * Math.sin(c.yaw) * dist,
        ty + Math.sin(c.pitch) * dist,
        cz+Math.cos(c.pitch) * Math.cos(c.yaw) * dist,
      );
      cam.up.set(0,1,0);cam.lookAt(cx, ty, cz);

      // viewing mode and visibility
      const mode: ViewMode = p.viewMode ?? (p.cutaway ? 'section' : p.explode > 0 ? 'exploded' : 'standard');
      const section = clamp(p.section ?? 0.35, 0, 1);
      // Restore the individual meshes before any editing, service motion or section changes.
      const structureChanged=applied.mode!==mode||applied.section!==section||applied.hidden!==p.hidden.join(',')||applied.isolate!==(p.isolate??(mode==='component'?p.selected:null))||applied.parts!==p.parts||applied.visualEdits!==p.visualEdits||applied.explode!==p.explode||applied.wireframe!==p.wireframe;
      const serviceRequested=Object.values(p.drawers??{}).some(Boolean)||Object.values(p.access??{}).some(Boolean);
      const batchAllowed=mode==='standard'&&!p.wireframe&&p.explode===0&&!p.selected&&!p.selectedDetail&&!serviceRequested;
      if(structureChanged||!batchAllowed){batch?.dispose();batch=undefined;batchKey='';}
      if(structureChanged)boundsDirty=true;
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
      serviceAnimating=handle.update(dt);
      if(batchAllowed&&handle.isServiceClosed()&&!serviceAnimating&&!batchKey){
        batch=batchRigidMeshes(handle.root,handle.rotorUnits);batchKey='ready';
      }
      const serviceClosed=handle.isServiceClosed();if(serviceClosed!==lastServiceClosed){lastServiceClosed=serviceClosed;p.onServiceClosedChange?.(serviceClosed);}

      // shared flight state: rotors always follow the store; pose only in Flight Control
      
      handle.spinRotors(s.motors.map((m) => m.rpm), s.motors.map((m) => m.dir), dt);
      let altitudeM = 0;
      if (p.flightBound) {
        altitudeM = s.altitudeM;
        handle.root.position.set(pose.x,pose.y,pose.z);
        handle.root.rotation.set(s.pitchDeg * DEG, -s.headingDeg * DEG, s.rollDeg * DEG, 'YXZ');
        handle.root.quaternion.multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0,1,0),MODEL_YAW));
      } else {
        handle.root.position.set(0, 0, 0);
        handle.root.rotation.set(0, 0, 0);
      }
      
      handle.setFlightLights(sim.navLights&&s.armed,sim.beaconEnabled&&s.armed&&(s.simTimeSec*sim.flashHz)%1<.25);
      if(p.flightBound){
        // Keep the skid envelope above the floor even when banked.
        // Cache skid bounds in aircraft coordinates; transform only eight corners per frame.
        if(boundsDirty){
          handle.root.updateMatrixWorld(true);inverse.copy(handle.root.matrixWorld).invert();landingLocal.makeEmpty();
          handle.partGroups.landing.traverse(obj=>{
            if(!(obj instanceof THREE.Mesh))return;
            if(!obj.geometry.boundingBox)obj.geometry.computeBoundingBox();
            if(obj.geometry.boundingBox)landingLocal.union(landingBox.copy(obj.geometry.boundingBox).applyMatrix4(inverse.clone().multiply(obj.matrixWorld)));
          });boundsDirty=false;
        }
        if(!landingLocal.isEmpty()){
          handle.root.updateMatrix();let minY=Infinity;
          for(const x of [landingLocal.min.x,landingLocal.max.x])for(const y of [landingLocal.min.y,landingLocal.max.y])for(const z of [landingLocal.min.z,landingLocal.max.z])minY=Math.min(minY,corner.set(x,y,z).applyMatrix4(handle.root.matrix).y);
          if(minY<GROUND_Y)handle.root.position.y+=GROUND_Y-minY;
        }
        floor.position.x=pose.x;floor.position.z=pose.z;grid.position.x=Math.round(pose.x/2)*2;grid.position.z=Math.round(pose.z/2)*2;
        key.position.set(pose.x+7,pose.y+12,pose.z+8);key.target.position.set(pose.x,pose.y,pose.z);
        if(!key.target.parent)scene.add(key.target);
      }
      contact.position.set(handle.root.position.x, GROUND_Y + 0.008, handle.root.position.z);
      const spread = 1 + altitudeM * 0.018;
      contact.scale.set(8.6 * spread, 6.2 * spread, 1);
      (contact.material as THREE.MeshBasicMaterial).opacity = 1 / (1 + altitudeM * 0.22);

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
        tmpBox.setFromObject(target);
        if (!tmpBox.isEmpty()) {
          outline.visible = true;
          outline.setFromObject(target);
          outline.material.depthTest = false;
        } else {
          outline.visible = false;
        }
      } else {
        outline.visible = false;
      }

      const view=p.onboardView;
      const fov=view&&view!=='orbit'?p.onboardFov??70:34;if(cam.fov!==fov){cam.fov=fov;cam.updateProjectionMatrix();}
      if(p.flightBound&&view&&view!=='orbit'){
        const lens=handle.cameraLenses[view==='front'?0:1];
        if(lens&&visibleChain(lens)){
          const origin=lens.getWorldPosition(new THREE.Vector3());
          const local=view==='front'?new THREE.Vector3(-1,0,0):new THREE.Vector3(0,-1,0);
          const angle=(p.onboardAngle??0)*DEG;
          local.applyAxisAngle(new THREE.Vector3(0,0,1),angle).applyQuaternion(handle.root.quaternion);
          cam.position.copy(origin).addScaledVector(local,.075);
          cam.up.set(0,view==='front'?1:0,view==='front'?0:1).applyQuaternion(handle.root.quaternion);
          cam.lookAt(cam.position.clone().add(local));
        }
      }else cam.up.set(0,1,0);
      renderer.render(scene, cam);
      if(firstDraw){firstDraw=false;setLoading(false);}
    };
    const loop = (now: number) => {
      raf = requestAnimationFrame(loop);
      if(document.hidden||!inView){last=now;return;}
      const s=sim.getState();
      const visualState=[s.phase,s.armed,s.altitudeM,s.xM,s.zM,s.headingDeg,s.pitchDeg,s.rollDeg,s.batteryPct.toFixed(0),sim.navLights,sim.beaconEnabled,sim.flashHz,(s.simTimeSec*sim.flashHz)%1<.25&&s.armed&&sim.beaconEnabled].join('|');
      if(!dirty&&!serviceAnimating&&!s.motors.some(m=>m.rpm>0)&&visualState===lastVisualState)return;
      if(now-last<1000/30-1)return;
      const dt=Math.min(.1,Math.max(0,(now-last)/1000));last=now;
      dirty=false;lastVisualState=visualState;draw(now,dt);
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
      pickRef.current = null;
      batch?.dispose();
      handle.dispose();
      outline.geometry.dispose();
      (outline.material as THREE.Material).dispose();
      floor.geometry.dispose();
      (floor.material as THREE.Material).dispose();
      grid.geometry.dispose();home.geometry.dispose();home.material.dispose();
      gridMat.dispose();
      contact.geometry.dispose();
      (contact.material as THREE.Material).dispose();
      shadowTex.dispose();
      renderer.dispose();
    };
    };
    // Let the page and controls paint before starting the expensive model construction.
    let dispose:(()=>void)|undefined,timer:number|undefined;
    const frame=requestAnimationFrame(()=>{timer=window.setTimeout(()=>{dispose=initialize();},0);});
    return()=>{cancelAnimationFrame(frame);clearTimeout(timer);dispose?.();};
  }, [props.simulation]);

  // Redraw at once when a view prop changes (mode, explode, camera, drawers, selection, flight pose).
  const viewKey = JSON.stringify([props.viewMode, props.cutaway, props.explode, props.section ?? -1, props.wireframe, props.isolate, props.hidden, props.parts ? 1 : 0, props.drawers ?? null, props.access??null, props.compartments ?? null, props.flightBound ?? false,props.onboardView,props.onboardFov,props.onboardAngle]);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => { redrawRef.current?.(); }, [viewKey, props.camera.yaw, props.camera.pitch, props.camera.zoom, props.selected,props.selectedDetail,props.parts,props.visualEdits]);

  // ---------- pointer / touch / keyboard handlers ----------
  const onPointerDown = (e: PointerEvent<HTMLCanvasElement>) => {
    if (e.button !== 0 && e.pointerType === 'mouse') return;
    e.currentTarget.focus({ preventScroll: true });
    e.currentTarget.setPointerCapture(e.pointerId);
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pointers.current.size === 2) {
      const [a, b] = [...pointers.current.values()];
      pinchDist.current = Math.hypot(a.x - b.x, a.y - b.y);
      drag.current = null;
    } else if (pointers.current.size === 1) {
      drag.current = { id: e.pointerId, sx: e.clientX, sy: e.clientY, lx: e.clientX, ly: e.clientY, moved: false };
    }
  };
  const onPointerMove = (e: PointerEvent<HTMLCanvasElement>) => {
    if (!pointers.current.has(e.pointerId)) return;
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pointers.current.size === 2) {
      const [a, b] = [...pointers.current.values()];
      const dist = Math.hypot(a.x - b.x, a.y - b.y);
      if (pinchDist.current && dist > 0) {
        const factor = dist / pinchDist.current;
        propsRef.current.setCamera((c) => ({ ...c, zoom: clamp(c.zoom * factor, 0.5, 2.6) }));
      }
      pinchDist.current = dist;
      return;
    }
    const d = drag.current;
    if (!d || d.id !== e.pointerId) return;
    const dx = e.clientX - d.lx, dy = e.clientY - d.ly;
    if (!d.moved && Math.hypot(e.clientX - d.sx, e.clientY - d.sy) > 4) d.moved = true;
    if (d.moved) {
      propsRef.current.setCamera((c) => ({ ...c, yaw: c.yaw + dx * 0.011, pitch: clamp(c.pitch + dy * 0.011, -0.2, 1.5) }));
      d.lx = e.clientX; d.ly = e.clientY;
    }
  };
  const onPointerUp = (e: PointerEvent<HTMLCanvasElement>) => {
    pointers.current.delete(e.pointerId);
    if (pointers.current.size < 2) pinchDist.current = null;
    const d = drag.current;
    if (!d || d.id !== e.pointerId) return;
    drag.current = null;
    if (!d.moved) pickRef.current?.(e.clientX, e.clientY);
  };
  const onPointerCancel = (e: PointerEvent<HTMLCanvasElement>) => {
    pointers.current.delete(e.pointerId);
    pinchDist.current = null;
    if (drag.current?.id === e.pointerId) drag.current = null;
  };
  const onKeyDown = (e: KeyboardEvent<HTMLCanvasElement>) => {
    if (!['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', '+', '=', '-', '0'].includes(e.key)) return;
    e.preventDefault();
    propsRef.current.setCamera((c) => {
      if (e.key === '0') return { ...HOME_CAMERA };
      return {
        ...c,
        yaw: c.yaw + (e.key === 'ArrowLeft' ? 0.16 : e.key === 'ArrowRight' ? -0.16 : 0),
        pitch: clamp(c.pitch + (e.key === 'ArrowUp' ? 0.16 : e.key === 'ArrowDown' ? -0.16 : 0), -0.2, 1.5),
        zoom: clamp(c.zoom + (e.key === '+' || e.key === '=' ? 0.12 : e.key === '-' ? -0.12 : 0), 0.5, 2.6),
      };
    });
  };

  return (
    <div ref={viewportRef} className={`garage3d-shell${props.flightControls?' garage3d-with-controls':''}${expandedFallback?' garage3d-expanded-fallback':''}`} onKeyDown={event=>{
      if(expanded&&event.key==='Tab'){
        const nodes=[...event.currentTarget.querySelectorAll<HTMLElement>('canvas[tabindex],button:not(:disabled),input:not(:disabled),select:not(:disabled),summary')].filter(n=>n.getClientRects().length>0);
        if(!nodes.length)return;const i=nodes.indexOf(document.activeElement as HTMLElement);
        event.preventDefault();nodes[(i+(event.shiftKey?-1:1)+nodes.length)%nodes.length].focus({preventScroll:true});
      }
    }}>
      <div className="garage-canvas-wrap garage3d-wrap">
      <canvas
        ref={canvasRef}
        tabIndex={0}
        aria-label="Interactive 3D Penrose BloodlinkMw drone. Drag to rotate, pinch or scroll to zoom, click a component to select it. Arrow keys rotate, plus and minus zoom, zero resets the view."
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerCancel}
        onLostPointerCapture={() => { drag.current = null; pointers.current.clear(); pinchDist.current = null; }}
        onKeyDown={onKeyDown}
      />
      {loading&&available&&<div className="garage-canvas-fallback" role="status">Loading 3D aircraft… Flight controls are available below.</div>}
      {!available && <div className="garage-canvas-fallback">3D WebGL view unavailable in this browser. The simulation controls and telemetry remain available; onboard views require WebGL.</div>}
      <div className="garage-scene-label"><span>Penrose BloodlinkMw</span><small>3D ENGINEERING MODEL · SIMULATION ONLY</small></div>
      <div className="garage-scene-hint">Drag to orbit · Scroll or pinch to zoom · Click a part</div>
      <div className="garage-body-orientation" aria-label="Aircraft body orientation"><svg width="102" height="75" viewBox="0 0 110 80" role="img" aria-label="Front at top, rear at bottom, payload side left"><path d="M55 17V63M19 40H91" stroke="currentColor" strokeWidth="1.5"/><path d="M55 17l-4 7h8z" fill="#42d589"/><rect x="45" y="32" width="20" height="16" rx="3" fill="none" stroke="currentColor"/><rect x="40" y="34" width="5" height="5" fill="#dba64d"/><rect x="40" y="41" width="5" height="5" fill="#dba64d"/><g fill="currentColor" fontSize="9" textAnchor="middle"><text x="55" y="11">FRONT</text><text x="55" y="75">REAR</text><text x="16" y="35">LEFT</text><text x="92" y="35">RIGHT</text></g></svg><small>Body axes · C1/C2 left</small></div>
      {props.onAccessChange&&props.onDrawersChange&&<div className="garage-service-controls" aria-label="Service access controls">
        <details><summary>Service access</summary><div className="garage-service-actions">
          <button disabled={props.serviceLocked} aria-pressed={!!props.access?.avionics} onClick={()=>props.onAccessChange?.({...closedAccess(),...props.access,avionics:!props.access?.avionics,battery:false})}>{props.access?.avionics?'Close avionics roof':'Open avionics roof'}</button>
          <button disabled={props.serviceLocked||!props.access?.avionics} aria-pressed={!!props.access?.battery} onClick={()=>props.onAccessChange?.({...closedAccess(),...props.access,battery:!props.access?.battery})}>{props.access?.battery?'Close battery case':'Open battery case'}</button>
          <button disabled={props.serviceLocked} aria-pressed={!!props.access?.esc} onClick={()=>props.onAccessChange?.({...closedAccess(),...props.access,esc:!props.access?.esc})}>{props.access?.esc?'Close ESC / arm covers':'Open ESC / arm covers'}</button>
          {(['C1','C2'] as const).map(code=><div className="garage-service-pair" key={code}>
            <button disabled={props.serviceLocked} aria-pressed={!!props.drawers?.[code]} onClick={()=>{props.onDrawersChange?.({...{C1:false,C2:false},...props.drawers,[code]:!props.drawers?.[code]});if(props.drawers?.[code])props.onAccessChange?.({...closedAccess(),...props.access,[code+'Lid']:false});}}>{props.drawers?.[code]?'Close':'Open'} {code} drawer</button>
            <button disabled={props.serviceLocked||!props.drawers?.[code]} aria-pressed={!!props.access?.[code==='C1'?'C1Lid':'C2Lid']} onClick={()=>{const key=code==='C1'?'C1Lid':'C2Lid';props.onAccessChange?.({...closedAccess(),...props.access,[key]:!props.access?.[key]});}}>{props.access?.[code==='C1'?'C1Lid':'C2Lid']?'Close':'Open'} {code} lid</button>
          </div>)}
          <button disabled={props.serviceLocked} onClick={()=>{props.onAccessChange?.(closedAccess());props.onDrawersChange?.({C1:false,C2:false});}}>Close all</button>
          {props.serviceLocked&&<small>Service access requires stopped motors.</small>}
        </div></details>
      </div>}
      <button ref={fullscreenButton} type="button" className="garage3d-fullscreen-button" aria-label={expanded?'Exit fullscreen':'Expand viewport to fullscreen'} aria-pressed={expanded} title={expanded?'Exit fullscreen (Esc)':'Expand viewport to fullscreen'} onClick={()=>void toggleFullscreen()}>
        <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d={expanded?'M9 3v6H3 M15 3v6h6 M9 21v-6H3 M15 21v-6h6':'M9 3H3v6 M15 3h6v6 M3 15v6h6 M21 15v6h-6'}/>
        </svg>
        <span>{expanded?'Exit fullscreen':'Fullscreen'}</span>
      </button>
      </div>
      {props.flightControls&&<section className="garage-flight-dock" aria-label="Flight controller">{props.flightControls}</section>}
    </div>
  );
}

