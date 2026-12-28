# MUST Clinic training scene — source snapshot (2026-12-21)

- Clinic location: −15.90229, 35.21509, OpenStreetMap way [699048107](https://www.openstreetmap.org/way/699048107).
- Surrounding building polygons and road centerlines: [OpenStreetMap API bounding box](https://api.openstreetmap.org/api/0.6/map.json?bbox=35.209,-15.908,35.221,-15.896), captured 2026-12-21. © OpenStreetMap contributors, [Open Database License (ODbL)](https://www.openstreetmap.org/copyright). Adapted into local metres; only building and highway geometry with relevant non-personal attributes retained. The extract in mustCampusData.json is provided under ODbL for its OSM-derived data. Road widths and absent building height values are visual estimates.
- Terrain: 81 elevation samples, Copernicus DEM 2021 GLO-90 (90 m source resolution), sampled every 140 m through [Open-Meteo elevation API](https://open-meteo.com/en/docs/elevation-api), [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/), [Copernicus data DOI](https://doi.org/10.5270/ESA-c5d3d65). Sample heights are interpolated, relative to the virtual launch datum, blended to procedural terrain and locally levelled for virtual training pads. Not a survey.
- Architecture reference: [MUST official campus clinic page](https://www.must.ac.mw/students/health), [reference image](https://www.must.ac.mw/imgs/hospital/img-1.jpg). Photo-informed orange/white multi-storey facade, estimated heights/window positions, not photogrammetry. Original image linked, not redistributed.
- The training departure and arrival pads are synthetic virtual overlays, not approved landing areas. The medical delivery is local simulation only; no real hospital integration, flight planning, obstacle survey, medical transaction or aircraft connection.

### Architectural visual reference (2026-12-21)
User-provided `Campus drawn in code.html` depicts pink/cream multi-storey blocks,
blue pitched roofs, repeated glazed apertures, horizontal white bands, and landscaped
courtyards. Its canvas is a perspective illustration, not surveyed dimensions. The
simulator retains the OSM footprints and DEM and uses these cues for facade and roof
finishes. The previously displayed photo billboard is removed; the official photograph
remains accessible in the reference panel. No claim of survey-grade reconstruction.

### Continuous terrain and material update (2026-12-28)
- Ground photographic detail: [Poly Haven Sparse Grass](https://polyhaven.com/a/sparse_grass), CC0. Locally bundled resized and luminance-adjusted diffuse texture, repeated in world coordinates; not an aerial photograph of MUST.
- Sports pitches, residential and industrial polygons extracted from the same OSM bounding-box API on 2026-12-28, adapted to local metres in mustCampusLanduse.json (© OpenStreetMap contributors, ODbL). Vegetation species/locations and colour outside mapped land use are visual estimates.
- All campus roads, buildings and terrain are loaded as continuous geometry. Elevation source and training/survey limitations above remain unchanged.
- The training pad and road surfaces use [Poly Haven Concrete Floor 01](https://polyhaven.com/a/concrete_floor_01), CC0, resized and luminance-adjusted. The surface image is illustrative, not photographed at MUST. Virtual pad geometry, height, edges and markings remain unchanged.
