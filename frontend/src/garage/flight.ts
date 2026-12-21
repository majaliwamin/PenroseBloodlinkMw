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

export type TimeOfDay = 'day' | 'dusk' | 'night' | 'dawn';
export type LightingPreset = 'off' | 'day' | 'night' | 'takeoff_landing' | 'navigation' | 'emergency' | 'custom';
export type FlightScenario = 'day_delivery' | 'dusk_departure' | 'night_navigation' | 'night_landing' | 'low_visibility_night' | 'emergency_return';

export interface LightingState {
  nav: boolean;
  beacon: boolean;
  strobe: boolean;
  landing: boolean;
  search: boolean;
  downward: boolean;
  preset: LightingPreset;
}

export interface EnvironmentState {
  timeOfDay: TimeOfDay;
  transition: number; // 0..1 manual blend (1 = full selected)
}

export const LIGHTING_PRESETS: Record<LightingPreset, Omit<LightingState,'preset'>> = {
  off:               { nav:false, beacon:false, strobe:false, landing:false, search:false, downward:false },
  day:               { nav:true,  beacon:true,  strobe:true,  landing:false, search:false, downward:false },
  night:             { nav:true,  beacon:true,  strobe:true,  landing:true,  search:false, downward:false },
  takeoff_landing:   { nav:true,  beacon:true,  strobe:true,  landing:true,  search:false, downward:true  },
  navigation:        { nav:true,  beacon:true,  strobe:true,  landing:false, search:false, downward:false },
  emergency:         { nav:true,  beacon:true,  strobe:true,  landing:true,  search:true,  downward:true  },
  custom:            { nav:false, beacon:false, strobe:false, landing:false, search:false, downward:false },
};

export const SCENARIO_PRESETS: Record<FlightScenario, {label:string; timeOfDay:TimeOfDay; lighting:LightingPreset; visibility:number; note:string}> = {
  day_delivery:        {label:'Daytime delivery',      timeOfDay:'day',   lighting:'day',             visibility:1.0,  note:'Clear daylight delivery route. Standard navigation and anti-collision lights recommended.'},
  dusk_departure:      {label:'Dusk departure',        timeOfDay:'dusk',  lighting:'takeoff_landing', visibility:0.72, note:'Departing at dusk. Use nav, beacon/strobe and landing lights during take-off.'},
  night_navigation:    {label:'Night navigation',      timeOfDay:'night', lighting:'night',           visibility:0.45, note:'Night route. Navigation, anti-collision and landing/search lights as needed for visibility.'},
  night_landing:       {label:'Night-time landing',    timeOfDay:'night', lighting:'takeoff_landing', visibility:0.4,  note:'Night landing. Landing and downward lights required for surface visibility.'},
  low_visibility_night:{label:'Low-visibility night',  timeOfDay:'night', lighting:'emergency',       visibility:0.22, note:'Low visibility night operation. Maximum conspicuity lighting required; simulation only, not real-world clearance.'},
  emergency_return:    {label:'Emergency return-to-base',timeOfDay:'dusk', lighting:'emergency',       visibility:0.5,  note:'Emergency return. Emergency visibility preset active; follow real procedures outside simulation.'},
};

export interface LightingSnapshot extends LightingState {
  beaconOn: boolean; // computed flash phase
  strobeOn: boolean; // computed flash phase
  navFrontOn: boolean; // alternating front green
  navRearOn: boolean;  // alternating rear red
}

export interface EnvironmentSnapshot extends EnvironmentState {
  visibility: number;
  scenario: FlightScenario;
  scenarioLabel: string;
  scenarioNote: string;
}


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
  positionLimitM: number;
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
  maxAltitudeM: 60,
  positionLimitM: 60,
  horizontalAccelMS2: 3.5,
  verticalAccelMS2: 2.2,
  attitudeTauSec: 0.3,
  takeoffTargetM: 3,
  touchdownAltM: 0.03,
  cruiseForward: 0.6,
};

/** Six-rotor hexa layout that matches the Garage concept model (angles in degrees, from +X towards +Z). */
export const MOTOR_LAYOUT: readonly { angleDeg: number; position: string; dir: 1 | -1 }[] = [
  // Angles from +X toward +Z. Physical model: front/nose = +Z (smaller end), rear = -Z.
  // Left payload side = -X, right side = +X. Camera faces +Z.
  { angleDeg: 30,  position: 'Front right', dir: 1 },
  { angleDeg: 90,  position: 'Nose (front)', dir: -1 },
  { angleDeg: 150, position: 'Front left', dir: 1 },
  { angleDeg: 210, position: 'Rear left', dir: -1 },
  { angleDeg: 270, position: 'Rear centre', dir: 1 },
  { angleDeg: 330, position: 'Rear right', dir: -1 },
];

export const MOTOR_COUNT = MOTOR_LAYOUT.length;

export interface MotorState { index: number; name: string; position: string; angleDeg: number; dir: number; rpm: number; targetRpm: number; }

export interface FlightSnapshot {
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
  lighting: LightingSnapshot;
  environment: EnvironmentSnapshot;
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
  lighting: LightingState;
  environment: EnvironmentState;
  scenario: FlightScenario;
}

export class FlightSim {
  config: FlightConfig = { ...DEFAULT_FLIGHT_CONFIG };
  private state: InternalState = this.freshState();
  private startupT = 0;
  private autoStopOnLand = false;
  private groundCollectiveArmed = false;
  private listeners = new Set<() => void>();

  private freshState(): InternalState {
    return {
      phase: 'OFF',
      motors: MOTOR_LAYOUT.map((m, index) => ({ index, name: `Motor ${index + 1}`, position: m.position, angleDeg: m.angleDeg, dir: m.dir, rpm: 0, targetRpm: 0 })),
      inputs: { forward: 0, strafe: 0, collective: 0, yaw: 0 },
      altitudeM: 0, climbRateMS: 0, speedMS: 0, xM: 0, zM: 0, vx: 0, vz: 0,
      headingDeg: 0, pitchDeg: 0, rollDeg: 0,
      batteryPct: this.config.batterySimStartPct,
      startupProgress: 0, startupStep: '', message: 'Motors stopped. Press START to begin the propulsion startup sequence.',
      manualMotors: false, manualTargets: MOTOR_LAYOUT.map(() => this.config.idleRpm),
      autoTakeoff: false, autoLand: false, altHoldM: null, assistForward: 0, simTimeSec: 0,
      lighting: { ...LIGHTING_PRESETS.day, preset: 'day' },
      environment: { timeOfDay: 'day', transition: 1 },
      scenario: 'day_delivery',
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

  private lightingSnapshot(): LightingSnapshot {
    const t = this.state.simTimeSec;
    // Beacon: ~1 Hz, short red flash (aviation-style pulse).
    const beaconOn = this.state.lighting.beacon && (t % 1.0) < 0.12;
    // Strobe: double flash pattern ~1 Hz.
    const phase = t % 1.0;
    const strobeOn = this.state.lighting.strobe && ((phase >= 0.0 && phase < 0.06) || (phase >= 0.16 && phase < 0.22));
    // Nav alternate phase: front green / rear red alternate continuously when nav is on.
    const navPhase = Math.floor(t / 0.5) % 2 === 0;
    return { ...this.state.lighting, beaconOn, strobeOn, navFrontOn: this.state.lighting.nav && navPhase, navRearOn: this.state.lighting.nav && !navPhase };
  }

  snapshot(): FlightSnapshot {
    const s = this.state;
    const c = this.config;
    const sc = SCENARIO_PRESETS[s.scenario];
    return {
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
      lighting: this.lightingSnapshot(),
      environment: { ...s.environment, visibility: sc.visibility, scenario: s.scenario, scenarioLabel: sc.label, scenarioNote: sc.note },
    };
  }

  /** All control sources (keyboard, touch pad, scenarios, paired phone) write through this one method. */
  setInputs(patch: Partial<FlightInputs>) {
    const i = this.state.inputs;
    if (patch.forward !== undefined) i.forward = clamp(finite(patch.forward), -1, 1);
    if (patch.strafe !== undefined) i.strafe = clamp(finite(patch.strafe), -1, 1);
    if (patch.collective !== undefined) i.collective = clamp(finite(patch.collective), -1, 1);
    if (patch.yaw !== undefined) i.yaw = clamp(finite(patch.yaw), -1, 1);
    if (Math.abs(i.forward) > 0.05 || Math.abs(i.strafe) > 0.05 || Math.abs(i.collective) > 0.05 || Math.abs(i.yaw) > 0.05) {
      this.state.assistForward = 0;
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
    const s = this.state;
    if (s.phase === 'OFF' || s.phase === 'STOPPING') return false;
    if (s.phase === 'SAFE_STOP' || s.phase === 'EMERGENCY') { this.say('Emergency stop is latched. Press RESET.'); this.emit(); return false; }
    if (s.phase === 'FLYING' || s.phase === 'LANDING') {
      this.autoStopOnLand = true;
      this.beginLanding();
      this.say('Controlled landing started. Motors will stop after touchdown (simulated).');
      this.emit();
      return true;
    }
    s.phase = 'STOPPING';
    s.startupStep = '';
    s.autoTakeoff = false; s.autoLand = false; s.altHoldM = null; s.assistForward = 0;
    this.groundCollectiveArmed = false;
    this.say('Motors spooling down (controlled deceleration).');
    this.emit();
    return true;
  }

  reset() {
    this.config.batterySimStartPct = clamp(this.config.batterySimStartPct, 0, 100);
    this.state = this.freshState();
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
    const s = this.state;
    if (s.phase !== 'FLYING') return false;
    s.autoTakeoff = false; s.autoLand = false; s.assistForward = 0;
    s.altHoldM = s.altitudeM;
    this.say(`Hover hold at ${s.altitudeM.toFixed(1)} m (simulated).`);
    this.emit();
    return true;
  }

  cruise(): boolean {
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
    const s = this.state;
    s.phase = 'LANDING';
    s.autoTakeoff = false; s.autoLand = true; s.assistForward = 0;
    s.altHoldM = null;
  }

  requestLanding(): boolean {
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
    const s = this.state;
    if (s.phase === 'OFF') { this.say('Motors are already stopped.'); this.emit(); return false; }
    const airborne = s.altitudeM > this.config.touchdownAltM || s.phase === 'FLYING' || s.phase === 'LANDING' || s.phase === 'EMERGENCY';
    s.autoTakeoff = false; s.autoLand = false; s.altHoldM = null; s.assistForward = 0;
    s.manualMotors = false;
    s.phase = airborne ? 'EMERGENCY' : 'SAFE_STOP';
    this.say(airborne ? `${reason}: all six motors cut. Emergency descent (simulated).` : `${reason}: all six motors cut. Reset the simulator to restart.`);
    for (const m of s.motors) m.targetRpm = 0;
    this.emit();
    return true;
  }

  setManualMotors(on: boolean, targets?: number[]) {
    const s = this.state;
    s.manualMotors = on;
    if (targets) s.manualTargets = s.manualTargets.map((v, i) => clamp(finite(targets[i] ?? v), 0, this.config.maxRpm));
    if (!on) s.manualTargets = MOTOR_LAYOUT.map(() => this.config.idleRpm);
    if (on && s.phase === 'READY') this.say('Independent motor test active. Take-off is blocked until it is switched off.');
    this.emit();
  }

  setMotorTestTarget(index: number, rpm: number) {
    if (index < 0 || index >= MOTOR_COUNT) return;
    this.state.manualTargets[index] = clamp(finite(rpm), 0, this.config.maxRpm);
  }

  // ---- Lighting / environment controls (simulation only) ----
  setLighting(patch: Partial<LightingState>) {
    const l = this.state.lighting;
    if (patch.nav !== undefined) l.nav = !!patch.nav;
    if (patch.beacon !== undefined) l.beacon = !!patch.beacon;
    if (patch.strobe !== undefined) l.strobe = !!patch.strobe;
    if (patch.landing !== undefined) l.landing = !!patch.landing;
    if (patch.search !== undefined) l.search = !!patch.search;
    if (patch.downward !== undefined) l.downward = !!patch.downward;
    l.preset = patch.preset ?? 'custom';
    this.emit();
  }
  applyLightingPreset(preset: LightingPreset) {
    const p = LIGHTING_PRESETS[preset];
    this.state.lighting = { ...p, preset };
    this.emit();
  }
  setEnvironment(patch: Partial<EnvironmentState>) {
    if (patch.timeOfDay !== undefined) this.state.environment.timeOfDay = patch.timeOfDay;
    if (patch.transition !== undefined) this.state.environment.transition = clamp(patch.transition, 0, 1);
    this.emit();
  }
  applyScenario(scenario: FlightScenario) {
    const sc = SCENARIO_PRESETS[scenario];
    this.state.scenario = scenario;
    this.state.environment.timeOfDay = sc.timeOfDay;
    this.applyLightingPreset(sc.lighting);
    this.state.lighting.preset = sc.lighting;
    this.state.environment.transition = 1;
    this.say(`Scenario: ${sc.label}. ${sc.note}`);
    this.emit();
  }
  /** Lighting adequacy warning for current scenario (simulation feedback only). */
  lightingWarning(): string | null {
    const s = this.state;
    const l = s.lighting;
    const nightish = s.environment.timeOfDay === 'night' || s.environment.timeOfDay === 'dusk';
    if (nightish && !l.nav) return 'Warning: navigation lights are OFF during low-light operation (simulation).';
    if (nightish && (!l.beacon || !l.strobe)) return 'Warning: anti-collision lighting is incomplete during low-light operation (simulation).';
    if (s.scenario === 'night_landing' && (!l.landing || !l.downward)) return 'Warning: landing/downward illumination is OFF for night landing scenario (simulation).';
    if (s.scenario === 'low_visibility_night' && (!l.landing || !l.search)) return 'Warning: landing/search lights recommended for low-visibility night scenario (simulation).';
    return null;
  }

  step(dtRaw: number) {
    const dt = clamp(dtRaw, 0, 0.1);
    if (dt <= 0) return;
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

    const flying = s.phase === 'FLYING';
    const hoverRpm = c.idleRpm + c.hoverRpmFraction * (c.maxRpm - c.idleRpm);
    if (flying) {
      if (s.manualMotors) {
        targets = MOTOR_LAYOUT.map((_, i) => clamp(s.manualTargets[i], 0, c.maxRpm));
      } else {
        const fwd = s.assistForward !== 0 ? s.assistForward : s.inputs.forward;
        const col = s.inputs.collective;
        const base = hoverRpm + col * (col >= 0 ? (c.maxRpm - hoverRpm) * 0.8 : (hoverRpm - c.minFlightRpm) * 0.8);
        targets = MOTOR_LAYOUT.map((m, i) => {
          const a = (m.angleDeg * Math.PI) / 180;
          const frontness = Math.sin(a); // +Z is model front/nose
          const rightness = Math.cos(a);
          return clamp(
            base - frontness * fwd * c.mixerPitchRpm - rightness * s.inputs.strafe * c.mixerRollRpm + m.dir * s.inputs.yaw * c.mixerYawRpm,
            c.minFlightRpm, c.maxRpm,
          );
        });
      }
    } else if (s.phase === 'LANDING') {
      targets = MOTOR_LAYOUT.map(() => hoverRpm);
    }

    s.motors.forEach((m, i) => {
      m.targetRpm = targets[i];
      const emergency = s.phase === 'EMERGENCY' || s.phase === 'SAFE_STOP';
      const rate = m.targetRpm > m.rpm ? c.spoolUpRpmPerSec : emergency ? c.emergencySpoolDownRpmPerSec : c.spoolDownRpmPerSec;
      m.rpm = approach(m.rpm, m.targetRpm, rate * dt);
      if (Math.abs(m.rpm) < 0.5 && m.targetRpm === 0) m.rpm = 0;
    });

    // ---- Vertical, horizontal and attitude motion ----
    let desiredVz = 0;
    let desiredVx = 0;
    let desiredVzWorld = 0;
    if (flying) {
      if (s.manualMotors) {
        const avg = s.motors.reduce((sum, m) => sum + m.rpm, 0) / MOTOR_COUNT;
        const lift = (avg - c.idleRpm) / Math.max(1, c.maxRpm - c.idleRpm);
        desiredVz = clamp((lift - c.hoverRpmFraction) * 2 * c.maxClimbRateMS, -c.maxSinkRateMS, c.maxClimbRateMS);
        if (s.altHoldM !== null) desiredVz = clamp((s.altHoldM - s.altitudeM) * 1.2, -c.maxSinkRateMS, c.maxClimbRateMS * 0.8);
      } else if (s.altHoldM !== null) {
        desiredVz = clamp((s.altHoldM - s.altitudeM) * 1.2, -c.maxSinkRateMS, c.maxClimbRateMS * 0.8);
      } else {
        const col = s.inputs.collective;
        desiredVz = col >= 0 ? col * c.maxClimbRateMS : col * c.maxSinkRateMS;
      }
      const h = (s.headingDeg * Math.PI) / 180;
      const ef = s.assistForward !== 0 ? s.assistForward : s.inputs.forward;
      const es = s.inputs.strafe;
      // Heading 0 faces +Z (model front/nose). Forward = (sin h, cos h); right = (cos h, -sin h).
      // This keeps movement aligned with the model's physical front camera/payload orientation.
      desiredVx = (Math.sin(h) * ef + Math.cos(h) * es) * c.maxSpeedMS;
      desiredVzWorld = (Math.cos(h) * ef - Math.sin(h) * es) * c.maxSpeedMS;
      s.vx = approach(s.vx, desiredVx, c.horizontalAccelMS2 * dt);
      s.vz = approach(s.vz, desiredVzWorld, c.horizontalAccelMS2 * dt);
      if (s.manualMotors) {
        const avg = Math.max(1, s.motors.reduce((sum, m) => sum + m.rpm, 0) / MOTOR_COUNT);
        let pitchSum = 0, rollSum = 0, yawSum = 0;
        for (const m of s.motors) {
          const a = (m.angleDeg * Math.PI) / 180;
          pitchSum += (m.rpm - avg) * Math.sin(a); // +Z is model front/nose
          rollSum += (m.rpm - avg) * Math.cos(a);
          yawSum += m.dir * (m.rpm - avg);
        }
        s.headingDeg = (s.headingDeg + clamp(yawSum / (avg * 10), -1, 1) * c.maxYawRateDegS * dt + 360) % 360;
        desiredVx = s.vx; desiredVzWorld = s.vz;
      } else {
        s.headingDeg = (s.headingDeg + s.inputs.yaw * c.maxYawRateDegS * dt + 360) % 360;
      }
      s.xM += s.vx * dt;
      s.zM += s.vz * dt;
      const radial = Math.hypot(s.xM, s.zM);
      if (radial > c.positionLimitM) {
        const k = c.positionLimitM / radial;
        s.xM *= k; s.zM *= k;
        const nx = s.xM / c.positionLimitM, nz = s.zM / c.positionLimitM;
        const outward = s.vx * nx + s.vz * nz;
        if (outward > 0) { s.vx -= outward * nx; s.vz -= outward * nz; }
      }
      s.speedMS = Math.hypot(s.vx, s.vz);
    } else if (s.phase === 'LANDING') {
      desiredVz = -c.landingDescentMS;
      s.vx = approach(s.vx, 0, c.horizontalAccelMS2 * dt);
      s.vz = approach(s.vz, 0, c.horizontalAccelMS2 * dt);
      s.xM += s.vx * dt; s.zM += s.vz * dt;
      s.speedMS = Math.hypot(s.vx, s.vz);
    } else if (s.phase === 'EMERGENCY') {
      desiredVz = -c.emergencyDescentMS;
      s.vx = approach(s.vx, 0, c.horizontalAccelMS2 * 2 * dt);
      s.vz = approach(s.vz, 0, c.horizontalAccelMS2 * 2 * dt);
      s.xM += s.vx * dt; s.zM += s.vz * dt;
      s.speedMS = Math.hypot(s.vx, s.vz);
    } else {
      s.vx = 0; s.vz = 0; s.speedMS = 0; s.climbRateMS = 0;
    }

    const airbornePhase = flying || s.phase === 'LANDING' || s.phase === 'EMERGENCY';
    if (airbornePhase) {
      s.climbRateMS = approach(s.climbRateMS, desiredVz, c.verticalAccelMS2 * dt);
      s.altitudeM += s.climbRateMS * dt;
      if (s.altitudeM >= c.maxAltitudeM) { s.altitudeM = c.maxAltitudeM; s.climbRateMS = Math.min(s.climbRateMS, 0); }
      if (s.altitudeM <= 0) {
        s.altitudeM = 0; s.climbRateMS = 0; s.vx = 0; s.vz = 0; s.speedMS = 0;
        if (s.phase === 'EMERGENCY') {
          s.phase = 'SAFE_STOP';
          s.autoTakeoff = false; s.autoLand = false;
          this.say('Emergency landing complete. Motors are cut. Press RESET to restart.');
          this.emit();
        } else if (s.phase === 'LANDING') {
          s.autoLand = false;
          if (this.autoStopOnLand) {
            this.autoStopOnLand = false;
            s.phase = 'STOPPING';
            this.say('Touchdown. Motors spooling down (controlled stop).');
          } else {
            s.phase = 'READY';
            this.say('Touchdown. Ground idle reached.');
          }
          this.emit();
        } else if (s.phase === 'FLYING') {
          s.phase = 'READY';
          s.autoTakeoff = false; s.altHoldM = null;
          this.say('Touchdown. Ground idle reached.');
          this.emit();
        }
      } else if (flying && s.autoTakeoff && s.altHoldM !== null && Math.abs(s.altHoldM - s.altitudeM) < 0.06) {
        s.autoTakeoff = false;
        this.say(`Hover at ${s.altitudeM.toFixed(1)} m (simulated).`);
        this.emit();
      }
    }

    // ---- Attitude ----
    let pitchTarget = 0, rollTarget = 0;
    if (flying) {
      if (s.manualMotors) {
        const avg = Math.max(1, s.motors.reduce((sum, m) => sum + m.rpm, 0) / MOTOR_COUNT);
        let pitchSum = 0, rollSum = 0;
        for (const m of s.motors) {
          const a = (m.angleDeg * Math.PI) / 180;
          pitchSum += (m.rpm - avg) * Math.sin(a); // +Z is model front/nose
          rollSum += (m.rpm - avg) * Math.cos(a);
        }
        pitchTarget = clamp(-pitchSum / (avg * 0.3), -1, 1) * c.maxTiltDeg;
        rollTarget = clamp(-rollSum / (avg * 0.3), -1, 1) * c.maxTiltDeg;
      } else {
        const ef = s.assistForward !== 0 ? s.assistForward : s.inputs.forward;
        pitchTarget = ef * c.maxTiltDeg; // forward motion pitches nose down toward +Z
        rollTarget = -s.inputs.strafe * c.maxTiltDeg;
      }
    }
    const k = Math.min(1, dt / Math.max(0.02, c.attitudeTauSec));
    s.pitchDeg += (pitchTarget - s.pitchDeg) * k;
    s.rollDeg += (rollTarget - s.rollDeg) * k;

    // ---- Simulated battery ----
    const drain = flying || s.phase === 'LANDING' || s.phase === 'EMERGENCY'
      ? c.batteryDrainFlightPctPerMin
      : s.phase === 'STARTING' || s.phase === 'READY' || s.phase === 'STOPPING' ? c.batteryDrainIdlePctPerMin : 0;
    if (drain > 0 && s.batteryPct > 0) {
      s.batteryPct = Math.max(0, s.batteryPct - (drain * dt) / 60);
      if (s.batteryPct <= 0 && (flying || s.phase === 'LANDING' || s.phase === 'EMERGENCY')) {
        this.emergencyShutdown('Simulated battery depleted');
      }
    }

    if (s.phase === 'STOPPING' && s.motors.every((m) => m.rpm === 0)) {
      s.phase = 'OFF';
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
      const dt=Math.min(.1,Math.max(0,(ts-t.last)/1000));t.last=ts;
      if(dt>0)sim.step(dt);
    };
    t.raf=requestAnimationFrame(loop);
  }
  ticker.refs++;
  let released=false;
  return ()=>{if(released)return;released=true;const t=tickers.get(sim);if(t&&--t.refs===0){cancelAnimationFrame(t.raf);tickers.delete(sim);}};
}
