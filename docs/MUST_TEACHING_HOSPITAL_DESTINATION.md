# MUST Teaching Hospital destination — evidence and acceptance gate

## Current stage (not geospatially verified)

This feature integrates a **photo-informed, illustrative training reconstruction** in the **existing Virtual Flight** scene. It does **not** assert that an actual approved drone delivery operation exists at MUST, or that the depicted model is a survey-accurate digital twin.

- Site: Malawi University of Science and Technology (MUST), Ndata, Thyolo, Malawi.
- Campus map reference (OSM/Mapcarta): **-15.90241, 35.21693**. This is a **campus reference**, **not independently verified hospital building coordinates**.
- MUST Clinic mapped OSM way 699048107: **-15.90229, 35.21509**, a different mapped feature. Do not substitute its location for the teaching hospital.
- Original MUST 2022/23 prospectus, PDF page 13 / printed page 1, explicitly labels an image **“The University's teaching hospital”**: https://must.ac.mw/storage/186/MUST-PROSPECTUS-NEW-3.pdf#page=13
- MUST student-health page provides the visible multi-storey hospital/health-facility image linked in the destination panel, but the image is not separately labelled as the teaching hospital; its identity is not asserted as verified: https://www.must.ac.mw/students/health
- The university's Academy of Medical Sciences page confirms a Teaching Hospital: https://must.ac.mw/index.php/academics/schools/academy-of-medical-sciences-ams/details
- The OSM/Mapcarta campus and clinic references: https://mapcarta.com/W624648528 and https://mapcarta.com/W699048107

### What is illustrated rather than surveyed

The procedural scene shows three wings framing a courtyard, salmon/red brick and white trims, three levels, tall windows and ground arcade, inferred from the labelled official photograph. Widths, depth, facade repeat, roof back/side elevations, azimuth and surrounding terrain are schematic and are **not** claimed to represent verified dimensions or site mapping. The virtual hospital is 175 m north of the simulator's origin; the practice target is 83 m north. These distances **must not be converted to real hospital or touchdown GPS coordinates**.

The approach target is a **virtual training aid**, never a certified helipad, roof pad, medical delivery facility, or real-world flight authorization. An explicit in-app simulation authorization is required before motors can start at this preset; existing emergency stop remains available. User-supplied photographic references were not accessible during this implementation; only the cited official online materials were available.

## Verification before this can be merged as a realistic destination

- [x] Add destination to the current world selector and flight page.
- [x] Render photo-informed lightweight three-wing model in current Three.js world; preserve the existing aircraft, propulsion, phone and desktop control paths.
- [x] Provide practice target, bearing/distance/heading guidance and manual touchdown recognition.
- [x] Supply current campus map reference and separate, non-overwritten clinic coordinates.
- [x] Make critical distinctions/uncertainties visible, preserve official reference links and image in an expandable panel.
- [ ] Obtain and compare actual hospital front, left/right, rear, roof, aerial images, and documented footprint with independent authoritative georeferencing.
- [ ] Verify the hospital's own building coordinates (not campus/clinic) and orientation with MUST GIS/campus facilities records or other independent reliable evidence.
- [ ] Replace the procedural site surrounding the landmark with surveyed/verified roads, access, slopes, campus structures and clearance inventory.
- [ ] Verify and authorise any physical operating zone with hospital/campus authorities; do not infer from rendered grass or open ground.
- [ ] Run automated frontend and backend tests plus production build; inspect failures.
- [ ] Conduct visual desktop and mobile flight validation and capture real screenshots of geometry, geographical map, approach and touchdown.
- [ ] Verify Render deployment and application interaction after the final merge.

## Operator walkthrough (simulation only)

Open Virtual Flight, select **MUST Teaching Hospital — campus vicinity**, expand **MUST Teaching Hospital · Virtual delivery**, review the disclaimer and select **Authorise virtual practice approach** while stopped. Arm/start the existing aircraft and take off using the normal controller. Fly north towards the practice target, check bearing/heading/range/speed/altitude in the navigation panel, and make a controlled manual landing. Use the camera selector for **Hospital overview**, **Hospital approach** and **Practice landing area**. The app only confirms simulated touchdown within a small radius and at low speed; it never certifies a real landing site or releases a physical mission.
