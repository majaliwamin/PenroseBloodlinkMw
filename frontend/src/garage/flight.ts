import {Euler} from 'three/src/math/Euler.js';
import {Quaternion} from 'three/src/math/Quaternion.js';
import {Vector3} from 'three/src/math/Vector3.js';
import {G,RAD,THRUST_PER_RPM2,BATTERY_AH,massProperties,mixThrust,rotorWrench,thrustDirection} from './flightDynamics';
/**
 * Shared virtual-flight state for the Penrose BloodlinkMw Garage drone.
 *
 * One store drives the 3D model, the desktop controls and the paired mobile
 * remote. Every number in this file is a simplified SIMULATION value for
 * demonstration. It is not validated aircraft performance and no real
 * aircraft, flight controller or sensor is connected.
 */

export type FlightPhase = 'OFF' | 'STARTING' | 'READY' | 'FLYING' | 'LANDING' | 'EMERGENCY' | 'SAFE_STOP' | 'STOPPING';

export const PHASE_LABEL: Record<FlightPhase, string> = {
  OFF: 'Motors stopped',
  STARTING: 'Propulsion startup',
  READY: 'Ground idle · ready',
  FLYING: 'In flight (simulated)',
  LANDING: 'Landing (simulated)',
  EMERGENCY: 'Emergency descent',
  SAFE_STOP: 'Emergency stop latched',
  STOPPING: 'Motors spooling down',
};

export interface FlightInputs { forward: number; strafe: number; collective: number; yaw: number; }

export interface FlightConfig {
  idleRpm: number;
  maxRpm: number;
  minFlightRpm: number;
  spoolUpRpmPerSec: number;
  spoolDownRpmPerSec: number;
  emergencySpoolDownRpmPerSec: number;
  avionicsTestSec: number;
  motorStartGapSec: number;
  startupSettleSec: number;
  rotorVisualScale: number;
  mixerPitchRpm: number;
  mixerRollRpm: number;
  mixerYawRpm: number;
  hoverRpmFraction: number;
  minStartBatteryPct: number;
  batteryDrainFlightPctPerMin: number;
  batteryDrainIdlePctPerMin: number;
  batterySimStartPct: number;
  maxSpeedMS: number;
  maxClimbRateMS: number;
  maxSinkRateMS: number;
  landingDescentMS: number;
  emergencyDescentMS: number;
  maxYawRateDegS: number;
  maxTiltDeg: number;
  maxAltitudeM: number;
  windGustMS: number;
  unlimitedEndurance: boolean;
  horizontalAccelMS2: number;
  verticalAccelMS2: number;
  attitudeTauSec: number;
  takeoffTargetM: number;
  touchdownAltM: number;
  cruiseForward: number;
}

export const DEFAULT_FLIGHT_CONFIG: FlightConfig = {
  idleRpm: 1400,
  maxRpm: 6200,
  minFlightRpm: 1100,
  spoolUpRpmPerSec: 1500,
  spoolDownRpmPerSec: 1200,
  emergencySpoolDownRpmPerSec: 5200,
  avionicsTestSec: 0.9,
  motorStartGapSec: 0.24,
  startupSettleSec: 0.2,
  rotorVisualScale: 0.055,
  mixerPitchRpm: 1300,
  mixerRollRpm: 1100,
  mixerYawRpm: 700,
  hoverRpmFraction: 0.55,
  minStartBatteryPct: 25,
  batteryDrainFlightPctPerMin: 1.2,
  batteryDrainIdlePctPerMin: 0.15,
  batterySimStartPct: 82,
  maxSpeedMS: 14,
  maxClimbRateMS: 2.5,
  maxSinkRateMS: 1.8,
  landingDescentMS: 1.1,
  emergencyDescentMS: 3.6,
  maxYawRateDegS: 90,
  maxTiltDeg: 16,
  maxAltitudeM: 5000,
  windGustMS: 0,
  unlimitedEndurance: true,
  horizontalAccelMS2: 3.5,
  verticalAccelMS2: 2.2,
  attitudeTauSec: 0.3,
  takeoffTargetM: 3,
  touchdownAltM: 0.03,
  cruiseForward: 0.6,
};

/** Six-rotor hexa layout that matches the Garage concept model (angles in degrees, from +X towards +Z). */
export const MOTOR_LAYOUT: readonly { angleDeg: number; position: string; dir: 1 | -1 }[] = [
  { angleDeg: 30, position: 'Rear left', dir: 1 },
  { angleDeg: 90, position: 'Left centre', dir: -1 },
  { angleDeg: 150, position: 'Front left', dir: 1 },
  { angleDeg: 210, position: 'Front right', dir: -1 },
  { angleDeg: 270, position: 'Right centre', dir: 1 },
  { angleDeg: 330, position: 'Rear right', dir: -1 },
];

export const MOTOR_COUNT = MOTOR_LAYOUT.length;

export interface MotorState { index: number; name: string; position: string; angleDeg: number; dir: number; rpm: number; targetRpm: number; escPct: number; thrustN: number; }

export type FlightMode = 'Manual'|'Stabilised'|'Altitude hold'|'Position hold'|'Return to home'|'Autonomous delivery'|'Emergency landing';
export const FLIGHT_MODES: FlightMode[]=['Manual','Stabilised','Altitude hold','Position hold','Return to home','Autonomous delivery','Emergency landing'];
export type MedicalMissionStage='climb'|'transit'|'landing'|'arrived'|'delivered'|'aborted';
export interface MedicalMission { stage:MedicalMissionStage; cargo:string; payloadKg:number; x:number; z:number; altitude:number; startedAt:number; reason:string; durationSec?:number; originX?:number; originZ?:number; touchdownErrorM?:number; touchdownSpeedMS?:number; }
export interface FlightSnapshot {
  medicalMission: MedicalMission|null;
  mode:FlightMode; armed:boolean; payloadKg:number; windMS:number; windDeg:number; windGustMS:number; unlimitedEndurance:boolean; voltage:number; current:number; powerW:number; enduranceMin:number; angularVelocity:number[];
  history:{t:number;altitude:number;speed:number;battery:number}[];
  phase: FlightPhase;
  phaseLabel: string;
  grounded: boolean;
  altitudeM: number;
  climbRateMS: number;
  speedMS: number;
  xM: number;
  zM: number;
  headingDeg: number;
  pitchDeg: number;
  rollDeg: number;
  batteryPct: number;
  startupProgress: number;
  startupStep: string;
  message: string;
  manualMotors: boolean;
  autoTakeoff: boolean;
  autoLand: boolean;
  assistForward: number;
  motors: MotorState[];
  inputs: FlightInputs;
  limits: { maxSpeedMS: number; maxAltitudeM: number; maxClimbRateMS: number; maxYawRateDegS: number };
  simTimeSec: number;
}

export const clamp = (n: number, min: number, max: number) => Math.max(min, Math.min(max, n));
const approach = (value: number, target: number, maxDelta: number) => {
  if (value < target) return Math.min(target, value + maxDelta);
  if (value > target) return Math.max(target, value - maxDelta);
  return target;
};
const finite = (v: unknown): number => {
  if (typeof v === 'number') return Number.isFinite(v) ? v : 0;
  if (typeof v === 'string' && v.trim() !== '') { const n = Number(v); return Number.isFinite(n) ? n : 0; }
  return 0;
};

/** Map paired-phone telemetry (pitch, roll, acceleration) into the same input channels as the desktop controls. */
export function mapRemoteControl(latest: Record<string, unknown> | null | undefined): Pick<FlightInputs, 'forward' | 'strafe' | 'collective'> {
  if (!latest) return { forward: 0, strafe: 0, collective: 0 };
  return {
    forward: clamp(finite(latest.pitch_deg) / 35, -1, 1),
    strafe: clamp(finite(latest.roll_deg) / 35, -1, 1),
    collective: clamp(finite(latest.acceleration_z_mps2) / 3, -1, 1),
  };
}

interface InternalState {
  medicalMission:MedicalMission|null;
  mode:FlightMode; armed:boolean; voltage:number; current:number; powerW:number;
  pitchRate:number; rollRate:number; yawRate:number; pitchIntegral:number; rollIntegral:number; yawIntegral:number;
  holdX:number; holdZ:number; history:FlightSnapshot['history'];
  phase: FlightPhase;
  motors: MotorState[];
  inputs: FlightInputs;
  altitudeM: number;
  climbRateMS: number;
  speedMS: number;
  xM: number;
  zM: number;
  vx: number;
  vz: number;
  headingDeg: number;
  pitchDeg: number;
  rollDeg: number;
  batteryPct: number;
  startupProgress: number;
  startupStep: string;
  message: string;
  manualMotors: boolean;
  manualTargets: number[];
  autoTakeoff: boolean;
  autoLand: boolean;
  altHoldM: number | null;
  assistForward: number;
  simTimeSec: number;
}

export class FlightSim {
  config: FlightConfig = { ...DEFAULT_FLIGHT_CONFIG };
  private state: InternalState = this.freshState();
  payload1Kg=0.8; payload2Kg=0.8; windMS=0; windDeg=0;
  navLights=true; beaconEnabled=true; flashHz=1.5;
  private attitude=new Quaternion();
  private omega=new Vector3();
  private deltaAttitude=new Quaternion();
  private attitudeEuler=new Euler();
  private verticalAxis=new Vector3(0,1,0);
  private startupT = 0;
  private autoStopOnLand = false;
  private groundCollectiveArmed = false;
  private listeners = new Set<() => void>();

  private freshState(): InternalState {
    return {
      medicalMission:null,phase: 'OFF', mode:'Position hold',armed:false,voltage:50.4,current:0,powerW:0,
      pitchRate:0,rollRate:0,yawRate:0,pitchIntegral:0,rollIntegral:0,yawIntegral:0,holdX:0,holdZ:0,history:[],
      motors: MOTOR_LAYOUT.map((m, index) => ({ index, name: `Motor ${index + 1}`, position: m.position, angleDeg: m.angleDeg, dir: m.dir, rpm: 0, targetRpm: 0, escPct:0, thrustN:0 })),
      inputs: { forward: 0, strafe: 0, collective: 0, yaw: 0 },
      altitudeM: 0, climbRateMS: 0, speedMS: 0, xM: 0, zM: 0, vx: 0, vz: 0,
      headingDeg: 0, pitchDeg: 0, rollDeg: 0,
      batteryPct: this.config.batterySimStartPct,
      startupProgress: 0, startupStep: '', message: 'Motors stopped. Press START to begin the propulsion startup sequence.',
      manualMotors: false, manualTargets: MOTOR_LAYOUT.map(() => this.config.idleRpm),
      autoTakeoff: false, autoLand: false, altHoldM: null, assistForward: 0, simTimeSec: 0,
    };
  }

  /** Live internal state. The 3D viewport reads this every frame without re-rendering React. */
  getState(): Readonly<InternalState> { return this.state; }

  subscribe(listener: () => void): () => void {
    this.listeners.add(listener);
    return () => { this.listeners.delete(listener); };
  }

  private emit() { for (const listener of this.listeners) listener(); }

  private say(message: string) { this.state.message = message; }

  snapshot(): FlightSnapshot {
    const s = this.state;
    const c = this.config;
    return {
      medicalMission:s.medicalMission?{...s.medicalMission}:null,
      mode:s.mode,armed:s.armed,payloadKg:this.payload1Kg+this.payload2Kg,windMS:this.windMS,windDeg:this.windDeg,
      windGustMS:this.config.windGustMS,unlimitedEndurance:this.config.unlimitedEndurance,
      voltage:s.voltage,current:s.current,powerW:s.powerW,enduranceMin:s.current>0?BATTERY_AH*s.batteryPct/100/s.current*60:0,
      angularVelocity:[s.pitchRate/RAD,s.yawRate/RAD,s.rollRate/RAD],history:s.history.slice(),
      phase: s.phase, phaseLabel: PHASE_LABEL[s.phase],
      grounded: s.altitudeM <= 0.001 && !['FLYING', 'LANDING', 'EMERGENCY'].includes(s.phase),
      altitudeM: s.altitudeM, climbRateMS: s.climbRateMS, speedMS: s.speedMS, xM: s.xM, zM: s.zM,
      headingDeg: s.headingDeg, pitchDeg: s.pitchDeg, rollDeg: s.rollDeg, batteryPct: s.batteryPct,
      startupProgress: s.startupProgress, startupStep: s.startupStep, message: s.message,
      manualMotors: s.manualMotors, autoTakeoff: s.autoTakeoff, autoLand: s.autoLand, assistForward: s.assistForward,
      motors: s.motors.map((m) => ({ ...m })),
      inputs: { ...s.inputs },
      limits: { maxSpeedMS: c.maxSpeedMS, maxAltitudeM: c.maxAltitudeM, maxClimbRateMS: c.maxClimbRateMS, maxYawRateDegS: c.maxYawRateDegS },
      simTimeSec: s.simTimeSec,
    };
  }

  /** All control sources (keyboard, touch pad, scenarios, paired phone) write through this one method. */
  setInputs(patch: Partial<FlightInputs>) {
    const mission=this.state.medicalMission;
    if(mission?.durationSec&&['climb','transit','landing'].includes(mission.stage))return;
    const i = this.state.inputs;
    if (patch.forward !== undefined) i.forward = clamp(finite(patch.forward), -1, 1);
    if (patch.strafe !== undefined) i.strafe = clamp(finite(patch.strafe), -1, 1);
    if (patch.collective !== undefined) i.collective = clamp(finite(patch.collective), -1, 1);
    if (patch.yaw !== undefined) i.yaw = clamp(finite(patch.yaw), -1, 1);
    if (Math.abs(i.forward) > 0.05 || Math.abs(i.strafe) > 0.05 || Math.abs(i.collective) > 0.05 || Math.abs(i.yaw) > 0.05) {
      this.cancelMedicalDelivery('Manual control override');
      this.state.assistForward = 0;
      if(this.state.mode==='Return to home'||this.state.mode==='Autonomous delivery')this.setFlightMode('Position hold');
    }
    if (Math.abs(i.collective) > 0.05) this.state.altHoldM = null;
  }

  releaseInputs() {
    this.state.inputs = { forward: 0, strafe: 0, collective: 0, yaw: 0 };
    this.state.assistForward = 0;
  }

  /** START: only allowed from a stopped state. */
  start(): boolean {
    const s = this.state;
    if (s.phase === 'READY') return true;
    if (s.phase === 'STARTING') { this.say('Startup sequence already in progress.'); this.emit(); return false; }
    if (s.phase === 'STOPPING') { this.say('Motors are still spooling down. Wait or press RESET.'); this.emit(); return false; }
    if (s.phase === 'SAFE_STOP') { this.say('Emergency stop is latched. Press RESET before restarting.'); this.emit(); return false; }
    if (s.phase !== 'OFF') { this.say('Start is not available in the current phase.'); this.emit(); return false; }
    if (s.batteryPct < this.config.minStartBatteryPct) {
      this.say(`Start blocked: simulated battery ${s.batteryPct.toFixed(0)}% is below ${this.config.minStartBatteryPct}%.`);
      this.emit(); return false;
    }
    s.armed=true;
    s.phase = 'STARTING';
    this.startupT = 0;
    s.startupProgress = 0;
    s.startupStep = 'Avionics, IMU and ESC self-test';
    s.autoTakeoff = false; s.autoLand = false; s.altHoldM = null; s.assistForward = 0;
    this.autoStopOnLand = false;
    this.groundCollectiveArmed = false;
    this.say('Propulsion startup sequence started. Take-off is locked until startup completes.');
    this.emit();
    return true;
  }

  /** STOP: controlled deceleration on the ground, or a controlled landing followed by shutdown in flight. */
  stop(): boolean {
    if(this.state.medicalMission?.stage!=='arrived')this.cancelMedicalDelivery('Controlled stop requested');
    const s = this.state;
    if (s.phase === 'OFF'){s.armed=false;this.emit();return false;}
    if (s.phase === 'STOPPING') return false;
    if (s.phase === 'SAFE_STOP' || s.phase === 'EMERGENCY') { this.say('Emergency stop is latched. Press RESET.'); this.emit(); return false; }
    if (s.phase === 'FLYING' || s.phase === 'LANDING') {
      this.autoStopOnLand = true;
      this.beginLanding();
      this.say('Controlled landing started. Motors will stop after touchdown (simulated).');
      this.emit();
      return true;
    }
    s.phase = 'STOPPING';s.manualMotors=false;
    s.startupStep = '';
    s.autoTakeoff = false; s.autoLand = false; s.altHoldM = null; s.assistForward = 0;
    this.groundCollectiveArmed = false;
    this.say('Motors spooling down (controlled deceleration).');
    this.emit();
    return true;
  }

  reset() {
    this.config.batterySimStartPct = clamp(this.config.batterySimStartPct, 0, 100);
    this.state = this.freshState();this.attitude.identity();
    this.startupT = 0;
    this.autoStopOnLand = false;
    this.groundCollectiveArmed = false;
    this.emit();
  }

  /** Take-off is refused until the propulsion startup sequence has completed (phase READY). */
  requestTakeoff(): boolean {
    const s = this.state;
    if (s.phase === 'FLYING') { this.say('Aircraft is already airborne.'); this.emit(); return false; }
    if (s.phase === 'EMERGENCY') { this.say('Take-off blocked: emergency descent in progress.'); this.emit(); return false; }
    if (s.phase !== 'READY') {
      this.say(s.phase === 'STARTING' ? 'Take-off blocked: propulsion startup sequence is not complete.' : 'Take-off blocked: start the propulsion system first.');
      this.emit(); return false;
    }
    if (s.manualMotors) { this.say('Take-off blocked: independent motor test is active. Switch it off first.'); this.emit(); return false; }
    if (s.batteryPct < this.config.minStartBatteryPct) {
      this.say(`Take-off blocked: simulated battery ${s.batteryPct.toFixed(0)}% is below ${this.config.minStartBatteryPct}%.`);
      this.emit(); return false;
    }
    this.cancelMedicalDelivery('New take-off requested');
    this.autoStopOnLand = false;
    s.phase = 'FLYING';
    s.autoLand = false;
    s.autoTakeoff = true;
    s.altHoldM = Math.min(this.config.takeoffTargetM, this.config.maxAltitudeM);
    s.assistForward = 0;
    this.say(`Take-off: climbing to ${s.altHoldM.toFixed(1)} m (simulated).`);
    this.emit();
    return true;
  }

  hover(): boolean {
    this.cancelMedicalDelivery('Hover selected');
    const s = this.state;
    if (s.phase !== 'FLYING') return false;
    s.autoTakeoff = false; s.autoLand = false; s.assistForward = 0;
    s.altHoldM = s.altitudeM; s.holdX=s.xM;s.holdZ=s.zM;s.mode='Position hold';
    this.say(`Hover hold at ${s.altitudeM.toFixed(1)} m (simulated).`);
    this.emit();
    return true;
  }

  cruise(): boolean {
    this.cancelMedicalDelivery('Cruise selected');
    const s = this.state;
    if (s.phase !== 'FLYING') return false;
    s.autoTakeoff = false; s.autoLand = false;
    s.altHoldM = s.altitudeM;
    s.assistForward = this.config.cruiseForward;
    this.say(`Cruise input: forward at ${(this.config.cruiseForward * this.config.maxSpeedMS).toFixed(1)} m/s (simulated).`);
    this.emit();
    return true;
  }

  private beginLanding() {
    const s = this.state;s.manualMotors=false;
    s.holdX=s.xM;s.holdZ=s.zM;
    s.phase = 'LANDING';
    s.autoTakeoff = false; s.autoLand = true; s.assistForward = 0;
    s.altHoldM = null;
  }

  requestLanding(): boolean {
    this.cancelMedicalDelivery('Manual landing requested');
    const s = this.state;
    if (s.phase === 'FLYING') {
      this.autoStopOnLand = false;
      this.beginLanding();
      this.say('Landing: controlled descent to touchdown (simulated).');
      this.emit();
      return true;
    }
    if (s.phase === 'READY' || s.phase === 'OFF') { this.say('Aircraft is already on the ground.'); this.emit(); return false; }
    this.say('Landing is not available in the current phase.');
    this.emit();
    return false;
  }

  /** EMERGENCY: cut all motor targets at once. Airborne aircraft descends and then latches SAFE_STOP. */
  emergencyShutdown(reason = 'Emergency shutdown'): boolean {
    this.cancelMedicalDelivery(reason);
    const s = this.state;
    if (s.phase === 'OFF') { this.say('Motors are already stopped.'); this.emit(); return false; }
    const airborne = s.altitudeM > this.config.touchdownAltM || s.phase === 'FLYING' || s.phase === 'LANDING' || s.phase === 'EMERGENCY';
    s.autoTakeoff = false; s.autoLand = false; s.altHoldM = null; s.assistForward = 0;
    s.manualMotors = false;
    s.armed=false;
    s.phase = airborne ? 'EMERGENCY' : 'SAFE_STOP';
    this.say(airborne ? `${reason}: all six motors cut. Emergency descent (simulated).` : `${reason}: all six motors cut. Reset the simulator to restart.`);
    for (const m of s.motors) {m.targetRpm = 0;m.escPct=0;}
    this.emit();
    return true;
  }

  setManualMotors(on: boolean, targets?: number[]) {
    const s = this.state;
    s.manualMotors = on && s.phase==='READY';
    if (targets) s.manualTargets = s.manualTargets.map((v, i) => clamp(finite(targets[i] ?? v), 0, this.config.maxRpm));
    if (!on) s.manualTargets = MOTOR_LAYOUT.map(() => this.config.idleRpm);
    if (on && s.phase === 'READY') this.say('Independent motor test active. Take-off is blocked until it is switched off.');
    this.emit();
  }

  setMotorTestTarget(index: number, rpm: number) {
    if (index < 0 || index >= MOTOR_COUNT) return;
    this.state.manualTargets[index] = clamp(finite(rpm), 0, this.config.maxRpm);
  }

  arm(){if(this.state.phase==='OFF'&&this.state.batteryPct>=this.config.minStartBatteryPct){this.state.armed=true;this.emit();return true;}return false;}
  disarm(){if(this.state.phase==='OFF'){this.state.armed=false;this.emit();return true;}return this.stop();}
  setFlightMode(mode:FlightMode){
    this.cancelMedicalDelivery('Flight mode changed');
    const s=this.state;s.mode=mode;s.holdX=s.xM;s.holdZ=s.zM;s.altHoldM=s.altitudeM;
    if(mode==='Emergency landing'&&s.phase==='FLYING')this.stop();
    this.emit();
  }
  /** A local training-only cargo run: use the same motor physics, not teleports. */
  requestMedicalDelivery(target:{x:number;z:number},altitude:number,cargo:string,durationSec?:number):boolean {
    const s=this.state;
    if(s.phase!=='READY'||s.manualMotors||Math.hypot(s.xM,s.zM)>4||this.payload1Kg+this.payload2Kg<=0||
      !Number.isFinite(target.x)||!Number.isFinite(target.z)||!Number.isFinite(altitude)||altitude<10||altitude>this.config.maxAltitudeM||
      s.batteryPct<Math.max(25,this.config.minStartBatteryPct)||Math.hypot(target.x,target.z)>500){
      this.say('Training delivery blocked: ready at the virtual departure pad, cargo, sufficient battery and altitude required.');this.emit();return false;
    }
    this.releaseInputs();s.mode='Position hold';s.holdX=s.xM;s.holdZ=s.zM;
    if(!this.requestTakeoff())return false;
    s.medicalMission={stage:'climb',cargo,payloadKg:this.payload1Kg+this.payload2Kg,x:target.x,z:target.z,altitude,startedAt:s.simTimeSec,reason:'',originX:s.xM,originZ:s.zM,durationSec:durationSec===undefined?undefined:clamp(finite(durationSec),5,180)};
    s.altHoldM=altitude;
    this.say('Training delivery: climb and establish cruise height.');this.emit();return true;
  }
  cancelMedicalDelivery(reason='Delivery cancelled'):boolean {
    const s=this.state,m=s.medicalMission;
    if(!m||!['climb','transit','landing','arrived'].includes(m.stage))return false;
    m.stage='aborted';m.reason=reason;
    if(s.phase==='FLYING'){s.mode='Position hold';s.holdX=s.xM;s.holdZ=s.zM;s.altHoldM=s.altitudeM;s.autoTakeoff=false;}
    this.say('Training delivery aborted: '+reason);this.emit();return true;
  }
  completeMedicalHandover():boolean{
    const s=this.state,m=s.medicalMission;
    if(!m||m.stage!=='arrived'||!['READY','OFF'].includes(s.phase)||Math.hypot(s.xM-m.x,s.zM-m.z)>5)return false;
    m.stage='delivered';this.say('Simulated clinic handover recorded. No real medical delivery occurred.');this.emit();return true;
  }
  step(dtRaw: number) {
    let remaining=clamp(finite(dtRaw),0,.1);
    while(remaining>1e-9){const dt=Math.min(.01,remaining);this.integrate(dt);remaining-=dt;}
  }
  private integrate(dt:number) {
    const s = this.state;
    const c = this.config;
    s.simTimeSec += dt;

    // ---- Propulsion targets and RPM response ----
    let targets: number[] = MOTOR_LAYOUT.map(() => 0);
    if (s.phase === 'OFF' || s.phase === 'STOPPING' || s.phase === 'EMERGENCY' || s.phase === 'SAFE_STOP') {
      targets = MOTOR_LAYOUT.map(() => 0);
    } else if (s.phase === 'STARTING') {
      this.startupT += dt;
      const total = c.avionicsTestSec + (MOTOR_COUNT - 1) * c.motorStartGapSec + c.idleRpm / c.spoolUpRpmPerSec + c.startupSettleSec;
      targets = MOTOR_LAYOUT.map((_, i) => (this.startupT >= c.avionicsTestSec + i * c.motorStartGapSec ? c.idleRpm : 0));
      s.startupProgress = clamp(this.startupT / total, 0, 1);
      const k = Math.floor((this.startupT - c.avionicsTestSec) / c.motorStartGapSec);
      s.startupStep = this.startupT < c.avionicsTestSec
        ? 'Avionics, IMU and ESC self-test'
        : k < MOTOR_COUNT ? `Spinning up motor ${k + 1} of ${MOTOR_COUNT}` : 'Spooling all motors to ground idle';
      if (this.startupT >= total && s.motors.every((m) => m.rpm >= c.idleRpm - 1)) {
        s.phase = 'READY';
        // A collective held during startup must be released and raised again in ground idle.
        this.groundCollectiveArmed = false;
        s.startupProgress = 1;
        s.startupStep = 'Propulsion ready · ground idle';
        this.say('Propulsion startup complete. Ground idle reached. Ready for take-off.');
        this.emit();
      }
    } else if (s.phase === 'READY') {
      targets = MOTOR_LAYOUT.map((_, i) => (s.manualMotors ? s.manualTargets[i] : c.idleRpm));
      if (Math.abs(s.inputs.collective) <= 0.15) this.groundCollectiveArmed = true;
      else if (!s.manualMotors && s.inputs.collective > 0.15 && this.groundCollectiveArmed) {
        // Raising the collective in ground idle starts the take-off transition.
        s.phase = 'FLYING';
        s.autoTakeoff = false;
        s.altHoldM = null;
        this.groundCollectiveArmed = false;
        this.say('Lift-off: climbing on collective input (simulated).');
        this.emit();
      }
    }

    let mission=s.medicalMission;
    if(mission&&['climb','transit','landing'].includes(mission.stage)&&(s.simTimeSec-mission.startedAt>180.1||(!c.unlimitedEndurance&&s.batteryPct<15)||c.maxAltitudeM<mission.altitude)){
      this.cancelMedicalDelivery('Training mission time, battery or altitude limit exceeded');mission=null;
    }
    if(mission?.durationSec===undefined&&mission?.stage==='climb'&&s.phase==='FLYING'&&s.altitudeM>=mission.altitude-.4&&Math.abs(s.climbRateMS)<.8){
      mission.stage='transit';s.autoTakeoff=false;this.say('Training delivery: transit to the virtual clinic pad.');this.emit();
    }
    if(mission?.durationSec===undefined&&mission?.stage==='transit'&&s.phase==='FLYING'&&Math.hypot(s.xM-mission.x,s.zM-mission.z)<1.7&&s.speedMS<.8){
      mission.stage='landing';this.autoStopOnLand=false;this.beginLanding();this.say('Training delivery: aligned with virtual clinic pad; controlled landing.');this.emit();
    }
    const flying=s.phase==='FLYING', landing=s.phase==='LANDING', emergency=s.phase==='EMERGENCY';
    const airborne=flying||landing||emergency;
    const mp=massProperties(clamp(this.payload1Kg,0,3),clamp(this.payload2Kg,0,3));
    const h=s.headingDeg*RAD,p=s.pitchDeg*RAD,r=s.rollDeg*RAD;
    if(flying||landing){
      const col=s.inputs.collective, f=s.assistForward||s.inputs.forward, side=s.inputs.strafe;
      let vx=(Math.sin(h)*f+Math.cos(h)*side)*c.maxSpeedMS;
      let vz=(-Math.cos(h)*f+Math.sin(h)*side)*c.maxSpeedMS;
      if(mission&&['climb','transit','landing'].includes(mission.stage)){
        const target=mission.stage==='climb'?{x:s.holdX,z:s.holdZ}:mission;
        const limit=mission.stage==='transit'?Math.min(6,c.maxSpeedMS):2;
        const wx=this.windMS*Math.sin(this.windDeg*RAD),wz=-this.windMS*Math.cos(this.windDeg*RAD);
        vx=clamp((target.x-s.xM)*.75-.32*wx,-limit,limit);vz=clamp((target.z-s.zM)*.75-.32*wz,-limit,limit);
      }else if(landing){vx=clamp((s.holdX-s.xM)*.65-.32*this.windMS*Math.sin(this.windDeg*RAD),-2,2);vz=clamp((s.holdZ-s.zM)*.65+.32*this.windMS*Math.cos(this.windDeg*RAD),-2,2);}
      else if(s.mode==='Return to home'||s.mode==='Autonomous delivery'){
        const targetZ=s.mode==='Return to home'?0:-25;
        vx=clamp(-s.xM*.7,-c.maxSpeedMS,c.maxSpeedMS);vz=clamp((targetZ-s.zM)*.7,-c.maxSpeedMS,c.maxSpeedMS);
        if(Math.hypot(s.xM,s.zM-targetZ)<.7&&s.speedMS<.5)this.beginLanding();
      }else if(s.mode==='Position hold'){
        if(Math.abs(f)+Math.abs(side)>.05){s.holdX=s.xM;s.holdZ=s.zM;}
        else {vx=clamp((s.holdX-s.xM)*.8,-3,3);vz=clamp((s.holdZ-s.zM)*.8,-3,3);}
      }
      const accelX=(vx-s.vx)*1.1,accelZ=(vz-s.vz)*1.1;
      const limit=c.maxTiltDeg*RAD;
      const angleMode=!landing&&(s.mode==='Manual'||s.mode==='Stabilised');
      const pitchTarget=angleMode?-f*limit:clamp((accelZ*Math.cos(h)-accelX*Math.sin(h))/G,-limit,limit);
      const rollTarget=angleMode?-side*limit:clamp(-(accelX*Math.cos(h)+accelZ*Math.sin(h))/G,-limit,limit);
      if(!landing&&s.altHoldM===null&&Math.abs(col)<.05&&s.mode!=='Manual'&&s.mode!=='Stabilised')s.altHoldM=s.altitudeM;
      const vertical=landing?-Math.min(c.landingDescentMS,Math.max(.18,s.altitudeM*.9)):
        s.altHoldM!==null?clamp((s.altHoldM-s.altitudeM)*1.5,-c.maxSinkRateMS,c.maxClimbRateMS):
        col*(col>=0?c.maxClimbRateMS:c.maxSinkRateMS);
      const desiredVy=Math.min(vertical,Math.max(0,(c.maxAltitudeM-s.altitudeM)*1.2));
      const lift=s.mode==='Manual'&&!landing&&!s.autoTakeoff?mp.mass*G*(1+.65*col):mp.mass*Math.max(0,G+clamp((desiredVy-s.climbRateMS)*4,-5,5))/Math.max(.65,thrustDirection(p,r,h).y);
      const pe=pitchTarget-p,re=rollTarget-r,ye=-s.inputs.yaw*c.maxYawRateDegS*RAD-s.yawRate;
      s.pitchIntegral=clamp(s.pitchIntegral+pe*dt,-.2,.2);
      s.rollIntegral=clamp(s.rollIntegral+re*dt,-.2,.2);
      s.yawIntegral=clamp(s.yawIntegral+ye*dt,-.5,.5);
      const tx=mp.ix*(18*pe-7*s.pitchRate+2*s.pitchIntegral);
      const tz=mp.iz*(18*re-7*s.rollRate+2*s.rollIntegral);
      const ty=mp.iy*(3*ye+.6*s.yawIntegral);
      targets=mixThrust(lift,tx,ty,tz,MOTOR_LAYOUT,mp.cx,mp.cz,THRUST_PER_RPM2*c.maxRpm**2).map(t=>Math.sqrt(t/THRUST_PER_RPM2));
    }
    s.motors.forEach((m,i)=>{
      m.targetRpm=targets[i];m.escPct=100*m.targetRpm/c.maxRpm;
      const rate=m.targetRpm>m.rpm?c.spoolUpRpmPerSec:emergency||s.phase==='SAFE_STOP'?c.emergencySpoolDownRpmPerSec:c.spoolDownRpmPerSec;
      // Faster closed-loop response above ground; on-ground diagnostics retain the configured slew.
      m.rpm=approach(m.rpm,m.targetRpm,rate*dt*(flying||landing?5:1));
      m.thrustN=THRUST_PER_RPM2*m.rpm**2;
    });
    if(airborne&&!((mission?.durationSec)&&['climb','transit','landing'].includes(mission.stage))){
      const wrench=rotorWrench(s.motors,mp.cx,mp.cz);
      const up=thrustDirection(p,r,h);
      // Wind and gusts drift the aircraft and add a small attitude disturbance.
      const gust=this.config.windGustMS*(.55+.45*Math.sin(s.simTimeSec*.37)*Math.cos(s.simTimeSec*.13));
      const effectiveWind=this.windMS+gust;
      const windX=effectiveWind*Math.sin(this.windDeg*RAD),windZ=-effectiveWind*Math.cos(this.windDeg*RAD);
      s.vx+=(wrench.lift*up.x/mp.mass-.35*(s.vx-windX))*dt;
      s.vz+=(wrench.lift*up.z/mp.mass-.35*(s.vz-windZ))*dt;
      s.climbRateMS+=(wrench.lift*up.y/mp.mass-G-.18*s.climbRateMS)*dt;
      const wx=s.pitchRate,wy=s.yawRate,wz=s.rollRate;
      s.pitchRate+=( (wrench.tx+(mp.iy-mp.iz)*wy*wz)/mp.ix-.35*wx)*dt;
      s.yawRate+=( (wrench.ty+(mp.iz-mp.ix)*wz*wx)/mp.iy-.35*wy)*dt;
      s.rollRate+=( (wrench.tz+(mp.ix-mp.iy)*wx*wy)/mp.iz-.35*wz)*dt;
      if(this.config.windGustMS>0){
        const gustForce=gust*.015;
        s.pitchRate+=gustForce*Math.sin(s.simTimeSec*.61+s.headingDeg*RAD)*dt;
        s.rollRate+=gustForce*Math.cos(s.simTimeSec*.47+s.xM*.01)*dt;
      }
      const omega=this.omega.set(s.pitchRate,s.yawRate,s.rollRate),rate=omega.length();
      if(rate>1e-9)this.attitude.multiply(this.deltaAttitude.setFromAxisAngle(omega.multiplyScalar(1/rate),rate*dt)).normalize();
      const euler=this.attitudeEuler.setFromQuaternion(this.attitude,'YXZ');
      s.pitchDeg=euler.x/RAD;s.rollDeg=euler.z/RAD;s.headingDeg=((-euler.y/RAD)%360+360)%360;
      s.altitudeM+=s.climbRateMS*dt;
      s.xM+=s.vx*dt;s.zM+=s.vz*dt;s.speedMS=Math.hypot(s.vx,s.vz);
      if(s.altitudeM<=0){
        const contactSpeed=s.speedMS;
        s.altitudeM=0;s.climbRateMS=0;s.vx=0;s.vz=0;s.speedMS=0;
        s.pitchDeg=0;s.rollDeg=0;this.attitude.setFromAxisAngle(this.verticalAxis,-s.headingDeg*RAD);s.pitchRate=0;s.rollRate=0;s.yawRate=0;
        s.pitchIntegral=0;s.rollIntegral=0;s.yawIntegral=0;
        // Ground reaction supports weight during spool-up rather than cancelling takeoff.
        if(emergency||landing||(flying&&!s.autoTakeoff&&s.inputs.collective<-.05)){
          s.phase=emergency?'SAFE_STOP':this.autoStopOnLand?'STOPPING':'READY';
          s.autoTakeoff=false;s.autoLand=false;s.altHoldM=null;s.mode='Position hold';this.autoStopOnLand=false;
          if(mission?.stage==='landing'&&!emergency){
            mission.touchdownErrorM=Math.hypot(s.xM-mission.x,s.zM-mission.z);mission.touchdownSpeedMS=contactSpeed;
            const arrived=mission.touchdownErrorM<=5&&contactSpeed<1;
            mission.stage=arrived?'arrived':'aborted';mission.reason=arrived?'':'Touchdown outside virtual pad or too fast';
            this.say(arrived?'Training delivery: touchdown at clinic pad. Confirm simulated handover.':'Training delivery unsuccessful: '+mission.reason);
          }else this.say(emergency?'Emergency ground contact. Reset required.':'Touchdown (simulated).');
          this.emit();
        }
      }
      if(flying&&s.autoTakeoff&&s.altHoldM!==null&&Math.abs(s.altHoldM-s.altitudeM)<.1){
        s.autoTakeoff=false;this.say('Take-off complete; altitude hold (simulated).');this.emit();
      }
    }
    // Time-compressed visual training route, separate from untimed physics missions.
    if(mission?.durationSec && ['climb','transit','landing'].includes(mission.stage)){
      const t=clamp((s.simTimeSec-mission.startedAt)/mission.durationSec,0,1);
      const ease=(v:number)=>{v=clamp(v,0,1);return v*v*v*(10+v*(-15+6*v));};
      const progress=ease((t-.2)/.6);
      const ox=mission.originX??0,oz=mission.originZ??0;
      const x=ox+(mission.x-ox)*progress,z=oz+(mission.z-oz)*progress;
      const altitude=mission.altitude*ease(t/.2)*(1-ease((t-.8)/.2));
      s.climbRateMS=(altitude-s.altitudeM)/dt;
      s.headingDeg=(Math.atan2(mission.x-ox,-(mission.z-oz))/RAD+360)%360;
      this.attitude.setFromAxisAngle(this.verticalAxis,-s.headingDeg*RAD);
      s.vx=(x-s.xM)/dt;s.vz=(z-s.zM)/dt;
      s.xM=x;s.zM=z;s.altitudeM=altitude;s.speedMS=Math.hypot(s.vx,s.vz);
      mission.stage=t<.2?'climb':t<.8?'transit':'landing';
      if(t>=1-1e-9){
        s.xM=mission.x;s.zM=mission.z;s.altitudeM=0;
        s.phase='STOPPING';s.autoTakeoff=false;s.autoLand=false;s.altHoldM=null;
        s.vx=0;s.vz=0;s.speedMS=0;s.climbRateMS=0;s.pitchDeg=0;s.rollDeg=0;
        this.attitude.setFromAxisAngle(this.verticalAxis,-s.headingDeg*RAD);
        s.pitchRate=0;s.rollRate=0;s.yawRate=0;s.holdX=x;s.holdZ=z;
        mission.touchdownErrorM=Math.hypot(s.xM-mission.x,s.zM-mission.z);mission.touchdownSpeedMS=s.speedMS;mission.stage='arrived';this.say('Timed training flight: touchdown at virtual clinic pad.');this.emit();
      }
    }
    // Approximate propulsive power scales with RPM cubed; voltage sags under load.
    s.powerW=(s.armed?12:0)+s.motors.reduce((sum,m)=>sum+(m.escPct>0?180*(m.rpm/4500)**3:0),0);
    const openV=39.6+10.8*s.batteryPct/100;
    s.current=s.powerW/Math.max(36,s.voltage);
    s.voltage=Math.max(36,openV-.035*s.current);
    s.batteryPct=Math.max(0,s.batteryPct-s.current*dt/(BATTERY_AH*3600)*100);
    if(s.batteryPct<=0&&airborne){
      if(this.config.unlimitedEndurance){
        s.batteryPct=100;
        this.say('Simulated battery pack swapped. Unlimited-endurance exploration remains available (simulation only).');
      } else if(!emergency) this.emergencyShutdown('Simulated battery depleted');
    } else if(s.batteryPct<10&&flying&&!this.config.unlimitedEndurance){this.cancelMedicalDelivery('Low simulated battery');this.autoStopOnLand=true;this.beginLanding();this.say('Low simulated battery: controlled landing.');}
    if(!s.history.length||s.simTimeSec-s.history[s.history.length-1].t>=1){
      s.history.push({t:s.simTimeSec,altitude:s.altitudeM,speed:s.speedMS,battery:s.batteryPct});
      if(s.history.length>300)s.history.shift();
    }

    if (s.phase === 'STOPPING' && s.motors.every((m) => m.rpm === 0)) {
      s.phase = 'OFF';s.armed=false;
      this.say('Motors stopped.');
      this.emit();
    }
  }
}

/** The single shared aircraft state used by the Garage model, Virtual Flight desktop controls and paired mobile remote. */
export const flight = new FlightSim();

interface Ticker {refs:number;raf:number;last:number}
const tickers=new Map<FlightSim,Ticker>();
/** One animation loop per simulation, shared by its subscribers. Isolated training
 * aircraft never advance or mutate the Garage/mobile simulation. */
export function acquireFlightTicker(sim: FlightSim = flight): () => void {
  if (typeof window === 'undefined' || typeof requestAnimationFrame !== 'function') return () => {};
  let ticker=tickers.get(sim);
  if(!ticker){
    const t:Ticker={refs:0,raf:0,last:performance.now()};
    tickers.set(sim,t);ticker=t;
    const loop=(ts:number)=>{
      if(tickers.get(sim)!==t)return;
      t.raf=requestAnimationFrame(loop);
      // Render stalls must not silently slow all flight physics to one tenth
      // of real time. Catch up in the existing bounded integrator steps, while
      // discarding long tab-suspension gaps instead of teleporting the aircraft.
      let remaining=Math.min(.5,Math.max(0,(ts-t.last)/1000));t.last=ts;
      if(typeof document!=='undefined'&&document.hidden)return;
      while(remaining>1e-9){const dt=Math.min(.1,remaining);sim.step(dt);remaining-=dt;}
    };
    t.raf=requestAnimationFrame(loop);
  }
  ticker.refs++;
  let released=false;
  return ()=>{if(released)return;released=true;const t=tickers.get(sim);if(t&&--t.refs===0){cancelAnimationFrame(t.raf);tickers.delete(sim);}};
}

