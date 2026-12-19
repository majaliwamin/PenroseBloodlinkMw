# Clinical, aviation and engineering open questions

The software does **not** invent clinical or aviation answers. The following items are recorded in the application (`GET /api/admin/open-questions`, Administration → Open Questions) and need expert approval before any real use. Every item starts with status `OPEN`.

## Clinical — transfusion medicine

| ID | Question | Why it is open | Owner |
| --- | --- | --- | --- |
| CLIN-01 | Approve the transport temperature profile and maximum transit time for Packed Red Blood Cells in compartment 1 (reference 2–10 °C). | The 2–10 °C range comes from the dashboard reference. Transit duration limits and excursion tolerance are not defined. | Transfusion medicine expert |
| CLIN-02 | Approve the transport profile for Platelets in compartment 2 (reference 20–24 °C) and define the agitation requirement during flight. | Platelets normally need continuous agitation. The compartment is flagged for agitation, but the requirement is not approved. | Transfusion medicine expert |
| CLIN-03 | Confirm that PRBC and Platelets may share one enclosed carrier in two independent compartments and the validation needed for each compartment. | Independent thermal control in one small carrier is a design assumption. | Transfusion medicine + engineering |
| CLIN-04 | Define the release authority and compatibility confirmation workflow between blood bank and receiving hospital. | The software records issuing by the transfusion officer but never determines compatibility or patient matching. | Blood bank / hospital transfusion committee |
| CLIN-05 | Define the decision rule for units after a cold-chain excursion or sensor loss (quarantine, return or discard). | The system alerts and supports manual quarantine only. | Transfusion medicine expert |

## Aviation

| ID | Question | Why it is open | Owner |
| --- | --- | --- | --- |
| AVIA-01 | Identify aircraft manufacturer, model, operator and required approvals (for example CAA Malawi, BVLOS, airspace). | No aircraft or approval exists. All demo aircraft are fictional. | Aviation operator / regulator |
| AVIA-02 | Define who may issue flight commands and how a certified command channel is validated. Confirm this application stays supervisory only. | The twin never sends flight commands; a certified channel needs its own safety case. | Aviation safety board |

## Engineering

| ID | Question | Why it is open | Owner |
| --- | --- | --- | --- |
| ENG-01 | Confirm the dispatch battery reserve (30% assumed in the demo) and the low-battery alert threshold (20% in the reference). | Thresholds are assumptions, not validated limits. | Aviation engineering |
| ENG-02 | Select real temperature sensors, calibration interval and data integrity method for each compartment. | Demo sensors are placeholders. | Biomedical engineering |
| ENG-03 | Define payload locking and tamper-evidence requirements for the two-compartment carrier. | An adapter interface exists; no lock or seal hardware is selected. | Biomedical engineering + security |

## Institutional

| ID | Question | Why it is open | Owner |
| --- | --- | --- | --- |
| INST-01 | Define data protection and retention rules for hospital, staff and request data (for example Malawi Data Protection Act registration). | The demo stores demo users and request data only. | Institutional data protection officer |
| INST-02 | Confirm which hospitals are real partners and approve SOPs, training, insurance and incident reporting. | All six hospitals are DEMO records. No partnership is real. | Programme management |
