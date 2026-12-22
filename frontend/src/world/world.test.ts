import { describe, expect, it } from 'vitest';
import {
  DEFAULT_LOCATION_ID, LOCATION_PRESETS, bearingDeg, distanceMeters, formatDistance, geoToLocal,
  localToGeo, locationById, locationByCoords, seedFromCoords, shouldRebaseOrigin,
} from './geo';
import {
  CHUNK_SIZE_M, CHUNK_SEGMENTS, LAUNCH_CLEARING_M, WATER_LEVEL_M, canPlaceBuilding, createRegionProfile, fbm, heightAt, sampleTerrain,
  slopeAt, terrainHeightAt, valueNoise,
} from './terrain';
import {
  DEFAULT_TIME_HOURS, WEATHER_PRESETS, daylightFactor, sampleWeather, skyPalette, sunDirection, weatherPreset,
} from './weather';
import {
  AVIATION_CONVENTION, AVIATION_LIGHT_COLORS, DEFAULT_AVIATION_LIGHT_SETTINGS,
  beaconLevel, evaluateAviationLights, pointLightGain, strobeLevel,
} from './aviationLights';

describe('geospatial coordinates', () => {
  it('round-trips local metres through WGS84 coordinates over long distances', () => {
    const origin = { lat: -15.7861, lng: 35.0058 };
    for (const [x, z] of [[0, 0], [1500, -2300], [-45000, 12500], [120000, 80000]]) {
      const geo = localToGeo(origin, x, z);
      const back = geoToLocal(origin, geo);
      expect(back.x).toBeCloseTo(x, -1);
      expect(back.z).toBeCloseTo(z, -1);
    }
  });

  it('uses north = -Z and east = +X', () => {
    const origin = { lat: -15.7861, lng: 35.0058 };
    const north = geoToLocal(origin, { lat: -15.78, lng: 35.0058 });
    const east = geoToLocal(origin, { lat: -15.7861, lng: 35.0158 });
    expect(north.z).toBeLessThan(-500);
    expect(Math.abs(north.x)).toBeLessThan(5);
    expect(east.x).toBeGreaterThan(900);
    expect(Math.abs(east.z)).toBeLessThan(5);
    expect(bearingDeg(origin, { lat: -15.68, lng: 35.0058 })).toBeCloseTo(0, 1);
    expect(bearingDeg(origin, { lat: -15.7861, lng: 35.1058 })).toBeCloseTo(90, 1);
    expect(distanceMeters(origin, origin)).toBe(0);
  });

  it('provides Malawi and southern African presets plus custom locations', () => {
    expect(LOCATION_PRESETS.length).toBeGreaterThanOrEqual(10);
    expect(LOCATION_PRESETS.some((item) => item.country === 'Malawi')).toBe(true);
    expect(locationById(DEFAULT_LOCATION_ID).kind).toBe('highlands');
    expect(locationById('missing').id).toBe(LOCATION_PRESETS[0].id);
    const custom = locationByCoords(-1.29, 36.82, 'plains');
    expect(custom.id).toBe('custom');
    expect(custom.lat).toBeCloseTo(-1.29, 4);
    expect(custom.lng).toBeCloseTo(36.82, 4);
    expect(seedFromCoords(-15.7861, 35.0058, 'highlands')).not.toBe(seedFromCoords(-15.7861, 35.0058, 'plains'));
    expect(formatDistance(850)).toBe('850 m');
    expect(formatDistance(12500)).toBe('12.50 km');
  });

  it('flags a floating-origin rebase beyond the configured range', () => {
    expect(shouldRebaseOrigin({ x: 0, z: 0 }, { x: 200, z: 200 })).toBe(false);
    expect(shouldRebaseOrigin({ x: 0, z: 0 }, { x: 900, z: 900 })).toBe(true);
  });
});

describe('procedural terrain', () => {
  it('is deterministic and continuous across noise and chunk boundaries', () => {
    expect(valueNoise(12.34, -8.2, 77)).toBe(valueNoise(12.34, -8.2, 77));
    expect(fbm(100.5, -44.2, 5)).toBe(fbm(100.5, -44.2, 5));
    for (const preset of [LOCATION_PRESETS[0], LOCATION_PRESETS[2], LOCATION_PRESETS[6], LOCATION_PRESETS[8]]) {
      const profile = createRegionProfile(preset);
      const edge = CHUNK_SIZE_M;
      expect(heightAt(profile, edge, 10)).toBeCloseTo(heightAt(profile, edge, 10), 12);
      expect(heightAt(profile, 0, 0)).toBeCloseTo(0, 10);
      // Sampling just before and after a chunk edge stays continuous.
      const left = heightAt(profile, edge - 0.001, 25);
      const right = heightAt(profile, edge + 0.001, 25);
      expect(Math.abs(left - right)).toBeLessThan(0.2);
    }
  });

  it('keeps every launch datum flat and dry and interpolates the rendered triangles',()=>{
    const step=CHUNK_SIZE_M/CHUNK_SEGMENTS;
    for(const preset of LOCATION_PRESETS){
      const profile=createRegionProfile(preset);
      for(const [x,z] of [[0,0],[3,4],[-5,4],[0,-8]]){
        expect(Math.hypot(x,z)).toBeLessThan(LAUNCH_CLEARING_M);
        expect(terrainHeightAt(profile,x,z)).toBeCloseTo(0,10);
        expect(canPlaceBuilding(profile,x,z)).toBe(false);
      }
      for(const [gx,gz] of [[20,30],[-27,41],[-30,-21]]){
        const a=heightAt(profile,gx*step,gz*step);
        const b=heightAt(profile,(gx+1)*step,gz*step);
        const c=heightAt(profile,gx*step,(gz+1)*step);
        const d=heightAt(profile,(gx+1)*step,(gz+1)*step);
        expect(terrainHeightAt(profile,(gx+.25)*step,(gz+.25)*step)).toBeCloseTo(.5*a+.25*b+.25*c,8);
        expect(terrainHeightAt(profile,(gx+.75)*step,(gz+.75)*step)).toBeCloseTo(.5*d+.25*b+.25*c,8);
      }
    }
  });

  it('creates varied land cover with water, vegetation, roads and settlements', () => {
    const profile = createRegionProfile(locationById('lake-malawi'));
    const samples = [];
    for (let i = 0; i < 600; i += 1) {
      const x = -900 + (i % 30) * 60;
      const z = -900 + Math.floor(i / 30) * 90;
      samples.push(sampleTerrain(profile, x, z));
    }
    expect(samples.some((s) => s.water)).toBe(true);
    expect(samples.some((s) => s.heightM < WATER_LEVEL_M)).toBe(true);
    expect(samples.some((s) => s.road > 0.5)).toBe(true);
    expect(samples.some((s) => s.treeDensity > 0.3)).toBe(true);
    expect(samples.some((s) => s.buildingDensity > 0.4)).toBe(true);
    expect(samples.some((s) => s.field > 0.4)).toBe(true);
    expect(new Set(samples.map((s) => s.biome)).size).toBeGreaterThanOrEqual(5);
    expect(samples.every((s) => s.color.every((c) => c >= 0 && c <= 1))).toBe(true);
  });

  it('keeps every preset land-cover set distinct and varied in elevation', () => {
    const kinds = new Set<string>();
    for (const preset of LOCATION_PRESETS) {
      const profile = createRegionProfile(preset);
      const heights = [-800, -200, 0, 300, 900, 2400].map((d) => heightAt(profile, d, d * 0.7));
      const range = Math.max(...heights) - Math.min(...heights);
      expect(range).toBeGreaterThan(4);
      const sample = sampleTerrain(profile, 120, 120);
      expect(Number.isFinite(sample.heightM)).toBe(true);
      expect(slopeAt(profile, 120, 120)).toBeGreaterThanOrEqual(0);
      kinds.add(sample.biome);
    }
    expect(kinds.size).toBeGreaterThanOrEqual(2);
  });

  it('restricts building placement to gentle, dry settlement land', () => {
    const profile = createRegionProfile(locationById('blantyre'));
    for (let i = 0; i < 120; i += 1) {
      const x = -600 + (i % 12) * 100;
      const z = -600 + Math.floor(i / 12) * 120;
      if (canPlaceBuilding(profile, x, z)) {
        const sample = sampleTerrain(profile, x, z);
        expect(sample.water).toBe(false);
        expect(sample.road).toBeLessThanOrEqual(0.3);
        expect(sample.buildingDensity).toBeGreaterThanOrEqual(0.52);
      }
    }
  });
});

describe('weather and daylight', () => {
  it('provides configurable presets with meaningful wind, rain and fog ranges', () => {
    const ids = Object.keys(WEATHER_PRESETS) as (keyof typeof WEATHER_PRESETS)[];
    expect(ids).toContain('clear');
    expect(ids).toContain('storm');
    expect(WEATHER_PRESETS.clear.windMS).toBeLessThan(WEATHER_PRESETS.storm.windMS);
    expect(WEATHER_PRESETS.rain.rain).toBeGreaterThan(0.5);
    expect(WEATHER_PRESETS.mist.visibilityM).toBeLessThan(WEATHER_PRESETS.clear.visibilityM);
    expect(weatherPreset('clear').id).toBe('clear');
  });

  it('evolves wind deterministically with gusts', () => {
    const a = sampleWeather('partly-cloudy', 12.5, 7);
    const b = sampleWeather('partly-cloudy', 12.5, 7);
    const later = sampleWeather('partly-cloudy', 45, 7);
    expect(a).toEqual(b);
    expect(a.effectiveWindMS).toBeGreaterThanOrEqual(a.windMS);
    expect(a.effectiveWindMS).toBeLessThanOrEqual(a.windMS + a.gustMS + 1e-9);
    expect(Math.abs(a.effectiveWindMS - later.effectiveWindMS)).toBeGreaterThan(0.001);
    expect(later.effectiveWindDirDeg).not.toBe(a.effectiveWindDirDeg);
  });

  it('makes daytime the bright default and darkens overcast and night', () => {
    const clearDay = skyPalette(DEFAULT_TIME_HOURS, WEATHER_PRESETS.clear);
    const overcastDay = skyPalette(DEFAULT_TIME_HOURS, WEATHER_PRESETS.rain);
    const night = skyPalette(1, WEATHER_PRESETS.clear);
    expect(daylightFactor(DEFAULT_TIME_HOURS)).toBeGreaterThan(0.9);
    expect(sunDirection(DEFAULT_TIME_HOURS).y).toBeGreaterThan(0.5);
    expect(clearDay.top[2]).toBeGreaterThan(clearDay.top[0]);
    expect(clearDay.sunIntensity).toBeGreaterThan(overcastDay.sunIntensity);
    expect(clearDay.hemiIntensity).toBeGreaterThan(1);
    expect(night.sunIntensity).toBeLessThan(clearDay.sunIntensity * 0.25);
    expect(clearDay.exposure).toBeGreaterThan(1);
  });
});

describe('aviation lighting system', () => {
  it('follows the red-left, green-right, white-front/rear convention', () => {
    expect(AVIATION_CONVENTION.left).toBe('red');
    expect(AVIATION_CONVENTION.right).toBe('green');
    expect(AVIATION_LIGHT_COLORS.left).toBe(0xff2626);
    expect(AVIATION_LIGHT_COLORS.right).toBe(0x20ff62);
    expect(AVIATION_LIGHT_COLORS.front).toBe(0xffffff);
    expect(AVIATION_LIGHT_COLORS.rear).toBe(0xffffff);
  });

  it('uses deterministic independent beacon and strobe timing', () => {
    expect(beaconLevel(0.1, 1)).toBe(1);
    expect(beaconLevel(0.7, 1)).toBe(0);
    expect(beaconLevel(1.1, 1)).toBe(1);
    expect(strobeLevel(0.36)).toBe(1);
    expect(strobeLevel(0.51)).toBe(1);
    expect(strobeLevel(0.1)).toBe(0);
    expect(strobeLevel(1.86)).toBe(1);
    // Beacon and strobe have independent timing; they must not flash together.
    expect(beaconLevel(0.1, 1)).toBe(1);
    expect(strobeLevel(0.1)).toBe(0);
    expect(beaconLevel(0.36, 1)).toBe(0);
    expect(strobeLevel(0.36)).toBe(1);
  });

  it('supports master cutoff, manual toggles, brightness and automatic flight modes', () => {
    const base = DEFAULT_AVIATION_LIGHT_SETTINGS;
    const flight = evaluateAviationLights(0.5, { ...base, beacon: false }, 'FLYING');
    expect(flight.left).toBeGreaterThan(0);
    expect(flight.right).toBeGreaterThan(0);
    expect(flight.front).toBeGreaterThan(0);
    expect(flight.rear).toBeGreaterThan(0);
    expect(flight.underMotor).toBeGreaterThan(0);
    expect(flight.beacon).toBe(0);
    expect(flight.greenPhase).toBe(1);
    const redPhase = evaluateAviationLights(.25, base, 'FLYING');
    expect(redPhase.left).toBeGreaterThan(0);
    expect(redPhase.right).toBeGreaterThan(0);
    expect(redPhase.beacon).toBeGreaterThan(0);
    expect(redPhase.strobe).toBeGreaterThan(0);
    expect(redPhase.greenPhase).toBe(0);

    const off = evaluateAviationLights(0.08, { ...base, master: false }, 'FLYING');
    expect(Object.values(off).every((v) => v === 0)).toBe(true);

    const ground = evaluateAviationLights(0.5, { ...base, mode: 'ground' }, 'OFF');
    expect(ground.right).toBeGreaterThan(0);
    expect(ground.strobe).toBeGreaterThan(0);
    expect(ground.beacon).toBeGreaterThan(0);

    const inspection = evaluateAviationLights(0.5, { ...base, mode: 'inspection' }, 'OFF');
    expect(inspection.underMotor).toBeGreaterThan(ground.underMotor);
    expect(inspection.beacon).toBe(0);
    expect(inspection.strobe).toBe(0);

    const parked = evaluateAviationLights(0.08, { ...base, mode: 'auto' }, 'OFF');
    expect(Object.values(parked).every((v) => v === 0)).toBe(true);

    const dim = evaluateAviationLights(0.5, { ...base, brightness: 0.2 }, 'FLYING');
    const bright = evaluateAviationLights(0.5, { ...base, brightness: 0.9 }, 'FLYING');
    expect(bright.right).toBeGreaterThan(dim.right);
    expect(pointLightGain(1, true)).toBeGreaterThan(pointLightGain(1, false));
  });
});


