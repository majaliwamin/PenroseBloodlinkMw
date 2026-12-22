import * as THREE from 'three';

/** Two downward light pools, evaluated on the receiving surface itself.
 * Scene coordinates are shared with the rebased aircraft; no decal floats over hills.
 * This is a visual illumination approximation, not a ray-traced reflection. */
export function groundLightProfile(heightM:number) {
  const h=Math.max(0,heightM);
  const radiusM=1.65+.18*h;
  return {radiusM, strength:Math.max(0,1-h/8)**3*(1.65/radiusM)**2};
}

export class GroundLights {
  readonly left={value:new THREE.Vector4()};
  readonly right={value:new THREE.Vector4()};
  readonly unit={value:1};
  readonly gain={value:1};
  readonly greenPhase={value:0};
  constructor(unitsPerMeter:number){this.unit.value=unitsPerMeter;}
  attach(material:THREE.MeshStandardMaterial){
    material.onBeforeCompile=shader=>{
      Object.assign(shader.uniforms,{poolLeft:this.left,poolRight:this.right,poolUnit:this.unit,poolGain:this.gain,poolGreenPhase:this.greenPhase});
      shader.vertexShader=shader.vertexShader.replace('#include <common>','#include <common>\nvarying vec3 poolWorld;')
        .replace('#include <project_vertex>','#include <project_vertex>\npoolWorld=(modelMatrix*vec4(transformed,1.0)).xyz;');
      shader.fragmentShader=shader.fragmentShader.replace('#include <common>',`#include <common>
        varying vec3 poolWorld;
        uniform vec4 poolLeft, poolRight;
        uniform float poolUnit,poolGain,poolGreenPhase;
        float pool(vec4 lamp) {
          if(lamp.w<=0.0) return 0.0;
          vec3 delta=(lamp.xyz-poolWorld)/poolUnit;
          if(delta.y<0.0) return 0.0;
          float h=delta.y, radius=1.65+.18*h;
          float fade=clamp(1.0-h/8.0,0.0,1.0);
          float radial=length(delta.xz)/radius;
          return lamp.w*fade*fade*fade*pow(1.65/radius,2.0)*exp(-2.4*radial*radial)*poolGain;
        }`).replace('#include <opaque_fragment>',`
          vec3 poolColor=mix(vec3(1.0,.025,.015),vec3(.015,1.0,.075),poolGreenPhase);
          outgoingLight += poolColor*pool(poolLeft) + poolColor*pool(poolRight);
          #include <opaque_fragment>`);
    };
    material.customProgramCacheKey=()=> 'bloodlink-ground-pools-v4';
    material.needsUpdate=true;
  }
  update(left:THREE.Vector3,right:THREE.Vector3,red:number,green:number,night:boolean,greenFlash=false){
    this.left.value.set(left.x,left.y,left.z,red);
    this.right.value.set(right.x,right.y,right.z,green);
    this.gain.value=night?5.6:1.15;
    this.greenPhase.value=greenFlash?1:0;
  }
}
