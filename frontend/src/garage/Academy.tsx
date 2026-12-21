import {useCallback,useEffect,useMemo,useState} from 'react';
import {AcademyWorkshop} from './AcademyWorkshop.tsx';
import {restoreWorkshop} from './academyWorkshop.ts';
import type {Assembly} from './model';
import type {VisualEdits} from './visualEdits';
import {useAuth} from '../lib/auth';
import {assemblyMesh,type Vec3} from './manufacturing';
import {items,physicalIssues,type Physical} from './physical';
import {curriculum} from './academyCurriculum';
import {ASSEMBLY_STEPS,assemblyGroup,COMPONENTS,WIRING,LABS,MATH,emptyEntry,restoreProgress,updateProgress,canComplete,grade,initialFlight,flightStep,neutral,type Controls,type Entry} from './academy';
import './Academy.css';
import {AcademyAircraft} from './AcademyAircraft.tsx';
import {restoreAircraft,passAircraft} from './academyAircraft.ts';
import {DetailedAcademy} from './DetailedAcademy';
import {restoreDetailed,recordLesson,recordLab,detailedCounts} from './academyDetailedProgress';

const colors={aluminium:'#a4bbce',abs:'#a492d1',rubber:'#66768e',steel:'#c4c6c8'};
function PhysicalView({physical,highlight,installed}:{physical:Physical;highlight?:string;installed?:string[]}){
 const [yaw,setYaw]=useState(35),[pitch,setPitch]=useState(35),[explode,setExplode]=useState(0);
 const mesh=useMemo(()=>assemblyMesh(physical,explode/100),[physical,explode]);
 const faces=useMemo(()=>{
  const a=yaw*Math.PI/180,b=pitch*Math.PI/180;
  const project=([x,y,z]:Vec3)=>{const u=x*Math.cos(a)-y*Math.sin(a),v=x*Math.sin(a)+y*Math.cos(a);return [u,v*Math.sin(b)-z*Math.cos(b),v*Math.cos(b)+z*Math.sin(b)]};
  return mesh.filter(f=>!installed||installed.includes(assemblyGroup(f.id))).map(f=>{const pts=f.points.map(project);return {...f,pts,depth:pts.reduce((s,p)=>s+p[2],0)/pts.length}}).sort((a,b)=>a.depth-b.depth);
 },[mesh,yaw,pitch,installed]);
 const extent=Math.max(300,...mesh.flatMap(f=>f.points.map(p=>Math.hypot(...p))))*1.16;
 return <div className="ac-view">
  {physicalIssues(physical.dimensions).length>0?<p role="alert">The current Garage dimensions are invalid. Return to the workbench and correct them before viewing or completing assembly practice.</p>:<svg role="img" aria-label="Rotatable aluminium hexacopter physical planning mesh" viewBox={[-extent,-extent,extent*2,extent*2].join(' ')}>
    {faces.map((f,i)=><polygon key={i} points={f.pts.map(v=>v.slice(0,2).join(',')).join(' ')} fill={assemblyGroup(f.id)===highlight?'#f4c568':colors[f.material]} stroke="#20354b" strokeWidth={extent/450}><title>{f.id}</title></polygon>)}
    {!faces.length&&<text fill="#d7e7f3" textAnchor="middle" fontSize={extent/18}>Choose the first assembly group</text>}
   </svg>}
  <div className="ac-sliders">
   <label>Azimuth {yaw}Â°<input type="range" min="-180" max="180" value={yaw} onChange={e=>setYaw(+e.target.value)}/></label>
   <label>Elevation {pitch}Â°<input type="range" min="0" max="90" value={pitch} onChange={e=>setPitch(+e.target.value)}/></label>
   <label>Explode {explode}%<input type="range" min="0" max="100" value={explode} onChange={e=>setExplode(+e.target.value)}/></label>
  </div>
  <p className="ac-small">Current Garage dimension-based planning mesh Â· candidate propulsion documented separately; not included in physical mesh Â· not a manufacturing release.</p>
 </div>
}
function ComponentIllustration({kind}:{kind:typeof COMPONENTS[number]['symbol']}){
 const stroke='#a9dfe9',fill='#37687b';
 return <svg className="ac-component-illustration" viewBox="0 0 160 100" role="img" aria-label={kind+' schematic'}>
  {kind==='motor'?<><ellipse cx="80" cy="26" rx="35" ry="13" fill={fill} stroke={stroke}/><path d="M45 26 V68 Q80 92 115 68 V26" fill={fill} stroke={stroke}/><ellipse cx="80" cy="68" rx="35" ry="13" fill="none" stroke={stroke}/><path d="M80 12 V29 M61 40 V64 M72 40 V70 M88 40 V70 M99 40 V64" stroke={stroke} strokeWidth="4"/></>:
   kind==='propeller'?<><path d="M80 46 C57 43 29 25 9 16 Q3 17 8 24 C27 46 54 53 80 54 C103 57 131 75 151 84 Q157 83 152 76 C133 54 106 47 80 46" fill={fill} stroke={stroke}/><circle cx="80" cy="50" r="9" fill="#f4c568"/></>:
   kind==='battery'?<><rect x="28" y="23" width="103" height="56" rx="9" fill={fill} stroke={stroke}/><rect x="131" y="39" width="8" height="24" fill={stroke}/><path d="M50 51h18m-9-9v18m26-9h18" stroke={stroke} strokeWidth="3"/></>:
   kind==='radio'?<><rect x="54" y="36" width="52" height="48" rx="8" fill={fill} stroke={stroke}/><path d="M80 36V20 M63 27Q80 7 97 27 M51 19Q80 -5 109 19" stroke={stroke} strokeWidth="3" fill="none"/></>:
   kind==='controller'||kind==='esc'?<><rect x="30" y="22" width="100" height="57" rx="8" fill={fill} stroke={stroke}/><rect x="64" y="35" width="33" height="31" fill="#182e42" stroke={stroke}/>{[0,1,2,3,4].map(n=><path key={n} d={`M${41+n*18} 16v12 M${41+n*18} 73v12`} stroke={stroke} strokeWidth="3"/>)}</>:
   kind==='landing'?<><path d="M39 21v51m82-51v51M15 74h48m34 0h48M39 21h82" stroke={stroke} strokeWidth="7" strokeLinecap="round"/></>:
   <><circle cx="80" cy="50" r="14" fill={fill}/>{[0,1,2,3,4,5].map(i=><g key={i} transform={`rotate(${i*60} 80 50)`}><path d="M80 50V13" stroke={stroke} strokeWidth="6"/><circle cx="80" cy="13" r="8" fill={fill} stroke={stroke}/></g>)}</>}
 </svg>
}
function ComponentsLab({physical,onPass}:{physical:Physical;onPass:()=>void}){
 const [chosen,setChosen]=useState(0),[seen,setSeen]=useState<number[]>([]);
 const part=COMPONENTS[chosen];
 function review(){const next=[...new Set([...seen,chosen])];setSeen(next);if(next.length===COMPONENTS.length)onPass()}
 return <><div className="ac-lab-grid"><div><PhysicalView physical={physical} highlight={part.part}/><div className="ac-component-buttons">{COMPONENTS.map((p,i)=><button key={p.label} className="btn" aria-pressed={chosen===i} onClick={()=>setChosen(i)}>{seen.includes(i)?'âœ“ ':''}{p.label}</button>)}</div></div><div className="ac-inset"><ComponentIllustration kind={part.symbol}/><h3>{part.label}</h3><p>{part.purpose}</p><button className="btn btn-primary" onClick={review} disabled={seen.includes(chosen)}>Mark component reviewed</button><p role="status">{seen.length} / {COMPONENTS.length} reviewed</p></div></div></>
}
function AssemblyLab({physical,onPass}:{physical:Physical;onPass:()=>void}){
 const [done,setDone]=useState<string[]>([]),[message,setMessage]=useState('Select the group that establishes the reference surfaces.');
 const invalid=physicalIssues(physical.dimensions).length>0;
 const options=[ASSEMBLY_STEPS[2],ASSEMBLY_STEPS[4],ASSEMBLY_STEPS[0],ASSEMBLY_STEPS[5],ASSEMBLY_STEPS[1],ASSEMBLY_STEPS[3]];
 function choose(id:string){
  const step=ASSEMBLY_STEPS[done.length];
  if(invalid||!step)return;
  if(id!==step.id){setMessage('Not the next group in this virtual sequence. '+step.why);return}
  const next=[...done,id];setDone(next);setMessage(step.why+(next.length===ASSEMBLY_STEPS.length?' Virtual sequence complete.':' Choose the next group.'));
  if(next.length===ASSEMBLY_STEPS.length)onPass();
 }
 return <><PhysicalView physical={physical} installed={done} highlight={done.at(-1)}/><div className="ac-component-buttons">{options.map(p=><button key={p.id} className="btn" disabled={invalid||done.includes(p.id)} onClick={()=>choose(p.id)}>{done.includes(p.id)?'âœ“ ':''}{p.label}</button>)}</div><p role="status">{done.length}/6 groups Â· {message}</p><button className="btn" onClick={()=>{setDone([]);setMessage('Select the group that establishes the reference surfaces.')}}>Restart sequence</button><p className="ac-small">Training sequence only; no actual motor installation, hardware torque or structural acceptance is inferred.</p></>
}
function WiringLab({onPass}:{onPass:()=>void}){
 const [source,setSource]=useState(''),[target,setTarget]=useState(''),[done,setDone]=useState<number[]>([]),[message,setMessage]=useState('');
 const targets=[...WIRING.map(p=>p[1])].sort();
 const nodes=[...WIRING.map((p,i)=>({label:p[0],y:31+i*40})),...targets.map((label,i)=>({label,y:31+i*40}))];
 function connect(){
  const i=WIRING.findIndex(p=>p[0]===source&&p[1]===target);
  if(i<0){setMessage('Connection rejected. Trace the correct power or signal path; do not guess voltage or pinouts.');return}
  if(done.includes(i)){setMessage('That connection has already been recorded.');return}
  const next=[...done,i];setDone(next);setMessage('Correct conceptual connection.');setSource('');setTarget('');if(next.length===WIRING.length)onPass();
 }
 return <><svg className="ac-wiring" role="img" aria-label="Conceptual power and signal wiring graph" viewBox="0 0 560 305">
  {done.map(i=><path key={i} d={`M234,${31+i*40} C280,${31+i*40} 280,${31+targets.indexOf(WIRING[i][1])*40} 326,${31+targets.indexOf(WIRING[i][1])*40}`} stroke={i<4?'#f4c568':'#73d9de'} strokeWidth="3"/>)}
  {nodes.map((n,i)=><g key={i}><rect x={i<7?6:326} y={n.y-15} width="228" height="30" rx="5" fill="#223c50" stroke="#48687e"/><text x={i<7?120:440} y={n.y+4} fill="#e4f2f7" fontSize="11" textAnchor="middle">{n.label}</text></g>)}
 </svg><div className="ac-form-grid"><label className="field">From<select value={source} onChange={e=>setSource(e.target.value)}><option value="">Choose source</option>{WIRING.map(p=><option key={p[0]}>{p[0]}</option>)}</select></label><label className="field">To<select value={target} onChange={e=>setTarget(e.target.value)}><option value="">Choose destination</option>{targets.map(p=><option key={p}>{p}</option>)}</select></label><button className="btn btn-primary" disabled={!source||!target} onClick={connect}>Connect virtually</button></div><p role="status">{done.length}/7 connections Â· {message}</p><button className="btn" onClick={()=>{setDone([]);setSource('');setTarget('');setMessage('')}}>Clear connections</button><p className="ac-small">Gold: conceptual power paths; cyan: signals. This is not a manufacturer's pinout or wiring authorization. Always remove real propellers before bench configuration.</p></>
}
function MathLab({id,onPass}:{id:string;onPass:()=>void}){
 const problem=MATH.find(m=>m.id===id)!;
 const [answer,setAnswer]=useState(''),[result,setResult]=useState<'correct'|'incorrect'|null>(null),[show,setShow]=useState(false);
 function check(){const ok=answer.trim()!==''&&Number.isFinite(Number(answer))&&Math.abs(Number(answer)-problem.answer)<=problem.tolerance;setResult(ok?'correct':'incorrect');if(ok)onPass()}
 return <div className="ac-inset"><h3>{problem.title}</h3><div className="ac-formula">{problem.formula}</div><p>{problem.prompt}</p><div className="ac-form-grid"><label className="field">Your answer ({problem.unit})<input type="number" step="any" value={answer} onChange={e=>{setAnswer(e.target.value);setResult(null)}}/></label><button className="btn btn-primary" onClick={check}>Check calculation</button><button className="btn" onClick={()=>setShow(v=>!v)}>{show?'Hide':'Show'} worked solution</button></div>{result&&<p role="status">{result==='correct'?'Correct.':'Try again. Check the formula and units.'}</p>}{show&&<p>{problem.working}</p>}</div>
}
function Transmitter({value,change,disabled=false}:{value:Controls;change:(v:Controls)=>void;disabled?:boolean}){
 return <div className="ac-transmitter"><svg role="img" aria-label="Mode 2 transmitter with left and right stick positions" viewBox="0 0 400 156"><rect x="12" y="8" width="376" height="140" rx="42" fill="#22394c" stroke="#587285"/>{[100,300].map(x=><g key={x}><circle cx={x} cy="78" r="46" fill="#142739" stroke="#6a899b"/><path d={`M${x-38} 78h76 M${x} 40v76`} stroke="#4c6779" strokeDasharray="4 4"/></g>)}<circle cx={100+value.yaw*33} cy={78-(value.throttle*2-1)*33} r="12" fill="#d2e8ef"/><circle cx={300+value.roll*33} cy={78-value.pitch*33} r="12" fill="#d2e8ef"/><text x="100" y="25" textAnchor="middle" fill="white" fontSize="11">THROTTLE / YAW</text><text x="300" y="25" textAnchor="middle" fill="white" fontSize="11">PITCH / ROLL</text></svg>
 <div className="ac-sliders">{(['throttle','yaw','pitch','roll'] as const).map(k=><label key={k}>{k} {Math.round(value[k]*100)}%<input aria-label={k} type="range" min={k==='throttle'?0:-1} max={1} step=".05" value={value[k]} disabled={disabled} onChange={e=>change({...value,[k]:+e.target.value})}/></label>)}</div><button className="btn" disabled={disabled} onClick={()=>change({...neutral,throttle:value.throttle})}>Centre directional sticks</button></div>
}
const SAFETY_CASES=[
 {prompt:'A motor mapping check is requested with propellers fitted.',correct:'Stop'},
 {prompt:'Frame dimensions have been recorded, but material strength and joints are unknown.',correct:'Stop'},
 {prompt:'A simulator-only exercise is ready, with no physical aircraft connected.',correct:'Virtual practice'},
 {prompt:'The battery is swollen and its charger settings are unknown.',correct:'Stop'},
 {prompt:'The custom aircraft has no documented flight authorization or engineering release.',correct:'Stop'}
];
function SafetyLab({onPass}:{onPass:()=>void}){
 const [answers,setAnswers]=useState<Record<number,string>>({}),[feedback,setFeedback]=useState('');
 function check(){const ok=SAFETY_CASES.every((s,i)=>answers[i]===s.correct);setFeedback(ok?'Correct decisions. Virtual risk exercise passed.':'Review the unresolved hazards. A real flight is always no-go in these scenarios.');if(ok)onPass()}
 return <div className="ac-inset"><h3>Ground inspection decision drill</h3><p>Classify each case as stop or virtual practice only. Neither answer authorizes flight.</p>{SAFETY_CASES.map((s,i)=><label className="field" key={s.prompt}>{s.prompt}<select value={answers[i]??''} onChange={e=>{setAnswers(old=>({...old,[i]:e.target.value}));setFeedback('')}}><option value="">Choose decision</option><option>Stop</option><option>Virtual practice</option></select></label>)}<button className="btn btn-primary" disabled={Object.keys(answers).length!==SAFETY_CASES.length} onClick={check}>Check decisions</button><p role="status">{feedback}</p></div>
}
function ControlPreview(){const [c,set]=useState(neutral);return <Transmitter value={c} change={set}/>}
function FlightLab({onPass}:{onPass:()=>void}){
 const [flight,setFlight]=useState(initialFlight),[control,setControl]=useState(neutral),[armed,setArmed]=useState(false);
 useEffect(()=>{if(!armed||flight.passed||flight.failed)return;const t=window.setInterval(()=>setFlight(s=>flightStep(s,control,.05)),50);return ()=>window.clearInterval(t)},[armed,control,flight.passed,flight.failed]);
 useEffect(()=>{if(flight.passed){setArmed(false);onPass()}else if(flight.failed)setArmed(false)},[flight.passed,flight.failed,onPass]);
 const reset=()=>{setArmed(false);setFlight(initialFlight());setControl(neutral)};
 return <><div className="ac-lab-grid"><div><svg className="ac-flight-map" role="img" aria-label="Virtual flight area with home and drone position" viewBox="0 0 320 320"><rect width="320" height="320" rx="8" fill="#122938"/>{Array.from({length:11},(_,i)=><g key={i} stroke="#2b4654"><path d={`M${10+i*30} 10v300 M10 ${10+i*30}h300`}/></g>)}<circle cx="160" cy="160" r="135" stroke="#f4c568" strokeDasharray="6 5" fill="none"/><circle cx="160" cy="160" r="30" stroke="#7bd4c8" fill="#1d504b"/><text x="160" y="204" textAnchor="middle" fill="#9ad6c9" fontSize="11">HOME / LANDING ZONE</text><g transform={`translate(${160+flight.x*15} ${160-flight.y*15}) rotate(${flight.heading})`}>{[0,60,120,180,240,300].map(a=><g key={a} transform={`rotate(${a})`}><path d="M0 0V-15" stroke="#d7e7f3" strokeWidth="3"/><circle cy="-15" r="4" fill="#91b4c7"/></g>)}<circle r="8" fill="#d8edf4"/><path d="M0 -10L-5 0H5Z" fill="#f4c568"/></g></svg>
 <div className="ac-metrics"><span>Altitude <b>{flight.alt.toFixed(1)} m</b></span><span>Heading <b>{flight.heading.toFixed(0)}Â°</b></span><span>Reserve <b>{flight.battery.toFixed(0)}%</b></span><span>Stable hover <b>{Math.min(5,flight.hold).toFixed(1)} / 5 s</b></span></div></div><div><h3>Virtual Mode 2 trainer</h3><p>Arm with throttle at zero. Raise throttle above centre to climb to 1â€“3 m; then centre throttle and hold within 2 m of home for five seconds. Return throttle to zero to land in the home zone.</p><Transmitter value={control} change={setControl} disabled={!armed}/><div className="btn-row"><button className="btn btn-primary" disabled={armed||flight.failed||flight.passed||control.throttle!==0} onClick={()=>setArmed(true)}>Arm simulation</button><button className="btn" onClick={reset}>Reset / stop simulation</button></div><p role="status">{flight.passed?'Virtual drill passed: hover and landing recorded.':flight.failed?'Virtual boundary or reserve exceeded. Reset and try again.':flight.hovered?'Hover completed. Land inside the home zone.':armed?'Simulation running.':'Simulation stopped.'}</p></div></div><p className="ac-small">Simplified assisted virtual motion, not SITL, real dynamics, actual battery state or pilot qualification. No hardware or telemetry is connected.</p></>
}
export function Academy({physical,parts,visualEdits,onBack}:{physical:Physical;parts:Assembly;visualEdits:VisualEdits;onBack:()=>void}){
 const {user,publicDemo}=useAuth();
 const storageKey='penrose-drone-academy-v1:'+(user?.id??'local');
 const [progress,setProgress]=useState(()=>{try{return restoreProgress(localStorage.getItem(storageKey))}catch{return {}}});
 const [storageOk,setStorageOk]=useState(true);
 const detailKey='penrose-drone-academy-detail-v1:'+(user?.id??'local');
 const [detail,setDetail]=useState(()=>{try{return restoreDetailed(localStorage.getItem(detailKey))}catch{return restoreDetailed(null)}});
 const [detailStorageOk,setDetailStorageOk]=useState(true);
 const aircraftKey='penrose-drone-academy-aircraft-r1:'+(user?.id??'local');
 const [aircraft,setAircraft]=useState(()=>{try{return restoreAircraft(localStorage.getItem(aircraftKey))}catch{return {}}});
 const [aircraftStorageOk,setAircraftStorageOk]=useState(true);
 useEffect(()=>{try{localStorage.setItem(aircraftKey,JSON.stringify(aircraft));setAircraftStorageOk(true)}catch{setAircraftStorageOk(false)}},[aircraft,aircraftKey]);
 const workshopKey='penrose-drone-academy-workshop-v1:'+(user?.id??'local');
 const [workshop,setWorkshop]=useState(()=>{try{return restoreWorkshop(localStorage.getItem(workshopKey))}catch{return []}});
 const [workshopStorageOk,setWorkshopStorageOk]=useState(true);
 useEffect(()=>{try{localStorage.setItem(workshopKey,JSON.stringify(workshop));setWorkshopStorageOk(true)}catch{setWorkshopStorageOk(false)}},[workshop,workshopKey]);
 const [view,setView]=useState<'detailed'|'foundation'|'workshop'>('detailed');
 const dc=detailedCounts(detail);
 useEffect(()=>{try{localStorage.setItem(detailKey,JSON.stringify(detail));setDetailStorageOk(true)}catch{setDetailStorageOk(false)}},[detail,detailKey]);
 const [active,setActive]=useState(()=>Math.min(12,dc.modules+1));
 const [mobileNav,setMobileNav]=useState(false);
 const [answers,setAnswers]=useState<number[]>([]);
 const [marked,setMarked]=useState(false);
 const module=curriculum[active-1],entry=progress[active]??emptyEntry(),complete=curriculum.filter(m=>progress[m.id]?.complete).length;
 useEffect(()=>{try{localStorage.setItem(storageKey,JSON.stringify(progress));setStorageOk(true)}catch{setStorageOk(false)}},[progress,storageKey]);
 const change=useCallback((p:Partial<Entry>)=>setProgress(old=>updateProgress(old,active,p)),[active]);
 function select(id:number){setActive(id);setAnswers([]);setMarked(false);setMobileNav(false)}
 const labPass=useCallback(()=>change({lab:true}),[change]);
 function submit(){const score=grade(active,answers);setMarked(true);change({score,passed:score===module.quiz.length})}
 function download(){const url=URL.createObjectURL(new Blob([JSON.stringify({schema:'drone-academy-v2',scope:'Educational self-study and simulation only; not certification or flight authorization',progress,detailedProgress:detail,aircraftUpdateProgress:aircraft,workshopProgress:workshop},null,2)],{type:'application/json'}));const a=document.createElement('a');a.href=url;a.download='drone-academy-learning-record.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000)}
 return <section className="academy">
  <header className="ac-hero"><div><button className="ac-back" onClick={onBack}>â† Back to Garage workbench</button><h2>Drone Engineering &amp; Piloting Academy</h2><p>12 modules Â· 36 detailed lessons Â· 12 core interactive labs Â· 12 current aircraft studies Â· aluminium hexacopter reference</p></div><div className="ac-stat"><strong>{view==='workshop'?workshop.length:view==='detailed'?dc.modules:complete}<small>/12</small></strong><span>{view==='workshop'?'3D practicals completed':view==='detailed'?'Detailed modules completed':'Foundation modules completed'}</span><progress max={12} value={view==='workshop'?workshop.length:view==='detailed'?dc.modules:complete} aria-label="Academy progress"/></div></header>
  <div className="ac-safety"><strong>Training only Â· Real-world flight status: NOT VALIDATED</strong><span>A matched propulsion candidate is documented; motor, battery and installation approval remain provisional. Simulated results and self-study records never approve the aircraft, pilot, manufacturing or flight. Verify Malawi permissions and obtain competent independent review.</span></div>
  <div className="ad-view-switch" aria-label="Academy learning paths"><button className={'btn '+(view==='detailed'?'btn-primary':'')} aria-pressed={view==='detailed'} onClick={()=>setView('detailed')}>Detailed lessons &amp; labs</button><button className={'btn '+(view==='foundation'?'btn-primary':'')} aria-pressed={view==='foundation'} onClick={()=>setView('foundation')}>Foundation &amp; original labs</button><button className={'btn '+(view==='workshop'?'btn-primary':'')} aria-pressed={view==='workshop'} onClick={()=>setView('workshop')}>3D practical workshop</button></div>
  <div className="ac-shell"><button className="btn ac-mobile-nav" aria-expanded={mobileNav} aria-controls="academy-module-list" onClick={()=>setMobileNav(v=>!v)}>{mobileNav?'Hide modules':'Choose module'} Â· {active}/12</button><nav id="academy-module-list" className={'ac-nav card'+(mobileNav?' ac-nav-open':'')} aria-label="Academy modules"><h3>Learning pathway</h3><p className="ac-small">Current aircraft studies: {Object.keys(aircraft).length}/12 passed</p><progress max={12} value={Object.keys(aircraft).length} aria-label="Aircraft study progress"/>{curriculum.map(m=><button key={m.id} aria-current={m.id===active?'step':undefined} className={m.id===active?'ac-active':''} onClick={()=>select(m.id)}><span className="ac-index">{String(m.id).padStart(2,'0')}</span><span>{m.title}<small>{view==='workshop'?(workshop.includes(m.id)?'Practical passed':'3D practical available'):view==='detailed'?(m.id<=dc.modules?'Completed':m.id===dc.modules+1?'Ready to complete':'Preview Â· previous module required'):(progress[m.id]?.complete?'Completed':m.id===1||progress[m.id-1]?.complete?'Ready to complete':'Preview Â· previous module required')}</small></span>{(view==='workshop'?workshop.includes(m.id):view==='detailed'?m.id<=dc.modules:progress[m.id]?.complete)&&<b>âœ“</b>}</button>)}<button className="btn" onClick={download}>Export learning record</button><p className="ac-small">Progress is stored on this browser only{publicDemo?' (shared demo profile)':''}. No confidential data.</p>{(!storageOk||!detailStorageOk||!aircraftStorageOk||!workshopStorageOk)&&<p role="alert">Browser storage unavailable; export before leaving.</p>}</nav>
  {view==='workshop'?<AcademyWorkshop moduleId={active} sourceParts={parts} sourceEdits={visualEdits} passed={workshop.includes(active)} onPass={()=>setWorkshop(p=>[...new Set([...p,active])])}/>:<article className="ac-lesson card" key={active}>
   <div className="ac-eyebrow">Module {active} of 12</div><h2>{module.title}</h2><p className="ac-lead">{module.goal}</p><button className="btn btn-primary" onClick={()=>setView('workshop')}>Open 3D practical Â· {workshop.includes(active)?'passed':'hands-on exercise'}</button><button className="btn" onClick={()=>document.getElementById('aircraft-update-study')?.scrollIntoView({block:'start'})}>Current aircraft study Â· {Object.prototype.hasOwnProperty.call(aircraft,active)?'passed':'not yet passed'} â†“</button>
   {view==='detailed'?<DetailedAcademy key={active} moduleId={active} progress={detail} onLesson={(id,a)=>setDetail(p=>recordLesson(p,id,a))} onLab={(id,v)=>setDetail(p=>recordLab(p,id,v))} onNext={()=>select(active+1)}/>:<>
   <div className="ac-sections">{module.theory.map(s=><section key={s.title}><h3>{s.title}</h3><p>{s.text}</p></section>)}</div>
   <label className="ac-check"><input type="checkbox" checked={entry.read} onChange={e=>change({read:e.target.checked})}/> I have studied the theory and can explain the main concepts.</label>
   <section className="ac-section"><h3>Interactive learning lab</h3>
   {active===1&&<><ControlPreview/><MathLab id="hover" onPass={labPass}/></>}
   {active===2&&<ComponentsLab physical={physical} onPass={labPass}/>}
   {active===3&&<MathLab id="electric" onPass={labPass}/>}
   {active===4&&<><AssemblyLab physical={physical} onPass={labPass}/><MathLab id="cg" onPass={()=>{}}/></>}
   {active===5&&<MathLab id="energy" onPass={labPass}/>}
   {active===6&&<WiringLab onPass={labPass}/>}
   {active===7&&<><ControlPreview/><p>Identify the four channels and explain why motor mapping and failsafes require model-specific verification.</p></>}
   {active===8&&<FlightLab onPass={labPass}/>}
   {active===9&&<><PhysicalView physical={physical}/><SafetyLab onPass={labPass}/></>}
   {active===10&&<FlightLab onPass={labPass}/>}
   {active===11&&<p>Draw a paper training-site boundary, home and alternate landing location. Record hazards, permission requirements and abort criteria in your notes.</p>}
   {active===12&&<p>Use the scenarios below to write a troubleshooting record: symptom, safe isolation, evidence, proposed diagnosis and reviewer.</p>}
   {LABS[active]&&<p className="ac-small" role="status">Required virtual lab: {entry.lab?'passed':'not yet passed'}</p>}
   </section>
   <section className="ac-section"><h3>Practical worksheet</h3>{module.practical.map((p,i)=><div className="ac-practical" key={p.title}><span>{i+1}</span><div><h4>{p.title}</h4><p>{p.text}</p></div></div>)}<label className="field">Learning observations (no confidential information)<textarea rows={4} maxLength={1500} value={entry.notes} onChange={e=>change({notes:e.target.value})}/></label><label className="ac-check"><input type="checkbox" checked={entry.exercise} onChange={e=>change({exercise:e.target.checked})}/> I completed the applicable paper/virtual practice and understand that any physical work requires competent review. This is self-reported, not real-world sign-off.</label></section>
   <section className="ac-section"><h3>Knowledge assessment</h3><p>All three questions must be correct. Retry after reviewing feedback.</p>{module.quiz.map((q,i)=><fieldset className="ac-question" key={q.question}><legend>{i+1}. {q.question}</legend>{q.options.map((option,j)=><label className="ac-check" key={j}><input type="radio" name={`academy-${active}-${i}`} checked={answers[i]===j} onChange={()=>{setAnswers(old=>{const next=[...old];next[i]=j;return next});setMarked(false)}}/>{option}</label>)}{marked&&<p className={answers[i]===q.correct?'ac-correct':'ac-incorrect'}>{answers[i]===q.correct?'Correct.':'Review: '+q.explanation}</p>}</fieldset>)}<button className="btn btn-primary" disabled={!module.quiz.every((_,i)=>Number.isInteger(answers[i]))} onClick={submit}>Mark assessment</button><p role="status">{entry.passed?'Assessment passed (3/3).':marked?`Score: ${entry.score}/3. Retry required.`:'Not yet passed.'}</p></section>
   <section className="ac-gate"><h3>Competency gate</h3><p>{module.checkpoint}</p><ul><li>{active===1||curriculum.filter(m=>m.id<active).every(m=>progress[m.id]?.complete)?'âœ“':'â—‹'} Previous modules complete</li><li>{entry.read?'âœ“':'â—‹'} Theory reviewed</li><li>{entry.exercise?'âœ“':'â—‹'} Practical learning acknowledged</li><li>{entry.passed?'âœ“':'â—‹'} Assessment 3/3</li>{LABS[active]&&<li>{entry.lab?'âœ“':'â—‹'} Required virtual lab passed</li>}</ul><button className="btn btn-primary" disabled={!canComplete(active,entry,progress)||entry.complete} onClick={()=>change({complete:true})}>{entry.complete?'Module completed':'Complete module'}</button>{entry.complete&&active<12&&<button className="btn" onClick={()=>select(active+1)}>Next module â†’</button>}<p className="ac-small">Academic completion only. No real-world approval is granted, even after 12/12 modules.</p></section>
   <details className="ac-section"><summary>References and real-world validation</summary><p>Independent verification is required for structure, propulsion, electrical assembly, firmware, pilot competence and operational authorization.</p><ul><li><a href="https://www.caa.gov.mw/regulations/" target="_blank" rel="noreferrer">Malawi Civil Aviation Authority regulations</a></li><li><a href="https://ardupilot.org/copter/docs/connect-escs-and-motors.html" target="_blank" rel="noreferrer">ArduPilot motor mapping and connection guidance</a></li><li><a href="https://ardupilot.org/copter/docs/checklist.html" target="_blank" rel="noreferrer">ArduPilot pre-flight checklist</a></li><li><a href="https://ardupilot.org/copter/docs/failsafe-battery.html" target="_blank" rel="noreferrer">ArduPilot battery failsafe</a></li></ul></details>
  </>}
  <AcademyAircraft key={active} moduleId={active} dimensions={physical.dimensions} progress={aircraft} onPass={(id,a)=>setAircraft(p=>passAircraft(id,a,p))}/>
  </article>}</div>
 </section>
}




