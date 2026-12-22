# Unlimited flight world, weather and aviation lighting

This document describes the simulated flight world in Virtual Flight. It is a
software simulation for demonstration and engineering review. It is not a
certified navigation, terrain, weather or airspace system.

## Unlimited movement and floating origin

- Flight position is tracked in metres without an artificial horizontal
  boundary. The previous 60 m position limit is removed.
- The default altitude ceiling is 5000 m and can be changed in the flight model
  settings. Maximum horizontal speed, climb rate and yaw rate remain
  configurable simulation limits.
- Finite battery endurance is enabled by default. Below 10% simulated charge,
  the flight model requests a controlled landing; depletion to zero while
  airborne triggers the simulated emergency-shutdown path. The optional
  unlimited-endurance exploration setting instead performs a simulated pack
  swap at zero and skips low-battery auto-landing. This option is for exploring
  the streamed world, not for estimating real aircraft range or endurance.
- World coordinates use metres: +X east, +Z south, -Z north, +Y up.
- The renderer keeps a local origin near the aircraft. When the aircraft moves
  at least 1024 m from the local origin, the origin is rebased to the current
  position. Rendered terrain, trees, buildings, clouds and rain use local
  coordinates around that origin, so vertex precision does not degrade over long
  flights.

## Geospatial terrain and environment

- `frontend/src/world/geo.ts` contains WGS84 spherical helpers, coordinate
  formatting and location presets for Malawi and southern Africa: Blantyre,
  Zomba, Mulanje, Lilongwe, Mzuzu, Nyika, Lake Malawi (Salima and Cape Maclear),
  Lower Shire, Dedza, Ruaha (Tanzania) and Zambezi (Zambia). Custom latitude,
  longitude and region type inputs allow any location.
- `frontend/src/world/terrain.ts` generates deterministic terrain, biome
  colour, water (lake, rivers, streams and ponds), roads, farmland, woodland
  density and settlement density from the location seed and region profile.
  Heights are procedural; no external digital elevation model (DEM) or
  satellite imagery is loaded.
- `frontend/src/world/environment.ts` streams square 256 m terrain chunks in a
  radius of three chunks around the player. It builds terrain meshes with vertex
  colours, instanced trees and buildings, water, a sky dome with a sun, clouds
  and rain particles. Distant chunks use a reduced density for trees and
  buildings. Chunks outside the active radius are disposed, including their
  geometries and instanced meshes.
- Terrain chunks have no collision mesh. Altitude is measured above the terrain
  height at the aircraft position, and the aircraft returns to ground level at
  touchdown. Water is visual only.

## Weather, wind and daylight

- `frontend/src/world/weather.ts` defines six presets: clear, partly cloudy,
  overcast, rain showers, morning mist and tropical storm. Each preset sets base
  wind speed, wind direction, gust amplitude, cloud cover, rain, fog, visibility
  and humidity.
- Wind direction drifts over simulation time. Gusts are deterministic sine terms
  in the flight physics. They affect drift and add small attitude disturbances
  to the aircraft.
- Daylight defaults to 13:00 (bright daytime). The time-of-day slider changes
  sun position, sky colours, fog, hemisphere and directional light intensity,
  and exposure. The Bright midday button restores clear weather at 13:00.
- Weather and daylight controls are placed directly under the 3D viewport with
  the flight controls. The viewport stats bar shows the position, distance from
  the local origin, terrain elevation, loaded and pending chunks, counts of
  trees and buildings, the last chunk build time, and current wind and gusts.

## Aviation lighting

- Lighting is evaluated in `frontend/src/world/aviationLights.ts` and applied in
  the shared 3D aircraft model.
- The aircraft nose is -X, the rear is +X, the left side is +Z and the right
  side is -Z.
- Conventions:
  - Left navigation lamp hardware: red, on the three left arms near the
    motor mounts.
  - Right navigation lamp hardware: green, on the three right arms near
    the motor mounts.
  - Front position lamps: on the two front arms.
  - Rear position lamps: on the two rear arms.
  - Anti-collision beacon: on top of the airframe.
  - Strobe: on top of the airframe.
  - Under-motor lights: six downward-facing protected lamps under the motor
    assemblies, each with a downward point light.
  - In the rendered aircraft all enabled lamps flash red together for
    half a second, then green together for half a second.
- Timing is deterministic. The beacon has one short flash per period (1 Hz by
  default, 0.04–0.18 of the cycle). The strobe has two short flashes every 1.5 s
  (0.22–0.27 and 0.32–0.37 of the cycle). Beacon and strobe do not flash at the
  same phase.
- Lighting modes are automatic, flight, ground, inspection and off. The panel
  inside the Virtual Flight viewport lets the user switch individual light
  groups, change LED brightness, choose the lighting mode, and switch between
  day and night studio scenes. In the flight world, the time-of-day and weather
  settings control exterior daylight. Point light gain is higher at night.
- Existing aircraft geometry, the six-motor layout, arm and motor positions,
  cameras and desktop/mobile/controller controls are preserved.

## Limits and simulation notes

- Terrain is procedural and based on regional profiles, not surveyed elevation
  data. It is not suitable for navigation, obstacle avoidance or flight
  planning.
- The world has no buildings collision, no airspace boundaries and no traffic.
- Buildings, roads, fields and settlements are generated art, not real places.
- The flight model uses simplified, non-certified physics. Battery swap,
  weather effects and lighting remain simulation features.
- Visual browser verification on the target device is still required for the
  new controls and terrain rendering; automated tests cover pure geospatial,
  terrain, weather, lighting and flight-physics behaviour.
