import {useMemo,useRef,useState} from 'react';
import {items,materials,type Physical,type Item} from './physical';
import {assemblyMesh,localMesh,shop,mountIssues,manufacturingIssues,mountNetMass,cuttingPlan,features,disposition,type Manufacturing,type Inspection,type Vec3,type Face} from './manufacturing';

const fmt=(n:number)=>Number(n.toFixed(3)).toLocaleString('en',{maximumFractionDigits:3});
const colors={aluminium:'#a9bfd0',abs:'#aa94d3',rubber:'#6b7688',steel:'#c4c6c8'};
function exportFile(name:string,content:string,type:string){
 const link=document.createElement('a'),url=URL.createObjectURL(new Blob([content],{type}));
 link.href=url;link.download=name;link.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
}
function NumberField({label,value,min=0,max=10000,set}:{label:string;value:number;min?:number;max?:number;set:(n:number)=>void}){
 const [text,input]=useState<string|null>(null);
 return <label className="field">{label}<input className="input" type="number" value={text??value} min={min} max={max} step="any" onChange={e=>{const v=e.target.value;input(v);const n=Number(v);if(v!==''&&Number.isFinite(n)&&n>=min&&n<=max)set(n)}} onBlur={()=>input(null)}/></label>;
}
function Model({p,selected,isolated}:{p:Physical;selected:string;isolated:boolean}){
 const [yaw,setYaw]=useState(35),[pitch,setPitch]=useState(35),[explode,setExplode]=useState(0);
 const mesh=useMemo(()=>assemblyMesh(p,explode/100),[p,explode]);
 const chosen=isolated?mesh.filter(f=>f.id===selected):mesh;
 const center=isolated?items(p.dimensions).find(r=>r.id===selected)?.center??[0,0,0]:[0,0,0];
 const project=([x,y,z]:Vec3)=>{
  const a=yaw*Math.PI/180,b=pitch*Math.PI/180;
  x-=center[0]*(1+explode/100);y-=center[1]*(1+explode/100);z-=center[2]*(1+explode/100);
  const u=x*Math.cos(a)-y*Math.sin(a),v=x*Math.sin(a)+y*Math.cos(a);
  return [u,v*Math.sin(b)-z*Math.cos(b),v*Math.cos(b)+z*Math.sin(b)];
 };
 const faces=chosen.map(f=>{const pts=f.points.map(project);return {...f,pts,depth:pts.reduce((s,p)=>s+p[2],0)/pts.length};}).sort((a,b)=>a.depth-b.depth);
 const vertices=faces.flatMap(f=>f.pts);
 const e=Math.max(1,...vertices.map(v=>Math.max(Math.abs(v[0]),Math.abs(v[1]))))*1.08;
 return <><svg className="mfg-viewport" aria-label="Dimension-based rotatable 3D component model" role="img" viewBox={[-e,-e,2*e,2*e].join(' ')}>
 {faces.map((f,i)=><polygon key={i} points={f.pts.map(v=>v.slice(0,2).join(',')).join(' ')} fill={f.id===selected?'#d8b769':colors[f.material]} stroke="#1f3245" strokeWidth={e/500} strokeLinejoin="round"><title>{f.id}</title></polygon>)}
 </svg><div className="physical-fields"><label>Azimuth {yaw}°<input type="range" aria-label="Azimuth" min={-180} max={180} value={yaw} onChange={e=>setYaw(+e.target.value)}/></label><label>Elevation {pitch}°<input type="range" aria-label="Elevation" min={0} max={90} value={pitch} onChange={e=>setPitch(+e.target.value)}/></label><label>Exploded separation {explode}%<input type="range" aria-label="Exploded separation" min={0} max={100} value={explode} onChange={e=>setExplode(+e.target.value)}/></label></div></>;
}
function Drawing({p,row}:{p:Physical;row:Item}){
 const ref=useRef<SVGSVGElement>(null);
 const mesh=localMesh(row,p.dimensions,shop(p).mount);
 const B=row.bounds,scale=130/Math.max(...B,1),m=shop(p).mount;
 const views:{name:string;axes:[number,number,number];cx:number;cy:number}[]=[{name:'PLAN (X/Y)',axes:[0,1,2],cx:135,cy:130},{name:'FRONT (X/Z)',axes:[0,2,1],cx:135,cy:300},{name:'SIDE (Y/Z)',axes:[1,2,0],cx:385,cy:300}];
 function renderView(v:typeof views[number]){
  const [a,b,c]=v.axes,x=B[a]*scale/2,y=B[b]*scale/2;
  const project=(f:Face)=>f.map(q=>[v.cx+q[a]*scale,v.cy-q[b]*scale].join(',')).join(' ');
  return <g key={v.name}><text x={v.cx} y={v.cy-76} textAnchor="middle" fontWeight="bold">{v.name}</text>
   {[...mesh].sort((f,g)=>f.reduce((s,q)=>s+q[c],0)/f.length-g.reduce((s,q)=>s+q[c],0)/g.length).map((f,i)=><polygon key={i} points={project(f)} fill="#f1f5f9" stroke="#334155" strokeWidth=".45"/>)}
   <path d={`M ${v.cx-x} ${v.cy+y+5} v 12 m 0 -6 h ${2*x} m 0 -6 v 12 M ${v.cx+x+5} ${v.cy-y} h 12 m -6 0 v ${2*y} m -6 0 h 12`} fill="none" stroke="#334155" strokeWidth=".7"/>
   <text x={v.cx} y={v.cy+y+28} textAnchor="middle">{fmt(B[a])} mm</text><text x={v.cx+x+25} y={v.cy} transform={`rotate(-90 ${v.cx+x+25} ${v.cy})`} textAnchor="middle">{fmt(B[b])} mm</text>
  </g>
 }
 const notes=features(row,p.dimensions,m).map(f=>f.label+': '+fmt(f.nominal)+' mm');
 return <><div className="mfg-drawing"><svg ref={ref} xmlns="http://www.w3.org/2000/svg" role="img" aria-label={'Draft orthographic drawing '+row.name} viewBox="0 0 560 450" style={{width:'100%',background:'white',color:'black',fontFamily:'Arial,sans-serif',fontSize:10}}><rect x="8" y="8" width="544" height="434" fill="white" stroke="#334155"/>
  <text x="22" y="27" fontSize="14" fontWeight="bold" fill="#162538">{row.name} / {row.id}</text><text x="22" y="41" fill="#92400e">DRAFT — NOT RELEASED FOR FABRICATION · mm · reference views, not print scale</text>
  {views.map(renderView)}<g transform="translate(310 65)"><text fontWeight="bold">FEATURE SCHEDULE</text>{notes.map((n,i)=><text key={n} y={18+i*14}>{n}</text>)}{row.id.startsWith('mount-')&&m.enabled&&<><text y={18+notes.length*14}>Pattern offset X/Y: {fmt(m.offsetX)} / {fmt(m.offsetY)} mm</text><text y={32+notes.length*14}>4 through holes · provisional</text></>}</g>
  <path d="M 8 410 H 552" stroke="#334155"/><text x="22" y="425">{materials[row.material].label} · draft tolerance ±{fmt(p.dimensions.tolerance)} mm</text><text x="22" y="437">Interfaces, fastening, edge distance and structural release require review.</text>
 </svg></div><div className="btn-row"><button className="btn" onClick={()=>{if(ref.current)exportFile(row.id+'-draft.svg',new XMLSerializer().serializeToString(ref.current),'image/svg+xml')}}>Download drawing (SVG)</button><button className="btn" onClick={()=>{const url=URL.createObjectURL(new Blob([ref.current?new XMLSerializer().serializeToString(ref.current):''],{type:'image/svg+xml'}));window.open(url,'_blank','noopener,noreferrer');setTimeout(()=>URL.revokeObjectURL(url),60000)}}>Open printable drawing</button></div></>;
}
function AssemblyDrawing({p}:{p:Physical}){
 const ref=useRef<SVGSVGElement>(null);
 const mesh=useMemo(()=>assemblyMesh(p),[p]);
 const verts=mesh.flatMap(f=>f.points);
 const lo=[0,1,2].map(i=>Math.min(...verts.map(v=>v[i]))),hi=[0,1,2].map(i=>Math.max(...verts.map(v=>v[i]))),size=hi.map((v,i)=>v-lo[i]);
 const scale=195/Math.max(...size,1);
 return <><div className="mfg-drawing"><svg ref={ref} xmlns="http://www.w3.org/2000/svg" role="img" aria-label="Draft assembly orthographic drawing" viewBox="0 0 560 390" style={{width:'100%',background:'white',fontFamily:'Arial,sans-serif',fontSize:10}}>
 <rect x="8" y="8" width="544" height="374" fill="white" stroke="#334155"/><text x="22" y="27" fontSize="14" fontWeight="bold">Aluminium hybrid / assembly</text><text x="22" y="41" fill="#92400e">DRAFT · no propulsion, payload contents or fastening detail · reference views (mm)</text>
 {([{a:0,b:1,c:2,x:145,y:175,label:'PLAN'},{a:0,b:2,c:1,x:420,y:175,label:'FRONT'}]).map(v=>{
 const project=(point:Vec3)=>[v.x+(point[v.a]-(lo[v.a]+hi[v.a])/2)*scale,v.y-(point[v.b]-(lo[v.b]+hi[v.b])/2)*scale];
 return <g key={v.label}><text x={v.x} y="62" textAnchor="middle" fontWeight="bold">{v.label}</text>{[...mesh].sort((a,b)=>a.points.reduce((s,q)=>s+q[v.c],0)/a.points.length-b.points.reduce((s,q)=>s+q[v.c],0)/b.points.length).map((f,i)=><polygon key={i} points={f.points.map(q=>project(q).join(',')).join(' ')} fill={colors[f.material]} stroke="#334155" strokeWidth=".4"/>)}<text x={v.x} y="292" textAnchor="middle">Width {fmt(size[v.a])} mm · height {fmt(size[v.b])} mm</text></g>
 })}
 <path d="M 8 330 H 552" stroke="#334155"/><text x="22" y="347">Nominal envelope X/Y/Z: {size.map(fmt).join(' × ')} mm</text><text x="22" y="362">Six identical rotor arms · provisional interchangeable motor plates</text><text x="22" y="375">Not a release drawing. No airworthiness or interface verification.</text>
 </svg></div><button className="btn" onClick={()=>{if(ref.current)exportFile('hybrid-assembly-draft.svg',new XMLSerializer().serializeToString(ref.current),'image/svg+xml')}}>Download assembly drawing (SVG)</button></>;
}
function InspectionForm({p,row,onSave}:{p:Physical;row:Item;onSave:(key:string,r:Inspection)=>void}){
 const [feature,select]=useState('length');
 const list=features(row,p.dimensions,shop(p).mount),f=list.find(x=>x.id===feature)??list[0];
 if(!f)return null;
 return <><label className="field">Inspection feature<select value={f.id} onChange={e=>select(e.target.value)}>{list.map(x=><option key={x.id} value={x.id}>{x.label}</option>)}</select></label><InspectionEntry key={row.id+':'+f.id+':'+f.nominal+':'+p.dimensions.tolerance+':'+JSON.stringify(shop(p).inspections[row.id+':'+f.id]??null)} nominal={f.nominal} tolerance={p.dimensions.tolerance} record={shop(p).inspections[row.id+':'+f.id]} save={r=>onSave(row.id+':'+f.id,r)}/></>;
}
function InspectionEntry({nominal,tolerance,record,save}:{nominal:number;tolerance:number;record?:Inspection;save:(r:Inspection)=>void}){
 const [actual,setActual]=useState(record?.actual.toString()??''),[uncertainty,setU]=useState(record?.uncertainty.toString()??'');
 const [meta,setMeta]=useState({instrument:record?.instrument??'',calibration:record?.calibration??'',reference:record?.reference??'',reviewer:record?.reviewer??'',date:record?.date??'',notes:record?.notes??''});
 const valid=actual.trim()!==''&&uncertainty.trim()!==''&&[+actual,+uncertainty].every(v=>Number.isFinite(v)&&v>=0&&v<=100000)&&['instrument','calibration','reference','reviewer','date'].every(k=>meta[k as keyof typeof meta].trim());
 return <><p>Nominal <strong>{fmt(nominal)} mm</strong> · draft tolerance ±{fmt(tolerance)} mm</p>{record&&<p>Recorded: {fmt(record.actual)} ± {fmt(record.uncertainty)} mm · {disposition(record,nominal,tolerance)}</p>}
 <div className="physical-fields"><label className="field">Measured value (mm)<input className="input" type="number" min="0" value={actual} onChange={e=>setActual(e.target.value)}/></label><label className="field">Measurement uncertainty (± mm)<input className="input" min="0" type="number" value={uncertainty} onChange={e=>setU(e.target.value)}/></label>{(['instrument','calibration','reference','reviewer','date','notes'] as const).map(k=><label className="field" key={k}>{({instrument:'Instrument ID',calibration:'Calibration reference',reference:'Drawing / revision reference',reviewer:'Inspector identifier',date:'Inspection date',notes:'Notes'})[k]}<input className="input" type={k==='date'?'date':'text'} maxLength={k==='notes'?500:100} value={meta[k]} onChange={e=>setMeta({...meta,[k]:e.target.value})}/></label>)}</div>
 <button className="btn btn-primary" disabled={!valid} onClick={()=>{if(valid)save({nominal,tolerance,actual:+actual,uncertainty:+uncertainty,...meta})}}>Record inspection</button><p className="hint">Save the project revision to retain the record. A new measurement replaces the current draft entry; prior saved revisions remain immutable.</p></>;
}
export function ManufacturingStudio({value,set,initialExpanded=false}:{value:Physical;set:(v:Physical)=>void;initialExpanded?:boolean}){
 const [open,setOpen]=useState(initialExpanded),[tab,setTab]=useState('Model & drawings'),[selected,select]=useState('arm-0'),[isolated,isolate]=useState(false),[drawingMode,setDrawingMode]=useState('Component');
 const d=value.dimensions,mfg=shop(value),m=mfg.mount,s=mfg.stock,issues=manufacturingIssues(value);
 const rows=useMemo(()=>items(d).filter(r=>r.bounds.every(v=>v>0)),[d]),row=rows.find(r=>r.id===selected)??rows[0];
 const cut=useMemo(()=>open&&tab==='Cutting'&&!issues.length?cuttingPlan(value):null,[value,open,tab,issues.length]);
 const patch=(p:Partial<Manufacturing>)=>set({...value,manufacturing:{...mfg,...p}});
 const inspect=(key:string,r:Inspection)=>patch({inspections:{...mfg.inspections,[key]:r}});
 const exportPlan=()=>exportFile('manufacturing-draft.json',JSON.stringify({schema:'manufacturing-draft-v1',scope:'Planning only; not released',physical:value,cutting:cuttingPlan(value)},null,2),'application/json');
 return <section className="card physical-panel mfg-studio"><div className="garage-panel-head"><div><h3>Manufacturing &amp; Physical Assembly Studio</h3><p>Dimension-based geometry, stock planning and inspection evidence.</p></div><button className="btn" aria-expanded={open} onClick={()=>setOpen(!open)}>{open?'Collapse':'Open manufacturing studio'}</button></div>
 {open&&<><p className="banner banner-warn">Draft only. Geometry represents nominal stock and selected features; joints, tolerances, fit, motor and battery interfaces require independent verification. No manufacturing or flight approval.</p>
 <div className="btn-row">{['Model & drawings','Motor mounts','Cutting','Inspection'].map(t=><button className="btn" key={t} aria-pressed={tab===t} onClick={()=>setTab(t)}>{t}</button>)}</div>
 {issues.length>0&&<p className="banner banner-warn">{issues.join(' ')} Correct these inputs before saving or generating fabrication plans.</p>}
 {(tab==='Model & drawings'||tab==='Inspection')&&row&&<label className="field">Assembly component<select value={row.id} onChange={e=>select(e.target.value)}>{rows.map(r=><option key={r.id} value={r.id}>{r.name}</option>)}</select></label>}
 {tab==='Model & drawings'&&!issues.length&&row&&<><label><input type="checkbox" checked={isolated} onChange={e=>isolate(e.target.checked)}/> Isolate selected component</label><div className="mfg-grid"><div><Model p={value} selected={row.id} isolated={isolated}/><p className="hint">Square tube bores, tessellated round tubes, closed enclosure walls and plate holes appear in the model. Fastener allowances are not modeled.</p></div><div><div className="btn-row">{['Component','Assembly'].map(v=><button key={v} className="btn" aria-pressed={drawingMode===v} onClick={()=>setDrawingMode(v)}>{v} drawing</button>)}</div>{drawingMode==='Component'?<Drawing p={value} row={row}/>:<AssemblyDrawing p={value}/>}</div></div></>}
 {tab==='Motor mounts'&&<><h4>Interchangeable motor plate pattern</h4><label><input type="checkbox" checked={m.enabled} onChange={e=>patch({mount:{...m,enabled:e.target.checked}})}/> Display provisional four-hole pattern</label><div className="physical-fields">{(['pitchX','pitchY','diameter','offsetX','offsetY'] as const).map(k=><NumberField key={k} label={({pitchX:'Hole pitch X (mm)',pitchY:'Hole pitch Y (mm)',diameter:'Hole diameter (mm)',offsetX:'Pattern offset X (mm)',offsetY:'Pattern offset Y (mm)'})[k]} value={m[k]} min={k.startsWith('offset')?-5000:.01} max={5000} set={n=>patch({mount:{...m,[k]:n}})}/>)}</div>
 {!mountIssues(d,m).length&&<p>Nominal plate net mass: {fmt(mountNetMass(d,m))} g each · all six plates share this pattern. The physical planner retains gross stock mass.</p>}<p>Motor specification remains unselected. The check excludes overlapping holes and plate-edge breakthrough only; it does not establish adequate fastener edge distance or capacity.</p></>}
 {tab==='Cutting'&&<><div className="physical-fields">{(['squareLength','roundLength','sheetWidth','sheetLength','kerf','trim'] as const).map(k=><NumberField key={k} label={({squareLength:'Square tube stock length (mm)',roundLength:'Round tube stock length (mm)',sheetWidth:'Sheet width (mm)',sheetLength:'Sheet length (mm)',kerf:'Kerf per cut (mm)',trim:'End / edge trim (mm)'})[k]} value={s[k]} min={k==='kerf'||k==='trim'?0:1} max={100000} set={n=>patch({stock:{...s,[k]:n}})}/>)}</div><p className="hint">Exact minimum-bar search for the six-piece tube groups. Sheet layout uses a deterministic guillotine first-fit heuristic with 90° rotation; not globally optimal. Confirm separate stock sizes with suppliers. Waste includes kerf and trim.</p>
 {cut&&<><div className="mfg-grid">{([{label:'Square tube',result:cut.square,stock:s.squareLength},{label:'Round landing tube',result:cut.round,stock:s.roundLength}]).map(g=><div className="mfg-stock" key={g.label}><h4>{g.label} · {g.result.bars.length} stock bars</h4>{g.result.bars.map((b,i)=><div key={i}><div>Bar {i+1} · remaining {fmt(b.remaining)} mm</div><div className="mfg-bar">{b.cuts.map(c=><span key={c.id} style={{width:100*c.length/g.stock+'%'}} title={c.id+' '+fmt(c.length)+' mm'}/>)}</div><small>{b.cuts.map(c=>c.id+' '+fmt(c.length)+' mm').join(' · ')}</small></div>)}{g.result.unplaced.length>0&&<p className="banner banner-warn">Does not fit: {g.result.unplaced.map(c=>c.id).join(', ')}</p>}</div>)}</div>
 {cut.sheets.map(group=><div key={group.key} className="mfg-stock"><h4>{group.key} · {group.sheets.length} stock sheets · non-part area {fmt(group.waste/1e6)} m²</h4><div className="mfg-sheet-grid">{group.sheets.map((sheet,i)=><div key={i}><svg viewBox={`0 0 ${s.sheetWidth} ${s.sheetLength}`} role="img" aria-label={group.key+' stock sheet '+(i+1)}><rect width={s.sheetWidth} height={s.sheetLength} fill="#25364b"/>{sheet.placements.map(c=><rect key={c.id} x={c.x} y={c.y} width={c.width} height={c.length} fill="#a5bed0" stroke="#14283a" strokeWidth={Math.min(s.sheetWidth,s.sheetLength)/200}><title>{c.id} · {fmt(c.width)} × {fmt(c.length)} mm</title></rect>)}</svg><small>Sheet {i+1}: {sheet.placements.map(c=>c.id+' ('+fmt(c.width)+' × '+fmt(c.length)+' mm)').join(' · ')}</small></div>)}</div>{group.unplaced.length>0&&<p className="banner banner-warn">Does not fit: {group.unplaced.map(c=>c.id).join(', ')}</p>}</div>)}</>}
 </>}
 {tab==='Inspection'&&!issues.length&&row&&<><InspectionForm key={row.id} p={value} row={row} onSave={inspect}/><h4>Current revision inspection register</h4><div className="physical-table"><table><thead><tr><th>Feature</th><th>Nominal</th><th>Measured ± uncertainty</th><th>Result</th><th>Evidence</th></tr></thead><tbody>{Object.entries(mfg.inspections).map(([key,r])=>{const [id,fid]=key.split(':'),part=rows.find(x=>x.id===id),f=part&&features(part,d,m).find(x=>x.id===fid);return <tr key={key}><td>{key}</td><td>{fmt(r.nominal)} mm</td><td>{fmt(r.actual)} ± {fmt(r.uncertainty)} mm</td><td>{f?disposition(r,f.nominal,d.tolerance):'Feature no longer present'}</td><td>{r.instrument} · {r.calibration} · {r.reference} · {r.date}</td></tr>})}</tbody></table></div></>}
 <button className="btn" disabled={!!issues.length} onClick={exportPlan}>Export manufacturing draft (JSON)</button><p className="hint">Changes are part of the existing Garage revision. No operational aircraft or clinical records are modified.</p></>}
 </section>;
}

