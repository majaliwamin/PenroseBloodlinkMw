import {hover} from './blade';
import {useMemo} from 'react';
import {bounds} from './numerical';
import {frame,disks,conflicts,rotor,gdt,type Settings} from './systems';
import type {Solid,Study} from './engineering';

const fmt=(v:number)=>Number(v.toPrecision(5));
export function SystemsPanel({items,s,c,change,tab}:{items:Solid[];s:Study;c:Settings;change:(patch:Partial<Settings>)=>void;tab:number}){
 const ds=useMemo(()=>disks(items),[items]);
 const hits=useMemo(()=>conflicts(items,c.clearance),[items,c.clearance]);
 function field(k:Exclude<keyof Settings,'points'>,label:string,min=0,max=100000){
   return <label className="field">{label}<input className="input" type="number" min={min} max={max} step="any" value={c[k]} onChange={e=>change({[k]:Math.min(max,Math.max(min,+e.target.value))})}/></label>
 }
 if(tab===11){
   const r=gdt(c);
   return <><h3>Sampled hole position · RFS</h3>
     <p>Use section centres in millimetres already aligned to the drawing’s A–B–C datum reference frame, with nominal axis parallel to Z. Enter the specified diametrical zone and uncertainty on the diameter result.</p>
     <div className="lab-fields">{field('tx','Basic X (mm)',-100000)}{field('ty','Basic Y (mm)',-100000)}{field('zone','Position Ø (mm)')}{field('guard','Result uncertainty ± mm')}</div>
     <label className="field">Section centres · one X,Y,Z row per line, increasing Z<textarea rows={5} maxLength={6000} placeholder={'0.01,0.02,0\n0.02,0.03,10'} value={c.points} onChange={e=>change({points:e.target.value})}/></label>
     {r?<><strong>Sampled diameter {fmt(r.position)} mm · {r.status}</strong><p>End-to-end lateral drift {fmt(r.drift)} mm over {fmt(r.span)} mm. The reported diameter is twice the maximum radial offset.</p></>:<p>Enter at least two valid rows at distinct, increasing heights.</p>}
     <p>Screening only. No datum fitting, bonus tolerance, form verification or coverage between sections. Shared demo accounts can access saved measurements.</p></>
 }
 if(tab===9){
   const core=items.filter(b=>b.group==='frame');
   if(!core.length||!items.some(b=>b.group==='arms'))return <p>Install the frame and arms to run the structural model.</p>;
   const radius=Math.min(...bounds(core).size.slice(0,2))/2;
   const r=frame(s,radius,c.imbalance);
   if(!r)return <p>Unable to resolve stiffness. Review dimensions.</p>;
   const peak=Math.max(...r.stress.map(m=>m.value)),tip=Math.max(...r.tips.map(Math.abs));
   return <><h3>Six-arm frame · 18 connected beam elements</h3>
    <p>Clamped centre, six spokes, hexagonal ring and six arms. Ring radius {fmt(radius)} mm from the frame envelope. Each arm uses the Structural stress inputs ({s.span} mm, {s.width} × {s.height} mm, {s.force} N per tip). Uniform section, Poisson ratio 0.3. The idealized frame excludes local joints, skins, landing gear and payload connections.</p>
    {field('imbalance','Arm 1 load multiplier',0,10)}
    <strong>Peak bending {fmt(peak)} MPa · Maximum tip displacement {fmt(tip)} mm</strong>
    {(peak>=s.yieldMPa||tip>.05*s.span)&&<p role="alert">Yield or small-deflection limit exceeded. Linear predictions may be invalid.</p>}
    <div className="table-wrap"><table className="data-table"><thead><tr><th>Member</th><th>Peak bending (MPa)</th><th>Arm tip (mm)</th></tr></thead><tbody>{r.stress.map((m,i)=><tr key={m.name}><td>{m.name}</td><td>{fmt(m.value)}</td><td>{i%3===2?fmt(r.tips[Math.floor(i/3)]):'—'}</td></tr>)}</tbody></table></div></>
 }
 if(!ds.length)return <p>Install propellers to evaluate the rotor assembly.</p>;
 if(tab===10)return <><h3>360° swept clearance</h3>
   <p>Full blade envelopes against installed solids and other disks. Includes hidden components. Zero gap indicates contact or overlap. Conservative envelopes include the hub region and ignore relative blade timing.</p>
   {field('clearance','Flag gaps at or below (mm)')}
   <strong>{hits.length} clearance flags across {ds.length} rotors</strong>
   <div className="table-wrap"><table className="data-table"><thead><tr><th>Pair</th><th>Minimum envelope gap (mm)</th></tr></thead><tbody>{hits.map(h=><tr key={h.pair}><td>{h.pair}</td><td>{h.distance<1e-8?'Contact / overlap':fmt(h.distance)}</td></tr>)}</tbody></table></div></>;
 const loads=ds.map(d=>hover(d.r/Math.hypot(1,.13),c.rpm,s.density));
 const results=ds.map(d=>rotor({...d,r:d.r/Math.hypot(1,.13)},c.rpm,c.ct,s.density));
 return <><h3>Rotating propellers · ideal hover airflow</h3>
 <p>Independent actuator disks at {s.density} kg/m³. The example thrust coefficient uses revolutions per second and diameter. Replace it with measured data. No blade-resolved CFD, wake interaction or motor losses.</p>
 <div className="lab-fields">{field('rpm','Rotor speed (rpm)')}{field('ct','Thrust coefficient',0,2)}</div>
 <h3>Twisted blades · hover estimates</h3>
 <p>32° root to 9° tip · 12% symmetric sections · approximate lift and drag. Torque is per shaft. Opposite rotors turn in reverse.</p>
 {loads.some(v=>v.tip>100)?<p role="alert">Tip speed above 100 m/s. Reduce RPM for this low-speed model.</p>:<>
 <strong>Blade thrust {fmt(loads.reduce((a,v)=>a+v.thrust,0))} N · Shaft power {fmt(loads.reduce((a,v)=>a+v.power,0))} W</strong>
 <div className="table-wrap"><table className="data-table"><thead><tr><th>Rotor</th><th>Tip (m/s)</th><th>Inflow (m/s)</th><th>Thrust (N)</th><th>Torque (N·m)</th></tr></thead><tbody>{loads.map((v,i)=><tr key={i}><td>{i+1}</td><td>{fmt(v.tip)}</td><td>{fmt(v.induced)}</td><td>{fmt(v.thrust)}</td><td>{fmt(v.torque)}</td></tr>)}</tbody></table></div></>}
 <h3>Coefficient comparison</h3>
 <strong>Total ideal thrust {fmt(results.reduce((a,r)=>a+r.thrust,0))} N · Induced power {fmt(results.reduce((a,r)=>a+r.power,0))} W</strong>
 {hits.some(h=>h.distance<1e-8)&&<p role="alert">Rotor envelope contact detected. Review Rotor clearance.</p>}
 <div className="table-wrap"><table className="data-table"><thead><tr><th>Rotor</th><th>Diameter (mm)</th><th>Thrust (N)</th><th>Disk flow (m/s)</th><th>Far wake (m/s)</th></tr></thead><tbody>{results.map((r,i)=><tr key={i}><td>{i+1}</td><td>{fmt(2*ds[i].r/Math.hypot(1,.13))}</td><td>{fmt(r.thrust)}</td><td>{fmt(r.induced)}</td><td>{fmt(r.wake)}</td></tr>)}</tbody></table></div></>
}
