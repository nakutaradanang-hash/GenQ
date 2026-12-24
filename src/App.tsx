import { useCallback, useEffect, useState } from 'react';
import type { User } from 'firebase/auth';
import {
  ArrowLeft,
  ArrowUp,
  Box,
  ChevronDown,
  Download,
  Film,
  Folder,
  Gamepad2,
  Globe,
  HardDrive,
  Layers,
  MessageSquare,
  Music,
  Search,
  Shuffle,
  SlidersHorizontal,
  ThumbsDown,
  ThumbsUp,
} from 'lucide-react';
import { AudioStudio } from './components/AudioStudio';
import { ChatView } from './components/ChatView';
import { GameStudio } from './components/GameStudio';
import { LibraryView } from './components/LibraryView';
import { PreferencesDrawer } from './components/PreferencesDrawer';
import { ResearchStudio } from './components/ResearchStudio';
import { Scene3DStudio } from './components/Scene3DStudio';
import { SvgStudio } from './components/SvgStudio';
import { VideoStudio } from './components/VideoStudio';
import { WebStudio } from './components/WebStudio';
import {
  detectBrowserDeviceProfile,
  ModelMemoryGovernor,
  resolveRuntimeLimits,
  selectModelForKind,
  type PerformanceProfile,
  type QuantizedModelSpec,
} from './engines/localAiRuntime';
import { buildLayeredSvgMarkup, buildWebsiteHtml, createLocalProject, type GenerateOptions } from './engines/localGenerators';
import {
  getNextPromptVariant,
  getPreferredTag,
  loadLocalAiMemory,
  recordFeedbackInMemory,
  recordGenerationInMemory,
  resetLocalAiMemory,
  teachKnowledgeEntry,
  type LocalAiMemoryState,
} from './engines/localAiMemory';
import { useOnlineStatus } from './hooks/useOnlineStatus';
import { usePWAInstall } from './hooks/usePWAInstall';
import { authFetch, initAuthListener, logOut, signInWithGoogle } from './lib/firebase';
import {
  DRAWING_TECHNIQUES,
  SCENE_3D_PRESETS,
  SVG_SCENE_MODES,
  WEB_LAYOUT_STYLES,
  type AudioSpec,
  type EngineMode,
  type GameSpec,
  type ProjectKind,
  type ProjectPayload,
  type ResearchSpec,
  type Scene3DSpec,
  type StudioProject,
  type SvgSpec,
  type VideoSpec,
  type WebSpec,
} from './types/studio';
import { downloadTextFile, slugify } from './utils/download';
import { saveProjectToDrive } from './utils/googleDrive';
import { runLocalInference } from './utils/localInferenceClient';
import {
  cacheModelPackManifest,
  estimateBrowserStorage,
  loadCachedPackIds,
  removeModelPackManifest,
  type StorageEstimateSummary,
} from './utils/modelPackStore';
import { loadLocalProjects, removeLocalProject, saveLocalProject } from './utils/offlineDb';

type NavTab = 'studio' | 'library' | 'chat';

const KIND_ITEMS: Array<{ id: ProjectKind; label: string; icon: typeof Globe }> = [
  { id: 'web', label: 'Web', icon: Globe },
  { id: 'svg', label: 'SVG', icon: Layers },
  { id: '3d', label: '3D', icon: Box },
  { id: 'video', label: 'Video', icon: Film },
  { id: 'audio', label: 'Audio', icon: Music },
  { id: 'game', label: 'Game', icon: Gamepad2 },
  { id: 'research', label: 'Research', icon: Search },
];

const STARTERS: Array<{ label: string; prompt: string; kind: ProjectKind }> = [
  { label: 'Specialty coffee shop', prompt: 'Minimalist specialty coffee shop website with warm espresso palette', kind: 'web' },
  { label: 'Loomis character 3D', prompt: 'Heroic techwear human character with Loomis head guides and contrapposto pose', kind: '3d' },
  { label: 'Loomis portrait art', prompt: 'Loomis portrait sketch with Reilly rhythm curves and crosshatch shading', kind: 'svg' },
  { label: 'Orbit defender game', prompt: 'Arcade space orbit defender game with retro waves', kind: 'game' },
];

export default function App() {
  const isOnline = useOnlineStatus();
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();

  const [tab, setTab] = useState<NavTab>('studio');
  const [kind, setKind] = useState<ProjectKind>('web');
  const [prompt, setPrompt] = useState('');
  const [engine, setEngine] = useState<EngineMode>('local');
  const [perfProfile, setPerfProfile] = useState<PerformanceProfile>(() => {
    const saved = localStorage.getItem('karsa_perf_profile');
    return saved === 'lite' || saved === 'balanced' || saved === 'full' ? saved : 'auto';
  });
  const [deviceProfile] = useState(() => detectBrowserDeviceProfile());
  const [governor] = useState(() => new ModelMemoryGovernor());
  const [cachedPackIds, setCachedPackIds] = useState<string[]>(() => loadCachedPackIds());
  const [storageEst, setStorageEst] = useState<StorageEstimateSummary | null>(null);
  const [formatMenuOpen, setFormatMenuOpen] = useState(false);

  const [dark, setDark] = useState(() => localStorage.getItem('karsa_theme') === 'dark');
  const [menuOpen, setMenuOpen] = useState(false);
  const [showIOSGuide, setShowIOSGuide] = useState(false);

  const [projects, setProjects] = useState<StudioProject[]>([]);
  const [active, setActive] = useState<StudioProject | null>(null);
  const [generating, setGenerating] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const [user, setUser] = useState<User | null>(null);
  const [driveOverwriteProject, setDriveOverwriteProject] = useState<StudioProject | null>(null);
  const [aiMemory, setAiMemory] = useState<LocalAiMemoryState>(() => loadLocalAiMemory());

  const runtimeLimits = resolveRuntimeLimits(deviceProfile, perfProfile);

  const notify = useCallback((msg: string) => {
    setToast(msg);
    window.setTimeout(() => {
      setToast((curr) => (curr === msg ? null : curr));
    }, 3200);
  }, []);

  useEffect(() => {
    document.documentElement.classList.toggle('dark', dark);
    localStorage.setItem('karsa_theme', dark ? 'dark' : 'light');
  }, [dark]);

  useEffect(() => {
    localStorage.setItem('karsa_perf_profile', perfProfile);
  }, [perfProfile]);

  useEffect(() => {
    void loadLocalProjects().then((rows) => {
      setProjects(rows);
    });
    void estimateBrowserStorage().then((est) => {
      if (est) setStorageEst(est);
    });
  }, []);

  useEffect(() => {
    const unsub = initAuthListener((signedInUser) => {
      setUser(signedInUser);
    });
    return unsub;
  }, []);

  // Honor ?autostart=1 for instant playable game preview
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    if (params.get('autostart') === '1' && !active) {
      const demo = createLocalProject('Orbit defender game', 'game');
      setActive(demo);
      setKind('game');
      setTab('studio');
    }
  }, [active]);

  const persistProject = useCallback(async (project: StudioProject) => {
    await saveLocalProject(project);
    setProjects((prev) => {
      const filtered = prev.filter((p) => p.localId !== project.localId);
      return [project, ...filtered];
    });
  }, []);

  const syncSingleToCloud = useCallback(
    async (project: StudioProject) => {
      if (!user || !isOnline) return;
      try {
        const res = await authFetch('/api/projects', {
          method: 'POST',
          body: JSON.stringify({
            localId: project.localId,
            title: project.title,
            kind: project.kind,
            prompt: project.prompt,
            summary: project.summary,
            engine: project.engine,
            payload: project.payload,
            driveFileId: project.driveFileId ?? null,
          }),
        });
        if (res.ok) {
          const synced = { ...project, syncedAt: Date.now() };
          await saveLocalProject(synced);
          setProjects((prev) => prev.map((p) => (p.localId === synced.localId ? synced : p)));
          setActive((curr) => (curr?.localId === synced.localId ? synced : curr));
        }
      } catch {
        // Keep local copy safe offline
      }
    },
    [user, isOnline],
  );

  const handleGenerate = async (overridePrompt?: string, overrideKind?: ProjectKind) => {
    const text = (overridePrompt ?? prompt).trim();
    const targetKind = overrideKind ?? kind;
    if (!text) return;

    setGenerating(true);
    setTab('studio');
    setKind(targetKind);
    setFormatMenuOpen(false);

    try {
      const modelSpec = selectModelForKind(targetKind, runtimeLimits);
      governor.acquire(modelSpec, runtimeLimits, cachedPackIds.includes(modelSpec.id));
      const variant = getNextPromptVariant(aiMemory, text, targetKind);
      const genOpts: GenerateOptions = {
        variant,
        preferredLayout: getPreferredTag(aiMemory.layoutWeights, [...WEB_LAYOUT_STYLES]) as GenerateOptions['preferredLayout'],
        preferredScene: getPreferredTag(aiMemory.sceneWeights, [...SVG_SCENE_MODES]) as GenerateOptions['preferredScene'],
        preferredTechnique: getPreferredTag(aiMemory.techniqueWeights, [...DRAWING_TECHNIQUES]) as GenerateOptions['preferredTechnique'],
        preferredPreset: getPreferredTag(aiMemory.presetWeights, [...SCENE_3D_PRESETS]) as GenerateOptions['preferredPreset'],
      };
      let created = await runLocalInference(text, targetKind, runtimeLimits.workerEnabled, genOpts);
      const pAny = created.payload as unknown as Record<string, unknown>;
      const nextMem = recordGenerationInMemory(
        aiMemory,
        text,
        targetKind,
        `${targetKind}:${variant}:${String(pAny.seed ?? '')}`,
        {
          scene: typeof pAny.scene === 'string' ? pAny.scene : undefined,
          technique: typeof pAny.technique === 'string' ? pAny.technique : undefined,
          preset: typeof pAny.preset === 'string' ? pAny.preset : undefined,
          layout: typeof pAny.layoutStyle === 'string' ? pAny.layoutStyle : undefined,
        },
      );
      if (created.repairNotes?.length) {
        nextMem.repairCount += created.repairNotes.length;
      }
      setAiMemory(nextMem);

      if (engine === 'gemini' && isOnline) {
        if (targetKind === 'web') {
          const res = await fetch('/api/ai/generate-site', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ prompt: text, fast: true }),
          });
          if (res.ok) {
            const data = (await res.json()) as { spec: Partial<WebSpec> };
            const base = created.payload as WebSpec;
            created = {
              ...created,
              title: data.spec.title || created.title,
              summary: data.spec.summary || created.summary,
              engine: 'gemini',
              payload: { ...base, ...data.spec },
            };
          } else {
            notify('Cloud unavailable — generated locally.');
          }
        } else if (targetKind === 'research') {
          const res = await fetch('/api/ai/research', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ query: text }),
          });
          if (res.ok) {
            const data = (await res.json()) as { report: string; sources: Array<{ url: string; title?: string }> };
            created = {
              ...created,
              engine: 'gemini',
              payload: {
                query: text,
                summary: data.report.slice(0, 600),
                sections: [
                  {
                    heading: 'Findings',
                    bullets: data.report.split('\n').map((l) => l.trim()).filter((l) => l.length > 10).slice(0, 8),
                  },
                ],
                sources: data.sources.map((s) => ({ title: s.title || s.url, url: s.url })),
              } satisfies ResearchSpec,
            };
          } else {
            notify('Cloud unavailable — built offline brief.');
          }
        }
      }

      await persistProject(created);
      setActive(created);
      setPrompt('');
      void syncSingleToCloud(created);
    } finally {
      setGenerating(false);
    }
  };

  const handleUpdatePayload = (nextPayload: ProjectPayload) => {
    if (!active) return;
    const updated: StudioProject = {
      ...active,
      title: 'title' in nextPayload && typeof nextPayload.title === 'string' && nextPayload.title.trim()
        ? nextPayload.title.trim()
        : active.title,
      payload: nextPayload,
      updatedAt: Date.now(),
    };
    setActive(updated);
    void persistProject(updated);
  };

  const handleRateActive = (rating: -1 | 1) => {
    if (!active) return;
    const nextMem = recordFeedbackInMemory(aiMemory, active.kind, active.payload, rating);
    setAiMemory(nextMem);
    const updated: StudioProject = { ...active, userRating: rating, updatedAt: Date.now() };
    setActive(updated);
    void persistProject(updated);
    notify(rating > 0 ? 'Learned — favoring this style.' : 'Noted — trying more variety.');
  };

  const handleTeachNote = (note: string) => {
    const res = teachKnowledgeEntry(aiMemory, note);
    setAiMemory(res.memory);
    notify('Saved rule to Local AI memory.');
  };

  const handleResetMemory = () => {
    setAiMemory(resetLocalAiMemory());
    notify('Local AI memory cleared.');
  };

  const handleSyncAllCloud = async () => {
    if (!user) {
      notify('Sign in first to sync with Cloud SQL.');
      return;
    }
    try {
      for (const proj of projects) {
        await syncSingleToCloud(proj);
      }
      const res = await authFetch('/api/projects');
      if (!res.ok) throw new Error('Sync failed');
      const data = (await res.json()) as {
        projects: Array<{
          localId: string;
          title: string;
          kind: ProjectKind;
          prompt: string;
          summary: string;
          engine: EngineMode;
          payload: ProjectPayload;
          driveFileId?: string | null;
          createdAt: string;
          updatedAt: string;
        }>;
      };
      const merged = new Map<string, StudioProject>();
      for (const p of projects) merged.set(p.localId, p);
      for (const row of data.projects) {
        const local: StudioProject = {
          localId: row.localId,
          title: row.title,
          kind: row.kind,
          prompt: row.prompt,
          summary: row.summary,
          engine: row.engine,
          payload: row.payload,
          driveFileId: row.driveFileId ?? null,
          syncedAt: Date.now(),
          createdAt: new Date(row.createdAt).getTime(),
          updatedAt: new Date(row.updatedAt).getTime(),
        };
        await saveLocalProject(local);
        merged.set(local.localId, local);
      }
      setProjects(Array.from(merged.values()).sort((a, b) => b.updatedAt - a.updatedAt));
      notify('Synced with Cloud SQL.');
    } catch {
      notify('Could not sync right now.');
    }
  };

  const handleDeleteProject = async (project: StudioProject) => {
    await removeLocalProject(project.localId);
    setProjects((prev) => prev.filter((p) => p.localId !== project.localId));
    if (active?.localId === project.localId) setActive(null);
    if (user && isOnline) {
      try {
        await authFetch(`/api/projects/${encodeURIComponent(project.localId)}`, { method: 'DELETE' });
      } catch {
        // Already removed locally
      }
    }
    notify('Project deleted.');
  };

  const executeDriveUpload = async (project: StudioProject) => {
    if (!user) {
      setMenuOpen(true);
      notify('Sign in with Google to save to Drive.');
      return;
    }
    try {
      let content = JSON.stringify(project, null, 2);
      let mimeType = 'application/json';
      let ext = 'json';
      if (project.kind === 'web') {
        content = buildWebsiteHtml(project.payload as WebSpec);
        mimeType = 'text/html';
        ext = 'html';
      } else if (project.kind === 'svg') {
        content = buildLayeredSvgMarkup(project.payload as SvgSpec);
        mimeType = 'image/svg+xml';
        ext = 'svg';
      }
      const saved = await saveProjectToDrive(
        project,
        content,
        mimeType,
        `karsa-${slugify(project.title)}.${ext}`,
      );
      const updated = { ...project, driveFileId: saved.id, updatedAt: Date.now() };
      await persistProject(updated);
      if (active?.localId === updated.localId) setActive(updated);
      notify('Saved to Google Drive.');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Drive save failed.');
    }
  };

  const requestDriveSave = async (project: StudioProject) => {
    if (project.driveFileId) {
      setDriveOverwriteProject(project);
      return;
    }
    await executeDriveUpload(project);
  };

  const handleSignIn = async () => {
    try {
      const result = await signInWithGoogle();
      setUser(result.user);
      setMenuOpen(false);
      notify(`Signed in as ${result.user.email || 'Google user'}.`);
    } catch {
      notify('Sign-in was cancelled or blocked.');
    }
  };

  const handleTogglePack = async (spec: QuantizedModelSpec) => {
    const isCached = cachedPackIds.includes(spec.id);
    const next = isCached
      ? await removeModelPackManifest(spec.id)
      : await cacheModelPackManifest(spec);
    setCachedPackIds(next);
    const est = await estimateBrowserStorage();
    if (est) setStorageEst(est);
    notify(isCached ? `Cleared ${spec.label}.` : `Cached ${spec.label}.`);
  };

  const handleExportJson = () => {
    if (!active) return;
    downloadTextFile(`${slugify(active.title)}.json`, JSON.stringify(active, null, 2), 'application/json');
  };

  const ActiveKindItem = KIND_ITEMS.find((item) => item.id === kind) ?? KIND_ITEMS[0];
  const ActiveKindIcon = ActiveKindItem.icon;

  return (
    <div className="flex min-h-screen flex-col bg-[#FAFAFA] text-[#111827] dark:bg-[#0E1114] dark:text-[#F3F4F6]">
      {/* Minimal 3-Zone Top Header (56px) */}
      <header className="sticky top-0 z-30 flex h-14 items-center justify-between gap-8 border-b border-neutral-200 bg-[#FAFAFA] px-4 sm:px-6 dark:border-neutral-800 dark:bg-[#0E1114]">
        <button
          type="button"
          onClick={() => {
            setTab('studio');
            setActive(null);
          }}
          className="text-lg font-bold tracking-tight whitespace-nowrap shrink-0"
        >
          Karsa
        </button>

        <nav className="hidden items-center gap-6 text-sm font-medium md:flex" aria-label="Primary navigation">
          {([
            ['studio', 'Studio'],
            ['library', 'Library'],
            ['chat', 'Chat'],
          ] as Array<[NavTab, string]>).map(([id, label]) => (
            <button
              key={id}
              type="button"
              onClick={() => setTab(id)}
              className={`whitespace-nowrap shrink-0 transition-colors ${
                tab === id
                  ? 'text-neutral-900 dark:text-white underline underline-offset-8 decoration-2 decoration-blue-700 dark:decoration-blue-400'
                  : 'text-neutral-500 hover:text-neutral-900 dark:text-neutral-400 dark:hover:text-white'
              }`}
            >
              {label}
            </button>
          ))}
        </nav>

        <div className="flex items-center shrink-0">
          <button
            type="button"
            aria-label="Open studio preferences"
            onClick={() => setMenuOpen((o) => !o)}
            className="min-h-[40px] rounded-lg border border-neutral-200 px-3 text-xs font-medium text-neutral-700 hover:bg-neutral-100 dark:border-neutral-700 dark:text-neutral-200 dark:hover:bg-neutral-800 flex items-center gap-1.5 whitespace-nowrap shrink-0"
          >
            <SlidersHorizontal className="h-3.5 w-3.5" />
            <span>{user ? (user.displayName?.split(' ')[0] || 'Account') : 'Menu'}</span>
          </button>
        </div>
      </header>

      {/* Main Content */}
      <main className="mx-auto w-full max-w-6xl flex-1 px-4 pt-6 pb-24 sm:px-6 md:pb-12">
        {tab === 'studio' && !active && (
          <section className="mx-auto flex max-w-2xl flex-col items-center pt-10 text-center sm:pt-20">
            <h1 className="max-w-lg text-[clamp(2rem,4.8vw,3.3rem)] font-bold leading-[1.08] tracking-tight text-balance">
              Create anything from one prompt.
            </h1>

            <div className="mt-8 w-full rounded-2xl border border-neutral-200 bg-white p-3 text-left shadow-sm dark:border-neutral-800 dark:bg-[#161B20]">
              <textarea
                rows={3}
                aria-label="Prompt input"
                placeholder="Describe a website, layered graphic, 3D scene, video clip, audio loop, or game..."
                value={prompt}
                onChange={(e) => setPrompt(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && !e.shiftKey) {
                    e.preventDefault();
                    void handleGenerate();
                  }
                }}
                className="w-full resize-none bg-transparent p-2 text-base outline-none placeholder:text-neutral-400"
              />
              <div className="mt-2 flex items-center justify-between gap-2 border-t border-neutral-100 pt-2.5 dark:border-neutral-800">
                <button
                  type="button"
                  aria-expanded={formatMenuOpen}
                  aria-label="Choose output format"
                  onClick={() => setFormatMenuOpen((o) => !o)}
                  className="min-h-[44px] rounded-xl px-2.5 text-sm font-medium text-neutral-700 hover:bg-neutral-100 sm:hidden dark:text-neutral-200 dark:hover:bg-neutral-800 flex items-center gap-1.5"
                >
                  <ActiveKindIcon className="h-4 w-4" />
                  <span>{ActiveKindItem.label}</span>
                  <ChevronDown className={`h-3.5 w-3.5 text-neutral-400 transition-transform ${formatMenuOpen ? 'rotate-180' : ''}`} />
                </button>
                <span className="hidden px-2 text-xs text-neutral-500 sm:inline">
                  {engine === 'local' || !isOnline ? 'Local Offline' : 'Cloud Gemini'}
                </span>
                <button
                  type="button"
                  disabled={generating || !prompt.trim()}
                  onClick={() => void handleGenerate()}
                  className="min-h-[44px] rounded-xl bg-blue-700 px-5 text-sm font-semibold text-white hover:bg-blue-800 disabled:opacity-45 dark:bg-blue-600 dark:hover:bg-blue-500 flex items-center gap-1.5 whitespace-nowrap shrink-0"
                >
                  <ArrowUp className="h-4 w-4" />
                  {generating ? 'Creating...' : 'Create'}
                </button>
              </div>
            </div>

            {formatMenuOpen && (
              <div
                className="mt-2 grid w-full grid-cols-2 gap-1.5 rounded-2xl border border-neutral-200 bg-white p-2 shadow-sm sm:hidden dark:border-neutral-800 dark:bg-[#161B20]"
                role="tablist"
                aria-label="Mobile output format"
              >
                {KIND_ITEMS.map(({ id, label, icon: Icon }) => (
                  <button
                    key={id}
                    type="button"
                    role="tab"
                    aria-selected={kind === id}
                    onClick={() => {
                      setKind(id);
                      setFormatMenuOpen(false);
                    }}
                    className={`min-h-[44px] rounded-xl px-3 text-sm font-medium transition-colors flex items-center gap-2 ${
                      kind === id
                        ? 'bg-neutral-900 text-white dark:bg-neutral-100 dark:text-neutral-900'
                        : 'text-neutral-700 hover:bg-neutral-100 dark:text-neutral-300 dark:hover:bg-neutral-800'
                    }`}
                  >
                    <Icon className="h-4 w-4 shrink-0" />
                    {label}
                  </button>
                ))}
              </div>
            )}

            <div className="mt-5 hidden w-full flex-wrap items-center justify-center gap-1.5 sm:flex" role="tablist" aria-label="Output format">
              {KIND_ITEMS.map(({ id, label, icon: Icon }) => (
                <button
                  key={id}
                  type="button"
                  role="tab"
                  aria-selected={kind === id}
                  onClick={() => setKind(id)}
                  className={`min-h-[40px] rounded-lg px-3 text-sm font-medium transition-colors flex items-center gap-1.5 whitespace-nowrap shrink-0 ${
                    kind === id
                      ? 'bg-neutral-900 text-white dark:bg-neutral-100 dark:text-neutral-900'
                      : 'text-neutral-600 hover:bg-neutral-200/60 dark:text-neutral-400 dark:hover:bg-neutral-800'
                  }`}
                >
                  <Icon className="h-4 w-4" />
                  {label}
                </button>
              ))}
            </div>

            <div className="mt-7 flex flex-wrap items-center justify-center gap-x-5 gap-y-2 text-sm text-neutral-500">
              {STARTERS.map((s) => (
                <button
                  key={s.label}
                  type="button"
                  onClick={() => {
                    setPrompt(s.prompt);
                    setKind(s.kind);
                    void handleGenerate(s.prompt, s.kind);
                  }}
                  className="hover:text-neutral-900 hover:underline underline-offset-4 dark:hover:text-neutral-100"
                >
                  {s.label}
                </button>
              ))}
            </div>
          </section>
        )}

        {tab === 'studio' && active && (
          <section className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-neutral-200 pb-3 dark:border-neutral-800">
              <div className="flex min-w-0 items-center gap-2">
                <button
                  type="button"
                  aria-label="Back to prompt screen"
                  onClick={() => setActive(null)}
                  className="min-h-[40px] min-w-[40px] rounded-lg border border-neutral-200 flex items-center justify-center hover:bg-neutral-100 dark:border-neutral-700 dark:hover:bg-neutral-800 shrink-0"
                >
                  <ArrowLeft className="h-4 w-4" />
                </button>
                <div className="min-w-0">
                  <h1 className="truncate text-base font-semibold sm:text-lg">{active.title}</h1>
                  <p className="text-xs text-neutral-500">
                    {active.kind === 'svg' ? 'SVG' : active.kind === '3d' ? '3D' : active.kind.charAt(0).toUpperCase() + active.kind.slice(1)} · {active.engine === 'local' ? 'Offline' : 'Gemini'}
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  disabled={generating}
                  aria-label="Generate new variation"
                  title="New variation"
                  onClick={() => void handleGenerate(active.prompt, active.kind)}
                  className="min-h-[40px] rounded-lg border border-neutral-200 px-2.5 text-xs font-medium hover:bg-neutral-100 disabled:opacity-45 dark:border-neutral-700 dark:hover:bg-neutral-800 flex items-center gap-1 whitespace-nowrap shrink-0"
                >
                  <Shuffle className="h-3.5 w-3.5" />
                  <span className="hidden sm:inline">Vary</span>
                </button>
                <button
                  type="button"
                  aria-label="Like this result"
                  onClick={() => handleRateActive(1)}
                  className={`min-h-[40px] min-w-[36px] rounded-lg border flex items-center justify-center shrink-0 ${
                    active.userRating === 1
                      ? 'border-emerald-600 bg-emerald-50 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-400'
                      : 'border-neutral-200 hover:bg-neutral-100 dark:border-neutral-700 dark:hover:bg-neutral-800'
                  }`}
                >
                  <ThumbsUp className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  aria-label="Dislike this result"
                  onClick={() => handleRateActive(-1)}
                  className={`min-h-[40px] min-w-[36px] rounded-lg border flex items-center justify-center shrink-0 ${
                    active.userRating === -1
                      ? 'border-amber-600 bg-amber-50 text-amber-700 dark:bg-amber-950/40 dark:text-amber-400'
                      : 'border-neutral-200 hover:bg-neutral-100 dark:border-neutral-700 dark:hover:bg-neutral-800'
                  }`}
                >
                  <ThumbsDown className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => void requestDriveSave(active)}
                  className="min-h-[40px] rounded-lg border border-neutral-200 px-2.5 text-xs font-medium hover:bg-neutral-100 dark:border-neutral-700 dark:hover:bg-neutral-800 flex items-center gap-1 whitespace-nowrap shrink-0"
                >
                  <HardDrive className="h-3.5 w-3.5" />
                  <span className="hidden sm:inline">Drive</span>
                </button>
                <button
                  type="button"
                  onClick={handleExportJson}
                  className="min-h-[40px] rounded-lg border border-neutral-200 px-2.5 text-xs font-medium hover:bg-neutral-100 dark:border-neutral-700 dark:hover:bg-neutral-800 flex items-center gap-1 whitespace-nowrap shrink-0"
                >
                  <Download className="h-3.5 w-3.5" />
                  <span className="hidden sm:inline">JSON</span>
                </button>
              </div>
            </div>

            {active.kind === 'web' && (
              <WebStudio spec={active.payload as WebSpec} onChange={handleUpdatePayload} />
            )}
            {active.kind === 'svg' && (
              <SvgStudio spec={active.payload as SvgSpec} onChange={handleUpdatePayload} limits={runtimeLimits} />
            )}
            {active.kind === '3d' && (
              <Scene3DStudio spec={active.payload as Scene3DSpec} onChange={handleUpdatePayload} limits={runtimeLimits} />
            )}
            {active.kind === 'video' && (
              <VideoStudio spec={active.payload as VideoSpec} onChange={handleUpdatePayload} limits={runtimeLimits} />
            )}
            {active.kind === 'audio' && (
              <AudioStudio spec={active.payload as AudioSpec} onChange={handleUpdatePayload} online={isOnline} />
            )}
            {active.kind === 'game' && (
              <GameStudio spec={active.payload as GameSpec} onChange={handleUpdatePayload} limits={runtimeLimits} />
            )}
            {active.kind === 'research' && (
              <ResearchStudio spec={active.payload as ResearchSpec} onChange={handleUpdatePayload} />
            )}
          </section>
        )}

        {tab === 'library' && (
          <LibraryView
            projects={projects}
            signedIn={Boolean(user)}
            online={isOnline}
            onOpen={(p) => {
              setActive(p);
              setKind(p.kind);
              setTab('studio');
            }}
            onDelete={handleDeleteProject}
            onSyncCloud={handleSyncAllCloud}
            onSaveDrive={requestDriveSave}
          />
        )}

        {tab === 'chat' && (
          <ChatView
            engine={engine}
            online={isOnline}
            memory={aiMemory}
            onTeachNote={handleTeachNote}
            onGenerateFromChat={(text, k) => {
              void handleGenerate(text, k);
            }}
          />
        )}
      </main>

      {/* Mobile Bottom Thumb-Zone Navigation (56px, md:hidden) */}
      <nav
        className="pb-safe fixed bottom-0 left-0 right-0 z-30 grid h-14 grid-cols-3 border-t border-neutral-200 bg-[#FAFAFA] md:hidden dark:border-neutral-800 dark:bg-[#0E1114]"
        aria-label="Mobile navigation"
      >
        {([
          ['studio', 'Studio', Globe],
          ['library', 'Library', Folder],
          ['chat', 'Chat', MessageSquare],
        ] as Array<[NavTab, string, typeof Globe]>).map(([id, label, Icon]) => (
          <button
            key={id}
            type="button"
            onClick={() => setTab(id)}
            className={`flex min-h-[44px] flex-col items-center justify-center gap-0.5 text-[11px] font-medium ${
              tab === id ? 'text-blue-700 dark:text-blue-400' : 'text-neutral-500 dark:text-neutral-400'
            }`}
          >
            <Icon className="h-5 w-5" />
            <span>{label}</span>
          </button>
        ))}
      </nav>

      {/* Minimal Collapsible Preferences & Offline AI Drawer */}
      {menuOpen && (
        <PreferencesDrawer
          engine={engine}
          onEngineChange={setEngine}
          perfProfile={perfProfile}
          onPerfProfileChange={setPerfProfile}
          deviceProfile={deviceProfile}
          limits={runtimeLimits}
          cachedPackIds={cachedPackIds}
          storage={storageEst}
          onTogglePack={handleTogglePack}
          dark={dark}
          onToggleTheme={() => setDark((d) => !d)}
          isInstalled={isInstalled}
          isInstallable={isInstallable}
          isIOS={isIOS}
          onInstallPwa={async () => {
            await install();
          }}
          onOpenIOSGuide={() => setShowIOSGuide(true)}
          user={user}
          onSignIn={handleSignIn}
          onSignOut={async () => {
            await logOut();
            setMenuOpen(false);
            notify('Signed out.');
          }}
          memory={aiMemory}
          onTeachNote={handleTeachNote}
          onResetMemory={handleResetMemory}
          onClose={() => setMenuOpen(false)}
        />
      )}

      {/* Confirmation dialog before overwriting existing Google Drive file */}
      {driveOverwriteProject && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4" role="dialog" aria-modal="true">
          <div className="w-full max-w-sm rounded-xl bg-white p-5 shadow-lg dark:bg-[#161B20]">
            <h3 className="text-base font-semibold">Update Google Drive file?</h3>
            <p className="mt-1.5 text-sm text-neutral-600 dark:text-neutral-300">
              Overwrite the existing Drive copy of &ldquo;{driveOverwriteProject.title}&rdquo;?
            </p>
            <div className="mt-4 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setDriveOverwriteProject(null)}
                className="min-h-[40px] rounded-lg border border-neutral-200 px-4 text-sm font-medium dark:border-neutral-700"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={async () => {
                  const target = driveOverwriteProject;
                  setDriveOverwriteProject(null);
                  await executeDriveUpload(target);
                }}
                className="min-h-[40px] rounded-lg bg-blue-700 px-4 text-sm font-medium text-white hover:bg-blue-800"
              >
                Update
              </button>
            </div>
          </div>
        </div>
      )}

      {showIOSGuide && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4" role="dialog" aria-modal="true">
          <div className="w-full max-w-sm rounded-xl bg-white p-5 shadow-lg dark:bg-[#161B20]">
            <h3 className="text-base font-semibold">Install on iPhone or iPad</h3>
            <p className="mt-2 text-sm text-neutral-600 dark:text-neutral-300">
              Tap the Share button in Safari, then select Add to Home Screen for full offline access.
            </p>
            <button
              type="button"
              onClick={() => setShowIOSGuide(false)}
              className="mt-4 min-h-[42px] w-full rounded-lg bg-neutral-900 text-sm font-medium text-white dark:bg-neutral-100 dark:text-neutral-900"
            >
              Close
            </button>
          </div>
        </div>
      )}

      {toast && (
        <div
          role="status"
          className="fixed bottom-18 left-1/2 z-40 max-w-[90vw] -translate-x-1/2 truncate whitespace-nowrap rounded-lg bg-neutral-900 px-4 py-2 text-xs font-medium text-white shadow-md md:bottom-6 dark:bg-neutral-100 dark:text-neutral-900"
        >
          {toast}
        </div>
      )}
    </div>
  );
}
