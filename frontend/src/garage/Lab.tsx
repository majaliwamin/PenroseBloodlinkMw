import {newPhysical,type Physical} from './physical';
import {options} from './Studies';
import {defaults,type Study} from './engineering';
import {useEffect,useState} from 'react';
import {apiGet,apiPost,errorMessage} from '../lib/api';
import {useApi} from '../lib/useApi';
import {useAuth} from '../lib/auth';
import {standard,example,simulate,PARTS,type Assembly,type PartId,type Edit} from './model';
import {cleanVisualEdits,type VisualEdits} from './visualEdits';

type Review={checks:string[];notes:string;disposition:'Not reviewed'|'Review noted'|'Question raised'};
type Design={visualEdits?:VisualEdits;physical?:Physical|null;config?:typeof options;study?:Study;parts:Assembly;scenario:typeof example;reviews:Record<string,Review>};
type Revision={project:string;revision:number;author:string;saved:string;title:string};
export function useLaboratory(id:string, reviews:Design['reviews'], replace:(r:Design['reviews'])=>void){
  const {user,developmentMode}=useAuth();
  const edit=(developmentMode&&user?.id==='development-operator'&&user.role==='admin')||(user?.username==='admin'&&user.role==='admin')||(user?.username==='dr.majaliwa'&&user.role==='control_director');
  const history=useApi<Revision[]>(edit&&id?'/garage?aircraft='+encodeURIComponent(id):null);
  const [parts,setParts]=useState(standard);
  const [visualEdits,setVisualEdits]=useState<VisualEdits>({});
  const [scenario,setScenario]=useState(example);
  const [title,setTitle]=useState('Penrose BloodlinkMw study');
  const [base,setBase]=useState<Revision|null>(null);
  const [message,status]=useState('');
  const [busy,setBusy]=useState(false);
  const [saved,setSaved]=useState('');
  const [study,setStudy]=useState(defaults);
  const [config,configure]=useState(options);
  const [physical,setPhysical]=useState(newPhysical);
  // Keep the exact Garage assembly available to the Virtual Flight page in this browser session.
  useEffect(()=>{
    try{
      const aircraftKey=id||'concept';
      sessionStorage.setItem('penrose-garage-selected-aircraft',aircraftKey);
      sessionStorage.setItem('penrose-garage-assembly-v1:'+aircraftKey,JSON.stringify(parts));
      sessionStorage.setItem('penrose-garage-visual-v1:'+aircraftKey,JSON.stringify(visualEdits));
    }catch{/* The Garage remains usable when session storage is unavailable. */}
  },[id,parts,visualEdits]);
  const design={parts,scenario,reviews,study,config,physical,visualEdits};
  const fingerprint=JSON.stringify({title,design});
  const dirty=saved!==fingerprint;
  async function save(copy=false){
    setBusy(true);
    try{
      const row=await apiPost<Revision>('/garage',{aircraft:id,title,design,project:copy?'':base?.project??'',base:copy?0:base?.revision??0});
      setBase(row);setSaved(fingerprint);history.reload();status('Saved revision '+row.revision);
    }catch(e){status(errorMessage(e));history.reload()}finally{setBusy(false)}
  }
  async function open(row?:Revision){
    if(dirty&&!confirm('Replace the current draft? Unsaved edits will be lost.'))return;
    setBusy(true);
    try{
      const d:Design=row?await apiGet<Design>('/garage/'+row.project+'/'+row.revision):{parts:standard(),scenario:example,reviews:{}};
      const name=row?.title??'New design';
      setPhysical(d.physical??newPhysical());configure({...options,...d.config});setStudy(d.study??defaults);setParts(d.parts);setVisualEdits(cleanVisualEdits(d.visualEdits));setScenario(d.scenario);replace(d.reviews);setTitle(name);setBase(row??null);
      setSaved(row?JSON.stringify({title:name,design:{parts:d.parts,scenario:d.scenario,reviews:d.reviews,study:d.study??defaults,config:{...options,...d.config},physical:d.physical??newPhysical(),visualEdits:cleanVisualEdits(d.visualEdits)}}):'');status(row?'Opened revision '+row.revision:'New draft');
    }catch(e){status(errorMessage(e))}finally{setBusy(false)}
  }
  const bar=<section className="card lab-bar">
    <label className="field">Project<input className="input" value={title} maxLength={80} onChange={e=>setTitle(e.target.value)}/></label>
    <button className="btn" disabled={busy} onClick={()=>open()}>New design</button>
    {edit&&id?<><label className="field">Version history<select disabled={busy} value="" onChange={e=>{const row=history.data?.[Number(e.target.value)];if(row)void open(row)}}>
      <option value="" disabled>Open revision…</option>
      {history.data?.map((r,i)=><option key={r.project+r.revision} value={i}>{r.title} · v{r.revision} · {r.author} · {new Date(r.saved).toLocaleString()}</option>)}
    </select></label>
    <button className="btn btn-primary" disabled={busy||!title.trim()} onClick={()=>save()}>Save revision</button>
    <button className="btn" disabled={busy||!title.trim()} onClick={()=>save(true)}>Save copy</button></>:<span>Local sandbox · Database saves require Admin or Dr. Majaliwa and an aircraft record.</span>}
    <span role="status">{history.error||message} {dirty?' · Unsaved draft':' · In database'}</span>
  </section>;
  return {visualEdits,setVisualEdits,physical,setPhysical,config,configure,study,setStudy,parts,setParts,scenario,setScenario,bar,design,dirty,busy};
}
type Lab=ReturnType<typeof useLaboratory>;
export function Tools({lab,id}:{lab:Lab;id:PartId}){
  const e=lab.parts[id];
  const patch=(change:Partial<Edit>)=>lab.setParts(old=>({...old,[id]:{...old[id],...change}}));
  return <details open className="lab-tools"><summary>Assembly editor</summary>
    <div className="btn-row"><button className="btn btn-sm" onClick={()=>patch({installed:!e.installed})}>{e.installed?'Remove group':'Install group'}</button>
    <button className="btn btn-sm" onClick={()=>patch(standard()[id])}>Reset group</button>
    <input aria-label="Component finish" type="color" value={e.color} onChange={ev=>patch({color:ev.target.value})}/></div>
    {(['x','y','z','scale','angle'] as const).map(k=><label key={k}>{k} <input aria-label={k} type="range" min={k==='angle'?-180:k==='scale'?.4:-2} max={k==='angle'?180:k==='scale'?1.6:2} step={k==='angle'?1:.05} value={e[k]} onChange={ev=>patch({[k]:+ev.target.value})}/><output>{e[k]}</output></label>)}
    <label>Group mass (g)<input className="input" type="number" min={0} max={100000} value={e.mass} onChange={ev=>patch({mass:Math.min(100000,Math.max(0,+ev.target.value))})}/></label>
    <small>Unitless position · rotation in degrees · mass entered separately</small>
  </details>
}
export function Simulation({lab}:{lab:Lab}){
  const s=lab.scenario;
  const [time,tick]=useState(0),[running,run]=useState(false);
  useEffect(()=>{tick(0);run(false)},[s,lab.parts]);
  useEffect(()=>{
    if(!running)return;
    if(time>=s.duration){run(false);return}
    const timer=setTimeout(()=>tick(Math.min(s.duration,time+s.duration/100)),100);
    return ()=>clearTimeout(timer);
  },[time,running,s]);
  const r=simulate(lab.parts,s,time);
  const labels={capacity:'Usable energy (Wh)',draw:'Constant load (W)',duration:'Duration (min)',payload:'Payload (g)'};
  return <section className="card lab-sim"><h3>Energy bench</h3>
    <p>Illustrative inputs. The model subtracts constant electrical load over time. Mass is a separate total. No flight physics or clearance validation.</p>
    <div className="lab-fields">{(Object.keys(labels) as (keyof typeof s)[]).map(k=><label className="field" key={k}>{labels[k]}<input className="input" type="number" min={k==='payload'?0:1} max={k==='duration'?240:k==='payload'?100000:10000} value={s[k]} onChange={e=>lab.setScenario({...s,[k]:Math.min(+e.target.max,Math.max(+e.target.min,+e.target.value))})}/></label>)}</div>
    <strong>{r.mass.toFixed(0)} g total · {r.remaining.toFixed(1)} Wh remaining at {time.toFixed(1)} min</strong>
    <progress max={100} value={r.percent} aria-label="Remaining energy"/>
    <div className="btn-row"><button className="btn btn-primary" disabled={!!r.missing.length} onClick={()=>{if(time>=s.duration)tick(0);run(!running)}}>{running?'Pause':'Run simulation'}</button>
    <input aria-label="Simulation time" type="range" min={0} max={s.duration} step="any" value={time} onChange={e=>{run(false);tick(+e.target.value)}}/>
    <button className="btn" onClick={()=>{run(false);tick(0)}}>Rewind</button>
    {r.missing.length?'Incomplete assembly · '+r.missing.join(', '):r.emptyAt<=s.duration?'Energy depleted at '+r.emptyAt.toFixed(1)+' min':'End energy '+simulate(lab.parts,s,s.duration).remaining.toFixed(1)+' Wh'}</div>
  </section>
}

