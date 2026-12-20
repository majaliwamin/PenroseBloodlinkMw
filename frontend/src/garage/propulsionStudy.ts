import type {Dimensions} from './physical';

/** Supplier-matched catalogue parts, not a released installation or flight configuration. */
export const PROPULSION = {
 motor:{name:'T-MOTOR MN605-S KV170',kv:170,diameterMm:68.8,heightMm:34.9,massG:350,peakA:35,peakSeconds:180,peakW:1700,source:'https://store.tmotor.com/product/mn605-s-kv170-motor-navigator-type.html'},
 esc:{name:'T-MOTOR ALPHA 60A 12S V1.2',minV:18,maxV:50.4,continuousA:60,peakA:80,peakSeconds:10,massG:73,dimensionsMm:[78.7,32.5,16.2],source:'https://store.tmotor.com/product/alpha-60a-12s-esc.html'},
 prop:{name:'T-MOTOR P22×6.6',diameterMm:558.8,pitchMm:167.64,source:'https://shop.tmotor.com/products/p22-6-6-carbon-fiber-uav-propeller'},
 battery:{name:'Tattu UAV Classic 12S 10000mAh 30C',sku:'TA-30C-10000-12S1P-AS150U',cells:12,nominalV:44.4,maxV:50.4,capacityAh:10,cRating:30,massG:2800,dimensionsMm:[182,67,115],connector:'AS150U',connectorScreenA:70,source:'https://genstattu.com/ta-30c-10000-12s1p-as150u.html',connectorSource:'https://www.china-amass.com/public/upload/20260104/74e6647439105e99603a15c87f51b59e.pdf#page=30'},
 powerModule:{name:'Holybro PM08-CAN (reference only)',continuousA:200,source:'https://docs.holybro.com/power-module-and-pdb/power-module-comparison'}
} as const;
export const BENCH_POINTS=[
 {throttle:40,voltage:47.92,thrustG:2067,currentA:4.3,powerW:206},
 {throttle:50,voltage:47.84,thrustG:2892,currentA:6.9,powerW:330},
 {throttle:60,voltage:47.71,thrustG:3736,currentA:10.2,powerW:487},
 {throttle:70,voltage:47.57,thrustG:4721,currentA:14.3,powerW:680},
 {throttle:80,voltage:47.39,thrustG:6064,currentA:20.2,powerW:957},
 {throttle:90,voltage:47.18,thrustG:7201,currentA:26.2,powerW:1236},
 {throttle:100,voltage:46.97,thrustG:8626,currentA:34.6,powerW:1625},
] as const;
export const ARM_VISUAL={tubeMm:30,wallMm:2,previousRacewayScene:.32,racewayScene:.18,previousRacewayHeightScene:.1925,racewayHeightScene:.118} as const;
export function propulsionAssessment(d:Pick<Dimensions,'armLength'|'frameWidth'|'armWidth'|'mountWidth'|'trayLength'|'trayWidth'|'propDiameter'>){
 const p=PROPULSION, peak=6*BENCH_POINTS[BENCH_POINTS.length-1].currentA;
 const gap=d.frameWidth/2+d.armLength-p.prop.diameterMm;
 const packFootprint=p.battery.dimensionsMm[0]<=d.trayLength&&p.battery.dimensionsMm[1]<=d.trayWidth;
 return {gap,packFootprint,mountEnvelopeGap:d.mountWidth-p.motor.diameterMm,peak,
  candidateMatchesMotorAndEsc:p.battery.maxV<=p.esc.maxV&&p.battery.nominalV>=p.esc.minV&&p.motor.peakA<=p.esc.continuousA,
  energyWh:p.battery.nominalV*p.battery.capacityAh,cellLabelA:p.battery.capacityAh*p.battery.cRating,
  connectorHeadroomA:p.battery.connectorScreenA-peak,moduleHeadroomA:p.powerModule.continuousA-peak,
  chosenPropMismatch:d.propDiameter!==null&&Math.abs(d.propDiameter-p.prop.diameterMm)>.5,
  releaseStatus:'BLOCKED · engineering study only' as const,
  racewayWidthReductionPct:100*(1-ARM_VISUAL.racewayScene/ARM_VISUAL.previousRacewayScene)};
}
