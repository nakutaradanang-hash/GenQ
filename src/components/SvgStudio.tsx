import { useMemo, useState } from 'react';
import DOMPurify from 'dompurify';
import { ChevronDown, ChevronUp, ArrowDown, ArrowUp, Crosshair, Download, Eye, EyeOff, Image as ImageIcon, Upload } from 'lucide-react';
import { buildLayeredSvgMarkup, getAspectDimensions } from '../engines/localGenerators';
import {
  build8DirectionSpriteSheetSvg,
  buildPixiSpritesheetManifest,
  buildSpriteSheetAtlasMetadata,
  buildTechniqueDefs,
  compose3x3GridSvg,
  generateOklchHarmony,
  renderPixelsToAscii,
} from '../engines/loomisDrawingEngine';
import {
  BODY_CONSTRUCTION_METHODS,
  CAMERA_PERSPECTIVES,
  COLOR_HARMONIES,
  DIRECTION_8_ANGLES,
  DRAWING_TECHNIQUES,
  FACIAL_EXPRESSIONS,
  HEAD_CONSTRUCTION_METHODS,
  PERSPECTIVE_GRIDS,
  SVG_SCENE_MODES,
  type BodyConstructionMethod,
  type CameraPerspective,
  type ColorHarmonyMode,
  type Direction8,
  type DrawingTechnique,
  type FacialExpression,
  type HeadConstructionMethod,
  type ImageAspectRatio,
  type ImageSize,
  type PerspectiveGridMode,
  type SvgCompositionScene,
  type SvgLayer,
  type SvgSpec,
} from '../types/studio';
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
  const [showThreeLayer, setShowThreeLayer] = useState(false);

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

  const getDrawContext = () => {
    const bgLayer = spec.layers.find((l) => l.kind === 'background');
    const sceneLayer = spec.layers.find((l) => l.kind === 'sun');
    const depthLayer = spec.layers.find((l) => l.kind === 'horizon');
    return {
      w: 1024,
      h: 512,
      seed: spec.seed ?? 42,
      scene: spec.scene ?? 'sprite-sheet-8dir',
      technique: spec.technique ?? 'photoreal',
      showGuides: false,
      direction: spec.direction ?? 'S',
      perspective: spec.perspective ?? 'eye-level',
      headMethod: spec.headMethod,
      bodyMethod: spec.bodyMethod,
      perspectiveGrid: spec.perspectiveGrid,
      expression: spec.expression,
      harmony: spec.harmony,
      lightAzimuthDeg: spec.lightAzimuthDeg,
      lightElevationDeg: spec.lightElevationDeg,
      showNotan: spec.showNotan,
      showCrossContour: spec.showCrossContour,
      showAtmosphere: spec.showAtmosphere,
      strandHair: spec.strandHair,
      primary: sceneLayer?.color || '#1D4ED8',
      secondary: sceneLayer?.accentColor || '#38BDF8',
      ink: depthLayer?.color || '#111827',
      muted: depthLayer?.accentColor || '#64748B',
      bg: bgLayer?.color || spec.bgColor || '#FAFAFA',
      surface: bgLayer?.accentColor || '#FFFFFF',
    };
  };

  const handleExport8DirAtlas = () => {
    const ctx = getDrawContext();
    const sheetSvg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${ctx.w} ${ctx.h}" width="${ctx.w}" height="${ctx.h}">
${buildTechniqueDefs(ctx)}
<rect width="${ctx.w}" height="${ctx.h}" fill="${ctx.bg}" />
${build8DirectionSpriteSheetSvg(ctx)}
</svg>`;
    const slug = slugify(spec.title);
    const meta = buildSpriteSheetAtlasMetadata(slug, 256, 256, ctx.perspective, 4);
    const pixi = buildPixiSpritesheetManifest(slug, 256, 256, ctx.perspective, 4);
    downloadTextFile(`${slug}-8dir-atlas.svg`, sheetSvg, 'image/svg+xml;charset=utf-8');
    downloadTextFile(`${slug}-8dir-atlas.json`, JSON.stringify(meta, null, 2), 'application/json');
    downloadTextFile(`${slug}-pixi-atlas.json`, JSON.stringify(pixi, null, 2), 'application/json');
    setNotice('Exported 8-direction sheet + Karsa & PixiJS JSON atlases.');
  };

  const handleExport3x3Grid = () => {
    const gridSvg = compose3x3GridSvg(getDrawContext());
    downloadTextFile(`${slugify(spec.title)}-3x3-sheet.svg`, gridSvg, 'image/svg+xml;charset=utf-8');
    setNotice('Exported 3x3 angle & technique study sheet.');
  };

  const handleExportAscii = () => {
    const svgBlob = new Blob([sanitizedSvg], { type: 'image/svg+xml;charset=utf-8' });
    const url = URL.createObjectURL(svgBlob);
    const img = new Image();
    img.onload = () => {
      const canvas = document.createElement('canvas');
      canvas.width = 160;
      canvas.height = 120;
      const c2d = canvas.getContext('2d');
      if (c2d) {
        c2d.fillStyle = '#FFFFFF';
        c2d.fillRect(0, 0, canvas.width, canvas.height);
        c2d.drawImage(img, 0, 0, canvas.width, canvas.height);
        const data = c2d.getImageData(0, 0, canvas.width, canvas.height).data;
        const ascii = renderPixelsToAscii(data, canvas.width, canvas.height, 72);
        downloadTextFile(`${slugify(spec.title)}-ascii.txt`, ascii, 'text/plain;charset=utf-8');
        setNotice('Exported ASCII art (.txt).');
      }
      URL.revokeObjectURL(url);
    };
    img.src = url;
  };

  return (
    <div className="grid min-w-0 gap-6 lg:grid-cols-[1fr_320px]">
      <div className="flex min-w-0 flex-col gap-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-1.5">
            <select
              aria-label="SVG scene mode"
              value={spec.scene ?? 'horizon'}
              onChange={(e) => onChange({ ...spec, scene: e.target.value as SvgCompositionScene })}
              className="min-h-[40px] max-w-[168px] rounded-lg border border-neutral-200 bg-white px-2.5 text-xs font-medium capitalize dark:border-neutral-700 dark:bg-[#161B20]"
            >
              {SVG_SCENE_MODES.map((m) => (
                <option key={m} value={m} className="capitalize">{m.replace(/-/g, ' ')}</option>
              ))}
            </select>
            <select
              aria-label="Drawing technique"
              value={spec.technique ?? 'clean'}
              onChange={(e) => onChange({ ...spec, technique: e.target.value as DrawingTechnique })}
              className="min-h-[40px] rounded-lg border border-neutral-200 bg-white px-2.5 text-xs font-medium capitalize dark:border-neutral-700 dark:bg-[#161B20]"
            >
              {DRAWING_TECHNIQUES.map((t) => (
                <option key={t} value={t} className="capitalize">{t}</option>
              ))}
            </select>
            <button
              type="button"
              aria-label="Toggle drawing guides"
              onClick={() => onChange({ ...spec, showGuides: !spec.showGuides })}
              className={`min-h-[40px] rounded-lg px-2.5 text-xs font-medium flex items-center gap-1 whitespace-nowrap shrink-0 ${
                spec.showGuides
                  ? 'bg-sky-600 text-white'
                  : 'border border-neutral-200 hover:bg-neutral-100 dark:border-neutral-700 dark:hover:bg-neutral-800'
              }`}
            >
              <Crosshair className="h-3.5 w-3.5" /> Guides
            </button>
            <select
              aria-label="Character facing direction"
              value={spec.direction ?? 'S'}
              onChange={(e) => onChange({ ...spec, direction: e.target.value as Direction8 })}
              className="min-h-[40px] rounded-lg border border-neutral-200 bg-white px-2 text-xs font-medium dark:border-neutral-700 dark:bg-[#161B20]"
            >
              {DIRECTION_8_ANGLES.map((d) => (
                <option key={d} value={d}>{d}</option>
              ))}
            </select>
            <select
              aria-label="Camera elevation perspective"
              value={spec.perspective ?? 'eye-level'}
              onChange={(e) => onChange({ ...spec, perspective: e.target.value as CameraPerspective })}
              className="min-h-[40px] max-w-[116px] rounded-lg border border-neutral-200 bg-white px-2 text-xs font-medium capitalize dark:border-neutral-700 dark:bg-[#161B20]"
            >
              {CAMERA_PERSPECTIVES.map((p) => (
                <option key={p} value={p} className="capitalize">{p.replace('-', ' ')}</option>
              ))}
            </select>
            <select
              aria-label="Aspect ratio"
              value={spec.aspectRatio}
              onChange={(e) => onChange({ ...spec, aspectRatio: e.target.value as ImageAspectRatio })}
              className="min-h-[40px] rounded-lg border border-neutral-200 bg-white px-2 text-xs font-medium dark:border-neutral-700 dark:bg-[#161B20]"
            >
              {RATIOS.map((r) => (
                <option key={r} value={r}>{r}</option>
              ))}
            </select>
            <select
              aria-label="Export resolution"
              value={spec.imageSize}
              onChange={(e) => onChange({ ...spec, imageSize: e.target.value as ImageSize })}
              className="min-h-[40px] rounded-lg border border-neutral-200 bg-white px-2 text-xs font-medium dark:border-neutral-700 dark:bg-[#161B20]"
            >
              {SIZES.map((s) => (
                <option key={s} value={s}>{s}</option>
              ))}
            </select>
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            <label className="min-h-[40px] cursor-pointer rounded-lg border border-neutral-200 px-2.5 text-xs font-medium hover:bg-neutral-100 dark:border-neutral-700 dark:hover:bg-neutral-800 flex items-center gap-1 whitespace-nowrap shrink-0">
              <Upload className="h-3.5 w-3.5" /> Upload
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
              onClick={handleExport8DirAtlas}
              className="min-h-[40px] rounded-lg border border-neutral-200 px-2.5 text-xs font-medium hover:bg-neutral-100 dark:border-neutral-700 dark:hover:bg-neutral-800 whitespace-nowrap shrink-0"
            >
              8-Dir Atlas
            </button>
            <button
              type="button"
              onClick={handleExport3x3Grid}
              className="min-h-[40px] rounded-lg border border-neutral-200 px-2.5 text-xs font-medium hover:bg-neutral-100 dark:border-neutral-700 dark:hover:bg-neutral-800 whitespace-nowrap shrink-0"
            >
              3×3
            </button>
            <button
              type="button"
              onClick={handleExportAscii}
              className="min-h-[40px] rounded-lg border border-neutral-200 px-2.5 text-xs font-medium hover:bg-neutral-100 dark:border-neutral-700 dark:hover:bg-neutral-800 whitespace-nowrap shrink-0"
            >
              ASCII
            </button>
            <button
              type="button"
              onClick={handleExportSvg}
              className="min-h-[40px] rounded-lg border border-neutral-200 px-2.5 text-xs font-medium hover:bg-neutral-100 dark:border-neutral-700 dark:hover:bg-neutral-800 flex items-center gap-1 whitespace-nowrap shrink-0"
            >
              <Download className="h-3.5 w-3.5" /> SVG
            </button>
            <button
              type="button"
              onClick={() => handleExportRaster('webp')}
              className="min-h-[40px] rounded-lg border border-neutral-200 px-2.5 text-xs font-medium hover:bg-neutral-100 dark:border-neutral-700 dark:hover:bg-neutral-800 whitespace-nowrap shrink-0"
            >
              WebP
            </button>
            <button
              type="button"
              onClick={() => handleExportRaster('jpeg')}
              className="min-h-[40px] rounded-lg border border-neutral-200 px-2.5 text-xs font-medium hover:bg-neutral-100 dark:border-neutral-700 dark:hover:bg-neutral-800 whitespace-nowrap shrink-0"
            >
              JPG
            </button>
            <button
              type="button"
              onClick={() => handleExportRaster('png')}
              className="min-h-[40px] rounded-lg bg-blue-700 px-3 text-xs font-medium text-white hover:bg-blue-800 dark:bg-blue-600 dark:hover:bg-blue-500 flex items-center gap-1 whitespace-nowrap shrink-0"
            >
              <ImageIcon className="h-3.5 w-3.5" /> PNG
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
              className="flex w-full justify-center [&_svg]:max-h-[560px] [&_svg]:h-auto [&_svg]:w-auto [&_svg]:max-w-full [&_svg]:rounded-lg [&_svg]:shadow-sm"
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

      <aside className="min-w-0 rounded-xl border border-neutral-200 bg-white p-4 dark:border-neutral-800 dark:bg-[#161B20]">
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

        <div className="mt-4 border-t border-neutral-200 pt-3 dark:border-neutral-800">
          <button
            type="button"
            aria-expanded={showThreeLayer}
            onClick={() => setShowThreeLayer((prev) => !prev)}
            className="flex min-h-[38px] w-full items-center justify-between text-sm font-semibold text-neutral-800 hover:text-blue-700 dark:text-neutral-100 dark:hover:text-sky-400"
          >
            <span>3-Layer &amp; Shading</span>
            {showThreeLayer ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
          </button>

          {showThreeLayer && (
            <div className="mt-3 space-y-3 text-xs">
              <div className="grid grid-cols-2 gap-2">
                <label className="flex min-w-0 flex-col gap-1">
                  <span className="text-[11px] text-neutral-500">Head</span>
                  <select
                    aria-label="Head construction method"
                    value={spec.headMethod ?? 'loomis'}
                    onChange={(e) => onChange({ ...spec, headMethod: e.target.value as HeadConstructionMethod })}
                    className="min-h-[36px] w-full rounded-md border border-neutral-200 bg-white px-2 text-xs capitalize dark:border-neutral-700 dark:bg-[#0D1117]"
                  >
                    {HEAD_CONSTRUCTION_METHODS.map((m) => (
                      <option key={m} value={m} className="capitalize">{m.replace(/-/g, ' ')}</option>
                    ))}
                  </select>
                </label>
                <label className="flex min-w-0 flex-col gap-1">
                  <span className="text-[11px] text-neutral-500">Body</span>
                  <select
                    aria-label="Body construction method"
                    value={spec.bodyMethod ?? 'bridgman'}
                    onChange={(e) => onChange({ ...spec, bodyMethod: e.target.value as BodyConstructionMethod })}
                    className="min-h-[36px] w-full rounded-md border border-neutral-200 bg-white px-2 text-xs capitalize dark:border-neutral-700 dark:bg-[#0D1117]"
                  >
                    {BODY_CONSTRUCTION_METHODS.map((m) => (
                      <option key={m} value={m} className="capitalize">{m.replace(/-/g, ' ')}</option>
                    ))}
                  </select>
                </label>
                <label className="flex min-w-0 flex-col gap-1">
                  <span className="text-[11px] text-neutral-500">Expression</span>
                  <select
                    aria-label="Facial expression"
                    value={spec.expression ?? 'neutral'}
                    onChange={(e) => onChange({ ...spec, expression: e.target.value as FacialExpression })}
                    className="min-h-[36px] w-full rounded-md border border-neutral-200 bg-white px-2 text-xs capitalize dark:border-neutral-700 dark:bg-[#0D1117]"
                  >
                    {FACIAL_EXPRESSIONS.map((m) => (
                      <option key={m} value={m} className="capitalize">{m}</option>
                    ))}
                  </select>
                </label>
                <label className="flex min-w-0 flex-col gap-1">
                  <span className="text-[11px] text-neutral-500">Perspective Grid</span>
                  <select
                    aria-label="Perspective grid"
                    value={spec.perspectiveGrid ?? 'none'}
                    onChange={(e) => onChange({ ...spec, perspectiveGrid: e.target.value as PerspectiveGridMode })}
                    className="min-h-[36px] w-full rounded-md border border-neutral-200 bg-white px-2 text-xs capitalize dark:border-neutral-700 dark:bg-[#0D1117]"
                  >
                    {PERSPECTIVE_GRIDS.map((g) => (
                      <option key={g} value={g} className="capitalize">{g.replace(/-/g, ' ')}</option>
                    ))}
                  </select>
                </label>
              </div>

              <label className="flex min-w-0 flex-col gap-1">
                <span className="text-[11px] text-neutral-500">OKLCH Harmony</span>
                <select
                  aria-label="Color harmony"
                  value={spec.harmony ?? ''}
                  onChange={(e) => {
                    const mode = e.target.value as ColorHarmonyMode | '';
                    if (!mode) {
                      onChange({ ...spec, harmony: undefined });
                      return;
                    }
                    const primaryLayer = spec.layers.find((l) => l.kind === 'sun');
                    const baseHex = primaryLayer?.color || '#1D4ED8';
                    const palette = generateOklchHarmony(baseHex, mode);
                    onChange({
                      ...spec,
                      harmony: mode,
                      layers: spec.layers.map((l) =>
                        l.kind === 'sun'
                          ? { ...l, color: palette[0], accentColor: palette[1] }
                          : l.kind === 'shapes'
                            ? { ...l, color: palette[1], accentColor: palette[2] ?? palette[0] }
                            : l,
                      ),
                    });
                  }}
                  className="min-h-[36px] w-full rounded-md border border-neutral-200 bg-white px-2 text-xs capitalize dark:border-neutral-700 dark:bg-[#0D1117]"
                >
                  <option value="">Default palette</option>
                  {COLOR_HARMONIES.map((h) => (
                    <option key={h} value={h} className="capitalize">{h.replace(/-/g, ' ')}</option>
                  ))}
                </select>
              </label>

              <label className="flex flex-col gap-1">
                <div className="flex justify-between text-[11px] text-neutral-500">
                  <span>Light Azimuth</span>
                  <span className="tabular-nums">{spec.lightAzimuthDeg ?? 315}°</span>
                </div>
                <input
                  type="range"
                  aria-label="Light azimuth angle"
                  min={0}
                  max={360}
                  step={5}
                  value={spec.lightAzimuthDeg ?? 315}
                  onChange={(e) => onChange({ ...spec, lightAzimuthDeg: Number(e.target.value) })}
                  className="w-full accent-blue-600"
                />
              </label>

              <label className="flex flex-col gap-1">
                <div className="flex justify-between text-[11px] text-neutral-500">
                  <span>Light Elevation</span>
                  <span className="tabular-nums">{spec.lightElevationDeg ?? 38}°</span>
                </div>
                <input
                  type="range"
                  aria-label="Light elevation angle"
                  min={-20}
                  max={90}
                  step={2}
                  value={spec.lightElevationDeg ?? 38}
                  onChange={(e) => onChange({ ...spec, lightElevationDeg: Number(e.target.value) })}
                  className="w-full accent-blue-600"
                />
              </label>

              <div className="grid grid-cols-2 gap-x-2 gap-y-1.5 pt-1">
                <label className="flex min-h-[32px] cursor-pointer items-center gap-1.5">
                  <input
                    type="checkbox"
                    checked={Boolean(spec.showNotan)}
                    onChange={(e) => onChange({ ...spec, showNotan: e.target.checked })}
                    className="h-3.5 w-3.5 rounded accent-blue-600"
                  />
                  <span>Notan 5-Value</span>
                </label>
                <label className="flex min-h-[32px] cursor-pointer items-center gap-1.5">
                  <input
                    type="checkbox"
                    checked={Boolean(spec.showCrossContour)}
                    onChange={(e) => onChange({ ...spec, showCrossContour: e.target.checked })}
                    className="h-3.5 w-3.5 rounded accent-blue-600"
                  />
                  <span>Cross-Contour</span>
                </label>
                <label className="flex min-h-[32px] cursor-pointer items-center gap-1.5">
                  <input
                    type="checkbox"
                    checked={Boolean(spec.strandHair)}
                    onChange={(e) => onChange({ ...spec, strandHair: e.target.checked })}
                    className="h-3.5 w-3.5 rounded accent-blue-600"
                  />
                  <span>Strand Hair</span>
                </label>
                <label className="flex min-h-[32px] cursor-pointer items-center gap-1.5">
                  <input
                    type="checkbox"
                    checked={Boolean(spec.showAtmosphere)}
                    onChange={(e) => onChange({ ...spec, showAtmosphere: e.target.checked })}
                    className="h-3.5 w-3.5 rounded accent-blue-600"
                  />
                  <span>Atmosphere</span>
                </label>
              </div>
            </div>
          )}
        </div>
      </aside>
    </div>
  );
}
