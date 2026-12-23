import { useMemo, useState } from 'react';
import { Code2, Copy, Check, Download, Monitor, Smartphone, Eye, Upload, FolderArchive } from 'lucide-react';
import { buildWebsiteHtml } from '../engines/localGenerators';
import type { WebSpec } from '../types/studio';
import { downloadBlob, downloadTextFile, slugify } from '../utils/download';
import { exportWebProjectZip, getWebZipFilename, importWebProjectFile } from '../utils/webZip';

interface WebStudioProps {
  spec: WebSpec;
  onChange: (next: WebSpec) => void;
}

export function WebStudio({ spec, onChange }: WebStudioProps) {
  const [pane, setPane] = useState<'preview' | 'edit' | 'code'>('preview');
  const [device, setDevice] = useState<'desktop' | 'mobile'>('desktop');
  const [copied, setCopied] = useState(false);
  const [importedHtml, setImportedHtml] = useState<string | null>(null);
  const [fileNotice, setFileNotice] = useState('');

  const generatedHtml = useMemo(() => buildWebsiteHtml(spec), [spec]);
  const html = importedHtml ?? generatedHtml;

  const handleCopy = async () => {
    await navigator.clipboard.writeText(html);
    setCopied(true);
    setTimeout(() => setCopied(false), 1600);
  };

  const handleExportHtml = () => {
    downloadTextFile(`${slugify(spec.title)}.html`, html, 'text/html;charset=utf-8');
  };

  const handleExportZip = async () => {
    setFileNotice('Packing ZIP...');
    const blob = await exportWebProjectZip(spec);
    downloadBlob(getWebZipFilename(spec.title), blob);
    setFileNotice('Exported ZIP project.');
  };

  const handleUploadWebFile = async (file: File | null) => {
    if (!file) return;
    try {
      const result = await importWebProjectFile(file);
      setImportedHtml(result.specPatch?.features ? null : result.rawHtml);
      if (result.specPatch) {
        onChange({ ...spec, ...result.specPatch });
      }
      setPane('preview');
      setFileNotice(`Loaded ${file.name} (${result.fileCount} file${result.fileCount === 1 ? '' : 's'}).`);
    } catch (err) {
      setFileNotice(err instanceof Error ? err.message : 'Could not read web archive.');
    }
  };

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-1 rounded-lg bg-neutral-100 p-1 dark:bg-neutral-800/80" role="tablist" aria-label="Website editor view">
          <button
            type="button"
            role="tab"
            aria-selected={pane === 'preview'}
            onClick={() => setPane('preview')}
            className={`min-h-[36px] rounded-md px-3 text-sm font-medium transition-colors whitespace-nowrap shrink-0 flex items-center gap-1.5 ${
              pane === 'preview' ? 'bg-white text-neutral-900 shadow-sm dark:bg-neutral-900 dark:text-neutral-100' : 'text-neutral-600 hover:text-neutral-900 dark:text-neutral-400 dark:hover:text-neutral-100'
            }`}
          >
            <Eye className="h-4 w-4" /> Preview
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={pane === 'edit'}
            onClick={() => setPane('edit')}
            className={`min-h-[36px] rounded-md px-3 text-sm font-medium transition-colors whitespace-nowrap shrink-0 ${
              pane === 'edit' ? 'bg-white text-neutral-900 shadow-sm dark:bg-neutral-900 dark:text-neutral-100' : 'text-neutral-600 hover:text-neutral-900 dark:text-neutral-400 dark:hover:text-neutral-100'
            }`}
          >
            Edit
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={pane === 'code'}
            onClick={() => setPane('code')}
            className={`min-h-[36px] rounded-md px-3 text-sm font-medium transition-colors whitespace-nowrap shrink-0 flex items-center gap-1.5 ${
              pane === 'code' ? 'bg-white text-neutral-900 shadow-sm dark:bg-neutral-900 dark:text-neutral-100' : 'text-neutral-600 hover:text-neutral-900 dark:text-neutral-400 dark:hover:text-neutral-100'
            }`}
          >
            <Code2 className="h-4 w-4" /> HTML
          </button>
        </div>

        <div className="flex items-center gap-2">
          {pane === 'preview' && (
            <div className="hidden sm:flex items-center gap-1 rounded-lg bg-neutral-100 p-1 dark:bg-neutral-800/80">
              <button
                type="button"
                aria-label="Desktop preview"
                onClick={() => setDevice('desktop')}
                className={`min-h-[32px] min-w-[32px] rounded-md flex items-center justify-center transition-colors ${
                  device === 'desktop' ? 'bg-white text-neutral-900 shadow-sm dark:bg-neutral-900 dark:text-neutral-100' : 'text-neutral-500'
                }`}
              >
                <Monitor className="h-4 w-4" />
              </button>
              <button
                type="button"
                aria-label="Mobile preview"
                onClick={() => setDevice('mobile')}
                className={`min-h-[32px] min-w-[32px] rounded-md flex items-center justify-center transition-colors ${
                  device === 'mobile' ? 'bg-white text-neutral-900 shadow-sm dark:bg-neutral-900 dark:text-neutral-100' : 'text-neutral-500'
                }`}
              >
                <Smartphone className="h-4 w-4" />
              </button>
            </div>
          )}

          <label className="min-h-[40px] cursor-pointer rounded-lg border border-neutral-200 px-3 text-sm font-medium text-neutral-700 hover:bg-neutral-100 dark:border-neutral-700 dark:text-neutral-200 dark:hover:bg-neutral-800 flex items-center gap-1.5 whitespace-nowrap shrink-0">
            <Upload className="h-4 w-4" />
            <span className="hidden sm:inline">Upload</span>
            <input
              type="file"
              accept=".zip,.html,.htm,application/zip,text/html"
              className="hidden"
              aria-label="Upload web ZIP or HTML file"
              onChange={(e) => {
                void handleUploadWebFile(e.target.files?.[0] ?? null);
                e.currentTarget.value = '';
              }}
            />
          </label>
          <button
            type="button"
            onClick={handleCopy}
            className="min-h-[40px] rounded-lg border border-neutral-200 px-3 text-sm font-medium text-neutral-700 hover:bg-neutral-100 dark:border-neutral-700 dark:text-neutral-200 dark:hover:bg-neutral-800 flex items-center gap-1.5 whitespace-nowrap shrink-0"
          >
            {copied ? <Check className="h-4 w-4 text-emerald-600" /> : <Copy className="h-4 w-4" />}
            <span className="hidden sm:inline">{copied ? 'Copied' : 'Copy'}</span>
          </button>
          <button
            type="button"
            onClick={() => void handleExportZip()}
            className="min-h-[40px] rounded-lg border border-neutral-200 px-3 text-sm font-medium text-neutral-700 hover:bg-neutral-100 dark:border-neutral-700 dark:text-neutral-200 dark:hover:bg-neutral-800 flex items-center gap-1.5 whitespace-nowrap shrink-0"
          >
            <FolderArchive className="h-4 w-4" /> ZIP
          </button>
          <button
            type="button"
            onClick={handleExportHtml}
            className="min-h-[40px] rounded-lg bg-blue-700 px-3.5 text-sm font-medium text-white hover:bg-blue-800 dark:bg-blue-600 dark:hover:bg-blue-500 flex items-center gap-1.5 whitespace-nowrap shrink-0"
          >
            <Download className="h-4 w-4" /> HTML
          </button>
        </div>
      </div>
      {fileNotice && (
        <div className="flex items-center justify-between gap-2 text-xs text-neutral-600 dark:text-neutral-400">
          <span>{fileNotice}</span>
          {importedHtml && (
            <button
              type="button"
              onClick={() => {
                setImportedHtml(null);
                setFileNotice('');
              }}
              className="underline"
            >
              Reset to editor
            </button>
          )}
        </div>
      )}

      {pane === 'preview' && (
        <div className="flex justify-center rounded-xl border border-neutral-200 bg-neutral-100 p-2 sm:p-4 dark:border-neutral-800 dark:bg-neutral-900/60">
          <iframe
            title="Generated website preview"
            srcDoc={html}
            sandbox="allow-scripts"
            className={`h-[600px] rounded-lg border border-neutral-200 bg-white transition-all dark:border-neutral-700 ${
              device === 'mobile' ? 'w-[375px] max-w-full' : 'w-full'
            }`}
          />
        </div>
      )}

      {pane === 'edit' && (
        <div className="grid gap-6 rounded-xl border border-neutral-200 bg-white p-5 dark:border-neutral-800 dark:bg-[#161B20] md:grid-cols-2">
          <div className="space-y-4">
            <label className="block">
              <span className="text-xs font-medium text-neutral-600 dark:text-neutral-400">Site Title</span>
              <input
                type="text"
                value={spec.title}
                onChange={(e) => onChange({ ...spec, title: e.target.value })}
                className="mt-1 min-h-[44px] w-full rounded-lg border border-neutral-200 bg-transparent px-3 text-sm dark:border-neutral-700"
              />
            </label>
            <label className="block">
              <span className="text-xs font-medium text-neutral-600 dark:text-neutral-400">Tagline</span>
              <textarea
                rows={2}
                value={spec.tagline}
                onChange={(e) => onChange({ ...spec, tagline: e.target.value })}
                className="mt-1 w-full rounded-lg border border-neutral-200 bg-transparent p-3 text-sm dark:border-neutral-700"
              />
            </label>
            <label className="block">
              <span className="text-xs font-medium text-neutral-600 dark:text-neutral-400">Primary Button Label</span>
              <input
                type="text"
                value={spec.ctaLabel}
                onChange={(e) => onChange({ ...spec, ctaLabel: e.target.value })}
                className="mt-1 min-h-[44px] w-full rounded-lg border border-neutral-200 bg-transparent px-3 text-sm dark:border-neutral-700"
              />
            </label>
            <div className="grid grid-cols-3 gap-3">
              <label className="block">
                <span className="text-xs font-medium text-neutral-600 dark:text-neutral-400">Accent</span>
                <input
                  type="color"
                  aria-label="Accent color"
                  value={spec.accentHex}
                  onChange={(e) => onChange({ ...spec, accentHex: e.target.value })}
                  className="mt-1 h-11 w-full cursor-pointer rounded-lg border border-neutral-200 bg-transparent p-1 dark:border-neutral-700"
                />
              </label>
              <label className="block">
                <span className="text-xs font-medium text-neutral-600 dark:text-neutral-400">Canvas</span>
                <input
                  type="color"
                  aria-label="Canvas background color"
                  value={spec.bgHex}
                  onChange={(e) => onChange({ ...spec, bgHex: e.target.value })}
                  className="mt-1 h-11 w-full cursor-pointer rounded-lg border border-neutral-200 bg-transparent p-1 dark:border-neutral-700"
                />
              </label>
              <label className="block">
                <span className="text-xs font-medium text-neutral-600 dark:text-neutral-400">Text</span>
                <input
                  type="color"
                  aria-label="Text color"
                  value={spec.textHex}
                  onChange={(e) => onChange({ ...spec, textHex: e.target.value })}
                  className="mt-1 h-11 w-full cursor-pointer rounded-lg border border-neutral-200 bg-transparent p-1 dark:border-neutral-700"
                />
              </label>
            </div>
            <label className="flex min-h-[44px] items-center gap-3 text-sm">
              <input
                type="checkbox"
                checked={spec.includeAudioWidget}
                onChange={(e) => onChange({ ...spec, includeAudioWidget: e.target.checked })}
                className="h-4 w-4 accent-blue-700"
              />
              Include built-in audio preview button
            </label>
          </div>

          <div className="space-y-4">
            <p className="text-xs font-medium text-neutral-600 dark:text-neutral-400">Highlights</p>
            {spec.features.map((feat, idx) => (
              <div key={idx} className="space-y-2 border-b border-neutral-100 pb-4 last:border-b-0 dark:border-neutral-800">
                <input
                  type="text"
                  aria-label={`Feature ${idx + 1} title`}
                  value={feat.title}
                  onChange={(e) => {
                    const next = [...spec.features];
                    next[idx] = { ...feat, title: e.target.value };
                    onChange({ ...spec, features: next });
                  }}
                  className="min-h-[40px] w-full rounded-lg border border-neutral-200 bg-transparent px-3 text-sm font-medium dark:border-neutral-700"
                />
                <textarea
                  rows={2}
                  aria-label={`Feature ${idx + 1} description`}
                  value={feat.description}
                  onChange={(e) => {
                    const next = [...spec.features];
                    next[idx] = { ...feat, description: e.target.value };
                    onChange({ ...spec, features: next });
                  }}
                  className="w-full rounded-lg border border-neutral-200 bg-transparent px-3 py-2 text-sm dark:border-neutral-700"
                />
              </div>
            ))}
          </div>
        </div>
      )}

      {pane === 'code' && (
        <pre className="thin-scroll max-h-[520px] overflow-auto rounded-xl border border-neutral-200 bg-neutral-950 p-4 font-mono text-xs text-neutral-200 dark:border-neutral-800">
          {html}
        </pre>
      )}
    </div>
  );
}
