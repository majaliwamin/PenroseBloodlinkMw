# Nonlinear Structural Contact & Fastener Integrity Studio

## Scope
A research-only local clamp prototype, not whole-airframe or manufacturing release. The existing physical revision has an optional contact object. Existing CAD, material estimates, mass, manufacturing and solver records are not overwritten. Motor and battery remain provisional.

The studio generates watertight nominal two-hole upper/lower sandwich plates for a square arm or a round landing tube. The landing option adds two faceted concave saddle inserts (85% diameter width, 3 mm illustrative crown stock); no actual tube clearance, fit, hardware accessibility or attachment approval is implied. Export is the same faceted STEP BREP as the CAD studio. Clamp geometry and FEA are not a coupled 3D remesh: the 2D surrogate is a solid strip, omitting holes, inserts, tube compliance, contact around the circumference and bolt head/washer stress concentrations.

## Numerical model
A plane stress, small-strain linear elastic continuum uses conforming constant-strain triangles, stiffness assembled as BᵀDB times element area and out-of-plane depth. A rigid central seat supports the lower face. Nodal tributary contact areas discretize the contact footprint. Two bolt nodes on the upper face are grounded with tension-only axial springs and linear bilateral lateral springs. These approximate rather than resolve real bolt shear/bending/bearing. The bolt tensile area is the metric nominal-thread approximation π/4(d−0.9382p)². Axial stiffness E_b A_t / L uses the entered effective length.

Contact normal force N=max(0,−k_n A g) (positive g means opening), with a penalty penetration; q=clip(k_t A(u−s_old),−μN,+μN), with plastic-slip coordinate updated on convergence. The preload spring offset is ramped first; it is not the achieved tension. Opening and lateral forces are ramped next, then unloaded to the entered cycle fraction. Each increment solves nodal force residual with a piecewise tangent and backtracking; failed convergence rejects the result. Maximum converged residual and global force balances are reported. The worker runs independently of the main UI.

The refined mesh is one subdivision level higher, with independent solves. A displacement comparison is reported; 5% is an illustrative UI indicator, not a certification criterion. Point load and seat-edge stresses are mesh dependent. Contact penalty and material sensitivity need review. Large deformation, plasticity, buckling, anisotropy, 3D joint contact and generalized continuum fatigue are not implemented.

## Bolt and cyclic/vibration screening
Report achieved preload, force, nominal axial and shear stress, von Mises combination, simple bearing stress and ratio to entered proof stress. Proof and ultimate default unknown. Inputs are illustrative, not installation instructions. The Goodman screen uses axial mean and alternating stresses at the loaded and unloaded endpoints, user-entered fatigue strength at the nominated cycle count and ultimate strength. This does not estimate fatigue life, stress concentration, loosening, repeated-cycle stabilization or combined multiaxial fatigue. The local tangent compliance gives K_eff, then f_n=sqrt(1000 K_eff/m)/(2π) and harmonic SDOF displacement magnification 1/sqrt((1−r²)²+(2ζr)²). This is an operating-point estimate, not modal or transient nonlinear vibration FEA; no rotor order or motor is inferred.

Further engineering reference: NASA Fastener Design Manual (NASA-RP-1228), https://ntrs.nasa.gov/citations/19900009424. Actual properties, fixture geometry, constraints, load cases and preload must be qualified independently.

## Experimental data
No physical data is supplied. Record actual measured signed incremental vertical displacement from the preloaded baseline at the same normal/shear load, specimen/fixture, calibrated instrument, date and evidence reference. Store simulation prediction and a deterministic versioned setup signature, measured uncertainty and user-entered comparison limit. Guard-band classification is |measured−predicted|+u≤limit (within entered limit), |measured−predicted|−u>limit (outside), otherwise indeterminate. Changed geometry, solver or settings mark the record stale. Records are user-entered evidence, not verified provenance or proof of flightworthiness. Simulation results are downloadable; input/evidence revision persistence uses the existing Garage workflow.

## Automated verification
Topology tests for both clamp concepts, affine constant-strain and strain-energy patch test, preload and force equilibrium, Coulomb cap, lift-off, zero friction, refinement, unknown fatigue properties, evidence uncertainty and stale signature, backend strict round-trip/rejection tests.
