import { useEffect, useRef, useState } from 'react';
import { Download, Heart, Lightbulb, Pause, Play, RotateCcw, Volume2, VolumeX } from 'lucide-react';
import { buildGameAssetZip, buildStandaloneGameHtml } from '../engines/localGenerators';
import {
  calculateNextScore,
  checkCircleCollision,
  checkWordGuess,
  clampDt,
  computeDifficultyRamp,
  computeTraumaShake,
  computeWaveNumber,
  countActiveAttackers,
  createDeterministicStream,
  createParticlePool,
  dampSquashStretch,
  dampValue,
  deriveSessionSeed,
  difficultySpeedMultiplier,
  emitParticles,
  ENEMY_AI_TUNING,
  getPuzzleHint,
  isCircleInViewport,
  stepCoyoteAndBuffer,
  stepEnemyAiEntity,
  stepParticlePool,
  type EnemyAiEntity,
  type EnemyAiRole,
  type GamePhase,
  type SquashStretch,
} from '../engines/gameRules';
import type { GameArchetype, GameDifficulty, GameSpec } from '../types/studio';
import { downloadBlob, downloadTextFile, slugify } from '../utils/download';
import type { RuntimeLimits } from '../engines/localAiRuntime';

interface GameStudioProps {
  spec: GameSpec;
  onChange: (next: GameSpec) => void;
  limits?: RuntimeLimits;
}

function playTone(
  ctxRef: { current: AudioContext | null },
  muted: boolean,
  freq: number,
  dur = 0.08,
  type: OscillatorType = 'triangle',
) {
  if (muted) return;
  try {
    if (!ctxRef.current) ctxRef.current = new AudioContext();
    const ctx = ctxRef.current;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, ctx.currentTime);
    gain.gain.setValueAtTime(0.075, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + dur);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + dur + 0.02);
  } catch {
    // Web Audio unavailable in restricted environments
  }
}

export function GameStudio({ spec, onChange, limits }: GameStudioProps) {
  const maxParticles = limits?.maxParticles ?? 140;
  const [phase, setPhase] = useState<GamePhase>(() =>
    typeof window !== 'undefined' && new URLSearchParams(window.location.search).get('autostart') === '1'
      ? 'playing'
      : 'title',
  );
  const [score, setScore] = useState(0);
  const [combo, setCombo] = useState(0);
  const [wave, setWave] = useState(1);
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
  const laneStepRef = useRef<((delta: number) => void) | null>(null);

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

  // Unified Action / Arcade / Runner / Racer Canvas Engine
  useEffect(() => {
    if (spec.archetype === 'glyph-grid') return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const W = 720;
    const H = 420;
    const viewport = { left: 0, right: W, top: 0, bottom: H };
    const roadW = 360;
    const roadX = (W - roadW) / 2;
    const laneW = roadW / 3;

    const seedBundle = deriveSessionSeed(specRef.current.title, specRef.current.seed);
    const rng = createDeterministicStream(seedBundle.worldSeed);
    const particles = createParticlePool(maxParticles);

    const stars = Array.from({ length: 44 }, (_, i) => ({
      x: rng.range(12, W - 12),
      y: rng.range(12, H - 12),
      r: i % 4 === 0 ? 1.9 : 1.1,
      spd: i % 3 === 0 ? 28 : 14,
    }));

    let raf = 0;
    let last = performance.now();
    let elapsed = 0;
    let localScore = 0;
    let localHp = 3;
    let localCombo = 0;
    let localWave = 1;
    let hitstop = 0;
    let trauma = 0;
    let roadOffset = 0;

    let px = W / 2;
    let py = H - 58;
    let vy = 0;
    let lane = 1;
    let tilt = 0;
    let grounded = true;
    let coyote = 0;
    let jumpBuffer = 0;
    let squash: SquashStretch = { scaleX: 1, scaleY: 1 };
    let fireCd = 0;
    let spawnTimer = 0.6;

    const enemies: EnemyAiEntity[] = [];
    const bullets: Array<{ x: number; y: number }> = [];
    const gems: Array<{ x: number; y: number; vx: number }> = [];

    const resetSim = () => {
      const arch = specRef.current.archetype;
      elapsed = 0;
      localScore = 0;
      localHp = 3;
      localCombo = 0;
      localWave = 1;
      hitstop = 0;
      trauma = 0;
      lane = 1;
      tilt = 0;
      px = arch === 'sky-hopper' ? 148 : W / 2;
      py = arch === 'sky-hopper' ? H - 64 : H - 58;
      vy = 0;
      grounded = true;
      coyote = 0;
      jumpBuffer = 0;
      squash = { scaleX: 1, scaleY: 1 };
      fireCd = 0;
      spawnTimer = 0.55;
      enemies.length = 0;
      bullets.length = 0;
      gems.length = 0;
      particles.life.fill(0);
      particles.activeCount = 0;
      if (arch === 'orbit-defender') {
        enemies.push(
          { role: 'swarmer', state: 'chase', x: W * 0.3, y: 60, vx: 0, vy: 76, r: 13, hp: 1, windup: 0, flash: 0, phase: 0 },
          { role: 'kiter', state: 'chase', x: W * 0.7, y: 42, vx: -72, vy: 62, r: 14, hp: 1, windup: 0, flash: 0, phase: 1.2 },
        );
      }
      setScore(0);
      setCombo(0);
      setWave(1);
      setHp(3);
      keysRef.current.clear();
    };

    startFnRef.current = () => {
      resetSim();
      setPhase('playing');
    };

    laneStepRef.current = (delta: number) => {
      lane = Math.max(0, Math.min(2, lane + delta));
      tilt = delta * 0.28;
      playTone(audioRef, mutedRef.current, delta < 0 ? 320 : 360, 0.05);
    };

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.code === 'Escape' || e.code === 'KeyP') {
        if (phaseRef.current === 'playing') setPhase('paused');
        else if (phaseRef.current === 'paused') setPhase('playing');
        return;
      }
      if (e.code === 'KeyM') {
        setMuted((m) => !m);
        return;
      }
      if (phaseRef.current === 'title' && (e.code === 'Enter' || e.code === 'Space')) {
        e.preventDefault();
        startFnRef.current?.();
        return;
      }
      if (phaseRef.current === 'playing' && specRef.current.archetype === 'lane-racer' && !e.repeat) {
        if (e.code === 'ArrowLeft' || e.code === 'KeyA') laneStepRef.current?.(-1);
        if (e.code === 'ArrowRight' || e.code === 'KeyD') laneStepRef.current?.(1);
      }
      if (e.code === 'Space' && !e.repeat) {
        jumpBuffer = 0.13;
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

    const handleDamage = (dx: number, dy: number) => {
      localHp -= 1;
      localCombo = 0;
      setHp(localHp);
      setCombo(0);
      trauma = 0.85;
      hitstop = 0.05;
      emitParticles(particles, dx, dy, '#EF4444', 18, rng.next);
      playTone(audioRef, mutedRef.current, 118, 0.18, 'sawtooth');
      if (localHp <= 0) setPhase('gameover');
    };

    const addPoints = (base: number, isCombo = true) => {
      if (isCombo) {
        localCombo += 1;
        setCombo(localCombo);
      }
      localScore = calculateNextScore(localScore, base, localCombo);
      const nextWave = computeWaveNumber(localScore);
      if (nextWave > localWave) {
        localWave = nextWave;
        setWave(localWave);
        playTone(audioRef, mutedRef.current, 680, 0.12);
      }
      setScore(localScore);
    };

    const loop = (now: number) => {
      const dt = clampDt((now - last) / 1000);
      last = now;
      const s = specRef.current;
      const diffMul = difficultySpeedMultiplier(s.difficulty) * s.speedScale;
      const sfxWave: OscillatorType =
        s.enemyShape === 'diamond' ? 'square' : s.enemyShape === 'hex' ? 'sawtooth' : 'triangle';

      if (phaseRef.current === 'playing') {
        elapsed += dt;
        const ramp = computeDifficultyRamp(elapsed, localScore, diffMul);

        // Ambient star scroll
        for (const st of stars) {
          st.y += st.spd * dt;
          if (st.y > H) st.y = 4;
        }

        if (hitstop > 0) {
          hitstop = Math.max(0, hitstop - dt);
        } else if (s.archetype === 'orbit-defender') {
          const move =
            (keysRef.current.has('ArrowRight') || keysRef.current.has('KeyD') ? 1 : 0) -
            (keysRef.current.has('ArrowLeft') || keysRef.current.has('KeyA') ? 1 : 0);
          px = Math.max(28, Math.min(W - 28, px + move * 330 * diffMul * dt));
          tilt = dampValue(tilt, move * 0.2, 12, dt);

          fireCd -= dt;
          if (keysRef.current.has('Space') && fireCd <= 0) {
            bullets.push({ x: px, y: py - 18 });
            fireCd = 0.16;
            playTone(audioRef, mutedRef.current, 520 + (rng.next() - 0.5) * 40, 0.05, sfxWave);
          }

          spawnTimer -= dt;
          if (spawnTimer <= 0 && enemies.length < 18) {
            const roll = rng.next();
            const role: EnemyAiRole = roll < 0.42 ? 'swarmer' : roll < 0.68 ? 'kiter' : roll < 0.86 ? 'orbiter' : 'charger';
            const t = ENEMY_AI_TUNING[role];
            enemies.push({
              role,
              state: 'chase',
              x: 42 + rng.next() * (W - 84),
              y: -22,
              vx: role === 'kiter' ? (rng.next() < 0.5 ? -84 : 84) : 0,
              vy: ramp.enemySpeed * t.speedMul,
              r: t.radius,
              hp: t.hp,
              windup: 0,
              flash: 0,
              phase: rng.next() * Math.PI * 2,
            });
            spawnTimer = ramp.spawnInterval;
          }

          for (let i = bullets.length - 1; i >= 0; i--) {
            bullets[i].y -= 540 * dt;
            if (bullets[i].y < -12) bullets.splice(i, 1);
          }

          for (let i = enemies.length - 1; i >= 0; i--) {
            const e = enemies[i];
            const canToken = countActiveAttackers(enemies) < ramp.maxConcurrentAttackers;
            const ai = stepEnemyAiEntity(e, px, W, ramp.enemySpeed, dt, canToken);
            if (ai.startedTelegraph) playTone(audioRef, mutedRef.current, 210, 0.12, 'sawtooth');

            let removed = false;
            for (let j = bullets.length - 1; j >= 0; j--) {
              if (checkCircleCollision(bullets[j].x, bullets[j].y, 6, e.x, e.y, e.r)) {
                bullets.splice(j, 1);
                e.hp -= 1;
                e.flash = 0.09;
                if (e.hp <= 0) {
                  addPoints(ENEMY_AI_TUNING[e.role].points);
                  emitParticles(particles, e.x, e.y, s.accentColor, e.role === 'charger' ? 18 : 11, rng.next);
                  playTone(audioRef, mutedRef.current, 260 + Math.min(localCombo * 16, 260), 0.08, 'square');
                  hitstop = e.role === 'charger' ? 0.036 : 0.016;
                  trauma = Math.min(1, trauma + (e.role === 'charger' ? 0.42 : 0.24));
                  enemies.splice(i, 1);
                  removed = true;
                } else {
                  emitParticles(particles, e.x, e.y, '#FFFFFF', 5, rng.next);
                  playTone(audioRef, mutedRef.current, 390, 0.04, 'square');
                }
                break;
              }
            }
            if (removed) continue;
            if (e.y > H - 14 || checkCircleCollision(e.x, e.y, e.r, px, py, 16)) {
              enemies.splice(i, 1);
              handleDamage(px, py);
            }
          }
        } else if (s.archetype === 'lane-racer') {
          const boost = keysRef.current.has('Space') ? 1.48 : 1;
          roadOffset = (roadOffset + 290 * diffMul * boost * dt) % 44;
          const targetX = roadX + laneW * lane + laneW / 2;
          px = dampValue(px, targetX, 15, dt);
          tilt = dampValue(tilt, 0, 10, dt);

          if (boost > 1 && rng.next() < 0.45) {
            emitParticles(particles, px, py + 24, s.accentColor, 1, rng.next, 25, 70);
          }

          spawnTimer -= dt;
          if (spawnTimer <= 0 && enemies.length < 10) {
            const ln = rng.int(0, 2);
            enemies.push({
              role: 'swarmer',
              state: 'chase',
              x: roadX + laneW * ln + laneW / 2,
              y: -38,
              vx: 0,
              vy: (210 + localScore * 0.35) * diffMul * boost,
              r: 18,
              hp: 1,
              windup: 0,
              flash: 0,
              phase: 0,
            });
            spawnTimer = Math.max(0.42, ramp.spawnInterval * 0.85) / boost;
          }

          for (let i = enemies.length - 1; i >= 0; i--) {
            const e = enemies[i];
            e.y += e.vy * dt;
            if (e.y > H + 46) {
              enemies.splice(i, 1);
              addPoints(boost > 1 ? 20 : 12);
              continue;
            }
            if (Math.abs(e.x - px) < 28 && Math.abs(e.y - py) < 42) {
              enemies.splice(i, 1);
              handleDamage(px, py);
            }
          }
        } else {
          // sky-hopper physics runner with coyote time, jump buffer, squash/stretch & gem pickups
          const cb = stepCoyoteAndBuffer(grounded, coyote, jumpBuffer, dt);
          coyote = cb.coyote;
          jumpBuffer = cb.buffer;
          if (cb.shouldJump) {
            vy = -530;
            grounded = false;
            squash = { scaleX: 0.82, scaleY: 1.2 };
            playTone(audioRef, mutedRef.current, 460, 0.09, sfxWave);
            emitParticles(particles, px, py + 16, s.accentColor, 7, rng.next);
          }
          const wasAirborne = !grounded;
          vy += 1280 * dt;
          py += vy * dt;
          if (py >= H - 64) {
            py = H - 64;
            vy = 0;
            grounded = true;
            if (wasAirborne) {
              squash = { scaleX: 1.22, scaleY: 0.78 };
              emitParticles(particles, px, py + 16, '#94A3B8', 5, rng.next, 30, 80);
            }
          }
          squash = dampSquashStretch(squash, dt, 14);

          spawnTimer -= dt;
          if (spawnTimer <= 0) {
            const high = rng.next() < 0.3;
            enemies.push({
              role: 'swarmer',
              state: 'chase',
              x: W + 24,
              y: high ? H - 118 : H - 62,
              vx: -ramp.enemySpeed * 2.1,
              vy: 0,
              r: 15,
              hp: 1,
              windup: 0,
              flash: 0,
              phase: 0,
            });
            if (rng.next() < 0.55) {
              gems.push({ x: W + 90, y: high ? H - 70 : H - 130, vx: -ramp.enemySpeed * 2.1 });
            }
            spawnTimer = Math.max(0.68, ramp.spawnInterval * 1.15);
          }
          for (let i = gems.length - 1; i >= 0; i--) {
            const g = gems[i];
            g.x += g.vx * dt;
            if (g.x < -20) {
              gems.splice(i, 1);
              continue;
            }
            if (checkCircleCollision(g.x, g.y, 10, px, py, 20)) {
              gems.splice(i, 1);
              addPoints(25);
              emitParticles(particles, g.x, g.y, '#FBBF24', 10, rng.next);
              playTone(audioRef, mutedRef.current, 740, 0.08);
            }
          }
          for (let i = enemies.length - 1; i >= 0; i--) {
            const e = enemies[i];
            e.x += e.vx * dt;
            if (e.x < -30) {
              enemies.splice(i, 1);
              addPoints(15, false);
              continue;
            }
            if (checkCircleCollision(e.x, e.y, e.r, px, py, 16)) {
              enemies.splice(i, 1);
              handleDamage(px, py);
            }
          }
        }
      }

      stepParticlePool(particles, dt, s.archetype === 'sky-hopper' ? 220 : 0);
      trauma = Math.max(0, trauma - dt * 2.4);

      // Render frame
      ctx.save();
      if (trauma > 0) {
        const mag = computeTraumaShake(trauma, 9);
        ctx.translate((rng.next() - 0.5) * mag, (rng.next() - 0.5) * mag);
      }

      ctx.fillStyle = s.bgColor;
      ctx.fillRect(0, 0, W, H);

      const theme = s.visualTheme ?? 'nebula';
      const animT = now * 0.001;
      if (theme === 'grid') {
        ctx.strokeStyle = s.primaryColor;
        ctx.globalAlpha = 0.16;
        ctx.lineWidth = 1;
        for (let x = 0; x <= W; x += 48) {
          ctx.beginPath();
          ctx.moveTo(x, 0);
          ctx.lineTo(x, H);
          ctx.stroke();
        }
        const scrollY = (animT * 36) % 48;
        for (let y = scrollY; y < H; y += 48) {
          ctx.beginPath();
          ctx.moveTo(0, y);
          ctx.lineTo(W, y);
          ctx.stroke();
        }
        ctx.globalAlpha = 1;
      } else if (theme === 'peaks') {
        ctx.fillStyle = s.primaryColor;
        ctx.globalAlpha = 0.2;
        ctx.beginPath();
        ctx.moveTo(0, H);
        for (let x = 0; x <= W + 60; x += 60) {
          ctx.lineTo(x, H * 0.68 - Math.abs(Math.sin(x * 0.009 + animT * 0.2)) * 68);
        }
        ctx.lineTo(W, H);
        ctx.closePath();
        ctx.fill();
        ctx.globalAlpha = 1;
      } else if (theme === 'dusk') {
        const grad = ctx.createLinearGradient(0, 0, 0, H);
        grad.addColorStop(0, s.bgColor);
        grad.addColorStop(1, `${s.accentColor}40`);
        ctx.fillStyle = grad;
        ctx.fillRect(0, 0, W, H);
      }

      if (s.archetype === 'lane-racer') {
        // Road asphalt + crisp lane dividers + glowing curbs + scrolling roadside posts
        ctx.fillStyle = '#1E293B';
        ctx.fillRect(roadX, 0, roadW, H);
        ctx.fillStyle = s.primaryColor;
        ctx.fillRect(roadX - 6, 0, 6, H);
        ctx.fillRect(roadX + roadW, 0, 6, H);
        const postSpacing = 68;
        const postOff = (roadOffset * 2.2) % postSpacing;
        ctx.fillStyle = s.accentColor;
        for (let pyPost = postOff - postSpacing; pyPost < H + postSpacing; pyPost += postSpacing) {
          ctx.globalAlpha = 0.55;
          ctx.fillRect(roadX - 24, pyPost, 8, 22);
          ctx.fillRect(roadX + roadW + 16, pyPost, 8, 22);
        }
        ctx.globalAlpha = 1;
        ctx.strokeStyle = 'rgba(255,255,255,0.34)';
        ctx.lineWidth = 3;
        ctx.setLineDash([22, 22]);
        ctx.lineDashOffset = -roadOffset;
        for (let l = 1; l < 3; l++) {
          ctx.beginPath();
          ctx.moveTo(roadX + laneW * l, 0);
          ctx.lineTo(roadX + laneW * l, H);
          ctx.stroke();
        }
        ctx.setLineDash([]);
      } else {
        ctx.fillStyle = 'rgba(255,255,255,0.34)';
        for (const st of stars) {
          ctx.beginPath();
          ctx.arc(st.x, st.y, st.r, 0, Math.PI * 2);
          ctx.fill();
        }
        if (theme === 'nebula') {
          ctx.strokeStyle = 'rgba(255,255,255,0.05)';
          ctx.lineWidth = 1;
          for (let y = 70; y < H; y += 70) {
            ctx.beginPath();
            ctx.moveTo(0, y);
            ctx.lineTo(W, y);
            ctx.stroke();
          }
        }
        if (s.archetype === 'sky-hopper') {
          // Parallax horizon clouds & drifting ridge beneath runner
          ctx.fillStyle = s.accentColor;
          ctx.globalAlpha = 0.14;
          for (let c = 0; c < 4; c++) {
            const cxCloud = ((W + 120 - ((animT * 28 + c * 220) % (W + 240))));
            const cyCloud = 86 + (c % 2) * 54;
            ctx.beginPath();
            ctx.ellipse(cxCloud, cyCloud, 58, 16, 0, 0, Math.PI * 2);
            ctx.fill();
          }
          ctx.fillStyle = s.primaryColor;
          ctx.globalAlpha = 0.24;
          ctx.beginPath();
          ctx.moveTo(0, H - 46);
          for (let x = 0; x <= W + 40; x += 40) {
            ctx.lineTo(x, H - 62 - Math.abs(Math.sin(x * 0.015 + animT * 1.1)) * 30);
          }
          ctx.lineTo(W, H - 46);
          ctx.closePath();
          ctx.fill();
          ctx.globalAlpha = 1;
          ctx.fillStyle = 'rgba(255,255,255,0.22)';
          ctx.fillRect(0, H - 46, W, 3);
        }
      }

      // Pickups / gems
      ctx.fillStyle = '#FBBF24';
      for (const g of gems) {
        ctx.beginPath();
        ctx.moveTo(g.x, g.y - 10);
        ctx.lineTo(g.x + 8, g.y);
        ctx.lineTo(g.x, g.y + 10);
        ctx.lineTo(g.x - 8, g.y);
        ctx.closePath();
        ctx.fill();
      }

      // Player with tilt / squash-and-stretch
      ctx.save();
      ctx.translate(px, py);
      ctx.rotate(tilt);
      ctx.scale(squash.scaleX, squash.scaleY);
      ctx.fillStyle = s.primaryColor;
      if (s.archetype === 'orbit-defender') {
        ctx.beginPath();
        ctx.moveTo(0, -19);
        ctx.lineTo(-16, 15);
        ctx.lineTo(0, 8);
        ctx.lineTo(16, 15);
        ctx.closePath();
        ctx.fill();
        ctx.fillStyle = '#E0F2FE';
        ctx.beginPath();
        ctx.arc(0, -3, 4, 0, Math.PI * 2);
        ctx.fill();
      } else if (s.archetype === 'lane-racer') {
        ctx.fillRect(-16, -24, 32, 48);
        ctx.fillStyle = '#E0F2FE';
        ctx.fillRect(-11, -12, 22, 12);
        ctx.fillStyle = '#FDE047';
        ctx.fillRect(-12, -24, 6, 4);
        ctx.fillRect(6, -24, 6, 4);
      } else {
        ctx.fillRect(-14, -16, 28, 32);
        ctx.fillStyle = '#FFFFFF';
        ctx.fillRect(2, -9, 6, 6);
      }
      ctx.restore();

      // Bullets
      ctx.fillStyle = s.accentColor;
      for (const b of bullets) ctx.fillRect(b.x - 3, b.y - 9, 6, 16);

      // Enemies with distinct silhouettes, windup telegraph & viewport culling
      for (const e of enemies) {
        if (!isCircleInViewport(e.x, e.y, e.r + 24, viewport, 36)) continue;
        if (e.role === 'charger' && e.state === 'telegraph') {
          ctx.strokeStyle = '#F59E0B';
          ctx.lineWidth = 2.5;
          ctx.beginPath();
          ctx.arc(e.x, e.y, e.r + 9, 0, Math.PI * 2);
          ctx.stroke();
        }
        ctx.fillStyle =
          e.flash > 0
            ? '#FFFFFF'
            : e.role === 'charger'
              ? '#F59E0B'
              : e.role === 'kiter'
                ? '#38BDF8'
                : e.role === 'orbiter'
                  ? '#C084FC'
                  : '#FB7185';
        const foeShape = s.enemyShape ?? 'orb';
        if (s.archetype === 'lane-racer') {
          ctx.fillRect(e.x - 16, e.y - 24, 32, 48);
          ctx.fillStyle = '#1E293B';
          ctx.fillRect(e.x - 11, e.y + 4, 22, 10);
        } else if (e.role === 'kiter') {
          ctx.fillRect(e.x - e.r, e.y - e.r, e.r * 2, e.r * 2);
        } else if (e.role === 'orbiter' || foeShape === 'diamond') {
          ctx.beginPath();
          ctx.moveTo(e.x, e.y - e.r);
          ctx.lineTo(e.x + e.r, e.y);
          ctx.lineTo(e.x, e.y + e.r);
          ctx.lineTo(e.x - e.r, e.y);
          ctx.closePath();
          ctx.fill();
        } else if (foeShape === 'saucer') {
          ctx.beginPath();
          ctx.ellipse(e.x, e.y, e.r * 1.25, e.r * 0.55, 0, 0, Math.PI * 2);
          ctx.fill();
          ctx.beginPath();
          ctx.arc(e.x, e.y - e.r * 0.25, e.r * 0.55, Math.PI, 0);
          ctx.fill();
        } else if (foeShape === 'hex') {
          ctx.beginPath();
          for (let k = 0; k < 6; k++) {
            const a = (k / 6) * Math.PI * 2;
            const hx = e.x + Math.cos(a) * e.r;
            const hy = e.y + Math.sin(a) * e.r;
            if (k === 0) ctx.moveTo(hx, hy);
            else ctx.lineTo(hx, hy);
          }
          ctx.closePath();
          ctx.fill();
        } else {
          ctx.beginPath();
          ctx.arc(e.x, e.y, e.r, 0, Math.PI * 2);
          ctx.fill();
        }
      }

      // Zero-GC particle pool draw (culled)
      for (let i = 0; i < particles.capacity; i++) {
        const life = particles.life[i];
        if (life <= 0) continue;
        const pxPt = particles.x[i];
        const pyPt = particles.y[i];
        if (!isCircleInViewport(pxPt, pyPt, 6, viewport, 8)) continue;
        ctx.globalAlpha = Math.max(0, life / particles.maxLife[i]);
        ctx.fillStyle = particles.color[i];
        const sz = particles.size[i];
        ctx.fillRect(pxPt - sz / 2, pyPt - sz / 2, sz, sz);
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
  }, [spec.archetype, maxParticles]);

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
    <div className="space-y-3">
      {/* Compact top controls */}
      <div className="flex flex-wrap items-center justify-between gap-1.5">
        <div className="flex min-w-0 items-center gap-1.5">
          <select
            aria-label="Game archetype"
            value={spec.archetype}
            onChange={(e) => {
              onChange({ ...spec, archetype: e.target.value as GameArchetype });
              setPhase('title');
            }}
            className="min-h-[38px] min-w-0 max-w-[118px] truncate rounded-lg border border-neutral-200 bg-white px-2 text-xs font-medium sm:max-w-none sm:px-2.5 sm:text-sm dark:border-neutral-700 dark:bg-[#161B20]"
          >
            <option value="orbit-defender">Orbit Defender</option>
            <option value="sky-hopper">Sky Hopper</option>
            <option value="lane-racer">Lane Racer</option>
            <option value="glyph-grid">Word Puzzle</option>
          </select>

          <select
            aria-label="Game difficulty"
            value={spec.difficulty ?? 'normal'}
            onChange={(e) => onChange({ ...spec, difficulty: e.target.value as GameDifficulty })}
            className="min-h-[38px] max-w-[78px] rounded-lg border border-neutral-200 bg-white px-1.5 text-xs font-medium sm:max-w-none sm:px-2.5 sm:text-sm dark:border-neutral-700 dark:bg-[#161B20]"
          >
            <option value="easy">Easy</option>
            <option value="normal">Normal</option>
            <option value="hard">Hard</option>
          </select>

          <button
            type="button"
            aria-label={muted ? 'Unmute game audio' : 'Mute game audio'}
            onClick={() => setMuted((m) => !m)}
            className="flex min-h-[38px] min-w-[36px] shrink-0 items-center justify-center rounded-lg border border-neutral-200 hover:bg-neutral-100 dark:border-neutral-700 dark:hover:bg-neutral-800"
          >
            {muted ? <VolumeX className="h-4 w-4" /> : <Volume2 className="h-4 w-4" />}
          </button>
        </div>

        <div className="flex shrink-0 items-center gap-1.5">
          <button
            type="button"
            onClick={async () => {
              const zipBlob = await buildGameAssetZip(spec);
              downloadBlob(`${slugify(spec.title)}-game-assets.zip`, zipBlob);
            }}
            className="flex min-h-[38px] shrink-0 items-center gap-1 rounded-lg border border-neutral-200 bg-white px-2.5 text-xs font-medium hover:bg-neutral-100 sm:text-sm dark:border-neutral-700 dark:bg-[#161B20] dark:hover:bg-neutral-800"
            title="Download full game source + 8-dir atlas, parallax, props, HUD & audio ZIP"
          >
            <Download className="h-3.5 w-3.5" />
            <span>ZIP</span>
          </button>
          <button
            type="button"
            onClick={handleExport}
            className="flex min-h-[38px] shrink-0 items-center gap-1.5 rounded-lg bg-blue-700 px-2.5 text-xs font-medium text-white hover:bg-blue-800 sm:px-3 sm:text-sm dark:bg-blue-600"
          >
            <Download className="h-3.5 w-3.5" />
            <span className="sm:hidden">HTML</span>
            <span className="hidden sm:inline">Export Game</span>
          </button>
        </div>
      </div>

      {spec.archetype === 'glyph-grid' ? (
        <div className="flex min-h-[360px] flex-col items-center justify-center gap-5 rounded-xl border border-neutral-200 bg-[#F8FAFC] p-5 text-neutral-900 dark:border-neutral-700">
          <div className="flex w-full max-w-md items-center justify-between text-xs font-medium text-neutral-500 tabular-nums">
            <span>Word {(wordIdx % words.length) + 1}/{words.length}</span>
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
              className="min-h-[44px] min-w-0 flex-1 rounded-lg border border-neutral-300 bg-white px-3 text-base font-medium uppercase"
            />
            <button type="submit" className="min-h-[44px] shrink-0 rounded-lg bg-blue-700 px-4 text-sm font-semibold text-white">
              Check
            </button>
          </form>
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setHintTier((t) => (t < 3 ? ((t + 1) as 1 | 2 | 3) : 3))}
              className="flex min-h-[38px] items-center gap-1.5 rounded-lg border border-neutral-300 bg-white px-3.5 text-sm font-medium"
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
        <div className="overflow-hidden rounded-xl border border-neutral-200 bg-slate-950 dark:border-neutral-800">
          <div className="relative">
            <canvas
              ref={canvasRef}
              width={720}
              height={420}
              data-testid="game-canvas"
              className="block h-auto w-full"
            />

            {/* Minimal corner HUD clusters (no backdrop-filter over canvas) */}
            <div className="pointer-events-none absolute top-2.5 left-2.5 right-2.5 flex items-center justify-between gap-2 text-xs font-semibold text-white sm:text-sm tabular-nums">
              <div className="flex items-center gap-2.5 rounded-lg bg-black/55 px-2.5 py-1">
                <span aria-label="Game score">{score}</span>
                <span className="text-white/50">·</span>
                <span className="text-[11px] font-medium text-white/75">W{wave}</span>
                {combo >= 2 && <span className="text-amber-300">x{Math.min(5, 1 + Math.floor(combo / 4))}</span>}
              </div>

              <div className="pointer-events-auto flex items-center gap-2">
                <div className="flex items-center gap-1 rounded-lg bg-black/55 px-2 py-1" aria-label={`Player health ${hp}`}>
                  {[0, 1, 2].map((i) => (
                    <Heart
                      key={i}
                      className={`h-3.5 w-3.5 ${i < hp ? 'fill-rose-500 text-rose-500' : 'text-white/25'}`}
                    />
                  ))}
                </div>
                {phase === 'playing' && (
                  <button
                    type="button"
                    aria-label="Pause game"
                    onClick={(e) => {
                      e.currentTarget.blur();
                      setPhase('paused');
                    }}
                    className="flex min-h-[30px] min-w-[30px] items-center justify-center rounded-md bg-black/60 hover:bg-black/80"
                  >
                    <Pause className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>
            </div>

            {phase !== 'playing' && (
              <div className="absolute inset-0 flex flex-col items-center justify-center gap-3.5 bg-slate-950/84 p-5 text-center text-white">
                <h2 className="text-2xl font-bold tracking-tight sm:text-3xl">
                  {phase === 'title' ? spec.title : phase === 'paused' ? 'Paused' : 'Game Over'}
                </h2>
                <p className="text-xs text-white/75 sm:text-sm tabular-nums">
                  {phase === 'title'
                    ? spec.archetype === 'orbit-defender'
                      ? 'Arrows / A-D Move · Space Fire · P Pause'
                      : spec.archetype === 'lane-racer'
                        ? 'Arrows / A-D Switch Lane · Space Boost'
                        : 'Space / Tap Jump · Collect Gold Gems'
                    : `Score ${score} · Best ${best} · Wave ${wave}`}
                </p>
                {phase === 'paused' ? (
                  <button
                    type="button"
                    onClick={() => setPhase('playing')}
                    className="flex min-h-[42px] items-center gap-1.5 rounded-lg bg-blue-600 px-6 text-sm font-semibold text-white"
                  >
                    <Play className="h-4 w-4" /> Resume
                  </button>
                ) : (
                  <button
                    type="button"
                    data-start="true"
                    onClick={() => startFnRef.current?.()}
                    className="flex min-h-[42px] items-center gap-1.5 rounded-lg bg-blue-600 px-6 text-sm font-semibold text-white"
                  >
                    {phase === 'gameover' ? <RotateCcw className="h-4 w-4" /> : <Play className="h-4 w-4" />}
                    {phase === 'gameover' ? 'Play Again' : 'Start Game'}
                  </button>
                )}
              </div>
            )}
          </div>

          {/* Mobile touch strip rendered cleanly BELOW canvas (never covers gameplay) */}
          {phase === 'playing' && (
            <div className="flex items-center justify-between gap-2 bg-slate-900 px-3 py-2.5 sm:hidden">
              {spec.archetype === 'orbit-defender' ? (
                <>
                  <button
                    type="button"
                    onPointerDown={() => holdKey('ArrowLeft', true)}
                    onPointerUp={() => holdKey('ArrowLeft', false)}
                    onPointerLeave={() => holdKey('ArrowLeft', false)}
                    className="min-h-[46px] flex-1 rounded-lg bg-white/14 text-sm font-semibold text-white"
                  >
                    Left
                  </button>
                  <button
                    type="button"
                    onPointerDown={() => holdKey('Space', true)}
                    onPointerUp={() => holdKey('Space', false)}
                    onPointerLeave={() => holdKey('Space', false)}
                    className="min-h-[46px] flex-1 rounded-lg bg-blue-600 text-sm font-semibold text-white"
                  >
                    Fire
                  </button>
                  <button
                    type="button"
                    onPointerDown={() => holdKey('ArrowRight', true)}
                    onPointerUp={() => holdKey('ArrowRight', false)}
                    onPointerLeave={() => holdKey('ArrowRight', false)}
                    className="min-h-[46px] flex-1 rounded-lg bg-white/14 text-sm font-semibold text-white"
                  >
                    Right
                  </button>
                </>
              ) : spec.archetype === 'lane-racer' ? (
                <>
                  <button
                    type="button"
                    onPointerDown={() => laneStepRef.current?.(-1)}
                    className="min-h-[46px] flex-1 rounded-lg bg-white/14 text-sm font-semibold text-white"
                  >
                    Left
                  </button>
                  <button
                    type="button"
                    onPointerDown={() => holdKey('Space', true)}
                    onPointerUp={() => holdKey('Space', false)}
                    onPointerLeave={() => holdKey('Space', false)}
                    className="min-h-[46px] flex-1 rounded-lg bg-blue-600 text-sm font-semibold text-white"
                  >
                    Nitro
                  </button>
                  <button
                    type="button"
                    onPointerDown={() => laneStepRef.current?.(1)}
                    className="min-h-[46px] flex-1 rounded-lg bg-white/14 text-sm font-semibold text-white"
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
                  className="min-h-[46px] w-full rounded-lg bg-blue-600 text-sm font-semibold text-white"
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
