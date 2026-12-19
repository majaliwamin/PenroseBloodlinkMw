import {useEffect,useRef,useState} from 'react';
import type {Solid,Study} from './engineering';
import {extra,type bladeFlow,type timeline} from './transient';
import {gdt,type Settings} from './systems';
import {jointRates,type volume} from './volume';
type Config=Settings&typeof extra&{steps:number};
type Props={items:Solid[];s:Study;c:Config;tab:number;change:(patch:Partial<Config>)=>void};
type Flow=ReturnType<typeof bladeFlow>;
type Volume=ReturnType<typeof volume>;
type Events=ReturnType<typeof timeline>;
const fmt=(n:number)=>Number(n.toPrecision(5));
function Plane({r}:{r:Flow}){
 const [z,set]=useState(6);
 const ref=useRef<HTMLCanvasElement>(null);
 useEffect(()=>{
   const ctx=ref.current!.getContext('2d')!;
   for(let y=0;y<r.N;y++)for(let x=0;x<r.N;x++){
     const i=x+r.N*(y+z*r.N);
     ctx.fillStyle=r.mask[i]?'#11182e':'hsl('+Math.max(0,230-300*r.speed[i]/r.tip)+' 85% 53%)';
     ctx.fillRect(x,r.N-y-1,1,1);
   }
 },[r,z]);
 return <><strong>{r.rotors} rotors · {r.steps} steps · Blade rotation {fmt(r.angle)}° · {fmt(r.ms)} ms</strong>
 <canvas ref={ref} aria-label="Blade velocity field" width={r.N} height={r.N} style={{width:'100%',maxWidth:390,imageRendering:'pixelated'}}/>
 <label>Slice {z+1} / 13 <input type="range" min={0} max={12} value={z} onChange={e=>set(+e.target.value)}/></label>
 <p>Peak {fmt(Math.max(...r.peaks))} m/s · Tip {fmt(r.tip)} m/s · Black blades · Blue still air · Red ≥77% of tip speed. Cell size {fmt(r.h)} mm.</p></>
}
function Stress({r}:{r:Volume}){
 return <><strong>{r.elements} tetrahedra · {r.nodes} nodes · {r.iter} iterations · Relative residual {r.residual.toExponential(2)}</strong>
 <p>{r.joints} interface springs · {r.supports} support nodes · Cell size {fmt(r.h)} mm · {r.omitted} disconnected cells excluded. Unresolved groups {r.missing.join(', ')||'none'}.</p>
 {r.residual<=1e-5?<><strong>Peak displacement {fmt(r.tip)} mm</strong>
 <table className="data-table"><thead><tr><th>Group</th><th>Peak von Mises (MPa)</th></tr></thead><tbody>{r.peaks.map(([g,v])=><tr key={g}><td>{g}</td><td>{fmt(v)}</td></tr>)}</tbody></table></>:<p role="alert">No convergence. Results withheld.</p>}</>
}
function Runner({items,s,c,tab}:Props){
 const [data,show]=useState<Flow|Volume|Events>(),[active,run]=useState(false),[error,fail]=useState('');
 useEffect(()=>{
   if(!active)return;
   const worker=new Worker(new URL('./detail.worker.ts',import.meta.url),{type:'module'});
   worker.onmessage=e=>{if(e.data.error)fail(e.data.error);else show(e.data);run(false)};
   worker.onerror=()=>{fail('Worker failed');run(false)};
   worker.postMessage({items,s,c,tab});return ()=>worker.terminate();
 },[active,items,s,c,tab]);
 return <><button className="btn btn-primary" onClick={()=>{fail('');show(undefined);run(!active)}}>{active?'Cancel analysis':['Run blade CFD','Solve solid model','Check blade timing'][tab-12]}</button>
 {error&&<p role="alert">{error}</p>}
 {data&&('speed' in data?<Plane r={data}/>:'peaks' in data?<Stress r={data}/>:<>
 <strong>{data.length} pairs flagged by continuous check</strong>
 <table className="data-table"><thead><tr><th>Pair</th><th>Earliest interval (ms)</th><th>Finding</th></tr></thead><tbody>{data.map(v=><tr key={v.pair}><td>{v.pair}</td><td>{v.ms.toFixed(7)} – {v.end.toFixed(7)}</td><td>{v.confirmed?'Contact':'Review interval'}</td></tr>)}</tbody></table></>)}</>
}
const evidence={drawing:'Drawing ID',revision:'Drawing revision',feature:'Feature ID',datums:'Datum alignment record',instrument:'Instrument ID',calibration:'Calibration record',reviewer:'Reviewer reference',report:'External inspection report ID'};
export function Detail(props:Props){
 const {c,change,tab,s}=props;
 if(tab===15){
   const result=gdt(c);
   const keys=Object.keys(evidence) as (keyof typeof evidence)[];
   const missing=keys.filter(k=>!c[k].trim());
   function download(){
     const url=URL.createObjectURL(new Blob([JSON.stringify({status:'UNCERTIFIED',evidence:Object.fromEntries(keys.map(k=>[k,c[k]])),measurement:{points:c.points,x:c.tx,y:c.ty,zone:c.zone,uncertainty:c.guard},result},null,2)],{type:'application/json'}));
     const a=document.createElement('a');a.href=url;a.download='uncertified-inspection.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
   }
   return <><strong>Uncertified · {missing.length} missing references</strong>
   <p>Enter synthetic references only. The Garage cannot authenticate a calibration, reviewer or report. Sampled position results come from the GD&amp;T tab.</p>
   <div className="lab-fields">{keys.map(k=><label key={k} className="field">{evidence[k]}<input className="input" maxLength={100} value={c[k]} onChange={e=>change({[k]:e.target.value})}/></label>)}</div>
   <p>{result?'Sampled diameter '+fmt(result.position)+' mm · '+result.status:'No valid centre measurements'}</p>
   <button className="btn" onClick={download}>Export inspection record</button></>
 }
 return <>
 {tab===13?<>
 <p>Stationary components only. The frame uses {s.modulus} GPa. Adjust the frame and total motor load ({6*s.force} N) under Structural stress. Isotropic materials and three-axis interface springs are estimates. Coarse cells may bridge gaps or miss thin parts.</p>
 <div className="lab-fields">
 <label className="field">Support<select value={c.support} onChange={e=>change({support:+e.target.value})}><option value={0}>Centre clamp</option><option value={1}>Elastic landing pads</option></select></label>
 <label className="field">Interface model<select value={c.bolt} onChange={e=>change({bolt:+e.target.value})}><option value={0}>Uniform spring</option><option value={1}>Vertical fastener</option></select></label>
 {!!c.bolt&&(['boltE','areaNode','grip','boltNu'] as const).map(k=>{
   const [label,min,max]=({boltE:['Fastener modulus (GPa)',1,500],areaNode:['Effective area per link (mm²)',.01,1000],grip:['Grip length (mm)',.1,500],boltNu:['Fastener Poisson ratio',0,.49]} as const)[k];
   return <label className="field" key={k}>{label}<input className="input" type="number" step="any" min={min} max={max} value={c[k]} onChange={e=>change({[k]:Math.max(min,Math.min(max,+e.target.value))})}/></label>
 })}
 {(['armE','motorE','caseE','joint','pad'] as const).map(k=>{
   if((k==='pad'&&!c.support)||(k==='joint'&&c.bolt))return null;
   const spring=k==='joint'||k==='pad',min=spring?100:0.01,max=spring?1000000:500;
   return <label className="field" key={k}>{{armE:'Arms and legs',motorE:'Motor',caseE:'Other parts',joint:'Joint',pad:'Pad'}[k]} {spring?'(N/mm per node)':'(GPa)'}<input className="input" type="number" min={min} max={max} step="any" value={c[k]} onChange={e=>change({[k]:Math.max(min,Math.min(max,+e.target.value))})}/></label>
 })}
 {(['frameNu','armNu','motorNu','caseNu'] as const).map(k=><label key={k} className="field">{{frameNu:'Frame',armNu:'Arms and legs',motorNu:'Motor',caseNu:'Other parts'}[k]} Poisson ratio
 <input className="input" type="number" step="0.01" min={0} max={.49} value={c[k]} onChange={e=>change({[k]:Math.min(.49,Math.max(0,+e.target.value))})}/></label>)}</div>
 <p>Per link · Axial {fmt(jointRates(c)[2])} N/mm · Shear {fmt(jointRates(c)[0])} N/mm. Divide the total fastener area across participating links. Assumes vertical axes without slip or preload. Use measured inputs for your assembly.</p></>:<>
 <div className="lab-fields"><label className="field">Speed (rpm)<input className="input" type="number" value={c.rpm} onChange={e=>change({rpm:Math.max(0,Math.min(100000,+e.target.value))})}/></label>
 <label className="field">Even rotor phase (°)<input className="input" type="number" value={c.phase} onChange={e=>change({phase:Math.max(-360,Math.min(360,+e.target.value))})}/></label>
 {tab===12&&<><label className="field">Rotor station<select value={c.station} onChange={e=>change({station:+e.target.value})}><option value={6}>All six · 360°</option>{[0,1,2,3,4,5].map(i=><option key={i} value={i}>{i+1}</option>)}</select></label>
 {c.station!==6&&<label className="field">Solver steps<select value={c.steps} onChange={e=>change({steps:+e.target.value})}>{[80,160,320].map(i=><option key={i}>{i}</option>)}</select></label>}</>}</div>
 <p>{tab===12?(c.station===6?'Full revolution on a shared 65 × 65 × 13 lattice. ':'Single rotor partial turn on a 49 × 49 × 13 lattice. ')+'Pitched surfaces with RPM-dependent wall speed and imposed hover inflow below each disk. Coarse lattice. See Rotor airflow for separate blade estimates.':'Continuous conservative blade envelope checks against other blades and stationary parts over one turn. Equal speeds, alternating directions. Zero RPM checks the initial pose. Review intervals indicate possible contact that could not be ruled out.'}</p></>}
 <Runner key={JSON.stringify([props.items,s,c,tab])} {...props}/></>
}
