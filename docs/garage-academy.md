# Drone Engineering and Piloting Academy

Open Garage → Open Academy (or `/garage?academy=1`). The original Garage workbench stays mounted and its design state is untouched when switching between Academy and workbench. The assembly lab uses the current Garage aluminium physical planning mesh read-only; electronic illustrations are symbolic placeholders, not actual selected equipment.

## Learning

The 12 modules follow the beginner manual, with three theory topics, three practical activities, three questions with explanatory feedback and a competency checkpoint each. Virtual exercises include eight component illustrations, live dimension-based assembly views with rotation and explosion, sequencing, worked calculations, conceptual wiring, Mode 2 commands, a simplified hover/landing trainer and risk-decision drills.

A module requires earlier modules, theory acknowledgement, 3/3 assessment, practical acknowledgement and applicable virtual lab pass. Withdrawing a prerequisite invalidates downstream completion. Course records are browser-local, scoped to the authenticated user ID; a public demo profile shares progress on that browser. Progress can be exported as JSON. No server-side certification, instructor verification or cloud synchronization is implied.

## Safety and scope

Motor, battery, ESC and propeller selections remain provisional. No actual pinout, manufacturing instruction, operational authorization, flight approval, clinical release or pilot licence is issued. The simulated flight model is a simplified assisted dynamics trainer, not SITL or measured vehicle performance. It never sends commands to a physical aircraft. Physical inspection and real-world competency need independent expert review and applicable Malawi Civil Aviation Authority permission. Do not place personal or patient data in learning notes.

## Validation

`cd frontend && npm test && npm run build`

Academy tests verify curriculum completeness, grading, mapping actual physical rows to training groups, wiring and calculation data, malformed progress handling, prerequisite/lab gates, and virtual hover/landing, boundary failure and input validation.
