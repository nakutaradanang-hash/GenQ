import type {
  VideoCameraMotion,
  VideoCaptionPosition,
  VideoShot,
} from '../types/studio';

export interface VideoStylePreset {
  id: string;
  label: string;
  category: 'photographic' | 'cinematic' | 'painting';
  tint: string;
  vignette: number;
  contrast: number;
  promptHint: string;
}

/** Curated cinematic style presets adapted from agnes-video-generator (MIT). */
export const VIDEO_STYLE_PRESETS: readonly VideoStylePreset[] = [
  {
    id: 'docu_real',
    label: 'Documentary',
    category: 'photographic',
    tint: 'rgba(18, 22, 26, 0.14)',
    vignette: 0.25,
    contrast: 1.0,
    promptHint: 'natural available light, authentic framing, fine grain',
  },
  {
    id: 'golden_hour',
    label: 'Golden Hour',
    category: 'photographic',
    tint: 'rgba(217, 119, 6, 0.22)',
    vignette: 0.34,
    contrast: 1.05,
    promptHint: 'warm low-angle sunlight, long soft shadows, subtle flare',
  },
  {
    id: 'blockbuster',
    label: 'Blockbuster',
    category: 'cinematic',
    tint: 'rgba(14, 116, 144, 0.22)',
    vignette: 0.45,
    contrast: 1.12,
    promptHint: 'anamorphic feel, dramatic teal-and-orange grade, high contrast',
  },
  {
    id: 'film_noir',
    label: 'Film Noir',
    category: 'cinematic',
    tint: 'rgba(0, 0, 0, 0.42)',
    vignette: 0.58,
    contrast: 1.25,
    promptHint: 'high-contrast monochrome, deep shadows, moody classic framing',
  },
  {
    id: 'moody_drama',
    label: 'Moody Drama',
    category: 'cinematic',
    tint: 'rgba(30, 41, 59, 0.32)',
    vignette: 0.48,
    contrast: 1.08,
    promptHint: 'low-key lighting, volumetric atmosphere, muted palette',
  },
  {
    id: 'watercolor',
    label: 'Watercolor',
    category: 'painting',
    tint: 'rgba(241, 245, 249, 0.16)',
    vignette: 0.2,
    contrast: 0.94,
    promptHint: 'soft color washes, delicate texture, dreamy blending',
  },
] as const;

export function generateVideoShots(
  keywords: readonly string[],
  title: string,
  totalDurationSec = 6,
): VideoShot[] {
  const focus = keywords.join(', ') || title.toLowerCase();
  const clamped = Math.max(4, Math.min(30, totalDurationSec));
  const count = clamped >= 10 ? 3 : 2;
  const baseDur = Math.round((clamped / count) * 10) / 10;

  if (count === 2) {
    return [
      {
        id: 'shot_1',
        durationSec: baseDur,
        caption: title,
        visualNote: `Establishing shot highlighting ${focus}`,
        transition: 'fade',
        cameraMotion: 'zoom-in',
      },
      {
        id: 'shot_2',
        durationSec: Math.round((clamped - baseDur) * 10) / 10,
        caption: keywords.length ? `Focus on ${keywords.join(' · ')}` : 'Built smoothly with Karsa Studio',
        visualNote: 'Clean closing reveal with subtle motion',
        transition: 'slide',
        cameraMotion: 'pan-right',
      },
    ];
  }

  return [
    {
      id: 'shot_1',
      durationSec: baseDur,
      caption: title,
      visualNote: `Opening visual hook for ${focus}`,
      transition: 'fade',
      cameraMotion: 'zoom-in',
    },
    {
      id: 'shot_2',
      durationSec: baseDur,
      caption: keywords.length ? `Core theme: ${keywords.join(' · ')}` : 'Key story moment in motion',
      visualNote: 'Dynamic mid-scene framing with clear typography',
      transition: 'slide',
      cameraMotion: 'pan-left',
    },
    {
      id: 'shot_3',
      durationSec: Math.round((clamped - baseDur * 2) * 10) / 10,
      caption: 'Ready to share anywhere',
      visualNote: 'Resolved ending frame with subtle accent pulse',
      transition: 'fade',
      cameraMotion: 'zoom-out',
    },
  ];
}

export function getTimelineDuration(shots: readonly VideoShot[]): number {
  return Math.max(0.5, shots.reduce((sum, s) => sum + Math.max(0.5, s.durationSec), 0));
}

export function resolveShotAtTime(
  shots: readonly VideoShot[],
  timeSec: number,
): { index: number; shot: VideoShot; localT: number; localTimeSec: number; startSec: number } {
  const total = getTimelineDuration(shots);
  const clamped = ((timeSec % total) + total) % total;
  let acc = 0;
  for (let i = 0; i < shots.length; i++) {
    const dur = Math.max(0.5, shots[i].durationSec);
    if (clamped < acc + dur || i === shots.length - 1) {
      const localTimeSec = Math.max(0, Math.min(dur, clamped - acc));
      return { index: i, shot: shots[i], localT: localTimeSec / dur, localTimeSec, startSec: acc };
    }
    acc += dur;
  }
  const fallback = shots[0];
  return { index: 0, shot: fallback, localT: 0, localTimeSec: 0, startSec: 0 };
}

/** NLE shot operations (split, duplicate, reorder) modeled after OpenReel / FreeCut timelines. */
export function splitShotAt(
  shots: readonly VideoShot[],
  index: number,
  splitRatio = 0.5,
): VideoShot[] {
  const target = shots[index];
  if (!target || target.durationSec < 1.2 || shots.length >= 12) return [...shots];
  const r = Math.max(0.25, Math.min(0.75, splitRatio));
  const durA = Math.round(target.durationSec * r * 10) / 10;
  const durB = Math.round((target.durationSec - durA) * 10) / 10;
  if (durA < 0.5 || durB < 0.5) return [...shots];
  const partA: VideoShot = { ...target, durationSec: durA };
  const partB: VideoShot = {
    ...target,
    id: `${target.id}_b_${Date.now().toString(36)}`,
    durationSec: durB,
    visualNote: `${target.visualNote} (part 2)`,
  };
  return [...shots.slice(0, index), partA, partB, ...shots.slice(index + 1)];
}

export function duplicateShot(shots: readonly VideoShot[], index: number): VideoShot[] {
  const target = shots[index];
  if (!target || shots.length >= 12) return [...shots];
  const copy: VideoShot = {
    ...target,
    id: `${target.id}_copy_${Date.now().toString(36)}`,
  };
  return [...shots.slice(0, index + 1), copy, ...shots.slice(index + 1)];
}

export function moveShot(shots: readonly VideoShot[], from: number, to: number): VideoShot[] {
  if (from < 0 || to < 0 || from >= shots.length || to >= shots.length || from === to) {
    return [...shots];
  }
  const next = [...shots];
  const [item] = next.splice(from, 1);
  next.splice(to, 0, item);
  return next;
}

/** Pure Ken Burns camera transform for Canvas2D image/video layers. */
export function computeCameraTransform(
  motion: VideoCameraMotion | undefined,
  t: number,
): { scale: number; shiftX: number } {
  const p = Math.max(0, Math.min(1, t));
  switch (motion) {
    case 'zoom-in': return { scale: 1.0 + p * 0.14, shiftX: 0 };
    case 'zoom-out': return { scale: 1.14 - p * 0.14, shiftX: 0 };
    case 'pan-left': return { scale: 1.1, shiftX: 0.04 - p * 0.08 };
    case 'pan-right': return { scale: 1.1, shiftX: -0.04 + p * 0.08 };
    case 'static':
    default: return { scale: 1.0, shiftX: 0 };
  }
}

/** Safe subtitle rectangle resolver adapted from agnes-video-generator SubtitleRenderMixin. */
export function resolveCaptionRect(
  position: VideoCaptionPosition,
  frameW: number,
  frameH: number,
  capH: number,
): { x: number; y: number; w: number; h: number } {
  const x = frameW * 0.08;
  const w = frameW * 0.84;
  if (position === 'top') return { x, y: Math.max(48, frameH * 0.09), w, h: capH };
  if (position === 'center') return { x, y: (frameH - capH) * 0.5, w, h: capH };
  return { x, y: frameH - capH - 18, w, h: capH };
}

function formatSubtitleTime(seconds: number, separator: ',' | '.'): string {
  const safe = Math.max(0, seconds);
  const totalMs = Math.round(safe * 1000);
  const hrs = Math.floor(totalMs / 3600000);
  const mins = Math.floor((totalMs % 3600000) / 60000);
  const secs = Math.floor((totalMs % 60000) / 1000);
  const ms = totalMs % 1000;
  return `${String(hrs).padStart(2, '0')}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}${separator}${String(ms).padStart(3, '0')}`;
}

export function formatSrtTimestamp(seconds: number): string {
  return formatSubtitleTime(seconds, ',');
}

export function formatVttTimestamp(seconds: number): string {
  return formatSubtitleTime(seconds, '.');
}

export function formatTimecodeShort(seconds: number): string {
  const safe = Math.max(0, seconds);
  const mins = Math.floor(safe / 60);
  const secs = Math.floor(safe % 60);
  const tenths = Math.floor((safe - Math.floor(safe)) * 10);
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}.${tenths}`;
}

export function buildSrtSubtitles(shots: readonly VideoShot[]): string {
  let cursor = 0;
  return shots
    .map((shot, idx) => {
      const start = cursor;
      const end = cursor + Math.max(0.5, shot.durationSec);
      cursor = end;
      return `${idx + 1}\n${formatSrtTimestamp(start)} --> ${formatSrtTimestamp(end)}\n${shot.caption.trim() || 'Scene'}`;
    })
    .join('\n\n') + (shots.length ? '\n' : '');
}

export function buildVttSubtitles(shots: readonly VideoShot[]): string {
  let cursor = 0;
  const body = shots
    .map((shot) => {
      const start = cursor;
      const end = cursor + Math.max(0.5, shot.durationSec);
      cursor = end;
      return `${formatVttTimestamp(start)} --> ${formatVttTimestamp(end)}\n${shot.caption.trim() || 'Scene'}`;
    })
    .join('\n\n');
  return `WEBVTT\n\n${body}${shots.length ? '\n' : ''}`;
}

function parseTimestampSec(raw: string): number {
  const clean = raw.trim().replace(',', '.');
  const parts = clean.split(':').map(Number);
  if (parts.some((n) => !Number.isFinite(n))) return 0;
  if (parts.length === 3) return parts[0] * 3600 + parts[1] * 60 + parts[2];
  if (parts.length === 2) return parts[0] * 60 + parts[1];
  return parts[0] || 0;
}

/** Parses uploaded .srt or .vtt files directly into editable storyboard VideoShot[] items. */
export function parseSubtitlesToShots(content: string): VideoShot[] {
  const normalized = content.replace(/^\uFEFF/, '').replace(/\r\n/g, '\n').replace(/^WEBVTT[^\n]*\n+/i, '');
  const blocks = normalized.split(/\n{2,}/).map((b) => b.trim()).filter(Boolean);
  const shots: VideoShot[] = [];

  for (const block of blocks) {
    const lines = block.split('\n').map((l) => l.trim()).filter(Boolean);
    const timeIdx = lines.findIndex((l) => l.includes('-->'));
    if (timeIdx < 0) continue;
    const [startRaw, endRaw] = lines[timeIdx].split('-->');
    const startSec = parseTimestampSec(startRaw);
    const endSec = parseTimestampSec((endRaw || '').split(/\s+/)[0] || '');
    const dur = Math.max(0.5, Math.min(20, Math.round((endSec - startSec) * 10) / 10 || 2.5));
    const caption = lines.slice(timeIdx + 1).join(' ').replace(/<[^>]+>/g, '').trim();
    if (!caption) continue;
    shots.push({
      id: `sub_${shots.length + 1}_${Date.now().toString(36)}`,
      durationSec: dur,
      caption,
      visualNote: 'Imported subtitle cue',
      transition: shots.length === 0 ? 'fade' : 'slide',
      cameraMotion: 'zoom-in',
    });
    if (shots.length >= 12) break;
  }
  return shots;
}

/** Lightweight CMX3600-inspired Edit Decision List (.edl) export for NLE handoff. */
export function buildEdlTimelineText(title: string, shots: readonly VideoShot[], fps = 30): string {
  const toSmpte = (sec: number) => {
    const totalFrames = Math.max(0, Math.round(sec * fps));
    const f = totalFrames % fps;
    const s = Math.floor(totalFrames / fps) % 60;
    const m = Math.floor(totalFrames / (fps * 60)) % 60;
    const h = Math.floor(totalFrames / (fps * 3600));
    return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}:${String(f).padStart(2, '0')}`;
  };
  let cursor = 0;
  const lines = [`TITLE: ${title.toUpperCase()}`, 'FCM: NON-DROP FRAME', ''];
  shots.forEach((shot, i) => {
    const start = cursor;
    const end = cursor + Math.max(0.5, shot.durationSec);
    cursor = end;
    const num = String(i + 1).padStart(3, '0');
    lines.push(`${num}  AX       V     C        ${toSmpte(0)} ${toSmpte(shot.durationSec)} ${toSmpte(start)} ${toSmpte(end)}`);
    lines.push(`* FROM CLIP NAME: ${shot.id}`);
    lines.push(`* COMMENT: ${shot.caption.replace(/\r?\n/g, ' ')}`);
  });
  return lines.join('\n') + '\n';
}

export interface VideoBinaryHeaderInfo {
  ok: boolean;
  filename: string;
  format: 'mp4' | 'mov' | 'avi' | 'webm' | 'mkv' | 'unknown';
  byteLength: number;
  width: number;
  height: number;
  fpsEst: number;
  codecTag: string;
  note: string;
}

function readUint32LE(b: Uint8Array, off: number): number {
  return (b[off] | (b[off + 1] << 8) | (b[off + 2] << 16) | (b[off + 3] << 24)) >>> 0;
}

function asciiAt(b: Uint8Array, off: number, len: number): string {
  let out = '';
  const end = Math.min(b.length, off + len);
  for (let i = off; i < end; i++) out += String.fromCharCode(b[i]);
  return out;
}

/**
 * Pure container header sniffer adopted from bowoheru37-crypto/Mungil-engine-prompt-
 * (inspects MP4, MOV, AVI, WebM, and MKV headers without FFmpeg or server uploads).
 */
export function inspectVideoBinaryHeader(bytes: Uint8Array, filename = 'clip.mp4'): VideoBinaryHeaderInfo {
  const lower = filename.toLowerCase();
  if (bytes.length >= 12 && asciiAt(bytes, 4, 4) === 'ftyp') {
    const brand = asciiAt(bytes, 8, 4).trim();
    const isMov = lower.endsWith('.mov') || brand === 'qt';
    return {
      ok: true,
      filename,
      format: isMov ? 'mov' : 'mp4',
      byteLength: bytes.length,
      width: 640,
      height: 360,
      fpsEst: 30,
      codecTag: `ISOBMFF(${brand || 'mp42'})`,
      note: `${isMov ? 'MOV' : 'MP4'} (${brand || 'isom'}) · ${(bytes.length / 1024).toFixed(1)} KB`,
    };
  }
  if (bytes.length >= 64 && asciiAt(bytes, 0, 4) === 'RIFF' && asciiAt(bytes, 8, 4) === 'AVI ') {
    let width = 640;
    let height = 360;
    let fpsEst = 24;
    if (asciiAt(bytes, 24, 4) === 'avih' && bytes.length >= 68) {
      const usPerFrame = readUint32LE(bytes, 32);
      if (usPerFrame > 0) fpsEst = Math.max(12, Math.min(60, Math.round(1_000_000 / usPerFrame)));
      const w = readUint32LE(bytes, 64);
      const h = readUint32LE(bytes, 68);
      if (w > 16 && w < 8192) width = w;
      if (h > 16 && h < 8192) height = h;
    }
    return {
      ok: true,
      filename,
      format: 'avi',
      byteLength: bytes.length,
      width,
      height,
      fpsEst,
      codecTag: 'RIFF/AVI',
      note: `AVI ${width}x${height} @ ${fpsEst} FPS`,
    };
  }
  if (bytes.length >= 4 && bytes[0] === 0x1a && bytes[1] === 0x45 && bytes[2] === 0xdf && bytes[3] === 0xa3) {
    const isMkv = lower.endsWith('.mkv');
    return {
      ok: true,
      filename,
      format: isMkv ? 'mkv' : 'webm',
      byteLength: bytes.length,
      width: 640,
      height: 360,
      fpsEst: 30,
      codecTag: isMkv ? 'EBML/MKV' : 'EBML/VP8-VP9',
      note: `${isMkv ? 'MKV' : 'WebM'} Video · ${(bytes.length / 1024).toFixed(1)} KB`,
    };
  }
  return {
    ok: false,
    filename,
    format: 'unknown',
    byteLength: bytes.length,
    width: 0,
    height: 0,
    fpsEst: 30,
    codecTag: 'unknown',
    note: `Unsupported video container (${filename})`,
  };
}

export interface VideoExportCapabilities {
  hasWebCodecs: boolean;
  preferredMime: string;
  extension: 'mp4' | 'webm';
}

export function detectVideoExportCapabilities(): VideoExportCapabilities {
  const hasWebCodecs = typeof globalThis !== 'undefined' && 'VideoEncoder' in globalThis;
  if (typeof MediaRecorder === 'undefined') {
    return { hasWebCodecs, preferredMime: 'video/webm', extension: 'webm' };
  }
  const preferredMime = MediaRecorder.isTypeSupported('video/mp4')
    ? 'video/mp4'
    : MediaRecorder.isTypeSupported('video/webm;codecs=vp9')
      ? 'video/webm;codecs=vp9'
      : MediaRecorder.isTypeSupported('video/webm;codecs=vp8')
        ? 'video/webm;codecs=vp8'
        : 'video/webm';
  return {
    hasWebCodecs,
    preferredMime,
    extension: preferredMime.includes('mp4') ? 'mp4' : 'webm',
  };
}
