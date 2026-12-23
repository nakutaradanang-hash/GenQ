import { useMemo, useState } from 'react';
import DOMPurify from 'dompurify';
import { ArrowDown, ArrowUp, Download, Eye, EyeOff, Image as ImageIcon, Upload } from 'lucide-react';
import { buildLayeredSvgMarkup, getAspectDimensions } from '../engines/localGenerators';
import type { ImageAspectRatio, ImageSize, SvgLayer, SvgSpec } from '../types/studio';
import { downloadBlob, downloadTextFile, slugify } from '../utils/download';
import type { RuntimeLimits } from '../engines/localAiRuntime';

const RATIOS: ImageAspectRatio[] = ['1:1', '2:3', '3:2', '3:4', '4:3', '9:16', '16:9', '21:9'];
const SIZES: ImageSize[] = ['1K', '2K', '4K'];

interface SvgStudioProps {
  spec: SvgSpec;
  onChange: (next: SvgSpec) => void;
  limits?: RuntimeLimits;
}

export function SvgStudio({ spec, onChange, limits }: SvgStudioProps) {
  const [uploadedSvg, setUploadedSvg] = useState<string | null>(null);
  const [uploadedRaster, setUploadedRaster] = useState<string | null>(null);
  const [notice, setNotice] = useState('');

  const rawSvg = useMemo(() => uploadedSvg ?? buildLayeredSvgMarkup(spec), [spec, uploadedSvg]);
  const sanitizedSvg = useMemo(
    () => DOMPurify.sanitize(rawSvg, { USE_PROFILES: { svg: true } }),
    [rawSvg],
  );

  const updateLayer = (id: string, patch: Partial<SvgLayer>) => {
    onChange({
      ...spec,
      layers: spec.layers.map((l) => (l.id === id ? { ...l, ...patch } : l)),
    });
  };

  const moveLayer = (index: number, delta: -1 | 1) => {
    const target = index + delta;
    if (target < 0 || target >= spec.layers.length) return;
    const next = [...spec.layers];
    const [moved] = next.splice(index, 1);
    next.splice(target, 0, moved);
    onChange({ ...spec, layers: next });
  };

  const handleUploadImage = async (file: File | null) => {
    if (!file) return;
    const isSvg = file.type === 'image/svg+xml' || file.name.toLowerCase().endsWith('.svg');
    if (isSvg) {
      const text = await file.text();
      setUploadedSvg(DOMPurify.sanitize(text, { USE_PROFILES: { svg: true } }));
      setUploadedRaster(null);
      setNotice(`Loaded ${file.name}.`);
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setUploadedRaster(reader.result);
        setUploadedSvg(null);
        setNotice(`Loaded ${file.name}.`);
      }
    };
    reader.readAsDataURL(file);
  };

  const handleExportSvg = () => {
    downloadTextFile(`${slugify(spec.title)}.svg`, sanitizedSvg, 'image/svg+xml;charset=utf-8');
  };

  const handleExportRaster = (format: 'png' | 'webp' | 'jpeg') => {
    const { w, h } = getAspectDimensions(spec.aspectRatio);
    const requestedScale = spec.imageSize === '4K' ? 2.5 : spec.imageSize === '2K' ? 1.5 : 1;
    const scale = Math.min(requestedScale, limits?.maxSvgScale ?? 2.5);
    const img = new Image();
    const mime = format === 'jpeg' ? 'image/jpeg' : format === 'webp' ? 'image/webp' : 'image/png';
    const ext = format === 'jpeg' ? 'jpg' : format;

    const drawAndSave = (revoke?: string) => {
      const canvas = document.createElement('canvas');
      canvas.width = Math.round(w * scale);
      canvas.height = Math.round(h * scale);
      const ctx = canvas.getContext('2d');
      if (ctx) {
        if (format === 'jpeg') {
          ctx.fillStyle = spec.bgColor || '#FFFFFF';
          ctx.fillRect(0, 0, canvas.width, canvas.height);
        }
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        canvas.toBlob((blob) => {
          if (blob) downloadBlob(`${slugify(spec.title)}-${spec.imageSize.toLowerCase()}.${ext}`, blob);
          if (revoke) URL.revokeObjectURL(revoke);
        }, mime, 0.92);
      } else if (revoke) {
        URL.revokeObjectURL(revoke);
      }
    };

    if (uploadedRaster) {
      img.onload = () => drawAndSave();
      img.src = uploadedRaster;
      return;
    }

    const svgBlob = new Blob([sanitizedSvg], { type: 'image/svg+xml;charset=utf-8' });
    const url = URL.createObjectURL(svgBlob);
    img.onload = () => drawAndSave(url);
    img.src = url;
  };

  return (
    <div className="grid gap-6 lg:grid-cols-[1fr_320px]">
      <div className="flex flex-col gap-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <select
              aria-label="Aspect ratio"
              value={spec.aspectRatio}
              onChange={(e) => onChange({ ...spec, aspectRatio: e.target.value as ImageAspectRatio })}
              className="min-h-[40px] rounded-lg border border-neutral-200 bg-white px-3 text-sm dark:border-neutral-700 dark:bg-[#161B20]"
            >
              {RATIOS.map((r) => (
                <option key={r} value={r}>{r}</option>
              ))}
            </select>
            <select
              aria-label="Export resolution"
              value={spec.imageSize}
              onChange={(e) => onChange({ ...spec, imageSize: e.target.value as ImageSize })}
              className="min-h-[40px] rounded-lg border border-neutral-200 bg-white px-3 text-sm dark:border-neutral-700 dark:bg-[#161B20]"
            >
              {SIZES.map((s) => (
                <option key={s} value={s}>{s}</option>
              ))}
            </select>
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            <label className="min-h-[40px] cursor-pointer rounded-lg border border-neutral-200 px-3 text-sm font-medium hover:bg-neutral-100 dark:border-neutral-700 dark:hover:bg-neutral-800 flex items-center gap-1.5 whitespace-nowrap shrink-0">
              <Upload className="h-4 w-4" /> Upload
              <input
                type="file"
                accept="image/*,.svg"
                className="hidden"
                aria-label="Upload image or SVG file"
                onChange={(e) => {
                  void handleUploadImage(e.target.files?.[0] ?? null);
                  e.currentTarget.value = '';
                }}
              />
            </label>
            <button
              type="button"
              onClick={handleExportSvg}
              className="min-h-[40px] rounded-lg border border-neutral-200 px-2.5 text-sm font-medium hover:bg-neutral-100 dark:border-neutral-700 dark:hover:bg-neutral-800 flex items-center gap-1 whitespace-nowrap shrink-0"
            >
              <Download className="h-4 w-4" /> SVG
            </button>
            <button
              type="button"
              onClick={() => handleExportRaster('webp')}
              className="min-h-[40px] rounded-lg border border-neutral-200 px-2.5 text-sm font-medium hover:bg-neutral-100 dark:border-neutral-700 dark:hover:bg-neutral-800 whitespace-nowrap shrink-0"
            >
              WebP
            </button>
            <button
              type="button"
              onClick={() => handleExportRaster('jpeg')}
              className="min-h-[40px] rounded-lg border border-neutral-200 px-2.5 text-sm font-medium hover:bg-neutral-100 dark:border-neutral-700 dark:hover:bg-neutral-800 whitespace-nowrap shrink-0"
            >
              JPG
            </button>
            <button
              type="button"
              onClick={() => handleExportRaster('png')}
              className="min-h-[40px] rounded-lg bg-blue-700 px-3 text-sm font-medium text-white hover:bg-blue-800 dark:bg-blue-600 dark:hover:bg-blue-500 flex items-center gap-1.5 whitespace-nowrap shrink-0"
            >
              <ImageIcon className="h-4 w-4" /> PNG
            </button>
          </div>
        </div>

        <div className="flex min-h-[320px] items-center justify-center overflow-hidden rounded-xl border border-neutral-200 bg-neutral-100 p-4 dark:border-neutral-800 dark:bg-neutral-900/60">
          {uploadedRaster ? (
            <img
              src={uploadedRaster}
              alt={spec.title}
              className="max-h-[460px] w-auto rounded-lg object-contain shadow-sm"
            />
          ) : (
            <div
              className="w-full max-w-[760px] [&_svg]:h-auto [&_svg]:w-full [&_svg]:rounded-lg [&_svg]:shadow-sm"
              dangerouslySetInnerHTML={{ __html: sanitizedSvg }}
            />
          )}
        </div>
        {notice && (
          <div className="flex items-center justify-between text-xs text-neutral-600 dark:text-neutral-400">
            <span>{notice}</span>
            {(uploadedRaster || uploadedSvg) && (
              <button
                type="button"
                onClick={() => {
                  setUploadedRaster(null);
                  setUploadedSvg(null);
                  setNotice('');
                }}
                className="underline"
              >
                Reset layers
              </button>
            )}
          </div>
        )}
      </div>

      <aside className="rounded-xl border border-neutral-200 bg-white p-4 dark:border-neutral-800 dark:bg-[#161B20]">
        <div className="mb-3 flex items-center justify-between">
          <h2 className="text-sm font-semibold">Layers</h2>
          <span className="text-xs text-neutral-500 tabular-nums">{spec.layers.length} layers</span>
        </div>

        <div className="space-y-3">
          {spec.layers.map((layer, index) => (
            <div key={layer.id} className="border-b border-neutral-100 pb-3 last:border-b-0 last:pb-0 dark:border-neutral-800">
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  aria-label={`${layer.visible ? 'Hide' : 'Show'} ${layer.name}`}
                  onClick={() => updateLayer(layer.id, { visible: !layer.visible })}
                  className="min-h-[36px] min-w-[36px] rounded-md flex items-center justify-center text-neutral-600 hover:bg-neutral-100 dark:text-neutral-300 dark:hover:bg-neutral-800"
                >
                  {layer.visible ? <Eye className="h-4 w-4" /> : <EyeOff className="h-4 w-4 opacity-40" />}
                </button>
                <span className="flex-1 truncate text-sm font-medium">{layer.name}</span>
                <input
                  type="color"
                  aria-label={`${layer.name} color`}
                  value={layer.color}
                  onChange={(e) => updateLayer(layer.id, { color: e.target.value })}
                  className="h-8 w-8 cursor-pointer rounded border border-neutral-200 bg-transparent p-0.5 dark:border-neutral-700"
                />
                <button
                  type="button"
                  aria-label={`Move ${layer.name} up`}
                  disabled={index === 0}
                  onClick={() => moveLayer(index, -1)}
                  className="min-h-[36px] min-w-[32px] rounded-md flex items-center justify-center text-neutral-500 hover:bg-neutral-100 disabled:opacity-30 dark:hover:bg-neutral-800"
                >
                  <ArrowUp className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  aria-label={`Move ${layer.name} down`}
                  disabled={index === spec.layers.length - 1}
                  onClick={() => moveLayer(index, 1)}
                  className="min-h-[36px] min-w-[32px] rounded-md flex items-center justify-center text-neutral-500 hover:bg-neutral-100 disabled:opacity-30 dark:hover:bg-neutral-800"
                >
                  <ArrowDown className="h-3.5 w-3.5" />
                </button>
              </div>
              {layer.kind === 'typography' && (
                <div className="mt-2 space-y-2 pl-9">
                  <input
                    type="text"
                    aria-label="Graphic title text"
                    value={layer.text ?? spec.title}
                    onChange={(e) => updateLayer(layer.id, { text: e.target.value })}
                    className="min-h-[38px] w-full rounded-md border border-neutral-200 bg-transparent px-2.5 text-sm dark:border-neutral-700"
                  />
                  <input
                    type="text"
                    aria-label="Graphic subtitle text"
                    value={spec.subtitle}
                    onChange={(e) => onChange({ ...spec, subtitle: e.target.value })}
                    className="min-h-[36px] w-full rounded-md border border-neutral-200 bg-transparent px-2.5 text-xs dark:border-neutral-700"
                  />
                </div>
              )}
            </div>
          ))}
        </div>
      </aside>
    </div>
  );
}
