import type {Dimensions} from './physical';
import {PROPULSION as p,BENCH_POINTS,propulsionAssessment} from './propulsionStudy';
export function PropulsionStudy({dimensions}:{dimensions:Dimensions}){
 const a=propulsionAssessment(dimensions);
 return <details className="lab-tools modern-references" open>
  <summary>Propulsion engineering candidate · 12S</summary>
  <p className="hint"><strong>{a.releaseStatus}</strong> Manufacturer-matched motor, ESC and propeller; battery voltage is compatible, but the complete power path and installation are not qualified. No change to simulator physics or actual hardware selection.</p>
  <div className="modern-reference-list">
   <article><h4>6 × Motor</h4><a href={p.motor.source} target="_blank" rel="noopener noreferrer">{p.motor.name}</a><p>170 KV · 68.8 × 34.9 mm · 350 g each · 35 A / 1700 W for 180 s (not continuous).</p></article>
   <article><h4>6 × ESC</h4><a href={p.esc.source} target="_blank" rel="noopener noreferrer">{p.esc.name}</a><p>18–50.4 V · 60 A continuous · 80 A for 10 s · 78.7 × 32.5 × 16.2 mm · 73 g each · no BEC.</p></article>
   <article><h4>6 × Propeller (3 CW / 3 CCW)</h4><a href={p.prop.source} target="_blank" rel="noopener noreferrer">{p.prop.name}</a><p>558.8 mm nominal diameter, 167.64 mm nominal pitch. Original visual blade follows these nominal dimensions only.</p></article>
   <article><h4>Battery candidate</h4><a href={p.battery.source} target="_blank" rel="noopener noreferrer">{p.battery.name}</a><p>44.4 V nominal / 50.4 V full · 10 Ah · {a.energyWh} Wh · 2.8 kg · 182 × 67 × 115 mm · AS150U. 30C label ({a.cellLabelA} A arithmetic) is not a connector rating.</p></article>
  </div>
  <h4>Compatibility screening</h4>
  <ul>
   <li>Motor/ESC and pack voltage: {a.candidateMatchesMotorAndEsc?'nominal match':'mismatch'}; operational thermal limits and firmware still need verification.</li>
   <li>Nominal adjacent rotor gap: {a.gap.toFixed(1)} mm. {a.gap<=0?'Touch/overlap — blocked.':'Static geometry only.'} {a.chosenPropMismatch?'Current dimensional propeller input differs from candidate.':''}</li>
   <li>Motor plate vs motor body: {a.mountEnvelopeGap.toFixed(1)} mm width difference; obtain exact bolt pattern and engineer adapter regardless of footprint.</li>
   <li>Pack tray footprint: {a.packFootprint?'nominally fits':'does not fit'}; 115 mm height, lead clearance, CG and restraint remain unresolved. The enclosed visual battery is a placeholder, not a fit-verified supplier solid.</li>
   <li>Six-motor highest published bench point: {a.peak.toFixed(1)} A before accessories. <a href={p.battery.connectorSource} target="_blank" rel="noopener noreferrer">AS150U connector family</a> screened conservatively at 70 A; insufficient for this envelope. <a href={p.powerModule.source} target="_blank" rel="noopener noreferrer">PM08-CAN</a> 200 A continuous also does not cover that point as a sustained load.</li>
   <li>Arm visual raceway width reduced {a.racewayWidthReductionPct.toFixed(1)}%; structural tube default remains 30 × 30 × 2 mm. No drag coefficient or actual strength improvement asserted.</li>
  </ul>
  <h4>Supplier bench data (one rotor, static; not aircraft results)</h4>
  <div className="modern-size-table"><table><thead><tr><th>Test throttle</th><th>Voltage</th><th>Thrust (kgf)</th><th>Current (A)</th><th>Power (W)</th><th>6 × current (A)</th></tr></thead><tbody>{BENCH_POINTS.map(b=><tr key={b.throttle}><td>{b.throttle}%</td><td>{b.voltage}</td><td>{(b.thrustG/1000).toFixed(3)}</td><td>{b.currentA.toFixed(1)}</td><td>{b.powerW}</td><td>{(6*b.currentA).toFixed(1)}</td></tr>)}</tbody></table></div>
  <p className="hint">Supplier tests were around 47 V; no extrapolation to depleted pack voltage, altitude, endurance, usable payload or flight safety. Before purchase or assembly, obtain loaded mass, mount details and a professionally rated complete power path; verify with restrained bench and structural testing.</p>
 </details>
}
