/**
 * Photographic albedo and procedural PBR ground textures for the Bloodlink natural environment.
 *
 * Deterministic procedural fallback plus locally bundled CC0 photographic albedo.
 * Albedo, tangent-space normal and
 * roughness are shared by every streamed terrain chunk. The colour map is
 * multiplied with the existing region vertex colours, so geographic land-cover
 * tints remain unchanged.
 */
import * as THREE from 'three';

export interface GroundTextures {
  size: number;
  map: THREE.DataTexture;
  normalMap: THREE.DataTexture;
  roughnessMap: THREE.DataTexture;
  dispose(): void;
}

function hash(ix: number, iy: number, seed: number): number {
  let h = Math.imul(ix | 0, 374761393) ^ Math.imul(iy | 0, 668265263) ^ Math.imul(seed | 0, 1442695041);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}

function tileNoise(x: number, y: number, period: number, seed: number): number {
  const wrappedX = ((x % period) + period) % period;
  const wrappedY = ((y % period) + period) % period;
  const x0 = Math.floor(wrappedX), y0 = Math.floor(wrappedY);
  const x1 = (x0 + 1) % period, y1 = (y0 + 1) % period;
  const fx = wrappedX - x0, fy = wrappedY - y0;
  const sx = fx * fx * (3 - 2 * fx), sy = fy * fy * (3 - 2 * fy);
  const a = hash(x0, y0, seed), b = hash(x1, y0, seed);
  const c = hash(x0, y1, seed), d = hash(x1, y1, seed);
  return (a + (b - a) * sx) * (1 - sy) + (c + (d - c) * sx) * sy;
}

function tileFbm(u: number, v: number, basePeriod: number, seed: number): number {
  let sum = 0, amp = 0.5, norm = 0, period = basePeriod;
  for (let octave = 0; octave < 4; octave += 1) {
    sum += amp * tileNoise(u * period, v * period, period, seed + octave * 31);
    norm += amp;
    amp *= 0.5;
    period *= 2;
  }
  return sum / norm;
}

function clamp01(v: number): number { return v < 0 ? 0 : v > 1 ? 1 : v; }

/**
 * @param size Power-of-two texture edge (64, 128, 256 or 512).
 * @param anisotropy Hardware anisotropic filtering requested by quality profile.
 */
export function createGroundTextures(size: number, anisotropy = 4, onReady?:()=>void): GroundTextures {
  const edge = Math.max(32, Math.min(1024, size));
  const height = new Float32Array(edge * edge);
  const moisture = new Float32Array(edge * edge);
  const albedo = new Uint8Array(edge * edge * 4);
  const normal = new Uint8Array(edge * edge * 4);
  const roughness = new Uint8Array(edge * edge * 4);

  for (let y = 0; y < edge; y += 1) {
    const v = y / edge;
    for (let x = 0; x < edge; x += 1) {
      const u = x / edge;
      const broad = tileFbm(u, v, 4, 137);
      const medium = tileFbm(u, v, 12, 251);
      const fine = tileFbm(u, v, 32, 409);
      const grain = hash(x, y, 733);
      // Clumped soil, grass patches and embedded gravel: seamless across tile edges.
      const h = clamp01(0.5 * broad + 0.32 * medium + 0.14 * fine + 0.04 * grain);
      const damp = clamp01(tileFbm(u, v, 6, 911) * 0.75 + medium * 0.25);
      const idx = y * edge + x;
      height[idx] = h;
      moisture[idx] = damp;

      // High-frequency laterite grit, dry grass litter and damp loam modulation.
      // Kept near white so existing geographic vertex colours stay accurate.
      const grass = clamp01((h - 0.46) * 3.0) * (1 - damp * 0.45);
      const gravel = grain > 0.955 ? (grain - 0.955) * 14 : 0;
      let r = 232 + (h - 0.5) * 34 - damp * 14;
      let g = 230 + (h - 0.5) * 30 + grass * 8 - damp * 10;
      let b = 224 + (h - 0.5) * 26 - grass * 7 - damp * 8;
      r = r * (1 - grass * 0.18) + (222 + fine * 24) * grass * 0.18;
      g = g * (1 - grass * 0.18) + (238 + fine * 20) * grass * 0.18;
      b = b * (1 - grass * 0.18) + (210 + fine * 18) * grass * 0.18;
      r += gravel * 18; g += gravel * 16; b += gravel * 14;
      const speckle = (grain - 0.5) * 14;
      const o = idx * 4;
      albedo[o] = Math.max(0, Math.min(255, Math.round(r + speckle)));
      albedo[o + 1] = Math.max(0, Math.min(255, Math.round(g + speckle)));
      albedo[o + 2] = Math.max(0, Math.min(255, Math.round(b + speckle * 0.8)));
      albedo[o + 3] = 255;
      const rough = clamp01(0.95 - damp * 0.22 - gravel * 0.12 + (grain - 0.5) * 0.05);
      roughness[o] = roughness[o + 1] = roughness[o + 2] = Math.round(rough * 255);
      roughness[o + 3] = 255;
    }
  }

  // Sobel gradient of the wrapped height field gives seamless micro-relief.
  const strength = 2.4;
  for (let y = 0; y < edge; y += 1) {
    const ym = (y - 1 + edge) % edge, yp = (y + 1) % edge;
    for (let x = 0; x < edge; x += 1) {
      const xm = (x - 1 + edge) % edge, xp = (x + 1) % edge;
      const dx = (height[y * edge + xp] - height[y * edge + xm]) * strength;
      const dy = (height[yp * edge + x] - height[ym * edge + x]) * strength;
      const inv = 1 / Math.hypot(dx, dy, 1);
      const o = (y * edge + x) * 4;
      normal[o] = Math.round((-dx * inv * 0.5 + 0.5) * 255);
      normal[o + 1] = Math.round((-dy * inv * 0.5 + 0.5) * 255);
      normal[o + 2] = Math.round((inv * 0.5 + 0.5) * 255);
      normal[o + 3] = 255;
    }
  }

  const map = new THREE.DataTexture(albedo, edge, edge, THREE.RGBAFormat);
  map.colorSpace = THREE.SRGBColorSpace;
  const normalMap = new THREE.DataTexture(normal, edge, edge, THREE.RGBAFormat);
  const roughnessMap = new THREE.DataTexture(roughness, edge, edge, THREE.RGBAFormat);
  for (const tex of [map, normalMap, roughnessMap]) {
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
    tex.magFilter = THREE.LinearFilter;
    tex.minFilter = THREE.LinearMipmapLinearFilter;
    tex.generateMipmaps = true;
    tex.anisotropy = anisotropy;
    tex.needsUpdate = true;
  }
  let disposed=false;
  // Atomically replace the entire material image once decoded; never replace
  // individual ground tiles. The procedural fallback covers the whole mesh.
  if(typeof Image!=='undefined'&&typeof document!=='undefined'){
    const photo=new Image();
    photo.onload=()=>{
      if(disposed)return;
      try{
        const canvas=document.createElement('canvas');canvas.width=edge;canvas.height=edge;
        const ctx=canvas.getContext('2d');if(!ctx)return;
        ctx.drawImage(photo,0,0,edge,edge);
        albedo.set(ctx.getImageData(0,0,edge,edge).data);
        map.needsUpdate=true;onReady?.();
      }catch{/* Keep the complete procedural texture if decoding is unavailable. */}
    };
    photo.src='/terrain/sparse-grass-detail.jpg';
  }
  return {
    size: edge, map, normalMap, roughnessMap,
    dispose() { disposed=true;map.dispose(); normalMap.dispose(); roughnessMap.dispose(); },
  };
}
