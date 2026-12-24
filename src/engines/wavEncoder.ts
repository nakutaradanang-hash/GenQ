import type { AudioGenre } from '../types/studio';
import { createDeterministicStream } from './gameRules';

export type AudioChannelMode = 'stereo' | 'spatial-3d' | 'surround-51';

export const MUSICAL_SCALES: Record<string, readonly number[]> = {
  'minor-pentatonic': [0, 3, 5, 7, 10, 12, 15, 17],
  'major-pentatonic': [0, 2, 4, 7, 9, 12, 14, 16],
  dorian: [0, 2, 3, 5, 7, 9, 10, 12],
  lydian: [0, 2, 4, 6, 7, 9, 11, 12],
  hirajoshi: [0, 2, 3, 7, 8, 12, 14, 15],
  'harmonic-minor': [0, 2, 3, 5, 7, 8, 11, 12],
};

const GENRE_SCALE_POOLS: Record<AudioGenre, readonly string[]> = {
  lofi: ['dorian', 'minor-pentatonic', 'major-pentatonic'],
  ambient: ['lydian', 'hirajoshi', 'major-pentatonic'],
  chiptune: ['minor-pentatonic', 'major-pentatonic', 'harmonic-minor'],
  synthwave: ['harmonic-minor', 'dorian', 'minor-pentatonic'],
  acoustic: ['major-pentatonic', 'dorian', 'lydian'],
};

/** Selects a deterministic musical scale tailored to genre and seed/variant. */
export function getMusicalScaleForAudio(
  genre: AudioGenre,
  seed = 42,
  explicitScaleName?: string,
): { name: string; intervals: readonly number[] } {
  if (explicitScaleName && MUSICAL_SCALES[explicitScaleName]) {
    return { name: explicitScaleName, intervals: MUSICAL_SCALES[explicitScaleName] };
  }
  const pool = GENRE_SCALE_POOLS[genre] ?? GENRE_SCALE_POOLS.lofi;
  const idx = Math.abs(seed) % pool.length;
  const name = pool[idx];
  return { name, intervals: MUSICAL_SCALES[name] };
}

/** Fills a Float32Array with deterministic white noise in [-1, 1] using FNV/Xorshift PRNG. */
export function fillDeterministicNoise(out: Float32Array, seed = 42): Float32Array {
  const rng = createDeterministicStream(seed);
  for (let i = 0; i < out.length; i++) out[i] = rng.next() * 2 - 1;
  return out;
}

function writeAscii(view: DataView, offset: number, str: string) {
  for (let i = 0; i < str.length; i++) {
    view.setUint8(offset + i, str.charCodeAt(i));
  }
}

function writeSample16(view: DataView, offset: number, sample: number) {
  const s = Math.max(-1, Math.min(1, sample));
  view.setInt16(offset, s < 0 ? s * 0x8000 : s * 0x7fff, true);
}

function writePcmHeader(
  view: DataView,
  numChannels: number,
  sampleRate: number,
  dataLength: number,
) {
  const blockAlign = numChannels * 2;
  writeAscii(view, 0, 'RIFF');
  view.setUint32(4, 36 + dataLength, true);
  writeAscii(view, 8, 'WAVE');
  writeAscii(view, 12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, numChannels, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * blockAlign, true);
  view.setUint16(32, blockAlign, true);
  view.setUint16(34, 16, true);
  writeAscii(view, 36, 'data');
  view.setUint32(40, dataLength, true);
}

export function encodeWavMono(samples: Float32Array, sampleRate = 22050): Uint8Array {
  const dataLength = samples.length * 2;
  const buffer = new ArrayBuffer(44 + dataLength);
  const view = new DataView(buffer);
  writePcmHeader(view, 1, sampleRate, dataLength);

  let offset = 44;
  for (let i = 0; i < samples.length; i++) {
    writeSample16(view, offset, samples[i]);
    offset += 2;
  }
  return new Uint8Array(buffer);
}

export function encodeWavStereo(
  left: Float32Array,
  right: Float32Array,
  sampleRate = 44100,
): Uint8Array {
  const frames = Math.min(left.length, right.length);
  const dataLength = frames * 4;
  const buffer = new ArrayBuffer(44 + dataLength);
  const view = new DataView(buffer);
  writePcmHeader(view, 2, sampleRate, dataLength);

  let offset = 44;
  for (let i = 0; i < frames; i++) {
    writeSample16(view, offset, left[i]);
    writeSample16(view, offset + 2, right[i]);
    offset += 4;
  }
  return new Uint8Array(buffer);
}

/**
 * Encodes a standards-compliant 6-channel 5.1 Surround PCM WAV (WAVE_FORMAT_EXTENSIBLE)
 * with Dolby-compatible channel order: FL, FR, FC, LFE, BL, BR (dwChannelMask = 0x3F).
 */
export function encodeWavSurround51(
  channels: [Float32Array, Float32Array, Float32Array, Float32Array, Float32Array, Float32Array],
  sampleRate = 44100,
): Uint8Array {
  const numChannels = 6;
  const frames = Math.min(...channels.map((c) => c.length));
  const blockAlign = numChannels * 2;
  const dataLength = frames * blockAlign;
  // 12 (RIFF) + 48 (fmt extensible = 8 + 40) + 8 (data hdr) + dataLength = 68 + dataLength
  const buffer = new ArrayBuffer(68 + dataLength);
  const view = new DataView(buffer);

  writeAscii(view, 0, 'RIFF');
  view.setUint32(4, 60 + dataLength, true);
  writeAscii(view, 8, 'WAVE');
  writeAscii(view, 12, 'fmt ');
  view.setUint32(16, 40, true); // extensible fmt chunk size
  view.setUint16(20, 0xfffe, true); // WAVE_FORMAT_EXTENSIBLE
  view.setUint16(22, numChannels, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * blockAlign, true);
  view.setUint16(32, blockAlign, true);
  view.setUint16(34, 16, true);
  view.setUint16(36, 22, true); // cbSize
  view.setUint16(38, 16, true); // wValidBitsPerSample
  view.setUint32(40, 0x3f, true); // FL | FR | FC | LFE | BL | BR
  // KSDATAFORMAT_SUBTYPE_PCM GUID: 00000001-0000-0010-8000-00aa00389b71
  const subType = [
    0x01, 0x00, 0x00, 0x00,
    0x00, 0x00, 0x10, 0x00,
    0x80, 0x00, 0x00, 0xaa,
    0x00, 0x38, 0x9b, 0x71,
  ];
  for (let i = 0; i < 16; i++) view.setUint8(44 + i, subType[i]);

  writeAscii(view, 60, 'data');
  view.setUint32(64, dataLength, true);

  let offset = 68;
  for (let i = 0; i < frames; i++) {
    for (let ch = 0; ch < numChannels; ch++) {
      writeSample16(view, offset, channels[ch][i]);
      offset += 2;
    }
  }
  return new Uint8Array(buffer);
}

/**
 * Pure spatial DSP upmixer: derives Stereo 2.0, ITD/ILD 3D Binaural Stereo,
 * or 6-channel 5.1 Surround (FL, FR, FC, low-passed LFE, delayed BL/BR).
 */
export function buildSpatialMix(
  inputL: Float32Array,
  inputR: Float32Array | null,
  sampleRate: number,
  mode: AudioChannelMode,
  panAngleDeg = 0,
): Uint8Array {
  const n = inputL.length;
  const rSrc = inputR ?? inputL;
  const rad = (panAngleDeg * Math.PI) / 180;
  const panL = Math.cos(((Math.sin(rad) + 1) * Math.PI) / 4);
  const panR = Math.sin(((Math.sin(rad) + 1) * Math.PI) / 4);

  if (mode === 'stereo') {
    const outL = new Float32Array(n);
    const outR = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      outL[i] = inputL[i] * panL * 1.15;
      outR[i] = rSrc[i] * panR * 1.15;
    }
    return encodeWavStereo(outL, outR, sampleRate);
  }

  if (mode === 'spatial-3d') {
    // Simple ITD micro-delay (~0.6ms max) + crossfeed room depth for headphone 3D imaging
    const itdSamples = Math.max(1, Math.round(sampleRate * 0.00055 * Math.sin(rad)));
    const delayL = itdSamples > 0 ? itdSamples : 0;
    const delayR = itdSamples < 0 ? -itdSamples : 0;
    const roomTap = Math.round(sampleRate * 0.022);
    const outL = new Float32Array(n);
    const outR = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      const sL = i >= delayL ? inputL[i - delayL] : 0;
      const sR = i >= delayR ? rSrc[i - delayR] : 0;
      const revL = i >= roomTap ? rSrc[i - roomTap] * 0.16 : 0;
      const revR = i >= roomTap ? inputL[i - roomTap] * 0.16 : 0;
      outL[i] = sL * (0.65 + 0.35 * panL) + revL;
      outR[i] = sR * (0.65 + 0.35 * panR) + revR;
    }
    return encodeWavStereo(outL, outR, sampleRate);
  }

  // 5.1 Surround (FL, FR, FC, LFE, BL, BR)
  const fl = new Float32Array(n);
  const fr = new Float32Array(n);
  const fc = new Float32Array(n);
  const lfe = new Float32Array(n);
  const bl = new Float32Array(n);
  const br = new Float32Array(n);

  const surDelay = Math.max(1, Math.round(sampleRate * 0.018));
  const rc = 1 / (2 * Math.PI * 120); // 120 Hz LFE low-pass cutoff
  const dt = 1 / sampleRate;
  const alpha = dt / (rc + dt);
  let lpPrev = 0;
  const frontGain = Math.max(0.25, (Math.cos(rad) + 1) * 0.5);
  const rearGain = Math.max(0.22, 1 - frontGain * 0.6);

  for (let i = 0; i < n; i++) {
    const l = inputL[i];
    const r = rSrc[i];
    const mid = (l + r) * 0.5;
    lpPrev = lpPrev + alpha * (mid - lpPrev);

    fl[i] = l * panL * frontGain;
    fr[i] = r * panR * frontGain;
    fc[i] = mid * 0.72 * frontGain;
    lfe[i] = lpPrev * 0.85;
    bl[i] = (i >= surDelay ? inputL[i - surDelay] : 0) * rearGain * 0.68;
    br[i] = (i >= surDelay ? rSrc[i - surDelay] : 0) * rearGain * 0.68;
  }

  return encodeWavSurround51([fl, fr, fc, lfe, bl, br], sampleRate);
}

/**
 * Deterministic retro arcade sound effect synthesizer inspired by
 * abagames/good-old-game-sound-generator & sounds-some-sounds.
 * Pure PCM math (runs in Node tests, Web Worker, and browser).
 */
export function synthesizeRetroSfx(
  preset: 'coin' | 'laser' | 'jump' | 'explosion' | 'powerup' | 'hit' | 'select' | 'fanfare',
  seed = 42,
  sampleRate = 22050,
): { samples: Float32Array; sampleRate: number; durationSec: number } {
  const durationMap: Record<typeof preset, number> = {
    coin: 0.34,
    laser: 0.28,
    jump: 0.26,
    explosion: 0.56,
    powerup: 0.48,
    hit: 0.18,
    select: 0.12,
    fanfare: 0.72,
  };
  const durationSec = durationMap[preset];
  const length = Math.floor(sampleRate * durationSec);
  const out = new Float32Array(length);

  // Deterministic LCG seeded PRNG (matches gameRules determinism with zero circular import)
  let s = (seed >>> 0) || 1;
  const rand = () => {
    s = (Math.imul(1664525, s) + 1013904223) >>> 0;
    return s / 0x100000000;
  };
  const pitchJitter = 0.92 + rand() * 0.18;
  let phase = 0;

  for (let i = 0; i < length; i++) {
    const t = i / sampleRate;
    const p = t / durationSec;
    let freq = 440;
    let env = 1;
    let wave = 0;

    switch (preset) {
      case 'coin': {
        freq = (p < 0.28 ? 987 : 1318) * pitchJitter;
        env = p < 0.02 ? p / 0.02 : Math.pow(1 - p, 1.5);
        phase += (2 * Math.PI * freq) / sampleRate;
        wave = Math.sin(phase) > 0 ? 0.55 : -0.55;
        break;
      }
      case 'laser': {
        freq = (1320 * Math.pow(0.12, p)) * pitchJitter;
        env = Math.pow(1 - p, 1.25);
        phase += (2 * Math.PI * freq) / sampleRate;
        wave = ((phase / Math.PI) % 2) - 1; // sawtooth
        break;
      }
      case 'jump': {
        freq = (240 + 520 * Math.pow(p, 0.7)) * pitchJitter;
        env = Math.sin(Math.min(1, p * 1.1) * Math.PI * 0.5) * Math.pow(1 - p, 0.85);
        phase += (2 * Math.PI * freq) / sampleRate;
        wave = Math.sin(phase) > 0 ? 0.52 : -0.52;
        break;
      }
      case 'explosion': {
        freq = 120 * Math.pow(0.18, p);
        env = Math.pow(1 - p, 1.7);
        const noise = rand() * 2 - 1;
        // Sample-and-hold crushed retro noise
        const hold = i % Math.max(1, Math.floor(1 + p * 8)) === 0 ? noise : (out[i - 1] ?? 0);
        phase += (2 * Math.PI * freq) / sampleRate;
        wave = hold * 0.78 + Math.sin(phase) * 0.28;
        break;
      }
      case 'powerup': {
        const arp = [523, 659, 784, 1046, 1318];
        const idx = Math.min(arp.length - 1, Math.floor(p * arp.length));
        freq = arp[idx] * pitchJitter * (1 + Math.sin(t * 48) * 0.02);
        env = Math.pow(1 - p, 0.65);
        phase += (2 * Math.PI * freq) / sampleRate;
        wave = Math.asin(Math.sin(phase)) * (2 / Math.PI) * 0.78; // triangle
        break;
      }
      case 'hit': {
        freq = (180 * (1 - p * 0.65)) * pitchJitter;
        env = Math.pow(1 - p, 2.1);
        phase += (2 * Math.PI * freq) / sampleRate;
        wave = (rand() * 2 - 1) * 0.45 + (Math.sin(phase) > 0 ? 0.55 : -0.55);
        break;
      }
      case 'select': {
        freq = (660 + (p > 0.4 ? 220 : 0)) * pitchJitter;
        env = Math.pow(1 - p, 1.2);
        phase += (2 * Math.PI * freq) / sampleRate;
        wave = Math.sin(phase) > 0 ? 0.42 : -0.42;
        break;
      }
      case 'fanfare': {
        const notes = [523.25, 659.25, 783.99, 1046.5];
        const idx = Math.min(notes.length - 1, Math.floor(p * notes.length));
        const localP = (p * notes.length) % 1;
        freq = notes[idx] * pitchJitter * (1 + Math.sin(t * 28) * 0.012);
        env = (idx === notes.length - 1 ? Math.pow(1 - localP, 0.8) : 0.92 - localP * 0.25) * Math.min(1, p * 20);
        phase += (2 * Math.PI * freq) / sampleRate;
        wave = (Math.sin(phase) > 0 ? 0.45 : -0.45) + Math.sin(phase * 0.5) * 0.22;
        break;
      }
    }

    out[i] = Math.max(-1, Math.min(1, wave * env * 0.78));
  }

  return { samples: out, sampleRate, durationSec };
}
