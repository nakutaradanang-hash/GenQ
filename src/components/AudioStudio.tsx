import { useEffect, useRef, useState } from 'react';
import { Download, Mic, MicOff, Pause, Play, Upload, Volume2 } from 'lucide-react';
import { buildSpatialMix, encodeWavMono, fillDeterministicNoise, getMusicalScaleForAudio, MUSICAL_SCALES, synthesizeRetroSfx, type AudioChannelMode } from '../engines/wavEncoder';
import { AUDIO_WAVEFORMS, RETRO_SFX_PRESETS, type AudioGenre, type AudioSpec, type AudioWaveform, type RetroSfxPreset } from '../types/studio';
import { downloadBlob, slugify } from '../utils/download';
import { getSpeechRecognitionCtor, speakText } from '../utils/speech';

const TRACK_LABELS = ['Kick', 'Snare', 'Hat', 'Lead'];
const GENRES: AudioGenre[] = ['lofi', 'ambient', 'chiptune', 'synthwave', 'acoustic'];

function midiToFreq(midi: number): number {
  return 440 * Math.pow(2, (midi - 69) / 12);
}

function scheduleStep(
  ctx: BaseAudioContext,
  track: number,
  stepIdx: number,
  time: number,
  spec: AudioSpec,
) {
  if (track === 0) {
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.frequency.setValueAtTime(140, time);
    osc.frequency.exponentialRampToValueAtTime(42, time + 0.14);
    gain.gain.setValueAtTime(0.42, time);
    gain.gain.exponentialRampToValueAtTime(0.001, time + 0.18);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(time);
    osc.stop(time + 0.2);
  } else if (track === 1) {
    const bufferSize = Math.floor(ctx.sampleRate * 0.12);
    const noiseBuffer = ctx.createBuffer(1, bufferSize, ctx.sampleRate);
    fillDeterministicNoise(noiseBuffer.getChannelData(0), (spec.seed ?? 42) + stepIdx * 17 + 1);
    const src = ctx.createBufferSource();
    src.buffer = noiseBuffer;
    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = 1800;
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.18, time);
    gain.gain.exponentialRampToValueAtTime(0.001, time + 0.12);
    src.connect(filter);
    filter.connect(gain);
    gain.connect(ctx.destination);
    src.start(time);
  } else if (track === 2) {
    const bufferSize = Math.floor(ctx.sampleRate * 0.04);
    const noiseBuffer = ctx.createBuffer(1, bufferSize, ctx.sampleRate);
    fillDeterministicNoise(noiseBuffer.getChannelData(0), (spec.seed ?? 42) + stepIdx * 31 + 7);
    const src = ctx.createBufferSource();
    src.buffer = noiseBuffer;
    const filter = ctx.createBiquadFilter();
    filter.type = 'highpass';
    filter.frequency.value = 6500;
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.08, time);
    gain.gain.exponentialRampToValueAtTime(0.001, time + 0.045);
    src.connect(filter);
    filter.connect(gain);
    gain.connect(ctx.destination);
    src.start(time);
  } else {
    const osc = ctx.createOscillator();
    osc.type = spec.waveform ?? (spec.genre === 'chiptune' ? 'square' : spec.genre === 'synthwave' ? 'sawtooth' : 'triangle');
    const scale = getMusicalScaleForAudio(spec.genre, spec.seed ?? 42, spec.scaleName).intervals;
    const note = spec.rootNote + scale[(stepIdx + (spec.variant ?? 0)) % scale.length];
    osc.frequency.setValueAtTime(midiToFreq(note), time);
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = spec.genre === 'lofi' ? 1200 : spec.genre === 'ambient' ? 1800 : 2800;
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.12, time);
    gain.gain.exponentialRampToValueAtTime(0.001, time + 0.28);
    osc.connect(filter);
    filter.connect(gain);
    gain.connect(ctx.destination);
    osc.start(time);
    osc.stop(time + 0.3);
  }
}

interface AudioStudioProps {
  spec: AudioSpec;
  onChange: (next: AudioSpec) => void;
  online: boolean;
}

export function AudioStudio({ spec, onChange, online }: AudioStudioProps) {
  const [playing, setPlaying] = useState(false);
  const [currentStep, setCurrentStep] = useState(-1);
  const [transcript, setTranscript] = useState('');
  const [listening, setListening] = useState(false);
  const [notice, setNotice] = useState('');
  const [channelMode, setChannelMode] = useState<AudioChannelMode>('stereo');
  const [panAngle, setPanAngle] = useState(0);
  const [sfxSeed, setSfxSeed] = useState(42);
  const [lastSfx, setLastSfx] = useState<RetroSfxPreset>('coin');
  const [uploadedName, setUploadedName] = useState<string | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const uploadedBufRef = useRef<AudioBuffer | null>(null);
  const pannerRef = useRef<PannerNode | null>(null);
  const uploadedSrcRef = useRef<AudioBufferSourceNode | null>(null);
  const timerRef = useRef<number | null>(null);
  const stepRef = useRef(0);
  const specRef = useRef(spec);
  const recogRef = useRef<{ stop: () => void } | null>(null);

  specRef.current = spec;

  useEffect(() => {
    if (!playing) {
      if (timerRef.current !== null) {
        window.clearInterval(timerRef.current);
        timerRef.current = null;
      }
      setCurrentStep(-1);
      return;
    }

    if (!audioCtxRef.current) {
      audioCtxRef.current = new AudioContext();
    }
    const ctx = audioCtxRef.current;
    void ctx.resume();
    const baseStepMs = (60 / spec.bpm / 4) * 1000;
    let cancelled = false;

    const tick = () => {
      if (cancelled) return;
      const idx = stepRef.current % 16;
      setCurrentStep(idx);
      const s = specRef.current;
      const now = ctx.currentTime;
      for (let t = 0; t < s.steps.length; t++) {
        if (s.steps[t][idx]) scheduleStep(ctx, t, idx, now, s);
      }
      stepRef.current = (idx + 1) % 16;
      const swing = Math.max(0, Math.min(0.35, s.swing ?? 0));
      const delay = idx % 2 === 0 ? baseStepMs * (1 + swing) : baseStepMs * (1 - swing);
      timerRef.current = window.setTimeout(tick, Math.max(30, delay));
    };

    tick();
    return () => {
      cancelled = true;
      if (timerRef.current !== null) window.clearTimeout(timerRef.current);
    };
  }, [playing, spec.bpm]);

  useEffect(() => {
    if (pannerRef.current && audioCtxRef.current) {
      const rad = (panAngle * Math.PI) / 180;
      const p = pannerRef.current;
      p.positionX.setValueAtTime(Math.sin(rad) * 2.2, audioCtxRef.current.currentTime);
      p.positionZ.setValueAtTime(-Math.cos(rad) * 2.2, audioCtxRef.current.currentTime);
    }
  }, [panAngle]);

  useEffect(() => {
    return () => {
      recogRef.current?.stop();
      uploadedSrcRef.current?.stop();
      if (timerRef.current !== null) window.clearTimeout(timerRef.current);
      void audioCtxRef.current?.close();
    };
  }, []);

  const toggleCell = (track: number, step: number) => {
    const nextSteps = spec.steps.map((row, t) =>
      t === track ? row.map((v, i) => (i === step ? (v ? 0 : 1) : v)) : row,
    );
    onChange({ ...spec, steps: nextSteps });
  };

  const handleExportWav = async () => {
    const modeLabel = channelMode === 'surround-51' ? '5.1 Surround' : channelMode === 'spatial-3d' ? '3D Spatial' : 'Stereo';
    setNotice(`Rendering ${modeLabel} WAV...`);
    if (uploadedBufRef.current) {
      const buf = uploadedBufRef.current;
      const left = buf.getChannelData(0);
      const right = buf.numberOfChannels > 1 ? buf.getChannelData(1) : null;
      const wavBytes = buildSpatialMix(left, right, buf.sampleRate, channelMode, panAngle);
      downloadBlob(`${slugify(uploadedName || spec.title)}-${channelMode}.wav`, new Blob([wavBytes as BlobPart], { type: 'audio/wav' }));
      setNotice(`Exported ${modeLabel} WAV.`);
      return;
    }

    const sampleRate = channelMode === 'stereo' ? 22050 : 44100;
    const stepSec = 60 / spec.bpm / 4;
    const totalSteps = 16 * Math.max(1, spec.durationBars);
    const totalSec = stepSec * totalSteps + 0.4;
    const offline = new OfflineAudioContext(2, Math.ceil(totalSec * sampleRate), sampleRate);
    for (let i = 0; i < totalSteps; i++) {
      const idx = i % 16;
      const time = i * stepSec;
      for (let t = 0; t < spec.steps.length; t++) {
        if (spec.steps[t][idx]) scheduleStep(offline, t, idx, time, spec);
      }
    }
    const rendered = await offline.startRendering();
    const wavBytes = buildSpatialMix(
      rendered.getChannelData(0),
      rendered.numberOfChannels > 1 ? rendered.getChannelData(1) : null,
      sampleRate,
      channelMode,
      panAngle,
    );
    downloadBlob(`${slugify(spec.title)}-${channelMode}.wav`, new Blob([wavBytes as BlobPart], { type: 'audio/wav' }));
    setNotice(`Exported ${modeLabel} WAV.`);
  };

  const handlePlayUploadedSpatial = () => {
    if (!uploadedBufRef.current) return;
    if (!audioCtxRef.current) audioCtxRef.current = new AudioContext();
    const ctx = audioCtxRef.current;
    void ctx.resume();
    uploadedSrcRef.current?.stop();

    const src = ctx.createBufferSource();
    src.buffer = uploadedBufRef.current;
    src.loop = true;

    const panner = ctx.createPanner();
    panner.panningModel = channelMode === 'stereo' ? 'equalpower' : 'HRTF';
    panner.distanceModel = 'inverse';
    const rad = (panAngle * Math.PI) / 180;
    panner.positionX.value = Math.sin(rad) * 2.2;
    panner.positionZ.value = -Math.cos(rad) * 2.2;
    pannerRef.current = panner;

    src.connect(panner);
    panner.connect(ctx.destination);
    src.start();
    uploadedSrcRef.current = src;
    setNotice(`Playing ${uploadedName} (${channelMode === 'surround-51' ? '5.1 HRTF preview' : channelMode}).`);
  };

  const handleSpeak = () => {
    if (!speakText(spec.ttsScript || spec.title)) {
      setNotice('Speech preview is not supported in this browser.');
    }
  };

  const handlePlayRetroSfx = (preset: RetroSfxPreset) => {
    if (!audioCtxRef.current) audioCtxRef.current = new AudioContext();
    const ctx = audioCtxRef.current;
    void ctx.resume();
    const { samples, sampleRate } = synthesizeRetroSfx(preset, sfxSeed);
    const buffer = ctx.createBuffer(1, samples.length, sampleRate);
    buffer.getChannelData(0).set(samples);
    const src = ctx.createBufferSource();
    src.buffer = buffer;
    src.connect(ctx.destination);
    src.start();
    setLastSfx(preset);
    setNotice(`Played ${preset} SFX (seed ${sfxSeed}).`);
  };

  const handleDownloadRetroSfx = () => {
    const { samples, sampleRate } = synthesizeRetroSfx(lastSfx, sfxSeed);
    const wav = encodeWavMono(samples, sampleRate);
    downloadBlob(`${slugify(lastSfx)}-sfx-${sfxSeed}.wav`, new Blob([wav as BlobPart], { type: 'audio/wav' }));
    setNotice(`Exported ${lastSfx} WAV (seed ${sfxSeed}).`);
  };

  const handleMicToggle = () => {
    if (listening) {
      recogRef.current?.stop();
      setListening(false);
      return;
    }
    const SR = getSpeechRecognitionCtor();
    if (!SR) {
      setNotice('Live microphone transcription requires a supported browser.');
      return;
    }
    const recog = new SR();
    recog.continuous = true;
    recog.interimResults = true;
    recog.onresult = (event: any) => {
      let text = '';
      for (let i = 0; i < event.results.length; i++) {
        text += event.results[i][0].transcript + ' ';
      }
      setTranscript(text.trim());
    };
    recog.onerror = () => setListening(false);
    recog.onend = () => setListening(false);
    recog.start();
    recogRef.current = recog;
    setListening(true);
    setNotice('Listening...');
  };

  const handleAudioUpload = async (file: File | null) => {
    if (!file) return;
    try {
      const buf = await file.arrayBuffer();
      if (!audioCtxRef.current) audioCtxRef.current = new AudioContext();
      const decoded = await audioCtxRef.current.decodeAudioData(buf.slice(0));
      uploadedBufRef.current = decoded;
      setUploadedName(file.name);
      setNotice(`Loaded ${file.name} for 3D / 5.1 spatial playback & export.`);
    } catch {
      setNotice('Could not decode audio file locally.');
    }

    if (online) {
      try {
        const buf = await file.arrayBuffer();
        const bytes = new Uint8Array(buf);
        let binary = '';
        for (let i = 0; i < bytes.length; i++) binary += String.fromCharCode(bytes[i]);
        const res = await fetch('/api/ai/transcribe', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ audioBase64: btoa(binary), mimeType: file.type || 'audio/mpeg' }),
        });
        if (res.ok) {
          const data = (await res.json()) as { transcript?: string };
          if (data.transcript) setTranscript(data.transcript);
        }
      } catch {
        // Keep decoded spatial playback working offline
      }
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setPlaying((p) => !p)}
            className="min-h-[42px] rounded-lg bg-blue-700 px-4 text-sm font-medium text-white hover:bg-blue-800 dark:bg-blue-600 flex items-center gap-1.5"
          >
            {playing ? <Pause className="h-4 w-4" /> : <Play className="h-4 w-4" />}
            {playing ? 'Stop' : 'Play'}
          </button>
          <select
            aria-label="Music genre"
            value={spec.genre}
            onChange={(e) => onChange({ ...spec, genre: e.target.value as AudioGenre })}
            className="min-h-[42px] rounded-lg border border-neutral-200 bg-white px-3 text-sm capitalize dark:border-neutral-700 dark:bg-[#161B20]"
          >
            {GENRES.map((g) => (
              <option key={g} value={g}>{g}</option>
            ))}
          </select>
          <label className="flex items-center gap-2 rounded-lg border border-neutral-200 px-3 min-h-[42px] text-sm dark:border-neutral-700">
            <span className="text-xs text-neutral-500">BPM</span>
            <input
              type="range"
              min={60}
              max={150}
              value={spec.bpm}
              onChange={(e) => onChange({ ...spec, bpm: Number(e.target.value) })}
              className="studio-slider w-20"
            />
            <span className="w-8 text-right font-mono text-xs tabular-nums">{spec.bpm}</span>
          </label>
          <select
            aria-label="Musical scale"
            value={spec.scaleName ?? getMusicalScaleForAudio(spec.genre, spec.seed ?? 42).name}
            onChange={(e) => onChange({ ...spec, scaleName: e.target.value })}
            className="min-h-[42px] rounded-lg border border-neutral-200 bg-white px-2.5 text-sm capitalize dark:border-neutral-700 dark:bg-[#161B20]"
          >
            {Object.keys(MUSICAL_SCALES).map((sc) => (
              <option key={sc} value={sc}>{sc.replace(/-/g, ' ')}</option>
            ))}
          </select>
          <select
            aria-label="Lead waveform"
            value={spec.waveform ?? (spec.genre === 'chiptune' ? 'square' : spec.genre === 'synthwave' ? 'sawtooth' : 'triangle')}
            onChange={(e) => onChange({ ...spec, waveform: e.target.value as AudioWaveform })}
            className="min-h-[42px] rounded-lg border border-neutral-200 bg-white px-2.5 text-sm capitalize dark:border-neutral-700 dark:bg-[#161B20]"
          >
            {AUDIO_WAVEFORMS.map((wf) => (
              <option key={wf} value={wf}>{wf}</option>
            ))}
          </select>
          <label className="flex items-center gap-2 rounded-lg border border-neutral-200 px-3 min-h-[42px] text-sm dark:border-neutral-700">
            <span className="text-xs text-neutral-500">Swing</span>
            <input
              type="range"
              min={0}
              max={35}
              value={Math.round((spec.swing ?? 0) * 100)}
              onChange={(e) => onChange({ ...spec, swing: Number(e.target.value) / 100 })}
              className="studio-slider w-16"
            />
            <span className="w-8 text-right font-mono text-xs tabular-nums">{Math.round((spec.swing ?? 0) * 100)}%</span>
          </label>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            aria-label="Audio spatial output format"
            value={channelMode}
            onChange={(e) => setChannelMode(e.target.value as AudioChannelMode)}
            className="min-h-[42px] rounded-lg border border-neutral-200 bg-white px-3 text-sm dark:border-neutral-700 dark:bg-[#161B20]"
          >
            <option value="stereo">Stereo 2.0</option>
            <option value="spatial-3d">3D Spatial</option>
            <option value="surround-51">5.1 Surround</option>
          </select>
          <label className="flex items-center gap-2 rounded-lg border border-neutral-200 px-3 min-h-[42px] text-sm dark:border-neutral-700">
            <span className="text-xs text-neutral-500">Angle</span>
            <input
              type="range"
              min={-180}
              max={180}
              value={panAngle}
              onChange={(e) => setPanAngle(Number(e.target.value))}
              className="studio-slider w-16"
            />
            <span className="w-9 text-right font-mono text-xs tabular-nums">{panAngle}°</span>
          </label>
          <label className="min-h-[42px] cursor-pointer rounded-lg border border-neutral-200 bg-white px-3 text-sm font-medium hover:bg-neutral-100 dark:border-neutral-700 dark:bg-[#161B20] dark:hover:bg-neutral-800 flex items-center gap-1.5">
            <Upload className="h-4 w-4" /> Upload
            <input
              type="file"
              accept="audio/*"
              aria-label="Upload audio file for 3D spatial or 5.1 surround mix"
              className="hidden"
              onChange={(e) => {
                void handleAudioUpload(e.target.files?.[0] ?? null);
                e.currentTarget.value = '';
              }}
            />
          </label>
          <button
            type="button"
            onClick={handleExportWav}
            className="min-h-[42px] rounded-lg bg-blue-700 px-3.5 text-sm font-medium text-white hover:bg-blue-800 dark:bg-blue-600 flex items-center gap-1.5"
          >
            <Download className="h-4 w-4" /> Export WAV
          </button>
        </div>
      </div>

      {uploadedName && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-neutral-200 bg-white px-4 py-2.5 text-xs dark:border-neutral-800 dark:bg-[#161B20]">
          <span className="truncate font-medium">Loaded: {uploadedName}</span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handlePlayUploadedSpatial}
              className="min-h-[34px] rounded-lg border border-neutral-200 px-3 font-medium hover:bg-neutral-100 dark:border-neutral-700 dark:hover:bg-neutral-800"
            >
              Play 3D Preview
            </button>
            <button
              type="button"
              onClick={() => {
                uploadedSrcRef.current?.stop();
                uploadedBufRef.current = null;
                setUploadedName(null);
              }}
              className="underline text-neutral-500"
            >
              Clear
            </button>
          </div>
        </div>
      )}

      <div className="thin-scroll overflow-x-auto rounded-xl border border-neutral-200 bg-white p-4 dark:border-neutral-800 dark:bg-[#161B20]">
        <div className="min-w-[560px] space-y-2.5">
          {spec.steps.map((row, t) => (
            <div key={t} className="grid grid-cols-[56px_repeat(16,1fr)] items-center gap-1.5">
              <span className="text-xs font-medium text-neutral-500">{TRACK_LABELS[t]}</span>
              {row.map((active, i) => (
                <button
                  key={i}
                  type="button"
                  aria-label={`${TRACK_LABELS[t]} step ${i + 1} ${active ? 'on' : 'off'}`}
                  aria-pressed={Boolean(active)}
                  onClick={() => toggleCell(t, i)}
                  className={`h-9 rounded-md border transition-colors ${
                    active
                      ? 'border-blue-700 bg-blue-700 dark:border-blue-500 dark:bg-blue-500'
                      : i % 4 === 0
                        ? 'border-neutral-200 bg-neutral-100 dark:border-neutral-700 dark:bg-neutral-800'
                        : 'border-neutral-200/80 bg-neutral-50 dark:border-neutral-800 dark:bg-neutral-900'
                  } ${currentStep === i ? 'ring-2 ring-blue-400/70' : ''}`}
                />
              ))}
            </div>
          ))}
        </div>
      </div>

      <div className="grid gap-4 md:grid-cols-2">
        <div className="space-y-2.5 rounded-xl border border-neutral-200 bg-white p-4 dark:border-neutral-800 dark:bg-[#161B20]">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-semibold">Voice Narration</h3>
            <button
              type="button"
              onClick={handleSpeak}
              className="min-h-[36px] rounded-lg border border-neutral-200 px-3 text-xs font-medium hover:bg-neutral-100 dark:border-neutral-700 dark:hover:bg-neutral-800 flex items-center gap-1.5"
            >
              <Volume2 className="h-3.5 w-3.5" /> Speak
            </button>
          </div>
          <textarea
            rows={2}
            aria-label="Voice narration script"
            value={spec.ttsScript}
            onChange={(e) => onChange({ ...spec, ttsScript: e.target.value })}
            className="w-full rounded-lg border border-neutral-200 bg-transparent p-2.5 text-sm dark:border-neutral-700"
          />
        </div>

        <div className="space-y-2.5 rounded-xl border border-neutral-200 bg-white p-4 dark:border-neutral-800 dark:bg-[#161B20]">
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-sm font-semibold">Transcribe Audio</h3>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={handleMicToggle}
                className={`min-h-[36px] rounded-lg px-2.5 text-xs font-medium flex items-center gap-1 ${
                  listening ? 'bg-red-600 text-white' : 'border border-neutral-200 hover:bg-neutral-100 dark:border-neutral-700 dark:hover:bg-neutral-800'
                }`}
              >
                {listening ? <MicOff className="h-3.5 w-3.5" /> : <Mic className="h-3.5 w-3.5" />}
                {listening ? 'Stop' : 'Mic'}
              </button>
              <label className="min-h-[36px] cursor-pointer rounded-lg border border-neutral-200 px-2.5 text-xs font-medium hover:bg-neutral-100 dark:border-neutral-700 dark:hover:bg-neutral-800 flex items-center gap-1">
                <Upload className="h-3.5 w-3.5" /> File
                <input type="file" accept="audio/*" className="hidden" onChange={(e) => void handleAudioUpload(e.target.files?.[0] ?? null)} />
              </label>
            </div>
          </div>
          <textarea
            rows={2}
            aria-label="Audio transcript"
            placeholder="Tap Mic to dictate offline or upload an audio clip."
            value={transcript}
            onChange={(e) => setTranscript(e.target.value)}
            className="w-full rounded-lg border border-neutral-200 bg-transparent p-2.5 text-sm dark:border-neutral-700"
          />
        </div>
      </div>

      <div className="space-y-3 rounded-xl border border-neutral-200 bg-white p-4 dark:border-neutral-800 dark:bg-[#161B20]">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-sm font-semibold">Retro Game SFX</h3>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => setSfxSeed((s) => ((s * 1664525 + 1013904223) >>> 0) % 9999)}
              className="min-h-[34px] rounded-lg border border-neutral-200 px-2.5 text-xs font-medium hover:bg-neutral-100 dark:border-neutral-700 dark:hover:bg-neutral-800"
            >
              Seed #{sfxSeed}
            </button>
            <button
              type="button"
              onClick={handleDownloadRetroSfx}
              className="min-h-[34px] rounded-lg border border-neutral-200 px-2.5 text-xs font-medium hover:bg-neutral-100 dark:border-neutral-700 dark:hover:bg-neutral-800 flex items-center gap-1"
            >
              <Download className="h-3.5 w-3.5" /> {lastSfx}.wav
            </button>
          </div>
        </div>
        <div className="grid grid-cols-4 gap-2 sm:grid-cols-8">
          {RETRO_SFX_PRESETS.map((preset) => (
            <button
              key={preset}
              type="button"
              onClick={() => handlePlayRetroSfx(preset)}
              className={`min-h-[38px] rounded-lg text-xs font-medium capitalize transition-colors ${
                lastSfx === preset
                  ? 'bg-blue-700 text-white dark:bg-blue-600'
                  : 'border border-neutral-200 bg-neutral-50 hover:bg-neutral-100 dark:border-neutral-700 dark:bg-neutral-900 dark:hover:bg-neutral-800'
              }`}
            >
              {preset}
            </button>
          ))}
        </div>
      </div>

      {notice && <p className="text-xs text-neutral-600 dark:text-neutral-400">{notice}</p>}
    </div>
  );
}
