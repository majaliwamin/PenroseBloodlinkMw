import * as THREE from 'three';
import {ROTOR_REFERENCE} from './modernParts';

// Original visual airfoil loft: no proprietary blade coordinates or aerodynamic certification.
// Stations: normalized radial coordinate, chord in mm, trailing sweep in mm, thickness ratio.
const stations = [
 [.08,28,0,.22],[.14,37,0,.18],[.22,54,0,.145],[.32,65,1,.125],
 [.43,68,3,.115],[.54,64,6,.105],[.65,57,9,.10],[.75,48,13,.095],
 [.84,39,16,.09],[.91,30,18,.085],[.96,21,17,.08],[.985,11,10,.08],
 [.996,4,3,.08],
] as const;
export const BLADE_ROOT_MM=ROTOR_REFERENCE.diameterMm/2*stations[0][0];
export function helixAngle(pitchMm:number,radiusMm:number) {
 return Math.atan2(pitchMm,2*Math.PI*radiusMm);
}
export function modernBladeGeometry(sceneRotorRadius:number):THREE.BufferGeometry {
 const radius=ROTOR_REFERENCE.diameterMm/2, scale=sceneRotorRadius/ROTOR_REFERENCE.defaultRadiusMm;
 const ring=32, vertices:number[]=[], indices:number[]=[];
 for(const [f,chord,sweep,thickness] of stations){
   const r=f*radius, angle=Math.min(38*Math.PI/180,helixAngle(ROTOR_REFERENCE.pitchMm,r));
   for(let j=0;j<ring;j++){
     const t=2*Math.PI*j/ring,u=(1-Math.cos(t))/2;
     // Smooth foil-like thickness with a rounded leading edge and tapered trailing edge.
     const h=chord*thickness*.5*Math.sin(t)*(1.24-.70*u);
     const z=(u-.42)*chord+sweep;
     const y=h+chord*.025*4*u*(1-u);
     const zz=y*Math.sin(angle)+z*Math.cos(angle);
     const yy=y*Math.cos(angle)-z*Math.sin(angle);
     vertices.push((r-BLADE_ROOT_MM)*scale,yy*scale,zz*scale);
   }
 }
 // Outward winding on each ring, cap root and close the tip at exact nominal radius.
 for(let i=0;i<stations.length-1;i++)for(let j=0;j<ring;j++){
   const a=i*ring+j,b=i*ring+(j+1)%ring,c=a+ring,d=b+ring;
   indices.push(a,c,b,b,c,d);
 }
 const root=vertices.length/3;vertices.push(0,0,0);
 const tip=vertices.length/3;vertices.push((radius-BLADE_ROOT_MM)*scale,0,0);
 const last=(stations.length-1)*ring;
 for(let j=0;j<ring;j++){const n=(j+1)%ring;indices.push(root,j,n,tip,last+n,last+j);}
 const result=new THREE.BufferGeometry();
 result.setAttribute('position',new THREE.Float32BufferAttribute(vertices,3));
 result.setIndex(indices);
 // Ensure positive signed volume, so front-face culling works for the closed mesh.
 let volume=0;
 const a=new THREE.Vector3(),b=new THREE.Vector3(),c=new THREE.Vector3();
 for(let i=0;i<indices.length;i+=3){
   a.fromArray(vertices,indices[i]*3);b.fromArray(vertices,indices[i+1]*3);c.fromArray(vertices,indices[i+2]*3);
   volume+=a.dot(b.cross(c));
 }
 if(volume<0){for(let i=0;i<indices.length;i+=3)[indices[i+1],indices[i+2]]=[indices[i+2],indices[i+1]];result.setIndex(indices);}
 result.computeVertexNormals();result.computeBoundingBox();result.computeBoundingSphere();
 return result;
}
