import {DynamicsStudio} from '../garage/DynamicsStudio';
import {ContactStudio} from '../garage/ContactStudio';
import {PrecisionStudio} from '../garage/Precision';
import {AdvancedCadStudio} from '../garage/AdvancedCad';
import {ManufacturingStudio} from '../garage/Manufacturing';
import {PhysicalPanel} from '../garage/Physical';
import {Engineering} from '../garage/Engineering';
import {useLaboratory,Tools,Simulation} from '../garage/Lab';
import {useEffect,useState} from 'react';
import {Link,useSearchParams} from 'react-router-dom';
import {Academy} from '../garage/Academy';
import {Icon} from '../components/Icons';
import {useApi} from '../lib/useApi';
import {DroneViewport,HOME_CAMERA,VIEWS,type Camera} from '../garage/DroneViewport';
import {PARTS,clamp,type PartId} from '../garage/model';
import './Garage.css';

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
  const academyOpen=params.get('academy')==='1';
  const toggleAcademy=(open:boolean)=>{const next=new URLSearchParams(params);if(open)next.set('academy','1');else next.delete('academy');setParams(next);};
  const [camera,setCamera]=useState<Camera>(HOME_CAMERA);
  const [explode,setExplode]=useState(0);
  const [cutaway,setCutaway]=useState(false);
  const [wireframe,setWireframe]=useState(false);
  const [selected,setSelected]=useState<PartId>('frame');
  const [isolate,setIsolate]=useState<PartId|null>(null);
  const [hidden,setHidden]=useState<PartId[]>([]);
  const [query,setQuery]=useState('');
  const [reviews,setReviews]=useState<Record<string,Review>>(loadDrafts);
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
  const choose=(id:PartId)=>{
    setSelected(id);setIsolate(old=>old?id:null);setHidden(old=>old.filter(p=>p!==id));
    if(['controller','battery','rbc','platelets','sensors','agitation'].includes(id))setCutaway(true);
  };
  const reset=()=>{setCamera(HOME_CAMERA);setExplode(0);setCutaway(false);setWireframe(false);setIsolate(null);setHidden([])};
  const progress=PARTS.filter(p=>(reviews[reviewKey(p.id)]??EMPTY).disposition!=='Not reviewed').length;
  const filtered=PARTS.filter(p=>[p.name,p.system,p.id].join(' ').toLowerCase().includes(query.toLowerCase()));
  const compartment=aircraft?.compartments.find(c=>c.code===(selected==='rbc'?'C1':selected==='platelets'?'C2':''));
  function exportReview(){
    const contents={design:lab.design,schema:'penrose-garage-concept-review-v1',aircraft:aircraft?.code??null,model:'MediLift X2 conceptual visualization',scope:'DEMO concept; not to scale; not a maintenance or approval record',exportedAt:new Date().toISOString(),
      components:PARTS.map(p=>({component:p.name,system:p.system,...(reviews[reviewKey(p.id)]??EMPTY)}))};
    const url=URL.createObjectURL(new Blob([JSON.stringify(contents,null,2)],{type:'application/json'}));
    const a=document.createElement('a');a.href=url;a.download='penrose-garage-'+(aircraft?.code??'concept')+'-review.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
    setNotice('Concept review exported. No operational record was changed.');
  }
  return <div className="page garage-page">
    {academyOpen?<Academy physical={lab.physical} onBack={()=>toggleAcademy(false)}/>:<section className="card garage-project"><div className="garage-project-title"><h2>Drone Engineering &amp; Piloting Academy</h2><p>12 progressive lessons, virtual assembly and piloting practice.</p></div><button className="btn btn-primary" onClick={()=>toggleAcademy(true)}>Open Academy</button></section>}
    <div className={academyOpen?"ac-workbench-hidden":"ac-workbench"}><section className="garage-project card">
      <div className="garage-project-icon"><Icon name="wrench" size={26}/></div>
      <div className="garage-project-title"><h2>MediLift X2 engineering workbench</h2><p>Inspect assemblies and record concept-review questions.</p></div>
      <label className="garage-aircraft"><span className="field-label">Aircraft record</span><select aria-label="Aircraft record" value={aircraft?.id??''} onChange={e=>{if(!lab.busy&&(!lab.dirty||confirm("Switch aircraft and discard unsaved design edits?")))setAircraftId(e.target.value);setNotice('')}} disabled={!fleet.data?.aircraft.length}>
        {!fleet.data?.aircraft.length&&<option value="">{fleet.loading?'Loading fleet…':'Concept only'}</option>}
        {fleet.data?.aircraft.map(a=><option key={a.id} value={a.id}>{a.code} · {a.name}</option>)}
      </select></label>
      <button className="btn" onClick={fleet.reload} title="Refresh aircraft records"><Icon name="refresh" size={16}/> Refresh</button>
      <Link to="/aircraft" className="btn">Aircraft registry <Icon name="arrowRight" size={15}/></Link>
    </section>
    {fleet.error&&<div className="banner banner-warn">Fleet unavailable. You can still inspect the concept model. <button className="link-btn" onClick={fleet.reload}>Retry</button></div>}
    {lab.bar}<PhysicalPanel value={lab.physical} set={lab.setPhysical}/><ManufacturingStudio value={lab.physical} set={lab.setPhysical}/><AdvancedCadStudio value={lab.physical} set={lab.setPhysical}/><PrecisionStudio value={lab.physical} set={lab.setPhysical}/><ContactStudio value={lab.physical} set={lab.setPhysical}/><DynamicsStudio value={lab.physical} set={lab.setPhysical}/><div className="garage-workspace">
      <aside className="card garage-parts">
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
        <button className="btn btn-sm garage-show-all" onClick={()=>{setHidden([]);setIsolate(null)}}><Icon name="eye" size={14}/> Show all components</button>
      </aside>
      <section className="card garage-view">
        <div className="garage-panel-head"><h3>3D assembly</h3><span>{isolate?'Isolated part':cutaway?'Cutaway':explode?'Exploded view':'Assembled'}</span></div>
        <div className="garage-toolbar">
          <div className="garage-view-buttons" aria-label="Camera view">
            {Object.entries(VIEWS).map(([label,c])=><button key={label} className="btn btn-sm" aria-pressed={camera.yaw===c.yaw&&camera.pitch===c.pitch} onClick={()=>setCamera(c)}>{label}</button>)}
          </div>
          <div className="garage-view-buttons">
            <button className="btn btn-sm" aria-label="Zoom out" onClick={()=>setCamera(c=>({...c,zoom:clamp(c.zoom-.15,.55,2.2)}))}><Icon name="minus" size={15}/></button>
            <button className="btn btn-sm" aria-label="Zoom in" onClick={()=>setCamera(c=>({...c,zoom:clamp(c.zoom+.15,.55,2.2)}))}><Icon name="plus" size={15}/></button>
            <button className="btn btn-sm" onClick={reset}><Icon name="refresh" size={14}/> Reset</button>
          </div>
        </div>
        <DroneViewport parts={lab.parts} camera={camera} setCamera={setCamera} selected={selected} onSelect={choose} explode={explode/100} cutaway={cutaway} isolate={isolate} hidden={hidden} wireframe={wireframe}/>
        <div className="garage-controls">
          <label className="garage-explode"><span>Exploded separation <strong>{explode}%</strong></span><input aria-label="Exploded separation" type="range" min={0} max={100} value={explode} onChange={e=>setExplode(+e.target.value)}/></label>
          <div className="garage-view-buttons">
            <button className="btn btn-sm" aria-pressed={cutaway} onClick={()=>{setCutaway(v=>!v);setIsolate(null)}}>Cutaway</button>
            <button className="btn btn-sm" aria-pressed={wireframe} onClick={()=>setWireframe(v=>!v)}>Wireframe</button>
            <button className="btn btn-sm" aria-pressed={!!isolate} onClick={()=>{setIsolate(v=>v?null:selected);setHidden(v=>v.filter(id=>id!==selected));if(selected==='frame'||selected==='carrier')setCutaway(false)}}>Isolate</button>
          </div>
        </div>
      </section>
      <aside className="card garage-inspector">
        <div className="garage-panel-head"><h3>Inspector</h3><span>{part.system}</span></div>
        <div className="garage-detail">
          <div className="garage-selected"><span className="garage-part-color" style={{background:part.color}}/><div><h3>{part.name}</h3><span>{part.quantity} in concept model</span></div></div>
          <Tools lab={lab} id={selected}/><p className="garage-description">{part.description}</p>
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
    </div>
    <Engineering config={lab.config} configure={lab.configure} parts={lab.parts} s={lab.study} set={lab.setStudy}/><Simulation lab={lab}/><section className="card garage-summary">
      <div><h3>Engineering review</h3><p>{progress} of {PARTS.length} component groups have a review status · {aircraft?.code??'Concept model'}</p><progress aria-label="Reviewed components" value={progress} max={PARTS.length}/></div>
      <div><h3>Safety approvals</h3><p>{aircraft?.approvals?.engineering?'Engineering: '+aircraft.approvals.engineering:'Engineering: not validated'} · no real control</p><Link className="link-btn" to="/aircraft">View official DEMO aircraft records</Link></div>
      <div className="garage-export"><button className="btn" onClick={()=>{setReviews(prev=>Object.fromEntries(Object.entries(prev).filter(([k])=>!k.startsWith(key+':'))));setNotice('Session review cleared for this aircraft.')}}>Clear draft</button><button className="btn btn-primary" onClick={exportReview}><Icon name="download" size={16}/> Export review</button></div>
      {notice&&<p className="garage-notice" role="status">{notice}</p>}
    </section></div>
  </div>
}

