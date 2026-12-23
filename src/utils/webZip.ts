import JSZip from 'jszip';
import { buildWebsiteHtml } from '../engines/localGenerators';
import type { WebSpec } from '../types/studio';
import { slugify } from './download';

export async function exportWebProjectZip(spec: WebSpec): Promise<Blob> {
  const zip = new JSZip();
  const fullHtml = buildWebsiteHtml(spec);

  const styleMatch = fullHtml.match(/<style>([\s\S]*?)<\/style>/i);
  const cssContent = styleMatch ? styleMatch[1].trim() : '';

  const manifest = {
    name: spec.title,
    short_name: spec.title.slice(0, 12),
    description: spec.tagline,
    display: 'standalone',
    theme_color: spec.accentHex,
    background_color: spec.bgHex,
    start_url: './index.html',
  };

  const appJs = `document.addEventListener('DOMContentLoaded', () => {
  const toneBtn = document.getElementById('toneBtn');
  if (toneBtn) {
    toneBtn.setAttribute('aria-label', 'Preview generated chime');
  }
});
`;

  const readme = `# ${spec.title}

${spec.tagline}

Generated locally by Karsa Studio.

## Files
- \`index.html\` — Self-contained page ready to host anywhere
- \`styles.css\` — Extracted stylesheet
- \`app.js\` — Progressive enhancement script
- \`manifest.webmanifest\` — Installable web app metadata
- \`project.json\` — Editable Karsa Studio spec
`;

  zip.file('index.html', fullHtml);
  zip.file('styles.css', cssContent);
  zip.file('app.js', appJs);
  zip.file('manifest.webmanifest', JSON.stringify(manifest, null, 2));
  zip.file('project.json', JSON.stringify(spec, null, 2));
  zip.file('README.md', readme);

  return zip.generateAsync({ type: 'blob', compression: 'DEFLATE' });
}

export function getWebZipFilename(title: string): string {
  return `${slugify(title)}-web-project.zip`;
}

export interface ImportedWebResult {
  rawHtml: string;
  specPatch?: Partial<WebSpec>;
  fileCount: number;
}

export async function importWebProjectFile(file: File): Promise<ImportedWebResult> {
  const lower = file.name.toLowerCase();
  if (lower.endsWith('.html') || lower.endsWith('.htm')) {
    const rawHtml = await file.text();
    const titleMatch = rawHtml.match(/<title>([^<]+)<\/title>/i);
    return {
      rawHtml,
      specPatch: titleMatch ? { title: titleMatch[1].trim() } : undefined,
      fileCount: 1,
    };
  }

  const zip = await JSZip.loadAsync(file);
  const names = Object.keys(zip.files).filter((k) => !zip.files[k].dir);
  const htmlEntry =
    zip.files['index.html'] ||
    Object.entries(zip.files).find(([k, v]) => !v.dir && k.toLowerCase().endsWith('index.html'))?.[1] ||
    Object.entries(zip.files).find(([k, v]) => !v.dir && k.toLowerCase().endsWith('.html'))?.[1];

  if (!htmlEntry) {
    throw new Error('No HTML entry file found inside ZIP archive.');
  }

  let rawHtml = await htmlEntry.async('string');
  const cssEntry = Object.entries(zip.files).find(
    ([k, v]) => !v.dir && k.toLowerCase().endsWith('.css'),
  )?.[1];
  if (cssEntry && !rawHtml.includes('<style>')) {
    const cssText = await cssEntry.async('string');
    rawHtml = rawHtml.replace('</head>', `<style>${cssText}</style></head>`);
  }

  let specPatch: Partial<WebSpec> | undefined;
  const projectJson = zip.files['project.json'];
  if (projectJson) {
    try {
      const parsed = JSON.parse(await projectJson.async('string')) as Partial<WebSpec>;
      if (parsed && typeof parsed.title === 'string') {
        specPatch = parsed;
      }
    } catch {
      // Fallback to HTML title extraction
    }
  }
  if (!specPatch) {
    const titleMatch = rawHtml.match(/<title>([^<]+)<\/title>/i);
    if (titleMatch) specPatch = { title: titleMatch[1].trim() };
  }

  return {
    rawHtml,
    specPatch,
    fileCount: names.length,
  };
}
