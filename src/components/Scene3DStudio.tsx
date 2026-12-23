import { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { FBXLoader } from 'three/addons/loaders/FBXLoader.js';
import { GLTFExporter } from 'three/addons/exporters/GLTFExporter.js';
import { Camera, ChevronDown, ChevronUp, Download, Upload } from 'lucide-react';
import type { Scene3DPreset, Scene3DSpec } from '../types/studio';
import { downloadBlob, downloadTextFile, slugify } from '../utils/download';
import { exportObjectToFbxAscii } from '../utils/fbxExporter';
import type { RuntimeLimits } from '../engines/localAiRuntime';

const PRESETS: Scene3DPreset[] = ['sculpture', 'station', 'lighthouse', 'courtyard'];

function detectSoftwareGl(): boolean {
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

function makeContactShadow(): THREE.Mesh {
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 128;
  const ctx = c.getContext('2d');
  if (ctx) {
    const g = ctx.createRadialGradient(64, 64, 6, 64, 64, 60);
    g.addColorStop(0, 'rgba(0,0,0,0.42)');
    g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 128, 128);
  }
  const tex = new THREE.CanvasTexture(c);
  const mesh = new THREE.Mesh(
    new THREE.PlaneGeometry(7.2, 7.2),
    new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false, opacity: 0.75 }),
  );
  mesh.rotation.x = -Math.PI / 2;
  mesh.position.y = 0.015;
  return mesh;
}

function buildPresetGroup(spec: Scene3DSpec): { root: THREE.Group; parts: Array<{ obj: THREE.Object3D; baseY: number; offset: number }> } {
  const root = new THREE.Group();
  const parts: Array<{ obj: THREE.Object3D; baseY: number; offset: number }> = [];
  const primaryMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color(spec.primaryColor),
    roughness: 0.32,
    metalness: 0.55,
  });
  const accentMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color(spec.accentColor),
    roughness: 0.22,
    metalness: 0.78,
  });
  const matteMat = new THREE.MeshStandardMaterial({
    color: spec.preset === 'station' ? '#334155' : '#D6D3D1',
    roughness: 0.82,
    metalness: 0.08,
  });
  const darkMat = new THREE.MeshStandardMaterial({
    color: '#1E293B',
    roughness: 0.6,
    metalness: 0.25,
  });

  const track = (obj: THREE.Object3D, baseY: number, offset: number) => {
    obj.position.y = baseY;
    obj.traverse((child) => {
      if (child instanceof THREE.Mesh) {
        child.castShadow = true;
        child.receiveShadow = true;
      }
    });
    root.add(obj);
    parts.push({ obj, baseY, offset });
  };

  if (spec.preset === 'station') {
    const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.9, 1.05, 1.6, 20), matteMat);
    track(hub, 2.2, 0);
    const ring = new THREE.Mesh(new THREE.TorusGeometry(2.15, 0.16, 16, 48), primaryMat);
    ring.rotation.x = Math.PI / 2;
    track(ring, 2.2, 0.7);
    const spokeA = new THREE.Mesh(new THREE.BoxGeometry(4.2, 0.14, 0.18), darkMat);
    track(spokeA, 2.2, 0.35);
    const spokeB = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.14, 4.2), darkMat);
    track(spokeB, 2.2, -0.35);
    const dome = new THREE.Mesh(new THREE.SphereGeometry(0.75, 24, 16, 0, Math.PI * 2, 0, Math.PI / 2), accentMat);
    track(dome, 3.0, 1.15);
    const thruster = new THREE.Mesh(new THREE.ConeGeometry(0.55, 0.9, 16), darkMat);
    thruster.rotation.x = Math.PI;
    track(thruster, 1.05, -0.95);
    const solarL = new THREE.Mesh(new THREE.BoxGeometry(2.2, 0.06, 0.9), primaryMat);
    solarL.position.x = -2.7;
    track(solarL, 2.2, 0.25);
    const solarR = new THREE.Mesh(new THREE.BoxGeometry(2.2, 0.06, 0.9), primaryMat);
    solarR.position.x = 2.7;
    track(solarR, 2.2, 0.25);
  } else if (spec.preset === 'lighthouse') {
    const rock = new THREE.Mesh(new THREE.CylinderGeometry(2.4, 3.0, 0.65, 10), matteMat);
    track(rock, 0.325, 0);
    const tower = new THREE.Mesh(new THREE.CylinderGeometry(0.72, 1.12, 3.2, 24), new THREE.MeshStandardMaterial({ color: '#F8FAFC', roughness: 0.78, metalness: 0.05 }));
    track(tower, 2.25, 0.4);
    const band = new THREE.Mesh(new THREE.CylinderGeometry(0.84, 0.95, 0.7, 24), primaryMat);
    track(band, 2.4, 0.7);
    const deck = new THREE.Mesh(new THREE.CylinderGeometry(0.95, 0.95, 0.22, 24), darkMat);
    track(deck, 3.9, 1.05);
    const lantern = new THREE.Mesh(new THREE.CylinderGeometry(0.55, 0.55, 0.75, 16), accentMat);
    track(lantern, 4.38, 1.35);
    const roof = new THREE.Mesh(new THREE.ConeGeometry(0.82, 0.7, 16), primaryMat);
    track(roof, 5.1, 1.75);
  } else if (spec.preset === 'courtyard') {
    const plinth = new THREE.Mesh(new THREE.BoxGeometry(4.8, 0.35, 4.2), matteMat);
    track(plinth, 0.175, 0);
    const wall = new THREE.Mesh(new THREE.BoxGeometry(3.4, 1.5, 2.1), new THREE.MeshStandardMaterial({ color: '#F5F5F4', roughness: 0.85, metalness: 0.02 }));
    wall.position.z = -0.35;
    track(wall, 1.1, 0.35);
    const roof = new THREE.Mesh(new THREE.BoxGeometry(3.9, 0.24, 2.6), primaryMat);
    roof.position.z = -0.35;
    track(roof, 1.98, 0.95);
    const pool = new THREE.Mesh(new THREE.BoxGeometry(2.3, 0.12, 1.15), accentMat);
    pool.position.z = 1.25;
    track(pool, 0.41, 0.1);
    const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.18, 1.4, 10), new THREE.MeshStandardMaterial({ color: '#78350F', roughness: 0.9 }));
    trunk.position.set(-1.75, 0, 1.15);
    track(trunk, 1.05, 0.25);
    const crown = new THREE.Mesh(new THREE.DodecahedronGeometry(0.68, 0), new THREE.MeshStandardMaterial({ color: '#15803D', roughness: 0.8 }));
    crown.position.set(-1.75, 0, 1.15);
    track(crown, 2.0, 0.85);
  } else {
    const base = new THREE.Mesh(new THREE.CylinderGeometry(2.0, 2.25, 0.4, 32), matteMat);
    track(base, 0.2, 0);
    const column = new THREE.Mesh(new THREE.CylinderGeometry(0.65, 0.95, 1.8, 6), darkMat);
    track(column, 1.3, 0.45);
    const torus = new THREE.Mesh(new THREE.TorusGeometry(1.18, 0.24, 20, 48), primaryMat);
    torus.rotation.x = Math.PI / 5;
    track(torus, 2.45, 0.95);
    const orb = new THREE.Mesh(new THREE.OctahedronGeometry(0.62, 1), accentMat);
    track(orb, 2.55, 1.45);
    const cap = new THREE.Mesh(new THREE.TorusGeometry(0.55, 0.08, 12, 32), primaryMat);
    cap.rotation.y = Math.PI / 2;
    track(cap, 3.65, 1.9);
  }

  return { root, parts };
}

interface Scene3DStudioProps {
  spec: Scene3DSpec;
  onChange: (next: Scene3DSpec) => void;
  limits?: RuntimeLimits;
}

export function Scene3DStudio({ spec, onChange, limits }: Scene3DStudioProps) {
  const maxDpr = limits?.maxDpr ?? 2;
  const allowShadows = limits?.enableShadows ?? true;
  const mountRef = useRef<HTMLDivElement | null>(null);
  const specRef = useRef<Scene3DSpec>(spec);
  const [dockOpen, setDockOpen] = useState(true);
  const [exportOpen, setExportOpen] = useState(false);
  const [customModelName, setCustomModelName] = useState<string | null>(null);
  const [statusMsg, setStatusMsg] = useState('');
  const actionsRef = useRef<{
    rebuild: () => void;
    loadFile: (file: File) => Promise<void>;
    clearCustom: () => void;
    setCameraPreset: (p: 'hero' | 'top' | 'side') => void;
    exportPng: () => void;
    exportGlb: () => void;
    exportGltf: () => void;
    exportFbx: () => void;
  } | null>(null);

  specRef.current = spec;

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const isSoftwareGl = detectSoftwareGl();
    const renderer = new THREE.WebGLRenderer({
      antialias: !isSoftwareGl,
      powerPreference: 'high-performance',
    });
    const useShadows = allowShadows && !isSoftwareGl;
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.1;
    renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, maxDpr));
    renderer.shadowMap.enabled = useShadows;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.setSize(container.clientWidth || 640, container.clientHeight || 420);
    container.innerHTML = '';
    container.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    const pmrem = new THREE.PMREMGenerator(renderer);
    const envTex = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    scene.environment = envTex;
    pmrem.dispose();

    const camera = new THREE.PerspectiveCamera(42, (container.clientWidth || 640) / (container.clientHeight || 420), 0.1, 80);
    camera.position.set(5.4, 3.8, 6.4);

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.target.set(0, 1.8, 0);
    controls.enableDamping = !isSoftwareGl;
    controls.dampingFactor = 0.08;
    controls.maxPolarAngle = Math.PI * 0.49;
    controls.minDistance = 2.6;
    controls.maxDistance = 16;

    const hemi = new THREE.HemisphereLight('#DBEAFE', '#78716C', 0.9);
    scene.add(hemi);

    const key = new THREE.DirectionalLight('#FFF3DC', 2.2);
    key.position.set(6, 9, 5);
    key.castShadow = useShadows;
    key.shadow.mapSize.set(useShadows ? 1024 : 512, useShadows ? 1024 : 512);
    key.shadow.camera.left = -6;
    key.shadow.camera.right = 6;
    key.shadow.camera.top = 6;
    key.shadow.camera.bottom = -6;
    key.shadow.bias = -0.0005;
    key.shadow.normalBias = 0.02;
    scene.add(key);

    const rim = new THREE.DirectionalLight('#93C5FD', 0.8);
    rim.position.set(-5, 4, -5);
    scene.add(rim);

    const ground = new THREE.Mesh(
      new THREE.CircleGeometry(28, 48),
      new THREE.MeshStandardMaterial({ color: '#E5E7EB', roughness: 0.92, metalness: 0.02 }),
    );
    ground.rotation.x = -Math.PI / 2;
    ground.receiveShadow = true;
    scene.add(ground);

    const shadowDisc = makeContactShadow();
    scene.add(shadowDisc);

    let currentGroup: THREE.Group | null = null;
    let currentParts: Array<{ obj: THREE.Object3D; baseY: number; offset: number }> = [];
    let isCustomLoaded = false;

    let frameId = 0;
    let renderBusy = false;
    let renderDirty = false;
    let camTargetPos: THREE.Vector3 | null = null;

    function afterDraw(cb: () => void) {
      const gl = renderer.getContext() as WebGL2RenderingContext;
      const sync = gl.fenceSync?.(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
      gl.flush();
      const poll = () => {
        const state = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
        if (state === gl.UNSIGNALED) {
          frameId = window.setTimeout(poll, 5);
        } else {
          if (sync) gl.deleteSync(sync);
          frameId = window.setTimeout(cb, 80);
        }
      };
      frameId = window.setTimeout(poll, 5);
    }

    function applySceneState() {
      const s = specRef.current;
      const bg = new THREE.Color(s.fogColor);
      scene.background = bg;
      scene.fog = new THREE.FogExp2(s.fogColor, 0.042);
      key.color.setHSL(0.08 + (1 - s.lightWarmth) * 0.45, 0.45, 0.88);
      for (const p of currentParts) {
        p.obj.position.y = p.baseY + p.offset * s.explodeAmount;
      }
      if (ground.material instanceof THREE.MeshStandardMaterial) {
        ground.material.color.set(s.preset === 'station' ? '#1E293B' : '#E5E7EB');
      }
    }

    function disposeGroup(group: THREE.Group | null) {
      if (!group) return;
      scene.remove(group);
      group.traverse((c) => {
        if (c instanceof THREE.Mesh) {
          c.geometry.dispose();
          if (Array.isArray(c.material)) c.material.forEach((m) => m.dispose());
          else c.material.dispose();
        }
      });
    }

    function normalizeAndMountCustom(obj: THREE.Object3D, label: string) {
      disposeGroup(currentGroup);
      const wrapper = new THREE.Group();
      const box = new THREE.Box3().setFromObject(obj);
      const size = box.getSize(new THREE.Vector3());
      const center = box.getCenter(new THREE.Vector3());
      const maxDim = Math.max(size.x, size.y, size.z, 0.001);
      const scale = 3.2 / maxDim;
      obj.scale.multiplyScalar(scale);
      obj.position.set(-center.x * scale, -box.min.y * scale + 0.02, -center.z * scale);
      obj.traverse((child) => {
        if (child instanceof THREE.Mesh) {
          child.castShadow = useShadows;
          child.receiveShadow = true;
        }
      });
      wrapper.add(obj);
      currentGroup = wrapper;
      currentParts = [];
      isCustomLoaded = true;
      scene.add(wrapper);
      setCustomModelName(label);
      setStatusMsg(`Loaded ${label}`);
      requestRender();
    }

    function rebuild() {
      if (isCustomLoaded) {
        applySceneState();
        requestRender();
        return;
      }
      disposeGroup(currentGroup);
      const built = buildPresetGroup(specRef.current);
      currentGroup = built.root;
      currentParts = built.parts;
      scene.add(currentGroup);
      applySceneState();
      requestRender();
    }

    function requestRender() {
      if (renderBusy) {
        renderDirty = true;
        return;
      }
      renderBusy = true;
      frameId = window.requestAnimationFrame(() => {
        renderDirty = false;
        if (camTargetPos) {
          camera.position.lerp(camTargetPos, isSoftwareGl ? 1 : 0.16);
          if (camera.position.distanceTo(camTargetPos) < 0.04) camTargetPos = null;
        }
        controls.update();
        renderer.render(scene, camera);
        const done = () => {
          renderBusy = false;
          if (renderDirty || camTargetPos) requestRender();
        };
        if (isSoftwareGl) afterDraw(done);
        else done();
      });
    }

    controls.addEventListener('change', requestRender);
    controls.addEventListener('start', () => {
      camTargetPos = null;
    });

    actionsRef.current = {
      rebuild,
      loadFile: async (file: File) => {
        const lower = file.name.toLowerCase();
        const url = URL.createObjectURL(file);
        try {
          setStatusMsg(`Loading ${file.name}...`);
          if (lower.endsWith('.fbx')) {
            const loader = new FBXLoader();
            const fbx = await loader.loadAsync(url);
            normalizeAndMountCustom(fbx, file.name);
          } else {
            const loader = new GLTFLoader();
            const gltf = await loader.loadAsync(url);
            normalizeAndMountCustom(gltf.scene, file.name);
          }
        } catch (err) {
          setStatusMsg(err instanceof Error ? `Load failed: ${err.message}` : 'Could not load 3D file.');
        } finally {
          URL.revokeObjectURL(url);
        }
      },
      clearCustom: () => {
        isCustomLoaded = false;
        setCustomModelName(null);
        setStatusMsg('');
        rebuild();
      },
      setCameraPreset: (p) => {
        if (p === 'hero') camTargetPos = new THREE.Vector3(5.4, 3.8, 6.4);
        else if (p === 'top') camTargetPos = new THREE.Vector3(0.2, 8.8, 2.2);
        else camTargetPos = new THREE.Vector3(7.4, 2.1, 0.2);
        requestRender();
      },
      exportPng: () => {
        renderer.render(scene, camera);
        renderer.domElement.toBlob((blob) => {
          if (blob) downloadBlob(`${slugify(specRef.current.title)}-3d.png`, blob);
        }, 'image/png');
        setStatusMsg('Exported PNG.');
      },
      exportGlb: () => {
        if (!currentGroup) return;
        const exporter = new GLTFExporter();
        exporter.parse(
          currentGroup,
          (result) => {
            if (result instanceof ArrayBuffer) {
              downloadBlob(`${slugify(specRef.current.title)}.glb`, new Blob([result], { type: 'model/gltf-binary' }));
              setStatusMsg('Exported GLB.');
            }
          },
          () => setStatusMsg('GLB export failed.'),
          { binary: true },
        );
      },
      exportGltf: () => {
        if (!currentGroup) return;
        const exporter = new GLTFExporter();
        exporter.parse(
          currentGroup,
          (result) => {
            downloadTextFile(
              `${slugify(specRef.current.title)}.gltf`,
              JSON.stringify(result, null, 2),
              'model/gltf+json',
            );
            setStatusMsg('Exported GLTF.');
          },
          () => setStatusMsg('GLTF export failed.'),
          { binary: false },
        );
      },
      exportFbx: () => {
        if (!currentGroup) return;
        const ascii = exportObjectToFbxAscii(currentGroup, specRef.current.title);
        downloadTextFile(`${slugify(specRef.current.title)}.fbx`, ascii, 'application/octet-stream');
        setStatusMsg('Exported FBX.');
      },
    };

    rebuild();
    if (!isSoftwareGl) {
      renderer.compile(scene, camera);
    }

    const ro = new ResizeObserver(() => {
      if (!container) return;
      const w = container.clientWidth || 640;
      const h = container.clientHeight || 420;
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
      requestRender();
    });
    ro.observe(container);

    return () => {
      ro.disconnect();
      window.cancelAnimationFrame(frameId);
      window.clearTimeout(frameId);
      controls.dispose();
      envTex.dispose();
      renderer.dispose();
      actionsRef.current = null;
    };
  }, [allowShadows, maxDpr]);

  useEffect(() => {
    actionsRef.current?.rebuild();
  }, [spec.preset, spec.primaryColor, spec.accentColor, spec.fogColor, spec.lightWarmth, spec.explodeAmount]);

  return (
    <div className="relative overflow-hidden rounded-xl border border-neutral-200 bg-neutral-900 dark:border-neutral-800">
      <div
        ref={mountRef}
        data-testid="scene-3d-canvas"
        className="h-[460px] w-full sm:h-[540px]"
      />

      <div className="pointer-events-none absolute top-3 left-3 right-3 flex items-start justify-between gap-2">
        <div className="flex flex-col gap-1">
          <div className="rounded-lg bg-black/60 px-3 py-1.5 text-xs font-medium text-white">
            {customModelName ?? `${spec.title} · ${spec.preset}`}
          </div>
          {statusMsg && (
            <div className="pointer-events-auto flex items-center gap-2 rounded-lg bg-black/60 px-2.5 py-1 text-[11px] text-white/90">
              <span>{statusMsg}</span>
              {customModelName && (
                <button
                  type="button"
                  onClick={() => actionsRef.current?.clearCustom()}
                  className="underline"
                >
                  Reset
                </button>
              )}
            </div>
          )}
        </div>
        <div className="pointer-events-auto relative flex items-center gap-1.5">
          <label className="min-h-[38px] cursor-pointer rounded-lg bg-black/60 px-3 text-xs font-medium text-white hover:bg-black/80 flex items-center gap-1.5">
            <Upload className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">Upload</span>
            <input
              type="file"
              accept=".glb,.gltf,.fbx"
              className="hidden"
              aria-label="Upload 3D GLB, GLTF, or FBX file"
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) void actionsRef.current?.loadFile(file);
                e.currentTarget.value = '';
              }}
            />
          </label>
          <button
            type="button"
            aria-expanded={exportOpen}
            aria-label="Export 3D file options"
            onClick={() => setExportOpen((v) => !v)}
            className="min-h-[38px] rounded-lg bg-black/65 px-3 text-xs font-medium text-white hover:bg-black/85 flex items-center gap-1"
          >
            <Download className="h-3.5 w-3.5" /> Export <ChevronDown className="h-3 w-3" />
          </button>
          {exportOpen && (
            <div className="absolute top-11 right-0 z-20 flex w-28 flex-col overflow-hidden rounded-lg border border-white/15 bg-neutral-900 py-1 text-xs text-white shadow-lg">
              <button type="button" onClick={() => { setExportOpen(false); actionsRef.current?.exportGlb(); }} className="min-h-[36px] px-3 text-left hover:bg-white/15">GLB</button>
              <button type="button" onClick={() => { setExportOpen(false); actionsRef.current?.exportGltf(); }} className="min-h-[36px] px-3 text-left hover:bg-white/15">GLTF</button>
              <button type="button" onClick={() => { setExportOpen(false); actionsRef.current?.exportFbx(); }} className="min-h-[36px] px-3 text-left hover:bg-white/15">FBX</button>
              <button type="button" onClick={() => { setExportOpen(false); actionsRef.current?.exportPng(); }} className="min-h-[36px] px-3 text-left hover:bg-white/15">PNG</button>
            </div>
          )}
        </div>
      </div>

      <div className="pointer-events-none absolute bottom-3 left-1/2 w-[min(680px,94%)] -translate-x-1/2 flex flex-col items-center">
        <button
          type="button"
          onClick={() => setDockOpen((v) => !v)}
          className="pointer-events-auto mb-1.5 min-h-[32px] rounded-full bg-black/65 px-3 text-xs font-medium text-white flex items-center gap-1"
        >
          {dockOpen ? <ChevronDown className="h-3.5 w-3.5" /> : <ChevronUp className="h-3.5 w-3.5" />}
          {dockOpen ? 'Hide controls' : 'Controls'}
        </button>

        {dockOpen && (
          <div className="pointer-events-auto flex w-full flex-wrap items-center justify-between gap-3 rounded-xl bg-black/72 px-4 py-3 text-xs text-white">
            <select
              aria-label="3D scene preset"
              value={spec.preset}
              onChange={(e) => onChange({ ...spec, preset: e.target.value as Scene3DPreset })}
              className="min-h-[36px] rounded-md bg-white/12 px-2.5 text-xs text-white"
            >
              {PRESETS.map((p) => (
                <option key={p} value={p} className="text-neutral-900">{p}</option>
              ))}
            </select>

            <label className="flex items-center gap-2">
              <span className="text-white/75">Explode</span>
              <input
                type="range"
                min={0}
                max={1}
                step={0.05}
                value={spec.explodeAmount}
                onChange={(e) => onChange({ ...spec, explodeAmount: Number(e.target.value) })}
                className="w-20 accent-blue-400"
              />
            </label>

            <div className="flex items-center gap-1.5">
              <input
                type="color"
                aria-label="Primary 3D color"
                value={spec.primaryColor}
                onChange={(e) => onChange({ ...spec, primaryColor: e.target.value })}
                className="h-8 w-8 cursor-pointer rounded border border-white/25 bg-transparent"
              />
              <input
                type="color"
                aria-label="Accent 3D color"
                value={spec.accentColor}
                onChange={(e) => onChange({ ...spec, accentColor: e.target.value })}
                className="h-8 w-8 cursor-pointer rounded border border-white/25 bg-transparent"
              />
            </div>

            <div className="flex items-center gap-1">
              {(['hero', 'top', 'side'] as const).map((view) => (
                <button
                  key={view}
                  type="button"
                  onClick={() => actionsRef.current?.setCameraPreset(view)}
                  className="min-h-[32px] rounded-md bg-white/12 px-2.5 capitalize hover:bg-white/24 flex items-center gap-1"
                >
                  <Camera className="h-3 w-3" /> {view}
                </button>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
