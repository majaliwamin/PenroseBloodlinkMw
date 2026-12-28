/** One continuous ground surface. Only visual detail streams; the earth never arrives in quadrants. */
import * as THREE from 'three';
import {CHUNK_SEGMENTS,CHUNK_SIZE_M,WATER_LEVEL_M,visualTerrainSample,type RegionProfile} from './terrain';

export const TERRAIN_RECENTER_M=128;
const DETAIL_STEP=CHUNK_SIZE_M/CHUNK_SEGMENTS;
/** Nested spacing without independent tiles/T junctions: a single connected indexed grid. */
export function terrainAxis(center:number):number[]{
 const c=Math.round(center/TERRAIN_RECENTER_M)*TERRAIN_RECENTER_M;
 const offsets=[0];let v=0;
 for(const [end,step] of [[256,DETAIL_STEP],[512,16],[1024,32],[2048,64],[4096,128]]){
  while(v<end){v+=step;offsets.push(v);}
 }
 return [...offsets.slice(1).reverse().map(x=>c-x),...offsets.map(x=>c+x)];
}
export function groundCenter(x:number,z:number){return {x:Math.round(x/TERRAIN_RECENTER_M)*TERRAIN_RECENTER_M,z:Math.round(z/TERRAIN_RECENTER_M)*TERRAIN_RECENTER_M};}
export function buildContinuousTerrain(profile:RegionProfile,x:number,z:number){
 const center=groundCenter(x,z),xs=terrainAxis(center.x),zs=terrainAxis(center.z),nx=xs.length,nz=zs.length;
 const positions=new Float32Array(nx*nz*3),colors=new Float32Array(nx*nz*3),uvs=new Float32Array(nx*nz*2);
 const color=new THREE.Color();
 for(let j=0;j<nz;j++)for(let i=0;i<nx;i++){
  const wx=xs[i],wz=zs[j],k=j*nx+i,sample=visualTerrainSample(profile,wx,wz);
  positions[k*3]=wx-center.x;positions[k*3+1]=sample.heightM;positions[k*3+2]=wz-center.z;
  color.setRGB(...sample.color,THREE.SRGBColorSpace);colors.set([color.r,color.g,color.b],k*3);
  // World-anchored UVs survive recentering; 2m photographic material scale.
  uvs[k*2]=wx/2;uvs[k*2+1]=wz/2;
 }
 const index=new Uint32Array((nx-1)*(nz-1)*6);let at=0;
 for(let j=0;j<nz-1;j++)for(let i=0;i<nx-1;i++){const a=j*nx+i,b=a+1,c=a+nx,d=c+1;index.set([a,c,b,b,c,d],at);at+=6;}
 const geometry=new THREE.BufferGeometry();
 geometry.setAttribute('position',new THREE.BufferAttribute(positions,3));geometry.setAttribute('color',new THREE.BufferAttribute(colors,3));geometry.setAttribute('uv',new THREE.BufferAttribute(uvs,2));
 geometry.setIndex(new THREE.BufferAttribute(index,1));geometry.computeVertexNormals();geometry.computeBoundingSphere();
 return {geometry,center,vertexCount:nx*nz};
}
/** Water is one connected horizontal surface. Depth testing against the land
 * removes it from dry areas. Never flood mapped campus DEM depressions. */
export function continuousWaterGeometry(profile:RegionProfile){
 if(profile.campus)return null;
 const geometry=new THREE.PlaneGeometry(8192,8192);geometry.rotateX(-Math.PI/2);geometry.translate(0,WATER_LEVEL_M,0);return geometry;
}
