import * as THREE from 'three';
/** Seamless low-contrast concrete grit, with a white reserved texel for mesh
 * faces which are not paved. The photo is locally bundled and decoded once. */
export const PAVING_TEXTURE_EDGE=256;
export const UNTEXTURED_UV=[.5/PAVING_TEXTURE_EDGE,1-.5/PAVING_TEXTURE_EDGE] as const;
export function pavingTexture(onReady?:()=>void){
 const edge=PAVING_TEXTURE_EDGE,bytes=new Uint8Array(edge*edge*4);
 for(let i=0;i<edge*edge;i++){let n=Math.imul(i+1,0x9e3779b1);n^=n>>>16;const v=215+(n>>>0)%29;bytes.set([v,v,v,255],i*4);}
 const reserve=()=>{for(const y of [0,1,edge-1,edge-2])for(const x of [0,1,edge-1,edge-2])bytes.set([255,255,255,255],(y*edge+x)*4);};reserve();
 const texture=new THREE.DataTexture(bytes,edge,edge,THREE.RGBAFormat);
 texture.colorSpace=THREE.SRGBColorSpace;texture.wrapS=texture.wrapT=THREE.RepeatWrapping;texture.magFilter=THREE.LinearFilter;texture.minFilter=THREE.LinearMipmapLinearFilter;texture.generateMipmaps=true;texture.anisotropy=4;texture.needsUpdate=true;
 let disposed=false;texture.addEventListener('dispose',()=>{disposed=true;});
 if(typeof Image!=='undefined'&&typeof document!=='undefined'){
   const photo=new Image();photo.onload=()=>{if(disposed)return;try{const canvas=document.createElement('canvas');canvas.width=edge;canvas.height=edge;const ctx=canvas.getContext('2d');if(!ctx)return;ctx.drawImage(photo,0,0,edge,edge);bytes.set(ctx.getImageData(0,0,edge,edge).data);reserve();texture.needsUpdate=true;onReady?.();}catch{/* Seamless fallback remains. */}};photo.src='/terrain/concrete-detail.jpg';
 }
 return texture;
}
