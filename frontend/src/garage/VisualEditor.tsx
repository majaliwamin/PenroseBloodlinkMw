import {useState,type Dispatch,type SetStateAction} from 'react';
import {patchVisual,visualDefault,type VisualComponent,type VisualEdits} from './visualEdits';
export function VisualEditor({components,selected,select,edits,setEdits}:{components:readonly VisualComponent[];selected:string|null;select:(v:string|null)=>void;edits:VisualEdits;setEdits:Dispatch<SetStateAction<VisualEdits>>}){
 const [filter,setFilter]=useState('');
 const item=components.find(c=>c.id===selected);
 const current=item?edits[item.id]??visualDefault():null;
 const list=components.filter(c=>c.id===selected||c.label.toLowerCase().includes(filter.toLowerCase()));
 return <details className="lab-tools visual-component-editor" open><summary>Individual component editor</summary>
 <p className="hint">Select a removable module, station or individual model piece. Click the 3D model or search here. Changes are visual overrides, separate from the engineering calculations.</p>
 <label className="field">Search components<input type="search" value={filter} onChange={e=>setFilter(e.target.value)} placeholder="e.g. motor 3, bracket, hub"/></label>
 <label className="field">Individual component<select value={item?.id??''} onChange={e=>select(e.target.value||null)}><option value="">Choose a component</option>{['assembly','detail','connection'].map(kind=><optgroup key={kind} label={kind==='assembly'?'Removable subassemblies and rotor stations':kind==='connection'?'Electrical connections':'Individual model pieces'}>{list.filter(c=>c.kind===kind).map(c=><option key={c.id} value={c.id}>{c.label}{edits[c.id]?.installed===false?' · removed':''}</option>)}</optgroup>)}</select></label>
 {item&&current&&<><strong>{item.label}</strong><div className="btn-row"><button className="btn btn-sm" onClick={()=>setEdits(old=>patchVisual(old,item.id,{installed:!current.installed}))}>{current.installed?'Remove component':'Restore component'}</button><button className="btn btn-sm" onClick={()=>setEdits(old=>{const n={...old};delete n[item.id];return n})}>Reset component</button></div>
 {item.kind==='connection'?<p className="hint">Connection position is bound to both hosts to prevent dangling ends.</p>:null}
 {item.kind!=='connection'&&(['x','y','z','scale','angle'] as const).map(k=><label key={k}>{k}<input type="range" aria-label={'Individual '+k} min={k==='angle'?-180:k==='scale'?.4:-2} max={k==='angle'?180:k==='scale'?1.6:2} step={k==='angle'?1:.05} value={current[k]} onChange={e=>setEdits(old=>patchVisual(old,item.id,{[k]:+e.target.value}))}/><output>{current[k]}</output></label>)}
 <label>Finish <input type="color" aria-label="Individual component finish" value={current.color||'#8495a5'} onChange={e=>setEdits(old=>patchVisual(old,item.id,{color:e.target.value}))}/><button className="btn btn-sm" onClick={()=>setEdits(old=>patchVisual(old,item.id,{color:''}))}>Original finish</button></label></>}
 <p className="hint">{components.length} editable units/pieces · cable endpoints follow their host components; in exploded view, connections are intentionally detached. Use Service access to open cases, drawers and cable covers before inspection.</p></details>
}
