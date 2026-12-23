import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildLayeredSvgMarkup,
  buildWebsiteHtml,
  createLocalProject,
  generateLocalWebSpec,
} from './localGenerators';
import { rankSemanticMatches } from './semanticSearch';
import {
  calculateNextScore,
  checkCircleCollision,
  checkWordGuess,
  clampDt,
  computeDifficultyRamp,
  getPuzzleHint,
} from './gameRules';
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
  LOCAL_MODEL_REGISTRY,
  ModelMemoryGovernor,
  resolveRuntimeLimits,
  selectModelForKind,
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


