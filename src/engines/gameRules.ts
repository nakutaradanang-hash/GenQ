export type GamePhase = 'title' | 'playing' | 'paused' | 'gameover';

export function clampDt(rawDt: number): number {
  if (!Number.isFinite(rawDt) || rawDt < 0) return 0;
  return Math.min(rawDt, 0.05);
}

export function checkCircleCollision(
  ax: number,
  ay: number,
  ar: number,
  bx: number,
  by: number,
  br: number,
): boolean {
  const dx = ax - bx;
  const dy = ay - by;
  const minDist = ar + br;
  return dx * dx + dy * dy <= minDist * minDist;
}

export interface DifficultyRamp {
  spawnInterval: number;
  enemySpeed: number;
  maxConcurrentAttackers: number;
}

export function computeDifficultyRamp(elapsedSec: number, score: number, speedScale = 1): DifficultyRamp {
  const t = Math.max(0, elapsedSec);
  const progress = Math.min(1, t / 90 + score / 1500);
  return {
    spawnInterval: Math.max(0.38, 1.35 - progress * 0.85) / Math.max(0.6, speedScale),
    enemySpeed: (88 + progress * 115) * Math.max(0.6, speedScale),
    maxConcurrentAttackers: Math.min(5, 2 + Math.floor(progress * 3)),
  };
}

export function calculateNextScore(currentScore: number, basePoints: number, combo: number): number {
  const mult = Math.max(1, Math.min(5, 1 + Math.floor(combo / 4)));
  return currentScore + Math.round(basePoints * mult);
}

export function checkWordGuess(target: string, guess: string): boolean {
  return target.trim().toUpperCase() === guess.trim().toUpperCase();
}

export function getPuzzleHint(word: string, tier: 1 | 2 | 3): string {
  const upper = word.toUpperCase();
  if (tier === 1) return `${upper.length} letters`;
  if (tier === 2) return `Starts with "${upper[0]}"`;
  return `First two: "${upper.slice(0, 2)}" · Ends with "${upper[upper.length - 1]}"`;
}
