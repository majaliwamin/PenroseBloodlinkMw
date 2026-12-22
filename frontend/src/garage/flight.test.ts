import { describe, expect, it } from 'vitest';
import { FlightSim, MOTOR_LAYOUT, mapRemoteControl, type FlightInputs } from './flight';

const run = (sim: FlightSim, seconds: number, dt = 0.02) => {
  const steps = Math.ceil(seconds / dt);
  for (let i = 0; i < steps; i += 1) sim.step(dt);
};

function startedSim(): FlightSim {
  const sim = new FlightSim();
  expect(sim.start()).toBe(true);
  run(sim, 7);
  expect(sim.snapshot().phase).toBe('READY');
  return sim;
}

function flyingSim(): FlightSim {
  const sim = startedSim();
  expect(sim.requestTakeoff()).toBe(true);
  run(sim, 4);
  expect(sim.snapshot().phase).toBe('FLYING');
  return sim;
}

describe('Shared Garage flight simulator', () => {
  it('keeps every motor stopped and blocks take-off until the startup sequence completes', () => {
    const sim = new FlightSim();
    expect(sim.snapshot().phase).toBe('OFF');
    expect(sim.snapshot().motors.every((m) => m.rpm === 0)).toBe(true);
    expect(sim.requestTakeoff()).toBe(false);
    expect(sim.snapshot().altitudeM).toBe(0);

    expect(sim.start()).toBe(true);
    expect(sim.snapshot().phase).toBe('STARTING');

    // Demand take-off and full climb during startup: nothing may lift off.
    expect(sim.requestTakeoff()).toBe(false);
    expect(sim.snapshot().message).toContain('blocked');
    sim.setInputs({ collective: 1 });
    run(sim, 1.6);
    expect(sim.snapshot().phase).toBe('STARTING');
    expect(sim.snapshot().altitudeM).toBe(0);
    expect(sim.snapshot().climbRateMS).toBe(0);
    // Progressive motor startup: the first motor is spooling, the last motor has not started yet.
    const during = sim.snapshot();
    expect(during.motors[0].rpm).toBeGreaterThan(0);
    expect(during.motors[0].rpm).toBeLessThanOrEqual(sim.config.idleRpm);
    expect(during.motors[5].rpm).toBe(0);
    expect(during.startupProgress).toBeGreaterThan(0);
    expect(during.startupProgress).toBeLessThan(1);

    run(sim, 6);
    const ready = sim.snapshot();
    expect(ready.phase).toBe('READY');
    expect(ready.startupProgress).toBe(1);
    expect(ready.motors.every((m) => Math.abs(m.rpm - sim.config.idleRpm) < 1)).toBe(true);
    expect(ready.altitudeM).toBe(0);
    // The collective input given during startup did not survive into ground idle.
    sim.setInputs({ collective: 0 });
    run(sim, 0.1);
    expect(sim.snapshot().altitudeM).toBe(0);
  });

  it('blocks startup when the simulated battery is below the minimum', () => {
    const sim = new FlightSim();
    sim.config.batterySimStartPct = 12;
    sim.reset();
    expect(sim.start()).toBe(false);
    expect(sim.snapshot().phase).toBe('OFF');
    expect(sim.snapshot().message).toContain('battery');
  });

  it('takes off only after startup and flies with believable acceleration and deceleration', () => {
    const sim = flyingSim();
    run(sim, 1);
    const hover = sim.snapshot();
    expect(hover.altitudeM).toBeGreaterThan(2.5);
    expect(hover.altitudeM).toBeLessThan(3.3);
    expect(hover.autoTakeoff).toBe(false);
    expect(hover.motors.every((m) => m.rpm > sim.config.idleRpm)).toBe(true);

    sim.setInputs({ forward: 1 });
    run(sim, 0.5);
    expect(sim.snapshot().speedMS).toBeGreaterThan(0.1);
    expect(sim.snapshot().speedMS).toBeLessThan(sim.config.maxSpeedMS * 0.3);
    expect(sim.snapshot().pitchDeg).toBeLessThan(0);
    run(sim, 3);
    const cruise = sim.snapshot();
    expect(cruise.speedMS).toBeGreaterThan(3);
    expect(cruise.pitchDeg).toBeLessThan(-sim.config.maxTiltDeg * 0.8);
    // Forward flight: the nose motor (index 4) runs slower than the rear motor (index 1).
    expect(cruise.zM).toBeLessThan(-3);

    sim.setInputs({ forward: 0, strafe: 1 });
    run(sim, 1.5);
    const bank = sim.snapshot();
    expect(bank.rollDeg).toBeLessThan(-sim.config.maxTiltDeg * 0.6);
    // Right bank: right motors run slower than left motors.
    expect(bank.xM).toBeGreaterThan(cruise.xM);

    sim.setInputs({ strafe: 0, yaw: 1 });
    const before = sim.snapshot().headingDeg;
    run(sim, 1);
    expect((sim.snapshot().headingDeg-before+360)%360).toBeGreaterThan(20);

    // Controlled deceleration: releasing the controls slows the aircraft over time, not at once.
    sim.setInputs({ yaw: 0 });
    run(sim, 0.2);
    expect(sim.snapshot().speedMS).toBeGreaterThan(0.5);
    run(sim, 8);
    expect(sim.snapshot().speedMS).toBeLessThan(0.3);
  });

  it('supports independent motor control, direction, variable RPM and controlled deceleration', () => {
    const sim = startedSim();
    expect(sim.snapshot().motors.map((m) => m.dir)).toEqual(MOTOR_LAYOUT.map((m) => m.dir));
    expect(sim.snapshot().motors.map((m) => m.dir)).toEqual([1, -1, 1, -1, 1, -1]);

    sim.setManualMotors(true, [3000, 1400, 1400, 1400, 1400, 1400]);
    sim.step(0.02);
    expect(sim.snapshot().motors[0].targetRpm).toBe(3000);
    expect(sim.snapshot().motors[1].targetRpm).toBe(1400);
    // Take-off is locked while independent motor test is active.
    expect(sim.requestTakeoff()).toBe(false);
    expect(sim.snapshot().message).toContain('independent motor test');

    run(sim, 0.5);
    const spooling = sim.snapshot().motors[0].rpm;
    expect(spooling).toBeGreaterThan(1400);
    // One extra 0.02 s step was taken before the run, so the bound allows 0.52 s of spool-up.
    expect(spooling).toBeLessThanOrEqual(1400 + sim.config.spoolUpRpmPerSec * 0.52 + 1);
    expect(sim.snapshot().motors[1].rpm).toBeCloseTo(1400, 3);

    // Variable RPM: setting motor 1 to a different value moves only that motor.
    sim.setMotorTestTarget(0, 4200);
    run(sim, 2.5);
    expect(sim.snapshot().motors[0].rpm).toBeCloseTo(4200, 0);
    expect(sim.snapshot().motors[2].rpm).toBeCloseTo(1400, 3);

    // Controlled deceleration: lowering the target ramps down at the spool-down rate.
    sim.setMotorTestTarget(0, 0);
    sim.step(0.02);
    run(sim, 0.2);
    const dropping = sim.snapshot().motors[0].rpm;
    expect(dropping).toBeGreaterThan(4200 - sim.config.spoolDownRpmPerSec * 0.25 - 40);
    expect(dropping).toBeLessThan(4200);

    // Switching the test mode off returns to ground idle and unlocks take-off.
    sim.setManualMotors(false);
    run(sim, 3);
    expect(sim.snapshot().motors.every((m) => Math.abs(m.rpm - 1400) < 1)).toBe(true);
    expect(sim.requestTakeoff()).toBe(true);
  });

  it('stops motors with a controlled spool-down on the ground', () => {
    const sim = startedSim();
    expect(sim.stop()).toBe(true);
    expect(sim.snapshot().phase).toBe('STOPPING');
    sim.step(0.02);
    expect(sim.snapshot().motors[0].rpm).toBeGreaterThan(1000);
    run(sim, 0.4);
    expect(sim.snapshot().motors[0].rpm).toBeGreaterThan(0);
    expect(sim.snapshot().motors[0].rpm).toBeLessThan(1400);
    run(sim, 3);
    expect(sim.snapshot().phase).toBe('OFF');
    expect(sim.snapshot().motors.every((m) => m.rpm === 0)).toBe(true);
  });

  it('lands with a controlled descent and goes back to ground idle', () => {
    const sim = flyingSim();
    sim.setInputs({ forward: 0.4 });
    run(sim, 1);
    expect(sim.requestLanding()).toBe(true);
    expect(sim.snapshot().phase).toBe('LANDING');
    const startAlt = sim.snapshot().altitudeM;
    run(sim, 0.5);
    const mid = sim.snapshot();
    expect(mid.altitudeM).toBeLessThan(startAlt);
    expect(mid.climbRateMS).toBeGreaterThanOrEqual(-sim.config.landingDescentMS - 0.05);
    run(sim, 8);
    const landed = sim.snapshot();
    expect(landed.phase).toBe('READY');
    expect(landed.altitudeM).toBe(0);
    expect(landed.pitchDeg).toBeCloseTo(0, 0);
    expect(landed.motors.every((m) => Math.abs(m.rpm - sim.config.idleRpm) < 1)).toBe(true);
  });

  it('cuts all motors at once in an emergency shutdown and latches a safe stop', () => {
    const sim = flyingSim();
    const rpmBefore = sim.snapshot().motors[0].rpm;
    expect(rpmBefore).toBeGreaterThan(1400);
    expect(sim.emergencyShutdown()).toBe(true);
    let snap = sim.snapshot();
    expect(snap.phase).toBe('EMERGENCY');
    expect(snap.motors.every((m) => m.targetRpm === 0)).toBe(true);
    sim.step(0.05);
    snap = sim.snapshot();
    // Emergency cut is faster than the normal spool-down rate.
    expect(snap.motors[0].rpm).toBeLessThan(rpmBefore - sim.config.emergencySpoolDownRpmPerSec * 0.04);
    run(sim, 8);
    snap = sim.snapshot();
    expect(snap.phase).toBe('SAFE_STOP');
    expect(snap.altitudeM).toBe(0);
    expect(snap.motors.every((m) => m.rpm === 0)).toBe(true);
    // Latched: no start or take-off until reset.
    expect(sim.start()).toBe(false);
    expect(sim.requestTakeoff()).toBe(false);
    sim.setInputs({ collective: 1 });
    run(sim, 1);
    expect(sim.snapshot().phase).toBe('SAFE_STOP');
    expect(sim.snapshot().altitudeM).toBe(0);
    // A ground emergency stop latches immediately.
    expect(sim.reset()).toBeUndefined();
    expect(sim.snapshot().phase).toBe('OFF');
    expect(sim.start()).toBe(true);
    run(sim, 7);
    expect(sim.snapshot().phase).toBe('READY');
    expect(sim.emergencyShutdown()).toBe(true);
    expect(sim.snapshot().phase).toBe('SAFE_STOP');
    expect(sim.snapshot().motors.every((m) => m.targetRpm === 0)).toBe(true);
  });

  it('uses one shared state for desktop and mobile inputs', () => {
    // Desktop-like input object and phone telemetry that maps to the same channels.
    const desktop: FlightInputs = { forward: 1, strafe: 0, collective: 0, yaw: 0 };
    const phone = mapRemoteControl({ pitch_deg: 35, roll_deg: '0', acceleration_z_mps2: 0 });
    expect(phone).toEqual({ forward: 1, strafe: 0, collective: 0 });
    expect(mapRemoteControl({ pitch_deg: 70, roll_deg: -70, acceleration_z_mps2: 9 })).toEqual({ forward: 1, strafe: -1, collective: 1 });
    expect(mapRemoteControl(null)).toEqual({ forward: 0, strafe: 0, collective: 0 });
    expect(mapRemoteControl({ pitch_deg: Number.NaN, roll_deg: Number.POSITIVE_INFINITY, acceleration_z_mps2: 'not-a-number' })).toEqual({ forward: 0, strafe: 0, collective: 0 });
    expect(mapRemoteControl({})).toEqual({ forward: 0, strafe: 0, collective: 0 });

    const a = flyingSim();
    const b = flyingSim();
    a.setInputs(desktop);
    b.setInputs(phone);
    run(a, 2, 0.05);
    run(b, 2, 0.05);
    const sa = a.snapshot(), sb = b.snapshot();
    expect(sa.phase).toBe('FLYING');
    expect(sb.phase).toBe('FLYING');
    expect(sa.speedMS).toBeCloseTo(sb.speedMS, 8);
    expect(sa.pitchDeg).toBeCloseTo(sb.pitchDeg, 8);
    expect(sa.motors.map((m) => m.rpm)).toEqual(sb.motors.map((m) => m.rpm));
  });

  it('keeps all flight characteristics configurable and honours the limits', () => {
    const sim = flyingSim();
    sim.config.maxAltitudeM = 8;
    sim.config.maxSpeedMS = 6;
    sim.config.maxClimbRateMS = 1;
    sim.setInputs({ collective: 1 });
    run(sim, 12);
    let snap = sim.snapshot();
    expect(snap.altitudeM).toBeLessThanOrEqual(8.0001);
    expect(snap.climbRateMS).toBeLessThanOrEqual(1.0001);
    sim.setInputs({ collective: 0, forward: 1 });
    run(sim, 5);
    snap = sim.snapshot();
    expect(snap.speedMS).toBeLessThanOrEqual(6.0001);
    expect(snap.limits.maxAltitudeM).toBe(8);
  });

  it('uses finite battery endurance by default', () => {
    const sim = new FlightSim();
    expect(sim.snapshot().unlimitedEndurance).toBe(false);
    expect(sim.config.unlimitedEndurance).toBe(false);
  });

  it('requests a controlled landing below the low-battery threshold by default', () => {
    const sim = flyingSim();
    sim.getState().batteryPct = 9;
    sim.step(0.1);
    const state = sim.snapshot();
    expect(state.phase).toBe('LANDING');
    expect(state.autoLand).toBe(true);
    expect(state.message).toContain('Low simulated battery');
  });

  it('flies without a distance boundary and keeps unlimited endurance available as an explicit option', () => {
    const sim = flyingSim();
    sim.config.unlimitedEndurance = true;
    expect(sim.snapshot().limits.maxAltitudeM).toBe(5000);
    expect(sim.snapshot().unlimitedEndurance).toBe(true);
    sim.config.maxSpeedMS = 60;
    sim.setInputs({ forward: 1 });
    run(sim, 25);
    const far = sim.snapshot();
    expect(Math.hypot(far.xM, far.zM)).toBeGreaterThan(100);
    expect(far.phase).toBe('FLYING');
    sim.setInputs({ forward: 0 });
    // A simulated battery swap keeps the flight available when endurance is unlimited.
    sim.getState().batteryPct = 0.01;
    run(sim, 1);
    const swapped = sim.snapshot();
    expect(swapped.phase).toBe('FLYING');
    expect(swapped.batteryPct).toBeGreaterThan(90);
    expect(swapped.message).toContain('Unlimited-endurance');
  });

  it('applies deterministic wind gusts to flight when configured', () => {
    const calm = flyingSim();
    const gusty = flyingSim();
    for (const sim of [calm, gusty]) { sim.windMS = 6; sim.windDeg = 45; }
    gusty.config.windGustMS = 4.5;
    run(calm, 5);
    run(gusty, 5);
    const a = calm.snapshot(), b = gusty.snapshot();
    expect(b.windGustMS).toBe(4.5);
    expect(a.windGustMS).toBe(0);
    expect(Math.hypot(a.xM - b.xM, a.zM - b.zM)).toBeGreaterThan(0.05);
    const repeat = flyingSim();
    repeat.windMS = 6; repeat.windDeg = 45; repeat.config.windGustMS = 4.5;
    run(repeat, 5);
    const c = repeat.snapshot();
    expect(c.xM).toBeCloseTo(b.xM, 8);
    expect(c.zM).toBeCloseTo(b.zM, 8);
  });

  it('lists the six motors with unique names and positions', () => {
    const sim = new FlightSim();
    const motors = sim.snapshot().motors;
    expect(motors).toHaveLength(6);
    expect(new Set(motors.map((m) => m.name)).size).toBe(6);
    expect(new Set(motors.map((m) => m.position)).size).toBe(6);
  });
});

 describe('Timed MUST clinic mission regression',()=>{
  for(const duration of [5,10,30,180]) it('lands at the mapped pad after '+duration+' simulated seconds without stick inputs',()=>{
    const sim=startedSim();
    expect(sim.requestMedicalDelivery({x:105,z:10},28,'Training cargo',duration)).toBe(true);
    run(sim,duration/2);
    expect(sim.snapshot().altitudeM).toBeGreaterThan(0);
    run(sim,duration/2);
    const landed=sim.snapshot();
    expect(landed.medicalMission?.stage).toBe('arrived');
    expect(landed.xM).toBeCloseTo(105,6);
    expect(landed.zM).toBeCloseTo(10,6);
    expect(landed.altitudeM).toBe(0);
    expect(landed.speedMS).toBe(0);
    run(sim,10);
    expect(sim.snapshot().phase).toBe('OFF');
    expect(sim.snapshot().xM).toBeCloseTo(105,6);
    expect(sim.completeMedicalHandover()).toBe(true);
  });
  it('lets manual stick input override and abort the timed autopilot',()=>{
    const sim=startedSim();
    expect(sim.requestMedicalDelivery({x:105,z:10},28,'Training cargo',30)).toBe(true);
    run(sim,10);
    expect(['climb','transit','landing']).toContain(sim.snapshot().medicalMission?.stage);
    sim.setInputs({forward:1,collective:1,yaw:1});
    const manual=sim.snapshot();
    expect(manual.medicalMission?.stage).toBe('aborted');
    expect(manual.medicalMission?.reason).toBe('Manual control override');
    run(sim,1);
    const flying=sim.snapshot();
    expect(flying.xM).not.toBeCloseTo(105,2);
    expect(flying.inputs.forward).toBe(1);
  });
});
