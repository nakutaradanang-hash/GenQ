import { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { FBXLoader } from 'three/addons/loaders/FBXLoader.js';
import { GLTFExporter } from 'three/addons/exporters/GLTFExporter.js';
import { Camera, ChevronDown, ChevronUp, Crosshair, Download, Grid3x3, RotateCw, Upload } from 'lucide-react';
import {
  CAMERA_PERSPECTIVES,
  DIRECTION_8_ANGLES,
  HUMAN_HAIR_STYLES,
  HUMAN_OUTFIT_STYLES,
  HUMAN_POSES,
  HUMAN_PROPORTIONS,
  SCENE_3D_PRESETS,
  type CameraPerspective,
  type Direction8,
  type HumanHairStyle,
  type HumanOutfitStyle,
  type HumanPosePreset,
  type HumanProportionStyle,
  type Scene3DLightingRig,
  type Scene3DMaterialFinish,
  type Scene3DPreset,
  type Scene3DSpec,
} from '../types/studio';
import { defaultHumanConfig } from '../engines/localAiMemory';
import { buildSpriteSheetAtlasMetadata } from '../engines/loomisDrawingEngine';
import {
  buildProcedural3DGroup,
  computeScene3DStats,
  createProceduralPbrMaps,
  detectSoftwareGl,
  disposeObject3D,
  exportObjectToGodotTscn,
  exportObjectToObjAscii,
  exportObjectToStlBinary,
  inspect3DBinaryHeader,
  resolve8DirCameraPosition,
  resolveLightingRig,
  SCENE_3D_FINISHES,
  SCENE_3D_LIGHTING_RIGS,
  type ProceduralPbrMaps,
  type Scene3DStats,
  type Tracked3DPart,
} from '../engines/scene3DEngine';
import { downloadBlob, downloadTextFile, slugify } from '../utils/download';
import { exportObjectToFbxAscii } from '../utils/fbxExporter';
import type { RuntimeLimits } from '../engines/localAiRuntime';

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
    new THREE.PlaneGeometry(7.8, 7.8),
    new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false, opacity: 0.72 }),
  );
  mesh.rotation.x = -Math.PI / 2;
  mesh.position.y = 0.015;
  return mesh;
}

interface Scene3DStudioProps {
  spec: Scene3DSpec;
  onChange: (next: Scene3DSpec) => void;
  limits?: RuntimeLimits;
}

export function Scene3DStudio({ spec, onChange, limits }: Scene3DStudioProps) {
  const maxDpr = limits?.maxDpr ?? 2;
  const allowShadows = limits?.enableShadows ?? true;
  const lowPolyBudget = maxDpr <= 1;
  const mountRef = useRef<HTMLDivElement | null>(null);
  const specRef = useRef<Scene3DSpec>(spec);
  const [dockOpen, setDockOpen] = useState(true);
  const [exportOpen, setExportOpen] = useState(false);
  const [customModelName, setCustomModelName] = useState<string | null>(null);
  const [statusMsg, setStatusMsg] = useState('');
  const [stats, setStats] = useState<Scene3DStats>({ meshes: 0, parts: 0, triangles: 0, vertices: 0 });
  const actionsRef = useRef<{
    rebuild: () => void;
    loadFile: (file: File) => Promise<void>;
    clearCustom: () => void;
    setCameraPreset: (p: 'hero' | 'top' | 'side') => void;
    setAnglePerspective: (dir: Direction8, persp: CameraPerspective) => void;
    export8DirAtlas: () => void;
    exportPng: () => void;
    exportGlb: () => void;
    exportGltf: () => void;
    exportFbx: () => void;
    exportObj: () => void;
    exportStl: () => void;
    exportGodotTscn: () => void;
  } | null>(null);

  specRef.current = spec;

  // Keyboard shortcut H to toggle Cinema / Zen mode (per Three.js studio UX pattern)
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement || e.target instanceof HTMLSelectElement) {
        return;
      }
      if (e.key.toLowerCase() === 'h') setDockOpen((v) => !v);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const isSoftwareGl = detectSoftwareGl();
    const renderer = new THREE.WebGLRenderer({
      antialias: !isSoftwareGl,
      powerPreference: 'high-performance',
      preserveDrawingBuffer: isSoftwareGl,
    });
    const useShadows = allowShadows && !isSoftwareGl;
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.08;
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

    const pbrMaps: ProceduralPbrMaps = createProceduralPbrMaps(lowPolyBudget ? 32 : 64, 4207, 2);
    const maxAniso = renderer.capabilities.getMaxAnisotropy();
    pbrMaps.bumpMap.anisotropy = maxAniso;
    pbrMaps.roughnessMap.anisotropy = maxAniso;

    const camera = new THREE.PerspectiveCamera(42, (container.clientWidth || 640) / (container.clientHeight || 420), 0.1, 80);
    camera.position.set(6.8, 4.4, 8.4);

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.target.set(0, 2.35, 0);
    controls.enableDamping = !isSoftwareGl;
    controls.dampingFactor = 0.08;
    controls.maxPolarAngle = Math.PI * 0.49;
    controls.minDistance = 2.6;
    controls.maxDistance = 18;
    controls.autoRotate = Boolean(specRef.current.autoRotate) && !isSoftwareGl;
    controls.autoRotateSpeed = 1.1;

    const hemi = new THREE.HemisphereLight('#DBEAFE', '#78716C', 0.95);
    scene.add(hemi);

    const key = new THREE.DirectionalLight('#FFF3DC', 2.2);
    key.position.set(6, 9, 5);
    key.castShadow = useShadows;
    key.shadow.mapSize.set(useShadows ? 1024 : 512, useShadows ? 1024 : 512);
    key.shadow.camera.left = -7;
    key.shadow.camera.right = 7;
    key.shadow.camera.top = 7;
    key.shadow.camera.bottom = -7;
    key.shadow.bias = -0.0005;
    key.shadow.normalBias = 0.02;
    scene.add(key);

    const rim = new THREE.DirectionalLight('#93C5FD', 0.85);
    rim.position.set(-5, 4.5, -5);
    scene.add(rim);

    const ground = new THREE.Mesh(
      new THREE.CircleGeometry(30, 48),
      new THREE.MeshStandardMaterial({
        color: '#E2E6EC',
        roughness: 0.92,
        metalness: 0.02,
        bumpMap: pbrMaps.bumpMap,
        bumpScale: 0.015,
      }),
    );
    ground.rotation.x = -Math.PI / 2;
    ground.receiveShadow = true;
    scene.add(ground);

    const shadowDisc = makeContactShadow();
    scene.add(shadowDisc);

    let currentGroup: THREE.Group | null = null;
    let currentParts: Tracked3DPart[] = [];
    let isCustomLoaded = false;

    let frameId = 0;
    let renderBusy = false;
    let renderDirty = false;
    let camTargetPos: THREE.Vector3 | null = null;
    const _v = new THREE.Vector3();
    const _size = new THREE.Vector3();
    const _center = new THREE.Vector3();
    const _box = new THREE.Box3();

    function afterDraw(cb: () => void) {
      const gl = renderer.getContext() as WebGL2RenderingContext;
      const sync = gl.fenceSync?.(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
      gl.flush();
      let polls = 0;
      const poll = () => {
        polls += 1;
        const state = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
        if (state === gl.UNSIGNALED && polls < 40) {
          frameId = window.setTimeout(poll, 8);
        } else {
          if (sync) gl.deleteSync(sync);
          frameId = window.setTimeout(cb, 80);
        }
      };
      frameId = window.setTimeout(poll, 8);
    }

    function applySceneState() {
      const s = specRef.current;
      const rig = resolveLightingRig(s.lightingRig, s.preset);
      scene.background = new THREE.Color(rig.bgColor);
      scene.fog = new THREE.FogExp2(rig.bgColor, rig.fogDensity);
      hemi.color.set(rig.hemiSky);
      hemi.groundColor.set(rig.hemiGround);
      hemi.intensity = rig.hemiIntensity;
      key.color.set(rig.keyColor);
      key.intensity = rig.keyIntensity;
      rim.color.set(rig.rimColor);
      rim.intensity = rig.rimIntensity;
      renderer.toneMappingExposure = rig.exposure;
      controls.autoRotate = Boolean(s.autoRotate) && !isSoftwareGl;

      if (ground.material instanceof THREE.MeshStandardMaterial) {
        ground.material.color.set(rig.groundColor);
      }
      for (const p of currentParts) {
        p.obj.position.y = p.baseY + p.offset * s.explodeAmount;
      }
    }

    function normalizeAndMountCustom(obj: THREE.Object3D, label: string) {
      if (currentGroup) {
        scene.remove(currentGroup);
        disposeObject3D(currentGroup);
      }
      const wrapper = new THREE.Group();
      _box.setFromObject(obj);
      _box.getSize(_size);
      _box.getCenter(_center);
      const maxDim = Math.max(_size.x, _size.y, _size.z, 0.001);
      const scale = 3.4 / maxDim;
      obj.scale.multiplyScalar(scale);
      obj.position.set(-_center.x * scale, -_box.min.y * scale + 0.02, -_center.z * scale);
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
      setStats(computeScene3DStats(wrapper));
      setStatusMsg(`Loaded ${label}`);
      requestRender();
    }

    function rebuild() {
      if (isCustomLoaded) {
        applySceneState();
        requestRender();
        return;
      }
      if (currentGroup) {
        scene.remove(currentGroup);
        disposeObject3D(currentGroup);
      }
      const built = buildProcedural3DGroup(specRef.current, pbrMaps, lowPolyBudget);
      currentGroup = built.root;
      currentParts = built.parts;
      scene.add(currentGroup);
      setStats(computeScene3DStats(currentGroup));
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
          if (renderDirty || camTargetPos || controls.autoRotate) requestRender();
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
          const headBytes = new Uint8Array(await file.slice(0, 64).arrayBuffer());
          const preflight = inspect3DBinaryHeader(headBytes, file.name);
          if (!preflight.ok) {
            setStatusMsg(preflight.reason);
            return;
          }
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
        if (p === 'hero') _v.set(6.8, 4.4, 8.4);
        else if (p === 'top') _v.set(0.2, 10.6, 2.2);
        else _v.set(9.0, 2.6, 0.2);
        camTargetPos = _v.clone();
        requestRender();
      },
      setAnglePerspective: (dir, persp) => {
        const pt = resolve8DirCameraPosition(dir, persp, 9.6, controls.target.y);
        _v.set(pt.x, pt.y, pt.z);
        camTargetPos = _v.clone();
        requestRender();
      },
      export8DirAtlas: () => {
        const cell = 256;
        const cols = 4;
        const rows = 2;
        const sheet = document.createElement('canvas');
        sheet.width = cell * cols;
        sheet.height = cell * rows;
        const sctx = sheet.getContext('2d');
        if (!sctx) return;

        const savedPos = camera.position.clone();
        const savedRot = controls.autoRotate;
        const persp = specRef.current.perspective ?? 'eye-level';
        controls.autoRotate = false;

        DIRECTION_8_ANGLES.forEach((dir, idx) => {
          const pt = resolve8DirCameraPosition(dir, persp, 9.6, controls.target.y);
          camera.position.set(pt.x, pt.y, pt.z);
          camera.lookAt(controls.target);
          renderer.render(scene, camera);
          const col = idx % cols;
          const row = Math.floor(idx / cols);
          sctx.drawImage(renderer.domElement, col * cell, row * cell, cell, cell);
          sctx.fillStyle = 'rgba(0,0,0,0.62)';
          sctx.fillRect(col * cell + 6, row * cell + 6, 46, 20);
          sctx.fillStyle = '#FFFFFF';
          sctx.font = 'bold 12px monospace';
          sctx.fillText(dir, col * cell + 14, row * cell + 20);
        });

        camera.position.copy(savedPos);
        camera.lookAt(controls.target);
        controls.autoRotate = savedRot;
        renderer.render(scene, camera);

        const slug = slugify(specRef.current.title);
        sheet.toBlob((blob) => {
          if (blob) downloadBlob(`${slug}-8dir-atlas.png`, blob);
        }, 'image/png');
        const meta = buildSpriteSheetAtlasMetadata(slug, cell, cell, persp, cols);
        downloadTextFile(`${slug}-8dir-atlas.json`, JSON.stringify(meta, null, 2), 'application/json');
        setStatusMsg('Exported 8-Dir Atlas (PNG + JSON).');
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
      exportObj: () => {
        if (!currentGroup) return;
        const obj = exportObjectToObjAscii(currentGroup, specRef.current.title);
        downloadTextFile(`${slugify(specRef.current.title)}.obj`, obj, 'text/plain;charset=utf-8');
        setStatusMsg('Exported OBJ.');
      },
      exportStl: () => {
        if (!currentGroup) return;
        const stl = exportObjectToStlBinary(currentGroup);
        downloadBlob(`${slugify(specRef.current.title)}.stl`, new Blob([stl as BlobPart], { type: 'model/stl' }));
        setStatusMsg('Exported STL.');
      },
      exportGodotTscn: () => {
        if (!currentGroup) return;
        const tscn = exportObjectToGodotTscn(currentGroup, specRef.current.title);
        downloadTextFile(`${slugify(specRef.current.title)}.tscn`, tscn, 'text/plain;charset=utf-8');
        setStatusMsg('Exported Godot (.tscn).');
      },
    };

    rebuild();
    if (!isSoftwareGl) {
      renderer.compile(scene, camera);
    }

    let lastW = container.clientWidth || 640;
    let lastH = container.clientHeight || 420;
    const ro = new ResizeObserver(() => {
      if (!container) return;
      const w = container.clientWidth || 640;
      const h = container.clientHeight || 420;
      if (w === lastW && h === lastH) return;
      lastW = w;
      lastH = h;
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
      disposeObject3D(currentGroup);
      pbrMaps.dispose();
      envTex.dispose();
      renderer.dispose();
      actionsRef.current = null;
    };
  }, [allowShadows, maxDpr, lowPolyBudget]);

  useEffect(() => {
    actionsRef.current?.rebuild();
  }, [
    spec.preset,
    spec.primaryColor,
    spec.accentColor,
    spec.fogColor,
    spec.lightWarmth,
    spec.explodeAmount,
    spec.lightingRig,
    spec.materialFinish,
    spec.wireframe,
    spec.autoRotate,
    spec.seed,
    spec.human,
  ]);

  const humanCfg = spec.human ?? defaultHumanConfig();
  const updateHuman = (patch: Partial<typeof humanCfg>) => {
    onChange({
      ...spec,
      preset: 'humanoid',
      human: { ...humanCfg, ...patch },
    });
  };

  const triLabel = stats.triangles >= 1000 ? `${(stats.triangles / 1000).toFixed(1)}k` : String(stats.triangles);

  return (
    <div className="space-y-2 sm:space-y-0">
      <div className="relative overflow-hidden rounded-xl border border-neutral-200 bg-neutral-900 dark:border-neutral-800">
        <div
          ref={mountRef}
          data-testid="scene-3d-canvas"
          className="h-[340px] w-full sm:h-[540px]"
        />

        {/* Minimal top overlay — no backdrop-filter over WebGL */}
        <div className="pointer-events-none absolute top-2.5 left-2.5 right-2.5 flex items-start justify-between gap-2">
          <div className="flex max-w-[60%] flex-col gap-1">
            <div className="hidden truncate rounded-lg bg-black/70 px-2.5 py-1.5 text-xs font-medium text-white sm:block">
              {customModelName ?? spec.title}
            </div>
            <div className="inline-flex w-fit items-center gap-1.5 whitespace-nowrap rounded-md bg-black/70 px-2 py-1 text-[11px] font-medium text-white/90 tabular-nums">
              <span className="capitalize">{spec.preset}</span>
              <span className="hidden sm:inline">·</span>
              <span className="hidden sm:inline">{stats.parts} parts</span>
              <span>·</span>
              <span>{triLabel} tris</span>
            </div>
            {statusMsg && (
              <div className="pointer-events-auto flex w-fit items-center gap-2 rounded-md bg-black/70 px-2.5 py-1 text-[11px] text-white">
                <span className="truncate">{statusMsg}</span>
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

          <div className="pointer-events-auto relative flex shrink-0 items-center gap-1.5">
            <label className="flex min-h-[36px] cursor-pointer items-center gap-1.5 rounded-lg bg-black/70 px-2.5 text-xs font-medium text-white hover:bg-black/85">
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
              className="flex min-h-[36px] items-center gap-1 rounded-lg bg-black/75 px-2.5 text-xs font-medium text-white hover:bg-black/90"
            >
              <Download className="h-3.5 w-3.5" />
              <span>Export</span>
              <ChevronDown className="h-3 w-3" />
            </button>
            {exportOpen && (
              <div className="absolute top-10 right-0 z-20 flex w-36 flex-col overflow-hidden rounded-lg border border-white/15 bg-neutral-900 py-1 text-xs text-white shadow-lg">
                <button type="button" onClick={() => { setExportOpen(false); actionsRef.current?.exportGlb(); }} className="min-h-[36px] px-3 text-left hover:bg-white/15">GLB (Binary)</button>
                <button type="button" onClick={() => { setExportOpen(false); actionsRef.current?.exportGltf(); }} className="min-h-[36px] px-3 text-left hover:bg-white/15">GLTF (JSON)</button>
                <button type="button" onClick={() => { setExportOpen(false); actionsRef.current?.exportFbx(); }} className="min-h-[36px] px-3 text-left hover:bg-white/15">FBX (ASCII)</button>
                <button type="button" onClick={() => { setExportOpen(false); actionsRef.current?.exportObj(); }} className="min-h-[36px] px-3 text-left hover:bg-white/15">OBJ (Mesh)</button>
                <button type="button" onClick={() => { setExportOpen(false); actionsRef.current?.exportStl(); }} className="min-h-[36px] px-3 text-left hover:bg-white/15">STL (Print)</button>
                <button type="button" onClick={() => { setExportOpen(false); actionsRef.current?.exportGodotTscn(); }} className="min-h-[36px] px-3 text-left hover:bg-white/15">Godot (.tscn)</button>
                <button type="button" onClick={() => { setExportOpen(false); actionsRef.current?.export8DirAtlas(); }} className="min-h-[36px] px-3 text-left hover:bg-white/15">8-Dir Atlas</button>
                <button type="button" onClick={() => { setExportOpen(false); actionsRef.current?.exportPng(); }} className="min-h-[36px] px-3 text-left hover:bg-white/15">PNG Render</button>
              </div>
            )}
          </div>
        </div>

        {/* Desktop floating bottom dock (inside viewport, collapsible for Zen mode) */}
        <div className="pointer-events-none hidden sm:absolute sm:bottom-3 sm:left-1/2 sm:flex sm:w-[min(860px,96%)] sm:-translate-x-1/2 sm:flex-col sm:items-center">
          <button
            type="button"
            onClick={() => setDockOpen((v) => !v)}
            className="pointer-events-auto mb-1.5 flex min-h-[30px] items-center gap-1 rounded-full bg-black/70 px-3 text-xs font-medium text-white hover:bg-black/85"
          >
            {dockOpen ? <ChevronDown className="h-3.5 w-3.5" /> : <ChevronUp className="h-3.5 w-3.5" />}
            {dockOpen ? 'Hide controls' : 'Controls'}
          </button>

          {dockOpen && (
            <div className="pointer-events-auto flex w-full flex-wrap items-center justify-between gap-2.5 rounded-xl bg-black/78 px-3.5 py-2.5 text-xs text-white">
              <select
                aria-label="3D scene preset"
                value={spec.preset}
                onChange={(e) => {
                  const nextPreset = e.target.value as Scene3DPreset;
                  onChange({
                    ...spec,
                    preset: nextPreset,
                    human: nextPreset === 'humanoid' ? (spec.human ?? defaultHumanConfig()) : spec.human,
                  });
                }}
                className="min-h-[34px] rounded-md bg-white/14 px-2 capitalize text-xs text-white"
              >
                {SCENE_3D_PRESETS.map((p) => (
                  <option key={p} value={p} className="capitalize text-neutral-900">{p}</option>
                ))}
              </select>

              <select
                aria-label="3D lighting rig"
                value={spec.lightingRig ?? resolveLightingRig(undefined, spec.preset).id}
                onChange={(e) => onChange({ ...spec, lightingRig: e.target.value as Scene3DLightingRig })}
                className="min-h-[34px] rounded-md bg-white/14 px-2 text-xs text-white"
              >
                {SCENE_3D_LIGHTING_RIGS.map((r) => (
                  <option key={r.id} value={r.id} className="text-neutral-900">{r.label}</option>
                ))}
              </select>

              <select
                aria-label="3D material finish"
                value={spec.materialFinish ?? 'balanced'}
                onChange={(e) => onChange({ ...spec, materialFinish: e.target.value as Scene3DMaterialFinish })}
                className="min-h-[34px] rounded-md bg-white/14 px-2 text-xs text-white"
              >
                {SCENE_3D_FINISHES.map((f) => (
                  <option key={f.id} value={f.id} className="text-neutral-900">{f.label}</option>
                ))}
              </select>

              <label className="flex items-center gap-1.5">
                <span className="text-white/75">Explode</span>
                <input
                  type="range"
                  min={0}
                  max={1}
                  step={0.05}
                  value={spec.explodeAmount}
                  onChange={(e) => onChange({ ...spec, explodeAmount: Number(e.target.value) })}
                  className="w-16 accent-blue-400"
                />
              </label>

              <div className="flex items-center gap-1">
                <input
                  type="color"
                  aria-label="Primary 3D color"
                  value={spec.primaryColor}
                  onChange={(e) => onChange({ ...spec, primaryColor: e.target.value })}
                  className="h-7 w-7 cursor-pointer rounded border border-white/25 bg-transparent"
                />
                <input
                  type="color"
                  aria-label="Accent 3D color"
                  value={spec.accentColor}
                  onChange={(e) => onChange({ ...spec, accentColor: e.target.value })}
                  className="h-7 w-7 cursor-pointer rounded border border-white/25 bg-transparent"
                />
                <button
                  type="button"
                  aria-label="Toggle wireframe mode"
                  onClick={() => onChange({ ...spec, wireframe: !spec.wireframe })}
                  className={`flex h-8 w-8 items-center justify-center rounded-md ${spec.wireframe ? 'bg-blue-600 text-white' : 'bg-white/14 text-white/80 hover:bg-white/24'}`}
                >
                  <Grid3x3 className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  aria-label="Toggle auto rotate"
                  onClick={() => onChange({ ...spec, autoRotate: !spec.autoRotate })}
                  className={`flex h-8 w-8 items-center justify-center rounded-md ${spec.autoRotate ? 'bg-blue-600 text-white' : 'bg-white/14 text-white/80 hover:bg-white/24'}`}
                >
                  <RotateCw className="h-3.5 w-3.5" />
                </button>
              </div>

              <div className="flex items-center gap-1">
                <select
                  aria-label="8-direction camera angle"
                  value={spec.direction ?? 'S'}
                  onChange={(e) => {
                    const dir = e.target.value as Direction8;
                    const persp = spec.perspective ?? 'eye-level';
                    onChange({ ...spec, direction: dir, autoRotate: false });
                    actionsRef.current?.setAnglePerspective(dir, persp);
                  }}
                  className="min-h-[30px] rounded-md bg-white/14 px-1.5 text-xs text-white"
                >
                  {DIRECTION_8_ANGLES.map((d) => (
                    <option key={d} value={d} className="text-neutral-900">{d}</option>
                  ))}
                </select>
                <select
                  aria-label="3D camera perspective"
                  value={spec.perspective ?? 'eye-level'}
                  onChange={(e) => {
                    const persp = e.target.value as CameraPerspective;
                    const dir = spec.direction ?? 'S';
                    onChange({ ...spec, perspective: persp, autoRotate: false });
                    actionsRef.current?.setAnglePerspective(dir, persp);
                  }}
                  className="min-h-[30px] rounded-md bg-white/14 px-1.5 text-xs capitalize text-white"
                >
                  {CAMERA_PERSPECTIVES.map((p) => (
                    <option key={p} value={p} className="capitalize text-neutral-900">{p.replace('-', ' ')}</option>
                  ))}
                </select>
                {(['hero', 'top', 'side'] as const).map((view) => (
                  <button
                    key={view}
                    type="button"
                    onClick={() => actionsRef.current?.setCameraPreset(view)}
                    className="flex min-h-[30px] items-center gap-1 rounded-md bg-white/14 px-2 capitalize hover:bg-white/24"
                  >
                    <Camera className="h-3 w-3" /> {view}
                  </button>
                ))}
              </div>

              {spec.preset === 'humanoid' && (
                <div className="flex w-full flex-wrap items-center gap-2 border-t border-white/12 pt-2">
                  <select
                    aria-label="Character proportion"
                    value={humanCfg.proportion}
                    onChange={(e) => updateHuman({ proportion: e.target.value as HumanProportionStyle })}
                    className="min-h-[32px] rounded-md bg-white/14 px-2 capitalize text-xs text-white"
                  >
                    {HUMAN_PROPORTIONS.map((p) => (
                      <option key={p} value={p} className="capitalize text-neutral-900">{p}</option>
                    ))}
                  </select>
                  <select
                    aria-label="Character pose"
                    value={humanCfg.pose}
                    onChange={(e) => updateHuman({ pose: e.target.value as HumanPosePreset })}
                    className="min-h-[32px] rounded-md bg-white/14 px-2 capitalize text-xs text-white"
                  >
                    {HUMAN_POSES.map((p) => (
                      <option key={p} value={p} className="capitalize text-neutral-900">{p}</option>
                    ))}
                  </select>
                  <select
                    aria-label="Character outfit"
                    value={humanCfg.outfitStyle}
                    onChange={(e) => updateHuman({ outfitStyle: e.target.value as HumanOutfitStyle })}
                    className="min-h-[32px] rounded-md bg-white/14 px-2 capitalize text-xs text-white"
                  >
                    {HUMAN_OUTFIT_STYLES.map((o) => (
                      <option key={o} value={o} className="capitalize text-neutral-900">{o}</option>
                    ))}
                  </select>
                  <select
                    aria-label="Character hair"
                    value={humanCfg.hairStyle}
                    onChange={(e) => updateHuman({ hairStyle: e.target.value as HumanHairStyle })}
                    className="min-h-[32px] rounded-md bg-white/14 px-2 capitalize text-xs text-white"
                  >
                    {HUMAN_HAIR_STYLES.map((h) => (
                      <option key={h} value={h} className="capitalize text-neutral-900">{h}</option>
                    ))}
                  </select>
                  <button
                    type="button"
                    aria-label="Toggle Loomis guides"
                    onClick={() => updateHuman({ showLoomisGuides: !humanCfg.showLoomisGuides })}
                    className={`flex min-h-[32px] items-center gap-1 rounded-md px-2.5 text-xs font-medium ${humanCfg.showLoomisGuides ? 'bg-sky-500 text-white' : 'bg-white/14 text-white/80 hover:bg-white/24'}`}
                  >
                    <Crosshair className="h-3.5 w-3.5" /> Loomis
                  </button>
                </div>
              )}
            </div>
          )}
        </div>
      </div>

      {/* Mobile ergonomic control card placed cleanly BELOW viewport (zero overlap with model) */}
      <div className="rounded-xl border border-neutral-200 bg-white p-3 sm:hidden dark:border-neutral-800 dark:bg-[#161B20]">
        <button
          type="button"
          onClick={() => setDockOpen((v) => !v)}
          className="flex min-h-[32px] w-full items-center justify-between text-xs font-semibold text-neutral-700 dark:text-neutral-200"
        >
          <span>Scene Controls</span>
          {dockOpen ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
        </button>

        {dockOpen && (
          <div className="mt-3 space-y-3 text-xs">
            <div className="grid grid-cols-3 gap-2">
              <label className="space-y-1">
                <span className="text-[11px] font-medium text-neutral-500">Model</span>
                <select
                  aria-label="Mobile 3D scene preset"
                  value={spec.preset}
                  onChange={(e) => {
                    const nextPreset = e.target.value as Scene3DPreset;
                    onChange({
                      ...spec,
                      preset: nextPreset,
                      human: nextPreset === 'humanoid' ? (spec.human ?? defaultHumanConfig()) : spec.human,
                    });
                  }}
                  className="min-h-[38px] w-full rounded-lg border border-neutral-200 bg-neutral-50 px-1.5 text-[11px] capitalize dark:border-neutral-700 dark:bg-neutral-900"
                >
                  {SCENE_3D_PRESETS.map((p) => (
                    <option key={p} value={p} className="capitalize">{p}</option>
                  ))}
                </select>
              </label>
              <label className="space-y-1">
                <span className="text-[11px] font-medium text-neutral-500">Light</span>
                <select
                  aria-label="Mobile 3D lighting rig"
                  value={spec.lightingRig ?? resolveLightingRig(undefined, spec.preset).id}
                  onChange={(e) => onChange({ ...spec, lightingRig: e.target.value as Scene3DLightingRig })}
                  className="min-h-[38px] w-full rounded-lg border border-neutral-200 bg-neutral-50 px-2 dark:border-neutral-700 dark:bg-neutral-900"
                >
                  {SCENE_3D_LIGHTING_RIGS.map((r) => (
                    <option key={r.id} value={r.id}>{r.label}</option>
                  ))}
                </select>
              </label>
              <label className="space-y-1">
                <span className="text-[11px] font-medium text-neutral-500">Finish</span>
                <select
                  aria-label="Mobile 3D material finish"
                  value={spec.materialFinish ?? 'balanced'}
                  onChange={(e) => onChange({ ...spec, materialFinish: e.target.value as Scene3DMaterialFinish })}
                  className="min-h-[38px] w-full rounded-lg border border-neutral-200 bg-neutral-50 px-2 dark:border-neutral-700 dark:bg-neutral-900"
                >
                  {SCENE_3D_FINISHES.map((f) => (
                    <option key={f.id} value={f.id}>{f.label}</option>
                  ))}
                </select>
              </label>
            </div>

            <div className="flex items-center justify-between gap-3">
              <label className="flex flex-1 items-center gap-2">
                <span className="text-[11px] font-medium text-neutral-500">Explode</span>
                <input
                  type="range"
                  min={0}
                  max={1}
                  step={0.05}
                  value={spec.explodeAmount}
                  onChange={(e) => onChange({ ...spec, explodeAmount: Number(e.target.value) })}
                  className="flex-1 accent-blue-600"
                />
              </label>
              <div className="flex items-center gap-1.5">
                <input
                  type="color"
                  aria-label="Mobile primary color"
                  value={spec.primaryColor}
                  onChange={(e) => onChange({ ...spec, primaryColor: e.target.value })}
                  className="h-8 w-8 rounded border border-neutral-300"
                />
                <input
                  type="color"
                  aria-label="Mobile accent color"
                  value={spec.accentColor}
                  onChange={(e) => onChange({ ...spec, accentColor: e.target.value })}
                  className="h-8 w-8 rounded border border-neutral-300"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <select
                aria-label="Mobile 8-direction angle"
                value={spec.direction ?? 'S'}
                onChange={(e) => {
                  const dir = e.target.value as Direction8;
                  const persp = spec.perspective ?? 'eye-level';
                  onChange({ ...spec, direction: dir, autoRotate: false });
                  actionsRef.current?.setAnglePerspective(dir, persp);
                }}
                className="min-h-[36px] rounded-lg border border-neutral-200 bg-neutral-50 px-2 dark:border-neutral-700 dark:bg-neutral-900"
              >
                {DIRECTION_8_ANGLES.map((d) => (
                  <option key={d} value={d}>Dir: {d}</option>
                ))}
              </select>
              <select
                aria-label="Mobile camera perspective"
                value={spec.perspective ?? 'eye-level'}
                onChange={(e) => {
                  const persp = e.target.value as CameraPerspective;
                  const dir = spec.direction ?? 'S';
                  onChange({ ...spec, perspective: persp, autoRotate: false });
                  actionsRef.current?.setAnglePerspective(dir, persp);
                }}
                className="min-h-[36px] rounded-lg border border-neutral-200 bg-neutral-50 px-2 capitalize dark:border-neutral-700 dark:bg-neutral-900"
              >
                {CAMERA_PERSPECTIVES.map((p) => (
                  <option key={p} value={p} className="capitalize">{p.replace('-', ' ')}</option>
                ))}
              </select>
            </div>

            <div className="grid grid-cols-5 gap-1.5">
              {(['hero', 'top', 'side'] as const).map((view) => (
                <button
                  key={view}
                  type="button"
                  onClick={() => actionsRef.current?.setCameraPreset(view)}
                  className="min-h-[36px] rounded-lg border border-neutral-200 bg-neutral-50 capitalize font-medium dark:border-neutral-700 dark:bg-neutral-900"
                >
                  {view}
                </button>
              ))}
              <button
                type="button"
                aria-label="Toggle mobile wireframe"
                onClick={() => onChange({ ...spec, wireframe: !spec.wireframe })}
                className={`min-h-[36px] rounded-lg font-medium flex items-center justify-center ${spec.wireframe ? 'bg-blue-600 text-white' : 'border border-neutral-200 bg-neutral-50 dark:border-neutral-700 dark:bg-neutral-900'}`}
              >
                <Grid3x3 className="h-4 w-4" />
              </button>
              <button
                type="button"
                aria-label="Toggle mobile auto rotate"
                onClick={() => onChange({ ...spec, autoRotate: !spec.autoRotate })}
                className={`min-h-[36px] rounded-lg font-medium flex items-center justify-center ${spec.autoRotate ? 'bg-blue-600 text-white' : 'border border-neutral-200 bg-neutral-50 dark:border-neutral-700 dark:bg-neutral-900'}`}
              >
                <RotateCw className="h-4 w-4" />
              </button>
            </div>

            {spec.preset === 'humanoid' && (
              <div className="space-y-2 border-t border-neutral-100 pt-2.5 dark:border-neutral-800">
                <div className="grid grid-cols-2 gap-2">
                  <select
                    aria-label="Mobile character proportion"
                    value={humanCfg.proportion}
                    onChange={(e) => updateHuman({ proportion: e.target.value as HumanProportionStyle })}
                    className="min-h-[36px] rounded-lg border border-neutral-200 bg-neutral-50 px-2 capitalize dark:border-neutral-700 dark:bg-neutral-900"
                  >
                    {HUMAN_PROPORTIONS.map((p) => (
                      <option key={p} value={p} className="capitalize">{p}</option>
                    ))}
                  </select>
                  <select
                    aria-label="Mobile character pose"
                    value={humanCfg.pose}
                    onChange={(e) => updateHuman({ pose: e.target.value as HumanPosePreset })}
                    className="min-h-[36px] rounded-lg border border-neutral-200 bg-neutral-50 px-2 capitalize dark:border-neutral-700 dark:bg-neutral-900"
                  >
                    {HUMAN_POSES.map((p) => (
                      <option key={p} value={p} className="capitalize">{p}</option>
                    ))}
                  </select>
                </div>
                <div className="grid grid-cols-3 gap-1.5">
                  <select
                    aria-label="Mobile character outfit"
                    value={humanCfg.outfitStyle}
                    onChange={(e) => updateHuman({ outfitStyle: e.target.value as HumanOutfitStyle })}
                    className="min-h-[36px] rounded-lg border border-neutral-200 bg-neutral-50 px-1.5 capitalize dark:border-neutral-700 dark:bg-neutral-900"
                  >
                    {HUMAN_OUTFIT_STYLES.map((o) => (
                      <option key={o} value={o} className="capitalize">{o}</option>
                    ))}
                  </select>
                  <select
                    aria-label="Mobile character hair"
                    value={humanCfg.hairStyle}
                    onChange={(e) => updateHuman({ hairStyle: e.target.value as HumanHairStyle })}
                    className="min-h-[36px] rounded-lg border border-neutral-200 bg-neutral-50 px-1.5 capitalize dark:border-neutral-700 dark:bg-neutral-900"
                  >
                    {HUMAN_HAIR_STYLES.map((h) => (
                      <option key={h} value={h} className="capitalize">{h}</option>
                    ))}
                  </select>
                  <button
                    type="button"
                    aria-label="Toggle mobile Loomis guides"
                    onClick={() => updateHuman({ showLoomisGuides: !humanCfg.showLoomisGuides })}
                    className={`min-h-[36px] rounded-lg font-medium flex items-center justify-center gap-1 ${humanCfg.showLoomisGuides ? 'bg-sky-600 text-white' : 'border border-neutral-200 bg-neutral-50 dark:border-neutral-700 dark:bg-neutral-900'}`}
                  >
                    <Crosshair className="h-3.5 w-3.5" /> Guides
                  </button>
                </div>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
