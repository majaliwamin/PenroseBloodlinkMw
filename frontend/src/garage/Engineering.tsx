import {Studies,options} from './Studies';
import {useMemo,useState} from 'react';
import {defaults,collisions,evaluate,macro,solids,type Study} from './engineering';
import type {Assembly} from './model';

const fields:Record<keyof Study,string>={
  mm:'Millimetres per scene unit',speed:'Speed (m/s)',wind:'Headwind (m/s)',density:'Air density (kg/m³)',cd:'Drag coefficient',area:'Frontal area (m²)',
  span:'Beam length (mm)',width:'Width (mm)',height:'Height (mm)',force:'Tip load (N)',modulus:'Elastic modulus (GPa)',yieldMPa:'Yield strength (MPa)'
};
const tabs=['Aerodynamics','Structural stress','Collisions','CAD export','3D CFD','Beam FEA','Motion sweep','Dimensions','Rotor airflow','Frame stress','Rotor clearance','GD&T','Blade CFD','Solid FEA','Blade timing','Inspection record'];
export function Engineering({parts,s,set,config,configure}:{config:typeof options;configure:(v:typeof options)=>void;parts:Assembly;s:Study;set:(v:Study)=>void}){
  const [tab,select]=useState(0);
  const bodies=useMemo(()=>solids(parts,s.mm),[parts,s.mm]);
  const hits=useMemo(()=>collisions(bodies),[bodies]);
  const result=evaluate(s);
  const fmt=(n:number)=>Number(n.toPrecision(5)).toString();
  function download(){
    const a=document.createElement('a');
    a.href=URL.createObjectURL(new Blob([macro(bodies)],{type:'text/plain'}));
    a.download='Garage.FCMacro';a.click();setTimeout(()=>URL.revokeObjectURL(a.href),1000);
  }
  return <section className="card lab-sim">
    <h3>Engineering studies</h3>
    <div className="btn-row">{tabs.map((name,i)=><button key={name} className={'btn '+(tab===i?'btn-primary':'')} aria-pressed={tab===i} onClick={()=>select(i)}>{name}</button>)}
    <button className="btn" onClick={()=>{set(defaults);configure(options)}}>Reset all study inputs</button></div>
    <p>Example values. Save a revision to retain inputs. Concept studies only. Manufacturing release requires independent verification.</p>
    <div className="lab-fields">{(Object.keys(fields) as (keyof Study)[]).filter((_,i)=>tab===0?i>0&&i<6:tab===1?i>=6:tab!==5&&tab!==11&&tab!==15&&i===0).map(k=>
      <label className="field" key={k}>{fields[k]}<input className="input" type="number" step="any" min={k==='wind'||k==='speed'?0:.0001} max={100000} value={s[k]} onChange={e=>set({...s,[k]:Math.max(+e.target.min,Math.min(100000,+e.target.value))})}/></label>)}</div>
    {tab===0&&<><strong>Drag {fmt(result.drag)} N · Dynamic pressure {fmt(result.pressure)} Pa · Air-relative drag power {fmt(result.power)} W</strong>
      <p>Steady headwind, constant drag coefficient and area. Excludes rotor flow, lift and motor losses.</p>
      <div className="table-wrap"><table className="data-table"><thead><tr><th>Speed (m/s)</th><th>Drag (N)</th><th>Power (W)</th></tr></thead><tbody>{[0,.25,.5,.75,1,1.25,1.5].map(f=>{
        const r=evaluate(s,f*s.speed);return <tr key={f}><td>{fmt(f*s.speed)}</td><td>{fmt(r.drag)}</td><td>{fmt(r.power)}</td></tr>
      })}</tbody></table></div></>}
    {tab===1&&<><strong>Root stress {fmt(result.stress)} MPa · Tip deflection {fmt(result.deflection)} mm · Yield / stress {fmt(result.ratio)}</strong>
      <p>Solid rectangular cantilever under a transverse point load. Linear elastic, small deflection. Excludes joints, fatigue, vibration and local stress concentrations.</p>
      {(result.ratio<=1||result.deflection>s.span*.05)&&<div className="banner banner-danger">Yield reached or deflection exceeds 5% of span. Linear estimate may be invalid.</div>}
      <div className="table-wrap"><table className="data-table"><thead><tr><th>From root (mm)</th><th>Bending stress (MPa)</th><th>Displacement (mm)</th></tr></thead><tbody>{[0,.25,.5,.75,1].map(f=><tr key={f}><td>{fmt(f*s.span)}</td><td>{fmt(result.stress*(1-f))}</td><td>{fmt(result.deflection*f*f*(3-f)/2)}</td></tr>)}</tbody></table></div></>}
    {tab>=4&&<Studies items={bodies} config={config} set={configure} s={s} tab={tab}/> }
    {tab>=2&&tab<=3&&<><strong>{bodies.length} solids · {hits.length} group pairs with possible interference</strong>
      <p>Static assembled position including hidden parts. Tests convex footprints and depth between groups. Intended joints can register. Excludes within-group contacts, moving rotors and touching faces.</p></>}
    {tab===2&&<div className="table-wrap"><table className="data-table"><thead><tr><th>Component pair</th><th>Overlapping solid pairs</th></tr></thead><tbody>{hits.map(([pair,n])=><tr key={pair}><td>{pair}</td><td>{n}</td></tr>)}</tbody></table></div>}
    {tab===3&&<><p>Run the downloaded macro in FreeCAD to create a new Garage folder in your home directory with Assembly.FCStd and Assembly.step. Curves are polygonal. Verify dimensions, tolerances, materials and interfaces before manufacture.</p>
      <button className="btn btn-primary" disabled={!bodies.length} onClick={download}>Download FreeCAD macro</button></>}
  </section>
}
