import {useLaboratory,Tools,Simulation} from '../garage/Lab';
import {lazy,Suspense,useEffect,useRef,useState,type ReactNode} from 'react';
import {Link,useSearchParams} from 'react-router-dom';
import {Icon} from '../components/Icons';
import {useApi} from '../lib/useApi';
import {HOME_CAMERA,VIEWS,type Camera} from '../garage/DroneViewport';
import {Garage3D} from '../garage/Garage3D';
import {closedAccess} from '../garage/droneModelTypes';
import {VIEW_MODE_LABEL,type ViewMode} from '../garage/droneModelTypes';
import {flight,PHASE_LABEL} from '../garage/flight';
import type {CompartmentDisplay} from '../garage/droneModelTypes';
import {PARTS,clamp,type PartId} from '../garage/model';
import './Garage.css';
import {PropulsionStudy} from '../garage/PropulsionStudyView';
import {ModernReferences} from '../garage/ModernReferences';
import {VisualEditor} from '../garage/VisualEditor';
import type {VisualComponent} from '../garage/visualEdits';
import {studioGroups,studios,studioFromParams,studioParams,type StudioId} from '../garage/workspace';

const DynamicsStudio=lazy(()=>import('../garage/DynamicsStudio').then(module=>({default:module.DynamicsStudio})));
const ContactStudio=lazy(()=>import('../garage/ContactStudio').then(module=>({default:module.ContactStudio})));
const PrecisionStudio=lazy(()=>import('../garage/PrecisionView.tsx').then(module=>({default:module.PrecisionStudio})));
const AdvancedCadStudio=lazy(()=>import('../garage/AdvancedCad').then(module=>({default:module.AdvancedCadStudio})));
const ManufacturingStudio=lazy(()=>import('../garage/ManufacturingView.tsx').then(module=>({default:module.ManufacturingStudio})));
const PhysicalPanel=lazy(()=>import('../garage/PhysicalView.tsx').then(module=>({default:module.PhysicalPanel})));
const Engineering=lazy(()=>import('../garage/EngineeringView.tsx').then(module=>({default:module.Engineering})));
const Academy=lazy(()=>import('../garage/AcademyView.tsx').then(module=>({default:module.Academy})));

interface FleetAircraft {
  id:string;code:string;name:string;model:string;payload_serial:string;firmware:string;adapter:string;status:string;
  battery_pct:number;approvals:Record<string,string>;compartments:{code:string;label:string;sensor_id:string;sensor_connected:boolean;current_temp_c:number|null}[];
}
type Review = {checks:string[];notes:string;disposition:'Not reviewed'|'Review noted'|'Question raised'};
const EMPTY:Review={checks:[],notes:'',disposition:'Not reviewed'};
const DRAFT_KEY='penrose-garage-concept-review-v1';
function loadDrafts():Record<string,Review>{
  try{
    const stored:unknown=JSON.parse(sessionStorage.getItem(DRAFT_KEY)??'{}');
    if(!stored||typeof stored!=='object'||Array.isArray(stored))return {};
    const valid:Record<string,Review>={};
    for(const [key,value] of Object.entries(stored).slice(0,500)){
      const part=PARTS.find(p=>key.endsWith(':'+p.id));
      if(!part||!value||typeof value!=='object'||typeof value.notes!=='string'||!Array.isArray(value.checks)||!['Not reviewed','Review noted','Question raised'].includes(value.disposition))continue;
      valid[key]={notes:value.notes.slice(0,1500),checks:part.checks.filter(check=>value.checks.includes(check)),disposition:value.disposition};
    }
    return valid;
  }catch{return {}}
}
const SYSTEMS=[...new Set(PARTS.map(p=>p.system))];
const VIEW_MODES=Object.keys(VIEW_MODE_LABEL) as ViewMode[];
export function GaragePage(){
  const fleet=useApi<{aircraft:FleetAircraft[]}>('/aircraft');
  const [aircraftId,setAircraftId]=useState('');
  const aircraft=fleet.data?.aircraft.find(a=>a.id===aircraftId)??fleet.data?.aircraft[0];
  if(fleet.loading&&!fleet.data)return <p>Loading laboratory…</p>;
  return <Bench key={aircraft?.id??'concept'} {...{aircraft,fleet,setAircraftId}}/>;
}
function Bench({aircraft,fleet,setAircraftId}:{aircraft?:FleetAircraft;fleet:ReturnType<typeof useApi<{aircraft:FleetAircraft[]}>>;setAircraftId:(v:string)=>void}){
  const key=aircraft?.id??'concept';
  const [params,setParams]=useSearchParams();
  const studio=studioFromParams(params);
  const [visited,setVisited]=useState<StudioId[]>(()=>[studio]);
  const [menu,setMenu]=useState(false);
  const [components,setComponents]=useState(()=>!window.matchMedia('(max-width: 600px)').matches);
  const [inspector,setInspector]=useState(()=>!window.matchMedia('(max-width: 600px)').matches);
  const [theme,setTheme]=useState<'light'|'dark'>(()=>{try{return localStorage.getItem('penrose-garage-theme')==='dark'?'dark':'light'}catch{return 'light'}});
  const menuButton=useRef<HTMLButtonElement>(null);
  const heading=useRef<HTMLHeadingElement>(null);
  const menuRef=useRef<HTMLElement>(null);
  const activeMeta=studios.find(item=>item.id===studio)!;
  useEffect(()=>{setVisited(prev=>prev.includes(studio)?prev:[...prev,studio]);setMenu(false);heading.current?.closest('.main')?.scrollTo({top:0})},[studio]);
  useEffect(()=>{try{localStorage.setItem('penrose-garage-theme',theme)}catch{/* theme remains session-local */}},[theme]);
  useEffect(()=>{if(!menu)return;const focusable=()=>Array.from(menuRef.current?.querySelectorAll<HTMLElement>('button,a[href]')??[]);focusable()[0]?.focus();const h=(e:KeyboardEvent)=>{if(e.key==='Escape'){setMenu(false);menuButton.current?.focus()}else if(e.key==='Tab'){const items=focusable(),first=items[0],last=items.at(-1);if(e.shiftKey&&document.activeElement===first){e.preventDefault();last?.focus()}else if(!e.shiftKey&&document.activeElement===last){e.preventDefault();first?.focus()}}};window.addEventListener('keydown',h);return()=>window.removeEventListener('keydown',h)},[menu]);
  const navigate=(id:StudioId)=>{setVisited(prev=>prev.includes(id)?prev:[...prev,id]);setMenu(false);setParams(studioParams(params,id));heading.current?.closest('.main')?.scrollTo({top:0});requestAnimationFrame(()=>heading.current?.focus())};
  const panel=(id:StudioId,child:ReactNode,retain=true)=>(studio===id||(retain&&visited.includes(id)))?<div key={id} className="gw-studio" hidden={studio!==id} aria-label={studios.find(x=>x.id===id)?.label}><Suspense fallback={<p role="status">Loading studio…</p>}>{child}</Suspense></div>:null;
  const [camera,setCamera]=useState<Camera>(HOME_CAMERA);
  const [explode,setExplode]=useState(0);
  const [mode,setMode]=useState<ViewMode>('standard');
  const [section,setSection]=useState(0.35);
  const [drawers,setDrawers]=useState({C1:false,C2:false});
  const [access,setAccess]=useState(closedAccess);
  const [wireframe,setWireframe]=useState(false);
  const [selected,setSelected]=useState<PartId>('frame');
  const [visualComponents,setVisualComponents]=useState<readonly VisualComponent[]>([]);
  const [selectedDetail,setSelectedDetail]=useState<string|null>(null);
  const [hidden,setHidden]=useState<PartId[]>([]);
  const [query,setQuery]=useState('');
  const [reviews,setReviews]=useState<Record<string,Review>>(loadDrafts);
  const [,setTick]=useState(0);
  useEffect(()=>{const t=window.setInterval(()=>setTick(v=>v+1),1000);return()=>window.clearInterval(t)},[]);
  useEffect(()=>{try{sessionStorage.setItem(DRAFT_KEY,JSON.stringify(reviews))}catch{/* The current in-memory draft can still be exported. */}},[reviews]);
  const [notice,setNotice]=useState('');
  const part=PARTS.find(p=>p.id===selected)!;
  const reviewKey=(id:PartId)=>key+':'+id;
  const scoped=Object.fromEntries(Object.entries(reviews).filter(([k])=>k.startsWith(key+':')).map(([k,v])=>[k.slice(key.length+1),v]));
  const lab=useLaboratory(aircraft?.id??'',scoped,rows=>setReviews(old=>({
    ...Object.fromEntries(Object.entries(old).filter(([k])=>!k.startsWith(key+':'))),
    ...Object.fromEntries(Object.entries(rows).map(([k,v])=>[key+':'+k,v]))
  })));
  const review=reviews[reviewKey(selected)]??EMPTY;
  const updateReview=(patch:Partial<Review>)=>setReviews(prev=>({...prev,[reviewKey(selected)]:{...(prev[reviewKey(selected)]??EMPTY),...patch}}));
  const isolate=mode==='component'?selected:null;
  const snap=flight.snapshot();
  const choose=(id:PartId)=>{
    setSelectedDetail(null);setSelected(id);setHidden(old=>old.filter(p=>p!==id));
    if(mode==='standard'&&['controller','battery','rbc','platelets','sensors','agitation','navigation'].includes(id))setMode('section');
  };
  const pickMode=(next:ViewMode)=>{
    setMode(next);
    if(next==='exploded'&&explode===0)setExplode(75);
    if(next!=='exploded'&&next!=='standard')setExplode(0);
    if(next==='standard')setExplode(0);
  };
  const reset=()=>{setSelectedDetail(null);setCamera({...HOME_CAMERA});setExplode(0);setMode('standard');setSection(0.35);setDrawers({C1:false,C2:false});setAccess(closedAccess());setWireframe(false);setHidden([])};
  const progress=PARTS.filter(p=>(reviews[reviewKey(p.id)]??EMPTY).disposition!=='Not reviewed').length;
  const filtered=PARTS.filter(p=>[p.name,p.system,p.id].join(' ').toLowerCase().includes(query.toLowerCase()));
  const compartment=aircraft?.compartments.find(c=>c.code===(selected==='rbc'?'C1':selected==='platelets'?'C2':''));
  const compartmentDisplay=(code:'C1'|'C2'):CompartmentDisplay=>{
    const c=aircraft?.compartments.find(item=>item.code===code);
    if(!c)return {text:'SIM — no link',ok:false};
    if(!c.sensor_connected||c.current_temp_c===null)return {text:'SIM — no sensor',ok:false};
    return {text:`${c.current_temp_c.toFixed(1)} °C DEMO`,ok:true,label:c.sensor_id};
  };
  const partStatus=(id:PartId):string=>{
    switch(id){
      case 'battery':return `Simulated charge ${snap.batteryPct.toFixed(0)}% · ${PHASE_LABEL[snap.phase]}`;
      case 'motors':return `${snap.motors.map(m=>`M${m.index+1} ${Math.round(m.rpm)}`).join(' · ')} rpm (simulated)`;
      case 'propellers':return `Simulated rotor speed ${Math.round(snap.motors.reduce((sum,m)=>sum+m.rpm,0)/snap.motors.length)} rpm average`;
      case 'esc':return snap.phase==='OFF'?'Standby · motors stopped':'Commanding six motors (simulated)';
      case 'controller':return snap.phase==='STARTING'?snap.startupStep:`${PHASE_LABEL[snap.phase]} (simulated)`;
      case 'carrier':return `C1 drawer ${drawers.C1?'open':'closed'} · C2 drawer ${drawers.C2?'open':'closed'}`;
      case 'rbc':return `C1 drawer ${drawers.C1?'open':'closed'} · displayed value SIMULATED / DEMO`;
      case 'platelets':return `C2 drawer ${drawers.C2?'open':'closed'} · displayed value SIMULATED / DEMO`;
      case 'agitation':return 'Illustrative module · not driven in simulation';
      case 'sensors':return 'Probe values in the UI are DEMO values · no real sensor connected';
      case 'landing':return 'Weight-bearing when grounded · moves with the body in simulated flight';
      default:return 'Virtual model · all values simulated';
    }
  };
  function exportServiceManifest(){
    const design={schema:'penrose-service-assembly-manifest-v1',model:'Penrose BloodlinkMw',scope:'Provisional visual assembly inventory, not dimensioned CAD or approved BOM; no validated pinout, material grade or hardware selection.',aircraft:aircraft?.code??null,components:visualComponents.map(c=>({...c,groupInstalled:lab.parts[c.part].installed,visualOverride:lab.visualEdits[c.id]??null}))};
    const url=URL.createObjectURL(new Blob([JSON.stringify(design,null,2)],{type:'application/json'}));const a=document.createElement('a');a.href=url;a.download='penrose-service-assembly-manifest.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
    setNotice('Service assembly inventory exported. Dimensions and electrical specifications remain provisional.');
  }
  function exportReview(){
    const contents={design:lab.design,schema:'penrose-garage-concept-review-v1',aircraft:aircraft?.code??null,model:'Penrose BloodlinkMw conceptual visualization',scope:'DEMO concept; not to scale; not a maintenance or approval record',exportedAt:new Date().toISOString(),
      components:PARTS.map(p=>({component:p.name,system:p.system,...(reviews[reviewKey(p.id)]??EMPTY)}))};
    const url=URL.createObjectURL(new Blob([JSON.stringify(contents,null,2)],{type:'application/json'}));
    const a=document.createElement('a');a.href=url;a.download='penrose-garage-'+(aircraft?.code??'concept')+'-review.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
    setNotice('Concept review exported. No operational record was changed.');
  }
  const modeSummary=mode==='component'?'Isolated part':mode==='exploded'?`Exploded view ${explode}%`:mode==='section'?`Cross-section ${Math.round(section*100)}%`:mode==='internal'?'Internal x-ray':mode==='maintenance'?'Maintenance highlights':'Assembled';
  return <div className="page garage-page gw-page" data-gw-theme={theme}>
    <header className="gw-command">
      <div className="gw-command-main">
        <button ref={menuButton} type="button" className="gw-menu-button" aria-label="Garage studio menu" aria-expanded={menu} aria-controls="gw-studio-menu" onClick={()=>setMenu(v=>!v)}><Icon name="menu" size={19}/><span>Studios</span></button>
        <div className="gw-title"><p>Drone Garage <Icon name="chevronRight" size={12}/> {activeMeta.label}</p><h2 tabIndex={-1} ref={heading}>{studio==='assembly'?'Aircraft engineering workbench':activeMeta.label}</h2><span>{activeMeta.detail}</span></div>
        <div className="gw-command-actions">
          <button className="gw-theme-button" title={theme==='light'?'Switch to dark workspace':'Switch to light workspace'} aria-label={theme==='light'?'Switch to dark workspace':'Switch to light workspace'} onClick={()=>setTheme(t=>t==='light'?'dark':'light')}><Icon name="sun" size={19}/></button>
          <button className="gw-project-button" onClick={()=>navigate('project')}><Icon name="clipboard" size={16}/><span>{aircraft?.code??'Concept'} · {lab.dirty?'Unsaved draft':'Saved revision'}</span></button>
          {studio!=='assembly'&&<button className="gw-back" onClick={()=>navigate('assembly')}>← Workbench</button>}
        </div>
      </div>
      <nav className="gw-shortcuts" aria-label="Garage shortcuts">
        {([{id:'assembly',label:'3D workbench',icon:'drone'},{id:'physical',label:'Aluminium assembly',icon:'wrench'},{id:'manufacturing',label:'Manufacturing',icon:'gear'},{id:'studies',label:'Engineering analysis',icon:'bars'},{id:'energy',label:'Simulation',icon:'battery'},{id:'academy',label:'Academy',icon:'clipboard'}] as const).map(item=><button key={item.id} aria-current={studio===item.id?'page':undefined} onClick={()=>navigate(item.id)}><Icon name={item.icon} size={16}/>{item.label}</button>)}
      </nav>
    </header>
    {menu&&<div className="gw-menu-layer" role="dialog" aria-modal="true" aria-label="Garage studio selection"><button tabIndex={-1} className="gw-menu-scrim" aria-label="Close studio menu" onClick={()=>{setMenu(false);menuButton.current?.focus()}}/><nav ref={menuRef} id="gw-studio-menu" className="gw-menu" aria-label="All Garage studios"><div className="gw-menu-head"><h3>Engineering workspace</h3><button className="btn" aria-label="Close studio menu" onClick={()=>{setMenu(false);menuButton.current?.focus()}}><Icon name="x" size={18}/></button></div>
      {studioGroups.map(g=><section key={g.title}><h4>{g.title}</h4>{g.items.map(item=><button key={item.id} aria-current={studio===item.id?'page':undefined} onClick={()=>navigate(item.id)}><Icon name={item.icon} size={18}/><span><strong>{item.label}</strong><small>{item.detail}</small></span><Icon name="chevronRight" size={14}/></button>)}{g.title==='Simulation & learning'&&<Link to="/virtual-flight" onClick={e=>{if(lab.dirty&&!confirm('Leave Garage with unsaved design edits?'))e.preventDefault();else setMenu(false)}}><Icon name="plane" size={18}/><span><strong>Virtual flight trainer</strong><small>Flight controls and simulated telemetry</small></span><Icon name="chevronRight" size={14}/></Link>}</section>)}
    </nav></div>}
    <div className="gw-status"><span className="gw-status-model"><Icon name="shield" size={15}/> Engineering prototype · not flight validated</span><span>Motors &amp; battery provisional</span><span>Simulation / DEMO only</span></div>
    {fleet.error&&<div className="banner banner-warn">Fleet unavailable. You can still inspect the concept model. <button className="link-btn" onClick={fleet.reload}>Retry</button></div>}
    {panel('project',<><section className="card garage-project">
      <div className="garage-project-icon"><Icon name="wrench" size={26}/></div>
      <div className="garage-project-title"><h2>Aircraft &amp; project record</h2><p>Manage your draft and saved revisions without leaving the Garage.</p></div>
      <label className="garage-aircraft"><span className="field-label">Aircraft record</span><select aria-label="Aircraft record" value={aircraft?.id??''} onChange={e=>{if(!lab.busy&&(!lab.dirty||confirm("Switch aircraft and discard unsaved design edits?")))setAircraftId(e.target.value);setNotice('')}} disabled={!fleet.data?.aircraft.length}>
        {!fleet.data?.aircraft.length&&<option value="">{fleet.loading?'Loading fleet…':'Concept only'}</option>}
        {fleet.data?.aircraft.map(a=><option key={a.id} value={a.id}>{a.code} · {a.name}</option>)}
      </select></label>
      <button className="btn" onClick={fleet.reload} title="Refresh aircraft records"><Icon name="refresh" size={16}/> Refresh</button>
      <Link to="/aircraft" className="btn">Aircraft registry <Icon name="arrowRight" size={15}/></Link>
    </section>{lab.bar}</>)}
    {panel('physical',<PhysicalPanel value={lab.physical} set={lab.setPhysical} initialExpanded/>)}
    {panel('manufacturing',<ManufacturingStudio value={lab.physical} set={lab.setPhysical} initialExpanded/>)}
    {panel('cad',<AdvancedCadStudio value={lab.physical} set={lab.setPhysical}/>)}
    {panel('joints',<PrecisionStudio value={lab.physical} set={lab.setPhysical}/>)}
    {panel('contact',<ContactStudio value={lab.physical} set={lab.setPhysical}/>)}
    {panel('dynamics',<DynamicsStudio value={lab.physical} set={lab.setPhysical}/>)}
    {panel('studies',<Engineering config={lab.config} configure={lab.configure} parts={lab.parts} s={lab.study} set={lab.setStudy}/>)}
    {panel('energy',<><Simulation lab={lab}/><section className="card gw-flight-link"><div><h3>Virtual flight trainer</h3><p>Practise simulated aircraft control using the current concept assembly. Leaving this workspace may discard unsaved edits.</p></div><Link className="btn" to="/virtual-flight" onClick={e=>{if(lab.dirty&&!confirm('Leave Garage with unsaved design edits?'))e.preventDefault()}}>Open virtual flight <Icon name="arrowRight" size={15}/></Link></section></>)}
    {panel('academy',<Academy physical={lab.physical} parts={lab.parts} visualEdits={lab.visualEdits} onBack={()=>navigate('assembly')}/>,false)}
    {panel('assembly',<><div className="gw-model-bar"><div><h3>Penrose BloodlinkMw <small>Concept model</small></h3><span>3D concept geometry · separate from the aluminium dimensional model</span></div><div className="gw-model-actions"><Link className="btn btn-sm" to="/virtual-flight" onClick={e=>{if(lab.dirty&&!confirm('Leave Garage with unsaved design edits?'))e.preventDefault()}}>Fly 3D aircraft <Icon name="arrowRight" size={14}/></Link><button className="btn btn-sm" aria-pressed={components} onClick={()=>setComponents(v=>!v)}><Icon name="eye" size={15}/> Components</button><button className="btn btn-sm" aria-pressed={inspector} onClick={()=>setInspector(v=>!v)}><Icon name="clipboard" size={15}/> Inspector</button><button className="btn btn-sm" onClick={()=>navigate('physical')}>Aluminium model <Icon name="arrowRight" size={14}/></button></div></div>
    <div className={'garage-workspace gw-workspace'+(!components?' gw-no-components':'')+(!inspector?' gw-no-inspector':'')}>
      <aside className="card garage-parts" hidden={!components}>
        <div className="garage-panel-head"><h3>Components</h3><span>{PARTS.length} assemblies</span></div>
        <div className="garage-search"><Icon name="search" size={16}/><input type="search" placeholder="Find a component" aria-label="Find a component" value={query} onChange={e=>setQuery(e.target.value)}/></div>
        <div className="garage-part-list">
          {SYSTEMS.map(system=>{const list=filtered.filter(p=>p.system===system);return list.length>0&&<div key={system} className="garage-group">
            <h4>{system}</h4>
            {list.map(p=><div key={p.id} className={'garage-part-row'+(selected===p.id?' active':'')}>
              <button className="garage-part-select" aria-pressed={selected===p.id} onClick={()=>choose(p.id)}>
                <span className="garage-part-color" style={{background:p.color}}/><span>{p.name}<small>{lab.parts[p.id].installed?'× '+p.quantity:'Removed'}</small></span>
              </button>
              <button className="garage-eye" aria-label={(hidden.includes(p.id)?'Show ':'Hide ')+p.name} aria-pressed={hidden.includes(p.id)} onClick={()=>setHidden(prev=>prev.includes(p.id)?prev.filter(id=>id!==p.id):[...prev,p.id])} title={hidden.includes(p.id)?'Show component':'Hide component'}><Icon name="eye" size={15}/><span className={hidden.includes(p.id)?'garage-eye-off':''}/></button>
            </div>)}
          </div>})}
          {!filtered.length&&<p className="garage-empty">No matching components.</p>}
        </div>
        <button className="btn btn-sm garage-show-all" onClick={()=>{setHidden([]);if(mode==='component')setMode('standard')}}><Icon name="eye" size={14}/> Show all components</button>
      </aside>
      <section className="card garage-view">
        <div className="garage-panel-head"><h3>3D assembly</h3><span>{modeSummary}</span></div>
        <div className="garage-toolbar">
          <div className="garage-view-buttons garage-mode-row" role="group" aria-label="Viewing mode">
            {VIEW_MODES.map(m=><button key={m} className="btn btn-sm" aria-pressed={mode===m} onClick={()=>pickMode(m)}>{VIEW_MODE_LABEL[m]}</button>)}
          </div>
          <div className="garage-view-buttons" aria-label="Camera view">
            {Object.entries(VIEWS).map(([label,c])=><button key={label} className="btn btn-sm" aria-pressed={camera.yaw===c.yaw&&camera.pitch===c.pitch} onClick={()=>setCamera(c)}>{label}</button>)}
            <button className="btn btn-sm" aria-label="Zoom out" onClick={()=>setCamera(c=>({...c,zoom:clamp(c.zoom-.15,.55,2.2)}))}><Icon name="minus" size={15}/></button>
            <button className="btn btn-sm" aria-label="Zoom in" onClick={()=>setCamera(c=>({...c,zoom:clamp(c.zoom+.15,.55,2.2)}))}><Icon name="plus" size={15}/></button>
            <button className="btn btn-sm" onClick={reset}><Icon name="refresh" size={14}/> Reset</button>
          </div>
        </div>
        <Garage3D parts={lab.parts} visualEdits={lab.visualEdits} onComponents={setVisualComponents} selectedDetail={selectedDetail} onSelectDetail={(id,part)=>{choose(part);setSelectedDetail(id);setInspector(true)}} camera={camera} setCamera={setCamera} selected={selected} onSelect={choose} explode={explode/100} cutaway={mode==='section'} isolate={isolate} hidden={hidden} wireframe={wireframe} viewMode={mode} section={section} drawers={drawers} onDrawersChange={setDrawers} access={access} onAccessChange={setAccess} compartments={{C1:compartmentDisplay('C1'),C2:compartmentDisplay('C2')}}/>
        <div className="garage-controls">
          <label className="garage-explode"><span>Exploded separation <strong>{explode}%</strong></span><input aria-label="Exploded separation" type="range" min={0} max={100} value={explode} onChange={e=>{const v=+e.target.value;setExplode(v);setMode(v>0?'exploded':'standard')}}/></label>
          {mode==='section'&&<label className="garage-explode"><span>Section depth <strong>{Math.round(section*100)}%</strong></span><input aria-label="Section depth" type="range" min={10} max={95} value={Math.round(section*100)} onChange={e=>{setSection(+e.target.value/100);setMode('section')}}/></label>}
          <div className="garage-view-buttons">
            <button className="btn btn-sm" aria-pressed={drawers.C1} onClick={()=>{if(drawers.C1)setAccess(a=>({...a,C1Lid:false}));setDrawers(d=>({...d,C1:!d.C1}));}}>C1 · RBC drawer {drawers.C1?'open':'closed'}</button>
            <button className="btn btn-sm" aria-pressed={drawers.C2} onClick={()=>{if(drawers.C2)setAccess(a=>({...a,C2Lid:false}));setDrawers(d=>({...d,C2:!d.C2}));}}>C2 · Platelet drawer {drawers.C2?'open':'closed'}</button>
            <button className="btn btn-sm" aria-pressed={wireframe} onClick={()=>setWireframe(v=>!v)}>Wireframe</button>
          </div>
        </div>
        <PropulsionStudy dimensions={lab.physical.dimensions}/><ModernReferences dimensions={lab.physical.dimensions}/>
        {mode==='maintenance'&&<p className="garage-mode-note"><strong>Maintenance view.</strong> Removable components pulse in amber: battery pack, BMS, six ESC units, six propellers, C1 and C2 containers and lids, temperature probes, sensor pods and rubber foot pads. Service access points: rear access panel, top electronics bay, battery isolator, drawer latches.</p>}
        {mode==='component'&&<p className="garage-mode-note"><strong>Component view.</strong> Only the selected assembly is shown. Select a part in the model or in the list.</p>}
        {mode==='internal'&&<p className="garage-mode-note"><strong>Internal view.</strong> The outer composite shells become transparent so the avionics, power system, wiring and cargo containers stay visible.</p>}
        {mode==='section'&&<p className="garage-mode-note"><strong>Cross-section.</strong> The section plane removes part of the outer shells. Use Section depth to move the cut. Internal parts stay whole.</p>}
        {mode==='exploded'&&<p className="garage-mode-note"><strong>Exploded view.</strong> Assemblies separate along their mounting directions: housing up, rotor stations outward, landing gear down, cargo carrier down and drawers forward.</p>}
      </section>
      <aside className="card garage-inspector" hidden={!inspector}>
        <div className="garage-panel-head"><h3>Inspector</h3><span>{part.system}</span></div>
        <div className="garage-detail">
          <div className="garage-selected"><span className="garage-part-color" style={{background:part.color}}/><div><h3>{part.name}</h3><span>{part.quantity} in concept model</span></div></div>
          <VisualEditor components={visualComponents.filter(c=>c.part===selected)} selected={selectedDetail} select={setSelectedDetail} edits={lab.visualEdits} setEdits={lab.setVisualEdits}/><ModernReferences selected={selected} dimensions={lab.physical.dimensions}/><Tools lab={lab} id={selected}/><p className="garage-description">{part.description}</p>
          {part.function&&<dl className="garage-eng">
            <dt>Function</dt><dd>{part.function}</dd>
            <dt>Physical location</dt><dd>{part.location}</dd>
            <dt>Connections</dt><dd>{part.connections}</dd>
            <dt>Operational status</dt><dd>{partStatus(part.id)}</dd>
            {part.specs&&<><dt>Specifications</dt><dd><ul className="garage-spec-list">{part.specs.map(s=><li key={s}>{s}</li>)}</ul></dd></>}
            {part.contains&&<><dt>Sub-assemblies</dt><dd><ul className="garage-spec-list">{part.contains.map(s=><li key={s}>{s}</li>)}</ul></dd></>}
          </dl>}
          <dl className="garage-kv"><dt>Model status</dt><dd>Concept / unverified</dd><dt>Selected aircraft</dt><dd>{aircraft?.code??'Concept only'}</dd>
            {selected==='battery'&&aircraft&&<><dt>Demo charge</dt><dd>{aircraft.battery_pct}%</dd></>}
            {selected==='controller'&&aircraft&&<><dt>Demo firmware</dt><dd>{aircraft.firmware}</dd><dt>Adapter</dt><dd>{aircraft.adapter}</dd></>}
            {selected==='carrier'&&aircraft&&<><dt>Carrier ID</dt><dd>{aircraft.payload_serial}</dd></>}
            {compartment&&<><dt>Demo sensor</dt><dd>{compartment.sensor_id}</dd><dt>Demo reading</dt><dd>{compartment.sensor_connected&&compartment.current_temp_c!==null?compartment.current_temp_c.toFixed(1)+' °C':'Unavailable'}</dd></>}
          </dl>
          <div className="garage-review">
            <h4>Concept review checklist</h4>
            {part.checks.map(check=><label key={check} className="garage-check"><input type="checkbox" checked={review.checks.includes(check)} onChange={e=>updateReview({checks:e.target.checked?[...review.checks,check]:review.checks.filter(c=>c!==check)})}/><span>{check}</span></label>)}
            <label className="field"><span className="field-label">Review status</span><select value={review.disposition} onChange={e=>updateReview({disposition:e.target.value as Review['disposition']})}><option>Not reviewed</option><option>Review noted</option><option>Question raised</option></select></label>
            <label className="field"><span className="field-label">Engineering notes</span><textarea rows={3} placeholder="Concept questions or findings…" value={review.notes} maxLength={1500} onChange={e=>updateReview({notes:e.target.value})}/></label>
            <p className="hint">Save a revision or export to retain your work. Do not enter confidential or patient data.</p>
          </div>
        </div>
      </aside>
    </div><div className="gw-workbench-footer"><span>{progress} / {PARTS.length} component groups reviewed</span><progress aria-label="Reviewed components" value={progress} max={PARTS.length}/><button className="btn btn-sm" onClick={()=>navigate('review')}>Review &amp; validation <Icon name="arrowRight" size={14}/></button></div></>)}
    {panel('review',<section className="card garage-summary">
      <div><h3>Engineering review</h3><p>{progress} of {PARTS.length} component groups have a review status · {aircraft?.code??'Concept model'}</p><progress aria-label="Reviewed components" value={progress} max={PARTS.length}/></div>
      <div><h3>Safety approvals</h3><p>{aircraft?.approvals?.engineering?'Engineering: '+aircraft.approvals.engineering:'Engineering: not validated'} · no real control</p><Link className="link-btn" to="/aircraft">View official DEMO aircraft records</Link></div>
      <div className="garage-export"><button className="btn" disabled={!visualComponents.length} onClick={exportServiceManifest}><Icon name="download" size={16}/> Export service assembly manifest</button><button className="btn" onClick={()=>{setReviews(prev=>Object.fromEntries(Object.entries(prev).filter(([k])=>!k.startsWith(key+':'))));setNotice('Session review cleared for this aircraft.')}}>Clear draft</button><button className="btn btn-primary" onClick={exportReview}><Icon name="download" size={16}/> Export review</button></div>
      {notice&&<p className="garage-notice" role="status">{notice}</p>}
    </section>)}
  </div>
}

