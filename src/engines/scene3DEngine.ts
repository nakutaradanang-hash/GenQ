import * as THREE from 'three';
import {
  DIRECTION_8_META,
  type CameraPerspective,
  type Direction8,
  type Scene3DLightingRig,
  type Scene3DMaterialFinish,
  type Scene3DPreset,
  type Scene3DSpec,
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

export function resolve8DirCameraPosition(
  direction: Direction8 = 'S',
  perspective: CameraPerspective = 'eye-level',
  distance = 9.2,
  targetY = 2.1,
): { x: number; y: number; z: number } {
  const yaw = DIRECTION_8_META[direction].yawRad;
  let elevRad = 0.24; // eye-level slight downward framing
  switch (perspective) {
    case 'high-angle': elevRad = 0.68; break;
    case 'low-angle': elevRad = -0.06; break;
    case 'isometric': elevRad = 0.62; break;
    case 'top-down': elevRad = 1.32; break;
    case 'eye-level':
    default: elevRad = 0.24; break;
  }
  const horiz = distance * Math.cos(elevRad);
  return {
    x: Math.sin(yaw) * horiz,
    y: Math.max(0.75, targetY + Math.sin(elevRad) * distance),
    z: Math.cos(yaw) * horiz,
  };
}

export function inferScene3DPreset(prompt: string): Scene3DPreset {
  const p = prompt.toLowerCase();
  if (/\b(terrain|mountain|island|valley|canyon|volcano|landscape|biome|heightmap|diorama|gunung|pulau|lembah|bukit|medan|alam)\b/.test(p)) {
    return 'terrain';
  }
  if (/\b(human|person|character|hero|warrior|knight|girl|boy|man|woman|avatar|mannequin|loomis|anatomy|portrait|karakter|manusia|orang|pahlawan|ksatria|cewek|cowok|anatomi|figure|chibi|mage|ranger)\b/.test(p)) {
    return 'humanoid';
  }
  if (/space|orbit|station|satelit|planet|angkasa/.test(p)) return 'station';
  if (/light|coast|sea|ocean|mercusuar|laut/.test(p)) return 'lighthouse';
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

function sampleTileNoise(x: number, z: number, period: number, seed: number): number {
  const x0 = Math.floor(x);
  const z0 = Math.floor(z);
  const tx = x - x0;
  const tz = z - z0;
  const ux = tx * tx * (3 - 2 * tx);
  const uz = tz * tz * (3 - 2 * tz);
  const n00 = tileHash2D(x0, z0, period, seed);
  const n10 = tileHash2D(x0 + 1, z0, period, seed);
  const n01 = tileHash2D(x0, z0 + 1, period, seed);
  const n11 = tileHash2D(x0 + 1, z0 + 1, period, seed);
  const nx0 = n00 + (n10 - n00) * ux;
  const nx1 = n01 + (n11 - n01) * ux;
  return nx0 + (nx1 - nx0) * uz;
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
  const rng = createDeterministicStream(spec.seed ?? fnv1a32(`${spec.preset}:${spec.title}`));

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
  } else if (spec.preset === 'humanoid') {
    const cfg = spec.human ?? {
      proportion: 'heroic',
      pose: 'contrapposto',
      build: 'athletic',
      hairStyle: 'short',
      outfitStyle: 'techwear',
      skinColor: '#D29B74',
      hairColor: '#1E293B',
      showLoomisGuides: true,
    };
    const skinMat = makeMat(cfg.skinColor, 0.62, 0.04, { useRelief: false });
    const hairMat = makeMat(cfg.hairColor, 0.72, 0.08);
    const guideMat = new THREE.MeshBasicMaterial({ color: '#0284C7', wireframe: true, transparent: true, opacity: 0.55 });
    const lineMat = new THREE.LineBasicMaterial({ color: '#0EA5E9', transparent: true, opacity: 0.85 });
    materials.push(skinMat, hairMat, guideMat, lineMat);

    // Pedestal disc
    const base = new THREE.Mesh(new THREE.CylinderGeometry(1.65, 1.85, 0.22, seg), stoneMat);
    track(base, 0.11, 0);

    // Proportion metrics (Loomis head-unit ratios)
    const headR = cfg.proportion === 'chibi' ? 0.52 : cfg.proportion === 'stylized' ? 0.34 : cfg.proportion === 'realistic' ? 0.29 : 0.27;
    const bodyScale = cfg.proportion === 'chibi' ? 0.58 : cfg.proportion === 'stylized' ? 0.84 : 1.0;
    const widthMul = cfg.build === 'broad' ? 1.18 : cfg.build === 'slender' ? 0.86 : 1.0;

    // Pose joint angles (in radians). For a downward arm (-Y), negative Z swings left (-X) and positive Z swings right (+X).
    const poseMap = {
      'a-pose': { hipZ: 0, torsoZ: 0, headY: 0, shLX: 0, shLZ: -0.32, shRX: 0, shRZ: 0.32, elLX: -0.1, elRX: -0.1, legLX: 0, legRX: 0, kneeL: 0, kneeR: 0 },
      contrapposto: { hipZ: 0.09, torsoZ: -0.11, headY: 0.2, shLX: 0.08, shLZ: -0.18, shRX: -0.16, shRZ: 0.22, elLX: -0.28, elRX: -0.58, legLX: -0.05, legRX: 0.14, kneeL: 0.04, kneeR: 0.22 },
      heroic: { hipZ: 0, torsoZ: 0, headY: -0.16, shLX: -0.18, shLZ: -0.36, shRX: -0.18, shRZ: 0.36, elLX: -0.55, elRX: -0.55, legLX: 0, legRX: 0, kneeL: 0, kneeR: 0 },
      run: { hipZ: 0.05, torsoZ: 0.06, headY: 0, shLX: -0.75, shLZ: -0.18, shRX: 0.65, shRZ: 0.18, elLX: -1.1, elRX: -0.95, legLX: 0.58, legRX: -0.62, kneeL: 0.65, kneeR: 0.35 },
      guard: { hipZ: -0.06, torsoZ: 0.08, headY: 0.22, shLX: -0.85, shLZ: -0.22, shRX: -0.65, shRZ: 0.26, elLX: -1.15, elRX: -1.25, legLX: -0.28, legRX: 0.28, kneeL: 0.28, kneeR: 0.28 },
    } as const;
    const pose = poseMap[cfg.pose];

    const pelvisY = 0.22 + 1.88 * bodyScale;
    const pelvisGroup = new THREE.Group();
    pelvisGroup.rotation.z = pose.hipZ;
    const pelvis = new THREE.Mesh(new THREE.CylinderGeometry(0.32 * widthMul, 0.36 * widthMul, 0.34 * bodyScale, 14), cfg.outfitStyle === 'robe' ? primaryMat : trimMat);
    pelvis.scale.z = 0.72;
    pelvisGroup.add(pelvis);
    const belt = new THREE.Mesh(new THREE.CylinderGeometry(0.33 * widthMul, 0.33 * widthMul, 0.08 * bodyScale, 14), accentMat);
    belt.position.y = 0.14 * bodyScale;
    belt.scale.z = 0.74;
    pelvisGroup.add(belt);

    if (cfg.outfitStyle === 'robe' || cfg.outfitStyle === 'tunic') {
      const skirtH = cfg.outfitStyle === 'robe' ? 1.48 * bodyScale : 0.62 * bodyScale;
      const skirt = new THREE.Mesh(new THREE.CylinderGeometry(0.36 * widthMul, cfg.outfitStyle === 'robe' ? 0.68 : 0.5, skirtH, seg), primaryMat);
      skirt.position.y = -skirtH * 0.42;
      pelvisGroup.add(skirt);
    }

    // Bridgman ribcage wedge + waist + outfit armor/techwear accents
    const spinePivot = new THREE.Group();
    spinePivot.position.y = 0.18 * bodyScale;
    spinePivot.rotation.z = pose.torsoZ;
    if (cfg.pose === 'run') spinePivot.rotation.x = 0.22;
    pelvisGroup.add(spinePivot);

    const waist = new THREE.Mesh(new THREE.CylinderGeometry(0.28 * widthMul, 0.25 * widthMul, 0.32 * bodyScale, 12), trimMat);
    waist.position.y = 0.14 * bodyScale;
    spinePivot.add(waist);

    const ribcage = new THREE.Mesh(new THREE.CylinderGeometry(0.42 * widthMul, 0.28 * widthMul, 0.8 * bodyScale, 16), primaryMat);
    ribcage.position.y = 0.62 * bodyScale;
    ribcage.scale.z = 0.68;
    const traps = new THREE.Mesh(new THREE.CylinderGeometry(0.18 * widthMul, 0.4 * widthMul, 0.18 * bodyScale, 14), primaryMat);
    traps.position.y = 1.0 * bodyScale;
    traps.scale.z = 0.66;
    spinePivot.add(ribcage, traps);

    if (cfg.outfitStyle === 'armor') {
      const chest = new THREE.Mesh(new THREE.BoxGeometry(0.84 * widthMul, 0.56 * bodyScale, 0.52), accentMat);
      chest.position.set(0, 0.66 * bodyScale, 0.04);
      spinePivot.add(chest);
      for (const side of [-1, 1]) {
        const pauldron = new THREE.Mesh(new THREE.SphereGeometry(0.24, 12, 10, 0, Math.PI * 2, 0, Math.PI * 0.6), accentMat);
        pauldron.position.set(side * 0.54 * widthMul, 0.94 * bodyScale, 0);
        pauldron.rotation.z = -side * 0.35;
        spinePivot.add(pauldron);
      }
    } else if (cfg.outfitStyle === 'techwear') {
      const pack = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.56 * bodyScale, 0.24), trimMat);
      pack.position.set(0, 0.66 * bodyScale, -0.32);
      const glow = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.08, 0.05), accentMat);
      glow.position.set(0, 0.78 * bodyScale, -0.44);
      spinePivot.add(pack, glow);
    }

    // Neck & Andrew Loomis Head Construction
    const headPivot = new THREE.Group();
    headPivot.position.y = 1.05 * bodyScale;
    headPivot.rotation.y = pose.headY;
    spinePivot.add(headPivot);

    const neck = new THREE.Mesh(new THREE.CylinderGeometry(headR * 0.34, headR * 0.4, headR * 0.85, 12), skinMat);
    neck.position.y = headR * 0.26;
    headPivot.add(neck);

    const headY = headR * 1.38;
    // Cranial sphere (squashed slightly on X for Loomis side-planes)
    const cranium = new THREE.Mesh(new THREE.SphereGeometry(headR, Math.max(16, seg), Math.max(14, Math.floor(seg * 0.8))), skinMat);
    cranium.position.y = headY;
    cranium.scale.set(0.86, 1.02, 0.96);
    headPivot.add(cranium);

    // Flattened Loomis side-planes + ears
    const earGeo = new THREE.CylinderGeometry(headR * 0.16, headR * 0.14, headR * 0.08, 10);
    earGeo.rotateZ(Math.PI / 2);
    for (const side of [-1, 1]) {
      const ear = new THREE.Mesh(earGeo, skinMat);
      ear.position.set(side * headR * 0.88, headY - headR * 0.1, -headR * 0.08);
      headPivot.add(ear);
    }

    // Tapered jaw wedge (chin landmark)
    const jaw = new THREE.Mesh(new THREE.CylinderGeometry(headR * 0.68, headR * 0.26, headR * 0.88, 8), skinMat);
    jaw.position.set(0, headY - headR * 0.56, headR * 0.14);
    jaw.scale.set(1.0, 1.0, 0.78);
    headPivot.add(jaw);

    // Nose wedge & eyes
    const nose = new THREE.Mesh(new THREE.ConeGeometry(headR * 0.13, headR * 0.36, 4), skinMat);
    nose.position.set(0, headY - headR * 0.16, headR * 0.96);
    nose.rotation.x = Math.PI * 0.32;
    headPivot.add(nose);

    const eyeMat = makeMat('#0F172A', 0.2, 0.1);
    materials.push(eyeMat);
    for (const side of [-1, 1]) {
      const eye = new THREE.Mesh(new THREE.SphereGeometry(headR * 0.09, 10, 8), eyeMat);
      eye.position.set(side * headR * 0.31, headY + headR * 0.04, headR * 0.82);
      headPivot.add(eye);
    }

    // Hairstyles
    if (cfg.hairStyle !== 'bald') {
      const cap = new THREE.Mesh(
        new THREE.SphereGeometry(headR * 1.06, 16, 12, 0, Math.PI * 2, 0, Math.PI * 0.56),
        hairMat,
      );
      cap.position.set(0, headY + headR * 0.06, -headR * 0.06);
      cap.scale.set(0.89, 1.02, 0.98);
      headPivot.add(cap);

      if (cfg.hairStyle === 'bun') {
        const bun = new THREE.Mesh(new THREE.SphereGeometry(headR * 0.42, 12, 10), hairMat);
        bun.position.set(0, headY + headR * 0.55, -headR * 0.85);
        headPivot.add(bun);
      } else if (cfg.hairStyle === 'ponytail') {
        const tail = new THREE.Mesh(new THREE.ConeGeometry(headR * 0.34, headR * 1.45, 10), hairMat);
        tail.position.set(0, headY - headR * 0.35, -headR * 0.98);
        tail.rotation.x = Math.PI + 0.35;
        headPivot.add(tail);
      } else if (cfg.hairStyle === 'long' || cfg.hairStyle === 'bob') {
        const dropH = cfg.hairStyle === 'long' ? headR * 1.95 : headR * 1.15;
        const back = new THREE.Mesh(new THREE.CylinderGeometry(headR * 0.9, headR * 0.96, dropH, 12), hairMat);
        back.position.set(0, headY - dropH * 0.35, -headR * 0.24);
        headPivot.add(back);
      } else if (cfg.hairStyle === 'spiky') {
        for (let i = 0; i < 6; i++) {
          const spike = new THREE.Mesh(new THREE.ConeGeometry(headR * 0.24, headR * 0.72, 6), hairMat);
          const a = (i / 6) * Math.PI * 2;
          spike.position.set(Math.cos(a) * headR * 0.55, headY + headR * 0.82, Math.sin(a) * headR * 0.45 - headR * 0.1);
          spike.rotation.z = -Math.cos(a) * 0.55;
          spike.rotation.x = Math.sin(a) * 0.4;
          headPivot.add(spike);
        }
      }
    }

    // Optional Loomis Construction Guide Overlay (inspired by Plonq/draw-tools & koizuka/drawing-practice)
    if (cfg.showLoomisGuides) {
      const browRing = new THREE.Mesh(new THREE.TorusGeometry(headR * 1.04, 0.008, 6, 36), new THREE.MeshBasicMaterial({ color: '#0EA5E9' }));
      browRing.position.y = headY + headR * 0.02;
      browRing.rotation.x = Math.PI / 2;
      headPivot.add(browRing);

      const centerRing = new THREE.Mesh(new THREE.TorusGeometry(headR * 1.04, 0.008, 6, 36), new THREE.MeshBasicMaterial({ color: '#38BDF8' }));
      centerRing.position.y = headY;
      centerRing.rotation.y = Math.PI / 2;
      headPivot.add(centerRing);

      const sideGuideMat = new THREE.MeshBasicMaterial({ color: '#0284C7' });
      for (const side of [-1, 1]) {
        const sideCircle = new THREE.Mesh(new THREE.TorusGeometry(headR * 0.66, 0.007, 6, 28), sideGuideMat);
        sideCircle.position.set(side * headR * 0.86, headY, -headR * 0.06);
        sideCircle.rotation.y = Math.PI / 2;
        headPivot.add(sideCircle);
      }
      materials.push(browRing.material, centerRing.material, sideGuideMat);
    }

    // Helper for articulated arms (tightly seated shoulder deltoids)
    const buildArm = (side: -1 | 1, shX: number, shZ: number, elX: number) => {
      const shPivot = new THREE.Group();
      shPivot.position.set(side * 0.42 * widthMul, 0.9 * bodyScale, 0);
      shPivot.rotation.set(shX, 0, shZ);
      const deltoid = new THREE.Mesh(new THREE.SphereGeometry(0.145 * widthMul, 12, 10), primaryMat);
      const upperArm = new THREE.Mesh(new THREE.CylinderGeometry(0.11 * widthMul, 0.095 * widthMul, 0.72 * bodyScale, 10), primaryMat);
      upperArm.position.y = -0.36 * bodyScale;
      const elPivot = new THREE.Group();
      elPivot.position.y = -0.72 * bodyScale;
      elPivot.rotation.x = elX;
      const forearm = new THREE.Mesh(new THREE.CylinderGeometry(0.092 * widthMul, 0.072 * widthMul, 0.68 * bodyScale, 10), skinMat);
      forearm.position.y = -0.34 * bodyScale;
      const hand = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.18, 0.09), skinMat);
      hand.position.y = -0.74 * bodyScale;
      elPivot.add(forearm, hand);
      shPivot.add(deltoid, upperArm, elPivot);
      spinePivot.add(shPivot);
    };
    buildArm(-1, pose.shLX, pose.shLZ, pose.elLX);
    buildArm(1, pose.shRX, pose.shRZ, pose.elRX);

    // Helper for articulated legs
    const buildLeg = (side: -1 | 1, hipX: number, kneeX: number) => {
      const hipPivot = new THREE.Group();
      hipPivot.position.set(side * 0.21 * widthMul, -0.14 * bodyScale, 0);
      hipPivot.rotation.x = hipX;
      const thigh = new THREE.Mesh(new THREE.CylinderGeometry(0.145 * widthMul, 0.118 * widthMul, 0.86 * bodyScale, 10), trimMat);
      thigh.position.y = -0.43 * bodyScale;
      const kneePivot = new THREE.Group();
      kneePivot.position.y = -0.86 * bodyScale;
      kneePivot.rotation.x = kneeX;
      const shin = new THREE.Mesh(new THREE.CylinderGeometry(0.112 * widthMul, 0.088 * widthMul, 0.84 * bodyScale, 10), trimMat);
      shin.position.y = -0.42 * bodyScale;
      const foot = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.14, 0.42), primaryMat);
      foot.position.set(0, -0.86 * bodyScale, 0.12);
      kneePivot.add(shin, foot);
      hipPivot.add(thigh, kneePivot);
      pelvisGroup.add(hipPivot);
    };
    buildLeg(-1, pose.legLX, pose.kneeL);
    buildLeg(1, pose.legRX, pose.kneeR);

    track(pelvisGroup, pelvisY, 0.35);
    // Vertical plumb line in Loomis guide mode
    if (cfg.showLoomisGuides) {
      const plumbGeo = new THREE.BufferGeometry().setFromPoints([
        new THREE.Vector3(0, 0.22, -0.58),
        new THREE.Vector3(0, pelvisY + 2.02 * bodyScale, -0.58),
      ]);
      const plumb = new THREE.Line(plumbGeo, lineMat);
      root.add(plumb);
    }
  } else if (spec.preset === 'terrain') {
    // ZyFou/ProceduralTerrains-inspired multi-octave fBM + ridged peak diorama with biome vertex colors
    const gridSegs = lowPolyBudget ? 28 : 44;
    const size = 6.2;
    const waterLevel = 0.42;
    const seedInt = Math.floor(rng.next() * 9999);
    const sampleH = (nx: number, nz: number): number => {
      const d = Math.hypot(nx, nz);
      const mask = Math.max(0, 1 - Math.pow(d * 1.18, 2.2));
      const fbm =
        sampleTileNoise(nx * 2.2 + 2, nz * 2.2 + 2, 16, seedInt) * 0.52 +
        sampleTileNoise(nx * 4.4 + 5, nz * 4.4 + 5, 16, seedInt + 17) * 0.28 +
        sampleTileNoise(nx * 8.8 + 9, nz * 8.8 + 9, 16, seedInt + 41) * 0.14;
      const ridge = 1 - Math.abs(fbm * 2 - 1);
      return (fbm * 1.65 + ridge * ridge * 1.45) * mask;
    };

    const geo = new THREE.PlaneGeometry(size, size, gridSegs, gridSegs);
    geo.rotateX(-Math.PI / 2);
    const pos = geo.attributes.position as THREE.BufferAttribute;
    const colors = new Float32Array(pos.count * 3);
    const col = new THREE.Color();
    const treePositions: THREE.Vector3[] = [];

    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i);
      const z = pos.getZ(i);
      const hVal = sampleH(x / (size * 0.5), z / (size * 0.5));
      pos.setY(i, Math.max(0.08, hVal));
      if (hVal < 0.24) col.set('#1E4E79');       // deep water
      else if (hVal < 0.42) col.set('#38BDF8');  // shallow coast
      else if (hVal < 0.56) col.set('#E6C993');  // beach sand
      else if (hVal < 1.05) col.set('#4D7C44');  // lush grass
      else if (hVal < 1.48) col.set('#355E3B');  // highland forest
      else if (hVal < 1.98) col.set('#64748B');  // alpine rock
      else col.set('#F8FAFC');                   // snow cap
      colors[i * 3] = col.r;
      colors[i * 3 + 1] = col.g;
      colors[i * 3 + 2] = col.b;

      if (hVal > 0.62 && hVal < 1.32 && Math.hypot(x, z) < size * 0.42 && treePositions.length < (lowPolyBudget ? 18 : 34)) {
        if (((i * 2654435761) >>> 0) % 13 === 0) {
          treePositions.push(new THREE.Vector3(x, hVal, z));
        }
      }
    }
    geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    geo.computeVertexNormals();

    const terrainMat = new THREE.MeshStandardMaterial({
      vertexColors: true,
      roughness: 0.88,
      metalness: 0.04,
      flatShading: lowPolyBudget,
      wireframe: Boolean(spec.wireframe),
    });
    materials.push(terrainMat);
    const terrainMesh = new THREE.Mesh(geo, terrainMat);
    terrainMesh.castShadow = true;
    terrainMesh.receiveShadow = true;
    track(terrainMesh, 0.36, 0.25);

    // Cutaway diorama plinth + translucent water layer
    const plinth = new THREE.Mesh(new THREE.BoxGeometry(size + 0.06, 0.42, size + 0.06), stoneMat);
    track(plinth, 0.21, 0);
    const waterMat = new THREE.MeshPhysicalMaterial({
      color: '#0EA5E9',
      roughness: 0.14,
      metalness: 0.08,
      transparent: true,
      opacity: 0.62,
    });
    materials.push(waterMat);
    const water = new THREE.Mesh(new THREE.PlaneGeometry(size - 0.04, size - 0.04), waterMat);
    water.rotation.x = -Math.PI / 2;
    track(water, 0.36 + waterLevel, 0.12);

    // Instanced low-poly pine forest for crisp depth with 1 draw call
    if (treePositions.length > 0) {
      const pineGeo = new THREE.ConeGeometry(0.14, 0.46, 6);
      pineGeo.translate(0, 0.23, 0);
      const pineMat = makeMat('#1F4D32', 0.86, 0.02, { useRelief: false });
      materials.push(pineMat);
      const pines = new THREE.InstancedMesh(pineGeo, pineMat, treePositions.length);
      const dummy = new THREE.Object3D();
      treePositions.forEach((tp, idx) => {
        const s = 0.72 + (idx % 5) * 0.12;
        dummy.position.set(tp.x, tp.y + 0.34, tp.z);
        dummy.scale.set(s, s, s);
        dummy.rotation.y = idx * 1.1;
        dummy.updateMatrix();
        pines.setMatrixAt(idx, dummy.matrix);
      });
      pines.instanceMatrix.needsUpdate = true;
      pines.castShadow = true;
      root.add(pines);
    }
  } else {
    // Refined kinetic sculpture using TorusKnot / Lathe pedestal / Accent core
    const base = new THREE.Mesh(new THREE.CylinderGeometry(2.05, 2.3, 0.42, seg), stoneMat);
    track(base, 0.21, 0);
    const column = new THREE.Mesh(new THREE.CylinderGeometry(0.66, 0.96, 1.75, 6), trimMat);
    track(column, 1.3, 0.42);
    const knot = new THREE.Mesh(new THREE.TorusKnotGeometry(0.92, 0.2, lowPolyBudget ? 48 : 80, 14, 2 + Math.floor(rng.next() * 2), 3), primaryMat);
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

export interface SceneHierarchyNode {
  name: string;
  type: 'Group' | 'Mesh' | 'InstancedMesh' | 'Line' | 'Object3D';
  depth: number;
  position: [number, number, number];
  triangles: number;
  childrenCount: number;
}

/** Lightweight entity-component scene graph inspector modeled after g3n/engine. */
export function inspectSceneHierarchy(root: THREE.Object3D | null): SceneHierarchyNode[] {
  if (!root) return [];
  const out: SceneHierarchyNode[] = [];
  const walk = (node: THREE.Object3D, depth: number, fallbackIdx: number) => {
    let type: SceneHierarchyNode['type'] = 'Object3D';
    let triangles = 0;
    if (node instanceof THREE.InstancedMesh) {
      type = 'InstancedMesh';
      const idx = node.geometry.getIndex();
      const pos = node.geometry.getAttribute('position');
      triangles = Math.floor(((idx ? idx.count : pos?.count ?? 0) / 3)) * node.count;
    } else if (node instanceof THREE.Mesh) {
      type = 'Mesh';
      const idx = node.geometry.getIndex();
      const pos = node.geometry.getAttribute('position');
      triangles = Math.floor((idx ? idx.count : pos?.count ?? 0) / 3);
    } else if (node instanceof THREE.Line) {
      type = 'Line';
    } else if (node instanceof THREE.Group) {
      type = 'Group';
    }
    const cleanName = node.name?.trim() || `${type}_${fallbackIdx}`;
    out.push({
      name: cleanName,
      type,
      depth,
      position: [
        Math.round(node.position.x * 1000) / 1000,
        Math.round(node.position.y * 1000) / 1000,
        Math.round(node.position.z * 1000) / 1000,
      ],
      triangles,
      childrenCount: node.children.length,
    });
    node.children.forEach((child, idx) => walk(child, depth + 1, idx + 1));
  };
  walk(root, 0, 0);
  return out;
}

function godotSanitizeName(raw: string): string {
  return raw.replace(/[^a-zA-Z0-9_]/g, '_').replace(/^(\d)/, 'N_$1') || 'KarsaNode';
}

function formatTransform3D(mat: THREE.Matrix4): string {
  const e = mat.elements; // column-major
  const f = (n: number) => (Number.isFinite(n) ? n.toFixed(4) : '0');
  // Godot Transform3D expects 3x3 basis rows/cols followed by origin (x, y, z)
  return `Transform3D(${f(e[0])}, ${f(e[4])}, ${f(e[8])}, ${f(e[1])}, ${f(e[5])}, ${f(e[9])}, ${f(e[2])}, ${f(e[6])}, ${f(e[10])}, ${f(e[12])}, ${f(e[13])}, ${f(e[14])})`;
}

/**
 * Pure Godot 4.x text scene (.tscn format=3) exporter inspired by godotengine/godot.
 * Emits a valid Node3D hierarchy with MeshInstance3D sub-resources, materials,
 * DirectionalLight3D, and Camera3D ready to drop into a Godot project.
 */
export function exportObjectToGodotTscn(root: THREE.Object3D, sceneName = 'KarsaScene'): string {
  root.updateMatrixWorld(true);
  const rootName = godotSanitizeName(sceneName);
  const subResources: string[] = [];
  const nodes: string[] = [];
  const size = new THREE.Vector3();
  const box = new THREE.Box3();
  let meshIdx = 0;

  root.traverse((obj) => {
    if (!(obj instanceof THREE.Mesh) || !obj.geometry) return;
    meshIdx += 1;
    const matResId = `StandardMaterial3D_m${meshIdx}`;
    const meshResId = `BoxMesh_g${meshIdx}`;
    obj.geometry.computeBoundingBox();
    if (obj.geometry.boundingBox) box.copy(obj.geometry.boundingBox).getSize(size);
    else size.set(1, 1, 1);

    const sx = Math.max(0.05, size.x).toFixed(4);
    const sy = Math.max(0.05, size.y).toFixed(4);
    const sz = Math.max(0.05, size.z).toFixed(4);

    let colorHex = '#cbd5e1';
    let roughness = 0.65;
    let metallic = 0.15;
    const rawMat = Array.isArray(obj.material) ? obj.material[0] : obj.material;
    if (rawMat instanceof THREE.MeshStandardMaterial) {
      colorHex = `#${rawMat.color.getHexString()}`;
      roughness = rawMat.roughness;
      metallic = rawMat.metalness;
    }
    const r = parseInt(colorHex.slice(1, 3), 16) / 255;
    const g = parseInt(colorHex.slice(3, 5), 16) / 255;
    const b = parseInt(colorHex.slice(5, 7), 16) / 255;

    subResources.push(
      `[sub_resource type="StandardMaterial3D" id="${matResId}"]`,
      `albedo_color = Color(${r.toFixed(3)}, ${g.toFixed(3)}, ${b.toFixed(3)}, 1)`,
      `metallic = ${metallic.toFixed(2)}`,
      `roughness = ${roughness.toFixed(2)}`,
      '',
      `[sub_resource type="BoxMesh" id="${meshResId}"]`,
      `material = SubResource("${matResId}")`,
      `size = Vector3(${sx}, ${sy}, ${sz})`,
      '',
    );

    const nodeName = godotSanitizeName(obj.name || `Mesh_${meshIdx}`);
    nodes.push(
      `[node name="${nodeName}" type="MeshInstance3D" parent="."]`,
      `transform = ${formatTransform3D(obj.matrixWorld)}`,
      `mesh = SubResource("${meshResId}")`,
      '',
    );
  });

  const loadSteps = 1 + meshIdx * 2;
  const header = [
    `[gd_scene load_steps=${loadSteps} format=3]`,
    '',
  ];
  const sceneRoot = [
    `[node name="${rootName}" type="Node3D"]`,
    '',
    `[node name="KeyLight" type="DirectionalLight3D" parent="."]`,
    `transform = Transform3D(0.8660, -0.3536, 0.3536, 0, 0.7071, 0.7071, -0.5000, -0.6124, 0.6124, 4, 6, 4)`,
    `shadow_enabled = true`,
    '',
    `[node name="MainCamera" type="Camera3D" parent="."]`,
    `transform = Transform3D(1, 0, 0, 0, 0.9397, 0.3420, 0, -0.3420, 0.9397, 0, 3.2, 8.8)`,
    `current = true`,
    '',
  ];

  return [...header, ...subResources, ...sceneRoot, ...nodes].join('\n');
}

