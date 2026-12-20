import type {PartId} from './model';
import {PARTS} from './model';
import type {Dimensions} from './physical';
import {MODERN_REFERENCES,nominalRotorClearance,REFERENCE_SIZES,ROTOR_REFERENCE} from './modernParts';

export function ModernReferences({selected,dimensions}:{selected?:PartId;dimensions:Dimensions}){
 const list=selected?MODERN_REFERENCES.filter(r=>r.part===selected):MODERN_REFERENCES;
 const spacing=nominalRotorClearance(dimensions,22).spacing;
 return <details className="lab-tools modern-references">
   <summary>{selected?'Modern component references':'Modern component catalogue & rotor sizing'}</summary>
   <p className="hint">Manufacturer and engineering references reviewed for the original Penrose BloodlinkMw concept. These are reference candidates, not an approved bill of materials.</p>
   {(!selected||selected==='propellers')&&<section className="modern-sizing">
     <h4>Nominal rotor envelope</h4>
     <p>Visual rotor: {ROTOR_REFERENCE.diameterIn} × {ROTOR_REFERENCE.pitchIn} in · {ROTOR_REFERENCE.diameterMm.toFixed(1)} mm nominal diameter. Current aluminium design adjacent motor spacing: {spacing.toFixed(1)} mm. Actual propeller selection: {dimensions.propDiameter===null?'provisional / unset':dimensions.propDiameter+' mm (user-entered design value)'}.</p>
     <div className="modern-size-table"><table><thead><tr><th scope="col">Diameter</th><th scope="col">Nominal gap</th><th scope="col">Disk geometry</th></tr></thead><tbody>{REFERENCE_SIZES.map(n=>{const v=nominalRotorClearance(dimensions,n);return <tr key={n}><td>{n} in{n===22?' · visual':''}</td><td>{v.gap.toFixed(1)} mm</td><td>{v.gap<=0?'Touch / overlap':'Separate'}</td></tr>})}</tbody></table></div>
     <p className="hint">Static coplanar disk check only; excludes tolerances, blade flex, arm movement and swept obstacles. The WebGL reference stays fixed at the default frame proportions. Positive gap is not flight approval.</p>
   </section>}
   <div className="modern-reference-list">{list.map(r=><article key={r.component}>
     {!selected&&<span className="modern-system">{PARTS.find(p=>p.id===r.part)?.name}</span>}
     <h4>{r.component}</h4><a href={r.url} target="_blank" rel="noopener noreferrer">{r.reference} ↗</a>
     <p>{r.spec}</p><dl><dt>Model decision</dt><dd>{r.decision}</dd><dt>Before production</dt><dd>{r.verify}</dd></dl>
   </article>)}</div>
 </details>
}
