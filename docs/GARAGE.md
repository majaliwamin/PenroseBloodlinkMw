# Garage — virtual engineering workspace

The Garage is accessible from the main sidebar in every existing authenticated or public-DEMO viewing mode. It models the **MediLift X2 concept**, a new illustrative hex-rotor layout. No manufacturer CAD, real dimensions, verified rotor configuration, engineering tolerances, load calculations, flight physics, or actual component specifications were supplied. The geometry is unitless, not a fabrication model.

## Features

- Interactive original 3D polygon geometry projected into a browser canvas, with camera orbit, zoom, orthographic top/front/side presets, reset, keyboard controls, and clickable surfaces.
- Fourteen selectable component groups, including structural, propulsion, electronics, landing, payload, compartment, temperature-probe and agitation concepts.
- Exploded separation, cutaway, wireframe, isolation and component visibility.
- Read-only connection to the existing DEMO aircraft registry; model geometry remains the same illustrative concept for either aircraft. Relevant demo charge, firmware, sensor identifiers/readings and carrier serials are shown.
- Per-aircraft and component concept review checklist, status and notes. Drafts stay in this browser tab (session storage where available); export a JSON review before closing the tab. Clearing the draft affects only the selected aircraft. No mutation of the server, aircraft records, audit trail or safety approvals occurs. No patient or confidential data should be entered.

The Garage does not require a new database, external model hosting or new npm dependencies. It never commands a real aircraft, changes operational state, validates clinical transport, or substitutes for licensed engineering or regulatory review. The virtual concept can later be replaced by the team's actual CAD model when available.

## Validation

Run `cd frontend && npm test && npm run build`. Model tests cover geometry, identity, exploded view, isolation, visibility, cutaway and camera rotation. For browser smoke testing: open Garage from the dashboard, verify the model, rotate and zoom, inspect the camera presets, vary the explosion slider, select C1/C2, isolate and hide components, switch aircraft, add a concept note and export it, then check that records remain unchanged. Verify the existing 11 routes still work and that the Garage layout is usable on mobile.
