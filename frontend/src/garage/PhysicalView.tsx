import {useState} from 'react';
import {initialEntry,materials,physicalSummary,physicalIssues,type Physical,type Dimensions,type RecordEntry,type Item} from './physical';

const fields: [keyof Dimensions,string][]=[
 ['armLength','Arm length'],['armWidth','Square arm outside width'],['armWall','Arm wall'],['frameWidth','Central plate width'],['plateThickness','Central plate thickness'],['mountWidth','Motor plate width'],['mountThickness','Motor plate thickness'],['landingLength','Skid length'],['landingHeight','Upright length'],['landingDiameter','Landing tube diameter'],['landingWall','Landing tube wall'],['trayLength','Battery tray length'],['trayWidth','Battery tray width'],['trayThickness','Battery tray thickness'],['trayOffset','Battery tray X offset'],['payloadLength','Payload enclosure length'],['payloadWidth','Payload enclosure width'],['payloadHeight','Payload enclosure height'],['payloadWall','Payload wall'],['housingLength','ABS housing length'],['housingWidth','ABS housing width'],['housingHeight','ABS housing height'],['housingWall','ABS wall'],['padWidth','Rubber pad width'],['padThickness','Rubber pad thickness'],['fastenerMass','Fastener allowance (g/arm)'],['tipForce','Illustrative arm tip load (N)'],['tolerance','Draft measurement tolerance'],['propDiameter','Provisional prop diameter (optional)']
];
const fmt=(n:number,digits=1)=>n.toLocaleString('en',{maximumFractionDigits:digits});
function Layout({rows,dimensions:d}:{rows:Item[];dimensions:Dimensions}){
 const extent=Math.max(1,...rows.map(r=>Math.hypot(r.center[0],r.center[1])+Math.hypot(r.bounds[0],r.bounds[1])/2),d.propDiameter===null?0:d.frameWidth/2+d.armLength+d.propDiameter/2)*1.1;
 return <svg role="img" aria-label="Parametric airframe plan in millimetres" viewBox={[-extent,-extent,extent*2,extent*2].join(' ')} style={{width:'100%',maxHeight:420,background:'#182538',borderRadius:12}}>
  {rows.filter(r=>r.bounds.every(v=>v>0)).sort((a,b)=>a.center[2]-b.center[2]).map(r=><rect key={r.id} x={-r.bounds[0]/2} y={-r.bounds[1]/2} width={r.bounds[0]} height={r.bounds[1]} transform={`translate(${r.center[0]} ${r.center[1]}) rotate(${r.angle*180/Math.PI})`} fill={r.material==='aluminium'?'#829ab3':r.material==='abs'?'#a992db':'#575d6e'} stroke="#dde7f0" strokeWidth={2}><title>{r.name}: {r.size}</title></rect>)}
  {d.propDiameter!==null&&rows.filter(r=>r.id.startsWith('mount-')).map(r=><circle key={r.id} cx={r.center[0]} cy={r.center[1]} r={d.propDiameter!/2} fill="none" stroke="#f8c881" strokeWidth={2} strokeDasharray="8 5"/>)}
 </svg>
}
export function PhysicalPanel({value,set,initialExpanded=false}:{value:Physical;set:(v:Physical)=>void;initialExpanded?:boolean}){
 const [expanded,expand]=useState(initialExpanded);
 const [selected,select]=useState('arm-0');
 const s=physicalSummary(value),d=value.dimensions,issues=physicalIssues(d);
 const item=s.rows.find(r=>r.id===selected),record=value.records[selected]??initialEntry;
 const update=(patch:Partial<RecordEntry>)=>set({...value,records:{...value.records,[selected]:{...record,...patch}}});
 function download(){
  const blob=new Blob([JSON.stringify({schema:'hybrid-physical-planning-v1',scope:'Preliminary planning only; not manufacturing release',physical:value,summary:s},null,2)],{type:'application/json'});
  const url=URL.createObjectURL(blob);const a=document.createElement('a');a.href=url;a.download='hybrid-airframe-planning.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
 }
 return <section className="card physical-panel">
  <div className="garage-panel-head"><div><h3>Aluminium hybrid · physical assembly</h3><p>Millimetre-based planning model, separate from the legacy concept simulations.</p></div><button className="btn" aria-expanded={expanded} onClick={()=>expand(!expanded)}>{expanded?'Collapse':'Open assembly planner'}</button></div>
  {expanded&&<>
   <p className="banner banner-warn">Provisional dimensions and material properties. No motor, battery or propeller is selected. Not a fabrication release or flight approval.</p>
   <div className="physical-metrics"><div><small>Estimated frame parts</small><strong>{fmt(s.total/1000,3)} kg</strong></div><div><small>Measured subset ({s.known}/{s.rows.length})</small><strong>{fmt(s.measured/1000,3)} kg</strong></div><div><small>Quoted subtotal ({s.priced}/{s.rows.length})</small><strong>MWK {fmt(s.cost,0)}</strong></div><div><small>Assembled</small><strong>{s.assembled}/{s.rows.length}</strong></div></div>
   <div className="physical-layout"><div><Layout rows={s.rows} dimensions={d}/><p className="hint">Plan view: component envelopes only. Unspecified interfaces, bolt holes, battery, payload and propulsion excluded.</p></div><div><h4>Geometry parameters (mm unless marked)</h4><div className="physical-fields">{fields.map(([k,label])=><label className="field" key={k}>{label}<input className="input" type="number" min={k==='trayOffset'?-5000:0.01} max={5000} step="any" value={d[k]??''} onChange={e=>{const n=e.target.value===''?null:Number(e.target.value);if(n===null&&k==='propDiameter')set({...value,dimensions:{...d,[k]:null}});else if(n!==null&&Number.isFinite(n)&&(k==='trayOffset'?n>=-5000:n>0)&&n<=5000)set({...value,dimensions:{...d,[k]:n}})}}/></label>)}</div></div></div>
   {issues.length>0?<p className="banner banner-warn">{issues.join(' ')}</p>:<>
    <h4>Preliminary structural screen</h4><p>Ideal fixed-root hollow square cantilever, static tip load only. No joint, fatigue, torsion, buckling or vibration verification.</p>
    <p>Calculated bending stress: <strong>{fmt(s.beam!.stress,2)} MPa</strong> · tip deflection: <strong>{fmt(s.beam!.deflection,2)} mm</strong> · {s.beam!.stress>=materials.aluminium.yield?'Reference yield exceeded':'Below reference yield only; safety not established'}.</p>
    <p>Nominal adjacent rotor envelope gap: {s.clearance===null?'Pending propeller diameter':fmt(s.clearance)+' mm'+(s.clearance<=0?' — overlap/contact':' — no nominal disk overlap; other clearance not assessed')}.</p>
    <p>Estimated frame-part centre of mass (X, Y, Z, mm): {s.cg?.map(v=>fmt(v,2)).join(', ')}. Not the take-off centre of gravity.</p>
    <details><summary>Material planning properties</summary><ul>{Object.values(materials).map(m=><li key={m.label}>{m.label} · {m.density} kg/m³ {'modulus' in m&&`· E = ${m.modulus/1000} GPa · reference yield ${m.yield} MPa`}</li>)}</ul><p>Aluminium reference: <a href="https://semetalgroup.com/wp-content/uploads/2025/04/Aluminum-6061-Date-sheet.pdf" target="_blank" rel="noreferrer">6061 extrusion data sheet</a>. All values require supplier verification; ABS and rubber densities are planning assumptions.</p></details>
    <h4>Bill of materials &amp; draft cutting list</h4><p className="hint">Each row is a single item or named hardware allowance. Prices are user-entered MWK quotes, not market prices. Offcuts, machining, labour and unspecified hardware not included.</p>
    <div className="physical-table"><table><thead><tr><th>Component</th><th>Material</th><th>Stock dimensions</th><th>Est. g</th><th>Actual g</th><th>MWK</th><th>Status</th></tr></thead><tbody>{s.rows.map(r=>{const e=value.records[r.id]??initialEntry;return <tr key={r.id}><td><button className="link-btn" onClick={()=>select(r.id)}>{r.name}</button></td><td>{materials[r.material].label}</td><td>{r.size}</td><td>{fmt(r.massG)}</td><td>{e.massG??'—'}</td><td>{e.priceMwk??'—'}</td><td>{e.status}</td></tr>})}</tbody></table></div>
    <div className="physical-record"><h4>Actual measurement &amp; assembly record</h4><label className="field">Component<select value={selected} onChange={e=>select(e.target.value)}>{s.rows.map(r=><option key={r.id} value={r.id}>{r.name}</option>)}</select></label>
    {item&&<><div className="physical-fields"><label className="field">Status<select value={record.status} onChange={e=>update({status:e.target.value as RecordEntry['status']})}><option>Planned</option><option>In progress</option><option>Assembled</option></select></label>{([['massG','Actual mass (g)'],['lengthMm','Actual primary length (mm)'],['priceMwk','Quoted cost (MWK)']] as const).map(([k,label])=><label className="field" key={k}>{label}<input className="input" type="number" min={0} disabled={k==='lengthMm'&&!item.length} value={record[k]??''} onChange={e=>{const n=e.target.value===''?null:Number(e.target.value);if(n===null||(Number.isFinite(n)&&n>=0&&n<=1000000000))update({[k]:n})}}/></label>)}</div>
    <p>Mass difference: {record.massG===null?'Not measured':fmt(record.massG-item.massG)+' g'} · Length comparison: {!item.length||record.lengthMm===null?'Not measured':fmt(record.lengthMm-item.length,2)+' mm — '+(Math.abs(record.lengthMm-item.length)<=d.tolerance?'within draft tolerance':'outside draft tolerance')}.</p>
    <label className="field">Notes (measurement method, instrument, stock grade)<textarea maxLength={500} value={record.notes} onChange={e=>update({notes:e.target.value})}/></label></>}
    </div></>}
   <button className="btn" onClick={download}>Export planning record (JSON)</button>
   <p className="hint">Use Save revision above to persist this planner with the current Garage project. Records are concept planning only; no operational aircraft updates.</p>
  </>}
 </section>
}

