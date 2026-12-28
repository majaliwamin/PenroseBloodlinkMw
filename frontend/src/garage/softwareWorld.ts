/** Shared geospatial terrain in the CPU renderer, with reduced visual effects. */
import * as THREE from 'three';
import {createRegionProfile,terrainHeightAt,WATER_LEVEL_M,CHUNK_SIZE_M,type RegionProfile} from '../world/terrain';
import {buildContinuousTerrain,groundCenter,continuousWaterGeometry} from '../world/continuousTerrain';
import {campusCoverage,campusPadLift} from '../world/mustCampus';
import {completeCampusMesh} from '../world/mustCampusMeshes';
import {createGroundTextures} from '../world/groundTextures';
import {createVegetationMaterials,campusVegetationChunk,regionalVegetationChunk,type VegetationChunk} from '../world/vegetation';
import {qualityProfile} from '../world/quality';
import {localToGeo} from '../world/geo';
import {weatherPreset} from '../world/weather';
import type {EnvironmentSettings,EnvironmentStats} from '../world/environment';
export class SoftwareWorld {
 readonly group=new THREE.Group();
 private profile:RegionProfile|null=null;
 private profileKey='';private centerKey='';private detailKey='';
 private terrain:THREE.Mesh|null=null;private campus:THREE.Mesh|null=null;private water:THREE.Mesh|null=null;
 private detail=new THREE.Group();private vegetation:VegetationChunk[]=[];
 private buildings=0;private rebuilds=0;private lastMs=0;private lastStats=-Infinity;
 private textures;
 private terrainMaterial;private waterMaterial=new THREE.MeshStandardMaterial({color:'#597c83',roughness:.35});
 private materials=createVegetationMaterials();
 private shadowTexture:THREE.DataTexture;private shadow:THREE.Mesh;

 constructor(private scale:number,private onReady:()=>void){
  this.textures=createGroundTextures(256,1,onReady);
  this.terrainMaterial=new THREE.MeshStandardMaterial({vertexColors:true,map:this.textures.map});
  // Contact cue only; the existing landing gear and physics are unchanged.
  const size=64,pixels=new Uint8Array(size*size*4);
  for(let y=0;y<size;y++)for(let x=0;x<size;x++){
   const r=Math.hypot((x+.5)/size*2-1,(y+.5)/size*2-1);
   pixels[(y*size+x)*4+3]=Math.round(255*Math.max(0,1-r)**2);
  }
  this.shadowTexture=new THREE.DataTexture(pixels,size,size,THREE.RGBAFormat);this.shadowTexture.needsUpdate=true;
  const shadowGeometry=new THREE.PlaneGeometry(2.8,2.8);shadowGeometry.rotateX(-Math.PI/2);
  this.shadow=new THREE.Mesh(shadowGeometry,new THREE.MeshBasicMaterial({map:this.shadowTexture,transparent:true,opacity:.6,depthWrite:false,side:THREE.DoubleSide}));
  this.group.add(this.shadow);
  this.group.name='Software continuous world';this.group.scale.setScalar(scale);this.group.add(this.detail);
 }
 private clearDetail(){for(const v of this.vegetation)v.dispose();this.vegetation=[];this.detail.clear();this.detailKey='';}
 private clear(){this.clearDetail();for(const m of [this.terrain,this.campus,this.water])if(m){this.group.remove(m);m.geometry.dispose();}
  if(this.campus)(this.campus.material as THREE.Material).dispose();
  this.terrain=this.campus=this.water=null;this.centerKey='';this.buildings=0;}
 update(settings:EnvironmentSettings|undefined,x:number,z:number,now:number,report?: (s:EnvironmentStats)=>void,altitudeM=0){
  this.group.visible=Boolean(settings?.enabled);
  if(!settings?.enabled)return null;
  const key=[settings.locationId,settings.lat,settings.lng,settings.kind].join('|');
  if(key!==this.profileKey){this.clear();this.profileKey=key;this.profile=createRegionProfile({id:settings.locationId,lat:settings.lat,lng:settings.lng,kind:settings.kind});}
  const profile=this.profile!,center=groundCenter(x,z),centerKey=[center.x,center.z].join(',');
  if(centerKey!==this.centerKey){
   const started=performance.now(),next=buildContinuousTerrain(profile,x,z);
   const terrain=new THREE.Mesh(next.geometry,this.terrainMaterial);terrain.position.set(next.center.x,0,next.center.z);
   if(this.terrain){this.group.remove(this.terrain);this.terrain.geometry.dispose();}
   this.terrain=terrain;this.group.add(terrain);
   if(!this.campus&&profile.campus){const m=completeCampusMesh(profile,this.onReady);this.campus=m.mesh;this.buildings=m.buildings;if(this.campus)this.group.add(this.campus);}
   if(!this.water){const water=continuousWaterGeometry(profile);if(water){this.water=new THREE.Mesh(water,this.waterMaterial);this.group.add(this.water);}}
   this.water?.position.copy(terrain.position);this.centerKey=centerKey;this.rebuilds++;this.lastMs=performance.now()-started;
  }
  const cx=Math.floor((x+CHUNK_SIZE_M/2)/CHUNK_SIZE_M),cz=Math.floor((z+CHUNK_SIZE_M/2)/CHUNK_SIZE_M);
  const detailKey=[cx,cz].join(',');
  if(detailKey!==this.detailKey){
   this.clearDetail();this.detailKey=detailKey;
   // Four surrounding detail areas are built together, not quadrant-by-quadrant.
   for(const dx of [-1,0])for(const dz of [-1,0]){
    const startX=(cx+dx)*CHUNK_SIZE_M,startZ=(cz+dz)*CHUNK_SIZE_M;
    const generate=profile.campus?campusVegetationChunk:regionalVegetationChunk;
    const v=generate(profile,startX,startZ,qualityProfile('Low'),this.materials);this.vegetation.push(v);
    const g=new THREE.Group();g.position.set(startX,0,startZ);if(v.bark)g.add(v.bark);if(v.foliage)g.add(v.foliage);this.detail.add(g);
   }
  }
  const groundM=profile.campus&&campusCoverage(x,z)?terrainHeightAt(profile,x,z):Math.max(WATER_LEVEL_M,terrainHeightAt(profile,x,z));
  if(report&&now-this.lastStats>500){this.lastStats=now;report({chunksLoaded:this.vegetation.length,chunksPending:0,chunksBuilt:this.rebuilds,chunksDisposed:Math.max(0,this.rebuilds-1),trees:this.vegetation.reduce((n,v)=>n+v.trees,0),grassTufts:0,quality:'Low',buildings:this.buildings,lastChunkMs:this.lastMs,originX:0,originZ:0,groundM,geo:localToGeo({lat:settings.lat,lng:settings.lng},x,z),locationLabel:settings.label,weatherLabel:weatherPreset(settings.weatherId).label,profileKind:settings.kind});}
  this.shadow.position.set(x,groundM+(profile.campus?campusPadLift(x,z,true):0)+.015,z);
  this.shadow.scale.setScalar(1+Math.min(3,Math.max(0,altitudeM))*.13);
  (this.shadow.material as THREE.MeshBasicMaterial).opacity=.65*Math.exp(-Math.max(0,altitudeM)/2.5);
  this.shadow.visible=altitudeM<12;
  return (groundM+(profile.campus?campusPadLift(x,z):0))*this.scale;
 }
 dispose(){this.clear();this.shadow.geometry.dispose();(this.shadow.material as THREE.Material).dispose();this.shadowTexture.dispose();this.textures.dispose();this.terrainMaterial.dispose();this.waterMaterial.dispose();this.materials.bark.dispose();this.materials.foliage.dispose();}
}
