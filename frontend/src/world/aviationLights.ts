/**
 * Aviation lighting controller for the Bloodlink aircraft.
 *
 * The aircraft nose is local -X, rear is +X, left is +Z and right is -Z.
 * Convention (validated against that forward direction):
 *   left navigation = red, right navigation = green,
 *   forward and rear position = white,
 *   anti-collision beacon = red flash, strobe = white double flash,
 *   under-motor lights = downward white illumination.
 *
 * Timing is deterministic. Lights never flash together by accident.
 */
export type LightingMode = 'auto' | 'flight' | 'ground' | 'inspection' | 'off';

export interface AviationLightSettings {
  master: boolean;
  left: boolean;
  right: boolean;
  front: boolean;
  rear: boolean;
  beacon: boolean;
  strobe: boolean;
  underMotor: boolean;
  brightness: number;
  mode: LightingMode;
  night: boolean;
  beaconHz?: number;
}

export interface EvaluatedAviationLights {
  left: number;
  right: number;
  front: number;
  rear: number;
  beacon: number;
  strobe: number;
  underMotor: number;
  /** Optional simulator-only rear (0), middle (1), front (2) sweep stage. */
  sweepStage?: number;
}

export const AVIATION_LIGHT_COLORS = {
  left: 0xff2626,
  right: 0x20ff62,
  front: 0xffffff,
  rear: 0xffffff,
  beacon: 0xff1f1f,
  strobe: 0xffffff,
  underMotor: 0xeaf4ff,
} as const;

export const AVIATION_CONVENTION = {
  left: 'red',
  right: 'green',
  front: 'white',
  rear: 'white',
  beacon: 'red',
  strobe: 'white',
  underMotor: 'downward white',
} as const;

export const DEFAULT_AVIATION_LIGHT_SETTINGS: AviationLightSettings = {
  master: true,
  left: true,
  right: true,
  front: true,
  rear: true,
  beacon: true,
  strobe: true,
  underMotor: true,
  brightness: 0.75,
  mode: 'auto',
  night: false,
  beaconHz: 1,
};

export const LIGHTING_MODE_LABEL: Record<LightingMode, string> = {
  auto: 'Automatic (flight phase)',
  flight: 'Flight mode (all lights)',
  ground: 'Ground / apron mode',
  inspection: 'Inspection mode',
  off: 'Lights off',
};

export const LIGHTING_MODES: readonly LightingMode[] = ['auto', 'flight', 'ground', 'inspection', 'off'];

/** Red anti-collision beacon: one short flash per period (~40–60 per minute). */
export function beaconLevel(tSec: number, beaconHz = 1): number {
  const hz = Math.max(0.25, Math.min(4, Number.isFinite(beaconHz) ? beaconHz : 1));
  const phase = (((tSec * hz) % 1) + 1) % 1;
  return phase >= 0.04 && phase < 0.18 ? 1 : 0;
}

/** White strobe: brief double flash once per 1.5 s, never the same as the beacon. */
export function strobeLevel(tSec: number): number {
  const phase = (((tSec / 1.5) % 1) + 1) % 1;
  if (phase >= 0.22 && phase < 0.27) return 1;
  if (phase >= 0.32 && phase < 0.37) return 1;
  return 0;
}

/** Three 166.7 ms stages per colour, using the render clock (not flight ticks).
 * Local +X is the tail, -X is the nose. */
export function navigationSweep(tSec:number) {
  const phase=((tSec%1)+1)%1;
  return {red:phase<.5,stage:Math.min(2,Math.floor((phase%.5)*6))};
}
export function navigationSweepLevel(stage:number|undefined,localX:number) {
  if(stage===undefined)return 1;
  const station=localX>0.5?0:localX<-.5?2:1;
  return stage===station?1:0;
}

export function evaluateAviationLights(
  tSec: number,
  settings: AviationLightSettings,
  phase: string,
  sweep = false,
): EvaluatedAviationLights {
  const off: EvaluatedAviationLights = { left: 0, right: 0, front: 0, rear: 0, beacon: 0, strobe: 0, underMotor: 0 };
  if (!settings.master || settings.mode === 'off') return off;
  const level = Math.max(0, Math.min(1, Number.isFinite(settings.brightness) ? settings.brightness : 0.75));
  const mode = settings.mode;
  const airborne = phase === 'FLYING' || phase === 'LANDING' || phase === 'EMERGENCY';
  const powered = phase === 'STARTING' || phase === 'READY' || airborne || phase === 'STOPPING';
  const beaconFlash = beaconLevel(tSec, settings.beaconHz ?? 1);
  const strobeFlash = strobeLevel(tSec);

  let nav = 0;
  let beacon = 0;
  let strobe = 0;
  let under = 0;

  if (mode === 'auto') {
    if (airborne) {
      nav = 1; beacon = beaconFlash; strobe = strobeFlash; under = settings.underMotor ? 0.85 : 0;
    } else if (powered || settings.night) {
      // Night preview and parked aircraft retain visible navigation lights.
      nav = settings.night ? 1 : 0.75; beacon = beaconFlash; strobe = 0; under = settings.underMotor ? 0.35 : 0;
    }
  } else if (mode === 'flight') {
    nav = 1; beacon = beaconFlash; strobe = strobeFlash; under = settings.underMotor ? 0.9 : 0;
  } else if (mode === 'ground') {
    nav = 0.85; beacon = beaconFlash; strobe = 0; under = settings.underMotor ? 0.4 : 0;
  } else if (mode === 'inspection') {
    nav = 0.9; beacon = 0; strobe = 0; under = settings.underMotor ? 1 : 0;
  }

  // Alternate red and green every half second in the virtual aircraft.
  const animation=navigationSweep(tSec);
  const redFlash=animation.red;
  return {
    left: settings.left ? nav * level * (redFlash ? 1 : 0) : 0,
    right: settings.right ? nav * level * (redFlash ? 0 : 1) : 0,
    front: settings.front ? nav * level : 0,
    rear: settings.rear ? nav * level : 0,
    beacon: settings.beacon && (!sweep || redFlash) ? beacon * level : 0,
    strobe: settings.strobe ? strobe * level : 0,
    underMotor: settings.underMotor ? under * level : 0,
    ...(sweep?{sweepStage:animation.stage}:{}),
  };
}

/** Point-light gain: stronger visible falloff at night without washing out emissive shells. */
export function pointLightGain(intensity: number, night: boolean): number {
  return intensity * (night ? 2.3 : 1.35);
}
