import {useEffect,useMemo,useRef,useState} from 'react';
import {Garage3D} from './Garage3D';
import {HOME_CAMERA,VIEWS} from './DroneViewport';
import {closedAccess,type ServiceAccess} from './drone3d';
import {PARTS,standard,type Assembly,type PartId} from './model';
import {FlightSim,type FlightInputs} from './flight';
import {patchVisual,visualDefault,type VisualComponent,type VisualEdits} from './visualEdits';
import {checkAssembly,installedComponent,emptyEvidence,updateEvidence,workshops} from './academyWorkshop';
import './AcademyWorkshop.css';

const neutral:FlightInputs={forward:0,strafe:0,collective:0,yaw:0};
const controls=[['Forward','forward',1],['Back','forward',-1],['Left','strafe',-1],['Right','strafe',1],['Climb','collective',1],['Descend','collective',-1],['Yaw left','yaw',-1],['Yaw right','yaw',1]] as const;
export function AcademyWorkshop({moduleId,sourceParts,sourceEdits,passed,onPass}:{moduleId:number;sourceParts:Assembly;sourceEdits:VisualEdits;passed:boolean;onPass:()=>void}){
 const [sim]=useState(()=>new FlightSim()),[snap,setSnap]=useState(()=>sim.snapshot());
 const [parts,setParts]=useState(()=>structuredClone(sourceParts)),[edits,setEdits]=useState(()=>structuredClone(sourceEdits));
 const [components,setComponents]=useState<readonly VisualComponent[]>([]);
 const [camera,setCamera]=useState(HOME_CAMERA),[group,setGroup]=useState<PartId>('frame'),[selected,setSelected]=useState<string|null>(null),[search,setSearch]=useState('');
 const [access,setAccess]=useState(closedAccess),[drawers,setDrawers]=useState({C1:false,C2:false}),[closed,setClosed]=useState(false);
 const [explode,setExplode]=useState(0),[internal,setInternal]=useState(false),[wireframe,setWireframe]=useState(false);
 const [tab,setTab]=useState<'assembly'|'wiring'|'flight'>('assembly');
 const [message,setMessage]=useState('Select a component to inspect, remove, restore or modify it.');
 const [tested,setTested]=useState(false),[inspection,setInspection]=useState(false),[removed,setRemoved]=useState<string|null>(null),[restored,setRestored]=useState(false);
 const [wireId,setWireId]=useState(''),[destination,setDestination]=useState(''),[disconnected,setDisconnected]=useState<string|null>(null),[wired,setWired]=useState(false);
 const [safetyBlocked,setSafetyBlocked]=useState(false),[motorStarted,setMotorStarted]=useState(false);
 const [evidence,setEvidence]=useState(emptyEvidence);
 const held=useRef<Partial<FlightInputs>>({});
 const stopped=snap.phase==='OFF';
 const serviceClosed=closed&&!Object.values(access).some(Boolean)&&!Object.values(drawers).some(Boolean);
 const check=useMemo(()=>checkAssembly(components,parts,edits,serviceClosed),[components,parts,edits,serviceClosed]);
 const ready=check.ready&&explode===0&&!internal&&!wireframe;
 const gate=ready&&tested;
 const selectedComponent=components.find(c=>c.id===selected);
 const selectedEdit=selectedComponent?edits[selectedComponent.id]??visualDefault():null;
 const links=useMemo(()=>components.filter(c=>c.kind==='connection'&&!c.protects&&c.fromId&&c.toId),[components]);
 const link=links.find(c=>c.id===wireId);
 const label=(id:string|undefined)=>components.find(c=>c.id===id)?.label??id??'Unknown';
 const options=useMemo(()=>{if(!link)return [];const alternatives=links.filter(c=>c.toId!==link.toId&&c.toId!==link.fromId).map(c=>c.toId!);return [...new Set([link.toId!,...alternatives])].slice(0,4).sort()},[link,links]);
 const lesson=workshops[moduleId-1];
 const flightComplete=evidence.airborne&&evidence.hover&&evidence.distance&&evidence.landed&&(moduleId!==10||evidence.turned)&&stopped;
 const eligible=lesson.kind==='assembly'?restored&&inspection:lesson.kind==='wiring'?wired&&tested&&ready:lesson.kind==='safety'?safetyBlocked&&tested&&ready:lesson.kind==='motor'?restored&&inspection&&motorStarted&&stopped:flightComplete;
 function release(){held.current={};sim.releaseInputs();}
 useEffect(()=>{const t=window.setInterval(()=>{const s=sim.snapshot();setSnap(s);setEvidence(old=>updateEvidence(old,s));if(s.phase==='READY'&&s.motors.every(m=>m.rpm>1000))setMotorStarted(true)},100);
  const blur=()=>{release();if(sim.getState().phase==='FLYING')sim.hover();};
  const hidden=()=>{if(document.hidden)blur()};
  window.addEventListener('blur',blur);document.addEventListener('visibilitychange',hidden);
  return()=>{clearInterval(t);window.removeEventListener('blur',blur);document.removeEventListener('visibilitychange',hidden);release();sim.reset()};
 },[sim]);
 useEffect(()=>{setTested(false)},[parts,edits,serviceClosed,explode,internal,wireframe]);
 useEffect(()=>{sim.reset();release();setSnap(sim.snapshot());setEvidence(emptyEvidence());setMotorStarted(false);setInspection(false);setRemoved(null);setRestored(false);setDisconnected(null);setWired(false);setSafetyBlocked(false);setTested(false);setMessage(workshops[moduleId-1].task);setTab(workshops[moduleId-1].kind==='wiring'?'wiring':workshops[moduleId-1].kind==='flight'?'flight':'assembly');},[moduleId,sim]);
 useEffect(()=>{if(!ready&&sim.getState().phase!=='OFF'){release();sim.reset();setSnap(sim.snapshot());setMessage('Virtual flight stopped: assembly or service access changed.');}},[ready,sim]);
 function changeAccess(a:ServiceAccess){if(stopped)setAccess(a)}
 function select(id:string|null,part:PartId){setGroup(part);setSelected(id);setInspection(false)}
 function restoreStandard(){if(!stopped)return;setParts(standard());setEdits({});setAccess(closedAccess());setDrawers({C1:false,C2:false});setExplode(0);setInternal(false);setWireframe(false);setMessage('Standard model restored. This does not modify your saved Garage project.');}
 function emptyAssembly(){if(!stopped)return;const p=standard();for(const k of PARTS)p[k.id].installed=false;setParts(p);setEdits(Object.fromEntries(links.map(c=>[c.id,{...visualDefault(),installed:false}])));setAccess(closedAccess());setDrawers({C1:false,C2:false});setMessage('All component groups and schematic links removed. Install each group using the selector, then reconnect and inspect the model.');}
 function groupToggle(){if(!stopped)return;const installed=parts[group].installed;setParts(p=>({...p,[group]:{...p[group],installed:!installed}}));if(installed){setRemoved('group:'+group);setInspection(false)}else if(removed==='group:'+group)setRestored(true)}
 function toggleComponent(){if(!stopped||!selectedComponent||!selectedEdit)return;const id=selectedComponent.id;setEdits(e=>patchVisual(e,id,{installed:!selectedEdit.installed}));if(selectedEdit.installed){setRemoved(id);setInspection(false)}else if(removed===id)setRestored(true)}
 function inspect(){if(!selectedComponent){setInspection(parts[group].installed);setMessage(parts[group].installed?'Group installed in the model. Geometry and real fit remain unverified.':'Group removed; restore before inspection.');return}
  const present=installedComponent(selectedComponent,components,parts,edits)&&!check.broken.some(c=>c.id===selectedComponent.id||c.id===selectedComponent.protects);
  setInspection(present);setMessage(present?'Component and registered parent are installed. This is a model presence check, not measured fit or performance.':'Component or its parent is missing. Restore before testing.');
 }
 function runCheck(){if(!stopped)return;setTested(ready);setMessage(ready?'Virtual assembly and schematic continuity check passed. No real electrical measurement or flight approval.':`Blocked: ${check.missing.length} missing model items, ${check.broken.length} open schematic links${check.moved?', displaced/scaled geometry':''}${!serviceClosed?', access open or moving':''}${explode||internal||wireframe?', return to standard view':''}.`);}
 function disconnect(){if(!stopped||!link)return;setEdits(e=>patchVisual(e,link.id,{installed:false}));setDisconnected(link.id);setDestination('');setMessage('Link disconnected at its registered ports. Select the correct destination.')}
 function reconnect(){if(!stopped||!link||destination!==link.toId){setMessage('Incorrect endpoint. Connection rejected. Review the schematic labels.');return}
  const a=components.find(c=>c.id===link.fromId),b=components.find(c=>c.id===link.toId);
  if(!a||!b||!installedComponent(a,components,parts,edits)||!installedComponent(b,components,parts,edits)){setMessage('Host endpoint is missing. Restore both hosts before reconnecting.');return}
  setEdits(e=>patchVisual(e,link.id,{installed:true}));if(disconnected===link.id)setWired(true);setMessage('Correct schematic connection restored. Run the virtual harness check.')}
 function start(){if(!gate){setMessage('Startup blocked. Restore the aircraft, close every service cover and run the virtual check.');if(!ready)setSafetyBlocked(true);return}release();setEvidence(emptyEvidence());setMotorStarted(false);sim.start();setSnap(sim.snapshot())}
 function act(fn:()=>boolean){release();fn();setSnap(sim.snapshot())}
 function hold(axis:keyof FlightInputs,v:number){if(sim.getState().phase!=='FLYING')return;held.current={[axis]:v*.65};sim.setInputs({...neutral,...held.current});}
 function unhold(){release();if(sim.getState().phase==='FLYING')sim.hover();}
 return <article className="ac-lesson card ac-workshop">
  <div className="ac-eyebrow">Module {moduleId} · 3D practical laboratory</div><h2>{lesson.title}</h2><p className="ac-lead">{lesson.task}</p>
  <p className="ac-small">Independent training copy of your Garage assembly. All editable parts and endpoint-bound links come from the current 3D model. Nothing here changes the saved aircraft or controls real hardware.</p>
  <div className="aw-toolbar">{(['assembly','wiring','flight'] as const).map(t=><button key={t} className="btn" aria-pressed={tab===t} onClick={()=>setTab(t)}>{t==='assembly'?'Assembly & inspection':t==='wiring'?'Wiring & testing':'Flight training'}</button>)}</div>
  <div className="aw-stage"><Garage3D simulation={sim} flightBound flightControls={tab==='flight'?<><span>{snap.phaseLabel} · {snap.altitudeM.toFixed(1)} m · {snap.speedMS.toFixed(1)} m/s</span><div className="garage-flight-actions"><button disabled={!stopped} onClick={start}>Start</button><button disabled={snap.phase!=='READY'||!gate} onClick={()=>act(()=>sim.requestTakeoff())}>Take off</button><button disabled={snap.phase!=='FLYING'} onClick={()=>act(()=>sim.hover())}>Hover</button><button disabled={snap.phase!=='FLYING'} onClick={()=>act(()=>sim.cruise())}>Cruise</button><button disabled={snap.phase!=='FLYING'} onClick={()=>act(()=>sim.requestLanding())}>Land</button><button disabled={stopped} onClick={()=>act(()=>sim.stop())}>Stop</button></div><div className="garage-flight-actions">{controls.map(([name,axis,v])=><button key={name} disabled={snap.phase!=='FLYING'} onPointerDown={e=>{e.currentTarget.setPointerCapture(e.pointerId);hold(axis,v)}} onPointerUp={unhold} onPointerCancel={unhold} onLostPointerCapture={unhold} onKeyDown={e=>{if(e.key===' '||e.key==='Enter'){e.preventDefault();hold(axis,v)}}} onKeyUp={e=>{if(e.key===' '||e.key==='Enter')unhold()}} onBlur={unhold}>{name}</button>)}</div></>:undefined} parts={parts} visualEdits={edits} onComponents={setComponents} selected={tab==='flight'?null:group} selectedDetail={tab==='flight'?null:selected} onSelect={id=>select(null,id)} onSelectDetail={(id,part)=>select(id,part)} camera={camera} setCamera={setCamera} explode={explode/100} cutaway={false} viewMode={internal?'internal':explode?'exploded':'standard'} isolate={null} hidden={[]} wireframe={wireframe} drawers={drawers} onDrawersChange={d=>{if(stopped)setDrawers(d)}} access={access} onAccessChange={changeAccess} serviceLocked={!stopped} onServiceClosedChange={setClosed}/></div>
  <div className="aw-toolbar">{Object.entries(VIEWS).map(([name,c])=><button key={name} className="btn btn-sm" onClick={()=>setCamera(c)}>{name}</button>)}<button className="btn btn-sm" disabled={!stopped} onClick={restoreStandard}>Restore standard aircraft</button><button className="btn btn-sm" disabled={!stopped} onClick={emptyAssembly}>Start empty assembly</button></div>
  <div className="aw-metrics"><span>Model items <b>{components.length-check.missing.length}/{components.length}</b></span><span>Connected links <b>{check.links-check.broken.length}/{check.links}</b></span><span>Service access <b>{serviceClosed?'Closed':'Open / moving'}</b></span><span>Simulated test <b>{gate?'Passed':'Required'}</b></span></div>
  {tab==='assembly'&&<section className="ac-section"><h3>Assembly and disassembly</h3><p>Use the exploded slider or service-access menu to reach hidden pieces. Select a group or search all named pieces (including bolts, sensor boards, covers and rotor blades).</p>
   <label>Exploded separation {explode}%<input type="range" min="0" max="100" value={explode} disabled={!stopped} onChange={e=>setExplode(+e.target.value)}/></label>
   <div className="aw-toolbar"><button className="btn" disabled={!stopped} aria-pressed={internal} onClick={()=>setInternal(v=>!v)}>Internal view</button><button className="btn" disabled={!stopped} aria-pressed={wireframe} onClick={()=>setWireframe(v=>!v)}>Wireframe</button></div>
   <label className="field">Component group<select value={group} onChange={e=>select(null,e.target.value as PartId)}>{PARTS.map(p=><option key={p.id} value={p.id}>{p.name}{parts[p.id].installed?'':' · removed'}</option>)}</select></label>
   <button className="btn" disabled={!stopped} onClick={groupToggle}>{parts[group].installed?'Remove group':'Install group'}</button>
   <label className="field">Find individual component<input type="search" value={search} onChange={e=>setSearch(e.target.value)} placeholder="Search by name, e.g. motor 3, IMU"/></label>
   <label className="field">Individual component<select value={selected??''} onChange={e=>{const c=components.find(x=>x.id===e.target.value);select(c?.id??null,c?.part??group)}}><option value="">Select individual piece</option>{components.filter(c=>c.id===selected||(search?c.label.toLowerCase().includes(search.toLowerCase()):c.part===group)).map(c=><option key={c.id} value={c.id}>{c.label}{edits[c.id]?.installed===false?' · removed':''}</option>)}</select></label>
   {selectedComponent&&selectedEdit&&<div className="ac-inset"><h4>{selectedComponent.label}</h4><p>Type: {selectedComponent.kind} · {selectedComponent.material??'assembly'} · parent: {label(selectedComponent.parentId)}</p>{selectedComponent.fromId&&<p>{label(selectedComponent.fromId)} → {label(selectedComponent.toId)}</p>}<div className="aw-toolbar"><button className="btn" disabled={!stopped} onClick={toggleComponent}>{selectedEdit.installed?'Remove component':'Install component'}</button><button className="btn" disabled={!stopped} onClick={()=>setEdits(e=>{const n={...e};delete n[selectedComponent.id];return n})}>Reset individual piece</button></div>
    {selectedComponent.kind!=='connection'&&<div className="aw-adjust">{(['x','y','z','angle','scale'] as const).map(k=><label key={k}>{k} · {selectedEdit[k]}<input type="range" disabled={!stopped} min={k==='angle'?-180:k==='scale'?.4:-2} max={k==='angle'?180:k==='scale'?1.6:2} step={k==='angle'?1:.05} value={selectedEdit[k]} onChange={e=>setEdits(old=>patchVisual(old,selectedComponent.id,{[k]:+e.target.value}))}/></label>)}</div>}
   </div>}
   <button className="btn" disabled={!stopped} onClick={inspect}>Inspect selected item</button>
  </section>}
  {tab==='wiring'&&<section className="ac-section"><h3>Interactive schematic wiring</h3><p>Open service access and use standard (not exploded) view to see connected wiring. Choose a real model link, disconnect it, then select its correct registered port. These are schematic interfaces, not production pinouts.</p>
   <label className="field">Harness connection<select value={wireId} disabled={!stopped} onChange={e=>{setWireId(e.target.value);setDestination('');const c=links.find(x=>x.id===e.target.value);if(c)select(c.id,c.part)}}><option value="">Select a link</option>{links.map(c=><option key={c.id} value={c.id}>{c.label}{edits[c.id]?.installed===false?' · disconnected':''}</option>)}</select></label>
   {link&&<div className="ac-inset"><p><b>Source:</b> {label(link.fromId)} · <b>Required destination:</b> {label(link.toId)}</p><button className="btn" disabled={!stopped||edits[link.id]?.installed===false} onClick={disconnect}>Disconnect link</button><label className="field">Destination port<select disabled={!stopped} value={destination} onChange={e=>setDestination(e.target.value)}><option value="">Select port</option>{options.map(id=><option key={id} value={id}>{label(id)}</option>)}</select></label><button className="btn btn-primary" disabled={!stopped||!destination||edits[link.id]?.installed!==false} onClick={reconnect}>Connect selected port</button></div>}
   {check.broken.length>0&&<details><summary>{check.broken.length} open links</summary><ul>{check.broken.map(c=><li key={c.id}>{c.label}</li>)}</ul></details>}
  </section>}
  {tab==='flight'&&<section className="ac-section"><h3>3D flight trainer</h3><p>Start motors, wait for ground idle, then take off. Aircraft position, tilt and heading move in the same 3D scene; altitude display is visually exaggerated for training.</p>
   <div className="aw-metrics"><span>Altitude <b>{snap.altitudeM.toFixed(1)} m</b></span><span>Speed <b>{snap.speedMS.toFixed(1)} m/s</b></span><span>Heading <b>{snap.headingDeg.toFixed(0)}°</b></span><span>Battery <b>{snap.batteryPct.toFixed(0)}%</b></span><span>Position <b>{snap.xM.toFixed(1)}, {snap.zM.toFixed(1)} m</b></span><span>Phase <b>{snap.phaseLabel}</b></span></div>
   <div className="aw-toolbar"><button className="btn btn-primary" disabled={!stopped} onClick={start}>Start motors</button><button className="btn" disabled={snap.phase!=='READY'||!gate} onClick={()=>act(()=>sim.requestTakeoff())}>Take off</button><button className="btn" disabled={snap.phase!=='FLYING'} onClick={()=>act(()=>sim.hover())}>Hover</button><button className="btn" disabled={snap.phase!=='FLYING'} onClick={()=>act(()=>sim.cruise())}>Cruise</button><button className="btn" disabled={snap.phase!=='FLYING'} onClick={()=>act(()=>sim.requestLanding())}>Land</button><button className="btn" disabled={stopped} onClick={()=>act(()=>sim.stop())}>Stop / land</button><button className="btn" disabled={stopped} onClick={()=>{release();sim.emergencyShutdown();setSnap(sim.snapshot())}}>Emergency stop</button><button className="btn" onClick={()=>{release();sim.reset();setSnap(sim.snapshot());setEvidence(emptyEvidence());setMotorStarted(false)}}>Reset flight</button></div>
   <div className="aw-pads" aria-label="Virtual flight controls">{controls.map(([name,axis,v])=><button key={name} className="btn" disabled={snap.phase!=='FLYING'} onPointerDown={e=>{e.currentTarget.setPointerCapture(e.pointerId);hold(axis,v)}} onPointerUp={unhold} onPointerCancel={unhold} onLostPointerCapture={unhold} onKeyDown={e=>{if(e.key===' '||e.key==='Enter'){e.preventDefault();hold(axis,v)}}} onKeyUp={e=>{if(e.key===' '||e.key==='Enter')unhold()}} onBlur={unhold}>{name}</button>)}</div>
   <p className="ac-small">Hold a direction to move; release to hold position/altitude (simplified assisted flight). Rotor speeds are simulated.</p><div className="aw-metrics">{snap.motors.map(m=><span key={m.index}>M{m.index+1} · {m.dir>0?'CCW':'CW'} <b>{Math.round(m.rpm)} RPM</b></span>)}</div>
   <p role="status">{snap.message}</p><p>Flight evidence: {evidence.airborne?'✓':'○'} airborne · {evidence.hover?'✓':'○'} hover · {evidence.distance?'✓':'○'} movement · {evidence.turned?'✓':'○'} turn · {evidence.landed?'✓':'○'} touchdown · {stopped?'✓':'○'} motors stopped</p>
  </section>}
  <section className="ac-gate"><h3>Virtual test and competency record</h3><div className="aw-toolbar"><button className="btn btn-primary" disabled={!stopped} onClick={runCheck}>Run assembly &amp; continuity check</button><button className="btn" disabled={!eligible||passed} onClick={onPass}>{passed?'Practical recorded':'Record practical pass'}</button></div><p role="status">{message}</p><p className="ac-small">This checks model presence, registered endpoints, standard transforms and service closure only. No actual continuity, structural strength, flight performance or clinical payload qualification is demonstrated.</p></section>
 </article>
}
