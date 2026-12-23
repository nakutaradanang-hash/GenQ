import type { QuantizedModelSpec } from '../engines/localAiRuntime';

const PACKS_KEY = 'karsa_offline_model_packs_v1';

export interface StorageEstimateSummary {
  usedMB: number;
  quotaMB: number;
}

export function loadCachedPackIds(): string[] {
  if (typeof localStorage === 'undefined') return [];
  try {
    const raw = localStorage.getItem(PACKS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    return Array.isArray(parsed) ? parsed.filter((v): v is string => typeof v === 'string') : [];
  } catch {
    return [];
  }
}

function saveCachedPackIds(ids: string[]): void {
  if (typeof localStorage === 'undefined') return;
  localStorage.setItem(PACKS_KEY, JSON.stringify(Array.from(new Set(ids))));
}

export async function cacheModelPackManifest(spec: QuantizedModelSpec): Promise<string[]> {
  const existing = loadCachedPackIds();
  const next = Array.from(new Set([...existing, spec.id]));
  saveCachedPackIds(next);

  if (typeof caches !== 'undefined') {
    try {
      const cache = await caches.open('karsa-model-manifests-v1');
      const body = JSON.stringify({
        ...spec,
        cachedAt: new Date().toISOString(),
        runtime: 'local-quantized-ready',
      });
      await cache.put(
        new Request(`/__karsa_models/${spec.id}.json`),
        new Response(body, { headers: { 'Content-Type': 'application/json' } }),
      );
    } catch {
      // Keep localStorage manifest intact even when Cache API is restricted
    }
  }
  return next;
}

export async function removeModelPackManifest(modelId: string): Promise<string[]> {
  const next = loadCachedPackIds().filter((id) => id !== modelId);
  saveCachedPackIds(next);

  if (typeof caches !== 'undefined') {
    try {
      const cache = await caches.open('karsa-model-manifests-v1');
      await cache.delete(new Request(`/__karsa_models/${modelId}.json`));
    } catch {
      // Ignore restricted cache cleanup errors
    }
  }
  return next;
}

export async function estimateBrowserStorage(): Promise<StorageEstimateSummary | null> {
  if (typeof navigator === 'undefined' || !navigator.storage?.estimate) {
    return null;
  }
  try {
    const est = await navigator.storage.estimate();
    return {
      usedMB: Math.round(((est.usage ?? 0) / (1024 * 1024)) * 10) / 10,
      quotaMB: Math.round(((est.quota ?? 0) / (1024 * 1024)) * 10) / 10,
    };
  } catch {
    return null;
  }
}
