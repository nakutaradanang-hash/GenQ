import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildLayeredSvgMarkup,
  buildStandaloneGameHtml,
  buildWebsiteHtml,
  createLocalProject,
  generateLocal3DSpec,
  generateLocalGameSpec,
  generateLocalWebSpec,
} from './localGenerators';
import {
  buildEdlTimelineText,
  buildSrtSubtitles,
  buildVttSubtitles,
  computeCameraTransform,
  duplicateShot,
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
  exportObjectToObjAscii,
  exportObjectToStlBinary,
  inspect3DBinaryHeader,
  sampleTileableReliefField,
} from './scene3DEngine';
import * as THREE from 'three';
import {
  buildSpatialMix,
  encodeWavMono,
  encodeWavStereo,
  encodeWavSurround51,
} from './wavEncoder';
import {
  buildOfflineArchitectureBlueprint,
  classifyDevice,
  computeMemoryBudget,
  LOCAL_MODEL_REGISTRY,
  ModelMemoryGovernor,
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




