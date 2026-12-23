import { useMemo, useState } from 'react';
import { Cloud, FolderOpen, HardDrive, Search, SlidersHorizontal, Trash2 } from 'lucide-react';
import { rankSemanticMatches } from '../engines/semanticSearch';
import type { ProjectKind, StudioProject } from '../types/studio';

const FILTERS: Array<'all' | ProjectKind> = ['all', 'web', 'svg', '3d', 'video', 'audio', 'game', 'research'];

interface LibraryViewProps {
  projects: StudioProject[];
  signedIn: boolean;
  online: boolean;
  onOpen: (project: StudioProject) => void;
  onDelete: (project: StudioProject) => Promise<void>;
  onSyncCloud: () => Promise<void>;
  onSaveDrive: (project: StudioProject) => Promise<void>;
}

export function LibraryView({
  projects,
  signedIn,
  online,
  onOpen,
  onDelete,
  onSyncCloud,
  onSaveDrive,
}: LibraryViewProps) {
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<'all' | ProjectKind>('all');
  const [confirmDelete, setConfirmDelete] = useState<StudioProject | null>(null);
  const [semanticIds, setSemanticIds] = useState<string[] | null>(null);
  const [busyMsg, setBusyMsg] = useState('');
  const [filtersOpen, setFiltersOpen] = useState(false);

  const visibleProjects = useMemo(() => {
    const byKind = filter === 'all' ? projects : projects.filter((p) => p.kind === filter);
    if (!query.trim()) return byKind;
    if (semanticIds) {
      const order = new Map(semanticIds.map((id, i) => [id, i]));
      return [...byKind].sort((a, b) => (order.get(a.localId) ?? 999) - (order.get(b.localId) ?? 999));
    }
    const ranked = rankSemanticMatches(
      query,
      byKind.map((p) => ({ id: p.localId, text: `${p.title} ${p.kind} ${p.prompt} ${p.summary}` })),
    );
    const matching = new Set(ranked.filter((r) => r.score > 0).map((r) => r.id));
    return ranked
      .filter((r) => matching.has(r.id))
      .map((r) => byKind.find((p) => p.localId === r.id)!)
      .filter(Boolean);
  }, [projects, filter, query, semanticIds]);

  const handleSmartMatch = async () => {
    if (!query.trim() || projects.length === 0 || !online) {
      setSemanticIds(null);
      return;
    }
    setBusyMsg('Matching...');
    try {
      const res = await fetch('/api/ai/embed-search', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          query,
          items: projects.map((p) => ({ id: p.localId, text: `${p.title} ${p.prompt} ${p.summary}`.slice(0, 1000) })),
        }),
      });
      if (res.ok) {
        const data = (await res.json()) as { ranked: Array<{ id: string }> };
        setSemanticIds(data.ranked.map((r) => r.id));
        setBusyMsg('Smart match updated.');
      } else {
        setSemanticIds(null);
        setBusyMsg('Using offline search.');
      }
    } catch {
      setSemanticIds(null);
      setBusyMsg('Using offline search.');
    }
  };

  return (
    <div className="mx-auto max-w-5xl space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-xl font-semibold tracking-tight">Library</h2>
        <div className="flex items-center gap-2">
          {signedIn && online && (
            <button
              type="button"
              onClick={() => void onSyncCloud()}
              className="min-h-[40px] rounded-lg border border-neutral-200 px-3 text-sm font-medium hover:bg-neutral-100 dark:border-neutral-700 dark:hover:bg-neutral-800 flex items-center gap-1.5"
            >
              <Cloud className="h-4 w-4" /> Sync Cloud
            </button>
          )}
        </div>
      </div>

      <div className="flex flex-col gap-2 sm:flex-row">
        <div className="relative flex-1">
          <Search className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-neutral-400" />
          <input
            type="search"
            aria-label="Search projects"
            placeholder="Search projects..."
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setSemanticIds(null);
            }}
            onKeyDown={(e) => {
              if (e.key === 'Enter') void handleSmartMatch();
            }}
            className="min-h-[44px] w-full rounded-lg border border-neutral-200 bg-white pl-10 pr-3 text-sm dark:border-neutral-700 dark:bg-[#161B20]"
          />
        </div>
        <div className="flex gap-2">
          <button
            type="button"
            aria-expanded={filtersOpen}
            onClick={() => setFiltersOpen((o) => !o)}
            className="min-h-[44px] flex-1 rounded-lg border border-neutral-200 px-3 text-sm font-medium hover:bg-neutral-100 sm:hidden dark:border-neutral-700 dark:hover:bg-neutral-800 flex items-center justify-center gap-1.5"
          >
            <SlidersHorizontal className="h-4 w-4" />
            {filter === 'all' ? 'Filter' : filter === 'svg' ? 'SVG' : filter === '3d' ? '3D' : filter.charAt(0).toUpperCase() + filter.slice(1)}
          </button>
          <button
            type="button"
            onClick={() => void handleSmartMatch()}
            className="min-h-[44px] flex-1 rounded-lg border border-neutral-200 px-4 text-sm font-medium hover:bg-neutral-100 sm:flex-none dark:border-neutral-700 dark:hover:bg-neutral-800 whitespace-nowrap shrink-0"
          >
            Smart Match
          </button>
        </div>
      </div>

      <div
        className={`${filtersOpen ? 'flex' : 'hidden'} flex-wrap items-center gap-1 sm:flex`}
        role="tablist"
        aria-label="Filter by output type"
      >
        {FILTERS.map((kind) => (
          <button
            key={kind}
            type="button"
            role="tab"
            aria-selected={filter === kind}
            onClick={() => {
              setFilter(kind);
              setFiltersOpen(false);
            }}
            className={`min-h-[40px] rounded-md px-3 text-xs font-medium capitalize transition-colors whitespace-nowrap shrink-0 sm:min-h-[36px] ${
              filter === kind
                ? 'bg-neutral-900 text-white dark:bg-neutral-100 dark:text-neutral-900'
                : 'text-neutral-600 hover:bg-neutral-100 dark:text-neutral-400 dark:hover:bg-neutral-800'
            }`}
          >
            {kind === 'all' ? 'All' : kind === 'svg' ? 'SVG' : kind === '3d' ? '3D' : kind}
          </button>
        ))}
      </div>

      {busyMsg && <p className="text-xs text-neutral-500">{busyMsg}</p>}

      {visibleProjects.length === 0 ? (
        <div className="rounded-xl border border-dashed border-neutral-300 px-6 py-16 text-center text-sm text-neutral-500 dark:border-neutral-700">
          {projects.length === 0 ? 'No saved projects yet. Generate one from Studio.' : 'No matching projects found.'}
        </div>
      ) : (
        <div className="divide-y divide-neutral-200 rounded-xl border border-neutral-200 bg-white dark:divide-neutral-800 dark:border-neutral-800 dark:bg-[#161B20]">
          {visibleProjects.map((project) => (
            <div key={project.localId} className="flex flex-wrap items-center justify-between gap-3 px-4 py-3.5 sm:px-5">
              <button
                type="button"
                onClick={() => onOpen(project)}
                className="min-w-0 flex-1 text-left"
              >
                <div className="truncate text-sm font-semibold text-neutral-900 dark:text-neutral-100">{project.title}</div>
                <div className="mt-0.5 flex items-center gap-2 text-xs text-neutral-500">
                  <span>
                    {project.kind === 'svg' ? 'SVG' : project.kind === '3d' ? '3D' : project.kind.charAt(0).toUpperCase() + project.kind.slice(1)}
                  </span>
                  <span aria-hidden="true">·</span>
                  <span className="tabular-nums">{new Date(project.updatedAt).toLocaleDateString()}</span>
                  {project.syncedAt && (
                    <>
                      <span aria-hidden="true">·</span>
                      <span>Synced</span>
                    </>
                  )}
                </div>
              </button>

              <div className="flex items-center gap-1">
                <button
                  type="button"
                  aria-label={`Open ${project.title}`}
                  onClick={() => onOpen(project)}
                  className="min-h-[40px] rounded-lg px-3 text-xs font-medium text-blue-700 hover:bg-blue-50 dark:text-blue-400 dark:hover:bg-blue-950/40 flex items-center gap-1"
                >
                  <FolderOpen className="h-4 w-4" /> Open
                </button>
                <button
                  type="button"
                  aria-label={`Save ${project.title} to Drive`}
                  onClick={() => void onSaveDrive(project)}
                  className="min-h-[40px] min-w-[40px] rounded-lg flex items-center justify-center text-neutral-500 hover:bg-neutral-100 dark:hover:bg-neutral-800"
                >
                  <HardDrive className="h-4 w-4" />
                </button>
                <button
                  type="button"
                  aria-label={`Delete ${project.title}`}
                  onClick={() => setConfirmDelete(project)}
                  className="min-h-[40px] min-w-[40px] rounded-lg flex items-center justify-center text-neutral-500 hover:bg-red-50 hover:text-red-600 dark:hover:bg-red-950/40"
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      {confirmDelete && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4" role="dialog" aria-modal="true" aria-labelledby="delete-title">
          <div className="w-full max-w-sm rounded-xl bg-white p-5 shadow-lg dark:bg-[#161B20]">
            <h3 id="delete-title" className="text-base font-semibold">Delete project?</h3>
            <p className="mt-1.5 text-sm text-neutral-600 dark:text-neutral-300">
              Remove &ldquo;{confirmDelete.title}&rdquo; from this device{signedIn ? ' and cloud storage' : ''}? This cannot be undone.
            </p>
            <div className="mt-4 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setConfirmDelete(null)}
                className="min-h-[40px] rounded-lg border border-neutral-200 px-4 text-sm font-medium dark:border-neutral-700"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={async () => {
                  const target = confirmDelete;
                  setConfirmDelete(null);
                  await onDelete(target);
                }}
                className="min-h-[40px] rounded-lg bg-red-600 px-4 text-sm font-medium text-white hover:bg-red-700"
              >
                Delete
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
