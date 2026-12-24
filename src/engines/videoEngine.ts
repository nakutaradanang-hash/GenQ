import type {
  DramaCharacter,
  VideoCameraMotion,
  VideoCaptionPosition,
  VideoShot,
  VideoShotFraming,
  VideoSpec,
} from '../types/studio';
import { createDeterministicStream } from './gameRules';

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

const DRAMA_NAMES = ['Raka', 'Sora', 'Nadia', 'Kael', 'Tala', 'Bima', 'Mira', 'Damar', 'Lina', 'Arjun'] as const;
const DRAMA_TRAITS = [
  'sharp expressive eyes, short windswept hair, warm skin tone',
  'calm poised expression, braided dark hair, subtle silver earring',
  'determined brow, wavy shoulder-length hair, weathered traveler look',
  'bright curious gaze, tousled auburn hair, lean agile build',
  'focused gaze, neat dark bob, soft natural rim lighting',
] as const;
const DRAMA_OUTFITS = [
  'slate utility jacket over ivory linen shirt',
  'indigo layered coat with bronze lapel pin',
  'charcoal minimalist trench with subtle cyan trim',
  'earth-toned canvas tunic with woven scarf',
  'structured cobalt blazer over crisp monochrome knit',
] as const;
const DRAMA_VOICES = ['warm baritone', 'clear alto', 'measured calm', 'energetic bright', 'soft reflective'] as const;
const FRAMING_LABELS: Record<VideoShotFraming, string> = {
  wide: 'wide establishing shot, deep perspective, environment visible',
  medium: 'medium waist-up shot, balanced rule-of-thirds framing',
  closeup: 'intimate close-up portrait, shallow depth of field, facial micro-expression',
  'over-shoulder': 'over-the-shoulder reverse shot, foreground depth blur',
  pov: 'first-person subjective POV angle, dynamic handheld energy',
};
const MOTION_LABELS: Record<VideoCameraMotion, string> = {
  static: 'locked tripod camera, subtle subject motion',
  'zoom-in': 'slow cinematic dolly push-in toward subject',
  'zoom-out': 'gentle pull-back reveal widening the scene',
  'pan-left': 'smooth lateral camera pan right-to-left',
  'pan-right': 'smooth lateral camera pan left-to-right',
};

/**
 * Compiles dual still-image & motion-video prompts for a single shot by injecting
 * persistent character consistency anchors (adapted from xuanyustudio/LocalMiniDrama).
 */
export function compileShotPrompts(
  shot: VideoShot,
  characters: readonly DramaCharacter[],
  stylePresetId?: string,
): { imagePrompt: string; videoPrompt: string } {
  const preset = VIDEO_STYLE_PRESETS.find((p) => p.id === stylePresetId) ?? VIDEO_STYLE_PRESETS[0];
  const framing = shot.framing ?? 'medium';
  const motion = shot.cameraMotion ?? 'zoom-in';
  const speakerChar = shot.speaker
    ? characters.find((c) => c.name.toLowerCase() === shot.speaker?.toLowerCase())
    : characters[0];

  const charAnchor = speakerChar
    ? `${speakerChar.name} (${speakerChar.appearance}, wearing ${speakerChar.outfit})`
    : 'consistent lead character';

  const baseScene = [
    FRAMING_LABELS[framing],
    charAnchor,
    shot.visualNote || shot.caption,
    preset.promptHint,
  ].filter(Boolean).join(', ');

  const imagePrompt = `${baseScene}, photorealistic still frame, crisp composition, balanced lighting, no text watermark`;
  const dialogueHint = shot.dialogue ? `, speaking calmly: "${shot.dialogue}"` : '';
  const videoPrompt = `${MOTION_LABELS[motion]}, ${baseScene}${dialogueHint}, smooth 24fps cinematic motion, temporal consistency`;
  return { imagePrompt, videoPrompt };
}

/**
 * Generates a cohesive multi-scene mini-drama script with persistent character bible
 * and dual image/video prompts per shot (zero external APIs, deterministic by seed).
 */
export function generateDramaScriptAndBible(
  prompt: string,
  title: string,
  keywords: readonly string[],
  totalDurationSec = 12,
  seed = 1337,
  stylePresetId = 'moody_drama',
): {
  characters: DramaCharacter[];
  shots: VideoShot[];
  scriptSummary: string;
} {
  const rng = createDeterministicStream(seed);
  const pick = <T,>(arr: readonly T[], offset = 0): T =>
    arr[(Math.floor(rng.next() * arr.length) + offset) % arr.length];

  const leadName = pick(DRAMA_NAMES, 0);
  const coNameCandidate = pick(DRAMA_NAMES, 3);
  const coName = coNameCandidate === leadName ? DRAMA_NAMES[(DRAMA_NAMES.indexOf(leadName) + 1) % DRAMA_NAMES.length] : coNameCandidate;

  const characters: DramaCharacter[] = [
    {
      id: 'char_lead',
      name: leadName,
      appearance: pick(DRAMA_TRAITS, 0),
      outfit: pick(DRAMA_OUTFITS, 0),
      voiceTone: pick(DRAMA_VOICES, 0),
    },
    {
      id: 'char_co',
      name: coName,
      appearance: pick(DRAMA_TRAITS, 2),
      outfit: pick(DRAMA_OUTFITS, 2),
      voiceTone: pick(DRAMA_VOICES, 2),
    },
  ];

  const topic = keywords.slice(0, 3).join(' ') || prompt.trim().slice(0, 48) || title;
  const clamped = Math.max(8, Math.min(36, totalDurationSec));
  const beatCount = clamped >= 16 ? 5 : 4;
  const baseDur = Math.round((clamped / beatCount) * 10) / 10;

  const rawBeats: Array<{
    framing: VideoShotFraming;
    motion: VideoCameraMotion;
    transition: VideoShot['transition'];
    speaker: string;
    caption: string;
    visualNote: string;
    dialogue: string;
  }> = [
    {
      framing: 'wide',
      motion: 'zoom-in',
      transition: 'fade',
      speaker: leadName,
      caption: `${title}`,
      visualNote: `Opening atmosphere establishing ${topic}`,
      dialogue: `Everything changes the moment we step into ${topic}.`,
    },
    {
      framing: 'over-shoulder',
      motion: 'pan-right',
      transition: 'slide',
      speaker: coName,
      caption: `${coName} joins the frame`,
      visualNote: `${coName} reacting to ${leadName} in focused contrast lighting`,
      dialogue: `Are you sure we are ready to follow this lead?`,
    },
    {
      framing: 'closeup',
      motion: 'zoom-in',
      transition: 'cut',
      speaker: leadName,
      caption: 'The turning point',
      visualNote: `Tight emotional beat as ${leadName} uncovers the core signal of ${topic}`,
      dialogue: `Look closely — the pattern has been right here all along.`,
    },
    {
      framing: 'medium',
      motion: 'pan-left',
      transition: 'fade',
      speaker: coName,
      caption: 'Decision in motion',
      visualNote: `Shared silhouette moving forward through ${topic}`,
      dialogue: `Then we finish this together before sundown.`,
    },
    {
      framing: 'wide',
      motion: 'zoom-out',
      transition: 'fade',
      speaker: leadName,
      caption: 'Cliffhanger close',
      visualNote: `Expansive finale widening across ${topic} with soft golden rim`,
      dialogue: `Episode one is only the beginning.`,
    },
  ];

  const shots: VideoShot[] = rawBeats.slice(0, beatCount).map((beat, idx) => {
    const dur = idx === beatCount - 1
      ? Math.max(1.5, Math.round((clamped - baseDur * (beatCount - 1)) * 10) / 10)
      : baseDur;
    const baseShot: VideoShot = {
      id: `drama_shot_${idx + 1}`,
      durationSec: dur,
      caption: beat.caption,
      visualNote: beat.visualNote,
      transition: beat.transition,
      cameraMotion: beat.motion,
      framing: beat.framing,
      speaker: beat.speaker,
      dialogue: beat.dialogue,
    };
    const prompts = compileShotPrompts(baseShot, characters, stylePresetId);
    return { ...baseShot, ...prompts };
  });

  const scriptSummary = `${beatCount}-shot drama anchored by ${leadName} & ${coName} around "${topic}".`;
  return { characters, shots, scriptSummary };
}

export function buildDialogueScriptText(
  title: string,
  characters: readonly DramaCharacter[],
  shots: readonly VideoShot[],
  episodeNumber = 1,
): string {
  const lines: string[] = [
    `TITLE: ${title}`,
    `EPISODE: ${episodeNumber}`,
    '',
    'CHARACTER BIBLE:',
    ...characters.map((c) => `- ${c.name}: ${c.appearance}; ${c.outfit} [voice: ${c.voiceTone}]`),
    '',
    'SCENE SCRIPT & DUAL PROMPTS:',
  ];
  shots.forEach((shot, i) => {
    lines.push(
      '',
      `[SHOT ${i + 1}] ${shot.durationSec.toFixed(1)}s · ${(shot.framing ?? 'medium').toUpperCase()} · ${shot.cameraMotion ?? 'static'}`,
      `ACTION: ${shot.visualNote}`,
      ...(shot.dialogue ? [`${(shot.speaker ?? 'NARRATOR').toUpperCase()}: "${shot.dialogue}"`] : []),
      ...(shot.imagePrompt ? [`IMAGE_PROMPT: ${shot.imagePrompt}`] : []),
      ...(shot.videoPrompt ? [`VIDEO_PROMPT: ${shot.videoPrompt}`] : []),
    );
  });
  return lines.join('\n') + '\n';
}

export function exportDramaScriptJson(spec: VideoSpec): string {
  const characters = spec.characters ?? [];
  const shots = (spec.shots ?? []).map((s) => {
    if (s.imagePrompt && s.videoPrompt) return s;
    const compiled = compileShotPrompts(s, characters, spec.stylePreset);
    return { ...s, ...compiled };
  });
  return JSON.stringify(
    {
      format: 'karsa-mini-drama-v1',
      title: spec.title,
      episodeNumber: spec.episodeNumber ?? 1,
      stylePreset: spec.stylePreset ?? 'docu_real',
      aspectRatio: spec.aspectRatio,
      fps: spec.fps,
      scriptSummary: spec.scriptSummary ?? spec.subtitle,
      characters,
      shots,
    },
    null,
    2,
  );
}
