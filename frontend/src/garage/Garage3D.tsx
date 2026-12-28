/**
 * WebGL (three.js) viewport for the Garage engineering workbench and Virtual Flight control.
 * Shows the same Penrose BloodlinkMw model and the same shared flight state in both pages.
 */
import { useEffect, useRef, useState } from 'react';
import type { KeyboardEvent, PointerEvent, ReactNode } from 'react';
import { closedAccess, type ServiceAccess, type CompartmentDisplay, type ViewMode } from './droneModelTypes';
import { clamp, type Assembly, type ModelOptions, type PartId } from './model';
import { acquireFlightTicker, flight, type FlightSim } from './flight';
import { HOME_CAMERA, type Camera } from './DroneViewport';
import type {VisualComponent,VisualEdits} from './visualEdits';
import './Garage3D.css';
import type {FrameMetrics} from './frameMetrics';
import {enterViewportFullscreen} from './viewportFullscreen';
import {LIGHTING_MODES,LIGHTING_MODE_LABEL,type AviationLightSettings,type LightingMode} from '../world/aviationLights';
import type {EnvironmentSettings,EnvironmentStats} from '../world/environment';
import type {EnvironmentQuality} from '../world/quality';
import {FLIGHT_HOME_CAMERA} from './orbitFraming';
import {daylightFactor} from '../world/weather';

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
  campusOverview?:boolean;
  onboardView?:'orbit'|'front'|'down'|'chase';
  onboardFov?:number;
  onboardAngle?:number;
  onResetView?:()=>void;
  onSceneTimeChange?:(hours:number)=>void;
  fullResolution?:boolean;
  lighting?:AviationLightSettings;
  /** Streaming geospatial world for Virtual Flight. Disabled in the engineering studio. */
  environment?:EnvironmentSettings;
  environmentQuality?:EnvironmentQuality;
  onEnvironmentQualityChange?:(quality:EnvironmentQuality)=>void;
  onWorldStats?:(stats:EnvironmentStats)=>void;
}

export function Garage3D(props: Garage3DProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const softwareCanvasRef=useRef<HTMLCanvasElement>(null);
  const softwarePickRef=useRef<((x:number,y:number)=>void)|null>(null);
  const softwareRedrawRef=useRef<(()=>void)|null>(null);
  const [softwareLoading,setSoftwareLoading]=useState(false);
  const [softwareFailed,setSoftwareFailed]=useState(false);
  const [rendererAttempt,setRendererAttempt]=useState(0);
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
      requestAnimationFrame(() => {redrawRef.current?.();softwareRedrawRef.current?.();});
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
    const frame = requestAnimationFrame(() => {redrawRef.current?.();softwareRedrawRef.current?.();});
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
  const [available, setAvailable] = useState(true);
  const [loading,setLoading]=useState(true);
  const [renderScale,setRenderScale]=useState(1);
  const [metrics,setMetrics]=useState<FrameMetrics>({firstFrameMs:null,fps:null,p95Ms:null});
  const [fullResolution,setFullResolution]=useState(false);
  const [lightMaster,setLightMaster]=useState(true);
  const [frontLight,setFrontLight]=useState(true);
  const [rearLight,setRearLight]=useState(true);
  const [leftLight,setLeftLight]=useState(true);
  const [rightLight,setRightLight]=useState(true);
  const [beaconLight,setBeaconLight]=useState(true);
  const [strobeLight,setStrobeLight]=useState(true);
  const [underLight,setUnderLight]=useState(true);
  const [lightBrightness,setLightBrightness]=useState(props.flightBound?100:75);
  const [nightMode,setNightMode]=useState(false);
  const [lightMode,setLightMode]=useState<LightingMode>('auto');
  const sceneNight=props.environment?daylightFactor(props.environment.timeHours)<.1:nightMode;
  const lightingSettings:AviationLightSettings={master:lightMaster,front:frontLight,rear:rearLight,left:leftLight,right:rightLight,beacon:beaconLight,strobe:strobeLight,underMotor:underLight,brightness:lightBrightness/100,mode:lightMode,night:sceneNight,beaconHz:1};
  propsRef.current={...props,fullResolution,lighting:lightingSettings};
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
    setLoading(true);setMetrics({firstFrameMs:null,fps:null,p95Ms:null});
    const startedAt=performance.now();
    let disposed=false,dispose:(()=>void)|undefined,timer:number|undefined;
    // The module is not fetched until after controls and the canvas shell have painted.
    const frame=requestAnimationFrame(()=>{timer=window.setTimeout(()=>{
      void import('./garageRenderer').then(({mountGarageRenderer})=>{
        if(!disposed)dispose=mountGarageRenderer(canvas,propsRef,pickRef,redrawRef,setAvailable,setLoading,setRenderScale,setMetrics,startedAt);
      }).catch(error=>{if(!disposed){console.error('Unable to load 3D renderer',error);setAvailable(false);setLoading(false);}});
    },0);});
    return()=>{disposed=true;cancelAnimationFrame(frame);clearTimeout(timer);dispose?.();};
  }, [props.simulation,rendererAttempt]);

  useEffect(()=>{
    if(available||!softwareCanvasRef.current)return;
    setSoftwareLoading(true);setSoftwareFailed(false);setRenderScale(1);
    let cancelled=false,dispose:(()=>void)|undefined;const canvas=softwareCanvasRef.current;
    void import('./softwareRenderer').then(({mountSoftwareRenderer})=>{if(!cancelled)dispose=mountSoftwareRenderer(canvas,propsRef,softwarePickRef,softwareRedrawRef,setSoftwareLoading,setSoftwareFailed,setMetrics);}).catch(error=>{if(!cancelled){console.error('Unable to load software preview',error);setSoftwareFailed(true);setSoftwareLoading(false);}});
    return()=>{cancelled=true;dispose?.();};
  },[available,props.simulation]);

  const retryWebGL=()=>{setLoading(true);setAvailable(true);setRendererAttempt(n=>n+1);};

  // Redraw at once when a view prop changes (mode, explode, camera, drawers, selection, flight pose).
  const viewKey = JSON.stringify([props.viewMode, props.cutaway, props.explode, props.section ?? -1, props.wireframe, props.isolate, props.hidden, props.parts ? 1 : 0, props.drawers ?? null, props.access??null, props.compartments ?? null, props.flightBound ?? false,props.campusOverview,props.onboardView,props.onboardFov,props.onboardAngle,lightMaster,frontLight,rearLight,leftLight,rightLight,beaconLight,strobeLight,underLight,lightBrightness,nightMode,lightMode,props.environment??null,props.environmentQuality??null]);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => { redrawRef.current?.();softwareRedrawRef.current?.(); }, [viewKey, props.camera.yaw, props.camera.pitch, props.camera.zoom, props.selected,props.selectedDetail,props.parts,props.visualEdits,fullResolution]);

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
    if (!d.moved) (available?pickRef:softwarePickRef).current?.(e.clientX, e.clientY);
  };
  const onPointerCancel = (e: PointerEvent<HTMLCanvasElement>) => {
    pointers.current.delete(e.pointerId);
    pinchDist.current = null;
    if (drag.current?.id === e.pointerId) drag.current = null;
  };
  const resetView=()=>{
    propsRef.current.setCamera({...(propsRef.current.flightBound?FLIGHT_HOME_CAMERA:HOME_CAMERA)});
    propsRef.current.onResetView?.();
  };
  const onKeyDown = (e: KeyboardEvent<HTMLCanvasElement>) => {
    // In the flight viewport arrows must reach the flight controller. Orbit is pointer-driven.
    if(props.flightControls&&e.key.startsWith('Arrow'))return;
    if(e.key==='0'){e.preventDefault();resetView();return;}
    if (!['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', '+', '=', '-', '0'].includes(e.key)) return;
    e.preventDefault();
    propsRef.current.setCamera((c) => {
      return {
        ...c,
        yaw: c.yaw + (e.key === 'ArrowLeft' ? 0.16 : e.key === 'ArrowRight' ? -0.16 : 0),
        pitch: clamp(c.pitch + (e.key === 'ArrowUp' ? 0.16 : e.key === 'ArrowDown' ? -0.16 : 0), -0.2, 1.5),
        zoom: clamp(c.zoom + (e.key === '+' || e.key === '=' ? 0.12 : e.key === '-' ? -0.12 : 0), 0.5, 2.6),
      };
    });
  };

  const utilityControls=<>
      <details className="garage-lighting-panel">
        <summary><span className="garage-lighting-indicator" aria-hidden="true">●</span> Lighting controls</summary>
        <div className="garage-lighting-actions">
          <label className="garage-light-toggle"><input type="checkbox" checked={lightMaster} onChange={e=>setLightMaster(e.target.checked)}/> Aircraft lights</label>
          <label className="garage-light-select">Lighting mode
            <select aria-label="Lighting mode" value={lightMode} disabled={!lightMaster} onChange={e=>setLightMode(e.target.value as LightingMode)}>
              {LIGHTING_MODES.map(mode=><option key={mode} value={mode}>{LIGHTING_MODE_LABEL[mode]}</option>)}
            </select>
          </label>
          <label className="garage-light-toggle"><input type="checkbox" checked={frontLight} onChange={e=>setFrontLight(e.target.checked)} disabled={!lightMaster}/> Forward position (white)</label>
          <label className="garage-light-toggle"><input type="checkbox" checked={rearLight} onChange={e=>setRearLight(e.target.checked)} disabled={!lightMaster}/> Rear position (white)</label>
          <label className="garage-light-toggle"><input type="checkbox" checked={leftLight} onChange={e=>setLeftLight(e.target.checked)} disabled={!lightMaster}/> Left navigation (red)</label>
          <label className="garage-light-toggle"><input type="checkbox" checked={rightLight} onChange={e=>setRightLight(e.target.checked)} disabled={!lightMaster}/> Right navigation (green)</label>
          <label className="garage-light-toggle"><input type="checkbox" checked={beaconLight} onChange={e=>setBeaconLight(e.target.checked)} disabled={!lightMaster}/> Anti-collision beacon (red flash)</label>
          <label className="garage-light-toggle"><input type="checkbox" checked={strobeLight} onChange={e=>setStrobeLight(e.target.checked)} disabled={!lightMaster}/> Strobe (white double-flash)</label>
          <label className="garage-light-toggle"><input type="checkbox" checked={underLight} onChange={e=>setUnderLight(e.target.checked)} disabled={!lightMaster}/> Under-motor lights</label>
          <label className="garage-light-range">LED brightness <output>{lightBrightness}%</output>
            <input aria-label="Aircraft LED brightness" type="range" min="10" max="100" step="5" value={lightBrightness} onChange={e=>setLightBrightness(Number(e.target.value))}/>
          </label>
          <div className="garage-light-presets">
            <button type="button" aria-pressed={!sceneNight} onClick={()=>{setNightMode(false);props.onSceneTimeChange?.(12);}}>Day scene</button>
            <button type="button" aria-pressed={sceneNight} onClick={()=>{setNightMode(true);props.onSceneTimeChange?.(1);}}>Night scene</button>
          </div>
          <small>Lights sit on the arms beside each motor; under-motor lamps face down. Beacon and strobe use separate timed flashes.</small>
        </div>
      </details>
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
      {available&&!loading&&<button className="garage-render-quality" type="button" aria-pressed={fullResolution} onClick={()=>setFullResolution(v=>!v)} title="Switch between automatic render resolution and full canvas resolution">Graphics: {fullResolution?'Full resolution':`Auto · ${Math.round(renderScale*100)}%`}</button>}
      <details className="garage-performance"><summary>Performance</summary><div>3D first render: {available&&metrics.firstFrameMs!==null?metrics.firstFrameMs+' ms':loading?'Loading…':'Unavailable'}<br/>Rendered FPS: {available?(metrics.fps??'Idle / sampling'):'Unavailable'}<br/>95th percentile frame interval: {available&&metrics.p95Ms!==null?metrics.p95Ms+' ms':'—'}<br/>Render submissions, not display/GPU timing.</div></details>
  </>;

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
        key={rendererAttempt}
        ref={canvasRef}
        style={{visibility:available?'visible':'hidden'}}
        aria-hidden={!available}
        tabIndex={available?0:-1}
        aria-label={props.flightControls?"Interactive 3D aircraft. Drag to orbit, pinch or focused scroll to zoom. Arrow keys fly the aircraft; zero resets the camera.":"Interactive 3D aircraft. Drag to orbit, pinch or focused scroll to zoom, click a component to select it. Arrow keys rotate, zero resets the camera."}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerCancel}
        onLostPointerCapture={() => { drag.current = null; pointers.current.clear(); pinchDist.current = null; }}
        onKeyDown={onKeyDown}
      />
      {loading&&available&&<div className="garage-canvas-fallback" role="status">Loading 3D aircraft… Flight controls are available below.</div>}
      {!available&&<canvas ref={softwareCanvasRef} tabIndex={0} aria-label="Interactive software-rendered 3D aircraft. Drag to orbit, pinch to zoom, click a component." onPointerDown={onPointerDown} onPointerMove={onPointerMove} onPointerUp={onPointerUp} onPointerCancel={onPointerCancel} onLostPointerCapture={()=>{drag.current=null;pointers.current.clear();pinchDist.current=null;}} onKeyDown={onKeyDown}/>}
      {!available&&softwareLoading&&<div className="garage-canvas-fallback" role="status">Preparing the original aircraft in compatibility mode…</div>}
      {!available&&softwareFailed&&<div className="garage-canvas-fallback" role="alert">3D graphics could not be initialized. Try the graphics retry button or a WebGL-capable browser.</div>}
      {!available&&<div className="garage-compatibility-note" role="status"><span>Software 3D · original aircraft{props.flightBound?' · mapped terrain · reduced effects / external orbit only':''}</span><button type="button" onClick={retryWebGL}>Retry WebGL</button></div>}
      {!props.flightControls&&<div className="garage-scene-label"><span>Penrose BloodlinkMw</span><small>3D ENGINEERING MODEL · SIMULATION ONLY</small></div>}
      <div className="garage-scene-hint">Drag to orbit · Scroll or pinch to zoom · Click a part</div>
      {!props.flightControls&&utilityControls}
      {props.flightControls&&<button type="button" className="garage-reset-view" onClick={resetView} title="Restore the external camera without resetting flight">Reset view</button>}
      <button ref={fullscreenButton} type="button" className="garage3d-fullscreen-button" aria-label={expanded?'Exit fullscreen':'Expand viewport to fullscreen'} aria-pressed={expanded} title={expanded?'Exit fullscreen (Esc)':'Expand viewport to fullscreen'} onClick={()=>void toggleFullscreen()}>
        <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d={expanded?'M9 3v6H3 M15 3v6h6 M9 21v-6H3 M15 21v-6h6':'M9 3H3v6 M15 3h6v6 M3 15v6h6 M21 15v6h-6'}/>
        </svg>
        <span>{expanded?'Exit fullscreen':'Fullscreen'}</span>
      </button>
      </div>
      {props.flightControls&&<section className="garage-flight-dock" aria-label="Flight controller">{props.flightControls}
        <details className="garage-viewport-options"><summary>Aircraft view &amp; service settings</summary><div className="garage-viewport-utilities">{utilityControls}</div></details>
      </section>}
    </div>
  );
}


