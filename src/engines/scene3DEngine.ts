import * as THREE from 'three';
import type {
  Scene3DLightingRig,
  Scene3DMaterialFinish,
  Scene3DPreset,
  Scene3DSpec,
} from '../types/studio';
import { createDeterministicStream, fnv1a32 } from './gameRules';

/**
 * Unified 3D procedural engine combining:
 * - MungilEngine procedural tileable PBR micro-relief + GLB/glTF preflight validator
 * - Composite 3-12 part Three.js PBR models with Extrude/Lathe/Tube/InstancedMesh geometry
 * - Zero-dependency OBJ & Binary STL exporters + shared GPU disposal & scene stats
 */

export interface Scene3DLightingConfig {
  id: Scene3DLightingRig;
  label: string;
  hemiSky: string;
  hemiGround: string;
  hemiIntensity: number;
  keyColor: string;
  keyIntensity: number;
  rimColor: string;
  rimIntensity: number;
  bgColor: string;
  groundColor: string;
  fogDensity: number;
  exposure: number;
}

export const SCENE_3D_LIGHTING_RIGS: readonly Scene3DLightingConfig[] = [
  {
    id: 'studio',
    label: 'Studio',
    hemiSky: '#DBEAFE',
    hemiGround: '#78716C',
    hemiIntensity: 0.95,
    keyColor: '#FFF3DC',
    keyIntensity: 2.2,
    rimColor: '#93C5FD',
    rimIntensity: 0.85,
    bgColor: '#E7E9ED',
    groundColor: '#E2E6EC',
    fogDensity: 0.036,
    exposure: 1.08,
  },
  {
    id: 'golden',
    label: 'Golden',
    hemiSky: '#FDE68A',
    hemiGround: '#57534E',
    hemiIntensity: 0.82,
    keyColor: '#FFB870',
    keyIntensity: 2.65,
    rimColor: '#7DD3FC',
    rimIntensity: 0.72,
    bgColor: '#F3DFC8',
    groundColor: '#D6C4B0',
    fogDensity: 0.042,
    exposure: 1.06,
  },
  {
    id: 'noir',
    label: 'Noir',
    hemiSky: '#475569',
    hemiGround: '#0F172A',
    hemiIntensity: 0.45,
    keyColor: '#F8FAFC',
    keyIntensity: 2.8,
    rimColor: '#64748B',
    rimIntensity: 1.15,
    bgColor: '#0F141A',
    groundColor: '#171E27',
    fogDensity: 0.048,
    exposure: 1.12,
  },
  {
    id: 'cyber',
    label: 'Cyber',
    hemiSky: '#38BDF8',
    hemiGround: '#311B4F',
    hemiIntensity: 0.65,
    keyColor: '#F472B6',
    keyIntensity: 2.35,
    rimColor: '#22D3EE',
    rimIntensity: 1.45,
    bgColor: '#0B1020',
    groundColor: '#141B30',
    fogDensity: 0.044,
    exposure: 1.1,
  },
];

export interface Scene3DFinishParams {
  id: Scene3DMaterialFinish;
  label: string;
  roughnessOffset: number;
  metalnessOffset: number;
  clearcoat: number;
}

export const SCENE_3D_FINISHES: readonly Scene3DFinishParams[] = [
  { id: 'balanced', label: 'Balanced', roughnessOffset: 0, metalnessOffset: 0, clearcoat: 0.15 },
  { id: 'metal', label: 'Metal', roughnessOffset: -0.22, metalnessOffset: 0.35, clearcoat: 0.35 },
  { id: 'ceramic', label: 'Ceramic', roughnessOffset: -0.28, metalnessOffset: -0.4, clearcoat: 0.9 },
  { id: 'matte', label: 'Matte', roughnessOffset: 0.32, metalnessOffset: -0.45, clearcoat: 0 },
];

export function resolveLightingRig(id?: Scene3DLightingRig, fallbackPreset?: Scene3DPreset): Scene3DLightingConfig {
  if (id) {
    const found = SCENE_3D_LIGHTING_RIGS.find((r) => r.id === id);
    if (found) return found;
  }
  if (fallbackPreset === 'station' || fallbackPreset === 'spire') {
    return SCENE_3D_LIGHTING_RIGS.find((r) => r.id === 'noir')!;
  }
  return SCENE_3D_LIGHTING_RIGS[0];
}

export function resolveMaterialFinish(id?: Scene3DMaterialFinish): Scene3DFinishParams {
  return SCENE_3D_FINISHES.find((f) => f.id === id) ?? SCENE_3D_FINISHES[0];
}

export function inferScene3DPreset(prompt: string): Scene3DPreset {
  const p = prompt.toLowerCase();
  if (/space|orbit|station|satelit|planet|angkasa/.test(p)) return 'station';
  if (/light|coast|sea|ocean|island|mercusuar|laut/.test(p)) return 'lighthouse';
  if (/garden|court|house|tree|park|taman|rumah|villa/.test(p)) return 'courtyard';
  if (/temple|pavilion|joglo|candi|pendopo|shrine|gazebo|pagoda|architecture|arsitektur/.test(p)) return 'pavilion';
  if (/car|rover|vehicle|truck|buggy|tank|robot|mobil|kendaraan|mecha/.test(p)) return 'rover';
  if (/spire|cyber|tower|skyscraper|menara|gedung|monolith|citadel/.test(p)) return 'spire';
  return 'sculpture';
}

export function detectSoftwareGl(): boolean {
  try {
    const gl = document.createElement('canvas').getContext('webgl2');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param));
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return true;
  }
}

function clamp01(v: number): number {
  if (!Number.isFinite(v)) return 0;
  return Math.max(0, Math.min(1, v));
}

function tileHash2D(ix: number, iz: number, period: number, seed: number): number {
  const wx = ((ix % period) + period) % period;
  const wz = ((iz % period) + period) % period;
  let h = (seed ^ Math.imul(wx, 374761393) ^ Math.imul(wz, 668265263)) >>> 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177) >>> 0;
  return ((h ^ (h >>> 16)) >>> 0) / 4294967295;
}

/**
 * Generates seamless tileable grayscale micro-relief height field [0..1] (pure Node-safe).
 * Adapted from bowoheru37-crypto/MungilEngine proceduralPbrTextures.ts.
 */
export function sampleTileableReliefField(size = 64, seed = 4207): Float32Array {
  const safeSize = Math.max(16, Math.min(128, Math.round(size)));
  const field = new Float32Array(safeSize * safeSize);
  const octaves: ReadonlyArray<[number, number, number]> = [
    [4, 0.52, seed],
    [8, 0.30, seed + 17],
    [16, 0.18, seed + 53],
  ];

  for (const [period, weight, oSeed] of octaves) {
    for (let y = 0; y < safeSize; y++) {
      const fy = (y / safeSize) * period;
      const y0 = Math.floor(fy);
      const ty = fy - y0;
      const uy = ty * ty * (3 - 2 * ty);
      const rowOffset = y * safeSize;
      for (let x = 0; x < safeSize; x++) {
        const fx = (x / safeSize) * period;
        const x0 = Math.floor(fx);
        const tx = fx - x0;
        const ux = tx * tx * (3 - 2 * tx);
        const n00 = tileHash2D(x0, y0, period, oSeed);
        const n10 = tileHash2D(x0 + 1, y0, period, oSeed);
        const n01 = tileHash2D(x0, y0 + 1, period, oSeed);
        const n11 = tileHash2D(x0 + 1, y0 + 1, period, oSeed);
        const nx0 = n00 + (n10 - n00) * ux;
        const nx1 = n01 + (n11 - n01) * ux;
        field[rowOffset + x] += (nx0 + (nx1 - nx0) * uy) * weight;
      }
    }
  }
  return field;
}

export interface ProceduralPbrMaps {
  roughnessMap: THREE.DataTexture;
  bumpMap: THREE.DataTexture;
  dispose: () => void;
}

/** Creates lightweight linear DataTextures for surface micro-relief without external 404s. */
export function createProceduralPbrMaps(size = 64, seed = 4207, repeat = 2): ProceduralPbrMaps {
  const safeSize = Math.max(16, Math.min(128, Math.round(size)));
  const field = sampleTileableReliefField(safeSize, seed);
  const rgba = new Uint8Array(safeSize * safeSize * 4);
  for (let i = 0; i < field.length; i++) {
    const val = Math.round(clamp01(field[i]) * 255);
    const o = i * 4;
    rgba[o] = val;
    rgba[o + 1] = val;
    rgba[o + 2] = val;
    rgba[o + 3] = 255;
  }

  const mkTex = () => {
    const tex = new THREE.DataTexture(rgba, safeSize, safeSize, THREE.RGBAFormat);
    tex.colorSpace = THREE.NoColorSpace;
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(repeat, repeat);
    tex.needsUpdate = true;
    return tex;
  };

  const roughnessMap = mkTex();
  const bumpMap = mkTex();
  return {
    roughnessMap,
    bumpMap,
    dispose: () => {
      roughnessMap.dispose();
      bumpMap.dispose();
    },
  };
}

export interface Tracked3DPart {
  obj: THREE.Object3D;
  baseY: number;
  offset: number;
}

export interface Built3DSceneResult {
  root: THREE.Group;
  parts: Tracked3DPart[];
  materials: THREE.Material[];
}

export function buildProcedural3DGroup(
  spec: Scene3DSpec,
  pbr?: ProceduralPbrMaps,
  lowPolyBudget = false,
): Built3DSceneResult {
  const root = new THREE.Group();
  const parts: Tracked3DPart[] = [];
  const finish = resolveMaterialFinish(spec.materialFinish);
  const wire = Boolean(spec.wireframe);
  const seg = lowPolyBudget ? 14 : 24;
  const rng = createDeterministicStream(fnv1a32(`${spec.preset}:${spec.title}`));

  const makeMat = (
    color: string,
    baseRough: number,
    baseMetal: number,
    opts?: { emissive?: string; emissiveIntensity?: number; useRelief?: boolean; transparent?: boolean; opacity?: number },
  ) => {
    const useClearcoat = finish.clearcoat > 0.05 && !opts?.transparent;
    const common = {
      color: new THREE.Color(color),
      roughness: clamp01(baseRough + finish.roughnessOffset),
      metalness: clamp01(baseMetal + finish.metalnessOffset),
      wireframe: wire,
      emissive: opts?.emissive ? new THREE.Color(opts.emissive) : new THREE.Color('#000000'),
      emissiveIntensity: opts?.emissiveIntensity ?? 0,
      transparent: Boolean(opts?.transparent),
      opacity: opts?.opacity ?? 1,
      bumpMap: opts?.useRelief && pbr ? pbr.bumpMap : null,
      bumpScale: opts?.useRelief && pbr ? 0.03 : 0,
      roughnessMap: opts?.useRelief && pbr ? pbr.roughnessMap : null,
    };
    return useClearcoat
      ? new THREE.MeshPhysicalMaterial({ ...common, clearcoat: finish.clearcoat, clearcoatRoughness: 0.14 })
      : new THREE.MeshStandardMaterial(common);
  };

  const primaryMat = makeMat(spec.primaryColor, 0.34, 0.56, { useRelief: true });
  const accentMat = makeMat(spec.accentColor, 0.22, 0.78, { emissive: spec.accentColor, emissiveIntensity: 0.18 });
  const stoneMat = makeMat(spec.preset === 'station' || spec.preset === 'spire' ? '#334155' : '#D6D3D1', 0.84, 0.06, { useRelief: true });
  const trimMat = makeMat('#1E293B', 0.52, 0.42);
  const ivoryMat = makeMat('#F5F5F4', 0.82, 0.04, { useRelief: true });
  const foliageMat = makeMat('#15803D', 0.8, 0.02);
  const barkMat = makeMat('#78350F', 0.9, 0.0);
  const glassMat = makeMat('#BAE6FD', 0.08, 0.1, { transparent: true, opacity: 0.45 });
  const materials: THREE.Material[] = [primaryMat, accentMat, stoneMat, trimMat, ivoryMat, foliageMat, barkMat, glassMat];

  const track = (obj: THREE.Object3D, baseY: number, offset: number) => {
    obj.position.y = baseY;
    obj.traverse((child) => {
      if (child instanceof THREE.Mesh || child instanceof THREE.InstancedMesh) {
        child.castShadow = !wire;
        child.receiveShadow = !wire;
      }
    });
    root.add(obj);
    parts.push({ obj, baseY, offset });
  };

  if (spec.preset === 'station') {
    const hub = new THREE.Mesh(new THREE.LatheGeometry([
      new THREE.Vector2(0.01, -0.85),
      new THREE.Vector2(0.85, -0.78),
      new THREE.Vector2(1.08, -0.2),
      new THREE.Vector2(1.02, 0.5),
      new THREE.Vector2(0.75, 0.85),
      new THREE.Vector2(0.01, 0.88),
    ], seg), stoneMat);
    track(hub, 2.25, 0);

    const ring = new THREE.Mesh(new THREE.TorusGeometry(2.15, 0.18, 12, seg * 2), primaryMat);
    ring.rotation.x = Math.PI / 2;
    track(ring, 2.25, 0.72);

    const spokeA = new THREE.Mesh(new THREE.BoxGeometry(4.25, 0.14, 0.2), trimMat);
    track(spokeA, 2.25, 0.36);
    const spokeB = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.14, 4.25), trimMat);
    track(spokeB, 2.25, -0.32);

    // Instanced docking pods around outer ring
    const podCount = 12;
    const pods = new THREE.InstancedMesh(new THREE.BoxGeometry(0.26, 0.24, 0.38), accentMat, podCount);
    const dummy = new THREE.Object3D();
    for (let i = 0; i < podCount; i++) {
      const a = (i / podCount) * Math.PI * 2;
      dummy.position.set(Math.cos(a) * 2.15, 0, Math.sin(a) * 2.15);
      dummy.rotation.y = -a + Math.PI / 2;
      dummy.scale.setScalar(0.9 + rng.next() * 0.2);
      dummy.updateMatrix();
      pods.setMatrixAt(i, dummy.matrix);
    }
    pods.computeBoundingSphere();
    track(pods, 2.25, 0.95);

    const dome = new THREE.Mesh(new THREE.SphereGeometry(0.76, seg, Math.max(10, Math.floor(seg * 0.65)), 0, Math.PI * 2, 0, Math.PI / 2), glassMat);
    track(dome, 3.05, 1.25);

    const thruster = new THREE.Mesh(new THREE.ConeGeometry(0.56, 0.95, seg), trimMat);
    thruster.rotation.x = Math.PI;
    track(thruster, 0.98, -0.95);

    const solarL = new THREE.Mesh(new THREE.BoxGeometry(2.25, 0.06, 0.96), primaryMat);
    solarL.position.x = -2.75;
    track(solarL, 2.25, 0.28);
    const solarR = new THREE.Mesh(new THREE.BoxGeometry(2.25, 0.06, 0.96), primaryMat);
    solarR.position.x = 2.75;
    track(solarR, 2.25, 0.28);
  } else if (spec.preset === 'lighthouse') {
    const rock = new THREE.Mesh(new THREE.CylinderGeometry(2.35, 3.05, 0.72, 10), stoneMat);
    track(rock, 0.36, 0);
    const tower = new THREE.Mesh(new THREE.LatheGeometry([
      new THREE.Vector2(1.16, -1.6),
      new THREE.Vector2(1.04, -0.6),
      new THREE.Vector2(0.86, 0.6),
      new THREE.Vector2(0.74, 1.6),
    ], seg), ivoryMat);
    track(tower, 2.32, 0.35);
    const band = new THREE.Mesh(new THREE.CylinderGeometry(0.86, 0.97, 0.72, seg), primaryMat);
    track(band, 2.45, 0.68);
    const deck = new THREE.Mesh(new THREE.CylinderGeometry(1.02, 0.95, 0.22, seg), trimMat);
    track(deck, 4.0, 1.0);
    const lanternGlass = new THREE.Mesh(new THREE.CylinderGeometry(0.58, 0.58, 0.76, seg), glassMat);
    track(lanternGlass, 4.48, 1.32);
    const beacon = new THREE.Mesh(new THREE.SphereGeometry(0.32, 14, 12), accentMat);
    track(beacon, 4.48, 1.48);
    const roof = new THREE.Mesh(new THREE.ConeGeometry(0.86, 0.76, seg), primaryMat);
    track(roof, 5.22, 1.75);
    const finial = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.06, 0.45, 8), trimMat);
    track(finial, 5.75, 2.05);
  } else if (spec.preset === 'courtyard') {
    const plinth = new THREE.Mesh(new THREE.BoxGeometry(5.1, 0.36, 4.4), stoneMat);
    track(plinth, 0.18, 0);
    const wall = new THREE.Mesh(new THREE.BoxGeometry(3.4, 1.55, 2.05), ivoryMat);
    wall.position.z = -0.45;
    track(wall, 1.13, 0.32);
    const door = new THREE.Mesh(new THREE.BoxGeometry(0.72, 1.05, 0.12), trimMat);
    door.position.z = 0.6;
    track(door, 0.88, 0.32);
    const roofShape = new THREE.Shape();
    roofShape.moveTo(-2.1, 0);
    roofShape.lineTo(2.1, 0);
    roofShape.lineTo(1.5, 0.56);
    roofShape.lineTo(-1.5, 0.56);
    roofShape.closePath();
    const roofGeo = new THREE.ExtrudeGeometry(roofShape, { depth: 2.55, bevelEnabled: true, bevelThickness: 0.06, bevelSize: 0.06, bevelSegments: 2 });
    roofGeo.center();
    const roof = new THREE.Mesh(roofGeo, primaryMat);
    roof.position.z = -0.45;
    track(roof, 2.22, 0.92);
    const poolFrame = new THREE.Mesh(new THREE.BoxGeometry(2.48, 0.16, 1.32), trimMat);
    poolFrame.position.z = 1.25;
    track(poolFrame, 0.42, 0.1);
    const pool = new THREE.Mesh(new THREE.BoxGeometry(2.26, 0.12, 1.12), glassMat);
    pool.position.z = 1.25;
    track(pool, 0.46, 0.18);
    const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.18, 1.45, 10), barkMat);
    trunk.position.set(-1.85, 0, 1.2);
    track(trunk, 1.08, 0.24);
    const crown = new THREE.Mesh(new THREE.DodecahedronGeometry(0.72, 1), foliageMat);
    crown.position.set(-1.85, 0, 1.2);
    track(crown, 2.08, 0.85);
    const lantern = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.68, 0.32), accentMat);
    lantern.position.set(1.85, 0, 1.2);
    track(lantern, 0.7, 0.3);
  } else if (spec.preset === 'pavilion') {
    // Tiered architectural pavilion / joglo inspired by Indonesian timber craftsmanship
    const terrace = new THREE.Mesh(new THREE.BoxGeometry(5.2, 0.4, 5.2), stoneMat);
    track(terrace, 0.2, 0);
    const stepFront = new THREE.Mesh(new THREE.BoxGeometry(1.9, 0.2, 0.7), stoneMat);
    stepFront.position.z = 2.85;
    track(stepFront, 0.1, 0);

    const pillars = new THREE.Group();
    const coords = [[-1.95, -1.95], [1.95, -1.95], [-1.95, 1.95], [1.95, 1.95], [-0.95, -0.95], [0.95, -0.95], [-0.95, 0.95], [0.95, 0.95]];
    const pillarGeo = new THREE.CylinderGeometry(0.11, 0.14, 1.9, 10);
    for (const [px, pz] of coords) {
      const m = new THREE.Mesh(pillarGeo, barkMat);
      m.position.set(px, 0, pz);
      pillars.add(m);
    }
    track(pillars, 1.35, 0.28);

    const eaves = new THREE.Mesh(new THREE.ConeGeometry(3.85, 1.05, 4), primaryMat);
    eaves.rotation.y = Math.PI / 4;
    track(eaves, 2.72, 0.78);
    const collar = new THREE.Mesh(new THREE.BoxGeometry(2.1, 0.42, 2.1), ivoryMat);
    track(collar, 3.3, 1.2);
    const crownRoof = new THREE.Mesh(new THREE.ConeGeometry(1.75, 1.45, 4), primaryMat);
    crownRoof.rotation.y = Math.PI / 4;
    track(crownRoof, 4.18, 1.65);
    const finial = new THREE.Mesh(new THREE.OctahedronGeometry(0.28, 0), accentMat);
    track(finial, 5.08, 2.05);
  } else if (spec.preset === 'rover') {
    // Multi-part beveled rover / sci-fi vehicle with 4 wheels, cabin glass, radar dish & cargo rack
    const chassis = new THREE.Mesh(new THREE.BoxGeometry(3.4, 0.56, 2.0), trimMat);
    track(chassis, 0.85, 0.25);

    const hullShape = new THREE.Shape();
    hullShape.moveTo(-1.5, 0);
    hullShape.lineTo(1.55, 0);
    hullShape.lineTo(1.2, 0.72);
    hullShape.lineTo(-1.15, 0.72);
    hullShape.closePath();
    const hullGeo = new THREE.ExtrudeGeometry(hullShape, { depth: 1.72, bevelEnabled: true, bevelThickness: 0.08, bevelSize: 0.08, bevelSegments: 2 });
    hullGeo.center();
    const body = new THREE.Mesh(hullGeo, primaryMat);
    track(body, 1.45, 0.75);

    const visor = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.42, 1.56), glassMat);
    visor.position.x = 0.86;
    visor.rotation.z = -0.35;
    track(visor, 1.62, 1.0);

    const wheelGeo = new THREE.CylinderGeometry(0.56, 0.56, 0.36, seg);
    wheelGeo.rotateX(Math.PI / 2);
    const hubGeo = new THREE.CylinderGeometry(0.24, 0.24, 0.4, 12);
    hubGeo.rotateX(Math.PI / 2);
    const wheels = new THREE.Group();
    for (const [wx, wz] of [[-1.18, 1.08], [1.18, 1.08], [-1.18, -1.08], [1.18, -1.08]]) {
      const tire = new THREE.Mesh(wheelGeo, stoneMat);
      tire.position.set(wx, 0, wz);
      const hub = new THREE.Mesh(hubGeo, accentMat);
      hub.position.set(wx, 0, wz);
      wheels.add(tire, hub);
    }
    track(wheels, 0.56, 0);

    const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.08, 0.9, 10), trimMat);
    mast.position.set(-0.78, 0, 0.35);
    track(mast, 2.25, 1.3);
    const dish = new THREE.Mesh(new THREE.SphereGeometry(0.45, 16, 10, 0, Math.PI * 2, 0, Math.PI * 0.48), accentMat);
    dish.position.set(-0.78, 0, 0.35);
    dish.rotation.x = Math.PI * 0.72;
    track(dish, 2.75, 1.65);

    const headlamp = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.18, 1.35), accentMat);
    headlamp.position.x = 1.68;
    track(headlamp, 0.95, 0.35);
  } else if (spec.preset === 'spire') {
    // Cyber monolith spire with instanced neon ribs and levitating core
    const plinth = new THREE.Mesh(new THREE.CylinderGeometry(2.1, 2.55, 0.42, 6), stoneMat);
    track(plinth, 0.21, 0);
    const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.65, 1.25, 3.6, 6), trimMat);
    track(shaft, 2.22, 0.35);

    const ribs = new THREE.InstancedMesh(new THREE.TorusGeometry(1.05, 0.07, 8, 6), accentMat, 7);
    const dummy = new THREE.Object3D();
    for (let i = 0; i < 7; i++) {
      const t = i / 6;
      const sc = 1.15 - t * 0.48;
      dummy.position.set(0, -1.35 + t * 2.75, 0);
      dummy.rotation.set(Math.PI / 2, 0, (i * Math.PI) / 12);
      dummy.scale.setScalar(sc);
      dummy.updateMatrix();
      ribs.setMatrixAt(i, dummy.matrix);
    }
    ribs.computeBoundingSphere();
    track(ribs, 2.25, 0.85);

    const fins = new THREE.Group();
    const finGeo = new THREE.BoxGeometry(0.16, 2.8, 0.75);
    for (let i = 0; i < 3; i++) {
      const a = (i * Math.PI * 2) / 3;
      const fin = new THREE.Mesh(finGeo, primaryMat);
      fin.position.set(Math.cos(a) * 1.15, 0, Math.sin(a) * 1.15);
      fin.rotation.y = -a + Math.PI / 2;
      fins.add(fin);
    }
    track(fins, 1.85, 0.55);

    const crown = new THREE.Mesh(new THREE.OctahedronGeometry(0.58, 0), accentMat);
    track(crown, 4.72, 1.45);
    const halo = new THREE.Mesh(new THREE.TorusGeometry(1.05, 0.08, 10, seg * 2), primaryMat);
    halo.rotation.x = Math.PI / 3;
    track(halo, 4.72, 1.78);
  } else {
    // Refined kinetic sculpture using TorusKnot / Lathe pedestal / Accent core
    const base = new THREE.Mesh(new THREE.CylinderGeometry(2.05, 2.3, 0.42, seg), stoneMat);
    track(base, 0.21, 0);
    const column = new THREE.Mesh(new THREE.CylinderGeometry(0.66, 0.96, 1.75, 6), trimMat);
    track(column, 1.3, 0.42);
    const knot = new THREE.Mesh(new THREE.TorusKnotGeometry(0.92, 0.2, lowPolyBudget ? 48 : 80, 14, 2, 3), primaryMat);
    track(knot, 2.85, 0.95);
    const core = new THREE.Mesh(new THREE.OctahedronGeometry(0.46, 1), accentMat);
    track(core, 2.85, 1.42);
    const halo = new THREE.Mesh(new THREE.TorusGeometry(1.52, 0.06, 10, seg * 2), accentMat);
    halo.rotation.x = Math.PI / 2.6;
    track(halo, 2.85, 1.8);
  }

  return { root, parts, materials };
}

export function disposeObject3D(group: THREE.Object3D | null): void {
  if (!group) return;
  group.traverse((c) => {
    if (c instanceof THREE.Mesh || c instanceof THREE.InstancedMesh) {
      c.geometry.dispose();
      if (Array.isArray(c.material)) c.material.forEach((m) => m.dispose());
      else c.material.dispose();
    }
  });
}

export interface Scene3DStats {
  meshes: number;
  parts: number;
  triangles: number;
  vertices: number;
}

export function computeScene3DStats(root: THREE.Object3D | null): Scene3DStats {
  if (!root) return { meshes: 0, parts: 0, triangles: 0, vertices: 0 };
  let meshes = 0;
  let triangles = 0;
  let vertices = 0;
  root.traverse((obj) => {
    if (!(obj instanceof THREE.Mesh) || !obj.geometry) return;
    const count = obj instanceof THREE.InstancedMesh ? obj.count : 1;
    meshes += count;
    const pos = obj.geometry.getAttribute('position');
    const idx = obj.geometry.getIndex();
    if (pos) vertices += pos.count * count;
    if (idx) triangles += Math.floor(idx.count / 3) * count;
    else if (pos) triangles += Math.floor(pos.count / 3) * count;
  });
  return { meshes, parts: root.children.length, triangles, vertices };
}

export interface GltfPreflightSummary {
  ok: boolean;
  format: 'glb' | 'gltf-json' | 'fbx' | 'unknown';
  bytes: number;
  reason: string;
}

/** Fast structural header validation adapted from MungilEngine gltfPreflight.ts. */
export function inspect3DBinaryHeader(bytes: Uint8Array, fileName = ''): GltfPreflightSummary {
  const size = bytes.byteLength;
  const lower = fileName.toLowerCase();
  if (size < 4) return { ok: false, format: 'unknown', bytes: size, reason: 'File is too small.' };

  // GLB magic: 0x46546C67 ("glTF" little-endian)
  const magic =
    (bytes[0] | (bytes[1] << 8) | (bytes[2] << 16) | (bytes[3] << 24)) >>> 0;
  if (magic === 0x46546c67) {
    if (size < 12) return { ok: false, format: 'glb', bytes: size, reason: 'Truncated GLB header.' };
    const version = (bytes[4] | (bytes[5] << 8) | (bytes[6] << 16) | (bytes[7] << 24)) >>> 0;
    return version === 2
      ? { ok: true, format: 'glb', bytes: size, reason: 'Valid glTF 2.0 binary (GLB).' }
      : { ok: false, format: 'glb', bytes: size, reason: `Unsupported GLB version ${version}.` };
  }

  const head = new TextDecoder('utf-8', { fatal: false }).decode(bytes.subarray(0, Math.min(size, 64))).trimStart();
  if (head.startsWith('{') || lower.endsWith('.gltf')) {
    return { ok: head.startsWith('{'), format: 'gltf-json', bytes: size, reason: head.startsWith('{') ? 'Valid glTF JSON container.' : 'Invalid glTF JSON header.' };
  }
  if (head.startsWith('Kaydara FBX') || head.startsWith('; FBX') || lower.endsWith('.fbx')) {
    return { ok: true, format: 'fbx', bytes: size, reason: 'Detected FBX model container.' };
  }
  return { ok: false, format: 'unknown', bytes: size, reason: 'Unrecognized 3D format. Use GLB, GLTF, or FBX.' };
}

/** Pure Wavefront OBJ exporter for Three.js scene graphs (Blender/Maya/CAD compatible). */
export function exportObjectToObjAscii(root: THREE.Object3D, sceneName = 'KarsaScene'): string {
  root.updateMatrixWorld(true);
  const lines: string[] = [`# ${sceneName} — Karsa Studio OBJ Export`];
  let vertOffset = 1;
  let meshIdx = 0;
  const vTmp = new THREE.Vector3();
  const nTmp = new THREE.Vector3();
  const nMat = new THREE.Matrix3();

  root.traverse((obj) => {
    if (!(obj instanceof THREE.Mesh) || !obj.geometry) return;
    const pos = obj.geometry.getAttribute('position');
    if (!pos) return;
    const norm = obj.geometry.getAttribute('normal');
    nMat.getNormalMatrix(obj.matrixWorld);
    meshIdx += 1;
    lines.push(`o Part_${meshIdx}`);

    for (let i = 0; i < pos.count; i++) {
      vTmp.fromBufferAttribute(pos, i).applyMatrix4(obj.matrixWorld);
      lines.push(`v ${vTmp.x.toFixed(4)} ${vTmp.y.toFixed(4)} ${vTmp.z.toFixed(4)}`);
    }
    if (norm) {
      for (let i = 0; i < norm.count; i++) {
        nTmp.fromBufferAttribute(norm, i).applyMatrix3(nMat).normalize();
        lines.push(`vn ${nTmp.x.toFixed(4)} ${nTmp.y.toFixed(4)} ${nTmp.z.toFixed(4)}`);
      }
    }

    const idx = obj.geometry.getIndex();
    const total = idx ? idx.count : pos.count;
    for (let i = 0; i + 2 < total; i += 3) {
      const a = (idx ? idx.getX(i) : i) + vertOffset;
      const b = (idx ? idx.getX(i + 1) : i + 1) + vertOffset;
      const c = (idx ? idx.getX(i + 2) : i + 2) + vertOffset;
      lines.push(norm ? `f ${a}//${a} ${b}//${b} ${c}//${c}` : `f ${a} ${b} ${c}`);
    }
    vertOffset += pos.count;
  });

  return lines.join('\n') + '\n';
}

/** Pure Binary STL exporter (3D-printer & CAD watertight triangle format). */
export function exportObjectToStlBinary(root: THREE.Object3D): Uint8Array {
  root.updateMatrixWorld(true);
  const tris: Array<[number, number, number, number, number, number, number, number, number]> = [];
  const a = new THREE.Vector3();
  const b = new THREE.Vector3();
  const c = new THREE.Vector3();

  root.traverse((obj) => {
    if (!(obj instanceof THREE.Mesh) || !obj.geometry) return;
    const pos = obj.geometry.getAttribute('position');
    if (!pos) return;
    const idx = obj.geometry.getIndex();
    const total = idx ? idx.count : pos.count;
    for (let i = 0; i + 2 < total; i += 3) {
      a.fromBufferAttribute(pos, idx ? idx.getX(i) : i).applyMatrix4(obj.matrixWorld);
      b.fromBufferAttribute(pos, idx ? idx.getX(i + 1) : i + 1).applyMatrix4(obj.matrixWorld);
      c.fromBufferAttribute(pos, idx ? idx.getX(i + 2) : i + 2).applyMatrix4(obj.matrixWorld);
      tris.push([a.x, a.y, a.z, b.x, b.y, b.z, c.x, c.y, c.z]);
    }
  });

  const buf = new ArrayBuffer(84 + tris.length * 50);
  const view = new DataView(buf);
  const header = 'Karsa Studio Binary STL';
  for (let i = 0; i < header.length; i++) view.setUint8(i, header.charCodeAt(i));
  view.setUint32(80, tris.length, true);

  const ab = new THREE.Vector3();
  const ac = new THREE.Vector3();
  const n = new THREE.Vector3();
  let offset = 84;
  for (const t of tris) {
    ab.set(t[3] - t[0], t[4] - t[1], t[5] - t[2]);
    ac.set(t[6] - t[0], t[7] - t[1], t[8] - t[2]);
    n.crossVectors(ab, ac).normalize();
    view.setFloat32(offset, n.x, true); offset += 4;
    view.setFloat32(offset, n.y, true); offset += 4;
    view.setFloat32(offset, n.z, true); offset += 4;
    for (let j = 0; j < 9; j++) {
      view.setFloat32(offset, t[j], true);
      offset += 4;
    }
    view.setUint16(offset, 0, true); offset += 2;
  }
  return new Uint8Array(buf);
}
