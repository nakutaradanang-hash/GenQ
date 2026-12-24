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

export interface ViewportBounds {
  left: number;
  right: number;
  top: number;
  bottom: number;
}

/** Zero-GC screen-space culling helpers (adapted from MungilEngine) to skip off-screen draws on low-RAM Android. */
export function isRectInViewport(
  x: number,
  y: number,
  w: number,
  h: number,
  vp: ViewportBounds,
  margin = 48,
): boolean {
  return (
    x + w >= vp.left - margin &&
    x <= vp.right + margin &&
    y + h >= vp.top - margin &&
    y <= vp.bottom + margin
  );
}

export function isCircleInViewport(
  cx: number,
  cy: number,
  r: number,
  vp: ViewportBounds,
  margin = 48,
): boolean {
  return (
    cx + r >= vp.left - margin &&
    cx - r <= vp.right + margin &&
    cy + r >= vp.top - margin &&
    cy - r <= vp.bottom + margin
  );
}

export function isPointInViewport(
  x: number,
  y: number,
  vp: ViewportBounds,
  margin = 32,
): boolean {
  return (
    x >= vp.left - margin &&
    x <= vp.right + margin &&
    y >= vp.top - margin &&
    y <= vp.bottom + margin
  );
}

export interface SessionSeedBundle {
  masterSeed: number;
  seedHex: string;
  worldSeed: number;
  npcSeed: number;
  audioSeed: number;
  lootSeed: number;
}

export function fnv1a32(input: string): number {
  let h = 0x811c9dc5 >>> 0;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h >>> 0;
}

export function mixSeed32(baseSeed: number, salt: number): number {
  let h = (baseSeed ^ Math.imul(salt | 0, 0x9e3779b1)) >>> 0;
  h ^= h >>> 16;
  h = Math.imul(h, 0x85ebca6b) >>> 0;
  h ^= h >>> 13;
  h = Math.imul(h, 0xc2b2ae35) >>> 0;
  h ^= h >>> 16;
  return (h >>> 0) || 1;
}

export function deriveSessionSeed(prompt: string, explicitSeed?: number): SessionSeedBundle {
  const normalized = prompt.trim().toLowerCase() || 'karsa-studio-seed';
  const masterSeed =
    typeof explicitSeed === 'number' && Number.isFinite(explicitSeed) && explicitSeed !== 0
      ? (explicitSeed >>> 0)
      : fnv1a32(normalized) || 404;
  return {
    masterSeed,
    seedHex: fnv1a32(`${normalized}:${masterSeed}`).toString(16).padStart(8, '0'),
    worldSeed: mixSeed32(masterSeed, 0x101),
    npcSeed: mixSeed32(masterSeed, 0x202),
    audioSeed: mixSeed32(masterSeed, 0x303),
    lootSeed: mixSeed32(masterSeed, 0x404),
  };
}

export function createDeterministicStream(seed: number): {
  next: () => number;
  range: (min: number, max: number) => number;
  int: (minInclusive: number, maxInclusive: number) => number;
  pick: <T>(items: readonly T[]) => T;
} {
  let state = (seed >>> 0) || 133742;
  const next = () => {
    state ^= state << 13;
    state ^= state >>> 17;
    state ^= state << 5;
    return ((state >>> 0) / 4294967296);
  };
  return {
    next,
    range: (min: number, max: number) => min + (max - min) * next(),
    int: (minInclusive: number, maxInclusive: number) =>
      minInclusive + Math.floor(next() * (Math.max(minInclusive, maxInclusive) - minInclusive + 1)),
    pick: <T>(items: readonly T[]): T => items[Math.floor(next() * items.length) % items.length],
  };
}

export function dampValue(current: number, target: number, lambda: number, dt: number): number {
  return current + (target - current) * (1 - Math.exp(-Math.max(0, lambda) * Math.max(0, dt)));
}

export function difficultySpeedMultiplier(difficulty?: 'easy' | 'normal' | 'hard'): number {
  if (difficulty === 'easy') return 0.78;
  if (difficulty === 'hard') return 1.28;
  return 1;
}

export function computeWaveNumber(score: number): number {
  return 1 + Math.floor(Math.max(0, score) / 220);
}

export function computeTraumaShake(trauma: number, maxOffset = 9): number {
  const clamped = Math.max(0, Math.min(1, trauma));
  return clamped * clamped * maxOffset;
}

export interface CoyoteBufferResult {
  coyote: number;
  buffer: number;
  shouldJump: boolean;
}

/** Platformer coyote time + jump input buffering (zero allocations). */
export function stepCoyoteAndBuffer(
  grounded: boolean,
  coyoteSec: number,
  bufferSec: number,
  dt: number,
  maxCoyote = 0.11,
): CoyoteBufferResult {
  const nextCoyote = grounded ? maxCoyote : Math.max(0, coyoteSec - dt);
  const nextBuffer = Math.max(0, bufferSec - dt);
  if (nextBuffer > 0 && nextCoyote > 0) {
    return { coyote: 0, buffer: 0, shouldJump: true };
  }
  return { coyote: nextCoyote, buffer: nextBuffer, shouldJump: false };
}

export interface SquashStretch {
  scaleX: number;
  scaleY: number;
}

export function dampSquashStretch(current: SquashStretch, dt: number, lambda = 14): SquashStretch {
  return {
    scaleX: dampValue(current.scaleX, 1, lambda, dt),
    scaleY: dampValue(current.scaleY, 1, lambda, dt),
  };
}

/**
 * Zero-GC fixed-capacity particle ring buffer (adapted from MungilEngine vfxParticles.ts).
 * Eliminates per-frame array push/splice allocations on low-RAM Android devices.
 */
export interface ParticlePool {
  readonly capacity: number;
  cursor: number;
  activeCount: number;
  x: Float32Array;
  y: Float32Array;
  vx: Float32Array;
  vy: Float32Array;
  life: Float32Array;
  maxLife: Float32Array;
  size: Float32Array;
  color: string[];
}

export function createParticlePool(capacity = 140): ParticlePool {
  const safeCap = Math.max(16, Math.min(512, Math.round(capacity)));
  return {
    capacity: safeCap,
    cursor: 0,
    activeCount: 0,
    x: new Float32Array(safeCap),
    y: new Float32Array(safeCap),
    vx: new Float32Array(safeCap),
    vy: new Float32Array(safeCap),
    life: new Float32Array(safeCap),
    maxLife: new Float32Array(safeCap),
    size: new Float32Array(safeCap),
    color: new Array<string>(safeCap).fill('#38BDF8'),
  };
}

export function emitParticles(
  pool: ParticlePool,
  x: number,
  y: number,
  color: string,
  count: number,
  rng: () => number,
  speedMin = 55,
  speedMax = 185,
): void {
  const n = Math.min(count, pool.capacity);
  for (let i = 0; i < n; i++) {
    const idx = pool.cursor;
    pool.cursor = (pool.cursor + 1) % pool.capacity;
    const angle = rng() * Math.PI * 2;
    const speed = speedMin + rng() * (speedMax - speedMin);
    const life = 0.28 + rng() * 0.28;
    if (pool.life[idx] <= 0) pool.activeCount += 1;
    pool.x[idx] = x;
    pool.y[idx] = y;
    pool.vx[idx] = Math.cos(angle) * speed;
    pool.vy[idx] = Math.sin(angle) * speed;
    pool.life[idx] = life;
    pool.maxLife[idx] = life;
    pool.size[idx] = 2.5 + rng() * 3.5;
    pool.color[idx] = color;
  }
}

export function stepParticlePool(pool: ParticlePool, dt: number, gravity = 0): void {
  let alive = 0;
  for (let i = 0; i < pool.capacity; i++) {
    if (pool.life[i] <= 0) continue;
    pool.life[i] -= dt;
    if (pool.life[i] <= 0) {
      pool.life[i] = 0;
      continue;
    }
    pool.vy[i] += gravity * dt;
    pool.x[i] += pool.vx[i] * dt;
    pool.y[i] += pool.vy[i] * dt;
    alive += 1;
  }
  pool.activeCount = alive;
}

export type EnemyAiRole = 'swarmer' | 'kiter' | 'charger' | 'orbiter';
export type EnemyAiState = 'chase' | 'telegraph' | 'attack' | 'recover';

export interface EnemyAiTuning {
  speedMul: number;
  telegraphSec: number;
  lungeMul: number;
  radius: number;
  points: number;
  hp: number;
}

/** Deterministic role tuning adapted from MungilEngine enemyAiSystem.ts. */
export const ENEMY_AI_TUNING: Readonly<Record<EnemyAiRole, EnemyAiTuning>> = {
  swarmer: { speedMul: 1.0, telegraphSec: 0, lungeMul: 1.0, radius: 13, points: 10, hp: 1 },
  kiter: { speedMul: 0.82, telegraphSec: 0, lungeMul: 1.0, radius: 14, points: 15, hp: 1 },
  charger: { speedMul: 0.62, telegraphSec: 0.52, lungeMul: 2.05, radius: 18, points: 25, hp: 2 },
  orbiter: { speedMul: 0.78, telegraphSec: 0.35, lungeMul: 1.35, radius: 15, points: 20, hp: 2 },
};

export interface EnemyAiEntity {
  role: EnemyAiRole;
  state: EnemyAiState;
  x: number;
  y: number;
  vx: number;
  vy: number;
  r: number;
  hp: number;
  windup: number;
  flash: number;
  phase: number;
}

export function stepEnemyAiEntity(
  e: EnemyAiEntity,
  targetX: number,
  worldW: number,
  baseSpeed: number,
  dt: number,
  canClaimAttackToken: boolean,
): { startedTelegraph: boolean } {
  const tuning = ENEMY_AI_TUNING[e.role];
  let startedTelegraph = false;
  e.flash = Math.max(0, e.flash - dt);

  if (e.role === 'kiter') {
    e.x += e.vx * dt;
    if (e.x < 30 || e.x > worldW - 30) e.vx *= -1;
    e.y += e.vy * dt;
  } else if (e.role === 'orbiter') {
    e.phase += dt * 2.8;
    e.x = Math.max(30, Math.min(worldW - 30, e.x + Math.sin(e.phase) * 95 * dt));
    e.y += e.vy * dt;
  } else if (e.role === 'charger') {
    if (e.state === 'chase' && e.y > 95 && canClaimAttackToken) {
      e.state = 'telegraph';
      e.windup = tuning.telegraphSec;
      startedTelegraph = true;
    } else if (e.state === 'telegraph') {
      e.windup -= dt;
      if (e.windup <= 0) e.state = 'attack';
    } else if (e.state === 'attack') {
      e.y += baseSpeed * tuning.lungeMul * dt;
      e.x += Math.sign(targetX - e.x) * 58 * dt;
    } else {
      e.y += e.vy * dt;
    }
  } else {
    e.y += e.vy * dt;
  }
  return { startedTelegraph };
}

export function countActiveAttackers(entities: readonly Pick<EnemyAiEntity, 'state'>[]): number {
  let count = 0;
  for (const e of entities) {
    if (e.state === 'telegraph' || e.state === 'attack') count += 1;
  }
  return count;
}

export interface EcsTransform {
  x: number;
  y: number;
  vx?: number;
  vy?: number;
  rotation?: number;
}

export interface EcsSprite {
  key: string;
  w: number;
  h: number;
  tint?: string;
}

export interface EcsCollider {
  radius: number;
  layer: string;
}

export interface EcsComponentMap {
  transform: EcsTransform;
  sprite: EcsSprite;
  collider: EcsCollider;
  health: { hp: number; maxHp: number };
  tag: string;
}

export interface EcsEntity {
  id: number;
  components: Partial<EcsComponentMap>;
}

export interface EcsWorld {
  nextId: number;
  entities: Map<number, EcsEntity>;
}

/** Lightweight 2D Entity-Component System (ECS) kernel inspired by craftyjs/Crafty. */
export function createEcsWorld(): EcsWorld {
  return { nextId: 1, entities: new Map() };
}

export function spawnEcsEntity(
  world: EcsWorld,
  initial: Partial<EcsComponentMap> = {},
): EcsEntity {
  const id = world.nextId++;
  const entity: EcsEntity = { id, components: { ...initial } };
  world.entities.set(id, entity);
  return entity;
}

export function addEcsComponent<K extends keyof EcsComponentMap>(
  world: EcsWorld,
  entityId: number,
  key: K,
  value: EcsComponentMap[K],
): void {
  const entity = world.entities.get(entityId);
  if (entity) entity.components[key] = value;
}

export function removeEcsEntity(world: EcsWorld, entityId: number): boolean {
  return world.entities.delete(entityId);
}

export function queryEcs<K extends keyof EcsComponentMap>(
  world: EcsWorld,
  requiredKeys: readonly K[],
): EcsEntity[] {
  const hits: EcsEntity[] = [];
  for (const entity of world.entities.values()) {
    if (requiredKeys.every((k) => entity.components[k] !== undefined)) {
      hits.push(entity);
    }
  }
  return hits;
}

export function stepEcsTransforms(world: EcsWorld, dtSec: number): number {
  const dt = clampDt(dtSec);
  let updated = 0;
  for (const entity of world.entities.values()) {
    const tr = entity.components.transform;
    if (!tr) continue;
    if (tr.vx) tr.x += tr.vx * dt;
    if (tr.vy) tr.y += tr.vy * dt;
    updated += 1;
  }
  return updated;
}
