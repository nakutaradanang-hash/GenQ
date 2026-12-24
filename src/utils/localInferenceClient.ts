import { createLocalProject, type GenerateOptions } from '../engines/localGenerators';
import type { ProjectKind, StudioProject } from '../types/studio';

let workerInstance: Worker | null = null;
let seq = 0;

function getWorker(): Worker | null {
  if (typeof window === 'undefined' || typeof Worker === 'undefined') return null;
  if (!workerInstance) {
    try {
      workerInstance = new Worker(
        new URL('../workers/localInferenceWorker.ts', import.meta.url),
        { type: 'module' },
      );
    } catch {
      return null;
    }
  }
  return workerInstance;
}

export function runLocalInference(
  prompt: string,
  kind: ProjectKind,
  useWorker: boolean,
  opts?: GenerateOptions,
): Promise<StudioProject> {
  if (!useWorker) {
    return Promise.resolve(createLocalProject(prompt, kind, opts));
  }
  const worker = getWorker();
  if (!worker) {
    return Promise.resolve(createLocalProject(prompt, kind, opts));
  }

  return new Promise((resolve) => {
    const id = ++seq;
    const timeout = window.setTimeout(() => {
      worker.removeEventListener('message', onMsg);
      resolve(createLocalProject(prompt, kind, opts));
    }, 3500);

    const onMsg = (event: MessageEvent<{ id: number; project?: StudioProject }>) => {
      if (event.data.id !== id) return;
      window.clearTimeout(timeout);
      worker.removeEventListener('message', onMsg);
      resolve(event.data.project ?? createLocalProject(prompt, kind, opts));
    };

    worker.addEventListener('message', onMsg);
    worker.postMessage({ id, prompt, kind, opts });
  });
}
