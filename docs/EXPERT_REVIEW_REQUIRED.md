# Expert Review Required (Do Not Invent)

The following items are intentionally unspecified in code and require clinical, aviation, engineering, or institutional approval before real-world use.

## Clinical / Transfusion (must be approved by transfusion medicine experts)
- Approved temperature ranges, excursion limits, and maximum hold/transport times for:
  - Packed Red Blood Cells (PRBC) in drone carrier context
  - Platelets in drone carrier context (and agitation requirement, if any)
- Whether platelets may be transported in this carrier design at all, and under what validated conditions.
- Acceptable payload packaging, insulation, phase-change materials, and validated container qualification.
- Blood product compatibility/release workflow; who can authorise release; required checks (group/Rh, crossmatch, patient ID, expiry).
- Quarantine/discard SOP when cold-chain breach or sensor disconnect occurs.
- Cleaning/decontamination and biohazard spill procedures for the carrier.
- Chain-of-custody and handoff documentation requirements.

## Aviation / Regulatory (Malawi + applicable authorities)
- Regulatory classification and approvals for BVLOS/VLOS medical drone operations.
- Airspace permissions, geofencing, no-fly zones, altitude limits, and emergency procedures.
- Aircraft certification/airworthiness, maintenance schedule, operator licensing, and insurance.
- Approved command-and-control architecture; failsafe/RTL behavior; lost-link procedures.
- Payload attachment/security validation and mass/balance limits.
- Weather minima and dispatch go/no-go criteria.

## Engineering / Hardware Integration
- Actual drone manufacturer/model and telemetry interface (MAVLink/vendor API/etc.).
- GPS module selection, accuracy, and redundancy.
- Temperature sensor models for each compartment (calibration, accuracy, sampling rate).
- Battery telemetry interface and low-battery thresholds.
- Payload lock/tamper sensors and electronic seal/audit.
- Communications link (cellular/radio/sat) and encryption.
- On-device data logging and time sync.

## Security / Data Governance
- Authentication hardening (MFA/SSO), password policy, secret management.
- Role definitions mapped to institutional policy.
- Audit retention, backup, and disaster recovery.
- PHI/clinical data handling and access controls.

## Software items marked as demo defaults
- Temperature ranges shown in UI (2–10°C PRBC, 20–24°C Platelets) are demo placeholders pending expert approval.
- All hospitals, aircraft, inventory, missions, and telemetry are DEMO data.
- AI outputs are advisory heuristics only.