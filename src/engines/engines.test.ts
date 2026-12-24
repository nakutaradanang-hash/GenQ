import test from 'node:test';
import assert from 'node:assert/strict';
import JSZip from 'jszip';
import {
  buildGameAssetZip,
  buildLayeredSvgMarkup,
  buildStandaloneGameHtml,
  buildWebsiteHtml,
  createLocalProject,
  generateLocal3DSpec,
  generateLocalAudioSpec,
  generateLocalGameSpec,
  generateLocalResearchSpec,
  generateLocalSvgSpec,
  generateLocalVideoSpec,
  generateLocalWebSpec,
} from './localGenerators';
import {
  analyzePromptSemantics,
  createEmptyMemoryState,
  getPreferredTag,
  recordFeedbackInMemory,
  repairProjectPayload,
  teachKnowledgeEntry,
} from './localAiMemory';
import {
  buildDialogueScriptText,
  buildEdlTimelineText,
  buildSrtSubtitles,
  buildVttSubtitles,
  compileShotPrompts,
  computeCameraTransform,
  duplicateShot,
  exportDramaScriptJson,
  generateDramaScriptAndBible,
  generateVideoShots,
  inspectVideoBinaryHeader,
  moveShot,
  parseSubtitlesToShots,
  resolveShotAtTime,
  splitShotAt,
  VIDEO_STYLE_PRESETS,
} from './videoEngine';
import { rankSemanticMatches } from './semanticSearch';
import {
  calculateNextScore,
  checkCircleCollision,
  checkWordGuess,
  clampDt,
  computeDifficultyRamp,
  computeTraumaShake,
  computeWaveNumber,
  countActiveAttackers,
  createDeterministicStream,
  createParticlePool,
  createEcsWorld,
  spawnEcsEntity,
  addEcsComponent,
  queryEcs,
  removeEcsEntity,
  stepEcsTransforms,
  dampSquashStretch,
  deriveSessionSeed,
  difficultySpeedMultiplier,
  emitParticles,
  getPuzzleHint,
  isCircleInViewport,
  isRectInViewport,
  stepCoyoteAndBuffer,
  stepEnemyAiEntity,
  stepParticlePool,
} from './gameRules';
import {
  buildProcedural3DGroup,
  computeScene3DStats,
  disposeObject3D,
  exportObjectToGodotTscn,
  exportObjectToObjAscii,
  exportObjectToStlBinary,
  inspect3DBinaryHeader,
  inspectSceneHierarchy,
  resolve8DirCameraPosition,
  sampleTileableReliefField,
} from './scene3DEngine';
import {
  applyKuwaharaToRgba,
  build8DirectionSpriteSheetSvg,
  buildLoomisPortraitSvg,
  buildPerspectiveGridSvg,
  buildPixiSpritesheetManifest,
  buildSpriteSheetAtlasMetadata,
  castShadow2D,
  compose3x3GridSvg,
  computeNormalFromHeightmap,
  computePbrShading,
  expandLSystem,
  fbm2D,
  generateFaceLandmarks68,
  generateOklchHarmony,
  generateProceduralScatter,
  generateWfcGrid,
  hexToOklch,
  oklchToHex,
  quantizeNotan5,
  renderPixelsToAscii,
  sampleWoodMarble,
  sdfRoundBox,
  sdfSmoothUnion,
  sdfSphere,
  solveTwoBoneIk2D,
  valueNoise2D,
  voronoiNoise2D,
} from './loomisDrawingEngine';
import { CAMERA_PERSPECTIVES, DIRECTION_8_ANGLES, RETRO_SFX_PRESETS } from '../types/studio';
import * as THREE from 'three';
import {
  buildSpatialMix,
  encodeWavMono,
  encodeWavStereo,
  encodeWavSurround51,
  fillDeterministicNoise,
  getMusicalScaleForAudio,
  synthesizeRetroSfx,
} from './wavEncoder';
import {
  buildOfflineArchitectureBlueprint,
  buildOpenAiCompatibleRequest,
  classifyDevice,
  computeMemoryBudget,
  computeSelfHealthScore,
  LOCAL_API_ENDPOINTS,
  LOCAL_MODEL_REGISTRY,
  ModelMemoryGovernor,
  planSkillPipeline,
  resolveRuntimeLimits,
  selectModelForKind,
  shouldEvictCaches,
  updateDynamicResolution,
} from './localAiRuntime';
import {
  detectLanguage,
  generateLocalBrainReply,
  retrieveKnowledge,
} from './localAiBrain';
import { exportObjectToFbxAscii } from '../utils/fbxExporter';

test('local website generator builds valid responsive HTML from prompt', () => {
  const spec = generateLocalWebSpec('Minimalist specialty coffee shop in Bandung');
  assert.ok(spec.title.length > 0);
  assert.equal(spec.accentHex, '#9A3412');
  const html = buildWebsiteHtml(spec);
  assert.ok(html.includes('<!doctype html>'));
  assert.ok(html.includes(spec.title));
  assert.ok(html.includes('Preview Sound'));
});

test('local layered SVG generator includes toggled layers and text copy', () => {
  const project = createLocalProject('Calm ocean horizon poster', 'svg');
  assert.equal(project.kind, 'svg');
  if (project.kind === 'svg' && 'layers' in project.payload) {
    const svg = buildLayeredSvgMarkup(project.payload);
    assert.ok(svg.startsWith('<svg'));
    assert.ok(svg.includes('data-layer="Title Text"'));
    const hidden = {
      ...project.payload,
      layers: project.payload.layers.map((l) => (l.kind === 'typography' ? { ...l, visible: false } : l)),
    };
    const svgHidden = buildLayeredSvgMarkup(hidden);
    assert.equal(svgHidden.includes('data-layer="Title Text"'), false);
  }
});

test('semantic search ranks closest matches first offline', () => {
  const ranked = rankSemanticMatches('ocean lighthouse scene', [
    { id: 'coffee', text: 'espresso cafe website roast beans' },
    { id: 'light', text: 'coastal lighthouse 3d ocean tower fog' },
    { id: 'music', text: 'lofi beats bpm synth audio loop' },
  ]);
  assert.equal(ranked[0].id, 'light');
  assert.ok(ranked[0].score > ranked[1].score);
});

test('game rules clamp dt, detect collisions, ramp difficulty, and hint cleanly', () => {
  assert.equal(clampDt(0.5), 0.05);
  assert.equal(clampDt(-1), 0);
  assert.equal(checkCircleCollision(0, 0, 10, 15, 0, 6), true);
  assert.equal(checkCircleCollision(0, 0, 10, 25, 0, 6), false);

  const early = computeDifficultyRamp(0, 0, 1);
  const late = computeDifficultyRamp(80, 1200, 1);
  assert.ok(late.spawnInterval < early.spawnInterval);
  assert.ok(late.enemySpeed > early.enemySpeed);
  assert.equal(calculateNextScore(100, 10, 8), 130);
  assert.equal(checkWordGuess('ORBIT', 'orbit'), true);
  assert.ok(getPuzzleHint('ORBIT', 2).includes('O'));
});

test('wav encoder creates valid RIFF WAVE header and PCM length', () => {
  const samples = new Float32Array([0, 0.5, -0.5, 1, -1]);
  const wav = encodeWavMono(samples, 22050);
  assert.equal(wav.length, 44 + samples.length * 2);
  assert.equal(String.fromCharCode(...wav.slice(0, 4)), 'RIFF');
  assert.equal(String.fromCharCode(...wav.slice(8, 12)), 'WAVE');
  assert.equal(String.fromCharCode(...wav.slice(36, 40)), 'data');
});

test('device profiler classifies 2GB low-end phones into ultra-low tier with safe limits', () => {
  const itel = classifyDevice({ deviceMemoryGB: 2, hardwareConcurrency: 4, hasWebGl2: true, hasWebGpu: false });
  assert.equal(itel.tier, 'ultra-low');
  const limits = resolveRuntimeLimits(itel, 'auto');
  assert.equal(limits.maxRamBudgetMB, 256);
  assert.equal(limits.maxConcurrentModels, 1);
  assert.equal(limits.maxDpr, 1);
  assert.equal(limits.enableShadows, false);
  assert.equal(limits.videoFpsCap, 24);
  assert.equal(limits.maxSvgScale, 1);

  const forcedHigh = resolveRuntimeLimits(itel, 'full');
  assert.equal(forcedHigh.maxRamBudgetMB, 1024);
});

test('LRU memory governor evicts idle quantized model before exceeding 256MB budget', () => {
  const profile = classifyDevice({ deviceMemoryGB: 2, hardwareConcurrency: 4 });
  const limits = resolveRuntimeLimits(profile, 'auto');
  const gov = new ModelMemoryGovernor();

  const textModel = LOCAL_MODEL_REGISTRY.find((m) => m.id === 'smollm2-360m-q4')!;
  const gameModel = LOCAL_MODEL_REGISTRY.find((m) => m.id === 'game-graph-int8')!;

  const first = gov.acquire(textModel, limits, true);
  assert.equal(first.mode, 'quantized');
  assert.equal(first.activeModelId, 'smollm2-360m-q4');
  assert.equal(gov.getUsedRamMB(), 210);

  const second = gov.acquire(gameModel, limits, true);
  assert.equal(second.mode, 'quantized');
  assert.deepEqual(second.evictedModelIds, ['smollm2-360m-q4']);
  assert.equal(gov.getUsedRamMB(), 64);

  const uncachedFallback = gov.acquire(textModel, limits, false);
  assert.equal(uncachedFallback.mode, 'deterministic-fallback');
  assert.equal(uncachedFallback.activeModelId, null);
});

test('selectModelForKind and architecture blueprint report valid device eligibility', () => {
  const liteLimits = resolveRuntimeLimits(classifyDevice({ deviceMemoryGB: 2 }), 'lite');
  const audioModel = selectModelForKind('audio', liteLimits);
  assert.equal(audioModel.modality, 'audio');

  const bp = buildOfflineArchitectureBlueprint(
    classifyDevice({ deviceMemoryGB: 2 }),
    liteLimits,
    ['smollm2-360m-q4'],
  );
  assert.equal(bp.models.length, LOCAL_MODEL_REGISTRY.length);
  const svgEntry = bp.models.find((m) => m.id === 'sd-turbo-tiny-int4')!;
  assert.equal(svgEntry.eligibleOnDevice, false);
  const textEntry = bp.models.find((m) => m.id === 'smollm2-360m-q4')!;
  assert.equal(textEntry.cached, true);
});

test('local AI brain detects bilingual language, retrieves RAG topics, and auto-triggers creation', () => {
  assert.equal(detectLanguage('bagaimana cara ekspor audio surround 5.1 dan model 3d glb?'), 'id');
  assert.equal(detectLanguage('How do I optimize 3D GLB export for mobile devices?'), 'en');

  const idDocs = retrieveKnowledge('bagaimana cara ekspor audio surround 5.1 dan model 3d glb?', 2);
  assert.ok(idDocs.length >= 1);
  assert.ok(idDocs.some((d) => d.id === 'spatial-audio' || d.id === 'three-formats'));

  const idReply = generateLocalBrainReply('bagaimana cara ekspor audio surround 5.1 dan model 3d glb?');
  assert.equal(idReply.language, 'id');
  assert.ok(idReply.matchedTopics.length > 0);
  assert.equal(idReply.shouldAutoCreate, false);
  assert.ok(idReply.text.length > 40);

  const createReply = generateLocalBrainReply('buat website kopi minimalis');
  assert.equal(createReply.language, 'id');
  assert.equal(createReply.intent, 'create');
  assert.equal(createReply.suggestedKind, 'web');
  assert.equal(createReply.shouldAutoCreate, true);
});

test('stereo and 5.1 surround WAV encoders produce valid headers and channel masks', () => {
  const frames = 128;
  const left = new Float32Array(frames).fill(0.25);
  const right = new Float32Array(frames).fill(-0.25);

  const stereo = encodeWavStereo(left, right, 44100);
  assert.equal(stereo.length, 44 + frames * 4);
  const stereoView = new DataView(stereo.buffer);
  assert.equal(stereoView.getUint16(22, true), 2);
  assert.equal(stereoView.getUint32(24, true), 44100);

  const s51 = encodeWavSurround51([left, right, left, right, left, right], 48000);
  assert.equal(s51.length, 68 + frames * 12);
  const s51View = new DataView(s51.buffer);
  assert.equal(String.fromCharCode(...s51.slice(0, 4)), 'RIFF');
  assert.equal(String.fromCharCode(...s51.slice(8, 12)), 'WAVE');
  assert.equal(s51View.getUint16(20, true), 0xfffe); // WAVE_FORMAT_EXTENSIBLE
  assert.equal(s51View.getUint16(22, true), 6); // 6 channels (5.1)
  assert.equal(s51View.getUint32(24, true), 48000);
  assert.equal(s51View.getUint32(40, true), 0x3f); // FL|FR|FC|LFE|BL|BR
  assert.equal(String.fromCharCode(...s51.slice(60, 64)), 'data');

  const mixedStereo = buildSpatialMix(left, right, 44100, 'stereo', 0);
  const mixedSpatial = buildSpatialMix(left, right, 44100, 'spatial-3d', 45);
  const mixed51 = buildSpatialMix(left, right, 44100, 'surround-51', -30);
  assert.equal(mixedStereo.length, 44 + frames * 4);
  assert.equal(mixedSpatial.length, 44 + frames * 4);
  assert.equal(mixed51.length, 68 + frames * 12);
});

test('ASCII FBX exporter serializes Three.js mesh geometry, indices, and normals', () => {
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1));
  const fbx = exportObjectToFbxAscii(mesh, 'UnitBox');
  assert.ok(fbx.includes('FBXVersion: 7400'));
  assert.ok(fbx.includes('Geometry::UnitBox'));
  assert.ok(fbx.includes('Vertices:'));
  assert.ok(fbx.includes('PolygonVertexIndex:'));
  assert.ok(fbx.includes('Normals:'));
});

test('MungilEngine dynamic resolution controller and memory budgets protect low-RAM Android', () => {
  const ecoBudget = computeMemoryBudget('ultra-low');
  assert.equal(ecoBudget.totalBudgetMb, 96);
  assert.equal(shouldEvictCaches(80, ecoBudget), true);
  assert.equal(shouldEvictCaches(42, ecoBudget), false);

  const limits = resolveRuntimeLimits(classifyDevice({ deviceMemoryGB: 2, hardwareConcurrency: 4 }), 'auto');
  const slow = updateDynamicResolution(limits, 60, 0.9);
  assert.ok(slow.nextScale < 0.9);
  assert.equal(slow.powerSaveActive, true);

  const fast = updateDynamicResolution(limits, 12, 0.8);
  assert.ok(fast.nextScale > 0.8);
});

test('deterministic session seeds and viewport culling helpers behave consistently', () => {
  const a = deriveSessionSeed('Orbit Defender Bandung');
  const b = deriveSessionSeed('Orbit Defender Bandung');
  const c = deriveSessionSeed('Ocean Lighthouse');
  assert.equal(a.masterSeed, b.masterSeed);
  assert.equal(a.worldSeed, b.worldSeed);
  assert.notEqual(a.worldSeed, c.worldSeed);

  const s1 = createDeterministicStream(a.worldSeed);
  const s2 = createDeterministicStream(a.worldSeed);
  assert.equal(s1.next(), s2.next());
  assert.equal(s1.int(1, 10), s2.int(1, 10));

  const vp = { left: 0, right: 640, top: 0, bottom: 400 };
  assert.equal(isCircleInViewport(100, 100, 12, vp), true);
  assert.equal(isCircleInViewport(900, 100, 12, vp), false);
  assert.equal(isRectInViewport(-20, 10, 30, 30, vp), true);
  assert.equal(isRectInViewport(-200, 10, 20, 20, vp), false);
});

test('videoEngine supports storyboard presets, NLE timeline ops, SRT/VTT roundtrip, EDL, and binary headers', () => {
  assert.ok(VIDEO_STYLE_PRESETS.some((p) => p.id === 'golden_hour'));
  assert.ok(VIDEO_STYLE_PRESETS.some((p) => p.id === 'film_noir'));

  const shots = generateVideoShots(['coffee', 'launch', 'story'], 'Coffee Launch', 10);
  assert.equal(shots.length, 3);
  const srt = buildSrtSubtitles(shots);
  assert.ok(srt.includes('00:00:00,000 -->'));
  assert.ok(srt.includes('Coffee Launch'));
  const vtt = buildVttSubtitles(shots);
  assert.ok(vtt.startsWith('WEBVTT'));
  assert.ok(vtt.includes('00:00:00.000 -->'));

  // Round-trip SRT & VTT import
  const parsedSrt = parseSubtitlesToShots(srt);
  assert.equal(parsedSrt.length, 3);
  assert.equal(parsedSrt[0].caption, 'Coffee Launch');
  const parsedVtt = parseSubtitlesToShots(vtt);
  assert.equal(parsedVtt.length, 3);

  // NLE split, duplicate, reorder, and playhead lookup
  const split = splitShotAt(shots, 0, 0.5);
  assert.equal(split.length, 4);
  const dup = duplicateShot(shots, 1);
  assert.equal(dup.length, 4);
  const moved = moveShot(shots, 0, 2);
  assert.equal(moved[2].id, shots[0].id);
  const hit = resolveShotAtTime(shots, 4.2);
  assert.equal(hit.index, 1);

  // Ken Burns camera transform
  const camStart = computeCameraTransform('zoom-in', 0);
  const camEnd = computeCameraTransform('zoom-in', 1);
  assert.ok(camEnd.scale > camStart.scale);

  // CMX3600 EDL export
  const edl = buildEdlTimelineText('Coffee Launch', shots, 30);
  assert.ok(edl.includes('TITLE: COFFEE LAUNCH'));
  assert.ok(edl.includes('FCM: NON-DROP FRAME'));

  // Binary container sniffing (MP4 ftyp + WebM EBML)
  const mp4Bytes = new Uint8Array([0, 0, 0, 24, 0x66, 0x74, 0x79, 0x70, 0x69, 0x73, 0x6f, 0x6d]);
  const mp4Info = inspectVideoBinaryHeader(mp4Bytes, 'demo.mp4');
  assert.equal(mp4Info.ok, true);
  assert.equal(mp4Info.format, 'mp4');

  const webmBytes = new Uint8Array([0x1a, 0x45, 0xdf, 0xa3, 0, 0, 0, 0]);
  const webmInfo = inspectVideoBinaryHeader(webmBytes, 'clip.webm');
  assert.equal(webmInfo.ok, true);
  assert.equal(webmInfo.format, 'webm');
});

test('scene3DEngine builds 7 composite presets, relief field, OBJ/STL exporters, and GLB preflight', () => {
  const relief = sampleTileableReliefField(32, 4207);
  assert.equal(relief.length, 32 * 32);
  assert.ok(relief[0] >= 0 && relief[0] <= 1);

  for (const prompt of ['temple pavilion joglo', 'mars rover buggy', 'cyber monolith spire', 'coastal lighthouse']) {
    const spec = generateLocal3DSpec(prompt);
    const built = buildProcedural3DGroup(spec, undefined, true);
    const st = computeScene3DStats(built.root);
    assert.ok(st.parts >= 5, `${spec.preset} should have >= 5 parts`);
    assert.ok(st.triangles > 80, `${spec.preset} should have valid geometry triangles`);

    if (spec.preset === 'rover') {
      const obj = exportObjectToObjAscii(built.root, spec.title);
      assert.ok(obj.includes('v ') && obj.includes('f '));
      const stl = exportObjectToStlBinary(built.root);
      assert.equal(stl.length, 84 + new DataView(stl.buffer).getUint32(80, true) * 50);
    }
    disposeObject3D(built.root);
  }

  // Valid GLB v2 header magic "glTF"
  const glb = new Uint8Array([0x67, 0x6c, 0x54, 0x46, 2, 0, 0, 0, 12, 0, 0, 0]);
  assert.equal(inspect3DBinaryHeader(glb, 'model.glb').ok, true);
  assert.equal(inspect3DBinaryHeader(new Uint8Array([1, 2, 3]), 'bad.glb').ok, false);
});

test('upgraded gameRules handles particle pool, enemy AI FSM, coyote/buffer, and lane-racer export', () => {
  const pool = createParticlePool(32);
  const rng = createDeterministicStream(42).next;
  emitParticles(pool, 100, 100, '#38BDF8', 12, rng);
  assert.equal(pool.activeCount, 12);
  stepParticlePool(pool, 0.1, 0);
  assert.ok(pool.activeCount > 0);
  stepParticlePool(pool, 2.0, 0);
  assert.equal(pool.activeCount, 0);

  const charger = { role: 'charger' as const, state: 'chase' as const, x: 100, y: 120, vx: 0, vy: 60, r: 18, hp: 2, windup: 0, flash: 0, phase: 0 };
  const aiStep = stepEnemyAiEntity(charger, 200, 720, 100, 0.016, true);
  assert.equal(aiStep.startedTelegraph, true);
  assert.equal(charger.state, 'telegraph');
  assert.equal(countActiveAttackers([charger]), 1);

  const cb = stepCoyoteAndBuffer(true, 0, 0.1, 0.016);
  assert.equal(cb.shouldJump, true);
  const sq = dampSquashStretch({ scaleX: 1.2, scaleY: 0.8 }, 0.1);
  assert.ok(sq.scaleX < 1.2 && sq.scaleY > 0.8);
  assert.equal(computeWaveNumber(450), 3);
  assert.ok(difficultySpeedMultiplier('hard') > difficultySpeedMultiplier('easy'));
  assert.ok(computeTraumaShake(0.5, 10) > 0);

  const racer = generateLocalGameSpec('neon cyber highway drift race car');
  assert.equal(racer.archetype, 'lane-racer');
  const html = buildStandaloneGameHtml(racer);
  assert.ok(html.includes('lane-racer'));
  assert.ok(html.includes('<!doctype html>'));

  const puzzle = generateLocalGameSpec('relax word puzzle for seniors');
  assert.equal(puzzle.archetype, 'glyph-grid');
  assert.ok(buildStandaloneGameHtml(puzzle).includes('Unscramble'));
});

test('local AI memory supports semantic diversity, anti-repetition variants, self-learning, and self-repair', () => {
  // Different prompts must produce genuinely distinct specs
  const coffeeWeb = generateLocalWebSpec('Minimalist specialty coffee shop website');
  const cyberWeb = generateLocalWebSpec('Neon cyber security analytics dashboard');
  assert.notEqual(coffeeWeb.accentHex, cyberWeb.accentHex);
  assert.notEqual(coffeeWeb.tagline, cyberWeb.tagline);

  const citySvg = generateLocalSvgSpec('Cyberpunk neon city skyline at night');
  const oceanSvg = generateLocalSvgSpec('Calm ocean sunset over coral island');
  const loomisSvg = generateLocalSvgSpec('Loomis portrait sketch with crosshatch shading');
  assert.equal(citySvg.scene, 'cityscape');
  assert.equal(oceanSvg.scene, 'ocean-sunset');
  assert.equal(loomisSvg.scene, 'loomis-portrait');
  assert.equal(loomisSvg.technique, 'hatching');
  assert.ok(buildLayeredSvgMarkup(loomisSvg).includes('Loomis Cranial Ball'));

  // Repeating the same prompt with different variants yields varied output
  const v0 = generateLocalWebSpec('Modern design studio', { variant: 0 });
  const v1 = generateLocalWebSpec('Modern design studio', { variant: 1 });
  assert.notEqual(v0.layoutStyle, v1.layoutStyle);

  const a0 = generateLocalAudioSpec('Warm lofi chill beat', { variant: 0 });
  const a1 = generateLocalAudioSpec('Warm lofi chill beat', { variant: 1 });
  assert.notEqual(a0.seed, a1.seed);

  const rOcean = generateLocalResearchSpec('Panduan wisata pantai dan laut tenang');
  const rHuman = generateLocalResearchSpec('Teknik anatomi wajah loomis karakter 3d');
  assert.notEqual(rOcean.sections[0].bullets[0], rHuman.sections[0].bullets[0]);

  // Self-learning & custom memory teaching
  let mem = createEmptyMemoryState();
  const taught = teachKnowledgeEntry(mem, 'Always favor crisp cobalt paper layouts');
  mem = taught.memory;
  assert.equal(mem.taughtKnowledge.length, 1);
  mem = recordFeedbackInMemory(mem, 'svg', loomisSvg, 1);
  assert.equal(getPreferredTag(mem.sceneWeights, ['horizon', 'loomis-portrait']), 'loomis-portrait');

  const brainTeach = generateLocalBrainReply('ingat: gunakan warna biru tua untuk proyek laut', [], 'architect', mem);
  assert.ok(brainTeach.taughtNote?.includes('biru tua'));
  const brainRecall = generateLocalBrainReply('warna biru laut', [], 'architect', mem);
  assert.ok(brainRecall.model === 'local-brain-rag-v3');

  // Automatic self-repair fixes malformed specs cleanly
  const badAudio = repairProjectPayload('audio', {
    title: 'Broken',
    genre: 'lofi',
    bpm: 999,
    rootNote: 10,
    steps: [],
    durationBars: 2,
    ttsScript: '',
  });
  assert.equal(badAudio.repaired, true);
  assert.equal(badAudio.payload.bpm, 220);
  assert.equal(badAudio.payload.steps.length, 4);

  const sem = analyzePromptSemantics('Chibi samurai girl with spiky pink hair in armor');
  assert.equal(sem.isPortraitOrHuman, true);
  assert.equal(sem.humanHints.proportion, 'chibi');
  assert.equal(sem.humanHints.hairStyle, 'spiky');
  assert.equal(sem.humanHints.outfitStyle, 'armor');
});

test('3D Loomis humanoid character generator builds valid geometry across proportions and poses', () => {
  for (const prompt of [
    'Heroic techwear human character with Loomis guides and contrapposto pose',
    'Chibi knight armor warrior with spiky hair in guard pose',
    'Realistic slender robe mage with bun hair running',
  ]) {
    const project = createLocalProject(prompt, '3d');
    assert.equal(project.kind, '3d');
    if (project.kind === '3d' && 'preset' in project.payload) {
      assert.equal(project.payload.preset, 'humanoid');
      assert.ok(project.payload.human, 'humanoid must include human config');
      const built = buildProcedural3DGroup(project.payload, undefined, true);
      const st = computeScene3DStats(built.root);
      assert.ok(st.triangles > 200, `humanoid should have rich geometry (${st.triangles} tris)`);
      assert.ok(st.parts >= 2);
      disposeObject3D(built.root);
    }
  }
});

test('8-direction Loomis photoreal portrait, sprite atlas, 3x3 grid, and ASCII exporter work accurately', () => {
  const baseCtx = {
    w: 800,
    h: 600,
    seed: 1337,
    scene: 'sprite-sheet-8dir' as const,
    technique: 'photoreal' as const,
    showGuides: true,
    direction: 'S' as const,
    perspective: 'eye-level' as const,
    primary: '#1D4ED8',
    secondary: '#38BDF8',
    ink: '#0F172A',
    muted: '#64748B',
    bg: '#F8FAFC',
    surface: '#FFFFFF',
  };

  // Every direction & perspective produces valid distinct portrait markup
  const frontSvg = buildLoomisPortraitSvg({ ...baseCtx, direction: 'S', perspective: 'eye-level' });
  const backSvg = buildLoomisPortraitSvg({ ...baseCtx, direction: 'N', perspective: 'high-angle' });
  assert.ok(frontSvg.includes('S 0°'));
  assert.ok(backSvg.includes('N 180°'));
  assert.notEqual(frontSvg, backSvg);

  // 8-direction sprite sheet contains all 8 compass directions
  const sheetSvg = build8DirectionSpriteSheetSvg(baseCtx);
  for (const dir of DIRECTION_8_ANGLES) {
    assert.ok(sheetSvg.includes(`${dir} ·`), `Missing direction ${dir} in 8-dir sprite sheet`);
  }

  // Atlas metadata matches sprite sheet layout
  const atlas = buildSpriteSheetAtlasMetadata('hero', 256, 256, 'isometric', 4);
  assert.equal(atlas.frames.length, 8);
  assert.equal(atlas.sheetWidth, 1024);
  assert.equal(atlas.sheetHeight, 512);
  assert.equal(atlas.frames[4].direction, 'N');
  assert.equal(atlas.frames[4].row, 1);

  // 3x3 contact sheet grid includes 9 cells
  const grid = compose3x3GridSvg(baseCtx);
  assert.ok(grid.includes('3x3 Character Study Sheet'));
  assert.ok(grid.includes('photoreal'));
  assert.ok(grid.includes('blueprint'));

  // Luminance-to-ASCII exporter maps dark pixels to dense glyphs and white to spaces
  const rgba = new Uint8ClampedArray([
    0, 0, 0, 255, 255, 255, 255, 255,
    0, 0, 0, 255, 255, 255, 255, 255,
  ]);
  const ascii = renderPixelsToAscii(rgba, 2, 2, 2);
  assert.ok(ascii.includes('@'));
  assert.ok(ascii.includes(' '));

  // Prompt inference recognizes 8-dir sprite sheet and photorealistic keywords
  const inferred = generateLocalSvgSpec('Photorealistic knight 8 direction sprite sheet isometric');
  assert.equal(inferred.scene, 'sprite-sheet-8dir');
  assert.equal(inferred.technique, 'photoreal');
  assert.equal(inferred.perspective, 'isometric');
});

test('procedural 3D terrain preset and shared 8-direction camera rig work cleanly', () => {
  const terrainSpec = generateLocal3DSpec('Procedural volcanic mountain island terrain diorama');
  assert.equal(terrainSpec.preset, 'terrain');
  assert.equal(terrainSpec.perspective, 'isometric');

  const built = buildProcedural3DGroup(terrainSpec, undefined, true);
  const st = computeScene3DStats(built.root);
  assert.ok(st.triangles > 800, `Expected rich terrain mesh (${st.triangles} tris)`);
  disposeObject3D(built.root);

  // Verify 8-direction + 5-perspective camera solver produces unique finite positions
  const seen = new Set<string>();
  for (const p of CAMERA_PERSPECTIVES) {
    const pos = resolve8DirCameraPosition('S', p, 9.6, 2.0);
    assert.ok(Number.isFinite(pos.x) && Number.isFinite(pos.y) && Number.isFinite(pos.z));
    seen.add(`${p}:${pos.y.toFixed(2)}`);
  }
  assert.equal(seen.size, CAMERA_PERSPECTIVES.length);

  const front = resolve8DirCameraPosition('S', 'eye-level', 10, 2);
  const back = resolve8DirCameraPosition('N', 'eye-level', 10, 2);
  assert.ok(front.z > 0 && back.z < 0);
});

test('retro arcade SFX synthesizer generates deterministic PCM and valid WAV for all 8 presets', () => {
  for (const preset of RETRO_SFX_PRESETS) {
    const a = synthesizeRetroSfx(preset, 101);
    const b = synthesizeRetroSfx(preset, 101);
    assert.equal(a.samples.length, b.samples.length);
    assert.ok(a.samples.length > 500);
    assert.equal(a.samples[100], b.samples[100], `Seeded SFX ${preset} must be deterministic`);

    // Ensure non-silent peak and safe [-1, 1] bounds
    let peak = 0;
    for (let i = 0; i < a.samples.length; i++) {
      const abs = Math.abs(a.samples[i]);
      assert.ok(abs <= 1.0001, `Sample out of range for ${preset}`);
      if (abs > peak) peak = abs;
    }
    assert.ok(peak > 0.08, `SFX ${preset} should not be silent (peak=${peak})`);

    const wav = encodeWavMono(a.samples, a.sampleRate);
    assert.equal(String.fromCharCode(...wav.slice(0, 4)), 'RIFF');
    assert.equal(String.fromCharCode(...wav.slice(8, 12)), 'WAVE');
  }
});

test('LocalMiniDrama generates character bible, dual prompts, dialogue script, and JSON bundle', () => {
  const drama = generateDramaScriptAndBible(
    'Rainy midnight mystery in Jakarta',
    'Midnight Signal',
    ['mystery', 'jakarta', 'rain'],
    18,
    777,
    'film_noir',
  );
  assert.equal(drama.characters.length, 2);
  assert.notEqual(drama.characters[0].name, drama.characters[1].name);
  assert.equal(drama.shots.length, 5);
  assert.ok(drama.shots[0].imagePrompt?.includes(drama.characters[0].name));
  assert.ok(drama.shots[0].videoPrompt?.includes(drama.shots[0].dialogue!));

  const recompiled = compileShotPrompts(
    { ...drama.shots[0], framing: 'closeup', cameraMotion: 'zoom-in' },
    drama.characters,
    'golden_hour',
  );
  assert.ok(recompiled.imagePrompt.includes('close-up portrait'));
  assert.ok(recompiled.videoPrompt.includes('push-in'));

  const spec = generateLocalVideoSpec('Sci-fi drama episode dialogue in neon harbor');
  assert.ok(spec.characters && spec.characters.length === 2);
  const txt = buildDialogueScriptText(spec.title, spec.characters!, spec.shots ?? [], 1);
  assert.ok(txt.includes('CHARACTER BIBLE:') && txt.includes('IMAGE_PROMPT:'));
  const json = JSON.parse(exportDramaScriptJson(spec));
  assert.equal(json.format, 'karsa-mini-drama-v1');
  assert.equal(json.shots.length, spec.shots!.length);
});

test('LocalAI OpenAI-compatible router, skill pipeline planner, and health scorecard work offline', () => {
  const profile = classifyDevice({ deviceMemoryGB: 2, hardwareConcurrency: 4, hasWebGl2: true });
  const limits = resolveRuntimeLimits(profile, 'lite');

  const svgReq = buildOpenAiCompatibleRequest('svg', 'Loomis portrait', limits);
  assert.equal(svgReq.endpoint, LOCAL_API_ENDPOINTS.imageGenerations);
  assert.equal(svgReq.fallbackMode, 'deterministic-procedural');

  const audioReq = buildOpenAiCompatibleRequest('audio', 'Retro coin SFX', limits);
  assert.equal(audioReq.endpoint, LOCAL_API_ENDPOINTS.audioSpeech);

  const webReq = buildOpenAiCompatibleRequest('web', 'Coffee shop site', limits);
  assert.equal(webReq.endpoint, LOCAL_API_ENDPOINTS.chatCompletions);

  const pipeline = planSkillPipeline('Build a Godot terrain', '3d', limits);
  assert.equal(pipeline.stages.length, 6);
  assert.ok(pipeline.stages.every((s) => s.offlineReady));

  const health = computeSelfHealthScore(
    { totalGenerations: 6, repairCount: 2, taughtCount: 3, positiveRatings: 5, negativeRatings: 1, cachedPacks: 2 },
    limits,
  );
  assert.ok(health.score >= 60 && health.score <= 100);
  assert.ok(health.summary.includes('/100'));

  const hits = retrieveKnowledge('godot tscn pixijs ecs', 2);
  assert.ok(hits.some((d) => d.id === 'godot-ecs-pixi'));
  const dramaHits = retrieveKnowledge('localminidrama dual prompt bible', 2);
  assert.ok(dramaHits.some((d) => d.id === 'local-mini-drama'));
});

test('Godot 4 .tscn exporter and g3n-style hierarchy inspector produce valid scene trees', () => {
  const spec = generateLocal3DSpec('Coastal lighthouse beacon');
  const built = buildProcedural3DGroup(spec, undefined, true);
  const tree = inspectSceneHierarchy(built.root);
  assert.ok(tree.length >= 4);
  assert.equal(tree[0].depth, 0);

  const tscn = exportObjectToGodotTscn(built.root, 'CoastalLighthouse');
  assert.ok(tscn.startsWith('[gd_scene load_steps='));
  assert.ok(tscn.includes('format=3'));
  assert.ok(tscn.includes('type="Node3D"'));
  assert.ok(tscn.includes('type="MeshInstance3D"'));
  assert.ok(tscn.includes('type="DirectionalLight3D"'));
  assert.ok(tscn.includes('type="Camera3D"'));
  disposeObject3D(built.root);
});

test('PixiJS spritesheet manifest and Crafty-inspired 2D ECS kernel work accurately', () => {
  const pixi = buildPixiSpritesheetManifest('ranger', 128, 128, 'isometric', 4);
  assert.equal(Object.keys(pixi.frames).length, 8);
  assert.deepEqual(pixi.meta.size, { w: 512, h: 256 });
  assert.equal(pixi.meta.perspective, 'isometric');
  assert.deepEqual(pixi.frames['ranger_s.png'].frame, { x: 0, y: 0, w: 128, h: 128 });
  assert.deepEqual(pixi.frames['ranger_n.png'].frame, { x: 0, y: 128, w: 128, h: 128 });

  const world = createEcsWorld();
  const hero = spawnEcsEntity(world, { transform: { x: 10, y: 20, vx: 50, vy: 0 }, tag: 'player' });
  addEcsComponent(world, hero.id, 'health', { hp: 100, maxHp: 100 });
  const wall = spawnEcsEntity(world, { transform: { x: 90, y: 90 }, tag: 'solid' });

  assert.equal(queryEcs(world, ['transform', 'health']).length, 1);
  assert.equal(queryEcs(world, ['transform']).length, 2);
  stepEcsTransforms(world, 0.05);
  assert.equal(hero.components.transform?.x, 12.5);
  assert.equal(removeEcsEntity(world, wall.id), true);
  assert.equal(world.entities.size, 1);
});

test('3-layer anatomy: 68 facial landmarks morph by yaw/expression, 2-bone IK holds lengths, perspective grids render', () => {
  const neutral = generateFaceLandmarks68(200, 200, 80, 0, 0, 'neutral');
  const smile = generateFaceLandmarks68(200, 200, 80, 0, 0, 'smile');
  const serious = generateFaceLandmarks68(200, 200, 80, 0, 0, 'serious');
  const turned = generateFaceLandmarks68(200, 200, 80, Math.PI / 4, 0.1, 'neutral');
  assert.equal(neutral.length, 68);
  assert.ok(smile[48].y < neutral[48].y, 'smile lifts mouth corners');
  assert.ok(serious[19].y > neutral[19].y, 'serious lowers brows');
  assert.ok(turned[30].x > neutral[30].x, 'positive yaw shifts nose right');

  const ik = solveTwoBoneIk2D(0, 0, 80, 20, 60, 50, 1);
  assert.equal(ik.clamped, false);
  const d1 = Math.hypot(ik.elbow.x, ik.elbow.y);
  const d2 = Math.hypot(ik.end.x - ik.elbow.x, ik.end.y - ik.elbow.y);
  assert.ok(Math.abs(d1 - 60) < 0.05);
  assert.ok(Math.abs(d2 - 50) < 0.05);
  const far = solveTwoBoneIk2D(0, 0, 500, 0, 60, 50, -1);
  assert.equal(far.clamped, true);
  assert.ok(far.end.x < 110.1);

  for (const mode of ['1-point', '2-point', '3-point', '5-point', 'isometric'] as const) {
    const svg = buildPerspectiveGridSvg(800, 600, mode);
    assert.ok(svg.startsWith('<g '), `${mode} grid should return SVG group`);
  }
  assert.equal(buildPerspectiveGridSvg(800, 600, 'none'), '');
});

test('3-layer shading: PBR terms, Notan-5 quantization, heightmap normals, and 2D raycast shadows are accurate', () => {
  const lit = computePbrShading(0, 0, 1, 0, 0, 1, 0, 0, 1, 32, 1, 0.18);
  const dark = computePbrShading(0, 0, -1, 0, 0, 1, 0, 0, 1, 32, 1, 0.18);
  assert.ok(lit.diffuse > 0.99);
  assert.ok(lit.specular > 0.99);
  assert.equal(dark.diffuse, 0);
  assert.ok(dark.sss > 0, 'back-facing normal receives fake subsurface scattering');
  assert.ok(lit.total > dark.total);
  assert.equal(quantizeNotan5(0.37), 0.25);
  assert.equal(quantizeNotan5(0.89), 1);

  const heights = new Float32Array(16).fill(0.5);
  heights[5] = 0.9;
  const normals = computeNormalFromHeightmap(heights, 4, 4, 2);
  assert.equal(normals.length, 64);
  assert.ok(normals[3] === 255);

  const occ = [{ x: 50, y: 0, r: 10 }];
  assert.equal(castShadow2D(0, 0, 100, 0, occ), true);
  assert.equal(castShadow2D(0, 40, 100, 40, occ), false);
});

test('3-layer procedural textures, L-System, WFC, SDF, Kuwahara filter, and OKLCH harmonies are deterministic', () => {
  const v1 = valueNoise2D(1.3, 2.7, 99);
  assert.equal(v1, valueNoise2D(1.3, 2.7, 99));
  assert.ok(v1 >= 0 && v1 <= 1);
  assert.ok(fbm2D(2.1, 3.4, 4, 99) >= 0 && fbm2D(2.1, 3.4, 4, 99) <= 1);
  assert.ok(voronoiNoise2D(1.2, 1.8, 99) >= 0 && voronoiNoise2D(1.2, 1.8, 99) <= 1);
  const wood = sampleWoodMarble(0.5, 0.7, 'wood', 42);
  const marble = sampleWoodMarble(0.5, 0.7, 'marble', 42);
  assert.ok(wood >= 0 && wood <= 1 && marble >= 0 && marble <= 1);
  assert.equal(generateProceduralScatter(100, 100, 40, 12, 77).length, 12);

  const lsys = expandLSystem('F', { F: 'F[+F]F' }, 2);
  assert.ok(lsys.length > 5 && lsys.includes('['));

  const wfc = generateWfcGrid(6, 4, 123);
  assert.equal(wfc.length, 4);
  assert.equal(wfc[0].length, 6);

  assert.ok(sdfSphere(0, 0, 0, 1) < 0);
  assert.ok(sdfRoundBox(2, 0, 0, 1, 1, 1, 0.1) > 0);
  assert.ok(sdfSmoothUnion(0.2, 0.2, 0.5) < 0.2);

  // Kuwahara filter preserves RGBA dimensions and alpha
  const img = new Uint8ClampedArray(6 * 6 * 4);
  for (let i = 0; i < img.length; i += 4) {
    img[i] = (i * 7) % 256;
    img[i + 1] = (i * 3) % 256;
    img[i + 2] = 120;
    img[i + 3] = 255;
  }
  const filtered = applyKuwaharaToRgba(img, 6, 6, 1);
  assert.equal(filtered.length, img.length);
  assert.equal(filtered[3], 255);

  const oklch = hexToOklch('#1D4ED8');
  assert.ok(oklch.L > 0.3 && oklch.L < 0.7);
  const roundtrip = oklchToHex(oklch.L, oklch.C, oklch.h);
  assert.match(roundtrip, /^#[0-9a-f]{6}$/);
  assert.equal(generateOklchHarmony('#1D4ED8', 'triadic').length, 3);
  assert.equal(generateOklchHarmony('#1D4ED8', 'split-complementary').length, 3);
});

test('localGenerators infers 3-layer methods, world scenes, techniques, and renders SVG markup cleanly', () => {
  const asaroSpec = generateLocalSvgSpec('Photoreal asaro portrait with 68 landmarks smile strand hair complementary 2-point notan cross contour');
  assert.equal(asaroSpec.headMethod, 'asaro');
  assert.equal(asaroSpec.expression, 'smile');
  assert.equal(asaroSpec.harmony, 'complementary');
  assert.equal(asaroSpec.perspectiveGrid, '2-point');
  assert.equal(asaroSpec.showNotan, true);
  assert.equal(asaroSpec.showCrossContour, true);
  assert.equal(asaroSpec.strandHair, true);
  const asaroSvg = buildLayeredSvgMarkup(asaroSpec);
  assert.ok(asaroSvg.includes('<svg'));
  assert.ok(asaroSvg.includes('karsaNotan5'));

  const kuwSpec = generateLocalSvgSpec('L-system fractal tree kuwahara atmosphere');
  assert.equal(kuwSpec.scene, 'lsystem-nature');
  assert.equal(kuwSpec.technique, 'kuwahara');
  assert.equal(kuwSpec.showAtmosphere, true);
  assert.ok(buildLayeredSvgMarkup(kuwSpec).includes('karsaKuwahara'));

  const wfcSpec = generateLocalSvgSpec('WFC city grid low-poly');
  assert.equal(wfcSpec.scene, 'wfc-city');
  assert.equal(wfcSpec.technique, 'low-poly');

  const sdfSpec = generateLocalSvgSpec('SDF raymarch sculpture stipple');
  assert.equal(sdfSpec.scene, 'sdf-sculpture');
  assert.equal(sdfSpec.technique, 'stipple');
});

test('audio engine shares deterministic noise and scales and varies same-prompt variants', () => {
  const bufA = new Float32Array(32);
  const bufB = new Float32Array(32);
  fillDeterministicNoise(bufA, 77);
  fillDeterministicNoise(bufB, 77);
  assert.deepEqual(Array.from(bufA), Array.from(bufB));
  assert.ok(bufA.every((v) => v >= -1 && v <= 1));

  const scale = getMusicalScaleForAudio('ambient', 1);
  assert.ok(scale.intervals.length >= 6);
  const a0 = generateLocalAudioSpec('Warm lofi chill beat', { variant: 0 });
  const a1 = generateLocalAudioSpec('Warm lofi chill beat', { variant: 1 });
  assert.ok(a0.scaleName && a1.scaleName);
  assert.ok(a0.waveform && a1.waveform);
  assert.ok(
    a0.bpm !== a1.bpm || a0.rootNote !== a1.rootNote || a0.scaleName !== a1.scaleName || a0.waveform !== a1.waveform,
    'same audio prompt across variants must produce distinct musical parameters',
  );
});

test('game asset SVG scenes (parallax, props, HUD) infer cleanly and wrap legacy scenes universally', () => {
  const parallax = generateLocalSvgSpec('Parallax side-scroller game background with atmosphere');
  assert.equal(parallax.scene, 'parallax-scene');
  assert.ok(buildLayeredSvgMarkup(parallax).includes('karsaAtmosHaze'));

  const props = generateLocalSvgSpec('Fantasy game props sheet sword shield potion chest');
  assert.equal(props.scene, 'game-props');
  const propsSvg = buildLayeredSvgMarkup(props);
  assert.ok(propsSvg.includes('BLADE') && propsSvg.includes('POTION') && propsSvg.includes('CRYSTAL'));

  const hud = generateLocalSvgSpec('Sci-fi game HUD kit with minimap and health bar');
  assert.equal(hud.scene, 'game-hud');
  const hudSvg = buildLayeredSvgMarkup(hud);
  assert.ok(hudSvg.includes('SCORE') && hudSvg.includes('QUEST'));

  const cityGrid = generateLocalSvgSpec('Neon cityscape with 2-point perspective and atmosphere');
  const citySvg = buildLayeredSvgMarkup(cityGrid);
  assert.ok(citySvg.includes('karsaAtmosHaze'), 'legacy cityscape now receives atmospheric haze overlay');
});

test('same-prompt game generation varies visual themes, enemy shapes, and standalone HTML', () => {
  const g0 = generateLocalGameSpec('Orbit space defender arcade', { variant: 0 });
  const g1 = generateLocalGameSpec('Orbit space defender arcade', { variant: 1 });
  assert.ok(g0.visualTheme && g1.visualTheme);
  assert.ok(g0.enemyShape && g1.enemyShape);
  assert.ok(g0.visualTheme !== g1.visualTheme || g0.enemyShape !== g1.enemyShape || g0.primaryColor !== g1.primaryColor);

  const html0 = buildStandaloneGameHtml(g0);
  const html1 = buildStandaloneGameHtml(g1);
  assert.ok(html0.includes('drawBackdrop') && html0.includes('drawFoe'));
  assert.notEqual(html0, html1);

  const gridShooter = generateLocalGameSpec('Neon cyber grid space shooter arcade');
  assert.equal(gridShooter.archetype, 'orbit-defender');
  assert.equal(gridShooter.visualTheme, 'grid');
});

test('repairProjectPayload validates and clamps 3-layer SVG, Audio, and Game diversity fields', () => {
  const repairedSvg = repairProjectPayload('svg', {
    aspectRatio: '1:1',
    imageSize: '1K',
    title: 'Bad SVG',
    subtitle: '',
    bgColor: '#FFFFFF',
    layers: [],
    headMethod: 'invalid-head' as any,
    bodyMethod: 'invalid-body' as any,
    perspectiveGrid: 'invalid-grid' as any,
    expression: 'invalid-exp' as any,
    harmony: 'invalid-harmony' as any,
    lightAzimuthDeg: 999,
    lightElevationDeg: -90,
  });
  assert.equal(repairedSvg.repaired, true);
  assert.equal(repairedSvg.payload.headMethod, 'loomis');
  assert.equal(repairedSvg.payload.bodyMethod, 'bridgman');
  assert.equal(repairedSvg.payload.perspectiveGrid, 'none');
  assert.equal(repairedSvg.payload.expression, 'neutral');
  assert.equal(repairedSvg.payload.harmony, 'analogous');
  assert.equal(repairedSvg.payload.lightAzimuthDeg, 360);
  assert.equal(repairedSvg.payload.lightElevationDeg, -20);

  const repairedAudio = repairProjectPayload('audio', {
    title: 'Bad Audio',
    genre: 'lofi',
    bpm: 90,
    rootNote: 60,
    steps: [],
    durationBars: 2,
    ttsScript: '',
    scaleName: 'not-a-scale',
    waveform: 'noise' as any,
    swing: 0.9,
  });
  assert.equal(repairedAudio.payload.scaleName, 'minor-pentatonic');
  assert.equal(repairedAudio.payload.waveform, 'triangle');
  assert.equal(repairedAudio.payload.swing, 0.35);

  const repairedGame = repairProjectPayload('game', {
    title: 'Bad Game',
    archetype: 'orbit-defender',
    primaryColor: '#1D4ED8',
    accentColor: '#38BDF8',
    bgColor: '#0B1120',
    speedScale: 1,
    visualTheme: 'invalid-theme' as any,
    enemyShape: 'invalid-shape' as any,
    words: [],
  });
  assert.equal(repairedGame.payload.visualTheme, 'nebula');
  assert.equal(repairedGame.payload.enemyShape, 'orb');
  assert.ok(repairedGame.payload.words && repairedGame.payload.words.length > 0);
});

test('localAiBrain retrieves 3-layer stack and game asset docs and detects new SVG keywords', () => {
  const stackDocs = generateLocalBrainReply('explain asaro kuwahara oklch shading stack', [], 'architect', createEmptyMemoryState());
  assert.ok(stackDocs.matchedTopics.some((t) => t.toLowerCase().includes('3-layer')));

  const assetDocs = generateLocalBrainReply('jelaskan generator parallax hud props untuk game', [], 'architect', createEmptyMemoryState());
  assert.ok(assetDocs.matchedTopics.some((t) => t.toLowerCase().includes('game asset')));
  assert.equal(assetDocs.suggestedKind, 'svg');
  assert.equal(assetDocs.language, 'id');
});

test('same-prompt character portraits rotate 3-layer fields across variants and 3x3 grid includes new techniques', () => {
  const p0 = generateLocalSvgSpec('Human character portrait sketch', { variant: 0 });
  const p1 = generateLocalSvgSpec('Human character portrait sketch', { variant: 1 });
  const p2 = generateLocalSvgSpec('Human character portrait sketch', { variant: 2 });
  assert.ok(
    p1.headMethod !== p2.headMethod || p1.expression !== p2.expression || p1.harmony !== p2.harmony || p1.lightAzimuthDeg !== p2.lightAzimuthDeg,
    'variant 1 and 2 of the same portrait prompt must vary construction/lighting/harmony',
  );
  assert.notEqual(p0.lightAzimuthDeg, p1.lightAzimuthDeg);

  const ctx = {
    w: 960,
    h: 540,
    seed: 1,
    scene: 'sprite-sheet-8dir' as const,
    technique: 'photoreal' as const,
    showGuides: false,
    direction: 'S' as const,
    perspective: 'eye-level' as const,
    headMethod: 'asaro' as const,
    bodyMethod: 'robo-bean' as const,
    primary: '#1D4ED8',
    secondary: '#38BDF8',
    ink: '#0F172A',
    muted: '#64748B',
    bg: '#F8FAFC',
    surface: '#FFFFFF',
  };
  assert.ok(build8DirectionSpriteSheetSvg(ctx).includes('ASARO/ROBO-BEAN'));
  const grid1 = compose3x3GridSvg(ctx);
  assert.ok(grid1.includes('kuwahara'));
  assert.ok(grid1.includes('watercolor'));
  assert.ok(grid1.includes('low-poly'));
  const grid0 = compose3x3GridSvg({ ...ctx, seed: 0 });
  assert.ok(grid0.includes('stipple'));
});

test('lofi keyword beats warm/acoustic and variant > 0 breaks preferredScene/Technique lock', () => {
  const lofi = generateLocalAudioSpec('Warm lofi chill beat');
  assert.equal(lofi.genre, 'lofi');

  const v0 = generateLocalSvgSpec('Minimal studio concept', { variant: 0, preferredScene: 'emblem', preferredTechnique: 'blueprint' });
  const v1 = generateLocalSvgSpec('Minimal studio concept', { variant: 1, preferredScene: 'emblem', preferredTechnique: 'blueprint' });
  assert.equal(v0.scene, 'emblem');
  assert.equal(v0.technique, 'blueprint');
  assert.ok(v1.scene !== 'emblem' || v1.technique !== 'blueprint');
});

test('8-direction sprite sheet genuinely foreshortens head/torso/legs across camera perspectives', () => {
  const base = {
    w: 960,
    h: 540,
    seed: 77,
    scene: 'sprite-sheet-8dir' as const,
    technique: 'photoreal' as const,
    showGuides: false,
    direction: 'S' as const,
    primary: '#1D4ED8',
    secondary: '#38BDF8',
    ink: '#0F172A',
    muted: '#64748B',
    bg: '#F8FAFC',
    surface: '#FFFFFF',
  };
  const eyeSvg = build8DirectionSpriteSheetSvg({ ...base, perspective: 'eye-level' });
  const topSvg = build8DirectionSpriteSheetSvg({ ...base, perspective: 'top-down' });
  const lowSvg = build8DirectionSpriteSheetSvg({ ...base, perspective: 'low-angle' });
  assert.notEqual(eyeSvg, topSvg);
  assert.notEqual(topSvg, lowSvg);
  assert.notEqual(eyeSvg, lowSvg);
  assert.ok(topSvg.includes('TOP-DOWN') && lowSvg.includes('LOW-ANGLE'));
});

test('buildGameAssetZip packages playable HTML5 source, 8-dir PixiJS atlas, parallax, props, HUD, and audio spec', async () => {
  const spec = generateLocalGameSpec('Cyber dusk space defender arcade');
  const blob = await buildGameAssetZip(spec);
  assert.ok(blob.size > 1000);
  const zip = await JSZip.loadAsync(await blob.arrayBuffer());
  for (const name of [
    'index.html',
    'game.spec.json',
    'assets/hero-8dir-atlas.svg',
    'assets/hero-8dir-pixi.json',
    'assets/parallax-bg.svg',
    'assets/props-sheet.svg',
    'assets/hud-kit.svg',
    'assets/soundtrack.spec.json',
    'README.md',
  ]) {
    assert.ok(zip.file(name), `Missing ${name} in exported game asset ZIP`);
  }
  const pixi = JSON.parse(await zip.file('assets/hero-8dir-pixi.json')!.async('string'));
  assert.equal(Object.keys(pixi.frames).length, 8);
});

