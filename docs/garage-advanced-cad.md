# Advanced CAD and Manufacturing Validation Studio

The physical revision has an optional CAD settings object; legacy revision data remains compatible. Geometry is millimetre-based. CAD-specific mount axial offset is applied only to this studio and does not update legacy simulation/physical mass data. Six enclosure panels per housing are individually closed; steel mass allowances are not solids.

## Exchange and validation

- STEP AP203 advanced planar BREP: shared edges and closed shells; assembly is a set of positioned solids, not a native CAD constraint tree. Circular features are faceted, not analytic cylinders. Component files use local coordinates, assembly files use physical coordinates.
- ASCII STL: local component coordinates, millimetres by convention (STL has no units field).
- DXF: three orthographic feature-edge projections, millimetres, separate layers, no hidden-line removal. SVG drawing shows overall sizes. The existing Manufacturing Studio also provides feature dimensions and inspection evidence.
- Validation checks duplicate-coordinate welding, edge pairing and orientation, vertex links, degeneracy, connected faces and positive signed volume. This is not a general self-intersection proof.
- Mount holes use conformal subdivided rectangular cells; hole polygon spacing is nonuniform. Round tubes use 32-sided polygons. Do not use files as released machining drawings.
- Interference reports use oriented enclosing boxes with a separating-axis test, not boolean solid overlap. Contacts and overlaps can be intentional or false positives due to holes/hollow regions.
- Fixed radial orientation and mount axial mate are draft constraints; bolt-hole fit is a worst-case size/axis clearance and bare-plate grip screen. No thread, clamp, washer, nut, joint motion, preload, fatigue or strength qualification.
- Sheet nesting evaluates 12 deterministic guillotine strategies; stock, kerf, trim and material/thickness grouping are retained. Not a global optimum. Bar stock remains minimum-count search.
- Checklist status is a revision log, not a sign-off; design edits require manual recheck.
- Motor and battery selection remain provisional; no fabrication release, flightworthiness claim, GD&T certification or substitute for professional inspection.
