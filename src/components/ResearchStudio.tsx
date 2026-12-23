import { Download, ExternalLink } from 'lucide-react';
import type { ResearchSpec } from '../types/studio';
import { downloadTextFile, slugify } from '../utils/download';

interface ResearchStudioProps {
  spec: ResearchSpec;
  onChange: (next: ResearchSpec) => void;
}

export function ResearchStudio({ spec, onChange }: ResearchStudioProps) {
  const handleExport = () => {
    const md = [
      `# ${spec.query}`,
      '',
      spec.summary,
      '',
      ...spec.sections.flatMap((s) => [`## ${s.heading}`, '', ...s.bullets.map((b) => `- ${b}`), '']),
      ...(spec.sources.length ? ['## Sources', '', ...spec.sources.map((src) => `- [${src.title}](${src.url})`)] : []),
    ].join('\n');
    downloadTextFile(`${slugify(spec.query)}.md`, md, 'text/markdown;charset=utf-8');
  };

  return (
    <div className="space-y-5 rounded-xl border border-neutral-200 bg-white p-5 sm:p-7 dark:border-neutral-800 dark:bg-[#161B20]">
      <div className="flex flex-wrap items-start justify-between gap-3 border-b border-neutral-100 pb-4 dark:border-neutral-800">
        <div>
          <h2 className="text-xl font-semibold tracking-tight">{spec.query}</h2>
          <p className="mt-1.5 max-w-2xl text-sm text-neutral-600 dark:text-neutral-300">{spec.summary}</p>
        </div>
        <button
          type="button"
          onClick={handleExport}
          className="min-h-[40px] rounded-lg border border-neutral-200 px-3.5 text-sm font-medium hover:bg-neutral-100 dark:border-neutral-700 dark:hover:bg-neutral-800 flex items-center gap-1.5 shrink-0"
        >
          <Download className="h-4 w-4" /> Export MD
        </button>
      </div>

      <div className="grid gap-6 md:grid-cols-2">
        {spec.sections.map((section, i) => (
          <section key={i} className="space-y-2.5">
            <h3 className="text-sm font-semibold text-neutral-900 dark:text-neutral-100">
              {i + 1}. {section.heading}
            </h3>
            <ul className="space-y-2 text-sm text-neutral-600 dark:text-neutral-300">
              {section.bullets.map((bullet, j) => (
                <li key={j} className="leading-relaxed">
                  {bullet}
                </li>
              ))}
            </ul>
          </section>
        ))}
      </div>

      <label className="block border-t border-neutral-100 pt-4 dark:border-neutral-800">
        <span className="text-xs font-medium text-neutral-500">Notes</span>
        <textarea
          rows={2}
          value={spec.summary}
          onChange={(e) => onChange({ ...spec, summary: e.target.value })}
          className="mt-1.5 w-full rounded-lg border border-neutral-200 bg-transparent p-3 text-sm dark:border-neutral-700"
        />
      </label>

      {spec.sources.length > 0 && (
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2 border-t border-neutral-100 pt-4 text-xs text-neutral-500 dark:border-neutral-800">
          {spec.sources.map((src, i) => (
            src.url.startsWith('http') ? (
              <a
                key={i}
                href={src.url}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1 text-blue-700 hover:underline dark:text-blue-400"
              >
                {src.title} <ExternalLink className="h-3 w-3" />
              </a>
            ) : (
              <span key={i}>{src.title}</span>
            )
          ))}
        </div>
      )}
    </div>
  );
}
