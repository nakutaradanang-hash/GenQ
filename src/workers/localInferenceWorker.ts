import { createLocalProject } from '../engines/localGenerators';
import type { ProjectKind, StudioProject } from '../types/studio';

interface WorkerRequest {
  id: number;
  prompt: string;
  kind: ProjectKind;
}

interface WorkerResponse {
  id: number;
  project?: StudioProject;
  error?: string;
}

self.onmessage = (event: MessageEvent<WorkerRequest>) => {
  const { id, prompt, kind } = event.data;
  try {
    const project = createLocalProject(prompt, kind);
    const reply: WorkerResponse = { id, project };
    self.postMessage(reply);
  } catch (err) {
    const reply: WorkerResponse = {
      id,
      error: err instanceof Error ? err.message : 'Local generation failed.',
    };
    self.postMessage(reply);
  }
};
