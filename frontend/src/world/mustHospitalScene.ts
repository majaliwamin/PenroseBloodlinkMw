/**
 * Reference-informed (NOT survey-accurate) low-draw-call MUST Teaching Hospital.
 * Based on the teaching-hospital photograph in MUST's 2022/23 prospectus:
 * three-storey pink/red-brick and cream courtyard elevations, regular tall
 * windows, white trims/arcades and a flat parapet roof.
 *
 * The unseen back elevations, actual footprint, alignment, windows and site
 * access have NOT been independently verified; no roof helipad is invented.
 * This training illustration is never a basis for real-world navigation.
 */
import * as THREE from 'three';
import { MUST_VISUAL_BUILDING, MUST_PRACTICE_LANDING } from './mustHospital';

type SiteScene = {
  group: THREE.Group;
  building: THREE.Group;
  landing: THREE.Group;
  dispose: () => void;
};

function facadeTexture(columns: number, type: 'courtyard' | 'exterior'): THREE.CanvasTexture {
  const floorH = 120;
  const width = columns * 72;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = floorH * 3;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = '#c87c64';
    ctx.fillRect(0, 0, width, canvas.height);
    for (let row = 0; row < 3; row++) {
      const top = row * floorH;
      ctx.fillStyle = '#eee9dc';
      ctx.fillRect(0, top, width, 9);
      ctx.fillRect(0, top + floorH - 12, width, 9);
      for (let col = 0; col < columns; col++) {
        const x = col * 72 + 15;
        ctx.fillStyle = '#f3eee4';
        ctx.fillRect(x - 7, top + 11, 53, 93);
        const arcade = row === 2 && type === 'courtyard';
        ctx.fillStyle = arcade ? '#473f37' : '#426073';
        ctx.fillRect(x + 1, top + (arcade ? 44 : 24), 37, arcade ? 60 : 67);
        if (arcade) {
          ctx.beginPath();
          ctx.arc(x + 19.5, top + 44, 18.5, Math.PI, 0);
          ctx.fill();
          ctx.strokeStyle = '#eae5d8';
          ctx.lineWidth = 6;
          ctx.stroke();
        } else {
          ctx.fillStyle = '#9db8c0';
          ctx.fillRect(x + 2, top + 27, 3, 55);
          ctx.fillStyle = '#d8d9d3';
          ctx.fillRect(x + 18, top + 24, 3, 67);
          ctx.fillRect(x, top + 55, 40, 4);
        }
      }
    }
    ctx.fillStyle = '#f4eee4';
    ctx.fillRect(0, 0, width, 9);
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 2;
  return texture;
}

export function createMustHospitalScene(): SiteScene {
  const group = new THREE.Group();
  group.name = 'MUST Teaching Hospital — provisional training reconstruction';
  const building = new THREE.Group();
  building.name = 'Courtyard hospital building: layout unverified';
  group.add(building);
  const landing = new THREE.Group();
  landing.name = 'Virtual training landing target, NOT approved real landing zone';
  group.add(landing);

  const brick = new THREE.MeshStandardMaterial({ color: 0xc37e68, roughness: 0.93 });
  const trim = new THREE.MeshStandardMaterial({ color: 0xf1ece1, roughness: 0.86 });
  const roof = new THREE.MeshStandardMaterial({ color: 0xc4c7c1, roughness: 0.91 });
  const courtyardMat = new THREE.MeshStandardMaterial({ color: 0x83a65d, roughness: 1 });
  const paving = new THREE.MeshStandardMaterial({ color: 0xaeb3a9, roughness: 0.97 });
  const targetMat = new THREE.MeshBasicMaterial({ color: 0x0b756d, side: THREE.DoubleSide });
  const targetRingMat = new THREE.MeshBasicMaterial({ color: 0xffffff, side: THREE.DoubleSide });
  const mapped: THREE.Texture[] = [];

  const courtyard = facadeTexture(10, 'courtyard');
  const side = facadeTexture(6, 'courtyard');
  const outside = facadeTexture(10, 'exterior');
  mapped.push(courtyard, side, outside);
  const courtyardFacade = new THREE.MeshStandardMaterial({ map: courtyard, roughness: 0.9, side: THREE.DoubleSide });
  const sideFacade = new THREE.MeshStandardMaterial({ map: side, roughness: 0.9, side: THREE.DoubleSide });
  const outsideFacade = new THREE.MeshStandardMaterial({ map: outside, roughness: 0.9, side: THREE.DoubleSide });

  // +Z is south, +X is east. Three wings define the courtyard seen in MUST's
  // official photograph. Exact dimensions and azimuth remain illustrative.
  function wing(x: number, z: number, width: number, depth: number, facade: THREE.Material, face: 'south' | 'east' | 'west') {
    const height = 14.4;
    const mass = new THREE.Mesh(new THREE.BoxGeometry(width, height, depth), brick);
    mass.position.set(x, height / 2, z);
    building.add(mass);
    const roofSlab = new THREE.Mesh(new THREE.BoxGeometry(width + 0.8, 0.4, depth + 0.8), roof);
    roofSlab.position.set(x, height + 0.05, z);
    building.add(roofSlab);
    const cap = new THREE.Mesh(new THREE.BoxGeometry(width + 1, 1.0, depth + 1), trim);
    cap.position.set(x, height + 0.5, z);
    building.add(cap);
    const roofTop = new THREE.Mesh(new THREE.BoxGeometry(width - 0.5, 0.12, depth - 0.5), roof);
    roofTop.position.set(x, height + 1.04, z);
    building.add(roofTop);
    const front = new THREE.Mesh(new THREE.PlaneGeometry(face === 'south' ? width - 0.3 : depth - 0.3, height - 0.3), facade);
    front.position.set(
      x + (face === 'east' ? width / 2 + 0.03 : face === 'west' ? -width / 2 - 0.03 : 0),
      height / 2,
      z + (face === 'south' ? depth / 2 + 0.03 : 0),
    );
    if (face === 'east') front.rotation.y = Math.PI / 2;
    if (face === 'west') front.rotation.y = -Math.PI / 2;
    building.add(front);
  }

  const originZ = MUST_VISUAL_BUILDING.z;
  wing(0, originZ - 14, 76, 13, courtyardFacade, 'south');
  wing(-32, originZ + 4, 12, 40, sideFacade, 'east');
  wing(32, originZ + 4, 12, 40, sideFacade, 'west');
  // A modest exterior front surface; do not claim rear facade as surveyed.
  const back = new THREE.Mesh(new THREE.PlaneGeometry(75.6, 14.1), outsideFacade);
  back.position.set(0, 7.2, originZ - 20.56);
  back.rotation.y = Math.PI;
  building.add(back);

  const grass = new THREE.Mesh(new THREE.PlaneGeometry(51, 34), courtyardMat);
  grass.rotation.x = -Math.PI / 2;
  grass.position.set(0, 0.09, originZ + 3);
  building.add(grass);
  const walk = new THREE.Mesh(new THREE.PlaneGeometry(5, 47), paving);
  walk.rotation.x = -Math.PI / 2;
  walk.position.set(0, 0.13, originZ + 18);
  building.add(walk);

  // Practice target is an explicitly fictional ground-level overlay, not a
  // surveyed or approved real-world landing installation.
  const pad = new THREE.Mesh(new THREE.CircleGeometry(MUST_PRACTICE_LANDING.radiusM, 48), targetMat);
  pad.rotation.x = -Math.PI / 2;
  pad.position.set(MUST_PRACTICE_LANDING.x, 0.18, MUST_PRACTICE_LANDING.z);
  landing.add(pad);
  const ring = new THREE.Mesh(new THREE.RingGeometry(MUST_PRACTICE_LANDING.radiusM - 1.5, MUST_PRACTICE_LANDING.radiusM - 0.6, 48), targetRingMat);
  ring.rotation.x = -Math.PI / 2;
  ring.position.set(MUST_PRACTICE_LANDING.x, 0.2, MUST_PRACTICE_LANDING.z);
  landing.add(ring);

  return {
    group, building, landing,
    dispose() {
      group.traverse((o) => {
        if (o instanceof THREE.Mesh) o.geometry.dispose();
      });
      for (const material of [brick, trim, roof, courtyardMat, paving, targetMat, targetRingMat, courtyardFacade, sideFacade, outsideFacade]) material.dispose();
      for (const texture of mapped) texture.dispose();
      group.clear();
    },
  };
}
