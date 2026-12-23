import { useEffect, useRef, useState } from 'react';
import { Download, Pause, Play, Upload } from 'lucide-react';
import type { VideoSpec } from '../types/studio';
import { downloadBlob, slugify } from '../utils/download';
import type { RuntimeLimits } from '../engines/localAiRuntime';

interface VideoStudioProps {
  spec: VideoSpec;
  onChange: (next: VideoSpec) => void;
  limits?: RuntimeLimits;
}

export function VideoStudio({ spec, onChange, limits }: VideoStudioProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const imgRef = useRef<HTMLImageElement | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const videoUrlRef = useRef<string | null>(null);
  const [hasUploadedVideo, setHasUploadedVideo] = useState(false);
  const [playing, setPlaying] = useState(true);
  const [recording, setRecording] = useState(false);
  const [status, setStatus] = useState('');

  const dims = spec.aspectRatio === '9:16' ? { w: 450, h: 800 } : { w: 800, h: 450 };

  useEffect(() => {
    if (!spec.sourceImageDataUrl) {
      imgRef.current = null;
      return;
    }
    const img = new Image();
    img.onload = () => {
      imgRef.current = img;
    };
    img.src = spec.sourceImageDataUrl;
  }, [spec.sourceImageDataUrl]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let raf = 0;
    let start = performance.now();

    const drawFrame = (now: number) => {
      const elapsed = ((now - start) / 1000) % spec.durationSec;
      const t = elapsed / spec.durationSec;
      const w = canvas.width;
      const h = canvas.height;

      ctx.fillStyle = spec.bgColor;
      ctx.fillRect(0, 0, w, h);

      if (videoRef.current && videoRef.current.readyState >= 2) {
        const vid = videoRef.current;
        const drawRatio = Math.max(w / (vid.videoWidth || w), h / (vid.videoHeight || h));
        const dw = (vid.videoWidth || w) * drawRatio;
        const dh = (vid.videoHeight || h) * drawRatio;
        ctx.drawImage(vid, (w - dw) * 0.5, (h - dh) * 0.5, dw, dh);
        const scrim = ctx.createLinearGradient(0, h * 0.35, 0, h);
        scrim.addColorStop(0, 'rgba(0,0,0,0.16)');
        scrim.addColorStop(1, 'rgba(0,0,0,0.68)');
        ctx.fillStyle = scrim;
        ctx.fillRect(0, 0, w, h);
      } else if (imgRef.current) {
        const img = imgRef.current;
        const scale = 1.05 + t * 0.14;
        const drawRatio = Math.max(w / img.width, h / img.height) * scale;
        const dw = img.width * drawRatio;
        const dh = img.height * drawRatio;
        const dx = (w - dw) * (0.35 + t * 0.3);
        const dy = (h - dh) * 0.5;
        ctx.drawImage(img, dx, dy, dw, dh);
        const scrim = ctx.createLinearGradient(0, h * 0.35, 0, h);
        scrim.addColorStop(0, 'rgba(0,0,0,0.18)');
        scrim.addColorStop(1, 'rgba(0,0,0,0.72)');
        ctx.fillStyle = scrim;
        ctx.fillRect(0, 0, w, h);
      } else {
        // Crisp layered procedural motion backdrop
        const orbX = w * (0.72 + Math.sin(t * Math.PI * 2) * 0.08);
        const orbY = h * (0.42 + Math.cos(t * Math.PI * 2) * 0.05);
        const rad = Math.min(w, h) * 0.34;
        const glow = ctx.createRadialGradient(orbX, orbY, rad * 0.25, orbX, orbY, rad * 1.45);
        glow.addColorStop(0, spec.accentColor);
        glow.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.globalAlpha = 0.28;
        ctx.fillStyle = glow;
        ctx.fillRect(0, 0, w, h);

        ctx.globalAlpha = 0.92;
        ctx.fillStyle = spec.accentColor;
        ctx.beginPath();
        ctx.arc(orbX, orbY, rad * 0.56, 0, Math.PI * 2);
        ctx.fill();
        ctx.globalAlpha = 1;

        if (spec.style === 'horizon') {
          ctx.fillStyle = spec.primaryColor;
          ctx.globalAlpha = 0.48;
          ctx.beginPath();
          ctx.moveTo(0, h * 0.72);
          for (let x = 0; x <= w; x += 24) {
            ctx.lineTo(x, h * 0.72 + Math.sin((x / w) * Math.PI * 2.5 + t * Math.PI * 2) * 20);
          }
          ctx.lineTo(w, h);
          ctx.lineTo(0, h);
          ctx.closePath();
          ctx.fill();

          ctx.globalAlpha = 0.85;
          ctx.beginPath();
          ctx.moveTo(0, h * 0.82);
          for (let x = 0; x <= w; x += 24) {
            ctx.lineTo(x, h * 0.82 + Math.cos((x / w) * Math.PI * 3 + t * Math.PI * 2) * 14);
          }
          ctx.lineTo(w, h);
          ctx.lineTo(0, h);
          ctx.closePath();
          ctx.fill();
          ctx.globalAlpha = 1;
        } else {
          const bars = 12;
          const bw = w / (bars * 2.2);
          ctx.fillStyle = spec.primaryColor;
          for (let i = 0; i < bars; i++) {
            const phase = t * Math.PI * 2 + i * 0.5;
            const bh = (0.14 + (Math.sin(phase) * 0.5 + 0.5) * 0.32) * h;
            ctx.globalAlpha = 0.28;
            ctx.fillRect(w * 0.1 + i * bw * 1.9, h - bh, bw, bh);
          }
          ctx.globalAlpha = 1;
        }
      }

      // Pick high-contrast text color from background luminance unless photo scrim is active
      const hex = spec.bgColor.replace('#', '');
      const fullHex = hex.length === 3 ? hex.split('').map((c) => c + c).join('') : hex;
      const r = parseInt(fullHex.slice(0, 2) || '11', 16);
      const g = parseInt(fullHex.slice(2, 4) || '18', 16);
      const b = parseInt(fullHex.slice(4, 6) || '27', 16);
      const lum = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
      const fgColor = hasUploadedVideo || imgRef.current || lum < 0.55 ? '#FFFFFF' : '#14181F';

      // Typography overlay with smooth reveal and safe word-wrap for 9:16 & 16:9 frames
      const drawWrappedText = (
        text: string,
        x: number,
        y: number,
        maxWidth: number,
        lineHeight: number,
        maxLines: number,
      ): number => {
        const words = text.trim().split(/\s+/).filter(Boolean);
        const lines: string[] = [];
        let current = '';
        for (const word of words) {
          const candidate = current ? `${current} ${word}` : word;
          if (!current || ctx.measureText(candidate).width <= maxWidth) {
            current = candidate;
          } else {
            lines.push(current);
            if (lines.length >= maxLines) {
              current = '';
              break;
            }
            current = word;
          }
        }
        if (current && lines.length < maxLines) lines.push(current);
        lines.forEach((line, idx) => ctx.fillText(line, x, y + idx * lineHeight));
        return lines.length;
      };

      const lift = Math.max(0, 1 - t * 3.5) * 18;
      const alpha = Math.min(1, t * 4.5 + 0.35);
      const padX = w * 0.08;
      const maxTextW = w * 0.84;
      ctx.globalAlpha = alpha;
      ctx.fillStyle = fgColor;
      const titleSize = Math.round(Math.min(w, h) * 0.088);
      ctx.font = `700 ${titleSize}px "Plus Jakarta Sans", system-ui, sans-serif`;
      const titleLines = drawWrappedText(
        spec.title,
        padX,
        h * 0.48 + lift,
        maxTextW,
        titleSize * 1.12,
        3,
      );
      ctx.globalAlpha = alpha * 0.84;
      const subSize = Math.max(14, Math.round(titleSize * 0.38));
      ctx.font = `500 ${subSize}px "Plus Jakarta Sans", system-ui, sans-serif`;
      drawWrappedText(
        spec.subtitle,
        padX,
        h * 0.48 + lift + titleLines * titleSize * 1.12 + subSize * 0.45,
        maxTextW,
        subSize * 1.32,
        2,
      );
      ctx.globalAlpha = 1;

      // Progress hairline
      ctx.fillStyle = spec.accentColor;
      ctx.fillRect(0, h - 5, w * t, 5);

      if (playing) {
        raf = requestAnimationFrame(drawFrame);
      }
    };

    raf = requestAnimationFrame(drawFrame);
    return () => cancelAnimationFrame(raf);
  }, [playing, spec, hasUploadedVideo]);

  useEffect(() => {
    return () => {
      if (videoUrlRef.current) URL.revokeObjectURL(videoUrlRef.current);
    };
  }, []);

  const handleUploadMedia = (file: File | null) => {
    if (!file) return;
    if (file.type.startsWith('video/')) {
      if (videoUrlRef.current) URL.revokeObjectURL(videoUrlRef.current);
      const url = URL.createObjectURL(file);
      videoUrlRef.current = url;
      const vid = document.createElement('video');
      vid.src = url;
      vid.loop = true;
      vid.muted = true;
      vid.playsInline = true;
      void vid.play().catch(() => undefined);
      videoRef.current = vid;
      setHasUploadedVideo(true);
      onChange({ ...spec, sourceImageDataUrl: undefined });
      setStatus(`Loaded video ${file.name}.`);
      return;
    }
    videoRef.current?.pause();
    videoRef.current = null;
    setHasUploadedVideo(false);
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        onChange({ ...spec, sourceImageDataUrl: reader.result });
        setStatus(`Loaded image ${file.name}.`);
      }
    };
    reader.readAsDataURL(file);
  };

  const handleExportVideo = async () => {
    const canvas = canvasRef.current;
    if (!canvas || typeof MediaRecorder === 'undefined') {
      setStatus('Video recording is not supported in this browser.');
      return;
    }
    setPlaying(true);
    setRecording(true);
    const effectiveFps = Math.min(spec.fps, limits?.videoFpsCap ?? 60);
    setStatus(`Recording ${spec.durationSec}s clip (${effectiveFps}fps)...`);

    const stream = canvas.captureStream(effectiveFps);
    const mime = MediaRecorder.isTypeSupported('video/mp4')
      ? 'video/mp4'
      : MediaRecorder.isTypeSupported('video/webm;codecs=vp8')
        ? 'video/webm;codecs=vp8'
        : 'video/webm';
    const ext = mime.includes('mp4') ? 'mp4' : 'webm';
    const recorder = new MediaRecorder(stream, { mimeType: mime });
    const chunks: BlobPart[] = [];
    recorder.ondataavailable = (e) => {
      if (e.data.size > 0) chunks.push(e.data);
    };
    recorder.onstop = () => {
      const blob = new Blob(chunks, { type: mime });
      downloadBlob(`${slugify(spec.title)}.${ext}`, blob);
      setRecording(false);
      setStatus(`Exported ${ext.toUpperCase()} video.`);
      stream.getTracks().forEach((tr) => tr.stop());
    };
    recorder.start();
    setTimeout(() => {
      if (recorder.state !== 'inactive') recorder.stop();
    }, spec.durationSec * 1000);
  };

  return (
    <div className="grid gap-6 lg:grid-cols-[1fr_300px]">
      <div className="flex flex-col gap-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setPlaying((p) => !p)}
              className="min-h-[40px] rounded-lg border border-neutral-200 px-3 text-sm font-medium hover:bg-neutral-100 dark:border-neutral-700 dark:hover:bg-neutral-800 flex items-center gap-1.5"
            >
              {playing ? <Pause className="h-4 w-4" /> : <Play className="h-4 w-4" />}
              {playing ? 'Pause' : 'Play'}
            </button>
            <label className="min-h-[40px] cursor-pointer rounded-lg border border-neutral-200 px-3 text-sm font-medium hover:bg-neutral-100 dark:border-neutral-700 dark:hover:bg-neutral-800 flex items-center gap-1.5">
              <Upload className="h-4 w-4" /> Upload Video / Photo
              <input
                type="file"
                accept="video/*,image/*"
                className="hidden"
                aria-label="Upload video or image file"
                onChange={(e) => {
                  handleUploadMedia(e.target.files?.[0] ?? null);
                  e.currentTarget.value = '';
                }}
              />
            </label>
          </div>
          <button
            type="button"
            disabled={recording}
            onClick={handleExportVideo}
            className="min-h-[40px] rounded-lg bg-blue-700 px-3.5 text-sm font-medium text-white hover:bg-blue-800 disabled:opacity-60 dark:bg-blue-600 flex items-center gap-1.5"
          >
            <Download className="h-4 w-4" /> {recording ? 'Recording...' : 'Export Video'}
          </button>
        </div>

        <div className="flex items-center justify-center rounded-xl border border-neutral-200 bg-neutral-100 p-4 dark:border-neutral-800 dark:bg-neutral-900/60">
          <canvas
            ref={canvasRef}
            width={dims.w}
            height={dims.h}
            className={`max-h-[480px] rounded-lg shadow-sm ${spec.aspectRatio === '9:16' ? 'w-auto h-[440px]' : 'w-full max-w-[740px] h-auto'}`}
          />
        </div>
        {status && <p className="text-xs text-neutral-600 dark:text-neutral-400">{status}</p>}
      </div>

      <aside className="space-y-4 rounded-xl border border-neutral-200 bg-white p-4 dark:border-neutral-800 dark:bg-[#161B20]">
        <h2 className="text-sm font-semibold">Clip Settings</h2>
        <label className="block">
          <span className="text-xs text-neutral-500">Title</span>
          <input
            type="text"
            value={spec.title}
            onChange={(e) => onChange({ ...spec, title: e.target.value })}
            className="mt-1 min-h-[42px] w-full rounded-lg border border-neutral-200 bg-transparent px-3 text-sm dark:border-neutral-700"
          />
        </label>
        <label className="block">
          <span className="text-xs text-neutral-500">Subtitle</span>
          <input
            type="text"
            value={spec.subtitle}
            onChange={(e) => onChange({ ...spec, subtitle: e.target.value })}
            className="mt-1 min-h-[42px] w-full rounded-lg border border-neutral-200 bg-transparent px-3 text-sm dark:border-neutral-700"
          />
        </label>
        <div className="grid grid-cols-2 gap-3">
          <label className="block">
            <span className="text-xs text-neutral-500">Aspect</span>
            <select
              value={spec.aspectRatio}
              onChange={(e) => onChange({ ...spec, aspectRatio: e.target.value as '16:9' | '9:16' })}
              className="mt-1 min-h-[42px] w-full rounded-lg border border-neutral-200 bg-transparent px-2.5 text-sm dark:border-neutral-700"
            >
              <option value="16:9">16:9</option>
              <option value="9:16">9:16</option>
            </select>
          </label>
          <label className="block">
            <span className="text-xs text-neutral-500">Duration</span>
            <select
              value={spec.durationSec}
              onChange={(e) => onChange({ ...spec, durationSec: Number(e.target.value) })}
              className="mt-1 min-h-[42px] w-full rounded-lg border border-neutral-200 bg-transparent px-2.5 text-sm dark:border-neutral-700"
            >
              <option value={4}>4s</option>
              <option value={6}>6s</option>
              <option value={10}>10s</option>
            </select>
          </label>
        </div>
        <div className="grid grid-cols-2 gap-3">
          <label className="block">
            <span className="text-xs text-neutral-500">Style</span>
            <select
              value={spec.style}
              onChange={(e) => onChange({ ...spec, style: e.target.value as VideoSpec['style'] })}
              className="mt-1 min-h-[42px] w-full rounded-lg border border-neutral-200 bg-transparent px-2.5 text-sm dark:border-neutral-700"
            >
              <option value="kinetic">Kinetic</option>
              <option value="horizon">Horizon</option>
              <option value="pulse">Pulse</option>
              <option value="editorial">Editorial</option>
            </select>
          </label>
          <label className="block">
            <span className="text-xs text-neutral-500">FPS</span>
            <select
              value={spec.fps}
              onChange={(e) => onChange({ ...spec, fps: Number(e.target.value) as 24 | 30 | 60 })}
              className="mt-1 min-h-[42px] w-full rounded-lg border border-neutral-200 bg-transparent px-2.5 text-sm dark:border-neutral-700"
            >
              <option value={24}>24</option>
              <option value={30}>30</option>
              <option value={60}>60</option>
            </select>
          </label>
        </div>
        {spec.sourceImageDataUrl && (
          <button
            type="button"
            onClick={() => onChange({ ...spec, sourceImageDataUrl: undefined })}
            className="min-h-[40px] w-full rounded-lg border border-neutral-200 text-xs font-medium text-neutral-600 hover:bg-neutral-100 dark:border-neutral-700 dark:text-neutral-300 dark:hover:bg-neutral-800"
          >
            Remove uploaded photo
          </button>
        )}
      </aside>
    </div>
  );
}
