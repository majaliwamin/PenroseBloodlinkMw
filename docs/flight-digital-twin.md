# Virtual flight digital-twin model

This is the existing **virtual flight trainer**; it never sends hardware commands.
The visual model and engineering CAD model remain different representations. The
coefficients below are provisional training parameters, not measured aircraft
performance, flight approval, or control firmware for a real aircraft.

## Coordinates and dynamics

The model's original drawer-facing +Z side is LEFT; the selected smaller -X
end is FRONT, +X is REAR and -Z is RIGHT. Flight body coordinates are +X right,
+Y up, +Z rear. A -90° model-to-body Y rotation is applied consistently in the
renderer and mixer. World heading zero faces -Z and clockwise headings turn
towards +X. The six rotor station angles retain their original order and
alternating directions, not a quadcopter layout.

The existing FlightSim owns all state and accepts the existing computer,
phone and gamepad channels. It advances with substeps no larger than 10 ms.
The controller derives desired attitude and vertical speed, computes bounded
PID corrections, and allocates lift and three torque components by motor
station and reaction torque sign. ESC target RPM is slew-limited on each
motor. Actual thrust is proportional to RPM squared; actual thrust and lever
arms determine force and torque. Translation integrates gravity, relative-wind
drag and thrust, and rotation integrates principal-axis inertia and angular
velocity with a normalized quaternion. Ground contact is a simplified
nonpenetrating plane with inelastic touchdown, not a suspension or crash model.
The viewport uses a uniform scene conversion and skid envelope floor clearance.

## Training parameters and scope

* Empty concept mass: 8 kg; individual 0–3 kg C1 and C2 payloads influence mass,
  centre of mass and diagonal inertia. Rotor arm length 0.62 m.
* Provisional thrust coefficient 1.1e-6 N/RPM², reaction arm 0.025 m.
* A provisional 12S, 10 Ah model (matching the catalogue candidate's topology)
  with approximate open-circuit voltage vs charge, voltage sag and RPM-cubed
  electrical power. Not fitted to the catalogue bench points; pack protection,
  ESC thermal behavior, wiring ratings and motor temperature are not simulated.
* Manual uses direct collective thrust and PID attitude control; Stabilised
  uses angle and vertical-speed commands; altitude/position hold use feedback;
  return-home and delivery use fixed simulated coordinates (origin and 25 m
  forward from home). Emergency landing commands controlled descent; emergency
  stop cuts ESC output and allows residual rotor spin-down and falling.
* Existing paired phone and gamepad enable/start workflows remain explicit
  combined arm/start actions. Desktop has separate Arm and Start controls.
* Forward/down camera views render the same 3D environment with movable
  aircraft-relative view, not a recorded feed. Scene lights are steady green
  front/red rear and independent flashing beacon. Rotor visual spin is slowed
  for clarity. Flight settings describe commanded limits; disturbances and
  inertia can produce transient deviations.
* This model does not validate CAD interference, material strength, actual
  hardware, detailed visual edits as mass changes, motor or battery selection,
  or medical payload transport. The landing site is a virtual home ring and
  flat terrain, not real geographic navigation.
