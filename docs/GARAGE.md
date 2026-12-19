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
