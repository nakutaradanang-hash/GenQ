import express from 'express';
import dotenv from 'dotenv';
import path from 'path';
import { fileURLToPath } from 'url';
import { GoogleGenAI } from '@google/genai';
import { z } from 'zod';
import { createServer as createViteServer } from 'vite';
import { requireAuth, type AuthRequest } from './src/middleware/auth.ts';
import {
  deleteUserProject,
  getOrCreateUser,
  listUserProjects,
  upsertUserProject,
} from './src/db/projects.ts';
import { PROJECT_KINDS } from './src/types/studio.ts';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const hasGeminiKey = () => Boolean(process.env.GEMINI_API_KEY && process.env.GEMINI_API_KEY.trim().length > 0);

const ai = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY || '',
  httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
});

const audioAi = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY || '',
  apiVersion: 'v1beta',
  httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
});

const paidApiErrorPayload = (model: string, feature: string) => ({
  error: `${feature} (${model}) requires a paid Gemini API key. Switch to Local Offline mode in the toolbar to use the built-in offline engine with zero cost.`,
  code: 'PAID_MODEL_UNAVAILABLE',
  model,
});

function formatGeminiError(err: unknown): { status: number; message: string } {
  const msg = err instanceof Error ? err.message : String(err);
  if (/API_KEY_INVALID|PERMISSION_DENIED|403/i.test(msg)) {
    return { status: 403, message: 'Gemini API key is missing or invalid. Check Settings > Secrets or use Local Offline mode.' };
  }
  if (/RESOURCE_EXHAUSTED|429/i.test(msg)) {
    return { status: 429, message: 'Cloud quota reached for this model. Switch to Local Offline mode or check your billing tier.' };
  }
  if (/NOT_FOUND|404/i.test(msg)) {
    return { status: 404, message: 'Requested Gemini model is not available on this tier. Switch to Local Offline mode.' };
  }
  return { status: 500, message: msg || 'Gemini request failed.' };
}

function cosineSimilarity(a: number[], b: number[]): number {
  const len = Math.min(a.length, b.length);
  if (len === 0) return 0;
  let dot = 0;
  let magA = 0;
  let magB = 0;
  for (let i = 0; i < len; i++) {
    dot += a[i] * b[i];
    magA += a[i] * a[i];
    magB += b[i] * b[i];
  }
  if (magA === 0 || magB === 0) return 0;
  return dot / (Math.sqrt(magA) * Math.sqrt(magB));
}

const projectSchema = z.object({
  localId: z.string().min(1).max(120),
  title: z.string().min(1).max(160),
  kind: z.enum(PROJECT_KINDS),
  prompt: z.string().min(1).max(4000),
  summary: z.string().max(1000).default(''),
  engine: z.enum(['local', 'gemini']).default('local'),
  payload: z.record(z.string(), z.unknown()),
  driveFileId: z.string().max(200).nullable().optional(),
});

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '15mb' }));

  app.get('/api/health', (_req, res) => {
    res.json({
      ok: true,
      cloudGeminiAvailable: hasGeminiKey(),
      paidModelsEnabled: false,
      databaseConfigured: Boolean(process.env['SQL_HOST'] && process.env['SQL_DB_NAME']),
    });
  });

  // Cloud SQL: authenticated projects CRUD
  app.get('/api/projects', requireAuth, async (req: AuthRequest, res) => {
    try {
      const uid = req.user!.uid;
      const email = req.user!.email ?? '';
      await getOrCreateUser(uid, email, req.user!.name ?? null);
      const rows = await listUserProjects(uid);
      res.json({ projects: rows });
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Failed to load projects.';
      res.status(500).json({ error: message });
    }
  });

  app.post('/api/projects', requireAuth, async (req: AuthRequest, res) => {
    const parsed = projectSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid project data.', details: parsed.error.flatten() });
      return;
    }
    try {
      const saved = await upsertUserProject(
        req.user!.uid,
        req.user!.email ?? '',
        parsed.data,
        req.user!.name ?? null,
      );
      res.json({ project: saved });
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Failed to save project.';
      res.status(message.includes('Permission denied') ? 403 : 500).json({ error: message });
    }
  });

  app.delete('/api/projects/:localId', requireAuth, async (req: AuthRequest, res) => {
    const localId = String(req.params.localId || '');
    if (!localId || localId.length > 120) {
      res.status(400).json({ error: 'Invalid project id.' });
      return;
    }
    try {
      const deleted = await deleteUserProject(req.user!.uid, localId);
      if (!deleted) {
        res.status(404).json({ error: 'Project not found.' });
        return;
      }
      res.json({ deleted: true });
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Failed to delete project.';
      res.status(500).json({ error: message });
    }
  });

  // Cloud Gemini: Fast text & structured website blueprint generation (gemini-helium / gemini-3.5-flash-lite)
  app.post('/api/ai/generate-site', async (req, res) => {
    if (!hasGeminiKey()) {
      res.status(503).json({ error: 'Cloud Gemini is not configured. Use Local Offline mode.' });
      return;
    }
    const schema = z.object({
      prompt: z.string().min(1).max(4000),
      fast: z.boolean().optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Please enter a valid prompt.' });
      return;
    }
    try {
      const model = parsed.data.fast ? 'gemini-3.5-flash-lite' : 'gemini-helium';
      const interaction = await ai.interactions.create({
        model,
        input: `Design a minimalist, responsive single-page website spec for: "${parsed.data.prompt}". Keep copy crisp, natural, and practical.`,
        system_instruction: 'Return clean JSON matching the schema. Use authentic, specific copy tailored to the prompt. Avoid generic buzzwords.',
        generation_config: parsed.data.fast ? { thinking_level: 'minimal' } : { thinking_level: 'low' },
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: {
            type: 'object',
            properties: {
              title: { type: 'string' },
              tagline: { type: 'string' },
              ctaLabel: { type: 'string' },
              accentHex: { type: 'string' },
              bgHex: { type: 'string' },
              textHex: { type: 'string' },
              summary: { type: 'string' },
              features: {
                type: 'array',
                items: {
                  type: 'object',
                  properties: {
                    title: { type: 'string' },
                    description: { type: 'string' },
                  },
                  required: ['title', 'description'],
                },
              },
              highlights: {
                type: 'array',
                items: {
                  type: 'object',
                  properties: {
                    label: { type: 'string' },
                    value: { type: 'string' },
                  },
                  required: ['label', 'value'],
                },
              },
            },
            required: ['title', 'tagline', 'ctaLabel', 'accentHex', 'bgHex', 'textHex', 'summary', 'features', 'highlights'],
          },
        },
        store: false,
      });

      const raw = interaction.output_text?.trim() || '{}';
      const spec = JSON.parse(raw);
      res.json({ spec, model });
    } catch (err) {
      const formatted = formatGeminiError(err);
      res.status(formatted.status).json({ error: formatted.message });
    }
  });

  // Cloud Gemini: Multi-turn minimalist chatbot
  app.post('/api/ai/chat', async (req, res) => {
    if (!hasGeminiKey()) {
      res.status(503).json({ error: 'Cloud Gemini is not configured. Use Local Offline mode.' });
      return;
    }
    const schema = z.object({
      messages: z.array(
        z.object({
          role: z.enum(['user', 'assistant']),
          text: z.string().min(1).max(4000),
        }),
      ).min(1).max(30),
      systemInstruction: z.string().max(1500).optional(),
      model: z.enum(['gemini-helium', 'gemini-3.5-flash-lite', 'gemini-4-neon', 'gemini-4-carbon']).default('gemini-helium'),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid chat message payload.' });
      return;
    }
    if (parsed.data.model === 'gemini-4-neon' || parsed.data.model === 'gemini-4-carbon') {
      res.status(402).json(paidApiErrorPayload(parsed.data.model, 'Gemini 4 model'));
      return;
    }
    try {
      const transcript = parsed.data.messages.map((m) => ({
        type: m.role === 'user' ? ('user_input' as const) : ('model_output' as const),
        content: [{ type: 'text' as const, text: m.text }],
      }));
      const interaction = await ai.interactions.create({
        model: parsed.data.model,
        input: transcript,
        system_instruction: parsed.data.systemInstruction || 'You are a concise, practical creative director inside Karsa Studio.',
        generation_config: { thinking_level: 'minimal' },
        store: false,
      });
      res.json({ reply: interaction.output_text ?? '', model: parsed.data.model });
    } catch (err) {
      const formatted = formatGeminiError(err);
      res.status(formatted.status).json({ error: formatted.message });
    }
  });

  // Cloud Gemini: Grounded web research (gemini-helium + google_search)
  app.post('/api/ai/research', async (req, res) => {
    if (!hasGeminiKey()) {
      res.status(503).json({ error: 'Cloud Gemini is not configured. Use Local Offline mode.' });
      return;
    }
    const schema = z.object({
      query: z.string().min(2).max(2000),
      deep: z.boolean().optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Enter a research topic.' });
      return;
    }
    if (parsed.data.deep) {
      res.status(402).json(paidApiErrorPayload('deep-research-preview-04-2026', 'Deep Research Agent'));
      return;
    }
    try {
      const interaction = await ai.interactions.create({
        model: 'gemini-helium',
        input: `Research and provide a concise, structured brief with clear headings, practical takeaways, and verified facts on: ${parsed.data.query}`,
        tools: [{ type: 'google_search' }],
        store: false,
      });

      const sources: Array<{ url: string; title?: string }> = [];
      for (const step of interaction.steps ?? []) {
        if (step.type === 'model_output') {
          for (const block of step.content ?? []) {
            if (block.type === 'text') {
              for (const ann of block.annotations ?? []) {
                if (ann.type === 'url_citation' && ann.url) {
                  sources.push({ url: ann.url, title: ann.title });
                }
              }
            }
          }
        }
      }
      res.json({
        report: interaction.output_text ?? '',
        sources,
        model: 'gemini-helium',
      });
    } catch (err) {
      const formatted = formatGeminiError(err);
      res.status(formatted.status).json({ error: formatted.message });
    }
  });

  // Cloud Gemini: Smart Semantic Search & Match (gemini-embedding-2)
  app.post('/api/ai/embed-search', async (req, res) => {
    if (!hasGeminiKey()) {
      res.status(503).json({ error: 'Cloud Gemini is not configured. Using local semantic search.' });
      return;
    }
    const schema = z.object({
      query: z.string().min(1).max(500),
      items: z.array(z.object({ id: z.string(), text: z.string().max(1500) })).min(1).max(40),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid search payload.' });
      return;
    }
    try {
      const result = await ai.models.embedContent({
        model: 'gemini-embedding-2',
        contents: [parsed.data.query, ...parsed.data.items.map((i) => i.text)],
      });
      const vectors = result.embeddings ?? [];
      if (vectors.length < parsed.data.items.length + 1) {
        res.status(500).json({ error: 'Incomplete embedding response.' });
        return;
      }
      const queryVec = vectors[0]?.values ?? [];
      const ranked = parsed.data.items
        .map((item, idx) => ({
          id: item.id,
          score: cosineSimilarity(queryVec, vectors[idx + 1]?.values ?? []),
        }))
        .sort((a, b) => b.score - a.score);
      res.json({ ranked, model: 'gemini-embedding-2' });
    } catch (err) {
      const formatted = formatGeminiError(err);
      res.status(formatted.status).json({ error: formatted.message });
    }
  });

  // Cloud Gemini: Audio transcription (gemini-3.5-transcribe on v1beta)
  app.post('/api/ai/transcribe', async (req, res) => {
    if (!hasGeminiKey()) {
      res.status(503).json({ error: 'Cloud Gemini is not configured. Use browser microphone transcription instead.' });
      return;
    }
    const schema = z.object({
      audioBase64: z.string().min(10).max(12_000_000),
      mimeType: z.string().min(3).max(80),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid audio file.' });
      return;
    }
    try {
      const interaction = await audioAi.interactions.create({
        model: 'gemini-3.5-transcribe',
        input: [
          { type: 'audio', data: parsed.data.audioBase64, mime_type: parsed.data.mimeType },
          { type: 'text', text: 'Transcribe this audio accurately.' },
        ],
        store: false,
      });
      res.json({ transcript: interaction.output_text ?? '', model: 'gemini-3.5-transcribe' });
    } catch (err) {
      const formatted = formatGeminiError(err);
      res.status(formatted.status).json({ error: formatted.message });
    }
  });

  // Explicit honest endpoints for paid-only models (since user declined paid API key setup)
  app.post('/api/ai/layered-svg', (_req, res) => {
    res.status(402).json(paidApiErrorPayload('gemini-nano-banana-3', 'Nano Banana 3 layered image generation'));
  });
  app.post('/api/ai/video', (_req, res) => {
    res.status(402).json(paidApiErrorPayload('gemini-omni-1.2-flash', 'Omni Flash video generation'));
  });
  app.post('/api/ai/music', (_req, res) => {
    res.status(402).json(paidApiErrorPayload('lyria-4', 'Lyria 4 music generation'));
  });
  app.post('/api/ai/genie-session', (_req, res) => {
    res.status(402).json(paidApiErrorPayload('genie-4', 'Genie 4 interactive world'));
  });
  app.post('/api/ai/analyze-media', (_req, res) => {
    res.status(402).json(paidApiErrorPayload('gemini-4-neon', 'Gemini 4 Neon media analysis'));
  });

  // Serve frontend
  const isProd = process.env.NODE_ENV === 'production';
  if (!isProd) {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  const port = Number(process.env.PORT || 3000);
  app.listen(port, '0.0.0.0', () => {
    console.log(`Karsa Studio server listening on http://0.0.0.0:${port}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
