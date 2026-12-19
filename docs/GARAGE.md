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
