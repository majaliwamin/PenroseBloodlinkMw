import {describe,expect,it} from 'vitest';
import {MUST_CAMPUS,MUST_CLINIC,MUST_ARRIVAL,MUST_DATUM_M,MUST_LOCATION_ID,CAMPUS_BUILDINGS,CAMPUS_ROADS,campusElevation,campusCoverage,campusRoadDistance,pointInFootprint,segmentDistance} from './mustCampus';
import {geoToLocal,locationById} from './geo';
import {createRegionProfile,terrainHeightAt,sampleTerrain,CHUNK_SIZE_M} from './terrain';
import {campusChunkMesh} from './mustCampusMeshes';
describe('MUST campus snapshot',()=>{
  it('keeps the actual clinic footprint, roads and DEM separate from virtual pads',()=>{
    expect(MUST_CLINIC).toMatchObject({lat:-15.90229,lng:35.21509,id:699048107});
    const clinic=CAMPUS_BUILDINGS.find(b=>b.id===MUST_CLINIC.id)!;
    expect(clinic.points).toHaveLength(16);
    expect(CAMPUS_BUILDINGS.length).toBeGreaterThan(200);expect(CAMPUS_ROADS.length).toBeGreaterThan(70);
    const preset=locationById(MUST_LOCATION_ID);const local=geoToLocal(preset,MUST_CLINIC);
    expect(local.x).toBeCloseTo(70,0);expect(local.z).toBeCloseTo(-20,0);
    expect(MUST_CAMPUS.dem.values).toHaveLength(81);expect(MUST_DATUM_M).toBeGreaterThan(780);
    expect(campusElevation(MUST_CAMPUS.dem.minX,MUST_CAMPUS.dem.minZ)).toBe(MUST_CAMPUS.dem.values[0]);
    for(const target of [{x:0,z:0},MUST_ARRIVAL]){
      expect(campusCoverage(target.x,target.z)).toBe(true);
      expect(campusRoadDistance(target.x,target.z)).toBeGreaterThan(10);
      for(const b of CAMPUS_BUILDINGS){
        expect(pointInFootprint(target.x,target.z,b.points)).toBe(false);
        expect(Math.min(...b.points.map((p,i)=>segmentDistance(target.x,target.z,p,b.points[(i+1)%b.points.length])))).toBeGreaterThan(10);
      }
    }
  });
  it('uses sampled elevations instead of fake water and builds finite geometry in the correct chunks',()=>{
    const profile=createRegionProfile(locationById(MUST_LOCATION_ID));
    expect(profile.campus).toBe(true);expect(terrainHeightAt(profile,0,0)).toBeCloseTo(0);
    expect(sampleTerrain(profile,105,10).water).toBe(false);
    expect(sampleTerrain(profile,105,10).buildingDensity).toBe(0);
    const chunks=[campusChunkMesh(profile,0,0),campusChunkMesh(profile,0,-CHUNK_SIZE_M)];
    expect(chunks.reduce((total,c)=>total+c.buildings,0)).toBeGreaterThan(0);
    for(const chunk of chunks){expect(chunk.mesh).not.toBeNull();expect(Array.from(chunk.mesh!.geometry.getAttribute('position').array).every(Number.isFinite)).toBe(true);chunk.mesh!.geometry.dispose();}
  });
});

it('renders the actual clinic as part of batched geometry, not a photo billboard',()=>{
 const profile=createRegionProfile(locationById(MUST_LOCATION_ID));
 const clinic=CAMPUS_BUILDINGS.find(b=>b.id===MUST_CLINIC.id)!;
 const x=(clinic.minX+clinic.maxX)/2,z=(clinic.minZ+clinic.maxZ)/2;
 const chunk=campusChunkMesh(profile,Math.floor(x/CHUNK_SIZE_M)*CHUNK_SIZE_M,Math.floor(z/CHUNK_SIZE_M)*CHUNK_SIZE_M);
 expect(chunk.mesh?.children).toHaveLength(0);
 expect(chunk.mesh?.geometry.getAttribute('position').count).toBeGreaterThan(1000);
 chunk.mesh?.geometry.dispose();
});
