import type { ProjectKind } from '../types/studio';

export type DeviceTier = 'ultra-low' | 'low' | 'mid' | 'high';
export type PerformanceProfile = 'auto' | 'lite' | 'balanced' | 'full';
export type ModelModality = 'text' | 'embedding' | 'image' | 'game' | 'video' | 'audio';
export type ExecutionBackend = 'webgpu' | 'wasm-simd' | 'webgl2' | 'dsp-worker' | 'deterministic';

export interface DeviceSignals {
  deviceMemoryGB?: number;
  hardwareConcurrency?: number;
  hasWebGpu?: boolean;
  hasWebGl2?: boolean;
  saveData?: boolean;
  prefersReducedMotion?: boolean;
}

export interface DeviceProfile {
  tier: DeviceTier;
  detectedRamGB: number;
  cores: number;
  hasWebGpu: boolean;
  hasWebGl2: boolean;
  saveData: boolean;
  prefersReducedMotion: boolean;
}

export interface RuntimeLimits {
  tier: DeviceTier;
  maxRamBudgetMB: number;
  maxConcurrentModels: number;
  preferredBackend: ExecutionBackend;
  maxDpr: number;
  enableShadows: boolean;
  maxSvgScale: number;
  videoFpsCap: 24 | 30 | 60;
  maxParticles: number;
  workerEnabled: boolean;
}

export interface QuantizedModelSpec {
  id: string;
  label: string;
  modality: ModelModality;
  kinds: ProjectKind[];
  quantization: 'Q4_K_M' | 'INT4' | 'INT8' | 'FP16' | 'DSP';
  downloadMB: number;
  ramMB: number;
  minTier: DeviceTier;
  primaryBackend: ExecutionBackend;
  fallbackBackend: ExecutionBackend;
  note: string;
}

export interface GovernorLoadResult {
  activeModelId: string | null;
  evictedModelIds: string[];
  usedRamMB: number;
  budgetMB: number;
  mode: 'quantized' | 'deterministic-fallback';
  backend: ExecutionBackend;
}

const TIER_ORDER: Record<DeviceTier, number> = {
  'ultra-low': 0,
  low: 1,
  mid: 2,
  high: 3,
};

export const LOCAL_MODEL_REGISTRY: QuantizedModelSpec[] = [
  {
    id: 'smollm2-360m-q4',
    label: 'SmolLM2 360M',
    modality: 'text',
    kinds: ['web', 'research'],
    quantization: 'Q4_K_M',
    downloadMB: 195,
    ramMB: 210,
    minTier: 'ultra-low',
    primaryBackend: 'wasm-simd',
    fallbackBackend: 'deterministic',
    note: 'Compact copy, HTML layout, and offline research brief synthesis.',
  },
  {
    id: 'minilm-l6-int8',
    label: 'MiniLM L6',
    modality: 'embedding',
    kinds: ['research'],
    quantization: 'INT8',
    downloadMB: 23,
    ramMB: 48,
    minTier: 'ultra-low',
    primaryBackend: 'wasm-simd',
    fallbackBackend: 'deterministic',
    note: 'On-device semantic ranking for offline project search.',
  },
  {
    id: 'sd-turbo-tiny-int4',
    label: 'Vector + TinyDiff INT4',
    modality: 'image',
    kinds: ['svg'],
    quantization: 'INT4',
    downloadMB: 140,
    ramMB: 190,
    minTier: 'low',
    primaryBackend: 'webgpu',
    fallbackBackend: 'deterministic',
    note: 'Layered vector synthesis with tiled low-memory raster export.',
  },
  {
    id: 'game-graph-int8',
    label: 'Scene & Logic INT8',
    modality: 'game',
    kinds: ['game', '3d'],
    quantization: 'INT8',
    downloadMB: 18,
    ramMB: 64,
    minTier: 'ultra-low',
    primaryBackend: 'webgl2',
    fallbackBackend: 'deterministic',
    note: 'Lightweight 2D gameplay rules and instanced 3D scene composition.',
  },
  {
    id: 'kinetic-motion-fp16',
    label: 'Motion Lite FP16',
    modality: 'video',
    kinds: ['video'],
    quantization: 'FP16',
    downloadMB: 12,
    ramMB: 72,
    minTier: 'ultra-low',
    primaryBackend: 'webgl2',
    fallbackBackend: 'deterministic',
    note: 'Off-thread keyframe motion and streamed WebM encoding.',
  },
  {
    id: 'piper-dsp-int8',
    label: 'Voice & DSP INT8',
    modality: 'audio',
    kinds: ['audio'],
    quantization: 'INT8',
    downloadMB: 34,
    ramMB: 58,
    minTier: 'ultra-low',
    primaryBackend: 'dsp-worker',
    fallbackBackend: 'deterministic',
    note: 'Quantized voice synthesis plus zero-footprint Web Audio sequencer.',
  },
];

export function classifyDevice(signals: DeviceSignals): DeviceProfile {
  const ram = typeof signals.deviceMemoryGB === 'number' && signals.deviceMemoryGB > 0
    ? signals.deviceMemoryGB
    : 4;
  const cores = typeof signals.hardwareConcurrency === 'number' && signals.hardwareConcurrency > 0
    ? signals.hardwareConcurrency
    : 4;
  const hasWebGpu = Boolean(signals.hasWebGpu);
  const hasWebGl2 = signals.hasWebGl2 !== false;
  const saveData = Boolean(signals.saveData);
  const prefersReducedMotion = Boolean(signals.prefersReducedMotion);

  let tier: DeviceTier = 'mid';
  if (ram <= 2 || cores <= 2 || saveData) tier = 'ultra-low';
  else if (ram <= 4 || cores <= 4) tier = 'low';
  else if (ram >= 8 && cores >= 6 && hasWebGpu) tier = 'high';

  return {
    tier,
    detectedRamGB: ram,
    cores,
    hasWebGpu,
    hasWebGl2,
    saveData,
    prefersReducedMotion,
  };
}

export function detectBrowserDeviceProfile(): DeviceProfile {
  if (typeof navigator === 'undefined') {
    return classifyDevice({ deviceMemoryGB: 4, hardwareConcurrency: 4, hasWebGl2: true });
  }
  const nav = navigator as Navigator & {
    deviceMemory?: number;
    gpu?: unknown;
    connection?: { saveData?: boolean };
  };
  let hasWebGl2 = true;
  try {
    const canvas = document.createElement('canvas');
    const gl = canvas.getContext('webgl2');
    hasWebGl2 = Boolean(gl);
    gl?.getExtension('WEBGL_lose_context')?.loseContext();
  } catch {
    hasWebGl2 = false;
  }

  return classifyDevice({
    deviceMemoryGB: nav.deviceMemory,
    hardwareConcurrency: nav.hardwareConcurrency,
    hasWebGpu: Boolean(nav.gpu),
    hasWebGl2,
    saveData: Boolean(nav.connection?.saveData),
    prefersReducedMotion:
      typeof window !== 'undefined' &&
      Boolean(window.matchMedia?.('(prefers-reduced-motion: reduce)').matches),
  });
}

export function resolveRuntimeLimits(
  profile: DeviceProfile,
  selected: PerformanceProfile,
): RuntimeLimits {
  const effectiveTier: DeviceTier =
    selected === 'lite'
      ? 'ultra-low'
      : selected === 'balanced'
        ? 'low'
        : selected === 'full'
          ? 'high'
          : profile.tier;

  switch (effectiveTier) {
    case 'ultra-low':
      return {
        tier: 'ultra-low',
        maxRamBudgetMB: 256,
        maxConcurrentModels: 1,
        preferredBackend: 'wasm-simd',
        maxDpr: 1,
        enableShadows: false,
        maxSvgScale: 1,
        videoFpsCap: 24,
        maxParticles: 48,
        workerEnabled: true,
      };
    case 'low':
      return {
        tier: 'low',
        maxRamBudgetMB: 384,
        maxConcurrentModels: 1,
        preferredBackend: profile.hasWebGl2 ? 'webgl2' : 'wasm-simd',
        maxDpr: 1.25,
        enableShadows: false,
        maxSvgScale: 1.5,
        videoFpsCap: 30,
        maxParticles: 84,
        workerEnabled: true,
      };
    case 'mid':
      return {
        tier: 'mid',
        maxRamBudgetMB: 640,
        maxConcurrentModels: 2,
        preferredBackend: profile.hasWebGpu ? 'webgpu' : 'webgl2',
        maxDpr: 1.5,
        enableShadows: true,
        maxSvgScale: 2,
        videoFpsCap: 30,
        maxParticles: 120,
        workerEnabled: true,
      };
    case 'high':
      return {
        tier: 'high',
        maxRamBudgetMB: 1024,
        maxConcurrentModels: 2,
        preferredBackend: profile.hasWebGpu ? 'webgpu' : 'webgl2',
        maxDpr: 2,
        enableShadows: true,
        maxSvgScale: 2.5,
        videoFpsCap: 60,
        maxParticles: 160,
        workerEnabled: true,
      };
  }
}

export function selectModelForKind(kind: ProjectKind, limits: RuntimeLimits): QuantizedModelSpec {
  const candidates = LOCAL_MODEL_REGISTRY.filter((m) => m.kinds.includes(kind));
  const eligible = candidates.find(
    (m) =>
      TIER_ORDER[limits.tier] >= TIER_ORDER[m.minTier] &&
      m.ramMB <= limits.maxRamBudgetMB,
  );
  return eligible ?? candidates[0] ?? LOCAL_MODEL_REGISTRY[0];
}

/**
 * Single-slot / bounded-RAM LRU governor that prevents low-entry Android devices
 * (e.g. 2GB RAM phones) from holding multiple quantized models concurrently.
 */
export class ModelMemoryGovernor {
  private loaded = new Map<string, { spec: QuantizedModelSpec; lastUsed: number }>();
  private clock = 0;

  getUsedRamMB(): number {
    let total = 0;
    for (const entry of this.loaded.values()) {
      total += entry.spec.ramMB;
    }
    return total;
  }

  getLoadedIds(): string[] {
    return Array.from(this.loaded.keys());
  }

  acquire(
    spec: QuantizedModelSpec,
    limits: RuntimeLimits,
    packCached: boolean,
  ): GovernorLoadResult {
    const evicted: string[] = [];

    // Use deterministic zero-RAM fallback when model pack isn't cached or exceeds ceiling
    if (!packCached || spec.ramMB > limits.maxRamBudgetMB || TIER_ORDER[limits.tier] < TIER_ORDER[spec.minTier]) {
      return {
        activeModelId: null,
        evictedModelIds: evicted,
        usedRamMB: this.getUsedRamMB(),
        budgetMB: limits.maxRamBudgetMB,
        mode: 'deterministic-fallback',
        backend: spec.fallbackBackend,
      };
    }

    if (this.loaded.has(spec.id)) {
      const existing = this.loaded.get(spec.id)!;
      existing.lastUsed = ++this.clock;
      return {
        activeModelId: spec.id,
        evictedModelIds: evicted,
        usedRamMB: this.getUsedRamMB(),
        budgetMB: limits.maxRamBudgetMB,
        mode: 'quantized',
        backend: spec.primaryBackend,
      };
    }

    // Evict least-recently-used models until count and RAM budget allow the new slot
    while (
      this.loaded.size >= limits.maxConcurrentModels ||
      this.getUsedRamMB() + spec.ramMB > limits.maxRamBudgetMB
    ) {
      let oldestId: string | null = null;
      let oldestTick = Infinity;
      for (const [id, entry] of this.loaded.entries()) {
        if (entry.lastUsed < oldestTick) {
          oldestTick = entry.lastUsed;
          oldestId = id;
        }
      }
      if (!oldestId) break;
      this.loaded.delete(oldestId);
      evicted.push(oldestId);
    }

    this.loaded.set(spec.id, { spec, lastUsed: ++this.clock });
    return {
      activeModelId: spec.id,
      evictedModelIds: evicted,
      usedRamMB: this.getUsedRamMB(),
      budgetMB: limits.maxRamBudgetMB,
      mode: 'quantized',
      backend: spec.primaryBackend,
    };
  }

  releaseAll(): void {
    this.loaded.clear();
  }
}

export function buildOfflineArchitectureBlueprint(
  profile: DeviceProfile,
  limits: RuntimeLimits,
  cachedPackIds: string[],
) {
  return {
    name: 'Karsa Studio Offline AI Architecture',
    version: '2.0',
    device: profile,
    runtimeLimits: limits,
    memoryPolicy: {
      strategy: 'Single-slot LRU governor with strict RAM ceiling',
      evictionTrigger: 'Before activating any modality that exceeds maxConcurrentModels or maxRamBudgetMB',
      fallbackGuarantee: 'Zero-RAM deterministic procedural/DSP engines preserve all 7 output formats offline',
      threading: 'Dedicated Web Worker off-main-thread execution with main-thread safety fallback',
      storage: 'IndexedDB + Cache Storage / OPFS quantized pack manifests',
    },
    cachedPacks: cachedPackIds,
    models: LOCAL_MODEL_REGISTRY.map((m) => ({
      ...m,
      cached: cachedPackIds.includes(m.id),
      eligibleOnDevice: TIER_ORDER[limits.tier] >= TIER_ORDER[m.minTier] && m.ramMB <= limits.maxRamBudgetMB,
    })),
  };
}

export interface MemoryBudgetAllocation {
  tier: DeviceTier;
  totalBudgetMb: number;
  texturesMb: number;
  meshesMb: number;
  audioMb: number;
  worldChunksMb: number;
  particlesMb: number;
  reserveMb: number;
  evictThresholdMb: number;
}

/**
 * Subsystem memory budget caps inspired by MungilEngine low-entry Android tuning
 * (safe ceiling for 2GB RAM devices such as itel A70 WebView).
 */
export function computeMemoryBudget(tier: DeviceTier): MemoryBudgetAllocation {
  if (tier === 'ultra-low') {
    return {
      tier,
      totalBudgetMb: 96,
      texturesMb: 36,
      meshesMb: 20,
      audioMb: 12,
      worldChunksMb: 14,
      particlesMb: 4,
      reserveMb: 10,
      evictThresholdMb: 78,
    };
  }
  if (tier === 'low' || tier === 'mid') {
    return {
      tier,
      totalBudgetMb: 192,
      texturesMb: 76,
      meshesMb: 40,
      audioMb: 24,
      worldChunksMb: 28,
      particlesMb: 8,
      reserveMb: 16,
      evictThresholdMb: 158,
    };
  }
  return {
    tier,
    totalBudgetMb: 384,
    texturesMb: 160,
    meshesMb: 84,
    audioMb: 44,
    worldChunksMb: 56,
    particlesMb: 16,
    reserveMb: 24,
    evictThresholdMb: 320,
  };
}

export function getHeapMb(): number {
  if (typeof performance !== 'undefined') {
    const perf = performance as Performance & { memory?: { usedJSHeapSize: number } };
    if (perf.memory?.usedJSHeapSize) {
      return Math.round((perf.memory.usedJSHeapSize / (1024 * 1024)) * 10) / 10;
    }
  }
  return 0;
}

export function shouldEvictCaches(currentHeapMb: number, budget: MemoryBudgetAllocation): boolean {
  return Number.isFinite(currentHeapMb) && currentHeapMb >= budget.evictThresholdMb;
}

/**
 * EMA dynamic resolution controller (adapted from MungilEngine):
 * scales internal canvas buffer between 0.60x and 1.00x to hold stable frame pacing.
 */
export function updateDynamicResolution(
  limits: RuntimeLimits,
  emaFrameMs: number,
  currentScale: number,
  minScale = 0.6,
  maxScale = 1.0,
): { nextScale: number; powerSaveActive: boolean } {
  const budgetMs = 1000 / Math.max(24, limits.videoFpsCap);
  let nextScale = currentScale;
  if (emaFrameMs > budgetMs * 1.16) {
    nextScale = Math.max(minScale, currentScale - 0.04);
  } else if (emaFrameMs < budgetMs * 0.78) {
    nextScale = Math.min(maxScale, currentScale + 0.02);
  }
  const rounded = Math.round(nextScale * 100) / 100;
  const powerSaveActive = rounded <= 0.68 || emaFrameMs > budgetMs * 1.25 || limits.tier === 'ultra-low';
  return { nextScale: rounded, powerSaveActive };
}

/**
 * OpenAI-compatible local endpoint catalog inspired by mudler/LocalAI
 * and coleam00/local-ai-packaged (pure offline contract; zero hardcoded keys).
 */
export const LOCAL_API_ENDPOINTS = {
  models: '/v1/models',
  chatCompletions: '/v1/chat/completions',
  embeddings: '/v1/embeddings',
  imageGenerations: '/v1/images/generations',
  audioSpeech: '/v1/audio/speech',
} as const;

export type LocalApiEndpointKey = keyof typeof LOCAL_API_ENDPOINTS;

export interface OpenAiCompatibleRequest {
  endpoint: (typeof LOCAL_API_ENDPOINTS)[LocalApiEndpointKey];
  method: 'GET' | 'POST';
  model: string;
  quantization: QuantizedModelSpec['quantization'];
  backend: ExecutionBackend;
  fallbackMode: 'deterministic-procedural';
  body: Record<string, unknown>;
}

/** Builds a normalized OpenAI-compatible local inference request for any ProjectKind. */
export function buildOpenAiCompatibleRequest(
  kind: ProjectKind,
  prompt: string,
  limits: RuntimeLimits,
  options?: { temperature?: number; size?: string; voice?: string },
): OpenAiCompatibleRequest {
  const model = selectModelForKind(kind, limits);
  const backend = limits.tier === 'ultra-low' ? model.fallbackBackend : model.primaryBackend;

  if (kind === 'svg') {
    return {
      endpoint: LOCAL_API_ENDPOINTS.imageGenerations,
      method: 'POST',
      model: model.id,
      quantization: model.quantization,
      backend,
      fallbackMode: 'deterministic-procedural',
      body: { model: model.id, prompt, size: options?.size ?? '1024x1024', response_format: 'b64_json' },
    };
  }
  if (kind === 'audio') {
    return {
      endpoint: LOCAL_API_ENDPOINTS.audioSpeech,
      method: 'POST',
      model: model.id,
      quantization: model.quantization,
      backend,
      fallbackMode: 'deterministic-procedural',
      body: { model: model.id, input: prompt, voice: options?.voice ?? 'neutral', response_format: 'wav' },
    };
  }
  if (kind === 'research') {
    return {
      endpoint: LOCAL_API_ENDPOINTS.embeddings,
      method: 'POST',
      model: model.id,
      quantization: model.quantization,
      backend,
      fallbackMode: 'deterministic-procedural',
      body: { model: model.id, input: prompt },
    };
  }
  return {
    endpoint: LOCAL_API_ENDPOINTS.chatCompletions,
    method: 'POST',
    model: model.id,
    quantization: model.quantization,
    backend,
    fallbackMode: 'deterministic-procedural',
    body: {
      model: model.id,
      messages: [{ role: 'user', content: prompt }],
      temperature: options?.temperature ?? 0.65,
      stream: false,
    },
  };
}

export interface SkillPipelineStage {
  stage: 'analyze' | 'memory' | 'route' | 'synthesize' | 'repair' | 'package';
  label: string;
  target: string;
  offlineReady: boolean;
}

/** Multi-stage local AI skill orchestrator inspired by coleam00/local-ai-packaged. */
export function planSkillPipeline(
  prompt: string,
  kind: ProjectKind,
  limits: RuntimeLimits,
): { kind: ProjectKind; promptLength: number; modelId: string; stages: SkillPipelineStage[] } {
  const model = selectModelForKind(kind, limits);
  const req = buildOpenAiCompatibleRequest(kind, prompt, limits);
  const exportLabel =
    kind === '3d' ? 'GLB / FBX / OBJ / STL / Godot .tscn'
      : kind === 'svg' ? 'SVG / PNG / WebP / PixiJS Atlas'
        : kind === 'video' ? 'WebM / MP4 / SRT / VTT / EDL / Script'
          : kind === 'audio' ? 'WAV Stereo / 5.1 / Retro SFX'
            : kind === 'game' ? 'Standalone HTML5 + ECS'
              : kind === 'web' ? 'ZIP / HTML / PWA'
                : 'Markdown / JSON Brief';

  return {
    kind,
    promptLength: prompt.trim().length,
    modelId: model.id,
    stages: [
      { stage: 'analyze', label: 'Semantic Intent Parse', target: 'localAiMemory.analyzePromptSemantics', offlineReady: true },
      { stage: 'memory', label: 'Style & Note Recall', target: 'localAiMemory.getPreferredTag', offlineReady: true },
      { stage: 'route', label: `Model Route (${req.endpoint})`, target: model.id, offlineReady: true },
      { stage: 'synthesize', label: `Procedural ${kind.toUpperCase()} Build`, target: `localGenerators:${kind}`, offlineReady: true },
      { stage: 'repair', label: 'Auto Schema Self-Repair', target: 'localAiMemory.repairProjectPayload', offlineReady: true },
      { stage: 'package', label: 'Standard Export Bundle', target: exportLabel, offlineReady: true },
    ],
  };
}

export interface LocalAiHealthScore {
  score: number; // 0..100
  status: 'optimal' | 'healthy' | 'warming';
  eligibleModels: number;
  totalModels: number;
  approvalRate: number;
  summary: string;
}

export function computeSelfHealthScore(
  stats: {
    totalGenerations: number;
    repairCount: number;
    taughtCount: number;
    positiveRatings: number;
    negativeRatings: number;
    cachedPacks: number;
  },
  limits: RuntimeLimits,
): LocalAiHealthScore {
  const eligibleModels = LOCAL_MODEL_REGISTRY.filter(
    (m) => TIER_ORDER[limits.tier] >= TIER_ORDER[m.minTier] && m.ramMB <= limits.maxRamBudgetMB,
  ).length;
  const totalFeedback = stats.positiveRatings + stats.negativeRatings;
  const approvalRate = totalFeedback > 0 ? stats.positiveRatings / totalFeedback : 0.75;

  const modelCoverage = (eligibleModels / Math.max(1, LOCAL_MODEL_REGISTRY.length)) * 28;
  const memoryBonus = Math.min(20, stats.taughtCount * 4 + Math.min(8, stats.totalGenerations));
  const repairBonus = Math.min(12, 8 + stats.repairCount * 2);
  const feedbackScore = approvalRate * 32;
  const cacheBonus = Math.min(8, stats.cachedPacks * 2);

  const score = Math.max(0, Math.min(100, Math.round(modelCoverage + memoryBonus + repairBonus + feedbackScore + cacheBonus)));
  const status: LocalAiHealthScore['status'] = score >= 82 ? 'optimal' : score >= 60 ? 'healthy' : 'warming';
  return {
    score,
    status,
    eligibleModels,
    totalModels: LOCAL_MODEL_REGISTRY.length,
    approvalRate: Math.round(approvalRate * 100),
    summary: `${score}/100 · ${eligibleModels}/${LOCAL_MODEL_REGISTRY.length} models fit ${limits.maxRamBudgetMB} MB`,
  };
}
