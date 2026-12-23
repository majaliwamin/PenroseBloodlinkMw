/**
 * Penrose BloodlinkMw three.js model for the Garage workbench and Virtual Flight control.
 *
 * The layout preserves the existing Garage concept model (six radial rotor
 * assemblies at the same scene positions, a two-skid landing gear, a lower
 * medical carrier with two front-facing doors drawers and a top display), but
 * rebuilds every assembly with layered, named, physically based geometry.
 * Scene units are arbitrary visual units, not fabrication dimensions.
 */
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { PARTS, clamp, type Assembly, type PartId } from './model';
import {modernBladeGeometry,BLADE_ROOT_MM} from './modernBlade';
import {ARM_VISUAL,PROPULSION} from './propulsionStudy';
import {ROTOR_REFERENCE} from './modernParts';
import {visualDefault,type VisualEdits,type VisualComponent} from './visualEdits';
import {AVIATION_LIGHT_COLORS,pointLightGain,type EvaluatedAviationLights} from '../world/aviationLights';

import {ROTOR_RADIUS,GROUND_Y,closedAccess,type ViewMode,type CompartmentDisplay,type ServiceAccess} from './droneModelTypes';
export {ROTOR_RADIUS,GROUND_Y,closedAccess,VIEW_MODE_LABEL,type ViewMode,type CompartmentDisplay,type ServiceAccess} from './droneModelTypes';

const DEG = Math.PI / 180;
const BODY_A = 1.10;                       // octagonal housing apothem (flats across X)
const BODY_Z = 0.74;                       // depth scale of the octagonal housing
const BODY_R = BODY_A / Math.cos(22.5 * DEG);
const ARM_Y = 0.18;
const CARRIER_Y = -0.62;
const CARRIER_TOP = -0.12;
const CARRIER_BOTTOM = -1.12;
const DRAWER_TRAVEL = 1.30;
/** Lifting distance shared by the removable arm covers and their mounted ESC modules. */
const ARM_COVER_LIFT = 0.27;

interface Preset {
  p: THREE.MeshStandardMaterialParameters;
  shell?: boolean; tint?: boolean; maint?: boolean; side?: boolean;
}

const PRESETS: Record<string, Preset> = {
  // Structure: powder-coated metal, brushed aluminium, composite, carbon
  carbon: { p: { color: 0x262b31, roughness: 0.62, metalness: 0.24 }, tint: true },
  carbonAero: { p: { color: 0x2b3138, roughness: 0.56, metalness: 0.28, side: THREE.DoubleSide }, tint: true },
  composite: { p: { color: 0xc7d1dc, roughness: 0.56, metalness: 0.1, side: THREE.DoubleSide }, shell: true, tint: true },
  compositeTrim: { p: { color: 0x8f9bab, roughness: 0.5, metalness: 0.3 }, tint: true },
  frameMetal: { p: { color: 0x2c333d, roughness: 0.52, metalness: 0.55 } },
  aluminium: { p: { color: 0xb6bec7, roughness: 0.34, metalness: 0.92 }, tint: true },
  aluDark: { p: { color: 0x6f7884, roughness: 0.4, metalness: 0.85 } },
  steel: { p: { color: 0x9aa1aa, roughness: 0.28, metalness: 0.95 } },
  brass: { p: { color: 0xb08d3f, roughness: 0.36, metalness: 0.9 } },
  copper: { p: { color: 0xb87333, roughness: 0.32, metalness: 1 } },
  gold: { p: { color: 0xd4a736, roughness: 0.3, metalness: 1 } },
  // Polymer, rubber, seals
  polymer: { p: { color: 0xd6dbe1, roughness: 0.68, metalness: 0.02 }, tint: true },
  polymerDark: { p: { color: 0x2e343c, roughness: 0.7, metalness: 0.05 } },
  rubber: { p: { color: 0x14161a, roughness: 0.95, metalness: 0 } },
  seal: { p: { color: 0x1a1c20, roughness: 0.9, metalness: 0 } },
  cableChannel: { p: { color: 0x1d2025, roughness: 0.8, metalness: 0.05 }, shell:true },
  serviceCover: { p: {color:0x303b4a,roughness:.48,metalness:.38,side:THREE.DoubleSide},shell:true,maint:true },
  sealedHousing: { p: {color:0xc7d1dc,roughness:.48,metalness:.18,side:THREE.DoubleSide},shell:true,maint:true },
  feetPad: { p: { color: 0x17191c, roughness: 0.95, metalness: 0 }, maint: true },
  // Electronics
  pcbGreen: { p: { color: 0x15552f, roughness: 0.45, metalness: 0.15 } },
  pcbDark: { p: { color: 0x16232e, roughness: 0.5, metalness: 0.2 } },
  chip: { p: { color: 0x101316, roughness: 0.42, metalness: 0.25 } },
  silverCan: { p: { color: 0xc3c8cf, roughness: 0.25, metalness: 0.9 } },
  glass: { p: { color: 0x0e2233, roughness: 0.06, metalness: 0.7 } },
  ledGreen: { p: { color: 0x143526, roughness: 0.4, emissive: 0x2fd67f, emissiveIntensity: 0.9 } },
  ledBlue: { p: { color: 0x102a44, roughness: 0.4, emissive: 0x3d8bfd, emissiveIntensity: 0.9 } },
  // Power
  batteryEnclosure: { p: { color: 0x3a4149, roughness: 0.6, metalness: 0.2 },shell:true },
  batteryPack: { p: { color: 0x2f4a6b, roughness: 0.55, metalness: 0.1 }, maint: true, tint: true },
  batteryCell: { p: { color: 0x8a949f, roughness: 0.4, metalness: 0.7 } },
  bmsBoard: { p: { color: 0x1b5a37, roughness: 0.45, metalness: 0.15 }, maint: true },
  connectorYellow: { p: { color: 0xe0b020, roughness: 0.5, metalness: 0.05 } },
  wireRed: { p: { color: 0xb02a2a, roughness: 0.55, metalness: 0.05 } },
  wireBlack: { p: { color: 0x16181b, roughness: 0.6, metalness: 0.05 } },
  wireYellow: { p: { color: 0xd8a52a, roughness: 0.55, metalness: 0.05 } },
  wireWhite: { p: { color: 0xd9dde2, roughness: 0.55, metalness: 0.05 } },
  wireGrey: { p: { color: 0x7d858f, roughness: 0.55, metalness: 0.05 } },
  red: { p: { color: 0xb4232b, roughness: 0.45, metalness: 0.15 } },
  // Propulsion
  motorCan: { p: { color: 0x333a44, roughness: 0.42, metalness: 0.7 }, tint: true },
  motorBell: { p: { color: 0x1c1f24, roughness: 0.35, metalness: 0.8 }, tint: true },
  propBlade: { p: { color: 0x24282e, roughness: 0.57, metalness: 0.08 }, maint: true, tint: true },
  propHub: { p: { color: 0xaab2bc, roughness: 0.3, metalness: 0.9 }, maint: true, tint: true },
  propTip: { p: { color: 0xd7dde3, roughness: 0.45, metalness: 0.05 } },
  escBoard: { p: { color: 0x1c2c3c, roughness: 0.5, metalness: 0.2 }, maint: true, tint: true },
  heatsink: { p: { color: 0xaeb6bf, roughness: 0.35, metalness: 0.9 } },
  // Medical cargo
  medicalLiner: { p: { color: 0xeef2f6, roughness: 0.38, metalness: 0.02 }, tint: true },
  insulation: { p: { color: 0xe6d9b4, roughness: 0.92, metalness: 0 } },
  c1Accent: { p: { color: 0x1d52c4, roughness: 0.5, metalness: 0.1 } },
  c2Accent: { p: { color: 0xe3a33e, roughness: 0.5, metalness: 0.1 } },
  containerShell: { p: { color: 0xf2f5f8, roughness: 0.4, metalness: 0.03 }, tint: true, maint: true, shell:true },
  containerLid: { p: { color: 0xdfe5ec, roughness: 0.45, metalness: 0.05 }, tint: true, maint: true, shell:true },
  agitationUnit: { p: { color: 0x6f5bc4, roughness: 0.5, metalness: 0.2 } },
  probeSteel: { p: { color: 0xc2c8cf, roughness: 0.25, metalness: 0.95 }, maint: true },
  sensorPod: { p: { color: 0x262b32, roughness: 0.6, metalness: 0.15 }, maint: true },
  lens: { p: { color: 0x0b1c2c, roughness: 0.05, metalness: 0.6 } },
};

/** Radial explode vectors for the six rotor stations, matching the previous Garage exploded view. */
const SUB_EXPLODE: Record<'arms' | 'motors' | 'propellers' | 'esc', { radial: number; y: number }> = {
  arms: { radial: 0.55, y: 0 },
  motors: { radial: 0.62, y: 0.34 },
  propellers: { radial: 0.62, y: 0.94 },
  esc: { radial: 0.6, y: 0.46 },
};
const GROUP_EXPLODE: Partial<Record<PartId, [number, number, number]>> = {
  frame: [0, 1.15, 0],
  battery: [-0.15, 0.62, 0],
  controller: [0, 0.92, 0],
  navigation: [0, 1.85, 0],
  landing: [0, -0.66, 0],
  carrier: [0, -0.6, 0],
  sensors: [0, 0.22, 0.55],
};
const SUB_PART_IDS: readonly PartId[] = ['arms', 'motors', 'propellers', 'esc'];

export interface DroneHandle {
  root: THREE.Group;
  object: THREE.Object3D;
  partGroups: Record<PartId, THREE.Group>;
  rotorUnits: THREE.Group[];
  cameraLenses: readonly THREE.Object3D[];
  setFlightLights(state:EvaluatedAviationLights & {night?:boolean}):void;
  components: readonly VisualComponent[];
  connections: readonly {id:string;from:THREE.Object3D;to:THREE.Object3D;mesh:THREE.Mesh}[];
  setVisualEdits(edits:VisualEdits):void;
  configure(update:()=>void):void;
  detailTarget(id:string):THREE.Object3D | null;
  setParts(parts: Assembly | undefined): void;
  setVisibility(hidden: readonly PartId[], isolate: PartId | null): void;
  setExplode(e: number): void;
  setWireframe(on: boolean): void;
  setViewMode(mode: ViewMode, section: number): void;
  setAccess(target:ServiceAccess):void;
  isServiceClosed():boolean;
  setDrawers(target: { C1: boolean; C2: boolean }): void;
  setCompartmentDisplay(code: 'C1' | 'C2', value: CompartmentDisplay): void;
  setDisplayLines(lines: string[]): void;
  update(dt: number): boolean;
  spinRotors(rpms: readonly number[], dirs: readonly number[], dt: number): void;
  partTarget(part: PartId): THREE.Object3D | null;
  dispose(): void;
}

export function buildDrone(): DroneHandle {
  const geos = new Map<string, THREE.BufferGeometry>();
  const allMats = new Set<THREE.MeshStandardMaterial | THREE.MeshBasicMaterial>();
  const partMats = new Map<PartId, Set<THREE.MeshStandardMaterial>>();
  const shellMats = new Set<THREE.MeshStandardMaterial>();
  const maintMats = new Set<THREE.MeshStandardMaterial>();
  const textures = new Set<THREE.Texture>();
  const tagged = new Map<PartId, Set<THREE.Object3D>>();
  for (const p of PARTS) { partMats.set(p.id, new Set()); tagged.set(p.id, new Set()); }

  const root = new THREE.Group();
  root.name = 'DRONE';
  const partsRoot = new THREE.Group();
  partsRoot.name = 'Assemblies';
  root.add(partsRoot);

  const partGroups = {} as Record<PartId, THREE.Group>;
  for (const p of PARTS) {
    const g = new THREE.Group();
    g.name = p.name;
    partGroups[p.id] = g;
  }
  for (const p of PARTS) {
    if (!['rbc', 'platelets', 'agitation'].includes(p.id)) partsRoot.add(partGroups[p.id]);
    tagged.get(p.id)!.add(partGroups[p.id]);
  }

  // ---------- cached geometry ----------
  const rboxGeo = (w: number, h: number, d: number, r = 0.03) => {
    const rr = Math.min(r, w * 0.45, h * 0.45, d * 0.45);
    const key = `rb:${w}:${h}:${d}:${rr}`;
    let g = geos.get(key);
    if (!g) { g = new RoundedBoxGeometry(w, h, d, 2, rr); geos.set(key, g); }
    return g;
  };
  const cylGeo = (rt: number, rb: number, h: number, seg = 20, open = false, thetaStart = 0) => {
    const key = `cy:${rt}:${rb}:${h}:${seg}:${open ? 1 : 0}:${thetaStart}`;
    let g = geos.get(key);
    if (!g) { g = new THREE.CylinderGeometry(rt, rb, h, seg, 1, open, thetaStart); geos.set(key, g); }
    return g;
  };
  const tubeGeo = (radius: number, curve: THREE.Curve<THREE.Vector3>, seg = 24, radial = 7) => {
    return new THREE.TubeGeometry(curve, seg, radius, radial, false);
  };
  const sphereGeo = (r: number, w = 12, h = 10) => {
    const key = `sp:${r}:${w}:${h}`;
    let g = geos.get(key);
    if (!g) { g = new THREE.SphereGeometry(r, w, h); geos.set(key, g); }
    return g;
  };

  // ---------- materials ----------
  const mat = (part: PartId, key: string): THREE.MeshStandardMaterial => {
    const cacheKey = `${part}|${key}`;
    const existing = allMatsLookup.get(cacheKey);
    if (existing) return existing;
    const preset = PRESETS[key];
    const m = new THREE.MeshStandardMaterial({ ...preset.p });
    if (preset.shell || preset.side) m.side = THREE.DoubleSide;
    m.name = `${part}:${key}`;
    m.userData = {
      baseColor: m.color.getHex(),
      baseEmissive: m.emissive.getHex(),
      baseEmissiveIntensity: m.emissiveIntensity,
      tintable: !!preset.tint,
    };
    allMats.add(m);
    partMats.get(part)!.add(m);
    if (preset.shell) shellMats.add(m);
    if (preset.maint) maintMats.add(m);
    allMatsLookup.set(cacheKey, m);
    return m;
  };
  const allMatsLookup = new Map<string, THREE.MeshStandardMaterial>();

  const canvasTexture = (w: number, h: number, draw: (ctx: CanvasRenderingContext2D) => void) => {
    const canvas = typeof document === 'undefined' ? ({width:w,height:h,getContext:()=>null} as unknown as HTMLCanvasElement) : document.createElement('canvas');
    canvas.width = w; canvas.height = h;
    const ctx = canvas.getContext('2d');
    if (ctx) draw(ctx);
    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = 16;
    tex.minFilter = THREE.LinearMipmapLinearFilter;
    tex.magFilter = THREE.LinearFilter;
    tex.generateMipmaps = true;
    textures.add(tex);
    return { canvas, ctx, tex };
  };
  const decalMaterial = (tex: THREE.Texture) => {
    const m = new THREE.MeshBasicMaterial({ map: tex, transparent: true, toneMapped: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2, depthWrite: false, alphaTest: 0.04 });
    allMats.add(m);
    return m;
  };
  const screenMaterial = (tex: THREE.Texture) => {
    const m = new THREE.MeshStandardMaterial({ map: tex, emissive: 0xffffff, emissiveMap: tex, emissiveIntensity: 1.0, roughness: 0.22, metalness: 0.1, toneMapped: false });
    allMats.add(m);
    return m;
  };

  // ---------- mesh helpers ----------
  const add = (
    parent: THREE.Object3D, part: PartId, geo: THREE.BufferGeometry, material: THREE.Material,
    x = 0, y = 0, z = 0, rot?: { x?: number; y?: number; z?: number; order?: THREE.EulerOrder }, name?: string,
  ) => {
    const mesh = new THREE.Mesh(geo, material);
    mesh.position.set(x, y, z);
    if (rot) mesh.rotation.set(rot.x ?? 0, rot.y ?? 0, rot.z ?? 0, rot.order ?? 'XYZ');
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    mesh.userData.part = part;
    mesh.name = name ?? `${part}-${(material as THREE.Material).name}`;
    parent.add(mesh);
    return mesh;
  };
  const addTagged = (parent: THREE.Object3D, part: PartId, geo: THREE.BufferGeometry, material: THREE.Material,
    x = 0, y = 0, z = 0, rot?: { x?: number; y?: number; z?: number }, name?: string) => {
    const mesh = add(parent, part, geo, material, x, y, z, rot, name);
    tagged.get(part)!.add(mesh);
    return mesh;
  };
  const strut = (parent: THREE.Object3D, part: PartId, a: THREE.Vector3, b: THREE.Vector3, radius: number, material: THREE.Material, name?: string) => {
    const dir = new THREE.Vector3().subVectors(b, a);
    const len = dir.length();
    const geo = cylGeo(radius, radius, Math.round(len * 200) / 200, 16);
    const mesh = add(parent, part, geo, material, (a.x + b.x) / 2, (a.y + b.y) / 2, (a.z + b.z) / 2, undefined, name);
    mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize());
    return mesh;
  };
  const cable = (parent: THREE.Object3D, part: PartId, pts: [number, number, number][], radius: number, material: THREE.Material, tag = false, name?: string) => {
    const curve = new THREE.CatmullRomCurve3(pts.map((p) => new THREE.Vector3(...p)));
    const geo = tubeGeo(radius, curve);
    const mesh = add(parent, part, geo, material, 0, 0, 0, undefined, name ?? `${part}-cable`);
    if (tag) tagged.get(part)!.add(mesh);
    return mesh;
  };
  const onFace = (theta: number, radius: number, y: number): [number, number] => [radius * Math.sin(theta), radius * BODY_Z * Math.cos(theta)];
  const faceGeometry=(theta:number)=>{
    const vertex=(t:number)=>new THREE.Vector3(BODY_R*Math.sin(t),0,BODY_R*BODY_Z*Math.cos(t));
    const a=vertex(theta-Math.PI/8),b=vertex(theta+Math.PI/8);
    const tangent=b.clone().sub(a).normalize(),normal=new THREE.Vector3(-tangent.z,0,tangent.x);
    return {center:a.clone().add(b).multiplyScalar(.5),width:a.distanceTo(b),tangent,normal,yaw:Math.atan2(-tangent.z,tangent.x)};
  };

  // =====================================================================
  // FRAME: layered octagonal housing, chassis, mounting plate, lower enclosure
  // =====================================================================
  {
    const g = partGroups.frame;
    const panelMat = mat('frame', 'composite');
    const trimMat = mat('frame', 'compositeTrim');
    const metal = mat('frame', 'frameMetal');
    const steel = mat('frame', 'steel');
    const screwGeo = cylGeo(0.028, 0.028, 0.03, 8).clone().rotateX(Math.PI / 2);
    geos.set('frame-screw', screwGeo);
    // 8 composite shell panels with seams, reinforcing ribs and recessed fasteners
    for (let k = 0; k < 8; k += 1) {
      const theta = k * 45 * DEG;
      const {center,width,tangent,normal,yaw}=faceGeometry(theta);
      const cx=center.x+normal.x*.024,cz=center.z+normal.z*.024;
      const side = k === 2 || k === 6;
      const rear = k === 4;
      const front = k === 0;
      if (side) {
        add(g, 'frame', rboxGeo(width+.015, 0.43, 0.045, 0.025), panelMat, cx, 0.60, cz, { y: yaw }, `frame-vent-bezel-${k}`);
        for (let s = 0; s < 5; s += 1) {
          const yy = 0.47 + s * 0.065;
          add(g, 'frame', rboxGeo(width*.82, 0.032, 0.035, 0.01), metal, cx + normal.x * 0.024, yy, cz + normal.z * 0.024, { y: yaw, x: 0.35 }, `frame-vent-slat-${k}-${s}`);
        }
        continue;
      }
      const panel = add(g, 'frame', rboxGeo(width+.015, 0.43, 0.05, 0.03), panelMat, cx, 0.60, cz, { y: yaw }, `frame-panel-${k}`);
      if (rear) {
        add(g, 'frame', rboxGeo(0.30, 0.045, 0.03, 0.012), metal, cx + normal.x * 0.03, 0.46, cz + normal.z * 0.03, { y: yaw }, 'frame-access-handle');
        add(g, 'frame', rboxGeo(width*.74, 0.30, 0.012, 0.01), metal, cx + normal.x * 0.026, 0.615, cz + normal.z * 0.026, { y: yaw }, 'frame-access-hatch');
      }
      // 4 recessed fasteners per panel
      for (const dx of [-width*.38, width*.38]) for (const dy of [-0.155, 0.155]) {
        const px = cx + tangent.x * dx + normal.x * 0.028;
        const pz = cz + tangent.z * dx + normal.z * 0.028;
        add(g, 'frame', screwGeo, steel, px, 0.60 + dy, pz, { y: yaw }, `frame-screw-${k}-${dx}-${dy}`);
      }
      if (front) panel.castShadow = true;
    }
    // Reinforced corner ribs at the eight octagon vertices
    for (let k = 0; k < 8; k += 1) {
      const tv = (22.5 + k * 45) * DEG;
      const vx = BODY_R * Math.sin(tv), vz = BODY_R * BODY_Z * Math.cos(tv);
      add(g, 'frame', rboxGeo(0.075, 0.45, 0.075, 0.025), metal, vx, 0.60, vz, { y: tv }, `frame-corner-rib-${k}`);
    }
    // Chamfer band, top cap and weather seal
    const chamfer = add(g, 'frame', cylGeo(BODY_R*.98, BODY_R * 1.035, 0.075, 8, true, Math.PI / 8), panelMat, 0, 0.84, 0, undefined, 'frame-top-chamfer');
    chamfer.scale.z = BODY_Z;
    const cap = add(g, 'frame', cylGeo(BODY_R*.99, BODY_R*.99, 0.035, 8, false, Math.PI / 8), panelMat, 0, 0.893, 0, undefined, 'frame-top-cap');
    cap.scale.z = BODY_Z;
    for(let k=0;k<8;k++){const {center}=faceGeometry(k*45*DEG);add(g,'frame',cylGeo(.026,.026,.022,8),steel,center.x*.91,.922,center.z*.91,undefined,'frame-roof-fastener-'+k);}
    for(let k=0;k<8;k++){
      const {center,width,normal,yaw}=faceGeometry(k*45*DEG);
      add(g,'frame',rboxGeo(width+.025,.035,.055,.009),mat('frame','seal'),center.x+normal.x*.012,.805,center.z+normal.z*.012,{y:yaw},'frame-roof-gasket-'+k);
      add(g,'frame',rboxGeo(width+.025,.035,.055,.009),mat('frame','seal'),center.x+normal.x*.012,.385,center.z+normal.z*.012,{y:yaw},'frame-base-gasket-'+k);
    }
    const base=add(g,'frame',cylGeo(BODY_R*1.01,BODY_R*1.01,.04,8,false,Math.PI/8),metal,0,.385,0,undefined,'frame-sealed-bay-floor');base.scale.z=BODY_Z;
    const bottom=add(g,'frame',cylGeo(.95,.95,.045,8,false,Math.PI/8),mat('frame','serviceCover'),0,-.137,0,undefined,'frame-lower-service-floor');bottom.scale.z=BODY_Z;
    // Front identification decal
    const decal = canvasTexture(2048, 640, (ctx) => {
      ctx.scale(2,2);
      ctx.fillStyle = '#ffffff'; ctx.fillRect(0,0,1024,320);
      ctx.fillStyle = '#142333'; ctx.font = '900 124px Arial, sans-serif';
      ctx.fillText('PENROSE', 28, 122, 968);
      ctx.font = '900 104px Arial, sans-serif';
      ctx.fillText('BloodlinkMw', 28, 230, 968);
      ctx.font = '700 58px Arial, sans-serif';
      ctx.fillText('MEDICAL LOGISTICS UAV · SIM', 28, 306, 968);
    });
    const decalMesh = add(g, 'frame', new THREE.PlaneGeometry(0.62, 0.195), decalMaterial(decal.tex), 0, 0.665, BODY_A * BODY_Z + 0.052, undefined, 'frame-decal');
    decalMesh.castShadow = false;
    decalMesh.receiveShadow = false;
    // Internal structural chassis ring and cross beams
    for (let k = 0; k < 8; k += 1) {
      const theta = k * 45 * DEG;
      const [bx, bz] = onFace(theta, BODY_A - 0.075, 0);
      add(g, 'frame', rboxGeo(0.86, 0.07, 0.075, 0.02), metal, bx, 0.345, bz, { y: theta }, `frame-chassis-beam-${k}`);
    }
    add(g, 'frame', rboxGeo(1.72, 0.055, 0.06, 0.015), metal, 0, 0.345, 0, undefined, 'frame-chassis-cross-x');
    add(g, 'frame', rboxGeo(0.06, 0.055, 1.28, 0.015), metal, 0.55, 0.34, 0, undefined, 'frame-chassis-cross-z1');
    add(g, 'frame', rboxGeo(0.06, 0.055, 1.28, 0.015), metal, -0.55, 0.34, 0, undefined, 'frame-chassis-cross-z2');
    // Electronics mounting plate (octagonal aluminium plate) and standoffs
    const plate = add(g, 'frame', cylGeo(BODY_R * 0.885, BODY_R * 0.885, 0.035, 8, false, Math.PI / 8), mat('frame', 'aluminium'), 0, 0.4, 0, undefined, 'frame-electronics-plate');
    plate.scale.z = BODY_Z;
    for (const [sx, sz] of [[-0.42, 0.02], [-0.16, 0.02], [0.42, 0.02], [0.86, 0.02], [-0.42, -0.46], [0.42, -0.46]]) {
      add(g, 'frame', cylGeo(0.035, 0.035, 0.06, 10), steel, sx, 0.445, sz, undefined, 'frame-standoff');
    }
    // Lower aerodynamic enclosure joining body and carrier
    const lower = add(g, 'frame', cylGeo(BODY_R * 0.97, 0.95, 0.46, 8, true, Math.PI / 8), mat('frame', 'carbonAero'), 0, 0.1, 0, undefined, 'frame-lower-enclosure');
    lower.scale.z = BODY_Z;
    // Cable entry grommets (rear)
    for (const sx of [-0.42, 0.42]) {
      add(g, 'frame', cylGeo(0.055, 0.065, 0.07, 12).clone().rotateX(Math.PI / 2), mat('frame', 'rubber'), sx, 0.47, -BODY_A * BODY_Z - 0.03, undefined, 'frame-cable-grommet');
    }
  }

  // =====================================================================
  // ROTOR STATIONS: arms, ESCs, motors, propellers
  // =====================================================================
  const station = (i: number) => {
    const layout = [30, 90, 150, 210, 270, 330][i];
    const a = layout * DEG;
    return { a, ux: Math.cos(a), uz: Math.sin(a), cx: ROTOR_RADIUS * Math.cos(a), cz: ROTOR_RADIUS * Math.sin(a) };
  };

  // Aviation lights are attached to arm and motor geometry below. Left is +Z (red), right is -Z (green).
  type FlightLightKind = Exclude<keyof EvaluatedAviationLights, 'greenPhase'>;
  const flightLights: {mesh: THREE.Mesh; light: THREE.PointLight | null; material: THREE.MeshStandardMaterial; kind: FlightLightKind; glow: THREE.Sprite | null}[] = [];
  // A shared soft radial texture makes tiny emissive navigation lamps legible
  // without a bloom pass, extra point lights, or changes to aircraft geometry.
  const glowSize=32, glowPixels=new Uint8Array(glowSize*glowSize*4);
  for(let y=0;y<glowSize;y++)for(let x=0;x<glowSize;x++){
    const r=Math.hypot((x+.5-glowSize/2)/(glowSize/2),(y+.5-glowSize/2)/(glowSize/2));
    const i=(y*glowSize+x)*4;
    glowPixels[i]=glowPixels[i+1]=glowPixels[i+2]=255;
    glowPixels[i+3]=Math.round(255*Math.max(0,Math.exp(-5*r*r)-Math.exp(-5)));
  }
  const glowTexture=new THREE.DataTexture(glowPixels,glowSize,glowSize);
  glowTexture.minFilter=glowTexture.magFilter=THREE.LinearFilter;glowTexture.needsUpdate=true;
  textures.add(glowTexture);
  const addFlightLight = (parent: THREE.Object3D, kind: FlightLightKind, x: number, y: number, z: number, radius = 0.025, pointDistance?: number) => {
    const color = AVIATION_LIGHT_COLORS[kind];
    const material = new THREE.MeshStandardMaterial({ color: 0x1b1f23, emissive: color, emissiveIntensity: 0, roughness: 0.25, metalness: 0.1 });
    const mesh = new THREE.Mesh(sphereGeo(radius, 14, 10), material);
    mesh.name = `flight-light-${kind}`;
    mesh.position.set(x, y, z);
    parent.add(mesh);
    let light: THREE.PointLight | null = null;
    if (pointDistance) {
      light = new THREE.PointLight(color, 0, pointDistance, 2);
      light.visible=false;
      light.position.set(0, -(radius + 0.04), 0);
      mesh.add(light);
    }
    let glow:THREE.Sprite|null=null;
    if(kind==='left'||kind==='right'){
      const glowMaterial=new THREE.SpriteMaterial({map:glowTexture,color,transparent:true,depthWrite:false,toneMapped:false,opacity:0});
      glow=new THREE.Sprite(glowMaterial);
      glow.name='navigation-glow';glow.scale.setScalar(radius*17);glow.visible=false;
      mesh.add(glow);
    }
    allMats.add(material);
    flightLights.push({ mesh, light, material, kind, glow });
    return mesh;
  };

  // ---- arms ----
  const armUnits: THREE.Group[] = [];
  for (let i = 0; i < 6; i += 1) {
    const { a, ux, uz } = station(i);
    const g = partGroups.arms;
    const unit = new THREE.Group();
    unit.name = `Arm ${i + 1}`;
    unit.userData.base = new THREE.Vector3(ux*1.85, 0, uz*1.85);
    unit.userData.explode = new THREE.Vector3(ux, 0, uz).multiplyScalar(SUB_EXPLODE.arms.radial);
    g.add(unit);
    armUnits.push(unit);
    const metal = mat('arms', 'frameMetal');
    const alu = mat('arms', 'aluminium');
    const steel = mat('arms', 'steel');
    // root bracket, arm tube, top stiffener
    add(unit, 'arms', rboxGeo(0.60, 0.19, 0.24, 0.035), metal, ux * 0.99, 0.345, uz * 0.99, { y: -a }, `arm-${i}-root-bracket`);
    for (const s of [-0.07, 0.07]) {
      add(unit, 'arms', cylGeo(0.034, 0.034, 0.05, 8), steel, ux * .99 + (-uz) * s, 0.454, uz * .99 + ux * s, undefined, `arm-${i}-root-bolt`);
    }
    // Default 30 × 30 × 2 mm structural envelope at reference scene scale.
    const sceneScale=ROTOR_RADIUS/ROTOR_REFERENCE.defaultRadiusMm;
    const tube=ARM_VISUAL.tubeMm*sceneScale,wall=ARM_VISUAL.wallMm*sceneScale,cy=.26;
    // Separate walls remain inspectable; no unvalidated reduction of the physical stock.
    add(unit,'arms',rboxGeo(1.46,wall,tube,.003),alu,ux*1.95,cy-tube/2+wall/2,uz*1.95,{y:-a},`arm-${i}-tube`);
    add(unit,'arms',rboxGeo(1.46,wall,tube,.003),alu,ux*1.95,cy+tube/2-wall/2,uz*1.95,{y:-a},`arm-${i}-tube-top-wall`);
    for(const side of [-1,1])add(unit,'arms',rboxGeo(1.46,tube-2*wall,wall,.003),alu,ux*1.95-uz*side*(tube-wall)/2,cy,uz*1.95+ux*side*(tube-wall)/2,{y:-a},`arm-${i}-tube-side-${side}`);
    add(unit, 'arms', rboxGeo(0.95, 0.014, 0.055, 0.005), alu, ux * 1.98, ARM_Y + 0.15, uz * 1.98, { y: -a }, `arm-${i}-stiffener`);
    add(unit, 'arms', rboxGeo(0.22, 0.16, 0.23, 0.025), metal, ux * 2.5, ARM_Y + 0.04, uz * 2.5, { y: -a }, `arm-${i}-tip-bracket`);
    // motor mount disc with fasteners
    add(unit, 'arms', cylGeo(0.17, 0.18, 0.085, 32), alu, ux * ROTOR_RADIUS, 0.255, uz * ROTOR_RADIUS, undefined, `arm-${i}-motor-mount`);
    for (let b = 0; b < 4; b += 1) {
      const ba = a + Math.PI / 4 + b * Math.PI / 2;
      add(unit, 'arms', cylGeo(0.034, 0.034, 0.05, 8), steel, ux * ROTOR_RADIUS + 0.135 * Math.cos(ba), 0.3, uz * ROTOR_RADIUS + 0.135 * Math.sin(ba), undefined, `arm-${i}-mount-bolt-${b}`);
    }
    // Continuous covered wiring raceway: two sidewalls, floor and removable lid.
    const race=mat('arms','serviceCover');
    for(const side of [-1,1]) add(unit,'arms',rboxGeo(1.91,.092,.014,.006),metal,ux*1.66-uz*side*.083,.365,uz*1.66+ux*side*.083,{y:-a},`arm-${i}-raceway-wall-${side}`);
    add(unit,'arms',rboxGeo(1.91,.014,.166,.005),metal,ux*1.66,.312,uz*1.66,{y:-a},`arm-${i}-raceway-floor`);
    add(unit,'arms',rboxGeo(1.91,.012,ARM_VISUAL.racewayScene,.005),race,ux*1.66,.417,uz*1.66,{y:-a},`arm-${i}-raceway-lid`);
    // Aviation nav lights sit on the arm next to the motor/propeller assembly.
    const navX = ux * 2.58, navZ = uz * 2.58;
    const sideKind: FlightLightKind = uz > 0.05 ? 'left' : 'right';
    add(unit, 'arms', rboxGeo(0.075, 0.022, 0.075, 0.008), metal, navX, 0.428, navZ, undefined, `arm-${i}-nav-light-housing`);
    const navLamp=addFlightLight(unit, sideKind, navX, 0.451, navZ, 0.038);navLamp.userData.lidMounted=true;
    // Lower side navigation lamp on a housing that meets the underside of the arm tube.
    const lowX = ux * 2.58, lowZ = uz * 2.58;
    add(unit, 'arms', cylGeo(0.06, 0.068, 0.04, 16), metal, lowX, 0.182, lowZ, undefined, `arm-${i}-lower-nav-mount`);
    addFlightLight(unit, sideKind, lowX, 0.16, lowZ, 0.042);
    // Forward and rear position lamps sit on top of the covered arm raceway, like the side lamps.
    if (ux < -0.05) {
      const fx = ux * 2.46 - 0.08, fz = uz * 2.46;
      add(unit, 'arms', rboxGeo(0.055, 0.018, 0.055, 0.006), metal, fx, 0.428, fz, undefined, `arm-${i}-front-light-housing`);
      const frontLamp=addFlightLight(unit, 'front', fx, 0.451, fz, 0.023);frontLamp.userData.lidMounted=true;
    } else if (ux > 0.05) {
      const rx = ux * 2.46 + 0.08, rz = uz * 2.46;
      add(unit, 'arms', rboxGeo(0.055, 0.018, 0.055, 0.006), metal, rx, 0.428, rz, undefined, `arm-${i}-rear-light-housing`);
      const rearLamp=addFlightLight(unit, 'rear', rx, 0.451, rz, 0.023);rearLamp.userData.lidMounted=true;
    }
    // Protected downward-facing light seated directly on the underside of the motor mount.
    const mx = ux * ROTOR_RADIUS, mz = uz * ROTOR_RADIUS;
    add(unit, 'arms', cylGeo(0.068, 0.078, 0.014, 16), metal, mx, 0.2055, mz, undefined, `arm-${i}-under-light-housing`);
    const underLens=addFlightLight(unit, 'underMotor', mx, 0.194, mz, 0.043, 5.5);underLens.geometry=underLens.geometry.clone();underLens.geometry.scale(1,.12,1);
    // Rebase geometry onto the individual arm pivot so station edits do not orbit the aircraft centre.
    for(const child of unit.children) child.position.sub(unit.userData.base);
  }

  // ---- ESCs ----
  const escUnits: THREE.Group[] = [];
  for (let i = 0; i < 6; i += 1) {
    const { a, ux, uz } = station(i);
    const unit = new THREE.Group();
    unit.name = `ESC ${i + 1}`;
    unit.rotation.y=-a;
    unit.userData.base = new THREE.Vector3(ux * 1.62, 0.451, uz * 1.62);
    unit.userData.explode = new THREE.Vector3(ux, 0, uz).multiplyScalar(SUB_EXPLODE.esc.radial).add(new THREE.Vector3(0, SUB_EXPLODE.esc.y, 0));
    partGroups.esc.add(unit);
    escUnits.push(unit);
    add(unit, 'esc', rboxGeo(0.56, 0.07, 0.30, 0.025), mat('esc', 'escBoard'), 0, 0, 0, undefined, `esc-${i + 1}-board`);
    add(unit, 'esc', rboxGeo(0.34, 0.045, 0.2, 0.015), mat('esc', 'heatsink'), 0.04, 0.06, 0, undefined, `esc-${i + 1}-heatsink`);
    for (let f = 0; f < 5; f += 1) add(unit, 'esc', rboxGeo(0.32, 0.05, 0.018, 0.006), mat('esc', 'heatsink'), 0.04, 0.105, -0.08 + f * 0.04, undefined, `esc-${i + 1}-fin-${f}`);
    add(unit, 'esc', cylGeo(0.055, 0.055, 0.16, 12), mat('esc', 'chip'), -0.19, 0.11, 0.06, undefined, `esc-${i + 1}-capacitor`);
    add(unit, 'esc', rboxGeo(0.09, 0.06, 0.07, 0.015), mat('esc', 'connectorYellow'), -0.24, 0.06, -0.08, undefined, `esc-${i + 1}-signal-plug`);
    // ESC casing uses real separate side, end, floor and heat-transfer cover pieces.
    const ec=mat('esc','serviceCover'),metal=mat('esc','frameMetal');
    add(unit,'esc',rboxGeo(.66,.035,.36,.01),metal,0,-.05,0,undefined,`esc-${i+1}-case-floor`);
    for(const z of [-.175,.175])add(unit,'esc',rboxGeo(.66,.225,.035,.01),ec,0,.0775,z,undefined,`esc-${i+1}-case-side`);
    for(const x of [-.315,.315]){
      add(unit,'esc',rboxGeo(.035,.225,.36,.01),ec,x,.0775,0,undefined,`esc-${i+1}-case-end`);
      add(unit,'esc',rboxGeo(.09,.10,.25,.018),mat('esc','rubber'),Math.sign(x)*.35,.055,0,undefined,`esc-${i+1}-cable-gland`);
    }
    add(unit,'esc',rboxGeo(.34,.055,.20,.008),mat('esc','aluDark'),.04,.162,0,undefined,`esc-${i+1}-thermal-interface`);
    add(unit,'esc',rboxGeo(.66,.045,.36,.012),ec,0,.2075,0,undefined,`esc-${i+1}-case-lid`);
    for(let f=0;f<6;f++)add(unit,'esc',rboxGeo(.53,.03,.022,.006),mat('esc','heatsink'),0,.235,-.13+f*.052,undefined,`esc-${i+1}-external-fin-${f}`);
    for(const o of unit.children){o.position.x*=.52;o.position.z*=.40;o.position.y*=.47;o.scale.set(.52,.47,.40);}
    void a;
  }

  // ---- motors ----
  const motorUnits: THREE.Group[] = [];
  for (let i = 0; i < 6; i += 1) {
    const { cx, cz } = station(i);
    const unit = new THREE.Group();
    unit.name = `Motor ${i + 1}`;
    unit.userData.base = new THREE.Vector3(cx, 0, cz);
    unit.userData.explode = new THREE.Vector3(Math.cos(i * 0 + 0), 0, 0);
    motorUnits.push(unit);
    partGroups.motors.add(unit);
    const can = mat('motors', 'motorCan');
    const dark = mat('motors', 'frameMetal');
    const steel = mat('motors', 'steel');
    const copper = mat('motors', 'copper');
    // Children use local coordinates: the unit group itself sits at (cx, 0, cz).
    add(unit, 'motors', cylGeo(0.2, 0.23, 0.08, 20), dark, 0, 0.31, 0, undefined, `motor-${i + 1}-base`);
    add(unit, 'motors', cylGeo(0.25, 0.25, 0.25, 24), can, 0, 0.42, 0, undefined, `motor-${i + 1}-can`);
    for (let s = 0; s < 8; s += 1) {
      const sa = s * Math.PI / 4;
      add(unit, 'motors', rboxGeo(0.06, 0.15, 0.02, 0.008), mat('motors', 'chip'), 0.248 * Math.cos(sa), 0.42, 0.248 * Math.sin(sa), { y: -sa + Math.PI / 2 }, `motor-${i + 1}-cooling-slot-${s}`);
    }
    add(unit,'motors',rboxGeo(.18,.16,.26,.025),mat('motors','serviceCover'),-.28,.355,0,undefined,`motor-${i+1}-terminal-shroud`);
    add(unit, 'motors', cylGeo(0.2, 0.2, 0.05, 20), copper, 0, 0.5, 0, undefined, `motor-${i + 1}-windings`);
    add(unit, 'motors', cylGeo(0.23, 0.23, 0.04, 20), mat('motors', 'aluDark'), 0, 0.545, 0, undefined, `motor-${i + 1}-bearing-plate`);
    for (let s = 0; s < 6; s += 1) {
      const sa = s * Math.PI / 3;
      add(unit, 'motors', cylGeo(0.032, 0.032, 0.05, 8), mat('motors', 'chip'), 0.15 * Math.cos(sa), 0.548, 0.15 * Math.sin(sa), undefined, `motor-${i + 1}-vent-${s}`);
    }
    add(unit, 'motors', cylGeo(0.036, 0.036, 0.25, 12), steel, 0, 0.63, 0, undefined, `motor-${i + 1}-shaft`);
    add(unit, 'motors', cylGeo(0.075, 0.075, 0.045, 14), steel, 0, 0.315, 0, undefined, `motor-${i + 1}-bearing`);
    const motorRadial=PROPULSION.motor.diameterMm*ROTOR_RADIUS/ROTOR_REFERENCE.defaultRadiusMm/.54;
    for(const o of unit.children){o.position.x*=motorRadial;o.position.z*=motorRadial;o.position.y=.405+(o.position.y-.27)*.60;o.scale.set(motorRadial,.60,motorRadial);}
    add(unit,'motors',cylGeo(.115,.15,.108,28),dark,0,.351,0,undefined,`motor-${i+1}-adapter-pedestal`);
  }

  // ---- propellers (spinning bell, hub, blade grips, twisted blades) ----
  const rotorUnits: THREE.Group[] = [];
  const bladeGeo = modernBladeGeometry(ROTOR_RADIUS);
  const bladeRoot = BLADE_ROOT_MM*ROTOR_RADIUS/ROTOR_REFERENCE.defaultRadiusMm;
  const bladeMat=mat('propellers','propBlade');

  for (let i = 0; i < 6; i += 1) {
    const { cx, cz, a } = station(i);
    const unit = new THREE.Group();
    unit.name = `Propeller ${i + 1}`;
    unit.position.set(cx, 0, cz);
    unit.userData.base = new THREE.Vector3(cx, 0, cz);
    unit.userData.explode = new THREE.Vector3(Math.cos(a), 0, Math.sin(a)).multiplyScalar(SUB_EXPLODE.propellers.radial).add(new THREE.Vector3(0, SUB_EXPLODE.propellers.y, 0));
    partGroups.propellers.add(unit);
    rotorUnits.push(unit);
    add(unit, 'propellers', cylGeo(PROPULSION.motor.diameterMm*ROTOR_RADIUS/ROTOR_REFERENCE.defaultRadiusMm/2, PROPULSION.motor.diameterMm*ROTOR_RADIUS/ROTOR_REFERENCE.defaultRadiusMm/2, 0.115, 32), mat('propellers', 'motorBell'), 0, 0.568, 0, undefined, `prop-${i + 1}-bell`);
    for (let s = 0; s < 8; s += 1) {
      const sa = s * Math.PI / 4;
      add(unit, 'propellers', cylGeo(0.012, 0.012, 0.025, 8).clone().rotateZ(Math.PI / 2), mat('propellers', 'chip'), 0.130 * Math.cos(sa), 0.568, 0.130 * Math.sin(sa), { y: -sa }, `prop-${i + 1}-bell-hole-${s}`);
    }
    add(unit, 'propellers', cylGeo(0.125, 0.145, 0.12, 20), mat('propellers', 'propHub'), 0, 0.665, 0, undefined, `prop-${i + 1}-hub`);
    add(unit, 'propellers', cylGeo(0.075, 0.125, 0.055, 20), mat('propellers', 'propHub'), 0, 0.75, 0, undefined, `prop-${i + 1}-spinner`);
    for (const side of [-1, 1]) {
      add(unit, 'propellers', rboxGeo(0.14, 0.043, 0.115, 0.014), mat('propellers', 'propHub'), side * 0.165, 0.697, 0, undefined, `prop-${i + 1}-grip-${side}`);
      const blade = add(unit, 'propellers', bladeGeo, bladeMat, side * bladeRoot, 0.672, 0, { y: side === 1 ? 0 : Math.PI }, `prop-${i + 1}-blade-${side}`);
      for(const dx of [.135,.193])add(unit,'propellers',cylGeo(.018,.018,.026,12),mat('propellers','steel'),side*dx,.714,0,undefined,`prop-${i+1}-grip-fastener-${side}-${dx}`);
      blade.castShadow = true;
      if(i%2===1)blade.scale.z=-1;
    }
    for (let b = 0; b < 4; b += 1) {
      const ba = b * Math.PI / 2 + Math.PI / 4;
      add(unit, 'propellers', cylGeo(0.024, 0.024, 0.035, 8), mat('propellers', 'steel'), 0.075 * Math.cos(ba), 0.735, 0.075 * Math.sin(ba), undefined, `prop-${i + 1}-bolt-${b}`);
    }
  }
  for (let i = 0; i < 6; i += 1) {
    const { a } = station(i);
    motorUnits[i].userData.explode = new THREE.Vector3(Math.cos(a), 0, Math.sin(a)).multiplyScalar(SUB_EXPLODE.motors.radial).add(new THREE.Vector3(0, SUB_EXPLODE.motors.y, 0));
  }

  // =====================================================================
  // POWER SYSTEM (PartId 'battery'): pack, enclosure, BMS, PDB, regulators, isolator
  // =====================================================================
  {
    const g = partGroups.battery;
    const enclosure = mat('battery', 'batteryEnclosure');
    add(g, 'battery', rboxGeo(0.88, 0.04, 1.12, 0.02), enclosure, 0.42, 0.425, 0, undefined, 'battery-enclosure-tray');
    // Side, back and front walls reach into the underside of the lid so the enclosure is closed.
    add(g, 'battery', rboxGeo(0.04, 0.528, 1.12, 0.015), enclosure, -0.02, 0.694, 0, undefined, 'battery-enclosure-left');
    add(g, 'battery', rboxGeo(0.04, 0.528, 1.12, 0.015), enclosure, 0.86, 0.694, 0, undefined, 'battery-enclosure-right');
    add(g, 'battery', rboxGeo(0.88, 0.528, 0.04, 0.015), enclosure, 0.42, 0.694, -0.56, undefined, 'battery-enclosure-back');
    add(g, 'battery', rboxGeo(0.88, 0.09, 0.04, 0.015), enclosure, 0.42, 0.47, 0.56, undefined, 'battery-enclosure-front-lip');
    add(g,'battery',rboxGeo(.88,.488,.045,.012),enclosure,.42,.714,.56,undefined,'battery-enclosure-front');
    add(g,'battery',rboxGeo(.92,.045,1.16,.012),mat('battery','serviceCover'),.42,.97,0,undefined,'battery-enclosure-lid');
    // Abstract wrapped 12S module; the supplier pack has not been fitted to this enclosure.
    add(g, 'battery', rboxGeo(0.78, 0.36, 1.02, 0.05), mat('battery', 'batteryPack'), 0.42, 0.635, 0, undefined, 'battery-pack');
    for (let c = 0; c < 12; c += 1) add(g, 'battery', rboxGeo(0.30, 0.035, 0.11, 0.012), mat('battery', 'batteryCell'), c<6?.25:.59, 0.828, -0.39 + (c%6) * 0.156, undefined, `battery-cell-${c + 1}`);
    for (const z of [-0.28, 0.28]) add(g, 'battery', rboxGeo(0.8, 0.38, 0.04, 0.012), mat('battery', 'polymerDark'), 0.42, 0.635, z, undefined, 'battery-strap');
    for (const x of [0.18, 0.66]) add(g, 'battery', rboxGeo(0.05, 0.018, 0.9, 0.006), mat('battery', 'copper'), x, 0.846, 0.02, undefined, 'battery-busbar');
    // Illustrative balance/monitoring board, not an assertion that the classic pack includes a BMS.
    add(g, 'battery', rboxGeo(0.5, 0.035, 0.25, 0.02), mat('battery', 'bmsBoard'), 0.26, 0.878, -0.38, undefined, 'battery-bms');
    add(g, 'battery', rboxGeo(0.11, 0.03, 0.09, 0.01), mat('battery', 'chip'), 0.14, 0.905, -0.4, undefined, 'battery-bms-chip-1');
    add(g, 'battery', rboxGeo(0.08, 0.028, 0.07, 0.01), mat('battery', 'chip'), 0.28, 0.905, -0.34, undefined, 'battery-bms-chip-2');
    add(g, 'battery', rboxGeo(0.08, 0.035, 0.05, 0.01), mat('battery', 'connectorYellow'), 0.47, 0.9, -0.38, undefined, 'battery-balance-plug');
    // Main connector, isolator switch on the front lip
    add(g, 'battery', rboxGeo(0.18, 0.12, 0.12, 0.025), mat('battery', 'connectorYellow'), 0.78, 0.63, 0.53, undefined, 'battery-main-connector');
    add(g, 'battery', cylGeo(0.1, 0.1, 0.045, 18), mat('battery', 'polymerDark'), 0.42, 0.84, 0.5, undefined, 'battery-isolator-base');
    add(g, 'battery', rboxGeo(0.07, 0.09, 0.22, 0.022), mat('battery', 'red'), 0.47, 0.895, 0.53, { y: 0.65 }, 'battery-isolator-lever');
    add(g, 'battery', rboxGeo(0.3, 0.05, 0.14, 0.012), mat('battery', 'polymer'), 0.2, 0.82, 0.47, undefined, 'battery-isolator-plate');
    // Power distribution board with copper buses and connectors
    add(g, 'battery', rboxGeo(0.72, 0.04, 0.28, 0.02), mat('battery', 'pcbDark'), 0.05, 0.445, 0.62, undefined, 'battery-pdb');
    add(g, 'battery', rboxGeo(0.6, 0.018, 0.05, 0.006), mat('battery', 'copper'), 0.05, 0.475, 0.57, undefined, 'battery-pdb-bus-pos');
    add(g, 'battery', rboxGeo(0.6, 0.018, 0.05, 0.006), mat('battery', 'copper'), 0.05, 0.475, 0.67, undefined, 'battery-pdb-bus-neg');
    for (const x of [-0.24, 0.05, 0.34]) add(g, 'battery', rboxGeo(0.13, 0.09, 0.1, 0.02), mat('battery', 'connectorYellow'), x, 0.5, 0.62, undefined, 'battery-pdb-connector');
    // Voltage regulators with small heat sinks
    for (const x of [0.57, 0.75]) {
      add(g, 'battery', rboxGeo(0.12, 0.05, 0.15, 0.015), mat('battery', 'pcbGreen'), x, 0.48, 0.62, undefined, 'battery-regulator');
      add(g, 'battery', rboxGeo(0.1, 0.09, 0.1, 0.015), mat('battery', 'heatsink'), x, 0.545, 0.62, undefined, 'battery-regulator-heatsink');
    }
  }

  // Fit the provisional battery/power assembly beneath the continuous roof.
  for(const o of partGroups.battery.children){o.position.set(o.position.x*.73,.40+(o.position.y-.40)*.69,o.position.z*.73);o.scale.multiplyScalar(.73);}

  // =====================================================================
  // FLIGHT CONTROL SYSTEM (PartId 'controller')
  // =====================================================================
  {
    const g = partGroups.controller;
    const fcx = -0.42, fcz = 0.02;
    for (const [dx, dz] of [[-0.25, -0.27], [0.25, -0.27], [-0.25, 0.27], [0.25, 0.27]]) {
      add(g, 'controller', cylGeo(0.035, 0.035, 0.065, 10), mat('controller', 'steel'), fcx + dx, 0.445, fcz + dz, undefined, 'controller-standoff');
      add(g, 'controller', sphereGeo(0.045), mat('controller', 'rubber'), fcx + dx, 0.462, fcz + dz, undefined, 'controller-damping-ball');
    }
    add(g, 'controller', rboxGeo(0.62, 0.045, 0.7, 0.025), mat('controller', 'pcbGreen'), fcx, 0.498, fcz, undefined, 'controller-fc-board');
    // main processor, companion MCU, IMU, barometer
    add(g, 'controller', rboxGeo(0.15, 0.035, 0.15, 0.012), mat('controller', 'chip'), fcx - 0.13, 0.538, fcz - 0.12, undefined, 'controller-main-processor');
    for (const s of [-1, 1]) {
      add(g, 'controller', rboxGeo(0.16, 0.012, 0.02, 0.004), mat('controller', 'gold'), fcx - 0.13, 0.527, fcz - 0.12 + s * 0.085, undefined, 'controller-cpu-pins');
      add(g, 'controller', rboxGeo(0.02, 0.012, 0.16, 0.004), mat('controller', 'gold'), fcx - 0.13 + s * 0.085, 0.527, fcz - 0.12, undefined, 'controller-cpu-pins');
    }
    add(g, 'controller', rboxGeo(0.1, 0.03, 0.1, 0.01), mat('controller', 'chip'), fcx + 0.07, 0.535, fcz - 0.12, undefined, 'controller-companion-mcu');
    add(g,'controller',rboxGeo(.20,.025,.20,.01),mat('controller','pcbDark'),fcx-.10,.53,fcz+.14,undefined,'controller-imu-board');
    for(const [n,dx,dz] of [[1,-.047,-.045],[2,.047,-.045],[3,0,.049]]){
      add(g,'controller',rboxGeo(.066,.032,.060,.007),mat('controller','silverCan'),fcx-.1+dx,.5585,fcz+.14+dz,undefined,n===1?'controller-imu':'controller-imu-'+n);
    }
    add(g, 'controller', cylGeo(0.012, 0.012, 0.012, 8), mat('controller', 'red'), fcx - 0.1, 0.581, fcz + 0.189, undefined, 'controller-imu-axis-dot');
    add(g, 'controller', cylGeo(0.045, 0.045, 0.055, 14), mat('controller', 'silverCan'), fcx + 0.16, 0.545, fcz + 0.1, undefined, 'controller-barometer');
    add(g, 'controller', cylGeo(0.014, 0.014, 0.014, 8), mat('controller', 'chip'), fcx + 0.16, 0.577, fcz + 0.1, undefined, 'controller-barometer-port');
    add(g,'controller',cylGeo(.037,.037,.044,16),mat('controller','silverCan'),fcx+.16,.542,fcz+.21,undefined,'controller-barometer-2');
    add(g,'controller',cylGeo(.010,.010,.008,10),mat('controller','chip'),fcx+.16,.568,fcz+.21,undefined,'controller-barometer-port-2');
    // interconnection ports along the front edge
    for (const [i, x] of [-0.62, -0.47, -0.32].entries()) {
      add(g, 'controller', rboxGeo(0.12, 0.055, 0.06, 0.012), mat('controller', 'polymerDark'), fcx + x + 0.42, 0.505, fcz + 0.36, undefined, `controller-port-${i + 1}`);
      for (let p = 0; p < 4; p += 1) add(g, 'controller', rboxGeo(0.014, 0.05, 0.03, 0.004), mat('controller', 'gold'), fcx + x + 0.42 - 0.04 + p * 0.027, 0.51, fcz + 0.385, undefined, `controller-pin-${i}-${p}`);
    }
    add(g, 'controller', rboxGeo(0.1, 0.04, 0.07, 0.012), mat('controller', 'steel'), fcx + 0.22, 0.505, fcz + 0.365, undefined, 'controller-usb-c');
    add(g, 'controller', rboxGeo(0.11, 0.028, 0.045, 0.01), mat('controller', 'steel'), fcx - 0.2, 0.512, fcz - 0.37, undefined, 'controller-microsd');
    add(g, 'controller', cylGeo(0.02, 0.02, 0.014, 8), mat('controller', 'ledGreen'), fcx + 0.21, 0.526, fcz + 0.3, undefined, 'controller-led-1');
    add(g, 'controller', cylGeo(0.02, 0.02, 0.014, 8), mat('controller', 'ledBlue'), fcx + 0.16, 0.526, fcz + 0.3, undefined, 'controller-led-2');
    // interconnecting cables to PDB, telemetry and navigation
    add(g, 'controller', rboxGeo(0.2, 0.02, 0.14, 0.008), mat('controller', 'polymer'), fcx + 0.06, 0.532, fcz - 0.29, undefined, 'controller-sd-card');
  }

  // =====================================================================
  // COMMUNICATION & NAVIGATION (PartId 'navigation')
  // =====================================================================
  let displayCanvas: { ctx: CanvasRenderingContext2D | null; tex: THREE.CanvasTexture } = { ctx: null, tex: null as unknown as THREE.CanvasTexture };
  {
    const g = partGroups.navigation;
    // top interface console with display
    const consoleMount=new THREE.Group();consoleMount.position.set(0,.98,.27);consoleMount.rotation.x=.52;g.add(consoleMount);
    add(consoleMount,'navigation',rboxGeo(.96,.06,.42,.03),mat('navigation','frameMetal'),0,0,0,undefined,'navigation-console-base');
    add(consoleMount,'navigation',rboxGeo(.88,.03,.36,.02),mat('navigation','polymerDark'),0,.04,0,undefined,'navigation-console-bezel');
    add(g,'navigation',rboxGeo(.6,.10,.22,.025),mat('navigation','frameMetal'),0,.915,.27,undefined,'navigation-console-mount');
    const display = canvasTexture(1024, 384, (ctx) => {
      ctx.fillStyle = '#06121d'; ctx.fillRect(0, 0, 1024, 384);
      ctx.fillStyle = '#102a3e'; ctx.fillRect(0, 0, 1024, 80);
      ctx.fillStyle = '#7fdcff'; ctx.font = '700 48px system-ui, sans-serif';
      ctx.fillText('Penrose BloodlinkMw · SIM', 32, 56, 960);
      ctx.fillStyle = '#d7ecff'; ctx.font = '600 44px system-ui, sans-serif';
      ctx.fillText('MOTORS STOPPED', 32, 172);
      ctx.fillStyle = '#8fa9c4'; ctx.font = '500 36px system-ui, sans-serif';
      ctx.fillText('SIMULATED DISPLAY · NO REAL AIRCRAFT', 32, 340);
    });
    displayCanvas = { ctx: display.ctx, tex: display.tex };
    const screen = add(consoleMount, 'navigation', new THREE.PlaneGeometry(0.76, 0.26), screenMaterial(display.tex), 0, .057, 0, { x: -Math.PI/2 }, 'navigation-display');
    screen.castShadow = false;
    for (let b = 0; b < 3; b += 1) add(consoleMount, 'navigation', cylGeo(0.024, 0.024, 0.02, 10), mat('navigation', 'polymerDark'), -0.08 + b * 0.08, .061, .16, undefined, `navigation-button-${b + 1}`);
    add(consoleMount, 'navigation', cylGeo(0.02, 0.02, 0.014, 8), mat('navigation', 'ledGreen'), 0.36, .06, .16, undefined, 'navigation-status-led');
    // GNSS patch antenna on a mast
    add(g, 'navigation', cylGeo(0.055, 0.075, 0.31, 16), mat('navigation', 'aluDark'), 0, 1.035, -0.2, undefined, 'navigation-gnss-mast');
    add(g, 'navigation', cylGeo(0.1, 0.1, 0.05, 18), mat('navigation', 'steel'), 0, 0.9, -0.2, undefined, 'navigation-gnss-collar');
    add(g, 'navigation', cylGeo(0.162, 0.167, 0.084, 40), mat('navigation', 'polymer'), 0, 1.225, -0.2, undefined, 'navigation-gnss-antenna');
    add(g, 'navigation', cylGeo(0.145, 0.145, 0.015, 40), mat('navigation', 'compositeTrim'), 0, 1.2745, -0.2, undefined, 'navigation-gnss-patch');
    // Receiver and radio boards sit inside the rear avionics bay on posts fixed to the electronics plate.
    const navStandoff = (x: number, z: number, top: number, name: string) => {
      const bottom = 0.415; // embedded in the electronics plate (top 0.4175)
      add(g, 'navigation', cylGeo(0.03, 0.03, top - bottom, 10), mat('navigation', 'steel'), x, (top + bottom) / 2, z, undefined, name);
    };
    add(g, 'navigation', rboxGeo(0.36, 0.04, 0.3, 0.02), mat('navigation', 'pcbGreen'), 0.22, 0.62, -0.58, undefined, 'navigation-gnss-receiver');
    add(g, 'navigation', rboxGeo(0.16, 0.03, 0.12, 0.012), mat('navigation', 'silverCan'), 0.17, 0.655, -0.6, undefined, 'navigation-gnss-shield');
    add(g, 'navigation', cylGeo(0.022, 0.022, 0.03, 10), mat('navigation', 'gold'), 0.35, 0.655, -0.54, undefined, 'navigation-gnss-ufl');
    let navPost = 0;
    for (const dx of [-0.13, 0.13]) for (const dz of [-0.11, 0.11]) {
      navStandoff(0.22 + dx, -0.58 + dz, 0.603, `navigation-gnss-receiver-standoff-${++navPost}`);
    }
    // telemetry radio module on its bracket and posts
    add(g, 'navigation', rboxGeo(0.38, 0.11, 0.26, 0.02), mat('navigation', 'aluDark'), -0.24, 0.62, -0.58, undefined, 'navigation-telemetry-module');
    add(g, 'navigation', rboxGeo(0.3, 0.02, 0.18, 0.01), mat('navigation', 'compositeTrim'), -0.24, 0.68, -0.58, undefined, 'navigation-telemetry-label');
    add(g, 'navigation', rboxGeo(0.26, 0.02, 0.2, 0.01), mat('navigation', 'polymerDark'), -0.24, 0.555, -0.58, undefined, 'navigation-radio-mount');
    navPost = 0;
    for (const dx of [-0.1, 0.1]) for (const dz of [-0.07, 0.07]) {
      navStandoff(-0.24 + dx, -0.58 + dz, 0.548, `navigation-radio-mount-standoff-${++navPost}`);
    }
    add(g, 'navigation', cylGeo(0.055, 0.07, 0.12, 14), mat('navigation', 'brass'), -0.84, 0.95, -0.5, undefined, 'navigation-telemetry-base');
    add(g, 'navigation', cylGeo(0.03, 0.03, 0.1, 10), mat('navigation', 'brass'), -0.84, 1.05, -0.5, undefined, 'navigation-telemetry-coil');
    add(g, 'navigation', cylGeo(0.018, 0.03, 0.72, 10), mat('navigation', 'polymerDark'), -0.84, 1.44, -0.5, { z: 0.06 }, 'navigation-telemetry-whip');
    // RC receiver with diversity whiskers, mounted on posts in the front bay
    add(g, 'navigation', rboxGeo(0.24, 0.04, 0.16, 0.014), mat('navigation', 'pcbGreen'), -0.36, 0.62, 0.56, undefined, 'navigation-rc-receiver');
    add(g, 'navigation', rboxGeo(0.08, 0.025, 0.06, 0.01), mat('navigation', 'silverCan'), -0.36, 0.65, 0.56, undefined, 'navigation-rc-chip');
    navPost = 0;
    for (const dx of [-0.08, 0.08]) for (const dz of [-0.06, 0.06]) {
      navStandoff(-0.36 + dx, 0.56 + dz, 0.603, `navigation-rc-receiver-standoff-${++navPost}`);
    }
    // compass / magnetometer on its own short mast
    add(g, 'navigation', cylGeo(0.022, 0.03, 0.14, 10), mat('navigation', 'polymerDark'), 0.76, 0.95, -0.42, undefined, 'navigation-compass-mast');
    add(g, 'navigation', rboxGeo(0.16, 0.03, 0.16, 0.012), mat('navigation', 'pcbGreen'), 0.76, 1.035, -0.42, undefined, 'navigation-compass');
    add(g, 'navigation', rboxGeo(0.06, 0.02, 0.06, 0.008), mat('navigation', 'chip'), 0.76, 1.057, -0.42, undefined, 'navigation-compass-chip');
  }

  // Seal the external compass package and antenna cable feed in a removable radome.
  const radome=mat('navigation','sealedHousing');
  add(partGroups.navigation,'navigation',rboxGeo(.23,.025,.23,.012),radome,.76,1.125,-.42,undefined,'navigation-compass-radome');
  add(partGroups.navigation,'navigation',rboxGeo(.23,.022,.23,.008),radome,.76,1.005,-.42,undefined,'navigation-compass-baseplate');
  for(const sign of [-1,1]){
    add(partGroups.navigation,'navigation',rboxGeo(.022,.11,.23,.008),radome,.76+sign*.104,1.065,-.42,undefined,'navigation-compass-case-side');
    add(partGroups.navigation,'navigation',rboxGeo(.19,.11,.022,.008),radome,.76,1.065,-.42+sign*.104,undefined,'navigation-compass-case-end');
  }
  add(partGroups.navigation,'navigation',rboxGeo(.12,.055,.12,.015),mat('navigation','rubber'),.76,.913,-.42,undefined,'navigation-compass-gland');
  // =====================================================================
  // SENSOR SYSTEM (PartId 'sensors'): obstacle pods, downward sensors, camera, environment, probes
  // =====================================================================
  const probeGroups:THREE.Group[]=[];
  const cameraLenses:THREE.Object3D[]=[];
  {
    const g = partGroups.sensors;
    const pod = mat('sensors', 'sensorPod');
    const lens = mat('sensors', 'lens');
    const lensGeo = cylGeo(0.04, 0.04, 0.035, 16).clone().rotateX(Math.PI / 2);
    // Forward obstacle pods mount on the two forward angled hull faces, clear of the payload doors.
    for (const faceTheta of [315, 225]) {
      const face = faceGeometry(faceTheta * DEG);
      const at = (distance: number): [number, number] => [face.center.x + face.normal.x * distance, face.center.z + face.normal.z * distance];
      const [px, pz] = at(0.045), [rx, rz] = at(0.085), [lx, lz] = at(0.1);
      add(g, 'sensors', rboxGeo(0.26, 0.13, 0.075, 0.028), pod, px, 0.59, pz, { y: face.yaw }, 'sensors-forward-pod');
      add(g, 'sensors', cylGeo(0.052, 0.052, 0.03, 16).clone().rotateX(Math.PI / 2), mat('sensors', 'aluDark'), rx, 0.59, rz, { y: face.yaw }, 'sensors-forward-ring');
      add(g, 'sensors', lensGeo, lens, lx, 0.59, lz, { y: face.yaw }, 'sensors-forward-lens');
    }
    for (const sx of [-0.55, 0.55]) {
      add(g, 'sensors', rboxGeo(0.24, 0.06, 0.18, 0.02), pod, sx, CARRIER_BOTTOM - 0.035, 0.3, undefined, 'sensors-down-pod');
      for (const dz of [-0.045, 0.045]) {
        add(g, 'sensors', cylGeo(0.034, 0.034, 0.035, 14), mat('sensors', 'aluDark'), sx, CARRIER_BOTTOM - 0.07, 0.3 + dz, undefined, 'sensors-down-ring');
        add(g, 'sensors', cylGeo(0.026, 0.026, 0.02, 14), lens, sx, CARRIER_BOTTOM - 0.088, 0.3 + dz, undefined, 'sensors-down-lens');
      }
    }
    // camera gimbal under the nose; the mount pedestal seats on the belly floor,
    // the arms grip the camera housing and the raised gimbal clears the carrier roof.
    add(g, 'sensors', rboxGeo(0.49, 0.24, 0.16, 0.03), mat('sensors', 'frameMetal'), 0, 0, 0.84, undefined, 'sensors-camera-mount');
    add(g,'sensors',cylGeo(.10,.10,.045,28),mat('sensors','aluDark'),0,.087,.89,undefined,'sensors-gimbal-yaw-bearing');
    for (const sx of [-0.17, 0.17]) {
      add(g, 'sensors', rboxGeo(0.05, 0.28, 0.08, 0.02), mat('sensors', 'aluDark'), sx, 0.04, 0.9, undefined, 'sensors-gimbal-arm');
      add(g, 'sensors', cylGeo(0.055, 0.055, 0.05, 14).clone().rotateZ(Math.PI / 2), mat('sensors', 'frameMetal'), sx, 0.04, 0.9, undefined, 'sensors-gimbal-motor');
    }
    add(g, 'sensors', rboxGeo(0.3, 0.26, 0.28, 0.05), pod, 0, 0.04, 0.92, undefined, 'sensors-camera-housing');
    add(g, 'sensors', cylGeo(0.085, 0.1, 0.13, 22).clone().rotateX(Math.PI / 2), mat('sensors', 'polymerDark'), 0, 0.04, 1.09, undefined, 'sensors-camera-lens-barrel');
    add(g, 'sensors', cylGeo(0.066, 0.066, 0.03, 22).clone().rotateX(Math.PI / 2), lens, 0, 0.04, 1.16, undefined, 'sensors-camera-lens');
    // The drawers face local +Z (left); the nose is local -X.
    const noseRotation=new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0,1,0),-Math.PI/2);
    for(const o of g.children.filter(o=>/^sensors-(camera|gimbal)/.test(o.name))){
      o.position.applyQuaternion(noseRotation);o.quaternion.premultiply(noseRotation);
      if(o.name==='sensors-camera-lens')cameraLenses.push(o);
    }
    add(g,'sensors',rboxGeo(.27,.055,.25,.02),mat('sensors','frameMetal'),0,CARRIER_BOTTOM-.025,0,undefined,'sensors-down-camera-bracket');
    add(g,'sensors',rboxGeo(.24,.15,.22,.035),pod,0,CARRIER_BOTTOM-.105,0,undefined,'sensors-down-camera-housing');
    cameraLenses.push(add(g,'sensors',cylGeo(.058,.058,.035,24),lens,0,CARRIER_BOTTOM-.197,0,undefined,'sensors-down-camera-lens'));
    // Two dedicated alternating navigation lamps beneath the central carrier.
    const bellyRed=addFlightLight(g,'left',0,CARRIER_BOTTOM-.004,.42,.052);bellyRed.geometry=bellyRed.geometry.clone();bellyRed.geometry.scale(1,.10,1);bellyRed.userData.bellyLight='left';
    const bellyGreen=addFlightLight(g,'right',0,CARRIER_BOTTOM-.004,-.42,.052);bellyGreen.geometry=bellyGreen.geometry.clone();bellyGreen.geometry.scale(1,.10,1);bellyGreen.userData.bellyLight='right';
    // Anti-collision beacon (red) and strobe (white double-flash) seat on the roof cap.
    add(g,'sensors',cylGeo(.045,.055,.148,14),mat('sensors','frameMetal'),.34,.9755,0,undefined,'aircraft-beacon-mount');
    addFlightLight(g,'beacon',.34,1.063,0,.030);
    add(g,'sensors',rboxGeo(.075,.145,.065,.008),mat('sensors','frameMetal'),-.34,.975,.02,undefined,'aircraft-strobe-mount');
    addFlightLight(g,'strobe',-.34,1.057,.02,.025);
    // Rear environmental sensor with intake slots on the rear-right angled hull face.
    const envFace = faceGeometry(135 * DEG);
    const envAt = (distance: number): [number, number] => [envFace.center.x + envFace.normal.x * distance, envFace.center.z + envFace.normal.z * distance];
    const [ex, ez] = envAt(0.06), [esx, esz] = envAt(0.09);
    add(g, 'sensors', rboxGeo(0.22, 0.16, 0.06, 0.025), mat('sensors', 'polymer'), ex, 0.52, ez, { y: envFace.yaw }, 'sensors-environment');
    for (let s = 0; s < 3; s += 1) add(g, 'sensors', rboxGeo(0.14, 0.016, 0.02, 0.005), pod, esx, 0.49 + s * 0.03, esz, { y: envFace.yaw }, 'sensors-environment-slot');
  }

  // =====================================================================
  // LANDING GEAR (PartId 'landing'): four articulated legs, springs, skids, rubber pads
  // =====================================================================
  {
    const g = partGroups.landing;
    const alu = mat('landing', 'aluminium');
    const dark = mat('landing', 'aluDark');
    const metal = mat('landing', 'frameMetal');
    const steel = mat('landing', 'steel');
    const rubber = mat('landing', 'rubber');
    const pad = mat('landing', 'feetPad');
    for (const sx of [-1, 1]) {
      // Landing skid tube with rubber end caps
      add(g, 'landing', cylGeo(0.075, 0.075, 2.56, 20).clone().rotateX(Math.PI / 2), alu, sx * 1.34, -1.33, 0, undefined, 'landing-skid');
      for (const sz of [-1, 1]) add(g, 'landing', sphereGeo(0.082), rubber, sx * 1.34, -1.33, sz * 1.29, undefined, 'landing-skid-cap');
      for (const sz of [-1, 1]) {
        const z = sz * 0.61;
        // frame bracket, upper strut, mechanical joint, lower strut, coil spring, foot
        add(g, 'landing', rboxGeo(.54,.09,.24,.025), metal, sx*.83,-.085,z,undefined,'landing-chassis-mount');
        add(g, 'landing', rboxGeo(0.3, 0.24, 0.24, 0.045), dark, sx * 1.06, -0.04, z, undefined, 'landing-bracket');
        for (const s of [-1, 1]) add(g, 'landing', cylGeo(0.034, 0.034, 0.05, 8).clone().rotateZ(Math.PI / 2), steel, sx * 1.19, -0.04 + s * 0.06, z, undefined, 'landing-bracket-bolt');
        const A = new THREE.Vector3(sx * 1.09, -0.14, z);
        const B = new THREE.Vector3(sx * 1.33, -0.78, z);
        // The rod terminates inside the skid clamp, not above the skid.
        const C = new THREE.Vector3(sx * 1.34, -1.33, z);
        const axis = C.clone().sub(B).normalize();
        const span = B.distanceTo(C);
        const at = (distance:number)=>B.clone().addScaledVector(axis,distance);
        const orient = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0,1,0),axis);
        const axial = (radius:number,height:number,center:THREE.Vector3,material:THREE.Material,name:string)=>{
          const m=add(g,'landing',cylGeo(radius,radius,height,24),material,center.x,center.y,center.z,undefined,name);
          m.quaternion.copy(orient);
          return m;
        };
        strut(g, 'landing', A, B, 0.062, alu, 'landing-upper-strut');
        // Continuous piston rod, partly enclosed by the damper body.
        strut(g, 'landing', B, C, 0.048, steel, 'landing-lower-strut');
        add(g, 'landing', cylGeo(0.088, 0.088, 0.12, 16), metal, B.x, B.y, B.z, undefined, 'landing-joint-collar');
        add(g, 'landing', cylGeo(0.03, 0.03, 0.22, 10).clone().rotateX(Math.PI / 2), steel, B.x, B.y, B.z, undefined, 'landing-joint-pin');
        axial(.066,.23,at(.115),dark,'landing-damper-body');
        // Spring ends seat against real modeled discs on the same axis.
        const seatThickness=.046, upper=.065, lower=span-.090;
        axial(.116,seatThickness,at(upper),metal,'landing-upper-spring-seat');
        axial(.116,seatThickness,at(lower),metal,'landing-lower-spring-seat');
        const first=upper+seatThickness/2-.004;
        const last=lower-seatThickness/2+.004;
        const middle=(first+last)/2;
        const springPts: THREE.Vector3[] = [];
        for (let t=0;t<=96;t++) {
          const u=t/96,ang=u*Math.PI*2*5;
          // Local geometry centered on the component, not on the aircraft origin.
          springPts.push(new THREE.Vector3(.087*Math.cos(ang),first+(last-first)*u-middle,.087*Math.sin(ang)));
        }
        const center=at(middle);
        const spring=add(g,'landing',tubeGeo(.016,new THREE.CatmullRomCurve3(springPts),96,8),steel,center.x,center.y,center.z,undefined,'landing-spring');
        spring.quaternion.copy(orient);
        // Lower seat rests on a collar that extends into the clamp around the skid.
        const mountStart=lower+seatThickness/2-.008;
        axial(.075,span-mountStart,at((mountStart+span)/2),dark,'landing-lower-seat-mount');
        add(g, 'landing', rboxGeo(0.2, 0.16, 0.16, 0.03), metal, C.x, C.y, z, undefined, 'landing-skid-clamp');
        add(g, 'landing', cylGeo(0.125, 0.15, 0.075, 20), pad, C.x, -1.435, z, undefined, 'landing-foot-pad');
        add(g, 'landing', cylGeo(0.1, 0.1, 0.035, 18), steel, C.x, -1.39, z, undefined, 'landing-foot-shock-collar');
      }
    }
  }

  // =====================================================================
  // MEDICAL CARGO SYSTEM (PartId 'carrier' + nested rbc, platelets, agitation)
  // =====================================================================
  let carrierMotion:THREE.Group;
  const slideExtensions:{code:'C1'|'C2';mesh:THREE.Mesh;basePosition:THREE.Vector3;baseScale:THREE.Vector3}[]=[];
  const drawerC1 = new THREE.Group(); drawerC1.name = 'Compartment 1 drawer';
  const drawerC2 = new THREE.Group(); drawerC2.name = 'Compartment 2 drawer';
  const displayLabels: Record<'C1' | 'C2', { ctx: CanvasRenderingContext2D | null; tex: THREE.CanvasTexture; value: CompartmentDisplay }> = {
    C1: { ctx: null, tex: null as unknown as THREE.CanvasTexture, value: { text: 'SIM — no sensor', ok: false } },
    C2: { ctx: null, tex: null as unknown as THREE.CanvasTexture, value: { text: 'SIM — no sensor', ok: false } },
  };
  const drawCompartmentDisplay = (code: 'C1' | 'C2') => {
    const item = displayLabels[code];
    if (!item.ctx) return;
    const ctx = item.ctx;
    const v = item.value;
    ctx.fillStyle = '#06121d'; ctx.fillRect(0, 0, 640, 224);
    ctx.fillStyle = '#102a3e'; ctx.fillRect(0, 0, 640, 60);
    ctx.fillStyle = '#8fd4ff'; ctx.font = '700 36px system-ui, sans-serif';
    ctx.fillText(`${code} · ${code === 'C1' ? 'RBC 2–10 °C' : 'PLT 20–24 °C'}`, 20, 44);
    ctx.fillStyle = v.ok ? '#81f0b4' : '#e9c46a'; ctx.font = '700 68px system-ui, sans-serif';
    ctx.fillText(v.text.slice(0, 18), 20, 156);
    ctx.fillStyle = '#7d94ad'; ctx.font = '600 30px system-ui, sans-serif';
    ctx.fillText('SIMULATED / DEMO VALUE', 20, 204);
    item.tex.needsUpdate = true;
  };
  {
    const g = partGroups.carrier;
    const shell = mat('carrier', 'composite');
    const frame = mat('carrier', 'frameMetal');
    const liner = mat('carrier', 'medicalLiner');
    const ins = mat('carrier', 'insulation');
    const alu = mat('carrier', 'aluminium');
    const dark = mat('carrier', 'aluDark');
    const steel = mat('carrier', 'steel');
    // outer insulated enclosure: top, bottom, sides, back
    add(g, 'carrier', rboxGeo(2.05, 0.08, 1.45, 0.05), shell, 0, CARRIER_TOP - 0.04, 0, undefined, 'carrier-top-shell');
    add(g, 'carrier', rboxGeo(2.05, 0.07, 1.45, 0.04), shell, 0, CARRIER_BOTTOM + 0.035, 0, undefined, 'carrier-bottom-shell');
    for (const sx of [-0.99, 0.99]) add(g, 'carrier', rboxGeo(0.07, 0.86, 1.45, 0.03), shell, sx, CARRIER_Y, 0, undefined, 'carrier-side-shell');
    add(g, 'carrier', rboxGeo(1.92, 0.86, 0.07, 0.03), shell, 0, CARRIER_Y, -0.69, undefined, 'carrier-back-shell');
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) add(g, 'carrier', rboxGeo(0.09, 0.98, 0.09, 0.03), frame, sx * 1.0, CARRIER_Y, sz * 0.7, undefined, 'carrier-corner-rail');
    // thermal insulation layer (cream) and medical liner (white) behind the outer shell
    add(g, 'carrier', rboxGeo(1.84, 0.05, 1.28, 0.02), ins, 0, -0.225, -0.02, undefined, 'carrier-top-insulation');
    add(g, 'carrier', rboxGeo(1.84, 0.05, 1.28, 0.02), ins, 0, -1.025, -0.02, undefined, 'carrier-bottom-insulation');
    for (const sx of [-0.92, 0.92]) add(g, 'carrier', rboxGeo(0.05, 0.78, 1.28, 0.02), ins, sx, CARRIER_Y, -0.02, undefined, 'carrier-side-insulation');
    add(g, 'carrier', rboxGeo(1.84, 0.78, 0.05, 0.02), ins, 0, CARRIER_Y, -0.63, undefined, 'carrier-back-insulation');
    add(g, 'carrier', rboxGeo(1.78, 0.03, 1.2, 0.012), liner, 0, -0.262, -0.02, undefined, 'carrier-top-liner');
    add(g, 'carrier', rboxGeo(1.78, 0.03, 1.2, 0.012), liner, 0, -0.988, -0.02, undefined, 'carrier-bottom-liner');
    for (const sx of [-0.878, 0.878]) add(g, 'carrier', rboxGeo(0.03, 0.7, 1.2, 0.012), liner, sx, CARRIER_Y, -0.02, undefined, 'carrier-side-liner');
    add(g, 'carrier', rboxGeo(1.78, 0.7, 0.03, 0.012), liner, 0, CARRIER_Y, -0.593, undefined, 'carrier-back-liner');
    add(g, 'carrier', rboxGeo(0.085, 0.7, 1.2, 0.02), ins, 0, CARRIER_Y, -0.02, undefined, 'carrier-divider-insulation');
    for (const sx of [-0.06, 0.06]) add(g, 'carrier', rboxGeo(0.03, 0.7, 1.2, 0.012), liner, sx, CARRIER_Y, -0.02, undefined, 'carrier-divider-liner');
    // three-layer front frame around the two drawer openings
    for (const [w, h, x, y] of [[2.05, 0.1, 0, -0.17], [2.05, 0.1, 0, -1.06], [0.1, 0.8, -0.975, CARRIER_Y], [0.1, 0.8, 0.975, CARRIER_Y], [0.14, 0.8, 0, CARRIER_Y]] as const) {
      add(g, 'carrier', rboxGeo(w, h, 0.08, 0.025), shell, x, y, 0.695, undefined, 'carrier-front-frame-shell');
    }
    for (const [w, h, x, y] of [[1.9, 0.05, 0, -0.25], [1.9, 0.05, 0, -0.985], [0.05, 0.7, -0.9, CARRIER_Y], [0.05, 0.7, 0.9, CARRIER_Y], [0.07, 0.7, 0, CARRIER_Y]] as const) {
      add(g, 'carrier', rboxGeo(w, h, 0.05, 0.015), ins, x, y, 0.668, undefined, 'carrier-front-frame-insulation');
    }
    // rear cable channel
    add(g, 'carrier', rboxGeo(1.7, 0.07, 0.06, 0.02), mat('carrier', 'cableChannel'), 0, -0.29, -0.55, undefined, 'carrier-cable-channel');
    // slide rails fixed to the enclosure (two rails per side, per bay)
    for (const bayX of [-0.48, 0.48]) for (const sideX of [-0.405, 0.405]) for (const railY of [-0.37, -0.87]) {
      add(g, 'carrier', rboxGeo(0.03, 0.045, 0.96, 0.01), steel, bayX + sideX, railY, -0.02, undefined, 'carrier-drawer-rail');
    }
    const slidingRoot=new THREE.Group();slidingRoot.name='Drawer motion support';partsRoot.add(slidingRoot);slidingRoot.add(drawerC1,drawerC2);
    carrierMotion=slidingRoot;

    const buildDrawer = (code: 'C1' | 'C2', drawer: THREE.Group, x: number, accentKey: 'c1Accent' | 'c2Accent') => {
      for(const sign of [-1,1]){
        const rail=add(g,'carrier',rboxGeo(.038,.055,1,.008),steel,x+sign*.41,-.875,.05,undefined,`carrier-drawer-${code}-telescopic-rail`);
        slideExtensions.push({code,mesh:rail,basePosition:rail.position.clone(),baseScale:rail.scale.clone()});
      }
      const accent = mat(code === 'C1' ? 'carrier' : 'carrier', accentKey);
      // front door panel (outer shell material: removed by the section plane)
      add(drawer, 'carrier', rboxGeo(.93,.79,.075,.028), shell, x, CARRIER_Y, 0.7, undefined, `carrier-drawer-${code}-front`);
      // compartment ID band with printed label
      add(drawer, 'carrier', rboxGeo(0.64, 0.115, 0.025, 0.02), accent, x, CARRIER_Y + 0.21, 0.75, undefined, `carrier-drawer-${code}-id-band`);
      const label = canvasTexture(1024, 184, (ctx) => {
        ctx.clearRect(0, 0, 1024, 184);
        // White text on the dark blue C1 band, near-black text on the light orange C2 band.
        ctx.fillStyle = code === 'C1' ? '#ffffff' : '#1a1206';
        ctx.font = '900 112px Arial, sans-serif';
        ctx.fillText(code === 'C1' ? 'C1 · RED CELLS' : 'C2 · PLATELETS', 32, 108, 960);
        ctx.font = '700 64px system-ui, sans-serif';
        ctx.fillStyle = code === 'C1' ? '#e3ebf5' : '#2a1c08';
        ctx.fillText(code === 'C1' ? '2–10 °C · INSULATED' : '20–24 °C · AGITATED', 36, 170, 956);
      });
      const bandMesh = add(drawer, 'carrier', new THREE.PlaneGeometry(0.6, 0.105), decalMaterial(label.tex), x, CARRIER_Y + 0.21, 0.765, undefined, `carrier-drawer-${code}-label`);
      bandMesh.castShadow = false;
      // temperature display (simulated / DEMO value only)
      add(drawer, 'carrier', rboxGeo(0.4, 0.17, 0.035, 0.02), mat('carrier', 'polymerDark'), x, CARRIER_Y - 0.17, 0.748, undefined, `carrier-drawer-${code}-display-bezel`);
      const disp = canvasTexture(640, 224, (ctx) => {
        ctx.fillStyle = '#06121d'; ctx.fillRect(0, 0, 640, 224);
        ctx.fillStyle = '#e9c46a'; ctx.font = '700 60px system-ui, sans-serif';
        ctx.fillText('SIM — no sensor', 20, 140);
      });
      displayLabels[code] = { ctx: disp.ctx, tex: disp.tex, value: { text: 'SIM — no sensor', ok: false } };
      const dispMesh = add(drawer, 'carrier', new THREE.PlaneGeometry(0.34, 0.12), screenMaterial(disp.tex), x, CARRIER_Y - 0.17, 0.768, undefined, `carrier-drawer-${code}-display`);
      dispMesh.castShadow = false;
      // Pull handle: each post seats on a broad mounting boss fixed to the door skin.
      // The bosses overlap the door face and the posts overlap the bosses, avoiding
      // the detached/floating-handle appearance at normal viewing distance.
      for (const s of [-0.19, 0.19]) {
        add(drawer, 'carrier', cylGeo(0.052, 0.052, 0.026, 20).clone().rotateX(Math.PI / 2), dark,
          x + s, CARRIER_Y - 0.02, 0.746, undefined, `carrier-drawer-${code}-handle-mount`);
        add(drawer, 'carrier', cylGeo(0.012, 0.012, 0.012, 12).clone().rotateX(Math.PI / 2), steel,
          x + s, CARRIER_Y - 0.02, 0.762, undefined, `carrier-drawer-${code}-handle-fastener`);
        add(drawer, 'carrier', rboxGeo(0.055, 0.055, 0.09, 0.018), dark,
          x + s, CARRIER_Y - 0.02, 0.77, undefined, `carrier-drawer-${code}-handle-post`);
      }
      add(drawer, 'carrier', rboxGeo(0.46, 0.065, 0.065, 0.025), alu,
        x, CARRIER_Y - 0.02, 0.8, undefined, `carrier-drawer-${code}-handle`);
      // Four recessed door fasteners visibly tie the panel to its sliding frame.
      for (const sx of [-0.405, 0.405]) for (const sy of [-0.335, 0.335]) {
        add(drawer, 'carrier', cylGeo(0.018, 0.018, 0.012, 12).clone().rotateX(Math.PI / 2), steel,
          x + sx, CARRIER_Y + sy, 0.742, undefined, `carrier-drawer-${code}-door-fastener`);
      }
      // tamper-evident latch and seal
      // Lock and seal sit above the compartment ID band, not through it.
      add(drawer, 'carrier', cylGeo(0.055, 0.055, 0.05, 16).clone().rotateX(Math.PI / 2), steel, x + 0.34, CARRIER_Y + 0.33, 0.75, undefined, `carrier-drawer-${code}-lock`);
      add(drawer, 'carrier', rboxGeo(0.02, 0.06, 0.02, 0.005), mat('carrier', 'polymerDark'), x + 0.34, CARRIER_Y + 0.33, 0.78, undefined, `carrier-drawer-${code}-key-slot`);
      add(drawer, 'carrier', rboxGeo(0.085, 0.115, 0.022, 0.008), mat('carrier', 'red'), x + 0.23, CARRIER_Y + 0.33, 0.75, undefined, `carrier-drawer-${code}-tamper-seal`);
      // Compression gasket and two latch keepers, not fictitious hinges on a sliding drawer.
      for(const sx of [-.43,.43])add(drawer,'carrier',rboxGeo(.035,.73,.04,.008),mat('carrier','seal'),x+sx,CARRIER_Y,.655,undefined,`carrier-drawer-${code}-seal-side`);
      for(const sy of [-.35,.35])add(drawer,'carrier',rboxGeo(.86,.035,.04,.008),mat('carrier','seal'),x,CARRIER_Y+sy,.655,undefined,`carrier-drawer-${code}-seal-edge`);
      for(const sx of [-.33,.33])add(drawer,'carrier',rboxGeo(.10,.04,.07,.008),steel,x+sx,CARRIER_Y-.34,.735,undefined,`carrier-drawer-${code}-latch-keeper`);
      // inner tray, moving carriage rails, pulling the removable container out
      add(drawer, 'carrier', rboxGeo(0.8, 0.045, 1.0, 0.02), alu, x, -0.955, -0.03, undefined, `carrier-drawer-${code}-tray`);
      for (const s of [-0.4, 0.4]) {
        add(drawer, 'carrier', rboxGeo(0.03, 0.2, 1.0, 0.012), dark, x + s, -0.84, -0.03, undefined, `carrier-drawer-${code}-tray-side`);
      }
      add(drawer, 'carrier', rboxGeo(0.8, 0.2, 0.03, 0.012), dark, x, -0.84, -0.53, undefined, `carrier-drawer-${code}-tray-back`);
      for (const s of [-0.43, 0.43]) for (const railY of [-0.37, -0.87]) {
        add(drawer, 'carrier', rboxGeo(0.04, 0.06, 0.6, 0.015), dark, x + s, railY, 0.02, undefined, `carrier-drawer-${code}-carriage`);
      }
    };
    buildDrawer('C1', drawerC1, -0.48, 'c1Accent');
    buildDrawer('C2', drawerC2, 0.48, 'c2Accent');

    const hollowContainer=(g:THREE.Group,part:'rbc'|'platelets',x:number,y:number)=>{
      const shell=mat(part,'containerShell'),liner=mat(part,'medicalLiner');
      const h=.48;
      add(g,part,rboxGeo(.76,.05,.92,.018),shell,x,y-h/2+.025,-.03,undefined,part+'-container');
      for(const side of [-1,1]){
        add(g,part,rboxGeo(.028,h,.92,.009),shell,x+side*.364,y,-.03,undefined,part+'-side-wall');
        add(g,part,rboxGeo(.020,h-.055,.81,.006),liner,x+side*.304,y+.02,-.03,undefined,part+'-side-liner');
        add(g,part,rboxGeo(.041,h-.03,.86,.008),mat(part,'insulation'),x+side*.329,y,-.03,undefined,part+'-side-insulation');
        add(g,part,rboxGeo(.67,h,.028,.009),shell,x,y,-.03+side*.446,undefined,part+'-end-wall');
        add(g,part,rboxGeo(.59,h-.055,.020,.006),liner,x,y+.02,-.03+side*.383,undefined,part+'-end-liner');
        add(g,part,rboxGeo(.62,h-.03,.042,.008),mat(part,'insulation'),x,y,-.03+side*.416,undefined,part+'-end-insulation');
      }
      add(g,part,rboxGeo(.63,.035,.80,.008),mat(part,'insulation'),x,y-h/2+.065,-.03,undefined,part+'-bottom-insulation');
      add(g,part,rboxGeo(.60,.02,.76,.008),liner,x,y-h/2+.09,-.03,undefined,part+'-inner-floor');
      for(const side of [-1,1]){
        add(g,part,rboxGeo(.035,.022,.90,.006),mat(part,'seal'),x+side*.355,y+h/2,-.03,undefined,part+'-lid-gasket-side');
        add(g,part,rboxGeo(.70,.022,.035,.006),mat(part,'seal'),x,y+h/2,-.03+side*.437,undefined,part+'-lid-gasket-end');
      }
    };
    // ---- C1 removable insulated container (PartId 'rbc') ----
    const c1 = partGroups.rbc;
    drawerC1.add(c1);
    hollowContainer(c1,'rbc',-.48,-.66);
    // Concealed base pad supports the C1 container on the drawer tray.
    add(c1, 'rbc', rboxGeo(0.72, 0.034, 0.86, 0.012), mat('rbc', 'insulation'), -0.48, -0.915, -0.03, undefined, 'rbc-base-pad');
    add(c1, 'rbc', rboxGeo(0.8, 0.07, 0.96, 0.03), mat('rbc', 'containerLid'), -0.48, -0.385, -0.03, undefined, 'rbc-lid');
    add(c1, 'rbc', rboxGeo(0.3, 0.05, 0.05, 0.02), mat('rbc', 'polymerDark'), -0.48, -0.34, -0.28, undefined, 'rbc-lid-handle');
    for (const s of [-0.2, 0.2]) add(c1, 'rbc', rboxGeo(0.09, 0.085, 0.03, 0.012), mat('rbc', 'aluDark'), -0.48 + s, -0.4, 0.435, undefined, 'rbc-lid-latch');
    add(c1, 'rbc', rboxGeo(0.7, 0.06, 0.86, 0.02), mat('rbc', 'c1Accent'), -0.48, -0.77, -0.03, undefined, 'rbc-cold-pack');
    const c1label = canvasTexture(512, 168, (ctx) => {
      ctx.clearRect(0, 0, 512, 168);
      ctx.fillStyle = '#1d52c4'; ctx.fillRect(0, 0, 512, 168);
      ctx.fillStyle = '#ffffff'; ctx.font = '800 68px system-ui, sans-serif'; ctx.fillText('C1 · RBC', 28, 80);
      ctx.font = '600 36px system-ui, sans-serif'; ctx.fillText('INSULATED CONTAINER', 28, 136);
    });
    const c1labelMesh = add(c1, 'rbc', new THREE.PlaneGeometry(0.4, 0.13), decalMaterial(c1label.tex), -0.48, -0.62, 0.433, undefined, 'rbc-label');
    c1labelMesh.castShadow = false;

    // ---- C2 removable insulated container + agitation module ----
    const c2 = partGroups.platelets;
    const ag = partGroups.agitation;
    drawerC2.add(c2);
    drawerC2.add(ag);
    add(ag, 'agitation', rboxGeo(0.72, 0.06, 0.88, 0.025), mat('agitation', 'agitationUnit'), 0.48, -0.922, -0.03, undefined, 'agitation-platform');
    // Motor and eccentric weight stay below the C2 inner floor, inside the base insulation.
    add(ag, 'agitation', cylGeo(0.07, 0.07, 0.06, 16), mat('agitation', 'frameMetal'), 0.2, -0.915, -0.36, undefined, 'agitation-motor');
    add(ag, 'agitation', cylGeo(0.035, 0.035, 0.04, 14), mat('agitation', 'steel'), 0.2, -0.905, -0.36, { z: Math.PI / 2 }, 'agitation-weight');
    hollowContainer(c2,'platelets',.48,-.68);
    add(c2, 'platelets', rboxGeo(0.8, 0.07, 0.96, 0.03), mat('platelets', 'containerLid'), 0.48, -0.405, -0.03, undefined, 'platelets-lid');
    add(c2, 'platelets', rboxGeo(0.3, 0.05, 0.05, 0.02), mat('platelets', 'polymerDark'), 0.48, -0.36, -0.28, undefined, 'platelets-lid-handle');
    for (const s of [-0.2, 0.2]) add(c2, 'platelets', rboxGeo(0.09, 0.085, 0.03, 0.012), mat('platelets', 'aluDark'), 0.48 + s, -0.42, 0.435, undefined, 'platelets-lid-latch');
    add(c2, 'platelets', rboxGeo(0.7, 0.025, 0.86, 0.012), mat('platelets', 'c2Accent'), 0.48, -0.87, -0.03, undefined, 'platelets-agitator-pad');
    const c2label = canvasTexture(512, 168, (ctx) => {
      ctx.clearRect(0, 0, 512, 168);
      ctx.fillStyle = '#e3a33e'; ctx.fillRect(0, 0, 512, 168);
      ctx.fillStyle = '#1a1206'; ctx.font = '800 64px system-ui, sans-serif'; ctx.fillText('C2 · PLT', 28, 80);
      ctx.font = '600 36px system-ui, sans-serif'; ctx.fillText('INSULATED CONTAINER', 28, 136);
    });
    const c2labelMesh = add(c2, 'platelets', new THREE.PlaneGeometry(0.4, 0.13), decalMaterial(c2label.tex), 0.48, -0.62, 0.433, undefined, 'platelets-label');
    c2labelMesh.castShadow = false;

    // ---- temperature probes (PartId 'sensors', move with their drawers) ----
    const probe = (host: THREE.Group, x: number) => {
      const sensorPart: PartId = 'sensors';
      const probeGroup=new THREE.Group();host.add(probeGroup);probeGroups.push(probeGroup);tagged.get(sensorPart)!.add(probeGroup);
      const g1 = addTagged(probeGroup, sensorPart, cylGeo(0.022, 0.022, 0.22, 10), mat(sensorPart, 'probeSteel'), x, -0.5, 0.26, undefined, 'sensors-probe');
      g1.castShadow = false;
      const tip = addTagged(probeGroup, sensorPart, sphereGeo(0.032, 10, 8), mat(sensorPart, 'probeSteel'), x, -0.62, 0.26, undefined, 'sensors-probe-tip');
      tip.castShadow = false;
    };
    probe(drawerC1, -0.24);
    probe(drawerC2, 0.24);

  }

  // Endpoint-owned schematic harness. Ports are children of their actual host meshes;
  // no wire is left behind if a host is hidden, removed or individually moved.
  const wiringRoot=new THREE.Group();wiringRoot.name='Connector-bound visual harness';partsRoot.add(wiringRoot);
  const connections:{id:string;from:THREE.Object3D;to:THREE.Object3D;mesh:THREE.Mesh}[]=[];
  const findMesh=(name:string)=>{const m=root.getObjectByName(name);if(!m)throw new Error('Missing visual anchor host '+name);return m};
  const port=(hostName:string,id:string,x:number,y:number,z:number)=>{
    const host=findMesh(hostName),part=host.userData.part as PartId;
    const external=/navigation-(console-base|gnss-mast|telemetry-base|compass)$/.test(hostName);
    return add(host,part,rboxGeo(.055,.045,.048,.008),mat(part,external?'rubber':'connectorYellow'),x,y,z,undefined,id);
  };
  const link=(id:string,from:THREE.Object3D,to:THREE.Object3D,preset:string,radius=.016)=>{
    const part=from.userData.part as PartId;
    const mesh=add(wiringRoot,part,new THREE.BufferGeometry(),mat(part,preset),0,0,0,undefined,id);mesh.userData.connection=true;mesh.userData.radius=radius;
    mesh.castShadow=false;connections.push({id,from,to,mesh});
    const sleeve=add(wiringRoot,part,new THREE.BufferGeometry(),mat(part,'cableChannel'),0,0,0,undefined,id+'-protective-sleeve');
    sleeve.userData.sleeveFor=id;sleeve.castShadow=false;mesh.userData.sleeve=sleeve;
  };
  for(let i=0;i<6;i++){
    const n=i+1;
    motorUnits[i].rotation.y=-station(i).a;
    for(let j=0;j<3;j++){
      const z=(j-1)*.072;
      const from=port('esc-'+n+'-board','esc-'+n+'-phase-port-'+j,.27,.04,z);
      const to=port('motor-'+n+'-can','motor-'+n+'-visual-port-'+j,-.235,-.065,z);
      link('phase-link-'+n+'-'+j,from,to,['wireGrey','wireYellow','wireWhite'][j],.0065);
    }
    for(let j=0;j<2;j++){
      const from=port('battery-pdb','pdb-branch-'+n+'-'+j,-.27+i*.105,.036,j===0?-.09:.09);
      const to=port('esc-'+n+'-board','esc-'+n+'-supply-port-'+j,-.27,.04,j===0?-.08:.08);
      link('power-link-'+n+'-'+j,from,to,j===0?'wireRed':'wireBlack',.009);
    }
    const from=port('controller-fc-board','controller-visual-output-'+n,-.25+i*.095,.035,.30);
    const to=port('esc-'+n+'-board','esc-'+n+'-command-port',-.27,.04,0);
    link('command-link-'+n,from,to,'wireWhite',.005);
    link('signal-return-'+n,port('controller-fc-board','controller-visual-return-'+n,-.25+i*.095,.035,.235),port('esc-'+n+'-board','esc-'+n+'-return-port',-.23,.04,.025),'wireBlack',.005);
  }
  // Illustrative internal interconnects; no actual pin numbering or electrical specifications.
  const connectHosts=(id:string,a:string,ap:[number,number,number],b:string,bp:[number,number,number],color:string,r=.015)=>{
    link(id,port(a,id+'-a',...ap),port(b,id+'-b',...bp),color,r);
  };
  connectHosts('pack-to-pdb-positive','battery-main-connector',[0,0,.04],'battery-pdb',[.30,.035,-.06],'wireRed',.023);
  connectHosts('pack-to-pdb-negative','battery-main-connector',[0,0,-.04],'battery-pdb',[.30,.035,.06],'wireBlack',.023);
  connectHosts('pdb-to-controller','battery-pdb',[-.30,.03,0],'controller-fc-board',[.26,.035,.29],'wireRed');
  connectHosts('pdb-to-controller-return','battery-pdb',[-.30,.03,.07],'controller-fc-board',[.26,.035,.23],'wireBlack');
  connectHosts('imu-to-motherboard','controller-imu-board',[.075,.015,0],'controller-fc-board',[-.20,.035,.19],'wireGrey',.008);
  connectHosts('controller-to-telemetry','controller-fc-board',[-.28,.035,-.25],'navigation-telemetry-module',[0,0,.12],'wireBlack');
  connectHosts('controller-to-gnss','controller-fc-board',[.1,.035,-.29],'navigation-gnss-receiver',[0,.025,.12],'wireGrey');
  connectHosts('controller-to-receiver','controller-fc-board',[.26,.035,.12],'navigation-rc-receiver',[-.1,.025,0],'wireWhite');
  connectHosts('controller-to-console','controller-fc-board',[0,.035,.29],'navigation-console-base',[0,-.02,-.15],'wireGrey');
  connectHosts('gnss-coax','navigation-gnss-receiver',[.13,.03,.04],'navigation-gnss-mast',[0,-.1,0],'wireBlack');
  connectHosts('telemetry-coax','navigation-telemetry-module',[-.16,0,0],'navigation-telemetry-base',[0,-.04,0],'wireBlack');
  connectHosts('compass-link','navigation-compass',[-.06,.02,0],'controller-fc-board',[.22,.035,-.25],'wireGrey');
  connectHosts('bms-visual-link','battery-bms',[.20,.025,0],'battery-pack',[.30,.18,-.30],'wireGrey');
  // Antenna elements have a deliberate, insulated tip rather than an unconnected cable.
  for(const side of [-1,1]){
    const host=findMesh('navigation-rc-receiver');
    const x=side*.08;
    const tail=port('navigation-rc-receiver','rc-antenna-feed-'+side,x,.03,.075);
    const tip=add(host,'navigation',sphereGeo(.025),mat('navigation','rubber'),x+side*.14,.16,.04,undefined,'rc-antenna-insulated-tip-'+side);
    link('rc-antenna-element-'+side,tail,tip,'wireBlack',.011);
  }
  const channel=findMesh('carrier-cable-channel');
  for(const [i,group] of probeGroups.entries()){
    const tip=group.getObjectByName('sensors-probe')!;
    const feed=add(tip,'sensors',rboxGeo(.045,.035,.045,.008),mat('sensors','polymerDark'),0,.11,0,undefined,'probe-feed-'+i);
    const receiver=add(channel,'carrier',rboxGeo(.07,.045,.05,.008),mat('carrier','connectorYellow'),i===0?-.2:.2,0,.035,undefined,'probe-channel-port-'+i);
    link('temperature-probe-link-'+i,feed,receiver,'wireWhite',.012);
  }
  connectHosts('sensor-channel-link','carrier-cable-channel',[0,0,-.02],'controller-fc-board',[-.12,.035,.29],'wireGrey');
  connectHosts('camera-data-power-loom','controller-fc-board',[-.26,.03,.20],'sensors-camera-housing',[0,.11,-.10],'wireGrey',.020);
  connectHosts('environment-sensor-loom','controller-fc-board',[-.19,.03,-.25],'sensors-environment',[0,0,-.021],'wireGrey',.012);
  const sensorPods=partGroups.sensors.children.filter(o=>o.name==='sensors-forward-pod'||o.name==='sensors-down-pod');
  sensorPods.forEach((pod,i)=>{
    const feed=pod.name==='sensors-forward-pod'
      ? add(pod,'sensors',rboxGeo(.065,.045,.04,.009),mat('sensors','rubber'),0,0,-.035,undefined,'sensor-bulkhead-plug-'+i)
      : add(pod,'sensors',rboxGeo(.065,.032,.045,.009),mat('sensors','rubber'),0,.018,0,undefined,'sensor-bulkhead-plug-'+i);
    const upstream=port('controller-fc-board','controller-sensor-bus-'+i,-.21+i*.12,.035,-.26);
    link('sensor-pod-loom-'+i,upstream,feed,'wireGrey',.014);
  });
  // Removable service assemblies with stable IDs and individual subcomponents.
  const serviceGroups:{id:string;part:PartId;group:THREE.Group;label:string;motion?:keyof ServiceAccess;lift?:number}[]=[];
  const module=(parent:THREE.Group,part:PartId,id:string,label:string,match:(o:THREE.Object3D)=>boolean,motion?:keyof ServiceAccess,lift=0)=>{
    const group=new THREE.Group();group.name=label;
    const items=parent.children.filter(match);
    if(items.length){for(const o of items)group.position.add(o.position);group.position.multiplyScalar(1/items.length);}
    parent.add(group);for(const o of items){o.position.sub(group.position);group.add(o);}
    serviceGroups.push({id:part+':module-'+id,part,group,label,motion,lift});return group;
  };
  module(partGroups.frame,'frame','roof','Avionics roof and weather skirt',o=>/^frame-top-(cap|chamfer)$|^frame-roof-fastener-/.test(o.name),'avionics',.82);
  const roofEquipment=module(partGroups.navigation,'navigation','roof-equipment','Roof-mounted display and antennas',o=>!/^navigation-(gnss-receiver|gnss-shield|gnss-ufl|telemetry-module|telemetry-label|radio-mount|rc-receiver|rc-chip)(-standoff-\d+)?$/.test(o.name),'avionics',.82);
  module(roofEquipment,'navigation','gnss-mast','GNSS antenna and mast',o=>/^navigation-gnss-(mast|collar|antenna|patch)$/.test(o.name));
  module(roofEquipment,'navigation','compass','Compass and sealed radome',o=>/^navigation-compass/.test(o.name));
  module(roofEquipment,'navigation','whip','Telemetry antenna and bulkhead',o=>/^navigation-telemetry-(base|coil|whip)$/.test(o.name));
  module(partGroups.navigation,'navigation','radio','Telemetry radio and mounting bracket',o=>/^navigation-(telemetry-module|telemetry-label|radio-mount)$/.test(o.name));
  module(partGroups.navigation,'navigation','gnss-receiver','GNSS receiver module',o=>/^navigation-gnss-(receiver|shield|ufl)$/.test(o.name));
  module(partGroups.navigation,'navigation','rc','RC receiver module',o=>/^navigation-rc-/.test(o.name));
  module(drawerC1,'carrier','C1-drawer','C1 removable drawer carriage',o=>o.userData.part==='carrier');
  module(drawerC2,'carrier','C2-drawer','C2 removable drawer carriage',o=>o.userData.part==='carrier');
  module(partGroups.battery,'battery','cassette-cover','Battery cassette cover',o=>o.name==='battery-enclosure-lid','battery',.34);
  module(partGroups.battery,'battery','pack','Provisional battery pack and retention',o=>/^battery-(pack|cell-|strap|busbar)/.test(o.name));
  module(partGroups.battery,'battery','bms','Battery management module',o=>/^battery-(bms|balance-plug)/.test(o.name));
  module(partGroups.battery,'battery','pdb','Distribution board and terminals',o=>/^battery-pdb/.test(o.name));
  const mainboard=module(partGroups.controller,'controller','motherboard','Flight controller motherboard',o=>!/^controller-(standoff|damping-ball|imu)/.test(o.name));
  const imu=module(partGroups.controller,'controller','imu','IMU module (inertial measurement unit)',o=>/^controller-imu/.test(o.name));
  imu.position.sub(mainboard.position);mainboard.add(imu);
  module(partGroups.rbc,'rbc','lid','C1 insulated removable lid',o=>/^rbc-lid(?!-gasket)/.test(o.name),'C1Lid',.46);
  module(partGroups.platelets,'platelets','lid','C2 insulated removable lid',o=>/^platelets-lid(?!-gasket)/.test(o.name),'C2Lid',.46);
  module(partGroups.sensors,'sensors','beacon-strobe','Beacon and strobe roof mounts',o=>/^(aircraft-(beacon|strobe)-mount|flight-light-(beacon|strobe))$/.test(o.name),'avionics',.82);
  for(let i=0;i<6;i++){
    module(escUnits[i],'esc','cover-'+(i+1),'ESC '+(i+1)+' heatsink cover',o=>/case-lid|external-fin/.test(o.name),'esc',.35);
    module(armUnits[i],'arms','raceway-'+(i+1),'Arm '+(i+1)+' wiring raceway lid',o=>/raceway-lid/.test(o.name)||o.userData.lidMounted===true||/-(nav|front|rear)-light-housing$/.test(o.name),'esc',ARM_COVER_LIFT);
  }
  // The drawers share the carrier pose but are not hidden by its group.
  for(const drawer of [drawerC1,drawerC2]) drawer.traverse(o=>{if(o.userData.part==='carrier')tagged.get('carrier')!.add(o)});
  const components:VisualComponent[]=[];
  const detailObjects=new Map<string,THREE.Object3D>();
  const detailBase=new Map<string,{position:THREE.Vector3;quaternion:THREE.Quaternion;scale:THREE.Vector3;material?:THREE.Material}>();
  const counts=new Map<string,number>();
  const register=(id:string,part:PartId,label:string,kind:VisualComponent['kind'],object:THREE.Object3D,station?:number)=>{
    if(detailObjects.has(id))throw new Error('Duplicate visual id '+id);
    components.push({id,part,label,kind,station});detailObjects.set(id,object);object.userData.component=id;
    detailBase.set(id,{position:object.position.clone(),quaternion:object.quaternion.clone(),scale:object.scale.clone(),material:object instanceof THREE.Mesh?object.material:undefined});
  };
  const stationGroups=[['arms',armUnits],['esc',escUnits],['motors',motorUnits],['propellers',rotorUnits]] as const;
  for(const [part,units] of stationGroups)units.forEach((unit,i)=>register(part+':station-'+(i+1),part,unit.name,'assembly',unit,i+1));
  for(const item of serviceGroups)register(item.id,item.part,item.label,'assembly',item.group);
  root.traverse(object=>{
    if(!(object instanceof THREE.Mesh))return;
    const part=object.userData.part as PartId;if(!part)return;
    const name=object.name.replace(/[^a-zA-Z0-9_.:-]/g,'-');
    const base=part+':'+name;const n=(counts.get(base)??0)+1;counts.set(base,n);
    register(base+':'+n,part,object.name.replace(/-/g,' ')+(n>1?' #'+n:''),object.userData.connection||object.userData.sleeveFor?'connection':'detail',object);
  });
  // Production handoff metadata: identify mechanical parents and schematic connector endpoints.
  const connectionByMesh=new Map(connections.map(c=>[c.mesh,c]));
  const connectionById=new Map(connections.map(c=>[c.id,c]));
  for(const c of components){
    const obj=detailObjects.get(c.id)!;
    for(let parent=obj.parent;parent;parent=parent.parent){if(parent.userData.component){c.parentId=parent.userData.component;break;}}
    if(obj instanceof THREE.Mesh){const m=obj.material as THREE.Material;c.material=m.name||'identification/display surface';}
    const link=connectionByMesh.get(obj as THREE.Mesh);
    if(link){c.fromId=link.from.userData.component;c.toId=link.to.userData.component;}
    const protectedLink=connectionById.get(obj.userData.sleeveFor);
    if(protectedLink){c.protects=protectedLink.mesh.userData.component;c.fromId=protectedLink.from.userData.component;c.toId=protectedLink.to.userData.component;}
  }
  let visualEdits:VisualEdits={};
  const editedMaterials=new Map<string,THREE.MeshStandardMaterial>();
  const isVisible=(o:THREE.Object3D)=>{for(let p:THREE.Object3D|null=o;p;p=p.parent)if(!p.visible)return false;return true};
  const routeCache=new Map<string,string>();
  const refreshWires=()=>{
    root.updateMatrixWorld(true);
    const inverse=wiringRoot.matrixWorld.clone().invert();
    for(const c of connections){
      c.mesh.visible=explodeValue===0&&visualEdits[c.mesh.userData.component]?.installed!==false&&isVisible(c.from)&&isVisible(c.to);
      const sleeve=c.mesh.userData.sleeve as THREE.Mesh;
      const external=/^(phase-link|power-link|command-link|signal-return)/.test(c.id);
      sleeve.visible=c.mesh.visible&&visualEdits[sleeve.userData.component]?.installed!==false&&viewMode==='standard'&&!(external&&accessSlide.esc>.1)&&!(!external&&accessSlide.avionics>.1);
      if(!c.mesh.visible){sleeve.visible=false;continue;}
      const a=c.from.getWorldPosition(new THREE.Vector3()).applyMatrix4(inverse),b=c.to.getWorldPosition(new THREE.Vector3()).applyMatrix4(inverse);
      const signature=[...a.toArray(),...b.toArray()].map(v=>v.toFixed(5)).join(',');
      if(routeCache.get(c.id)===signature)continue;
      routeCache.set(c.id,signature);
      const delta=b.clone().sub(a);
      const mid1=a.clone().addScaledVector(delta,.28),mid2=a.clone().addScaledVector(delta,.75);
      // Modest curved service bend, bounded by length; visual routing only.
      const lift=Math.min(.07,delta.length()*.12);mid1.y+=lift;mid2.y+=lift;
      let route=[a,mid1,mid2,b];
      const radialId=c.id.match(/^(phase|power|command)-link-(\d+)|^(signal)-return-(\d+)/);
      if(radialId&&Number(radialId[2]??radialId[4])>=1&&Number(radialId[2]??radialId[4])<=6){
        const {ux,uz}=station(Number(radialId[2]??radialId[4])-1);
        const kind=radialId[1]??radialId[3],lane=kind==='phase'?(Number(c.id.split('-').at(-1))-1)*.031:kind==='power'?(c.id.endsWith('-0')?-.039:.039):kind==='signal'?-.013:.013;
        const guide=(r:number)=>new THREE.Vector3(ux*r-uz*lane,.434,uz*r+ux*lane);
        if(kind!=='phase')route=[a,guide(.78),guide(1.25),b];
        else route=[a,guide(1.99),guide(2.43),b];
      }
      const curve=new THREE.CatmullRomCurve3(route);
      c.mesh.geometry.dispose();c.mesh.geometry=tubeGeo(c.mesh.userData.radius,curve,24,6);
      sleeve.geometry.dispose();sleeve.geometry=tubeGeo(c.mesh.userData.radius+(external?.005:.017),curve,24,8);
      c.mesh.userData.endpoints=[a.toArray(),b.toArray()];c.mesh.userData.route=route.map(p=>p.toArray());
    }
  };
  const applyDetails=()=>{
    for(const component of components){
      const obj=detailObjects.get(component.id)!,base=detailBase.get(component.id)!,edit=visualEdits[component.id]??visualDefault();
      if(component.kind==='assembly'){
        const service=serviceGroups.find(s=>s.id===component.id);
        if(service){obj.position.copy(base.position);obj.quaternion.copy(base.quaternion);obj.scale.copy(base.scale);if(service.motion)obj.position.y+=(service.lift??0)*accessSlide[service.motion];}
        obj.position.add(new THREE.Vector3(edit.x,edit.y,edit.z));obj.rotation.y+=edit.angle*DEG;obj.scale.multiplyScalar(edit.scale);
      }else if(component.kind!=='connection'){
        obj.position.copy(base.position).add(new THREE.Vector3(edit.x,edit.y,edit.z));obj.quaternion.copy(base.quaternion).multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0,1,0),edit.angle*DEG));obj.scale.copy(base.scale).multiplyScalar(edit.scale);
      }
      const groupOn=installed[component.part]&&!hiddenSet.includes(component.part)&&(!isolatePart||isolatePart===component.part);
      obj.visible=groupOn&&edit.installed;
      if(obj instanceof THREE.Mesh&&base.material instanceof THREE.MeshStandardMaterial){
        let color=edit.color;
        for(let parent=obj.parent;!color&&parent;parent=parent.parent){const parentId=parent.userData.component;if(parentId)color=visualEdits[parentId]?.color??''}
        if(color){
          let m=editedMaterials.get(component.id);
          if(!m){m=base.material.clone();editedMaterials.set(component.id,m);allMats.add(m)}
          m.copy(base.material);m.color.set(color);obj.material=m;
        }else obj.material=base.material;
      }
    }
    for(const {code,mesh,basePosition,baseScale} of slideExtensions){const travel=drawerSlide[code]*DRAWER_TRAVEL;mesh.position.copy(basePosition);mesh.position.z+=travel/2;mesh.scale.copy(baseScale);mesh.scale.z*=1+travel;}
    refreshWires();
  };

  // ---------- visibility / transform state ----------
  let installed: Record<PartId, boolean> = Object.fromEntries(PARTS.map((p) => [p.id, true])) as Record<PartId, boolean>;
  let hiddenSet: readonly PartId[] = [];
  let isolatePart: PartId | null = null;
  let explodeValue = 0;
  let wireframeOn = false;
  let viewMode: ViewMode = 'standard';
  let sectionValue = 0.35;
  const sectionPlane = new THREE.Plane(new THREE.Vector3(0, 0, -1), 0.4);
  let accessTarget=closedAccess();
  let accessSlide:Record<keyof ServiceAccess,number>={avionics:0,battery:0,esc:0,C1Lid:0,C2Lid:0};
  let drawerTarget = { C1: 0, C2: 0 };
  let drawerSlide = { C1: 0, C2: 0 };
  const rotorAngles = new Array<number>(6).fill(0);
  let lastParts: Assembly | undefined;
  let clock = 0;
  let appliedMode: ViewMode | null = null;

  const partDefaultColor = Object.fromEntries(PARTS.map((p) => [p.id, p.color])) as Record<PartId, string>;
  const subUnits: Partial<Record<PartId, THREE.Group[]>> = { arms: armUnits, motors: motorUnits, propellers: rotorUnits, esc: escUnits };
  const subBase = {} as Record<string, THREE.Vector3>;
  const subRotation = new Map<string,number>();
  for (const key of SUB_PART_IDS) {
    for (const unit of subUnits[key]!) {
      const base = (unit.userData.base as THREE.Vector3).clone();
      subBase[unit.uuid] = base;subRotation.set(unit.uuid,unit.rotation.y);
    }
  }

  let configurationDepth=0,transformsPending=false;
  const applyTransforms = () => {
    if(configurationDepth){transformsPending=true;return;}
    transformsPending=false;
    const e = clamp(explodeValue, 0, 1);
    const parts = lastParts;
    for (const p of PARTS) {
      const g = partGroups[p.id];
      const edit = parts?.[p.id];
      const groupOffset = GROUP_EXPLODE[p.id];
      if (!groupOffset) {
        // arms, motors, propellers, esc: radial explode per station
        const defaultGroup = new THREE.Vector3(edit?.x ?? 0, edit?.y ?? 0, edit?.z ?? 0);
        // Group-level preset position (zero) plus user edits and explode base
        g.position.copy(defaultGroup);
        g.rotation.y = (edit?.angle ?? 0) * DEG;
        const s = edit?.scale ?? 1;
        g.scale.setScalar(s);
        if (keyIsSub(p.id)) {
          for (const unit of subUnits[p.id]!) {
            const base = subBase[unit.uuid];
            const ex = unit.userData.explode as THREE.Vector3;
            unit.position.copy(base).addScaledVector(ex, e);
            // ESC modules sit on the removable arm covers and lift with them.
            if (p.id === 'esc') unit.position.y += accessSlide.esc * ARM_COVER_LIFT;
            unit.rotation.y=subRotation.get(unit.uuid)??0;unit.scale.setScalar(1);
          }
        }
      } else {
        g.position.set(edit?.x ?? 0, edit?.y ?? 0, edit?.z ?? 0);
        g.position.x += groupOffset[0] * e;
        g.position.y += groupOffset[1] * e;
        g.position.z += groupOffset[2] * e;
        g.rotation.y = (edit?.angle ?? 0) * DEG;
        g.scale.setScalar(edit?.scale ?? 1);
      }
    }
    // nested cargo assemblies: slide + explode offsets in the drawer frame
    const carrierEdit = parts?.carrier;
    void carrierEdit;
    carrierMotion.position.copy(partGroups.carrier.position);carrierMotion.rotation.copy(partGroups.carrier.rotation);carrierMotion.scale.copy(partGroups.carrier.scale);
    for(const probe of probeGroups){const edit=parts?.sensors;probe.position.set(edit?.x??0,edit?.y??0,edit?.z??0);probe.rotation.y=(edit?.angle??0)*DEG;probe.scale.setScalar(edit?.scale??1)}
    drawerC1.position.set(0, 0, drawerSlide.C1 * DRAWER_TRAVEL + e * 0.34);
    drawerC2.position.set(0, 0, drawerSlide.C2 * DRAWER_TRAVEL + e * 0.34);
    partGroups.rbc.position.set(-0.5 * e + (parts?.rbc?.x ?? 0), 0.16 * e + (parts?.rbc?.y ?? 0), 0.12 * e + (parts?.rbc?.z ?? 0));
    partGroups.rbc.rotation.y = (parts?.rbc?.angle ?? 0) * DEG;
    partGroups.rbc.scale.setScalar(parts?.rbc?.scale ?? 1);
    partGroups.platelets.position.set(0.5 * e + (parts?.platelets?.x ?? 0), 0.16 * e + (parts?.platelets?.y ?? 0), 0.12 * e + (parts?.platelets?.z ?? 0));
    partGroups.platelets.rotation.y = (parts?.platelets?.angle ?? 0) * DEG;
    partGroups.platelets.scale.setScalar(parts?.platelets?.scale ?? 1);
    partGroups.agitation.position.set(0.5 * e + (parts?.agitation?.x ?? 0), -0.26 * e + (parts?.agitation?.y ?? 0), 0.12 * e + (parts?.agitation?.z ?? 0));
    partGroups.agitation.rotation.y = (parts?.agitation?.angle ?? 0) * DEG;
    partGroups.agitation.scale.setScalar(parts?.agitation?.scale ?? 1);
    applyDetails();
  };
  const keyIsSub = (id: PartId) => SUB_PART_IDS.includes(id);

  const applyVisibility = () => {
    for (const p of PARTS) {
      const visible = installed[p.id] && !hiddenSet.includes(p.id) && (isolatePart === null || isolatePart === p.id);
      for (const obj of tagged.get(p.id)!) obj.visible = visible;
    }
    applyTransforms();
  };

  const applyMode = () => {
    const internal = viewMode === 'internal';
    const section = viewMode === 'section';
    for (const m of shellMats) {
      const wantTransparent = internal;
      if (m.transparent !== wantTransparent) { m.transparent = wantTransparent; m.needsUpdate = true; }
      m.opacity = wantTransparent ? 0.1 : 1;
      m.depthWrite = !wantTransparent;
      const clip = section ? [sectionPlane] : null;
      if (m.clippingPlanes !== clip) { m.clippingPlanes = clip; m.needsUpdate = true; }
      m.clipShadows = section;
    }
    if (viewMode !== 'maintenance') {
      for (const m of maintMats) {
        m.emissive.setHex(m.userData.baseEmissive as number);
        m.emissiveIntensity = m.userData.baseEmissiveIntensity as number;
      }
    }
    appliedMode = viewMode;
    applyTransforms();
  };

  const handle: DroneHandle = {
    root,
    object: root,
    partGroups,
    rotorUnits,cameraLenses,
    setFlightLights(state){for(const item of flightLights){
      const level=Math.max(0,Math.min(1.25,Number(state[item.kind])||0));
      const night=Boolean(state.night);
      const nav=item.kind==='left'||item.kind==='right';
      const flashHex=state.greenPhase>=.5?AVIATION_LIGHT_COLORS.right:AVIATION_LIGHT_COLORS.left;
      item.material.emissiveIntensity=level>0?(nav?(night?2.55+level*5.95:2+level*5):(night?1.4+level*3:1.2+level*2)):0;
      if(item.glow){
        item.glow.visible=level>0;
        item.glow.material.opacity=(night?.80:.8)*Math.min(1,level);
        item.glow.material.color.setHex(flashHex);
      }
      item.material.toneMapped=false;
      item.material.emissive.setHex(level>0?flashHex:0x1b1f23);
      item.material.color.setHex(level>0?flashHex:0x1b1f23);
      if(item.light){
        // Emissive lamps stay visible in daylight; avoid six expensive local
        // point-light shader loops for daylight terrain and aircraft surfaces.
        item.light.visible=night;
        item.light.color.setHex(flashHex);
        item.light.intensity=level>0?pointLightGain(level,night)*(item.kind==='underMotor'?2.4:(item.kind==='left'||item.kind==='right')?(night?10.2:12):3):0;
      }
    }},
    components,connections,
    configure(update){configurationDepth++;try{update();}finally{if(--configurationDepth===0&&transformsPending)applyTransforms();}},
    detailTarget(id){return detailObjects.get(id)??null},
    setVisualEdits(edits){visualEdits=edits;applyTransforms()},
    setParts(parts) {
      lastParts = parts;
      installed = Object.fromEntries(PARTS.map((p) => [p.id, parts ? parts[p.id].installed : true])) as Record<PartId, boolean>;
      for (const p of PARTS) {
        const edit = parts?.[p.id];
        const defaultHex = partDefaultColor[p.id];
        const custom = !!edit && edit.color.toLowerCase() !== defaultHex.toLowerCase();
        for (const m of partMats.get(p.id)!) {
          if (m.userData.tintable) {
            if (custom) m.color.set(edit!.color);
            else m.color.setHex(m.userData.baseColor as number);
          }
        }
      }
      applyVisibility();
    },
    setVisibility(hidden, isolate) {
      hiddenSet = hidden;
      isolatePart = isolate;
      applyVisibility();
    },
    setExplode(e) {
      explodeValue = clamp(e, 0, 1);
      applyTransforms();
    },
    setWireframe(on) {
      wireframeOn = on;
      for (const m of allMats) {
        if (m.wireframe !== on) { m.wireframe = on; m.needsUpdate = true; }
      }
    },
    setViewMode(mode, section) {
      viewMode = mode;
      sectionValue = clamp(section, 0, 1);
      sectionPlane.constant = 0.95 - sectionValue * 1.6;
      if (appliedMode !== mode) applyMode();
      else if (mode === 'section') {
        for (const m of shellMats) m.clippingPlanes = [sectionPlane];
        sectionPlane.constant = 0.95 - sectionValue * 1.6;
      }
    },
    setAccess(target){accessTarget={...target};},
    isServiceClosed(){return !Object.values(accessTarget).some(Boolean)&&!drawerTarget.C1&&!drawerTarget.C2&&Object.values(accessSlide).every(v=>v<.002)&&drawerSlide.C1<.002&&drawerSlide.C2<.002;},
    setDrawers(target) {
      drawerTarget = { C1: target.C1 ? 1 : 0, C2: target.C2 ? 1 : 0 };
    },
    setCompartmentDisplay(code, value) {
      displayLabels[code].value = value;
      drawCompartmentDisplay(code);
    },
    setDisplayLines(lines) {
      const ctx = displayCanvas.ctx;
      if (!ctx) return;
      ctx.fillStyle = '#06121d'; ctx.fillRect(0, 0, 1024, 384);
      ctx.fillStyle = '#102a3e'; ctx.fillRect(0, 0, 1024, 80);
      ctx.fillStyle = '#7fdcff'; ctx.font = '700 48px system-ui, sans-serif';
      ctx.fillText('Penrose BloodlinkMw · SIM', 32, 56, 960);
      ctx.fillStyle = '#d7ecff'; ctx.font = '600 48px system-ui, sans-serif';
      ctx.fillText((lines[0] ?? 'MOTORS STOPPED').slice(0, 30), 32, 172);
      ctx.fillStyle = '#9fc2e0'; ctx.font = '600 40px system-ui, sans-serif';
      ctx.fillText((lines[1] ?? '').slice(0, 40), 32, 244);
      ctx.fillStyle = '#8fa9c4'; ctx.font = '500 32px system-ui, sans-serif';
      ctx.fillText((lines[2] ?? 'SIMULATED DISPLAY · NO REAL AIRCRAFT').slice(0, 52), 32, 344);
      displayCanvas.tex.needsUpdate = true;
    },
    update(dt) {
      clock += dt;
      const k = Math.min(1, dt * 6.5);
      let accessChanged=false;
      for(const key of Object.keys(accessSlide) as (keyof ServiceAccess)[]){
        const allowed=key==='C1Lid'?drawerTarget.C1===1&&drawerSlide.C1>.98:key==='C2Lid'?drawerTarget.C2===1&&drawerSlide.C2>.98:key==='battery'?accessTarget.avionics&&accessSlide.avionics>.98:true;
        const target=(key==='avionics'&&accessSlide.battery>.01)||(accessTarget[key]&&allowed)?1:0;
        const old=accessSlide[key];accessSlide[key]=Math.abs(target-old)<.001?target:old+(target-old)*k;if(accessSlide[key]!==old)accessChanged=true;
      }
      const d1=accessSlide.C1Lid>.01?1:drawerTarget.C1,d2=accessSlide.C2Lid>.01?1:drawerTarget.C2;
      const n1 = Math.abs(d1 - drawerSlide.C1) < 0.001 ? d1 : drawerSlide.C1 + (d1 - drawerSlide.C1) * k;
      const n2 = Math.abs(d2 - drawerSlide.C2) < 0.001 ? d2 : drawerSlide.C2 + (d2 - drawerSlide.C2) * k;
      const moving=accessChanged||Math.abs(n1 - drawerSlide.C1) > 1e-4 || Math.abs(n2 - drawerSlide.C2) > 1e-4;
      if (moving) {
        drawerSlide = { C1: n1, C2: n2 };
        applyTransforms();
      }
      if (viewMode === 'maintenance') {
        const pulse = 0.35 + 0.3 * Math.sin(clock * 4);
        for (const m of maintMats) {
          m.emissive.setHex(0xf59e0b);
          m.emissiveIntensity = pulse;
        }
      }
      void wireframeOn;
      void sectionValue;
      return moving||viewMode==='maintenance';
    },
    spinRotors(rpms, dirs, dt) {
      for (let i = 0; i < rotorUnits.length; i += 1) {
        const rpm = rpms[i] ?? 0;
        const dir = dirs[i] ?? 1;
        const scale = 0.055;
        if (rpm > 0) rotorAngles[i] = (rotorAngles[i] + dir * (rpm / 60) * Math.PI * 2 * scale * dt) % (Math.PI * 2);
        rotorUnits[i].rotation.y = rotorAngles[i]+(visualEdits['propellers:station-'+(i+1)]?.angle??0)*DEG;
      }
    },
    partTarget(part) {
      return partGroups[part] ?? null;
    },
    dispose() {
      root.traverse((o) => {
        const mesh = o as THREE.Mesh;
        if (mesh.isMesh && mesh.geometry) mesh.geometry.dispose();
      });
      for (const g of geos.values()) g.dispose();
      for (const m of allMats) {
        if (m.map) m.map.dispose();
        m.dispose();
      }
      for (const item of flightLights) item.glow?.material.dispose();
      for (const t of textures) t.dispose();
      root.clear();
    },
  };

  handle.configure(()=>{applyMode();applyVisibility();});
  return handle;
}


