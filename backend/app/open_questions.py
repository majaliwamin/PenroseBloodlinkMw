"""Register of unspecified clinical, aviation and engineering requirements.

These items are intentionally NOT answered by the software. They need expert review and approval.
"""

OPEN_QUESTIONS: list[dict] = [
    {
        "id": "CLIN-01", "area": "Clinical — transfusion medicine",
        "question": "Approve the transport temperature profile and maximum transit time for Packed Red Blood Cells in compartment 1 (reference: 2–10 °C).",
        "why": "The 2–10 °C range comes from the dashboard reference. Transport duration limits and excursion tolerance are not defined.",
        "owner": "Transfusion medicine expert", "status": "OPEN",
    },
    {
        "id": "CLIN-02", "area": "Clinical — transfusion medicine",
        "question": "Approve the transport profile for Platelets in compartment 2 (reference: 20–24 °C) and define the agitation requirement during flight.",
        "why": "Platelets normally need continuous agitation. The carrier compartment is flagged 'agitation' but the requirement is not approved.",
        "owner": "Transfusion medicine expert", "status": "OPEN",
    },
    {
        "id": "CLIN-03", "area": "Clinical — carrier design",
        "question": "Confirm that PRBC and Platelets may share one enclosed carrier in two independent compartments, and the validation needed for each compartment.",
        "why": "Independent thermal control in one small carrier is a design assumption that needs clinical and engineering approval.",
        "owner": "Transfusion medicine + engineering", "status": "OPEN",
    },
    {
        "id": "CLIN-04", "area": "Clinical — blood release",
        "question": "Define the release authority and compatibility confirmation workflow between the blood bank and the receiving hospital.",
        "why": "The software records issuing by the transfusion officer but never determines compatibility or patient matching.",
        "owner": "Blood bank / hospital transfusion committee", "status": "OPEN",
    },
    {
        "id": "CLIN-05", "area": "Clinical — excursions",
        "question": "Define the decision rule for units after a cold-chain excursion or sensor loss (quarantine, return or discard).",
        "why": "The system only alerts and supports manual quarantine. Clinical usability is a human decision.",
        "owner": "Transfusion medicine expert", "status": "OPEN",
    },
    {
        "id": "AVIA-01", "area": "Aviation — approvals",
        "question": "Identify the aircraft manufacturer, model, operator and the aviation approvals required (for example CAA Malawi, BVLOS / line-of-sight rules, airspace).",
        "why": "No aircraft or approval exists. All demo aircraft are fictional demo airframes.",
        "owner": "Aviation operator / regulator", "status": "OPEN",
    },
    {
        "id": "AVIA-02", "area": "Aviation — command authority",
        "question": "Define who may issue flight commands and how a certified command channel is validated. Confirm that this application stays supervisory only.",
        "why": "The twin never sends flight commands. A certified channel would need its own safety case.",
        "owner": "Aviation safety board", "status": "OPEN",
    },
    {
        "id": "ENG-01", "area": "Engineering — battery reserve",
        "question": "Confirm the dispatch battery reserve (30% is assumed in the demo) and the low-battery alert threshold (20% in the reference).",
        "why": "Thresholds in the demo are assumptions, not validated limits.",
        "owner": "Aviation engineering", "status": "OPEN",
    },
    {
        "id": "ENG-02", "area": "Engineering — sensors",
        "question": "Select real temperature sensors, calibration interval and data integrity method for each compartment.",
        "why": "Demo sensors are placeholders. Sensor disconnection handling is implemented, but hardware is not selected.",
        "owner": "Biomedical engineering", "status": "OPEN",
    },
    {
        "id": "ENG-03", "area": "Engineering — payload security",
        "question": "Define the payload locking and tamper-evidence requirements for the two-compartment carrier.",
        "why": "A payload security adapter interface exists, but no lock or seal hardware is selected.",
        "owner": "Biomedical engineering + security", "status": "OPEN",
    },
    {
        "id": "INST-01", "area": "Institutional — data protection",
        "question": "Define data protection and retention rules for hospital, staff and request data (for example Malawi Data Protection Act registration).",
        "why": "The demo stores demo users and request data only. Real deployments need a lawful basis and retention policy.",
        "owner": "Institutional data protection officer", "status": "OPEN",
    },
    {
        "id": "INST-02", "area": "Institutional — operations",
        "question": "Confirm which hospitals are real partners and approve SOPs, training, insurance and incident reporting.",
        "why": "All six hospitals in this application are DEMO records. No partnership is real.",
        "owner": "Programme management", "status": "OPEN",
    },
]
