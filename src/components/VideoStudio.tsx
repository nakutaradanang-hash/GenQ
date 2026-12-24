import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  ChevronDown,
  ChevronUp,
  Copy,
  Download,
  Pause,
  Play,
  Plus,
  Scissors,
  Trash2,
  Upload,
  Volume2,
} from 'lucide-react';
import type {
  VideoAudioBed,
  VideoCameraMotion,
  VideoCaptionPosition,
  VideoShot,
  VideoShotFraming,
  VideoSpec,
} from '../types/studio';
import { VIDEO_SHOT_FRAMINGS } from '../types/studio';
import { downloadBlob, downloadTextFile, slugify } from '../utils/download';
import { speakText } from '../utils/speech';
import {
  buildDialogueScriptText,
  buildEdlTimelineText,
  buildSrtSubtitles,
  buildVttSubtitles,
  compileShotPrompts,
  computeCameraTransform,
  detectVideoExportCapabilities,
  duplicateShot,
  exportDramaScriptJson,
  formatTimecodeShort,
  generateDramaScriptAndBible,
  generateVideoShots,
  getTimelineDuration,
  inspectVideoBinaryHeader,
  moveShot,
  parseSubtitlesToShots,
  resolveCaptionRect,
  resolveShotAtTime,
  splitShotAt,
  VIDEO_STYLE_PRESETS,
  type VideoBinaryHeaderInfo,
} from '../engines/videoEngine';
import type { RuntimeLimits } from '../engines/localAiRuntime';

interface VideoStudioProps {
  spec: VideoSpec;
  onChange: (next: VideoSpec) => void;
  limits?: RuntimeLimits;
}

function drawWrappedText(
  ctx: CanvasRenderingContext2D,
  text: string,
  x: number,
  y: number,
  maxWidth: number,
  lineHeight: number,
  maxLines: number,
  align: CanvasTextAlign = 'left',
): number {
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
  ctx.textAlign = align;
  lines.forEach((line, idx) => ctx.fillText(line, x, y + idx * lineHeight));
  ctx.textAlign = 'left';
  return lines.length;
}

function createAudioBedStream(
  bed: VideoAudioBed,
  durationSec: number,
): { stream: MediaStream; stop: () => void } | null {
  if (bed === 'none' || typeof AudioContext === 'undefined') return null;
  try {
    const ctx = new AudioContext();
    const dest = ctx.createMediaStreamDestination();
    const master = ctx.createGain();
    master.gain.value = 0.14;
    master.connect(dest);

    const oscA = ctx.createOscillator();
    const oscB = ctx.createOscillator();
    const lfo = ctx.createOscillator();
    const lfoGain = ctx.createGain();

    if (bed === 'ambient') {
      oscA.type = 'sine';
      oscB.type = 'triangle';
      oscA.frequency.value = 174;
      oscB.frequency.value = 261;
      lfo.frequency.value = 0.35;
      lfoGain.gain.value = 0.05;
    } else if (bed === 'pulse') {
      oscA.type = 'triangle';
      oscB.type = 'square';
      oscA.frequency.value = 110;
      oscB.frequency.value = 220;
      lfo.frequency.value = 2.0;
      lfoGain.gain.value = 0.08;
    } else {
      oscA.type = 'sine';
      oscB.type = 'sine';
      oscA.frequency.value = 196;
      oscB.frequency.value = 294;
      lfo.frequency.value = 0.6;
      lfoGain.gain.value = 0.04;
    }

    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = bed === 'pulse' ? 920 : 620;

    oscA.connect(filter);
    oscB.connect(filter);
    filter.connect(master);
    lfo.connect(lfoGain);
    lfoGain.connect(master.gain);

    oscA.start();
    oscB.start();
    lfo.start();

    const timer = window.setTimeout(() => {
      try {
        oscA.stop();
        oscB.stop();
        lfo.stop();
        void ctx.close();
      } catch {
        // already stopped
      }
    }, Math.max(1000, durationSec * 1000 + 250));

    return {
      stream: dest.stream,
      stop: () => {
        window.clearTimeout(timer);
        try {
          oscA.stop();
          oscB.stop();
          lfo.stop();
          void ctx.close();
        } catch {
          // already closed
        }
      },
    };
  } catch {
    return null;
  }
}

export function VideoStudio({ spec, onChange, limits }: VideoStudioProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const imgRef = useRef<HTMLImageElement | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const videoUrlRef = useRef<string | null>(null);
  const playheadRef = useRef(0);
  const lastFrameRef = useRef(0);
  const timeReadoutRef = useRef<HTMLSpanElement | null>(null);
  const scrubberRef = useRef<HTMLInputElement | null>(null);

  const [hasUploadedVideo, setHasUploadedVideo] = useState(false);
  const [mediaInfo, setMediaInfo] = useState<VideoBinaryHeaderInfo | null>(null);
  const [playing, setPlaying] = useState(true);
  const [recording, setRecording] = useState(false);
  const [exportMenuOpen, setExportMenuOpen] = useState(false);
  const [colorOpen, setColorOpen] = useState(false);
  const [storyboardOpen, setStoryboardOpen] = useState(false);
  const [selectedShotIdx, setSelectedShotIdx] = useState(0);
  const [status, setStatus] = useState('');

  const dims = spec.aspectRatio === '9:16' ? { w: 450, h: 800 } : { w: 800, h: 450 };
  const activePreset = useMemo(
    () => VIDEO_STYLE_PRESETS.find((p) => p.id === spec.stylePreset) ?? VIDEO_STYLE_PRESETS[0],
    [spec.stylePreset],
  );
  const shots = useMemo(
    () => (spec.shots && spec.shots.length > 0 ? spec.shots : generateVideoShots([], spec.title, spec.durationSec)),
    [spec.shots, spec.title, spec.durationSec],
  );
  const totalDuration = useMemo(() => getTimelineDuration(shots), [shots]);
  const safeSelectedIdx = Math.min(selectedShotIdx, Math.max(0, shots.length - 1));
  const exportCaps = useMemo(() => detectVideoExportCapabilities(), []);

  const brightness = spec.brightness ?? 1;
  const contrast = spec.contrast ?? 1;
  const saturation = spec.saturation ?? 1;
  const speed = spec.speed ?? 1;
  const captionPosition: VideoCaptionPosition = spec.captionPosition ?? 'bottom';
  const audioBed: VideoAudioBed = spec.audioBed ?? 'ambient';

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
    lastFrameRef.current = performance.now();
    const minFrameMs = 1000 / Math.max(24, limits?.videoFpsCap ?? 30);
    const hasCustomFilter = brightness !== 1 || contrast !== 1 || saturation !== 1;
    const filterCss = hasCustomFilter
      ? `brightness(${brightness}) contrast(${contrast}) saturate(${saturation})`
      : 'none';

    const drawFrame = (now: number) => {
      const rawMs = now - lastFrameRef.current;
      if (playing && rawMs < minFrameMs && lastFrameRef.current !== now) {
        raf = requestAnimationFrame(drawFrame);
        return;
      }
      const dt = Math.min(0.1, Math.max(0, rawMs / 1000));
      lastFrameRef.current = now;
      if (playing) {
        playheadRef.current = (playheadRef.current + dt * speed) % totalDuration;
      }

      const elapsed = playheadRef.current;
      const t = elapsed / totalDuration;
      const w = canvas.width;
      const h = canvas.height;
      const { index: activeShotIdx, shot: activeShot, localT: shotLocalT } = resolveShotAtTime(shots, elapsed);

      // Update lightweight DOM readout/scrubber without React re-render per frame
      if (timeReadoutRef.current) {
        timeReadoutRef.current.textContent = `${formatTimecodeShort(elapsed)} / ${formatTimecodeShort(totalDuration)}`;
      }
      if (scrubberRef.current && document.activeElement !== scrubberRef.current) {
        scrubberRef.current.value = String(elapsed.toFixed(2));
      }

      ctx.save();
      if (hasCustomFilter) ctx.filter = filterCss;
      ctx.fillStyle = spec.bgColor;
      ctx.fillRect(0, 0, w, h);

      const cam = computeCameraTransform(activeShot.cameraMotion, shotLocalT);

      if (videoRef.current && videoRef.current.readyState >= 2) {
        const vid = videoRef.current;
        const drawRatio = Math.max(w / (vid.videoWidth || w), h / (vid.videoHeight || h)) * cam.scale;
        const dw = (vid.videoWidth || w) * drawRatio;
        const dh = (vid.videoHeight || h) * drawRatio;
        ctx.drawImage(vid, (w - dw) * 0.5 + w * cam.shiftX, (h - dh) * 0.5, dw, dh);
      } else if (imgRef.current) {
        const img = imgRef.current;
        const drawRatio = Math.max(w / img.width, h / img.height) * cam.scale;
        const dw = img.width * drawRatio;
        const dh = img.height * drawRatio;
        ctx.drawImage(img, (w - dw) * 0.5 + w * cam.shiftX, (h - dh) * 0.5, dw, dh);
      } else {
        const phaseOffset = activeShotIdx * 1.4;
        const orbX = w * (0.72 + Math.sin(t * Math.PI * 2 + phaseOffset) * 0.1 + cam.shiftX);
        const orbY = h * (0.4 + Math.cos(t * Math.PI * 2 + phaseOffset) * 0.06);
        const rad = Math.min(w, h) * 0.34 * cam.scale;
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
            const phase = t * Math.PI * 2 + i * 0.5 + phaseOffset;
            const bh = (0.14 + (Math.sin(phase) * 0.5 + 0.5) * 0.32) * h;
            ctx.globalAlpha = 0.28;
            ctx.fillRect(w * 0.1 + i * bw * 1.9, h - bh, bw, bh);
          }
          ctx.globalAlpha = 1;
        }
      }
      ctx.restore();

      // Cinematic color grade tint & vignette
      ctx.fillStyle = activePreset.tint;
      ctx.fillRect(0, 0, w, h);
      if (activePreset.vignette > 0) {
        const vig = ctx.createRadialGradient(w * 0.5, h * 0.5, Math.min(w, h) * 0.3, w * 0.5, h * 0.5, Math.max(w, h) * 0.72);
        vig.addColorStop(0, 'rgba(0,0,0,0)');
        vig.addColorStop(1, `rgba(0,0,0,${activePreset.vignette})`);
        ctx.fillStyle = vig;
        ctx.fillRect(0, 0, w, h);
      }

      const hex = spec.bgColor.replace('#', '');
      const fullHex = hex.length === 3 ? hex.split('').map((c) => c + c).join('') : hex;
      const r = parseInt(fullHex.slice(0, 2) || '11', 16);
      const g = parseInt(fullHex.slice(2, 4) || '18', 16);
      const b = parseInt(fullHex.slice(4, 6) || '27', 16);
      const lum = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
      const fgColor = hasUploadedVideo || imgRef.current || lum < 0.55 ? '#FFFFFF' : '#14181F';

      const slideX = activeShot.transition === 'slide' ? Math.max(0, 1 - shotLocalT * 4.5) * 28 : 0;
      const alpha = activeShot.transition === 'cut' ? 1 : Math.min(1, shotLocalT * 4.5 + 0.28);
      const lift = Math.max(0, 1 - shotLocalT * 3.5) * 16;
      const padX = w * 0.08 + slideX;
      const maxTextW = w * 0.84;

      ctx.globalAlpha = alpha;
      ctx.fillStyle = fgColor;
      const titleSize = Math.round(Math.min(w, h) * 0.088);
      ctx.font = `700 ${titleSize}px "Plus Jakarta Sans", system-ui, sans-serif`;
      const titleLines = drawWrappedText(
        ctx,
        activeShotIdx === 0 ? spec.title : activeShot.caption,
        padX,
        h * 0.44 + lift,
        maxTextW,
        titleSize * 1.12,
        3,
      );
      ctx.globalAlpha = alpha * 0.84;
      const subSize = Math.max(14, Math.round(titleSize * 0.36));
      ctx.font = `500 ${subSize}px "Plus Jakarta Sans", system-ui, sans-serif`;
      drawWrappedText(
        ctx,
        activeShotIdx === 0 ? spec.subtitle : activeShot.visualNote,
        padX,
        h * 0.44 + lift + titleLines * titleSize * 1.12 + subSize * 0.45,
        maxTextW,
        subSize * 1.32,
        2,
      );
      ctx.globalAlpha = 1;

      // Shot counter badge
      if (shots.length > 1) {
        ctx.fillStyle = 'rgba(0,0,0,0.48)';
        ctx.fillRect(w * 0.06, h * 0.045, 58, 24);
        ctx.fillStyle = '#FFFFFF';
        ctx.font = '600 12px "Plus Jakarta Sans", system-ui, sans-serif';
        ctx.fillText(`${activeShotIdx + 1} / ${shots.length}`, w * 0.06 + 12, h * 0.045 + 16);
      }

      // Burned-in synchronized subtitle caption bar
      if (spec.showSubtitles !== false && activeShot.caption.trim()) {
        const capSize = Math.max(14, Math.round(Math.min(w, h) * 0.036));
        ctx.font = `600 ${capSize}px "Plus Jakarta Sans", system-ui, sans-serif`;
        const capH = capSize * 2.1;
        const rect = resolveCaptionRect(captionPosition, w, h, capH);
        ctx.fillStyle = 'rgba(0,0,0,0.62)';
        ctx.fillRect(rect.x, rect.y, rect.w, rect.h);
        ctx.fillStyle = '#FFFFFF';
        drawWrappedText(
          ctx,
          activeShot.caption,
          w * 0.5,
          rect.y + capSize * 1.35,
          w * 0.78,
          capSize * 1.2,
          1,
          'center',
        );
      }

      // Progress hairline
      ctx.fillStyle = spec.accentColor;
      ctx.fillRect(0, h - 5, w * t, 5);

      if (playing) {
        raf = requestAnimationFrame(drawFrame);
      }
    };

    raf = requestAnimationFrame(drawFrame);
    return () => cancelAnimationFrame(raf);
  }, [playing, spec, hasUploadedVideo, activePreset, shots, totalDuration, brightness, contrast, saturation, speed, captionPosition, limits?.videoFpsCap]);

  useEffect(() => {
    return () => {
      if (videoUrlRef.current) URL.revokeObjectURL(videoUrlRef.current);
    };
  }, []);

  const commitShots = (nextShots: VideoShot[]) => {
    onChange({
      ...spec,
      shots: nextShots,
      durationSec: Math.round(getTimelineDuration(nextShots)),
    });
  };

  const handleUploadMedia = async (file: File | null) => {
    if (!file) return;
    if (file.type.startsWith('video/')) {
      try {
        const head = new Uint8Array(await file.slice(0, 128).arrayBuffer());
        setMediaInfo(inspectVideoBinaryHeader(head, file.name));
      } catch {
        setMediaInfo(null);
      }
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
    setMediaInfo(null);
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        onChange({ ...spec, sourceImageDataUrl: reader.result });
        setStatus(`Loaded image ${file.name}.`);
      }
    };
    reader.readAsDataURL(file);
  };

  const handleImportSubtitles = async (file: File | null) => {
    if (!file) return;
    const text = await file.text();
    const imported = parseSubtitlesToShots(text);
    if (imported.length === 0) {
      setStatus('No valid SRT/WebVTT cues found.');
      return;
    }
    commitShots(imported);
    setSelectedShotIdx(0);
    setStatus(`Imported ${imported.length} cues from ${file.name}.`);
  };

  const handleExportVideo = async () => {
    setExportMenuOpen(false);
    const canvas = canvasRef.current;
    if (!canvas || typeof MediaRecorder === 'undefined') {
      setStatus('Video recording is not supported in this browser.');
      return;
    }
    playheadRef.current = 0;
    setPlaying(true);
    setRecording(true);
    const effectiveFps = Math.min(spec.fps, limits?.videoFpsCap ?? 60);
    const exportDur = totalDuration / Math.max(0.5, speed);
    setStatus(`Recording ${exportDur.toFixed(1)}s ${exportCaps.extension.toUpperCase()} (${effectiveFps}fps)...`);

    const stream = canvas.captureStream(effectiveFps);
    const bed = createAudioBedStream(audioBed, exportDur);
    if (bed) {
      bed.stream.getAudioTracks().forEach((tr) => stream.addTrack(tr));
    }

    const recorder = new MediaRecorder(stream, { mimeType: exportCaps.preferredMime });
    const chunks: BlobPart[] = [];
    recorder.ondataavailable = (e) => {
      if (e.data.size > 0) chunks.push(e.data);
    };
    recorder.onstop = () => {
      bed?.stop();
      const blob = new Blob(chunks, { type: exportCaps.preferredMime });
      downloadBlob(`${slugify(spec.title)}.${exportCaps.extension}`, blob);
      setRecording(false);
      setStatus(`Exported ${exportCaps.extension.toUpperCase()}${bed ? ' + audio bed' : ''}.`);
      stream.getTracks().forEach((tr) => tr.stop());
    };
    recorder.start();
    setTimeout(() => {
      if (recorder.state !== 'inactive') recorder.stop();
    }, exportDur * 1000);
  };

  const handleExportFramePng = () => {
    setExportMenuOpen(false);
    const canvas = canvasRef.current;
    if (!canvas) return;
    canvas.toBlob((blob) => {
      if (blob) {
        downloadBlob(`${slugify(spec.title)}-frame.png`, blob);
        setStatus('Exported frame PNG.');
      }
    }, 'image/png');
  };

  const jumpToShot = (idx: number) => {
    let start = 0;
    for (let i = 0; i < idx; i++) start += Math.max(0.5, shots[i].durationSec);
    playheadRef.current = start;
    setSelectedShotIdx(idx);
  };

  const updateShot = (idx: number, patch: Partial<VideoShot>) => {
    const chars = spec.characters ?? [];
    commitShots(shots.map((s, i) => {
      if (i !== idx) return s;
      const merged = { ...s, ...patch };
      if (chars.length > 0 && ('framing' in patch || 'cameraMotion' in patch || 'speaker' in patch || 'dialogue' in patch || 'visualNote' in patch)) {
        return { ...merged, ...compileShotPrompts(merged, chars, spec.stylePreset) };
      }
      return merged;
    }));
  };

  const handleGenerateDrama = () => {
    const nextSeed = (spec.seed ?? 1337) + 17;
    const keywords = spec.title.split(/\s+/).filter((w) => w.length > 2).slice(0, 4);
    const drama = generateDramaScriptAndBible(
      `${spec.title} ${spec.subtitle}`,
      spec.title,
      keywords,
      Math.max(10, spec.durationSec),
      nextSeed,
      spec.stylePreset ?? 'moody_drama',
    );
    onChange({
      ...spec,
      seed: nextSeed,
      characters: drama.characters,
      shots: drama.shots,
      durationSec: Math.round(getTimelineDuration(drama.shots)),
      episodeNumber: spec.episodeNumber ?? 1,
      scriptSummary: drama.scriptSummary,
    });
    setStoryboardOpen(true);
    setSelectedShotIdx(0);
    setStatus(`Generated ${drama.shots.length}-shot drama bible (${drama.characters.map((c) => c.name).join(' & ')}).`);
  };

  const addShot = () => {
    if (shots.length >= 12) return;
    const next = [
      ...shots,
      {
        id: `shot_${Date.now().toString(36)}`,
        durationSec: 3,
        caption: `Scene ${shots.length + 1}`,
        visualNote: 'Clean motion beat',
        transition: 'fade' as const,
        cameraMotion: 'zoom-in' as const,
      },
    ];
    commitShots(next);
    setSelectedShotIdx(next.length - 1);
  };

  const removeShot = (idx: number) => {
    if (shots.length <= 1) return;
    const next = shots.filter((_, i) => i !== idx);
    commitShots(next);
    setSelectedShotIdx(Math.max(0, Math.min(safeSelectedIdx, next.length - 1)));
  };

  const handleNarrate = () => {
    const script = shots.map((s) => s.caption.trim()).filter(Boolean).join('. ');
    if (!speakText(script || spec.title)) {
      setStatus('Speech narration is not supported in this browser.');
    }
  };

  return (
    <div className="grid min-w-0 gap-6 lg:grid-cols-[1fr_320px]">
      <div className="flex min-w-0 flex-col gap-3">
        {/* Clean Primary Toolbar */}
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => setPlaying((p) => !p)}
              className="min-h-[40px] rounded-lg border border-neutral-200 px-2.5 text-sm font-medium hover:bg-neutral-100 sm:px-3 dark:border-neutral-700 dark:hover:bg-neutral-800 flex items-center gap-1.5"
            >
              {playing ? <Pause className="h-4 w-4" /> : <Play className="h-4 w-4" />}
              {playing ? 'Pause' : 'Play'}
            </button>
            <label className="min-h-[40px] cursor-pointer rounded-lg border border-neutral-200 px-2.5 text-sm font-medium hover:bg-neutral-100 sm:px-3 dark:border-neutral-700 dark:hover:bg-neutral-800 flex items-center gap-1.5">
              <Upload className="h-4 w-4" /> Upload
              <input
                type="file"
                accept="video/*,image/*"
                className="hidden"
                aria-label="Upload video or image file"
                onChange={(e) => {
                  void handleUploadMedia(e.target.files?.[0] ?? null);
                  e.currentTarget.value = '';
                }}
              />
            </label>
          </div>

          <div className="relative">
            <button
              type="button"
              disabled={recording}
              aria-expanded={exportMenuOpen}
              onClick={() => setExportMenuOpen((o) => !o)}
              className="min-h-[40px] rounded-lg bg-blue-700 px-3 text-sm font-medium text-white hover:bg-blue-800 disabled:opacity-60 sm:px-3.5 dark:bg-blue-600 flex items-center gap-1"
            >
              <Download className="h-4 w-4" />
              {recording ? 'Rec...' : 'Export'}
              <ChevronDown className="h-3.5 w-3.5" />
            </button>
            {exportMenuOpen && (
              <div className="absolute right-0 top-12 z-20 w-44 rounded-xl border border-neutral-200 bg-white p-1.5 shadow-lg dark:border-neutral-700 dark:bg-[#161B20]">
                <button
                  type="button"
                  onClick={handleExportVideo}
                  className="flex min-h-[38px] w-full items-center justify-between rounded-lg px-3 text-left text-xs font-medium hover:bg-neutral-100 dark:hover:bg-neutral-800"
                >
                  <span>Video ({exportCaps.extension.toUpperCase()})</span>
                </button>
                <button
                  type="button"
                  onClick={handleExportFramePng}
                  className="flex min-h-[38px] w-full items-center justify-between rounded-lg px-3 text-left text-xs font-medium hover:bg-neutral-100 dark:hover:bg-neutral-800"
                >
                  <span>Frame PNG</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setExportMenuOpen(false);
                    downloadTextFile(`${slugify(spec.title)}.srt`, buildSrtSubtitles(shots), 'text/plain;charset=utf-8');
                  }}
                  className="flex min-h-[38px] w-full items-center justify-between rounded-lg px-3 text-left text-xs font-medium hover:bg-neutral-100 dark:hover:bg-neutral-800"
                >
                  <span>Subtitles (.SRT)</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setExportMenuOpen(false);
                    downloadTextFile(`${slugify(spec.title)}.vtt`, buildVttSubtitles(shots), 'text/vtt;charset=utf-8');
                  }}
                  className="flex min-h-[38px] w-full items-center justify-between rounded-lg px-3 text-left text-xs font-medium hover:bg-neutral-100 dark:hover:bg-neutral-800"
                >
                  <span>Subtitles (.VTT)</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setExportMenuOpen(false);
                    downloadTextFile(`${slugify(spec.title)}.edl`, buildEdlTimelineText(spec.title, shots, spec.fps), 'text/plain;charset=utf-8');
                  }}
                  className="flex min-h-[38px] w-full items-center justify-between rounded-lg px-3 text-left text-xs font-medium hover:bg-neutral-100 dark:hover:bg-neutral-800"
                >
                  <span>Timeline (.EDL)</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setExportMenuOpen(false);
                    downloadTextFile(
                      `${slugify(spec.title)}-script.txt`,
                      buildDialogueScriptText(spec.title, spec.characters ?? [], shots, spec.episodeNumber ?? 1),
                      'text/plain;charset=utf-8',
                    );
                    setStatus('Exported drama script (.TXT).');
                  }}
                  className="flex min-h-[38px] w-full items-center justify-between rounded-lg px-3 text-left text-xs font-medium hover:bg-neutral-100 dark:hover:bg-neutral-800"
                >
                  <span>Script (.TXT)</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setExportMenuOpen(false);
                    downloadTextFile(
                      `${slugify(spec.title)}-drama.json`,
                      exportDramaScriptJson({ ...spec, shots }),
                      'application/json',
                    );
                    setStatus('Exported drama bundle (.JSON).');
                  }}
                  className="flex min-h-[38px] w-full items-center justify-between rounded-lg px-3 text-left text-xs font-medium hover:bg-neutral-100 dark:hover:bg-neutral-800"
                >
                  <span>Drama (.JSON)</span>
                </button>
              </div>
            )}
          </div>
        </div>

        {/* Canvas Viewport */}
        <div className="flex items-center justify-center rounded-xl border border-neutral-200 bg-neutral-100 p-4 dark:border-neutral-800 dark:bg-neutral-900/60">
          <canvas
            ref={canvasRef}
            width={dims.w}
            height={dims.h}
            className={`max-h-[460px] rounded-lg shadow-sm ${spec.aspectRatio === '9:16' ? 'w-auto h-[420px]' : 'w-full max-w-[740px] h-auto'}`}
          />
        </div>

        {/* Compact NLE Timeline Scrubber + Shot Track */}
        <div className="min-w-0 space-y-2 overflow-hidden rounded-xl border border-neutral-200 bg-white p-3 dark:border-neutral-800 dark:bg-[#161B20]">
          <div className="flex items-center justify-between gap-2 text-xs text-neutral-500">
            <span ref={timeReadoutRef} className="font-mono tabular-nums">
              00:00.0 / {formatTimecodeShort(totalDuration)}
            </span>
            <div className="flex items-center gap-1">
              <button
                type="button"
                title="Split selected shot"
                aria-label="Split selected shot"
                onClick={() => commitShots(splitShotAt(shots, safeSelectedIdx, 0.5))}
                className="inline-flex min-h-[32px] items-center gap-1 rounded-md border border-neutral-200 px-2 hover:bg-neutral-100 dark:border-neutral-700 dark:hover:bg-neutral-800"
              >
                <Scissors className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">Split</span>
              </button>
              <button
                type="button"
                title="Duplicate selected shot"
                aria-label="Duplicate selected shot"
                onClick={() => commitShots(duplicateShot(shots, safeSelectedIdx))}
                className="inline-flex min-h-[32px] items-center rounded-md border border-neutral-200 px-2 hover:bg-neutral-100 dark:border-neutral-700 dark:hover:bg-neutral-800"
              >
                <Copy className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                title="Move shot left"
                aria-label="Move shot left"
                disabled={safeSelectedIdx === 0}
                onClick={() => {
                  commitShots(moveShot(shots, safeSelectedIdx, safeSelectedIdx - 1));
                  setSelectedShotIdx(Math.max(0, safeSelectedIdx - 1));
                }}
                className="inline-flex min-h-[32px] items-center rounded-md border border-neutral-200 px-1.5 hover:bg-neutral-100 disabled:opacity-40 dark:border-neutral-700 dark:hover:bg-neutral-800"
              >
                <ArrowLeft className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                title="Move shot right"
                aria-label="Move shot right"
                disabled={safeSelectedIdx >= shots.length - 1}
                onClick={() => {
                  commitShots(moveShot(shots, safeSelectedIdx, safeSelectedIdx + 1));
                  setSelectedShotIdx(Math.min(shots.length - 1, safeSelectedIdx + 1));
                }}
                className="inline-flex min-h-[32px] items-center rounded-md border border-neutral-200 px-1.5 hover:bg-neutral-100 disabled:opacity-40 dark:border-neutral-700 dark:hover:bg-neutral-800"
              >
                <ArrowRight className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                title="Add shot"
                aria-label="Add shot"
                onClick={addShot}
                className="inline-flex min-h-[32px] items-center rounded-md border border-neutral-200 px-2 hover:bg-neutral-100 dark:border-neutral-700 dark:hover:bg-neutral-800"
              >
                <Plus className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>

          <input
            ref={scrubberRef}
            type="range"
            aria-label="Video timeline playhead"
            min={0}
            max={totalDuration}
            step={0.05}
            defaultValue={0}
            onChange={(e) => {
              const next = Number(e.target.value);
              playheadRef.current = next;
              const hit = resolveShotAtTime(shots, next);
              setSelectedShotIdx(hit.index);
            }}
            className="studio-slider w-full"
          />

          <div className="flex w-full min-w-0 gap-1 overflow-x-auto pb-0.5">
            {shots.map((shot, idx) => {
              const weight = Math.max(1, Math.round(shot.durationSec * 10));
              const active = idx === safeSelectedIdx;
              return (
                <button
                  key={shot.id}
                  type="button"
                  onClick={() => jumpToShot(idx)}
                  style={{ flexGrow: weight, flexBasis: 0 }}
                  className={`min-h-[36px] min-w-[64px] shrink-0 truncate rounded-lg border px-2 text-left text-[11px] font-medium transition-colors ${
                    active
                      ? 'border-blue-700 bg-blue-50 text-blue-800 dark:border-blue-500 dark:bg-blue-950/60 dark:text-blue-200'
                      : 'border-neutral-200 bg-neutral-50 text-neutral-600 hover:bg-neutral-100 dark:border-neutral-700 dark:bg-neutral-900 dark:text-neutral-300'
                  }`}
                >
                  {idx + 1}. {shot.caption.slice(0, 14) || 'Shot'}
                </button>
              );
            })}
          </div>
        </div>

        {(status || mediaInfo?.ok) && (
          <p className="text-xs text-neutral-600 dark:text-neutral-400">
            {mediaInfo?.ok ? `${mediaInfo.note}${status ? ` · ${status}` : ''}` : status}
          </p>
        )}
      </div>

      {/* Right / Bottom Inspector */}
      <aside className="min-w-0 space-y-4 rounded-xl border border-neutral-200 bg-white p-4 dark:border-neutral-800 dark:bg-[#161B20]">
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
            <span className="text-xs text-neutral-500">Style Grade</span>
            <select
              aria-label="Cinematic style preset"
              value={activePreset.id}
              onChange={(e) => onChange({ ...spec, stylePreset: e.target.value })}
              className="mt-1 min-h-[42px] w-full rounded-lg border border-neutral-200 bg-transparent px-2.5 text-sm dark:border-neutral-700"
            >
              {VIDEO_STYLE_PRESETS.map((p) => (
                <option key={p.id} value={p.id}>{p.label}</option>
              ))}
            </select>
          </label>
        </div>

        <div className="grid grid-cols-3 gap-2">
          <label className="block">
            <span className="text-xs text-neutral-500">Motion</span>
            <select
              value={spec.style}
              onChange={(e) => onChange({ ...spec, style: e.target.value as VideoSpec['style'] })}
              className="mt-1 min-h-[40px] w-full rounded-lg border border-neutral-200 bg-transparent px-1.5 text-xs dark:border-neutral-700"
            >
              <option value="kinetic">Kinetic</option>
              <option value="horizon">Horizon</option>
              <option value="pulse">Pulse</option>
              <option value="editorial">Editorial</option>
            </select>
          </label>
          <label className="block">
            <span className="text-xs text-neutral-500">Speed</span>
            <select
              aria-label="Playback speed"
              value={speed}
              onChange={(e) => onChange({ ...spec, speed: Number(e.target.value) })}
              className="mt-1 min-h-[40px] w-full rounded-lg border border-neutral-200 bg-transparent px-1.5 text-xs dark:border-neutral-700"
            >
              <option value={0.5}>0.5x</option>
              <option value={1}>1x</option>
              <option value={1.25}>1.25x</option>
              <option value={1.5}>1.5x</option>
              <option value={2}>2x</option>
            </select>
          </label>
          <label className="block">
            <span className="text-xs text-neutral-500">Audio</span>
            <select
              aria-label="Background audio bed"
              value={audioBed}
              onChange={(e) => onChange({ ...spec, audioBed: e.target.value as VideoAudioBed })}
              className="mt-1 min-h-[40px] w-full rounded-lg border border-neutral-200 bg-transparent px-1.5 text-xs dark:border-neutral-700"
            >
              <option value="none">Mute</option>
              <option value="ambient">Ambient</option>
              <option value="pulse">Pulse</option>
              <option value="warm">Warm</option>
            </select>
          </label>
        </div>

        {/* Collapsible Color Grading */}
        <div className="border-t border-neutral-100 pt-3 dark:border-neutral-800">
          <button
            type="button"
            aria-expanded={colorOpen}
            onClick={() => setColorOpen((o) => !o)}
            className="flex min-h-[40px] w-full items-center justify-between rounded-lg border border-neutral-200 px-3 text-xs font-semibold hover:bg-neutral-50 dark:border-neutral-700 dark:hover:bg-neutral-800"
          >
            <span>Color & Exposure</span>
            {colorOpen ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
          </button>
          {colorOpen && (
            <div className="mt-3 space-y-2.5 text-xs">
              <label className="block">
                <div className="flex justify-between text-neutral-500">
                  <span>Brightness</span>
                  <span className="font-mono tabular-nums">{brightness.toFixed(2)}</span>
                </div>
                <input
                  type="range"
                  min={0.6}
                  max={1.4}
                  step={0.02}
                  value={brightness}
                  onChange={(e) => onChange({ ...spec, brightness: Number(e.target.value) })}
                  className="studio-slider mt-1 w-full"
                />
              </label>
              <label className="block">
                <div className="flex justify-between text-neutral-500">
                  <span>Contrast</span>
                  <span className="font-mono tabular-nums">{contrast.toFixed(2)}</span>
                </div>
                <input
                  type="range"
                  min={0.6}
                  max={1.5}
                  step={0.02}
                  value={contrast}
                  onChange={(e) => onChange({ ...spec, contrast: Number(e.target.value) })}
                  className="studio-slider mt-1 w-full"
                />
              </label>
              <label className="block">
                <div className="flex justify-between text-neutral-500">
                  <span>Saturation</span>
                  <span className="font-mono tabular-nums">{saturation.toFixed(2)}</span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={1.8}
                  step={0.05}
                  value={saturation}
                  onChange={(e) => onChange({ ...spec, saturation: Number(e.target.value) })}
                  className="studio-slider mt-1 w-full"
                />
              </label>
              <button
                type="button"
                onClick={() => onChange({ ...spec, brightness: 1, contrast: 1, saturation: 1 })}
                className="min-h-[32px] w-full rounded-lg border border-neutral-200 text-xs font-medium hover:bg-neutral-50 dark:border-neutral-700 dark:hover:bg-neutral-800"
              >
                Reset Color
              </button>
            </div>
          )}
        </div>

        {/* Collapsible Storyboard & Captions */}
        <div className="border-t border-neutral-100 pt-3 dark:border-neutral-800">
          <button
            type="button"
            aria-expanded={storyboardOpen}
            onClick={() => setStoryboardOpen((o) => !o)}
            className="flex min-h-[40px] w-full items-center justify-between rounded-lg border border-neutral-200 px-3 text-xs font-semibold hover:bg-neutral-50 dark:border-neutral-700 dark:hover:bg-neutral-800"
          >
            <span>Storyboard & Captions ({shots.length})</span>
            {storyboardOpen ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
          </button>

          {storyboardOpen && (
            <div className="mt-3 space-y-3">
              <div className="flex flex-wrap items-center gap-1.5">
                <label className="flex items-center gap-1.5 rounded-lg border border-neutral-200 px-2.5 py-1.5 text-xs dark:border-neutral-700">
                  <input
                    type="checkbox"
                    checked={spec.showSubtitles !== false}
                    onChange={(e) => onChange({ ...spec, showSubtitles: e.target.checked })}
                  />
                  Captions
                </label>
                <select
                  aria-label="Caption position"
                  value={captionPosition}
                  onChange={(e) => onChange({ ...spec, captionPosition: e.target.value as VideoCaptionPosition })}
                  className="min-h-[32px] rounded-lg border border-neutral-200 bg-transparent px-2 text-xs dark:border-neutral-700"
                >
                  <option value="bottom">Bottom</option>
                  <option value="center">Center</option>
                  <option value="top">Top</option>
                </select>
                <button
                  type="button"
                  onClick={handleNarrate}
                  className="inline-flex min-h-[32px] items-center gap-1 rounded-lg border border-neutral-200 px-2.5 text-xs font-medium hover:bg-neutral-100 dark:border-neutral-700 dark:hover:bg-neutral-800"
                >
                  <Volume2 className="h-3.5 w-3.5" /> Narrate
                </button>
                <label className="inline-flex min-h-[32px] cursor-pointer items-center gap-1 rounded-lg border border-neutral-200 px-2.5 text-xs font-medium hover:bg-neutral-100 dark:border-neutral-700 dark:hover:bg-neutral-800">
                  Import SRT/VTT
                  <input
                    type="file"
                    accept=".srt,.vtt,text/vtt,text/plain"
                    className="hidden"
                    onChange={(e) => {
                      void handleImportSubtitles(e.target.files?.[0] ?? null);
                      e.currentTarget.value = '';
                    }}
                  />
                </label>
                <button
                  type="button"
                  onClick={handleGenerateDrama}
                  className="inline-flex min-h-[32px] items-center gap-1 rounded-lg bg-blue-700 px-2.5 text-xs font-medium text-white hover:bg-blue-800"
                >
                  Auto Drama
                </button>
              </div>

              {spec.characters && spec.characters.length > 0 && (
                <div className="space-y-1.5 rounded-lg border border-neutral-200 bg-neutral-50 p-2 text-[11px] dark:border-neutral-700 dark:bg-neutral-900/60">
                  <div className="font-semibold text-neutral-700 dark:text-neutral-200">
                    Character Bible (Ep {spec.episodeNumber ?? 1})
                  </div>
                  {spec.characters.map((ch) => (
                    <div key={ch.id} className="text-neutral-600 dark:text-neutral-400">
                      <span className="font-semibold text-neutral-900 dark:text-neutral-100">{ch.name}:</span>{' '}
                      {ch.outfit} · {ch.voiceTone}
                    </div>
                  ))}
                </div>
              )}

              <div className="space-y-2">
                {shots.map((shot, idx) => (
                  <div
                    key={shot.id}
                    className={`space-y-1.5 rounded-lg border p-2.5 ${
                      idx === safeSelectedIdx
                        ? 'border-blue-600/70 bg-blue-50/40 dark:bg-blue-950/20'
                        : 'border-neutral-200/80 dark:border-neutral-700'
                    }`}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-1 text-[11px] text-neutral-500">
                      <button type="button" onClick={() => jumpToShot(idx)} className="font-semibold hover:underline">
                        Shot {idx + 1}
                      </button>
                      <div className="flex flex-wrap items-center gap-1">
                        <input
                          type="number"
                          min={0.5}
                          max={20}
                          step={0.5}
                          aria-label={`Shot ${idx + 1} duration`}
                          value={shot.durationSec}
                          onChange={(e) => updateShot(idx, { durationSec: Math.max(0.5, Number(e.target.value) || 2) })}
                          className="w-11 rounded border border-neutral-200 bg-transparent px-1 py-0.5 text-center dark:border-neutral-700"
                        />
                        <span>s</span>
                        <select
                          aria-label={`Shot ${idx + 1} framing`}
                          value={shot.framing ?? 'medium'}
                          onChange={(e) => updateShot(idx, { framing: e.target.value as VideoShotFraming })}
                          className="rounded border border-neutral-200 bg-transparent px-1 py-0.5 capitalize dark:border-neutral-700"
                        >
                          {VIDEO_SHOT_FRAMINGS.map((fr) => (
                            <option key={fr} value={fr}>{fr.replace('-', ' ')}</option>
                          ))}
                        </select>
                        <select
                          aria-label={`Shot ${idx + 1} transition`}
                          value={shot.transition}
                          onChange={(e) => updateShot(idx, { transition: e.target.value as VideoShot['transition'] })}
                          className="rounded border border-neutral-200 bg-transparent px-1 py-0.5 dark:border-neutral-700"
                        >
                          <option value="fade">Fade</option>
                          <option value="slide">Slide</option>
                          <option value="cut">Cut</option>
                        </select>
                        <select
                          aria-label={`Shot ${idx + 1} camera motion`}
                          value={shot.cameraMotion ?? 'zoom-in'}
                          onChange={(e) => updateShot(idx, { cameraMotion: e.target.value as VideoCameraMotion })}
                          className="rounded border border-neutral-200 bg-transparent px-1 py-0.5 dark:border-neutral-700"
                        >
                          <option value="static">Still</option>
                          <option value="zoom-in">Zoom In</option>
                          <option value="zoom-out">Zoom Out</option>
                          <option value="pan-left">Pan L</option>
                          <option value="pan-right">Pan R</option>
                        </select>
                        {shots.length > 1 && (
                          <button
                            type="button"
                            aria-label={`Delete shot ${idx + 1}`}
                            onClick={() => removeShot(idx)}
                            className="text-neutral-400 hover:text-red-500"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        )}
                      </div>
                    </div>
                    <input
                      type="text"
                      aria-label={`Shot ${idx + 1} caption`}
                      value={shot.caption}
                      onChange={(e) => updateShot(idx, { caption: e.target.value })}
                      className="w-full rounded border border-neutral-200 bg-transparent px-2 py-1 text-xs dark:border-neutral-700"
                    />
                    <input
                      type="text"
                      aria-label={`Shot ${idx + 1} dialogue`}
                      placeholder="Dialogue line (optional)"
                      value={shot.dialogue ?? ''}
                      onChange={(e) => updateShot(idx, { dialogue: e.target.value })}
                      className="w-full rounded border border-neutral-200 bg-transparent px-2 py-1 text-[11px] text-neutral-700 dark:border-neutral-700 dark:text-neutral-200"
                    />
                    {(shot.imagePrompt || shot.videoPrompt) && (
                      <details className="text-[11px] text-neutral-500">
                        <summary className="cursor-pointer select-none font-medium text-neutral-600 hover:text-neutral-900 dark:text-neutral-400 dark:hover:text-neutral-100">
                          Dual Prompts (Image &amp; Video)
                        </summary>
                        <div className="mt-1 space-y-1 rounded bg-neutral-100/80 p-1.5 font-mono text-[10px] leading-snug text-neutral-700 dark:bg-neutral-900 dark:text-neutral-300">
                          {shot.imagePrompt && <div><span className="font-bold">IMG:</span> {shot.imagePrompt}</div>}
                          {shot.videoPrompt && <div><span className="font-bold">VID:</span> {shot.videoPrompt}</div>}
                        </div>
                      </details>
                    )}
                  </div>
                ))}
              </div>
            </div>
          )}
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
