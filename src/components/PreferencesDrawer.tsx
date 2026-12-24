import { useState } from 'react';
import type { User } from 'firebase/auth';
import { Check, Download, LogOut, Moon, Sun, Trash2, X } from 'lucide-react';
import {
  buildOfflineArchitectureBlueprint,
  computeSelfHealthScore,
  LOCAL_API_ENDPOINTS,
  LOCAL_MODEL_REGISTRY,
  type DeviceProfile,
  type PerformanceProfile,
  type QuantizedModelSpec,
  type RuntimeLimits,
} from '../engines/localAiRuntime';
import type { LocalAiMemoryState } from '../engines/localAiMemory';
import type { EngineMode } from '../types/studio';
import { downloadTextFile } from '../utils/download';
import type { StorageEstimateSummary } from '../utils/modelPackStore';

const PROFILES: Array<{ id: PerformanceProfile; label: string }> = [
  { id: 'auto', label: 'Auto' },
  { id: 'lite', label: 'Lite' },
  { id: 'balanced', label: 'Mid' },
  { id: 'full', label: 'Full' },
];

interface PreferencesDrawerProps {
  engine: EngineMode;
  onEngineChange: (next: EngineMode) => void;
  perfProfile: PerformanceProfile;
  onPerfProfileChange: (next: PerformanceProfile) => void;
  deviceProfile: DeviceProfile;
  limits: RuntimeLimits;
  cachedPackIds: string[];
  storage: StorageEstimateSummary | null;
  onTogglePack: (spec: QuantizedModelSpec) => Promise<void>;
  dark: boolean;
  onToggleTheme: () => void;
  isInstalled: boolean;
  isInstallable: boolean;
  isIOS: boolean;
  onInstallPwa: () => Promise<void>;
  onOpenIOSGuide: () => void;
  user: User | null;
  onSignIn: () => Promise<void>;
  onSignOut: () => Promise<void>;
  memory?: LocalAiMemoryState;
  onTeachNote?: (note: string) => void;
  onResetMemory?: () => void;
  onClose: () => void;
}

export function PreferencesDrawer({
  engine,
  onEngineChange,
  perfProfile,
  onPerfProfileChange,
  deviceProfile,
  limits,
  cachedPackIds,
  storage,
  onTogglePack,
  dark,
  onToggleTheme,
  isInstalled,
  isInstallable,
  isIOS,
  onInstallPwa,
  onOpenIOSGuide,
  user,
  onSignIn,
  onSignOut,
  memory,
  onTeachNote,
  onResetMemory,
  onClose,
}: PreferencesDrawerProps) {
  const [section, setSection] = useState<'general' | 'offline'>('general');
  const [noteInput, setNoteInput] = useState('');

  const handleExportBlueprint = () => {
    const bp = buildOfflineArchitectureBlueprint(deviceProfile, limits, cachedPackIds);
    downloadTextFile(
      'karsa-offline-ai-architecture.json',
      JSON.stringify(bp, null, 2),
      'application/json',
    );
  };

  const handleExportMemory = () => {
    if (!memory) return;
    downloadTextFile('karsa-local-ai-memory.json', JSON.stringify(memory, null, 2), 'application/json');
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-end bg-black/35 p-3 sm:p-5"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Preferences and offline AI"
        onClick={(e) => e.stopPropagation()}
        className="mt-12 flex max-h-[82vh] w-full max-w-sm flex-col overflow-hidden rounded-2xl border border-neutral-200 bg-white shadow-xl dark:border-neutral-800 dark:bg-[#161B20]"
      >
        <div className="flex items-center justify-between border-b border-neutral-100 px-5 py-3.5 dark:border-neutral-800">
          <div className="flex items-center gap-1 rounded-lg bg-neutral-100 p-1 dark:bg-neutral-800" role="tablist" aria-label="Menu section">
            <button
              type="button"
              role="tab"
              aria-selected={section === 'general'}
              onClick={() => setSection('general')}
              className={`min-h-[34px] rounded-md px-3 text-xs font-medium transition-colors ${
                section === 'general'
                  ? 'bg-white text-neutral-900 shadow-sm dark:bg-neutral-900 dark:text-white'
                  : 'text-neutral-500 hover:text-neutral-900 dark:hover:text-white'
              }`}
            >
              General
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={section === 'offline'}
              onClick={() => setSection('offline')}
              className={`min-h-[34px] rounded-md px-3 text-xs font-medium transition-colors ${
                section === 'offline'
                  ? 'bg-white text-neutral-900 shadow-sm dark:bg-neutral-900 dark:text-white'
                  : 'text-neutral-500 hover:text-neutral-900 dark:hover:text-white'
              }`}
            >
              Offline AI
            </button>
          </div>
          <button
            type="button"
            aria-label="Close preferences"
            onClick={onClose}
            className="min-h-[40px] min-w-[40px] rounded-lg flex items-center justify-center hover:bg-neutral-100 dark:hover:bg-neutral-800"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="thin-scroll flex-1 overflow-y-auto p-5">
          {section === 'general' ? (
            <div className="space-y-4">
              <div className="space-y-1.5">
                <span className="text-xs text-neutral-500">Generation Engine</span>
                <div className="grid grid-cols-2 gap-1 rounded-lg bg-neutral-100 p-1 dark:bg-neutral-800">
                  <button
                    type="button"
                    onClick={() => onEngineChange('local')}
                    className={`min-h-[38px] rounded-md text-xs font-medium ${
                      engine === 'local'
                        ? 'bg-white text-neutral-900 shadow-sm dark:bg-neutral-900 dark:text-white'
                        : 'text-neutral-500'
                    }`}
                  >
                    Local Offline
                  </button>
                  <button
                    type="button"
                    onClick={() => onEngineChange('gemini')}
                    className={`min-h-[38px] rounded-md text-xs font-medium ${
                      engine === 'gemini'
                        ? 'bg-white text-neutral-900 shadow-sm dark:bg-neutral-900 dark:text-white'
                        : 'text-neutral-500'
                    }`}
                  >
                    Cloud Gemini
                  </button>
                </div>
              </div>

              <div className="space-y-1.5">
                <div className="flex items-center justify-between text-xs text-neutral-500">
                  <span>Device Profile</span>
                  <span className="tabular-nums">{limits.maxRamBudgetMB} MB limit</span>
                </div>
                <div className="grid grid-cols-4 gap-1 rounded-lg bg-neutral-100 p-1 dark:bg-neutral-800">
                  {PROFILES.map((p) => (
                    <button
                      key={p.id}
                      type="button"
                      onClick={() => onPerfProfileChange(p.id)}
                      className={`min-h-[36px] rounded-md text-xs font-medium ${
                        perfProfile === p.id
                          ? 'bg-white text-neutral-900 shadow-sm dark:bg-neutral-900 dark:text-white'
                          : 'text-neutral-500'
                      }`}
                    >
                      {p.label}
                    </button>
                  ))}
                </div>
              </div>

              <button
                type="button"
                onClick={onToggleTheme}
                className="flex min-h-[44px] w-full items-center justify-between rounded-lg border border-neutral-200 px-3 text-sm font-medium hover:bg-neutral-50 dark:border-neutral-700 dark:hover:bg-neutral-800"
              >
                <span>Theme</span>
                <span className="flex items-center gap-1.5 text-xs text-neutral-500">
                  {dark ? <Moon className="h-4 w-4" /> : <Sun className="h-4 w-4" />}
                  {dark ? 'Dark' : 'Light'}
                </span>
              </button>

              {!isInstalled && isInstallable && (
                <button
                  type="button"
                  onClick={() => void onInstallPwa()}
                  className="min-h-[44px] w-full rounded-lg border border-neutral-200 px-3 text-sm font-medium hover:bg-neutral-50 dark:border-neutral-700 dark:hover:bg-neutral-800"
                >
                  Install Offline App
                </button>
              )}

              {!isInstalled && !isInstallable && isIOS && (
                <button
                  type="button"
                  onClick={onOpenIOSGuide}
                  className="min-h-[44px] w-full rounded-lg border border-neutral-200 px-3 text-sm font-medium hover:bg-neutral-50 dark:border-neutral-700 dark:hover:bg-neutral-800"
                >
                  Install on iPhone
                </button>
              )}

              <div className="border-t border-neutral-100 pt-3 dark:border-neutral-800">
                {user ? (
                  <div className="space-y-2">
                    <p className="truncate text-xs text-neutral-500">{user.email}</p>
                    <button
                      type="button"
                      onClick={() => void onSignOut()}
                      className="flex min-h-[44px] w-full items-center justify-center gap-2 rounded-lg border border-neutral-200 text-sm font-medium hover:bg-neutral-100 dark:border-neutral-700 dark:hover:bg-neutral-800"
                    >
                      <LogOut className="h-4 w-4" /> Sign out
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => void onSignIn()}
                    className="flex min-h-[44px] w-full items-center justify-center gap-2.5 rounded-lg border border-neutral-300 bg-white px-4 text-sm font-medium text-neutral-800 hover:bg-neutral-50 dark:border-neutral-600 dark:bg-neutral-900 dark:text-neutral-100"
                  >
                    <svg className="h-4 w-4 shrink-0" viewBox="0 0 48 48" aria-hidden="true">
                      <path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z" />
                      <path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z" />
                      <path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z" />
                      <path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z" />
                    </svg>
                    Sign in with Google
                  </button>
                )}
              </div>
            </div>
          ) : (
            <div className="space-y-4">
              <div className="flex items-center justify-between text-xs text-neutral-500 tabular-nums">
                <span>{limits.maxConcurrentModels}-slot LRU · {limits.maxRamBudgetMB} MB</span>
                <span>{storage ? `${storage.usedMB} MB used` : 'Local cache'}</span>
              </div>

              <div className="divide-y divide-neutral-100 rounded-xl border border-neutral-200 dark:divide-neutral-800 dark:border-neutral-800">
                {LOCAL_MODEL_REGISTRY.map((model) => {
                  const cached = cachedPackIds.includes(model.id);
                  const fits = model.ramMB <= limits.maxRamBudgetMB;
                  return (
                    <div key={model.id} className="flex items-center justify-between gap-3 px-3 py-2.5">
                      <div className="min-w-0">
                        <div className="truncate text-xs font-semibold text-neutral-900 dark:text-neutral-100">
                          {model.label}
                        </div>
                        <div className="mt-0.5 text-[11px] text-neutral-500 tabular-nums">
                          {model.quantization} · {model.ramMB} MB RAM
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => void onTogglePack(model)}
                        disabled={!fits && !cached}
                        aria-label={`${cached ? 'Remove' : 'Cache'} ${model.label}`}
                        className={`min-h-[36px] min-w-[72px] rounded-lg px-2.5 text-xs font-medium flex items-center justify-center gap-1 shrink-0 disabled:opacity-40 ${
                          cached
                            ? 'border border-neutral-200 text-neutral-600 hover:bg-red-50 hover:text-red-600 dark:border-neutral-700 dark:text-neutral-300 dark:hover:bg-red-950/30'
                            : 'bg-neutral-900 text-white hover:bg-neutral-800 dark:bg-neutral-100 dark:text-neutral-900'
                        }`}
                      >
                        {cached ? (
                          <>
                            <Trash2 className="h-3 w-3" /> Clear
                          </>
                        ) : (
                          <>
                            <Check className="h-3 w-3" /> {fits ? 'Cache' : 'Too large'}
                          </>
                        )}
                      </button>
                    </div>
                  );
                })}
              </div>

              {memory && (() => {
                const health = computeSelfHealthScore(
                  {
                    totalGenerations: memory.totalGenerations,
                    repairCount: memory.repairCount,
                    taughtCount: memory.taughtKnowledge.length,
                    positiveRatings: Object.values(memory.paletteWeights).filter((v) => v > 0).length,
                    negativeRatings: Object.values(memory.paletteWeights).filter((v) => v < 0).length,
                    cachedPacks: cachedPackIds.length,
                  },
                  limits,
                );
                return (
                <div className="space-y-2.5 rounded-xl border border-neutral-200 p-3 dark:border-neutral-800">
                  <div className="flex items-center justify-between text-xs font-semibold">
                    <span>AI Memory &amp; Learning</span>
                    <span className="font-normal text-neutral-500 tabular-nums">
                      {memory.totalGenerations} gen · {memory.taughtKnowledge.length} notes
                    </span>
                  </div>
                  <div className="flex items-center justify-between rounded-lg bg-neutral-50 px-2.5 py-1.5 text-[11px] text-neutral-600 tabular-nums dark:bg-neutral-900 dark:text-neutral-300">
                    <span>Router: {health.summary}</span>
                    <span className="uppercase font-semibold">{health.status}</span>
                  </div>
                  <div className="truncate font-mono text-[10px] text-neutral-400">
                    {LOCAL_API_ENDPOINTS.chatCompletions} · {LOCAL_API_ENDPOINTS.imageGenerations} · {LOCAL_API_ENDPOINTS.audioSpeech}
                  </div>
                  <div className="flex gap-1.5">
                    <input
                      type="text"
                      aria-label="Teach local AI a rule"
                      placeholder="Teach preference (e.g. dark cyberpunk)"
                      value={noteInput}
                      onChange={(e) => setNoteInput(e.target.value)}
                      className="min-h-[36px] flex-1 rounded-lg border border-neutral-200 bg-transparent px-2.5 text-xs dark:border-neutral-700"
                    />
                    <button
                      type="button"
                      disabled={!noteInput.trim()}
                      onClick={() => {
                        if (noteInput.trim() && onTeachNote) {
                          onTeachNote(noteInput.trim());
                          setNoteInput('');
                        }
                      }}
                      className="min-h-[36px] rounded-lg bg-blue-700 px-3 text-xs font-medium text-white disabled:opacity-40"
                    >
                      Save
                    </button>
                  </div>
                  <div className="grid grid-cols-2 gap-1.5">
                    <button
                      type="button"
                      onClick={handleExportMemory}
                      className="min-h-[34px] rounded-lg border border-neutral-200 text-[11px] font-medium hover:bg-neutral-50 dark:border-neutral-700 dark:hover:bg-neutral-800"
                    >
                      Export Memory
                    </button>
                    <button
                      type="button"
                      onClick={() => onResetMemory?.()}
                      className="min-h-[34px] rounded-lg border border-neutral-200 text-[11px] font-medium text-red-600 hover:bg-red-50 dark:border-neutral-700 dark:hover:bg-red-950/30"
                    >
                      Reset Memory
                    </button>
                  </div>
                </div>
                );
              })()}

              <button
                type="button"
                onClick={handleExportBlueprint}
                className="flex min-h-[44px] w-full items-center justify-center gap-2 rounded-lg border border-neutral-200 text-xs font-medium hover:bg-neutral-50 dark:border-neutral-700 dark:hover:bg-neutral-800"
              >
                <Download className="h-4 w-4" /> Export Architecture JSON
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
