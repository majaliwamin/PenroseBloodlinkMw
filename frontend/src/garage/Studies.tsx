import {Detail} from './Detail';
import {extra} from './transient';
import {settings} from './systems';
import {SystemsPanel} from './SystemsPanel';
import {useState,useMemo,useEffect,useRef} from 'react';
import {beam,bounds,inspect,sweep,type flow} from './numerical';
import {PARTS} from './model';
import type {Solid,Study} from './engineering';

export const options={...extra,...settings,grid:24,steps:80,elements:12,group:0,dx:0,dy:0,dz:100,axis:0,nominal:100,tolerance:.1,reading:100,uncertainty:.02};
type Config=typeof options;
type Props={items:Solid[];s:Study;config:Config;set:(v:Config)=>void;tab:number};
function FieldMap({result}:{result:ReturnType<typeof flow>}){
 const {N,mask,speed}=result;
 const [z,choose]=useState(N/2);
 const ref=useRef<HTMLCanvasElement>(null);
 useEffect(()=>{
   const ctx=ref.current!.getContext('2d')!;
   for(let y=0;y<N;y++)for(let x=0;x<2*N;x++){
     const p=x+2*N*(y+z*N);
     ctx.fillStyle=mask[p]?'#121828':'hsl('+Math.max(0,240-speed[p]*120)+' 80% 54%)';
     ctx.fillRect(x,N-y-1,1,1);
   }
 },[N,mask,speed,z]);
 return <><canvas ref={ref} width={N*2} height={N} style={{width:'100%',maxWidth:620,imageRendering:'pixelated'}} aria-label="Normalized velocity slice"/>
 <label>Horizontal slice {z+1} / {N} <input type="range" min={0} max={N-1} value={z} onChange={e=>choose(+e.target.value)}/></label>
 <p>Blue 0 · Green 1× inlet · Red ≥2× inlet · Black solid. Flow from left to right.</p>
 <p>{result.occupied} solid cells · {result.h.toFixed(2)} mm grid · Last maximum normalized speed change {result.change.toExponential(2)}. Convergence unverified.</p></>
}
function CFD({items,config}:{items:Solid[];config:Config}){
 const [result,show]=useState<ReturnType<typeof flow>>();
 const [error,fail]=useState('');
 const [active,run]=useState(false);
 useEffect(()=>{
   if(!active)return;
   const worker=new Worker(new URL('./flow.worker.ts',import.meta.url),{type:'module'});
   worker.onmessage=e=>{if(e.data.error)fail(e.data.error);else show(e.data);run(false)};
   worker.onerror=()=>{fail('Solver worker unavailable');run(false)};
   worker.postMessage({items,...config});
   return ()=>worker.terminate();
 },[active,items,config]);
 return <><button className="btn btn-primary" onClick={()=>{show(undefined);fail('');run(!active)}}>{active?'Cancel CFD':'Run CFD'}</button>
 {error&&<p role="alert">{error}</p>}{result&&<FieldMap result={result}/>}</>
}
export function Studies({items,s,config:c,set,tab}:Props){
 const group=PARTS[c.group].id;
 const selected=items.filter(b=>b.group===group);
 const put=(k:keyof Config,n:number)=>set({...c,[k]:n});
 const number=(k:keyof Config,name:string,min=-100000,max=100000)=><label className="field">{name}<input className="input" type="number" step="any" min={min} max={max} value={c[k]} onChange={e=>put(k,Math.min(max,Math.max(min,+e.target.value)))}/></label>;
 const list=(k:keyof Config,name:string,values:number[])=><label className="field">{name}<select value={c[k]} onChange={e=>put(k,+e.target.value)}>{values.map(v=><option key={v}>{v}</option>)}</select></label>;
 const contacts=useMemo(()=>{
   const hits=new Map<string,number>();
   if(tab===6)for(const a of items.filter(a=>a.group===group))for(const b of items)if(b.group!==group){
     const t=sweep(a,b,[c.dx,c.dy,c.dz]);
     if(t)hits.set(b.group,Math.min(t.start,hits.get(b.group)??1));
   }
   return [...hits].sort((a,b)=>a[1]-b[1]);
 },[tab,items,group,c]);
 if(tab>=12)return <Detail items={items} c={c} tab={tab} s={s} change={patch=>set({...c,...patch})}/>;
 if(tab>=8)return <SystemsPanel items={items} s={s} c={c} change={patch=>set({...c,...patch})} tab={tab}/>;
 if(tab===5){
   const nodes=beam(s,c.elements);
   return <><p>Euler–Bernoulli finite elements · fixed root, rectangular section, static tip force. Edit the dimensions and load under Structural stress. Small elastic deflections only.</p>
   {list('elements','Elements',[4,8,12,24])}
   <strong>Tip {nodes[c.elements].displacement.toPrecision(5)} mm · Root {nodes[0].stress.toPrecision(5)} MPa</strong>
   <div className="table-wrap"><table className="data-table"><thead><tr><th>Node</th><th>Position (mm)</th><th>Displacement (mm)</th><th>Stress (MPa)</th></tr></thead><tbody>{nodes.map((r,i)=><tr key={i}><td>{i}</td><td>{r.x.toFixed(2)}</td><td>{r.displacement.toPrecision(4)}</td><td>{r.stress.toPrecision(4)}</td></tr>)}</tbody></table></div></>
 }
 if(!items.length)return <p>Install a component first.</p>;
 if(tab===4)return <><p>Transient 3D lattice Boltzmann flow · stationary assembly · normalized inlet 0.045 lattice units · periodic sides · fixed relaxation 0.8. Thin parts may disappear. No rotor motion, turbulence model or physical airspeed calibration.</p>
 <div className="lab-fields">{list('grid','Grid width',[24,32,40])}{list('steps','Time steps',[80,160,320])}</div>
 <CFD key={JSON.stringify([items,c.grid,c.steps])} items={items} config={c}/></>;
 const dimension=selected.length?bounds(selected).size[c.axis]:0;
 return <><label className="field">Study group<select value={c.group} onChange={e=>put('group',+e.target.value)}>{PARTS.map((p,i)=><option key={p.id} value={i}>{p.name}</option>)}</select></label>
 {!selected.length?<p>Group removed. Select an installed group.</p>:tab===6?<><p>Continuous translation in CAD axes (Z up). All other groups fixed. Convex prism screening includes initial overlaps and excludes rotation and touching-only contact.</p>
 <div className="lab-fields">{number('dx','X travel (mm)')}{number('dy','Y travel (mm)')}{number('dz','Z travel (mm)')}</div>
 <strong>{contacts.length} groups with possible penetration</strong>
 {contacts.map(([name,t])=><p key={name}>{name} · first overlap at {(100*t).toFixed(2)}% of travel</p>)}</>:<>
 <p>Compare one axis-aligned group extent against a drawing dimension and a manual measurement. Enter your own values. Defaults are examples.</p>
 <div className="lab-fields"><label className="field">CAD axis<select value={c.axis} onChange={e=>put('axis',+e.target.value)}>{['X','Y','Z'].map((a,i)=><option key={a} value={i}>{a}</option>)}</select></label>
 {number('nominal','Nominal (mm)',0)}{number('tolerance','Tolerance ± mm',0)}{number('reading','Measured (mm)',0)}{number('uncertainty','Uncertainty ± mm',0)}</div>
 <strong>Model {dimension.toFixed(4)} mm · {inspect(c.nominal,dimension,c.tolerance,0)}</strong>
 <strong>Measurement · {inspect(c.nominal,c.reading,c.tolerance,c.uncertainty)}</strong>
 <p>An uncertainty interval crossing a limit is indeterminate. No geometric tolerancing, datum alignment or metrology certification.</p></>}
 </>
}
