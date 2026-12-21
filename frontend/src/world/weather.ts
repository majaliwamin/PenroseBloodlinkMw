/**
 * Configurable weather and daylight model for the Bloodlink flight world.
 * All functions are deterministic and independent of Three.js so they can be
 * unit tested and reused by flight physics and rendering.
 */

export type WeatherPresetId = 'clear' | 'partly-cloudy' | 'overcast' | 'rain' | 'mist' | 'storm';

export interface WeatherPreset {
  id: WeatherPresetId;
  label: string;
  windMS: number;
  windDirDeg: number;
  gustMS: number;
  cloudCover: number;
  rain: number;
  fog: number;
  visibilityM: number;
  humidity: number;
}

export const WEATHER_PRESETS: Record<WeatherPresetId, WeatherPreset> = {
  clear: {
    id: 'clear', label: 'Clear · light breeze',
    windMS: 1.5, windDirDeg: 70, gustMS: 0.5,
    cloudCover: 0.08, rain: 0, fog: 0.04, visibilityM: 24000, humidity: 0.32,
  },
  'partly-cloudy': {
    id: 'partly-cloudy', label: 'Partly cloudy',
    windMS: 3, windDirDeg: 95, gustMS: 1.2,
    cloudCover: 0.42, rain: 0, fog: 0.1, visibilityM: 18000, humidity: 0.48,
  },
  overcast: {
    id: 'overcast', label: 'Overcast',
    windMS: 4.5, windDirDeg: 120, gustMS: 1.6,
    cloudCover: 0.9, rain: 0, fog: 0.24, visibilityM: 11000, humidity: 0.66,
  },
  rain: {
    id: 'rain', label: 'Rain showers',
    windMS: 5.5, windDirDeg: 140, gustMS: 2.2,
    cloudCover: 0.94, rain: 0.65, fog: 0.38, visibilityM: 6500, humidity: 0.86,
  },
  mist: {
    id: 'mist', label: 'Morning mist',
    windMS: 1, windDirDeg: 45, gustMS: 0.4,
    cloudCover: 0.55, rain: 0, fog: 0.72, visibilityM: 1800, humidity: 0.92,
  },
  storm: {
    id: 'storm', label: 'Tropical storm',
    windMS: 9, windDirDeg: 165, gustMS: 4.5,
    cloudCover: 1, rain: 1, fog: 0.62, visibilityM: 3000, humidity: 0.96,
  },
};

export const WEATHER_ORDER: readonly WeatherPresetId[] = [
  'clear', 'partly-cloudy', 'overcast', 'rain', 'mist', 'storm',
];

export interface WeatherSample extends WeatherPreset {
  gustOffsetMS: number;
  effectiveWindMS: number;
  effectiveWindDirDeg: number;
}

export function weatherPreset(id: WeatherPresetId): WeatherPreset {
  return WEATHER_PRESETS[id] ?? WEATHER_PRESETS.clear;
}

/**
 * Sample evolving wind at simulation time t. Gusts use fixed incommensurate
 * sine terms, so the result repeats smoothly without random blinking.
 */
export function sampleWeather(id: WeatherPresetId, tSec: number, seed = 1): WeatherSample {
  const base = weatherPreset(id);
  const phase = (seed % 1000) * 0.013;
  const gustWave = 0.5 + 0.5 * Math.sin(tSec * 0.37 + phase) * Math.cos(tSec * 0.13 + phase * 0.7);
  const swell = 0.5 + 0.5 * Math.sin(tSec * 0.061 + phase * 1.7);
  const gustOffsetMS = base.gustMS * (0.62 * gustWave + 0.38 * swell);
  const directionShift = 8 * Math.sin(tSec * 0.083 + phase) + 4 * Math.sin(tSec * 0.21 + phase * 2);
  return {
    ...base,
    gustOffsetMS,
    effectiveWindMS: base.windMS + gustOffsetMS,
    effectiveWindDirDeg: ((base.windDirDeg + directionShift) % 360 + 360) % 360,
  };
}

export const DEFAULT_TIME_HOURS = 13;

export interface SunPosition {
  x: number;
  y: number;
  z: number;
  elevation: number;
}

/** Approximate sun direction for a local solar time (hours, 0–24). */
export function sunDirection(hours: number): SunPosition {
  const wrapped = ((hours % 24) + 24) % 24;
  const dayAngle = ((wrapped - 6) / 12) * Math.PI;
  const elevation = Math.sin(dayAngle) * 0.82;
  const azimuth = dayAngle * 0.85 + 0.35;
  const horizontal = Math.cos(dayAngle) * 0.82;
  const x = Math.sin(azimuth) * horizontal;
  const z = Math.cos(azimuth) * horizontal;
  const y = elevation;
  const length = Math.hypot(x, y, z) || 1;
  return { x: x / length, y: y / length, z: z / length, elevation };
}

export function daylightFactor(hours: number): number {
  return Math.max(0, Math.min(1, sunDirection(hours).elevation * 2.2 + 0.18));
}

export interface SkyPalette {
  top: [number, number, number];
  horizon: [number, number, number];
  sun: [number, number, number];
  hemiSky: [number, number, number];
  hemiGround: [number, number, number];
  fog: [number, number, number];
  sunIntensity: number;
  hemiIntensity: number;
  exposure: number;
}

const mix = (a: number, b: number, t: number) => a + (b - a) * t;
const mix3 = (a: readonly number[], b: readonly number[], t: number): [number, number, number] =>
  [mix(a[0], b[0], t), mix(a[1], b[1], t), mix(a[2], b[2], t)];

const DAY_PALETTE: SkyPalette = {
  top: [0.19, 0.47, 0.84],
  horizon: [0.72, 0.86, 0.97],
  sun: [1, 0.97, 0.9],
  hemiSky: [0.68, 0.83, 1],
  hemiGround: [0.36, 0.4, 0.3],
  fog: [0.74, 0.85, 0.95],
  sunIntensity: 3.1,
  hemiIntensity: 1.55,
  exposure: 1.08,
};

const DUSK_PALETTE: SkyPalette = {
  top: [0.22, 0.31, 0.56],
  horizon: [0.95, 0.63, 0.39],
  sun: [1, 0.7, 0.42],
  hemiSky: [0.62, 0.62, 0.78],
  hemiGround: [0.34, 0.3, 0.25],
  fog: [0.84, 0.66, 0.52],
  sunIntensity: 1.5,
  hemiIntensity: 0.95,
  exposure: 1.02,
};

const NIGHT_PALETTE: SkyPalette = {
  top: [0.025, 0.05, 0.12],
  horizon: [0.085, 0.12, 0.22],
  sun: [0.55, 0.65, 0.95],
  hemiSky: [0.2, 0.28, 0.48],
  hemiGround: [0.1, 0.11, 0.14],
  fog: [0.07, 0.1, 0.16],
  sunIntensity: 0.35,
  hemiIntensity: 0.42,
  exposure: 0.98,
};

/** Derive sky, fog and illumination colours from time of day and weather. */
export function skyPalette(hours: number, weather: WeatherPreset): SkyPalette {
  const daylight = daylightFactor(hours);
  const sun = sunDirection(hours);
  let palette: SkyPalette;
  if (daylight <= 0.02) palette = { ...NIGHT_PALETTE };
  else if (sun.elevation < 0.24) {
    const t = Math.max(0, Math.min(1, (sun.elevation + 0.1) / 0.34));
    palette = {
      top: mix3(DUSK_PALETTE.top, DAY_PALETTE.top, t),
      horizon: mix3(DUSK_PALETTE.horizon, DAY_PALETTE.horizon, t),
      sun: mix3(DUSK_PALETTE.sun, DAY_PALETTE.sun, t),
      hemiSky: mix3(DUSK_PALETTE.hemiSky, DAY_PALETTE.hemiSky, t),
      hemiGround: mix3(DUSK_PALETTE.hemiGround, DAY_PALETTE.hemiGround, t),
      fog: mix3(DUSK_PALETTE.fog, DAY_PALETTE.fog, t),
      sunIntensity: mix(DUSK_PALETTE.sunIntensity, DAY_PALETTE.sunIntensity, t),
      hemiIntensity: mix(DUSK_PALETTE.hemiIntensity, DAY_PALETTE.hemiIntensity, t),
      exposure: mix(DUSK_PALETTE.exposure, DAY_PALETTE.exposure, t),
    };
  } else {
    palette = { ...DAY_PALETTE };
  }

  // Weather greys and dims the sky while keeping daytime surfaces readable.
  const cloud = Math.max(0, Math.min(1, weather.cloudCover));
  const overcastGrey: [number, number, number] = [0.62, 0.67, 0.72];
  const stormGrey: [number, number, number] = [0.32, 0.36, 0.42];
  const grey = daylight < .1 ? mix3([.06,.08,.13],[.035,.045,.07],weather.rain) : mix3(overcastGrey, stormGrey, Math.max(weather.rain, weather.fog * 0.5));
  const greyAmount = cloud * (0.25 + 0.5 * Math.max(weather.rain, weather.fog * 0.5));
  palette.top = mix3(palette.top, grey, greyAmount);
  palette.horizon = mix3(palette.horizon, mix3(grey, daylight < .1 ? [.08,.1,.16] : [0.8, 0.84, 0.88], 0.3), greyAmount * 0.85);
  palette.fog = mix3(palette.fog, grey, Math.min(0.85, cloud * 0.55 + weather.fog * 0.35));
  const lightLoss = Math.min(0.72, cloud * 0.28 + weather.rain * 0.2 + weather.fog * 0.14);
  palette.sunIntensity *= 1 - lightLoss;
  palette.hemiIntensity *= 1 - lightLoss * 0.42;
  return palette;
}

export const WEATHER_LABEL: Record<string, string> = {
  clear: 'Clear',
  'partly-cloudy': 'Partly cloudy',
  overcast: 'Overcast',
  rain: 'Rain',
  mist: 'Mist',
  storm: 'Storm',
};
