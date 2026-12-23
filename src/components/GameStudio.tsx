import { useEffect, useRef, useState } from 'react';
import { Download, Pause, Play, RotateCcw, Volume2, VolumeX, Lightbulb } from 'lucide-react';
import { buildStandaloneGameHtml } from '../engines/localGenerators';
import {
  calculateNextScore,
  checkCircleCollision,
  checkWordGuess,
  clampDt,
  computeDifficultyRamp,
  getPuzzleHint,
  type GamePhase,
} from '../engines/gameRules';
import type { GameArchetype, GameSpec } from '../types/studio';
import { downloadTextFile, slugify } from '../utils/download';
import type { RuntimeLimits } from '../engines/localAiRuntime';

interface GameStudioProps {
  spec: GameSpec;
  onChange: (next: GameSpec) => void;
  limits?: RuntimeLimits;
}

function playTone(ctxRef: { current: AudioContext | null }, muted: boolean, freq: number, dur = 0.08, type: OscillatorType = 'triangle') {
  if (muted) return;
  if (!ctxRef.current) ctxRef.current = new AudioContext();
  const ctx = ctxRef.current;
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, ctx.currentTime);
  gain.gain.setValueAtTime(0.08, ctx.currentTime);
  gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + dur);
  osc.connect(gain);
  gain.connect(ctx.destination);
  osc.start();
  osc.stop(ctx.currentTime + dur + 0.02);
}

export function GameStudio({ spec, onChange, limits }: GameStudioProps) {
  const maxParticles = limits?.maxParticles ?? 140;
  const [phase, setPhase] = useState<GamePhase>(() =>
    typeof window !== 'undefined' && new URLSearchParams(window.location.search).get('autostart') === '1'
      ? 'playing'
      : 'title',
  );
  const [score, setScore] = useState(0);
  const [best, setBest] = useState(() => Number(localStorage.getItem('karsa_game_best') || 0));
  const [hp, setHp] = useState(3);
  const [muted, setMuted] = useState(false);

  // Puzzle state for glyph-grid
  const words = spec.words && spec.words.length ? spec.words : ['CRAFT', 'AUDIO', 'ORBIT'];
  const [wordIdx, setWordIdx] = useState(0);
  const [guess, setGuess] = useState('');
  const [hintTier, setHintTier] = useState<0 | 1 | 2 | 3>(0);
  const [puzzleMsg, setPuzzleMsg] = useState('');

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const phaseRef = useRef<GamePhase>(phase);
  const mutedRef = useRef(muted);
  const audioRef = useRef<AudioContext | null>(null);
  const keysRef = useRef(new Set<string>());
  const specRef = useRef(spec);
  const startFnRef = useRef<(() => void) | null>(null);

  phaseRef.current = phase;
  mutedRef.current = muted;
  specRef.current = spec;

  useEffect(() => {
    document.body.dataset.state = phase;
    return () => {
      delete document.body.dataset.state;
    };
  }, [phase]);

  useEffect(() => {
    if (score > best) {
      setBest(score);
      localStorage.setItem('karsa_game_best', String(score));
    }
  }, [score, best]);

  // Action / Arcade Canvas Engine (orbit-defender & sky-hopper)
  useEffect(() => {
    if (spec.archetype === 'glyph-grid') return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const W = 720;
    const H = 420;
    let raf = 0;
    let last = performance.now();
    let elapsed = 0;
    let localScore = 0;
    let localHp = 3;
    let combo = 0;
    let hitstop = 0;
    let shake = 0;

    // Shared player state
    let px = W / 2;
    let py = spec.archetype === 'sky-hopper' ? H - 64 : H - 56;
    let vy = 0;
    let grounded = true;
    let coyote = 0;
    let jumpBuffer = 0;
    let fireCd = 0;
    let spawnTimer = 0.7;

    type Enemy = { x: number; y: number; vx: number; vy: number; r: number; kind: 'swarmer' | 'kiter' | 'charger'; windup: number; flash: number };
    const enemies: Enemy[] = [];
    const bullets: Array<{ x: number; y: number }> = [];
    const particles: Array<{ x: number; y: number; vx: number; vy: number; life: number; color: string }> = [];
    const stars = Array.from({ length: 42 }, (_, i) => {
      const hx = Math.sin((i + 1) * 12.9898) * 43758.5453;
      const hy = Math.sin((i + 1) * 78.233) * 24634.6345;
      return {
        x: (hx - Math.floor(hx)) * (W - 24) + 12,
        y: (hy - Math.floor(hy)) * (H - 24) + 12,
        r: i % 4 === 0 ? 1.8 : 1.1,
      };
    });

    const spawnBurst = (x: number, y: number, color: string, count: number) => {
      for (let i = 0; i < count && particles.length < maxParticles; i++) {
        const a = Math.random() * Math.PI * 2;
        const spd = 60 + Math.random() * 160;
        particles.push({ x, y, vx: Math.cos(a) * spd, vy: Math.sin(a) * spd, life: 0.35 + Math.random() * 0.25, color });
      }
    };

    const resetSim = () => {
      elapsed = 0;
      localScore = 0;
      localHp = 3;
      combo = 0;
      hitstop = 0;
      shake = 0;
      px = specRef.current.archetype === 'sky-hopper' ? 140 : W / 2;
      py = specRef.current.archetype === 'sky-hopper' ? H - 64 : H - 56;
      vy = 0;
      grounded = true;
      coyote = 0;
      jumpBuffer = 0;
      fireCd = 0;
      spawnTimer = 0.55;
      enemies.length = 0;
      if (specRef.current.archetype === 'orbit-defender') {
        enemies.push(
          { x: W * 0.3, y: 66, vx: 0, vy: 76, r: 14, kind: 'swarmer', windup: 0, flash: 0 },
          { x: W * 0.68, y: 42, vx: -65, vy: 66, r: 14, kind: 'kiter', windup: 0, flash: 0 },
        );
      }
      bullets.length = 0;
      particles.length = 0;
      setScore(0);
      setHp(3);
      keysRef.current.clear();
    };

    startFnRef.current = () => {
      resetSim();
      setPhase('playing');
    };

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.code === 'Escape' || e.code === 'KeyP') {
        if (phaseRef.current === 'playing') setPhase('paused');
        else if (phaseRef.current === 'paused') setPhase('playing');
        return;
      }
      if (phaseRef.current === 'title' && (e.code === 'Enter' || e.code === 'Space')) {
        e.preventDefault();
        startFnRef.current?.();
        return;
      }
      if (e.code === 'Space' && !e.repeat) {
        jumpBuffer = 0.12;
      }
      keysRef.current.add(e.code);
    };
    const onKeyUp = (e: KeyboardEvent) => {
      keysRef.current.delete(e.code);
      if (e.code === 'Space' && vy < -180 && specRef.current.archetype === 'sky-hopper') {
        vy *= 0.45;
      }
    };
    const onBlur = () => keysRef.current.clear();

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', onBlur);

    const loop = (now: number) => {
      const dt = clampDt((now - last) / 1000);
      last = now;
      const s = specRef.current;

      if (phaseRef.current === 'playing') {
        elapsed += dt;
        if (hitstop > 0) {
          hitstop = Math.max(0, hitstop - dt);
        } else if (s.archetype === 'orbit-defender') {
          const move = (keysRef.current.has('ArrowRight') || keysRef.current.has('KeyD') ? 1 : 0) -
            (keysRef.current.has('ArrowLeft') || keysRef.current.has('KeyA') ? 1 : 0);
          px = Math.max(28, Math.min(W - 28, px + move * 320 * s.speedScale * dt));
          fireCd -= dt;
          if (keysRef.current.has('Space') && fireCd <= 0) {
            bullets.push({ x: px, y: py - 18 });
            fireCd = 0.18;
            playTone(audioRef, mutedRef.current, 520, 0.05);
          }

          const ramp = computeDifficultyRamp(elapsed, localScore, s.speedScale);
          spawnTimer -= dt;
          if (spawnTimer <= 0 && enemies.length < 18) {
            const roll = Math.random();
            const kind = roll < 0.5 ? 'swarmer' : roll < 0.8 ? 'kiter' : 'charger';
            enemies.push({
              x: 40 + Math.random() * (W - 80),
              y: -22,
              vx: kind === 'kiter' ? (Math.random() < 0.5 ? -80 : 80) : 0,
              vy: ramp.enemySpeed * (kind === 'charger' ? 0.65 : kind === 'kiter' ? 0.85 : 1),
              r: kind === 'charger' ? 19 : 14,
              kind,
              windup: kind === 'charger' ? 0.55 : 0,
              flash: 0,
            });
            spawnTimer = ramp.spawnInterval;
          }

          for (let i = bullets.length - 1; i >= 0; i--) {
            bullets[i].y -= 520 * dt;
            if (bullets[i].y < -12) bullets.splice(i, 1);
          }

          for (let i = enemies.length - 1; i >= 0; i--) {
            const e = enemies[i];
            if (e.kind === 'kiter') {
              e.x += e.vx * dt;
              if (e.x < 30 || e.x > W - 30) e.vx *= -1;
            } else if (e.kind === 'charger' && e.y > 110) {
              if (e.windup > 0) {
                e.windup -= dt;
              } else {
                e.y += ramp.enemySpeed * 1.9 * dt;
                e.x += Math.sign(px - e.x) * 45 * dt;
              }
            }
            if (!(e.kind === 'charger' && e.y > 110 && e.windup > 0)) {
              e.y += e.vy * dt;
            }

            let destroyed = false;
            for (let j = bullets.length - 1; j >= 0; j--) {
              if (checkCircleCollision(bullets[j].x, bullets[j].y, 6, e.x, e.y, e.r)) {
                bullets.splice(j, 1);
                combo += 1;
                localScore = calculateNextScore(localScore, e.kind === 'charger' ? 20 : 10, combo);
                setScore(localScore);
                spawnBurst(e.x, e.y, s.accentColor, 10);
                playTone(audioRef, mutedRef.current, 260 + Math.min(combo * 18, 260), 0.08, 'square');
                hitstop = e.kind === 'charger' ? 0.04 : 0.018;
                shake = Math.min(1, shake + 0.25);
                destroyed = true;
                break;
              }
            }
            if (destroyed) {
              enemies.splice(i, 1);
              continue;
            }
            if (e.y > H - 14 || checkCircleCollision(e.x, e.y, e.r, px, py, 16)) {
              enemies.splice(i, 1);
              localHp -= 1;
              combo = 0;
              setHp(localHp);
              shake = 0.7;
              spawnBurst(px, py, '#EF4444', 16);
              playTone(audioRef, mutedRef.current, 120, 0.18, 'sawtooth');
              if (localHp <= 0) setPhase('gameover');
            }
          }
        } else {
          // sky-hopper platformer/runner
          if (grounded) coyote = 0.1;
          else coyote = Math.max(0, coyote - dt);
          if (jumpBuffer > 0) jumpBuffer = Math.max(0, jumpBuffer - dt);
          if (jumpBuffer > 0 && coyote > 0) {
            vy = -520;
            grounded = false;
            coyote = 0;
            jumpBuffer = 0;
            playTone(audioRef, mutedRef.current, 440, 0.09);
            spawnBurst(px, py + 16, s.accentColor, 6);
          }
          vy += 1260 * dt;
          py += vy * dt;
          if (py >= H - 64) {
            py = H - 64;
            vy = 0;
            grounded = true;
          }
          spawnTimer -= dt;
          const ramp = computeDifficultyRamp(elapsed, localScore, s.speedScale);
          if (spawnTimer <= 0) {
            enemies.push({
              x: W + 24,
              y: Math.random() < 0.3 ? H - 118 : H - 62,
              vx: -ramp.enemySpeed * 2.1,
              vy: 0,
              r: 16,
              kind: 'swarmer',
              windup: 0,
              flash: 0,
            });
            spawnTimer = ramp.spawnInterval * 1.15;
          }
          for (let i = enemies.length - 1; i >= 0; i--) {
            const e = enemies[i];
            e.x += e.vx * dt;
            if (e.x < -30) {
              enemies.splice(i, 1);
              localScore += 15;
              setScore(localScore);
              continue;
            }
            if (checkCircleCollision(e.x, e.y, e.r, px, py, 16)) {
              enemies.splice(i, 1);
              localHp -= 1;
              setHp(localHp);
              shake = 0.65;
              playTone(audioRef, mutedRef.current, 130, 0.16, 'sawtooth');
              if (localHp <= 0) setPhase('gameover');
            }
          }
        }
      }

      for (let i = particles.length - 1; i >= 0; i--) {
        const pt = particles[i];
        pt.life -= dt;
        pt.x += pt.vx * dt;
        pt.y += pt.vy * dt;
        if (pt.life <= 0) particles.splice(i, 1);
      }
      shake = Math.max(0, shake - dt * 2.5);

      // Draw
      ctx.save();
      if (shake > 0) {
        const mag = shake * shake * 8;
        ctx.translate((Math.random() - 0.5) * mag, (Math.random() - 0.5) * mag);
      }
      ctx.fillStyle = s.bgColor;
      ctx.fillRect(0, 0, W, H);

      // Subtle star/ground reference lines
      ctx.fillStyle = 'rgba(255,255,255,0.28)';
      for (const st of stars) {
        ctx.beginPath();
        ctx.arc(st.x, st.y, st.r, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.strokeStyle = 'rgba(255,255,255,0.06)';
      ctx.lineWidth = 1;
      for (let y = 70; y < H; y += 70) {
        ctx.beginPath();
        ctx.moveTo(0, y);
        ctx.lineTo(W, y);
        ctx.stroke();
      }
      if (s.archetype === 'sky-hopper') {
        ctx.fillStyle = 'rgba(255,255,255,0.16)';
        ctx.fillRect(0, H - 46, W, 3);
      }

      // Player
      ctx.fillStyle = s.primaryColor;
      if (s.archetype === 'orbit-defender') {
        ctx.beginPath();
        ctx.moveTo(px, py - 18);
        ctx.lineTo(px - 16, py + 15);
        ctx.lineTo(px + 16, py + 15);
        ctx.closePath();
        ctx.fill();
      } else {
        ctx.fillRect(px - 14, py - 16, 28, 32);
      }

      // Bullets
      ctx.fillStyle = s.accentColor;
      for (const b of bullets) ctx.fillRect(b.x - 3, b.y - 8, 6, 14);

      // Enemies with distinct silhouettes and windup telegraph
      for (const e of enemies) {
        if (e.kind === 'charger' && e.windup > 0 && e.y > 110) {
          ctx.strokeStyle = '#F59E0B';
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.arc(e.x, e.y, e.r + 8, 0, Math.PI * 2);
          ctx.stroke();
        }
        ctx.fillStyle = e.kind === 'charger' ? '#F59E0B' : e.kind === 'kiter' ? '#38BDF8' : '#FB7185';
        ctx.beginPath();
        if (e.kind === 'kiter') {
          ctx.rect(e.x - e.r, e.y - e.r, e.r * 2, e.r * 2);
        } else {
          ctx.arc(e.x, e.y, e.r, 0, Math.PI * 2);
        }
        ctx.fill();
      }

      // Particles
      for (const pt of particles) {
        ctx.globalAlpha = Math.max(0, pt.life * 2);
        ctx.fillStyle = pt.color;
        ctx.fillRect(pt.x - 2.5, pt.y - 2.5, 5, 5);
      }
      ctx.globalAlpha = 1;
      ctx.restore();

      raf = requestAnimationFrame(loop);
    };

    raf = requestAnimationFrame(loop);
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', onBlur);
    };
  }, [spec.archetype]);

  const handleExport = () => {
    const html = buildStandaloneGameHtml(spec);
    downloadTextFile(`${slugify(spec.title)}-game.html`, html, 'text/html;charset=utf-8');
  };

  const holdKey = (code: string, down: boolean) => {
    if (down) keysRef.current.add(code);
    else keysRef.current.delete(code);
  };

  const currentWord = words[wordIdx % words.length];
  const scrambled = currentWord.split('').reverse().join('');

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <select
            aria-label="Game archetype"
            value={spec.archetype}
            onChange={(e) => {
              onChange({ ...spec, archetype: e.target.value as GameArchetype });
              setPhase('title');
            }}
            className="min-h-[40px] rounded-lg border border-neutral-200 bg-white px-3 text-sm dark:border-neutral-700 dark:bg-[#161B20]"
          >
            <option value="orbit-defender">Orbit Defender</option>
            <option value="sky-hopper">Sky Hopper</option>
            <option value="glyph-grid">Word Puzzle</option>
          </select>
          <button
            type="button"
            aria-label={muted ? 'Unmute game audio' : 'Mute game audio'}
            onClick={() => setMuted((m) => !m)}
            className="min-h-[40px] min-w-[40px] rounded-lg border border-neutral-200 flex items-center justify-center hover:bg-neutral-100 dark:border-neutral-700 dark:hover:bg-neutral-800"
          >
            {muted ? <VolumeX className="h-4 w-4" /> : <Volume2 className="h-4 w-4" />}
          </button>
        </div>

        <button
          type="button"
          onClick={handleExport}
          className="min-h-[40px] rounded-lg bg-blue-700 px-3.5 text-sm font-medium text-white hover:bg-blue-800 dark:bg-blue-600 flex items-center gap-1.5"
        >
          <Download className="h-4 w-4" /> Export Game
        </button>
      </div>

      {spec.archetype === 'glyph-grid' ? (
        <div className="flex min-h-[380px] flex-col items-center justify-center gap-5 rounded-xl border border-neutral-200 bg-[#F8FAFC] p-6 text-neutral-900 dark:border-neutral-700">
          <div className="flex w-full max-w-md items-center justify-between text-xs font-medium text-neutral-500 tabular-nums">
            <span>Word {wordIdx + 1}/{words.length}</span>
            <span>Score {score} · Best {best}</span>
          </div>
          <div className="flex flex-wrap justify-center gap-2">
            {scrambled.split('').map((ch, idx) => (
              <div
                key={idx}
                className="flex h-12 w-12 items-center justify-center rounded-lg border border-neutral-300 bg-white text-xl font-bold shadow-sm"
              >
                {ch}
              </div>
            ))}
          </div>
          <form
            className="flex w-full max-w-sm gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              if (checkWordGuess(currentWord, guess)) {
                setScore((s) => s + Math.max(10, 40 - hintTier * 10));
                setPuzzleMsg('Correct!');
                setGuess('');
                setHintTier(0);
                setWordIdx((i) => (i + 1) % words.length);
                playTone(audioRef, mutedRef.current, 620, 0.12);
              } else {
                setPuzzleMsg('Try again.');
                playTone(audioRef, mutedRef.current, 190, 0.1);
              }
            }}
          >
            <input
              type="text"
              aria-label="Your word guess"
              placeholder="Unscramble the word"
              value={guess}
              onChange={(e) => setGuess(e.target.value)}
              className="min-h-[46px] flex-1 rounded-lg border border-neutral-300 bg-white px-3 text-base font-medium uppercase"
            />
            <button type="submit" className="min-h-[46px] rounded-lg bg-blue-700 px-5 text-sm font-semibold text-white">
              Check
            </button>
          </form>
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setHintTier((t) => (t < 3 ? ((t + 1) as 1 | 2 | 3) : 3))}
              className="min-h-[40px] rounded-lg border border-neutral-300 bg-white px-3.5 text-sm font-medium flex items-center gap-1.5"
            >
              <Lightbulb className="h-4 w-4 text-amber-600" /> Hint
            </button>
            {hintTier > 0 && (
              <span className="text-sm text-neutral-600">{getPuzzleHint(currentWord, hintTier as 1 | 2 | 3)}</span>
            )}
          </div>
          {puzzleMsg && <p className="text-sm font-medium text-blue-700">{puzzleMsg}</p>}
        </div>
      ) : (
        <div className="relative overflow-hidden rounded-xl border border-neutral-200 bg-slate-950 dark:border-neutral-800">
          <canvas
            ref={canvasRef}
            width={720}
            height={420}
            data-testid="game-canvas"
            className="block h-auto w-full"
          />

          <div className="pointer-events-none absolute top-3 left-3 right-3 flex items-center justify-between text-sm font-semibold text-white tabular-nums">
            <span aria-label="Game score">Score {score} · Best {best}</span>
            <div className="pointer-events-auto flex items-center gap-2">
              <span aria-label="Player health">HP {hp}</span>
              {phase === 'playing' && (
                <button
                  type="button"
                  aria-label="Pause game"
                  onClick={() => setPhase('paused')}
                  className="min-h-[34px] min-w-[34px] rounded-md bg-black/60 flex items-center justify-center"
                >
                  <Pause className="h-4 w-4" />
                </button>
              )}
            </div>
          </div>

          {phase !== 'playing' && (
            <div className="absolute inset-0 flex flex-col items-center justify-center gap-4 bg-slate-950/82 p-6 text-center text-white">
              <h2 className="text-2xl font-bold tracking-tight sm:text-3xl">
                {phase === 'title' ? spec.title : phase === 'paused' ? 'Paused' : 'Game Over'}
              </h2>
              <p className="text-sm text-white/75 tabular-nums">
                {phase === 'title'
                  ? spec.archetype === 'orbit-defender'
                    ? 'Arrows / WASD Move · Space Fire · Esc Pause'
                    : 'Space Jump · Esc Pause'
                  : `Score ${score} · Best ${best}`}
              </p>
              <div className="flex items-center gap-2">
                {phase === 'paused' ? (
                  <button
                    type="button"
                    onClick={() => setPhase('playing')}
                    className="min-h-[44px] rounded-lg bg-blue-600 px-6 text-sm font-semibold text-white flex items-center gap-1.5"
                  >
                    <Play className="h-4 w-4" /> Resume
                  </button>
                ) : (
                  <button
                    type="button"
                    data-start="true"
                    onClick={() => startFnRef.current?.()}
                    className="min-h-[44px] rounded-lg bg-blue-600 px-6 text-sm font-semibold text-white flex items-center gap-1.5"
                  >
                    {phase === 'gameover' ? <RotateCcw className="h-4 w-4" /> : <Play className="h-4 w-4" />}
                    {phase === 'gameover' ? 'Play Again' : 'Start Game'}
                  </button>
                )}
              </div>
            </div>
          )}

          {phase === 'playing' && (
            <div className="flex items-center justify-between gap-2 bg-slate-900 px-3 py-2 sm:hidden">
              {spec.archetype === 'orbit-defender' ? (
                <>
                  <button
                    type="button"
                    onPointerDown={() => holdKey('ArrowLeft', true)}
                    onPointerUp={() => holdKey('ArrowLeft', false)}
                    onPointerLeave={() => holdKey('ArrowLeft', false)}
                    className="min-h-[48px] flex-1 rounded-lg bg-white/12 text-sm font-semibold text-white"
                  >
                    Left
                  </button>
                  <button
                    type="button"
                    onPointerDown={() => holdKey('Space', true)}
                    onPointerUp={() => holdKey('Space', false)}
                    onPointerLeave={() => holdKey('Space', false)}
                    className="min-h-[48px] flex-1 rounded-lg bg-blue-600 text-sm font-semibold text-white"
                  >
                    Fire
                  </button>
                  <button
                    type="button"
                    onPointerDown={() => holdKey('ArrowRight', true)}
                    onPointerUp={() => holdKey('ArrowRight', false)}
                    onPointerLeave={() => holdKey('ArrowRight', false)}
                    className="min-h-[48px] flex-1 rounded-lg bg-white/12 text-sm font-semibold text-white"
                  >
                    Right
                  </button>
                </>
              ) : (
                <button
                  type="button"
                  onPointerDown={() => {
                    window.dispatchEvent(new KeyboardEvent('keydown', { code: 'Space' }));
                  }}
                  onPointerUp={() => {
                    window.dispatchEvent(new KeyboardEvent('keyup', { code: 'Space' }));
                  }}
                  className="min-h-[48px] w-full rounded-lg bg-blue-600 text-sm font-semibold text-white"
                >
                  Jump
                </button>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
