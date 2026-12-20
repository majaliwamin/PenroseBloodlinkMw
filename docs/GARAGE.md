# Garage laboratory

Open Garage after signing in. The shared demo accounts admin and dr.majaliwa can save projects. Other users can explore and export locally. Never store sensitive designs, patient data or secrets. Demo logins are publicly known.

Select an aircraft and name the study. Select each group to install or remove it, translate in scene units, rotate around its vertical axis, scale uniformly, recolor or enter total group mass. Visibility and isolation are inspection filters only. Use cutaway for internal groups. The six-rotor template has no real dimensions, constraint solver, interference detection or fabrication support.

Energy bench samples remaining Wh = max(0, usable Wh minus W times elapsed minutes divided by 60). Playback compresses the selected interval into approximately ten seconds. Mass is the sum of installed group masses and payload. Values are illustrative and user-entered. Missing groups block playback. This does not simulate flight dynamics, thermal performance or airworthiness.

Save revision persists the current assembly, review notes, checklist, scenario and computed summary. Version history opens immutable snapshots. Use Save copy to branch an older revision or resolve an editing conflict. Revisions are shared by the two demo editors. Save before navigating away. Viewport, playback time and uncommitted changes are transient. Export review includes the design and scenario. The laboratory never writes to operational aircraft records.

## Numerical studies

The Engineering studies panel uses the installed assembly independently of viewport visibility or exploded view. Save revision preserves inputs. Generated fields and node tables are transient. Existing projects use example defaults until edited.

- 3D CFD runs a D3Q19 BGK lattice Boltzmann calculation in a Web Worker. The 2N × N × N domain uses periodic lateral boundaries, fixed equilibrium inlet, copied outlet, link bounce-back and voxel-centre sampling. Speed is normalized to 0.045 lattice units. Compare multiple grids and step counts. Changing resolution also changes lattice Reynolds number. This is a stationary, low-resolution demonstration without rotor wakes, turbulence closure, physical calibration or convergence certification.
- Beam FEA assembles cubic Hermite bending elements with clamped root, constant section and tip load. The mesh choices are checked against the analytical cantilever. The solver excludes assembly loads, shear, plasticity and joints.
- Motion sweep checks continuous linear travel of one installed group against all other groups using separating-axis time intervals. Initial penetration counts, including designed joints. No rotational sweep or deformation.
- Dimensions compares one CAD group envelope and a manually entered measurement with symmetric limits. A measurement interval straddling a limit is indeterminate. Drawing control, GD&T, calibrated metrology, process capability and manufacturing release remain external.

## Rotor, frame and inspection studies

The additional tabs persist their inputs with the project revision. Previous revisions receive illustrative defaults and no measurement rows. Use synthetic data on shared demo accounts.

- Rotor airflow derives disk diameters from transformed blade tips. With n in revolutions per second and D in metres it estimates T = Ct ρ n² D⁴ and ideal hover induced velocity sqrt(T/(2ρA)). The independent disks assume a common coefficient and RPM. No spinning mesh, measured propeller map, ground effect or interacting wake solution is provided.
- Frame stress solves 36 free degrees of freedom for an idealized six-spoke grillage with a clamped centre, closed hexagonal ring and six arms. Bending and torsional stiffness couple vertical displacements and rotations. All sections and loads use Structural stress settings. The ring radius follows the frame envelope, but the topology is idealized. Reported stresses are end bending stresses only. Excludes local joint stress, fatigue, buckling and dynamic flight loads.
- Rotor clearance checks full-turn cylindrical blade envelopes against installed polygonal prisms and other envelopes. Contact is possible at zero distance. Relative phase, blade flex, and timing are excluded.
- GD&T checks the diameter required to contain entered section centres around one specified nominal axis. Input data must be prealigned to the specified datum frame. The uncertainty applies to the diameter result. This is a sampled RFS position screen only. No standard compliance, calibrated inspection, datum construction, surface fitting or manufacturing certification is implied.

## Moving blades, volume mesh and inspection evidence

- Blade CFD uses a shared 65 × 65 × 13 D3Q19 lattice for all six rotors over one turn, or a partial turn in a single station view. Each step re-rasterizes the moving surfaces and corrects reflected distributions for wall velocity. The outer boundary uses rest equilibrium and uncovered cells start from rest. The normalized tip velocity is fixed. RPM converts steps to elapsed time. The thin blade may occupy just one layer. No pitch, curved airfoil, wake convergence or force validation.
- Solid FEA excludes propellers and discretizes the connected stationary assembly with six linear tetrahedra per voxel. XY centre sampling and Z coverage may miss or bridge thin features. The frame centre within 1.6 grid spacings is fixed by default. Alternatively the lowest landing nodes use three-axis linear springs. Six times the entered tip force is distributed vertically across connected free motor nodes. Isotropic frame, arm/leg, motor and remaining groups have separate elastic moduli. Shared grid nodes between groups use three-axis linear springs. Spring stiffness is per node and depends on mesh resolution. No fastener preload, slip or pad lift-off. The relative preconditioned residual threshold is 1e-5. Algebraic convergence does not establish mesh convergence. Omitted cells and missing groups must be reviewed.
- Blade timing bounds a continuous turn by recursive subdivision using midpoint separating axes and maximum vertex travel with alternating rotation and an editable phase. It checks transformed blade prisms against one another and stationary groups. The first possible interval per pair is reported. Unresolved intervals below 1e-5 radians or beyond the search budget require review. Deformation and hub contact are excluded.
- Inspection record retains drawing, feature, alignment, instrument, calibration, reviewer and external report references. These are unverified text. Export includes sampled position data and an explicit UNCERTIFIED status. No signed release or standards compliance is asserted. Use synthetic records only.

## Aluminium hybrid physical assembly planner

Open the physical assembly planner below the revision toolbar. The millimetre-based
planning model is intentionally distinct from the original unitless engineering
scene and numerical studies. Geometry and recorded measurements are included in
the existing append-only project revisions and JSON export. Older revisions have
no physical plan and start with the provisional defaults. No operational records
are changed.

The model estimates stock mass from cross-section and length or solid/hollow box
volume, with six individually tracked arms, mounts, isolation pads, fastener mass
allowances, central plates, landing tubes, battery tray and a housing allowance.
The plan view depicts component envelopes, not joint detail. The estimated centre
of mass excludes propulsion, payload, electronics and hardware not represented.
Actual mass and price totals show coverage rather than treating missing values as
measured or quoted. Enter local supplier quotes in MWK; no market prices are
assumed. The list is a draft cut schedule, not released drawings; kerf, hole
patterns, clamps, additional brackets, machining and labour are excluded.

The arm stress screen uses single-tip-load Euler–Bernoulli cantilever formulas
with square hollow section I = (b^4 - (b-2t)^4)/12, and approximate extrusion
properties (2700 kg/m3, 70 GPa, 240 MPa reference yield) from
[6061 extrusion data](https://semetalgroup.com/wp-content/uploads/2025/04/Aluminum-6061-Date-sheet.pdf).
These are not certified material properties. A nominal adjacent rotor disk gap
is shown only if a provisional diameter is entered. No fatigue, joint capacity,
buckling, torsion, dynamic deflection, full-airframe structural qualification,
airworthiness or released GD&T is asserted. Motor and battery selection remain
pending. Obtain verified stock, measured mass, interface design and competent
engineering validation before fabrication or flight.

## Manufacturing and Physical Assembly Studio

Open the studio below the physical assembly planner. It uses the same nominal
millimetre inputs and renders oriented stock components in a rotatable, exploded
3D projection: hollow square and round tubes, plates, enclosure wall panels and
optional through-holes. Circular surfaces are tessellated. The geometry is not a
watertight union of the airframe, nor does it establish proper joints, fastener
fits or clearance. Motor and battery choices remain provisional. Motor plate
pitch, hole diameter and XY offset are common to all six plates and optional;
pattern checks reject overlap and edge breakthrough, not insufficient edge
distance or joint strength. The legacy physical planner mass remains gross
stock mass; the mount view separately estimates drilled plate mass.

Each modeled component has a draft plan/front/side feature drawing in mm that can
be downloaded as SVG or opened for printing. Views are reference drawings, not
scale-controlled manufacturing release. Tube cutting uses an exhaustive bounded
search for minimum stock bars within each six-piece profile, with one kerf per
piece and trim at each end. Sheet stock is grouped by material/thickness; the
guillotine first-fit layout rotates rectangles by 90 degrees and accounts for
kerf and edge trim. It is heuristic, not certified optimal nesting, and does not
include drilling, clamps, bend allowances, machining or grain restrictions.
Unfit parts are listed; confirm available stock sizes.

The inspection register snapshots nominal and tolerance, actual reading,
measurement uncertainty, instrument, calibration, drawing reference, inspector
identifier and date. Results distinguish within draft limits, outside draft
limits, indeterminate and stale dimensions; none releases a part for service.
Inspections are saved with the existing immutable project revisions, and the
latest draft entry per feature can be replaced before saving. Use non-sensitive
identifiers on the shared demo. Existing projects without a manufacturing plan
receive draft defaults. The JSON export includes stock plans and inspection
evidence. No numerical solver or operational aircraft records are changed.
