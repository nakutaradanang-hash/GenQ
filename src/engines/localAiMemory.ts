import {
  AUDIO_WAVEFORMS,
  BODY_CONSTRUCTION_METHODS,
  COLOR_HARMONIES,
  DRAWING_TECHNIQUES,
  FACIAL_EXPRESSIONS,
  GAME_ENEMY_SHAPES,
  GAME_VISUAL_THEMES,
  HEAD_CONSTRUCTION_METHODS,
  HUMAN_BUILDS,
  HUMAN_HAIR_STYLES,
  HUMAN_OUTFIT_STYLES,
  HUMAN_POSES,
  HUMAN_PROPORTIONS,
  PERSPECTIVE_GRIDS,
  SCENE_3D_PRESETS,
  SVG_SCENE_MODES,
  type AudioSpec,
  type DrawingTechnique,
  type GameSpec,
  type HumanBuild,
  type HumanCharacterConfig,
  type HumanHairStyle,
  type HumanOutfitStyle,
  type HumanPosePreset,
  type HumanProportionStyle,
  type ProjectKind,
  type ProjectPayload,
  type ResearchSpec,
  type Scene3DSpec,
  type SvgCompositionScene,
  type SvgSpec,
  type VideoSpec,
  type WebSpec,
} from '../types/studio';
import { fnv1a32 } from './gameRules';
import { MUSICAL_SCALES } from './wavEncoder';

/**
 * Unified AI Local Skill, Knowledge, Memory, Self-Learning, Self-Repair,
 * and Prompt Semantic Analyzer (zero external APIs, safe for 2GB RAM Android).
 */

export type PromptDomain =
  | 'coffee'
  | 'nature'
  | 'cyber'
  | 'ocean'
  | 'portfolio'
  | 'shop'
  | 'music'
  | 'game'
  | 'human'
  | 'architecture'
  | 'vehicle'
  | 'health'
  | 'education'
  | 'food'
  | 'general';

export type PromptMood =
  | 'calm'
  | 'bold'
  | 'dark'
  | 'warm'
  | 'playful'
  | 'futuristic'
  | 'minimal';

export interface HumanPromptHints {
  proportion?: HumanProportionStyle;
  pose?: HumanPosePreset;
  build?: HumanBuild;
  hairStyle?: HumanHairStyle;
  outfitStyle?: HumanOutfitStyle;
  skinColor?: string;
  hairColor?: string;
  showLoomisGuides?: boolean;
}

export interface PromptSemantics {
  raw: string;
  cleaned: string;
  title: string;
  keywords: string[];
  language: 'en' | 'id';
  domain: PromptDomain;
  mood: PromptMood;
  colorHint: string | null;
  secondaryColorHint: string | null;
  isPortraitOrHuman: boolean;
  humanHints: HumanPromptHints;
  techniqueHint?: DrawingTechnique;
  sceneHint?: SvgCompositionScene;
  seed: number;
}

export interface TaughtKnowledgeEntry {
  id: string;
  topic: string;
  content: string;
  tags: string[];
  createdAt: number;
  uses: number;
}

export interface OutputFingerprint {
  signature: string;
  kind: ProjectKind;
  promptHash: number;
  timestamp: number;
}

export interface LocalAiMemoryState {
  version: number;
  totalGenerations: number;
  repairCount: number;
  skillUsage: Record<ProjectKind, number>;
  paletteWeights: Record<string, number>;
  sceneWeights: Record<string, number>;
  presetWeights: Record<string, number>;
  layoutWeights: Record<string, number>;
  techniqueWeights: Record<string, number>;
  promptVariants: Record<string, number>;
  recentFingerprints: OutputFingerprint[];
  taughtKnowledge: TaughtKnowledgeEntry[];
  lastUpdated: number;
}

const STORAGE_KEY = 'karsa_local_ai_memory_v1';
const MAX_RECENT_FINGERPRINTS = 40;
const MAX_TAUGHT_KNOWLEDGE = 60;
const MAX_PROMPT_VARIANTS = 80;

const STOP_WORDS = new Set([
  'a', 'an', 'the', 'for', 'with', 'and', 'or', 'of', 'to', 'in', 'on', 'at', 'by', 'is',
  'build', 'create', 'make', 'generate', 'design', 'draw', 'me', 'my', 'app', 'site', 'page', 'website',
  'buat', 'buatkan', 'bikin', 'gambar', 'gambarkan', 'untuk', 'dengan', 'dan', 'atau', 'di', 'ke', 'dari', 'yang', 'saya', 'aku',
]);

const ACRONYMS = new Set(['3d', '2d', 'svg', 'ai', 'ui', 'ux', 'html', 'css', 'api', 'pwa', 'wav', 'bpm', 'hdr', 'pbr', 'rpg', 'fps']);

export function createEmptyMemoryState(): LocalAiMemoryState {
  return {
    version: 1,
    totalGenerations: 0,
    repairCount: 0,
    skillUsage: {
      web: 0,
      svg: 0,
      '3d': 0,
      video: 0,
      audio: 0,
      game: 0,
      research: 0,
    },
    paletteWeights: {},
    sceneWeights: {},
    presetWeights: {},
    layoutWeights: {},
    techniqueWeights: {},
    promptVariants: {},
    recentFingerprints: [],
    taughtKnowledge: [],
    lastUpdated: Date.now(),
  };
}

export function loadLocalAiMemory(): LocalAiMemoryState {
  if (typeof window === 'undefined' || !window.localStorage) {
    return createEmptyMemoryState();
  }
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return createEmptyMemoryState();
    const parsed = JSON.parse(raw) as Partial<LocalAiMemoryState>;
    const base = createEmptyMemoryState();
    return {
      ...base,
      ...parsed,
      skillUsage: { ...base.skillUsage, ...(parsed.skillUsage || {}) },
      paletteWeights: parsed.paletteWeights && typeof parsed.paletteWeights === 'object' ? parsed.paletteWeights : {},
      sceneWeights: parsed.sceneWeights && typeof parsed.sceneWeights === 'object' ? parsed.sceneWeights : {},
      presetWeights: parsed.presetWeights && typeof parsed.presetWeights === 'object' ? parsed.presetWeights : {},
      layoutWeights: parsed.layoutWeights && typeof parsed.layoutWeights === 'object' ? parsed.layoutWeights : {},
      techniqueWeights: parsed.techniqueWeights && typeof parsed.techniqueWeights === 'object' ? parsed.techniqueWeights : {},
      promptVariants: parsed.promptVariants && typeof parsed.promptVariants === 'object' ? parsed.promptVariants : {},
      recentFingerprints: Array.isArray(parsed.recentFingerprints) ? parsed.recentFingerprints.slice(-MAX_RECENT_FINGERPRINTS) : [],
      taughtKnowledge: Array.isArray(parsed.taughtKnowledge) ? parsed.taughtKnowledge.slice(-MAX_TAUGHT_KNOWLEDGE) : [],
    };
  } catch {
    return createEmptyMemoryState();
  }
}

export function saveLocalAiMemory(state: LocalAiMemoryState): void {
  if (typeof window === 'undefined' || !window.localStorage) return;
  try {
    state.lastUpdated = Date.now();
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch {
    // Ignore storage quota errors gracefully on low-end devices
  }
}

export function resetLocalAiMemory(): LocalAiMemoryState {
  const fresh = createEmptyMemoryState();
  saveLocalAiMemory(fresh);
  return fresh;
}

export function isValidHexColor(val: unknown): val is string {
  return typeof val === 'string' && /^#[0-9a-fA-F]{6}$/.test(val.trim());
}

export function clampNum(val: unknown, min: number, max: number, fallback: number): number {
  const n = typeof val === 'number' && Number.isFinite(val) ? val : fallback;
  return Math.max(min, Math.min(max, n));
}

export function extractKeywords(prompt: string, max = 6): string[] {
  const tokens = prompt
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s]/gu, ' ')
    .split(/\s+/)
    .filter((t) => t.length > 2 && !STOP_WORDS.has(t));
  return Array.from(new Set(tokens)).slice(0, max);
}

export function toTitleCase(input: string): string {
  const cleaned = input
    .trim()
    .replace(/[^\p{L}\p{N}\s'-]/gu, ' ')
    .replace(/\s+/g, ' ');
  if (!cleaned) return 'Untitled Project';
  const words = cleaned.split(' ').filter(Boolean);
  const meaningful = words.filter((w) => !STOP_WORDS.has(w.toLowerCase()));
  const selected = (meaningful.length >= 2 ? meaningful : words).slice(0, 4);
  return selected
    .map((w) => {
      const lower = w.toLowerCase();
      if (ACRONYMS.has(lower)) return lower.toUpperCase();
      return w.charAt(0).toUpperCase() + lower.slice(1);
    })
    .join(' ');
}

const COLOR_WORDS: ReadonlyArray<[RegExp, string]> = [
  [/\b(crimson|ruby|red|merah|scarlet)\b/i, '#B91C1C'],
  [/\b(rose|pink|sakura|magenta|merah muda)\b/i, '#DB2777'],
  [/\b(amber|orange|sunset|oranye|jingga|copper)\b/i, '#D97706'],
  [/\b(gold|golden|yellow|emas|kuning)\b/i, '#CA8A04'],
  [/\b(emerald|green|forest|sage|hijau|leaf|jade)\b/i, '#059669'],
  [/\b(teal|cyan|aqua|tosca|mint|ocean)\b/i, '#0D9488'],
  [/\b(blue|cobalt|navy|sky|biru|sapphire)\b/i, '#1D4ED8'],
  [/\b(indigo|violet|purple|lavender|ungu|cyber)\b/i, '#6D28D9'],
  [/\b(brown|espresso|coffee|kopi|terracotta|cokelat|wood|kayu)\b/i, '#9A3412'],
  [/\b(noir|black|obsidian|charcoal|hitam|slate|dark)\b/i, '#1E293B'],
];

const SKIN_TONE_WORDS: ReadonlyArray<[RegExp, string]> = [
  [/\b(fair|pale|porcelain|putih|cerah)\b/i, '#F3D2C1'],
  [/\b(tan|olive|sawo|warm|golden|bronze|asia|indonesia|javanese)\b/i, '#D29B74'],
  [/\b(brown|deep|dark skin|melanin|cokelat gelap|ebony)\b/i, '#8D5B3E'],
];

const HAIR_COLOR_WORDS: ReadonlyArray<[RegExp, string]> = [
  [/\b(blonde|gold hair|pirang)\b/i, '#D4A843'],
  [/\b(silver|white hair|grey|gray|abu|perak)\b/i, '#CBD5E1'],
  [/\b(red hair|ginger|auburn|merah)\b/i, '#9A3412'],
  [/\b(blue hair|cyan hair|biru)\b/i, '#2563EB'],
  [/\b(pink hair|sakura)\b/i, '#EC4899'],
  [/\b(purple hair|violet|ungu)\b/i, '#7C3AED'],
  [/\b(brown hair|chestnut|cokelat)\b/i, '#5C3A21'],
  [/\b(black hair|jet|raven|hitam)\b/i, '#18181B'],
];

export function detectHumanHints(prompt: string): HumanPromptHints {
  const p = prompt.toLowerCase();
  const hints: HumanPromptHints = {};

  if (/chibi|cute|kawaii|mini/.test(p)) hints.proportion = 'chibi';
  else if (/heroic|comic|superhero|8 head|tall|epic/.test(p)) hints.proportion = 'heroic';
  else if (/stylized|anime|cartoon|6 head|manga/.test(p)) hints.proportion = 'stylized';
  else if (/real|anatomy|anatomi|7\.5|life|classical/.test(p)) hints.proportion = 'realistic';

  if (/run|sprint|dash|lari|action|dynamic/.test(p)) hints.pose = 'run';
  else if (/guard|fight|combat|warrior|sword|martial|silat|siaga/.test(p)) hints.pose = 'guard';
  else if (/contrapposto|classic|pose|statue|fashion|model|santai/.test(p)) hints.pose = 'contrapposto';
  else if (/hero|proud|stand|cape|pahlawan|gagah/.test(p)) hints.pose = 'heroic';
  else if (/a-pose|t-pose|rig|neutral|turnaround/.test(p)) hints.pose = 'a-pose';

  if (/broad|muscular|heavy|buff|strong|kekar|atletis besar/.test(p)) hints.build = 'broad';
  else if (/slender|slim|thin|lean|ramping|kurus/.test(p)) hints.build = 'slender';
  else if (/athletic|fit|sport/.test(p)) hints.build = 'athletic';

  if (/ponytail|kuncir/.test(p)) hints.hairStyle = 'ponytail';
  else if (/bob|short wavy/.test(p)) hints.hairStyle = 'bob';
  else if (/long hair|rambut panjang|flowing/.test(p)) hints.hairStyle = 'long';
  else if (/spiky|anime hair|punk/.test(p)) hints.hairStyle = 'spiky';
  else if (/bun|sanggul|topknot|samurai/.test(p)) hints.hairStyle = 'bun';
  else if (/bald|botak|helmet/.test(p)) hints.hairStyle = 'bald';
  else if (/short hair|rambut pendek|crop/.test(p)) hints.hairStyle = 'short';

  if (/armor|knight|mecha|paladin|ksatria|baju besi/.test(p)) hints.outfitStyle = 'armor';
  else if (/techwear|cyber|hoodie|jacket|streetwear|jaket/.test(p)) hints.outfitStyle = 'techwear';
  else if (/robe|mage|wizard|monk|jubah|kimono|batik/.test(p)) hints.outfitStyle = 'robe';
  else if (/tunic|adventurer|explorer|ranger|archer/.test(p)) hints.outfitStyle = 'tunic';
  else if (/casual|shirt|tshirt|jeans|kaos/.test(p)) hints.outfitStyle = 'casual';

  for (const [rx, hex] of SKIN_TONE_WORDS) {
    if (rx.test(p)) {
      hints.skinColor = hex;
      break;
    }
  }
  for (const [rx, hex] of HAIR_COLOR_WORDS) {
    if (rx.test(p)) {
      hints.hairColor = hex;
      break;
    }
  }
  if (/loomis|guide|grid|construct|anatomi|sketch|sketsa|wire|blueprint|plane/.test(p)) {
    hints.showLoomisGuides = true;
  }

  return hints;
}

export function analyzePromptSemantics(prompt: string, variant = 0): PromptSemantics {
  const raw = prompt.trim() || 'Creative studio concept';
  const p = raw.toLowerCase();
  const isIndonesian = /\b(dan|yang|untuk|dengan|dari|atau|tidak|bisa|buat|buatkan|bikin|gambar|gambarkan|jelaskan|bagaimana|tolong|saya|aku|kamu|di|ke|ini|itu|manusia|karakter|sketsa|warna|suara|musik|cepat|ringan|layar|hp|ponsel|desa|kota|laut|gunung|hutan|kopi|toko|rumah|mobil|balap|merah|biru|hijau|emas|hitam)\b/i.test(raw);

  const matchedColors: string[] = [];
  for (const [rx, hex] of COLOR_WORDS) {
    if (rx.test(p)) matchedColors.push(hex);
  }

  let domain: PromptDomain = 'general';
  if (/\b(human|person|character|portrait|face|head|girl|boy|man|woman|hero|warrior|knight|avatar|mannequin|loomis|bridgman|reilly|anatomy|karakter|manusia|orang|wajah|potret|cewek|cowok|pahlawan|ksatria|figure|anatomi|chibi)\b/.test(p)) {
    domain = 'human';
  } else if (/coffee|kopi|cafe|espresso|bakery|roast|tea|teh/.test(p)) domain = 'coffee';
  else if (/food|kuliner|restaurant|restoran|warung|kitchen|recipe|makan|ramen|sushi/.test(p)) domain = 'food';
  else if (/cyber|neon|sci-fi|scifi|synth|future|matrix|hologram|robot|mecha|space|orbit|planet|angkasa/.test(p)) domain = 'cyber';
  else if (/ocean|sea|coast|beach|island|lighthouse|mercusuar|laut|pantai|ombak|sunset|senja/.test(p)) domain = 'ocean';
  else if (/nature|forest|garden|botan|flower|leaf|tree|plant|eco|hutan|taman|bunga|daun|gunung|mountain/.test(p)) domain = 'nature';
  else if (/portfolio|portofolio|agency|studio|designer|photo|gallery|editorial|art|lukis/.test(p)) domain = 'portfolio';
  else if (/shop|store|toko|market|product|produk|fashion|commerce|jual|catalog/.test(p)) domain = 'shop';
  else if (/music|musik|audio|song|lagu|band|podcast|dj|beat|lofi|jazz|synthwave/.test(p)) domain = 'music';
  else if (/game|gim|arcade|rpg|platformer|runner|shooter|puzzle|balap|race/.test(p)) domain = 'game';
  else if (/temple|pavilion|joglo|candi|house|villa|city|kota|building|gedung|skyscraper|architecture|arsitektur|tower|menara/.test(p)) domain = 'architecture';
  else if (/car|rover|vehicle|truck|mobil|motor|plane|pesawat|ship|kapal|kendaraan/.test(p)) domain = 'vehicle';
  else if (/health|fitness|yoga|gym|wellness|medical|klinik|sehat|olahraga/.test(p)) domain = 'health';
  else if (/learn|course|school|edu|book|buku|class|kelas|kursus|tutorial|riset|study/.test(p)) domain = 'education';

  let mood: PromptMood = 'minimal';
  if (/dark|noir|shadow|night|malam|gelap|mystery|gothic|horror/.test(p)) mood = 'dark';
  else if (/neon|cyber|future|tech|hologram|space|sci-fi/.test(p)) mood = 'futuristic';
  else if (/calm|zen|peace|relax|soft|pastel|tenang|santai|quiet|medit/.test(p)) mood = 'calm';
  else if (/warm|gold|sunset|cozy|coffee|kopi|senja|hangat|vintage|retro/.test(p)) mood = 'warm';
  else if (/bold|epic|hero|power|intense|fire|dynamic|action|dramatic|kuat/.test(p)) mood = 'bold';
  else if (/cute|fun|play|chibi|happy|ceria|colorful|bright|kawaii|pop/.test(p)) mood = 'playful';

  let techniqueHint: DrawingTechnique | undefined;
  if (/kuwahara|oil\s*paint|impasto/.test(p)) techniqueHint = 'kuwahara';
  else if (/watercolor|cat\s*air|aquarelle/.test(p)) techniqueHint = 'watercolor';
  else if (/stipple|pointill|dotwork/.test(p)) techniqueHint = 'stipple';
  else if (/low[\s-]?poly|faceted/.test(p)) techniqueHint = 'low-poly';
  else if (/photoreal|realistic|asaro|painterly|studio portrait/.test(p)) techniqueHint = 'photoreal';
  else if (/hatch|crosshatch|sketch|pencil|ink|sketsa|arsir|pensil/.test(p)) techniqueHint = 'hatching';
  else if (/halftone|comic|manga|pop art|dot|retro print/.test(p)) techniqueHint = 'halftone';
  else if (/blueprint|technical|orthographic|cad|denah/.test(p)) techniqueHint = 'blueprint';
  else if (/cel|anime|cartoon|flat|outline|lineart/.test(p)) techniqueHint = 'cel';

  let sceneHint: SvgCompositionScene | undefined;
  if (/8[\s-]?dir|sprite\s*sheet|turnaround|character\s*sheet|atlas/.test(p)) {
    sceneHint = 'sprite-sheet-8dir';
  } else if (/parallax|side[\s-]?scroll|platformer\s*bg|depth\s*layer/.test(p)) {
    sceneHint = 'parallax-scene';
  } else if (/\bprop\b|\bprops\b|weapon|sword|potion|chest|loot|item\s*sheet/.test(p)) {
    sceneHint = 'game-props';
  } else if (/\bhud\b|ui\s*kit|minimap|health\s*bar|game\s*ui/.test(p)) {
    sceneHint = 'game-hud';
  } else if (/l[\s-]?system|fractal\s*tree|procedural\s*tree|forest\s*tree/.test(p)) {
    sceneHint = 'lsystem-nature';
  } else if (/\bwfc\b|wave\s*function|city\s*grid|dungeon\s*grid|shape\s*grammar/.test(p)) {
    sceneHint = 'wfc-city';
  } else if (/\bsdf\b|raymarch|sculpt\w*|smooth\s*union/.test(p)) {
    sceneHint = 'sdf-sculpture';
  } else if (/full body|figure|pose|gesture|contrapposto|tubuh|badan|postur|bridgman|mannequin/.test(p)) {
    sceneHint = 'loomis-figure';
  } else if (domain === 'human' || /portrait|head|face|wajah|potret|kepala|loomis|reilly|bust/.test(p)) {
    sceneHint = 'loomis-portrait';
  } else if (/city|kota|skyline|urban|street|cyberpunk|neon city|gedung/.test(p)) {
    sceneHint = 'cityscape';
  } else if (/ocean|sea|beach|sunset|sunrise|senja|pantai|laut|wave|ombak|lighthouse/.test(p)) {
    sceneHint = 'ocean-sunset';
  } else if (/flower|leaf|botan|plant|bunga|daun|forest|jungle|hutan|nature|taman|flora/.test(p)) {
    sceneHint = 'botanical';
  } else if (/isometric|iso|block|cube|diorama|room|house|rumah|architecture|pavilion|temple/.test(p)) {
    sceneHint = 'isometric';
  } else if (/logo|emblem|badge|crest|icon|ikon|seal|shield|symbol|simbol/.test(p)) {
    sceneHint = 'emblem';
  } else if (/abstract|flow|wave|fluid|gradient|aura|energy|abstrak|gelombang/.test(p)) {
    sceneHint = 'abstract-flow';
  }

  const normalizedKey = `${p}|v${variant}`;
  return {
    raw,
    cleaned: p,
    title: toTitleCase(raw),
    keywords: extractKeywords(raw, 6),
    language: isIndonesian ? 'id' : 'en',
    domain,
    mood,
    colorHint: matchedColors[0] ?? null,
    secondaryColorHint: matchedColors[1] ?? null,
    isPortraitOrHuman: domain === 'human' || sceneHint === 'loomis-portrait' || sceneHint === 'loomis-figure',
    humanHints: detectHumanHints(raw),
    techniqueHint,
    sceneHint,
    seed: fnv1a32(normalizedKey),
  };
}

export function getNextPromptVariant(memory: LocalAiMemoryState, prompt: string, kind: ProjectKind): number {
  const key = `${kind}:${prompt.trim().toLowerCase()}`;
  const current = memory.promptVariants[key] ?? 0;
  return current;
}

export function recordGenerationInMemory(
  memory: LocalAiMemoryState,
  prompt: string,
  kind: ProjectKind,
  signature: string,
  tags?: { palette?: string; scene?: string; preset?: string; layout?: string; technique?: string },
): LocalAiMemoryState {
  const key = `${kind}:${prompt.trim().toLowerCase()}`;
  const nextVariants: Record<string, number> = { ...memory.promptVariants, [key]: (memory.promptVariants[key] ?? 0) + 1 };
  const keys = Object.keys(nextVariants);
  if (keys.length > MAX_PROMPT_VARIANTS) {
    delete nextVariants[keys[0]];
  }

  const nextState: LocalAiMemoryState = {
    ...memory,
    totalGenerations: memory.totalGenerations + 1,
    skillUsage: {
      ...memory.skillUsage,
      [kind]: (memory.skillUsage[kind] ?? 0) + 1,
    },
    paletteWeights: tags?.palette
      ? { ...memory.paletteWeights, [tags.palette]: (memory.paletteWeights[tags.palette] ?? 0) + 0.1 }
      : memory.paletteWeights,
    sceneWeights: tags?.scene
      ? { ...memory.sceneWeights, [tags.scene]: (memory.sceneWeights[tags.scene] ?? 0) + 0.1 }
      : memory.sceneWeights,
    presetWeights: tags?.preset
      ? { ...memory.presetWeights, [tags.preset]: (memory.presetWeights[tags.preset] ?? 0) + 0.1 }
      : memory.presetWeights,
    layoutWeights: tags?.layout
      ? { ...memory.layoutWeights, [tags.layout]: (memory.layoutWeights[tags.layout] ?? 0) + 0.1 }
      : memory.layoutWeights,
    techniqueWeights: tags?.technique
      ? { ...memory.techniqueWeights, [tags.technique]: (memory.techniqueWeights[tags.technique] ?? 0) + 0.1 }
      : memory.techniqueWeights,
    promptVariants: nextVariants,
    recentFingerprints: [
      ...memory.recentFingerprints.slice(-(MAX_RECENT_FINGERPRINTS - 1)),
      { signature, kind, promptHash: fnv1a32(prompt.trim().toLowerCase()), timestamp: Date.now() },
    ],
    lastUpdated: Date.now(),
  };
  saveLocalAiMemory(nextState);
  return nextState;
}

export function recordFeedbackInMemory(
  memory: LocalAiMemoryState,
  kind: ProjectKind,
  payload: ProjectPayload,
  rating: -1 | 1,
): LocalAiMemoryState {
  const delta = rating > 0 ? 1.0 : -0.8;
  const next: LocalAiMemoryState = {
    ...memory,
    paletteWeights: { ...memory.paletteWeights },
    sceneWeights: { ...memory.sceneWeights },
    presetWeights: { ...memory.presetWeights },
    layoutWeights: { ...memory.layoutWeights },
    techniqueWeights: { ...memory.techniqueWeights },
    lastUpdated: Date.now(),
  };

  if (kind === 'svg' && 'scene' in payload && payload.scene) {
    next.sceneWeights[payload.scene] = clampNum((next.sceneWeights[payload.scene] ?? 0) + delta, -5, 10, 0);
  }
  if (kind === 'svg' && 'technique' in payload && payload.technique) {
    next.techniqueWeights[payload.technique] = clampNum((next.techniqueWeights[payload.technique] ?? 0) + delta, -5, 10, 0);
  }
  if (kind === '3d' && 'preset' in payload && payload.preset) {
    next.presetWeights[payload.preset] = clampNum((next.presetWeights[payload.preset] ?? 0) + delta, -5, 10, 0);
  }
  if (kind === 'web' && 'layoutStyle' in payload && payload.layoutStyle) {
    next.layoutWeights[payload.layoutStyle] = clampNum((next.layoutWeights[payload.layoutStyle] ?? 0) + delta, -5, 10, 0);
  }

  saveLocalAiMemory(next);
  return next;
}

export function teachKnowledgeEntry(
  memory: LocalAiMemoryState,
  rawNote: string,
): { memory: LocalAiMemoryState; entry: TaughtKnowledgeEntry } {
  const clean = rawNote.trim().slice(0, 320);
  const words = extractKeywords(clean, 6);
  const entry: TaughtKnowledgeEntry = {
    id: `mem_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    topic: toTitleCase(words.slice(0, 3).join(' ') || 'Custom Note'),
    content: clean,
    tags: words,
    createdAt: Date.now(),
    uses: 0,
  };
  const next: LocalAiMemoryState = {
    ...memory,
    taughtKnowledge: [...memory.taughtKnowledge.slice(-(MAX_TAUGHT_KNOWLEDGE - 1)), entry],
    lastUpdated: Date.now(),
  };
  saveLocalAiMemory(next);
  return { memory: next, entry };
}

export function removeKnowledgeEntry(memory: LocalAiMemoryState, id: string): LocalAiMemoryState {
  const next: LocalAiMemoryState = {
    ...memory,
    taughtKnowledge: memory.taughtKnowledge.filter((e) => e.id !== id),
    lastUpdated: Date.now(),
  };
  saveLocalAiMemory(next);
  return next;
}

export function getPreferredTag(weights: Record<string, number>, allowed: readonly string[]): string | undefined {
  let best: string | undefined;
  let bestScore = 0.75; // require clear positive preference before nudging
  for (const key of allowed) {
    const score = weights[key] ?? 0;
    if (score > bestScore) {
      bestScore = score;
      best = key;
    }
  }
  return best;
}

export interface SelfRepairResult<T extends ProjectPayload = ProjectPayload> {
  payload: T;
  repaired: boolean;
  notes: string[];
}

export function defaultHumanConfig(): HumanCharacterConfig {
  return {
    proportion: 'heroic',
    pose: 'contrapposto',
    build: 'athletic',
    hairStyle: 'short',
    outfitStyle: 'techwear',
    skinColor: '#D29B74',
    hairColor: '#1E293B',
    showLoomisGuides: true,
  };
}

/**
 * Deterministic Self-Repair validator that catches and repairs malformed specs,
 * invalid colors, missing arrays, out-of-range BPM/duration/speed, and invalid presets.
 */
export function repairProjectPayload<T extends ProjectPayload>(kind: ProjectKind, payload: T): SelfRepairResult<T> {
  const notes: string[] = [];
  const p = { ...payload } as Record<string, unknown>;

  if (kind === 'web') {
    const w = p as unknown as WebSpec;
    if (!w.title || !w.title.trim()) { w.title = 'Untitled Site'; notes.push('Restored missing site title'); }
    if (!isValidHexColor(w.accentHex)) { w.accentHex = '#1D4ED8'; notes.push('Repaired invalid accent hex'); }
    if (!isValidHexColor(w.bgHex)) { w.bgHex = '#FAFAFA'; notes.push('Repaired invalid background hex'); }
    if (!isValidHexColor(w.surfaceHex)) { w.surfaceHex = '#FFFFFF'; notes.push('Repaired invalid surface hex'); }
    if (!isValidHexColor(w.textHex)) { w.textHex = '#111827'; notes.push('Repaired invalid text hex'); }
    if (!isValidHexColor(w.mutedHex)) { w.mutedHex = '#6B7280'; notes.push('Repaired invalid muted hex'); }
    if (!Array.isArray(w.features) || w.features.length === 0) {
      w.features = [{ title: 'Core Experience', description: 'Clean, offline-ready responsive layout.' }];
      notes.push('Restored empty feature list');
    }
    if (!Array.isArray(w.highlights) || w.highlights.length === 0) {
      w.highlights = [{ label: 'Performance', value: 'Fast' }];
      notes.push('Restored empty highlights');
    }
  } else if (kind === 'svg') {
    const s = p as unknown as SvgSpec;
    if (!isValidHexColor(s.bgColor)) { s.bgColor = '#FAFAFA'; notes.push('Repaired SVG background color'); }
    if (!s.scene || !SVG_SCENE_MODES.includes(s.scene)) { s.scene = 'horizon'; notes.push('Normalized SVG scene preset'); }
    if (!s.technique || !DRAWING_TECHNIQUES.includes(s.technique)) { s.technique = 'clean'; notes.push('Normalized drawing technique'); }
    if (s.headMethod !== undefined && !HEAD_CONSTRUCTION_METHODS.includes(s.headMethod)) {
      s.headMethod = 'loomis';
      notes.push('Normalized head construction method');
    }
    if (s.bodyMethod !== undefined && !BODY_CONSTRUCTION_METHODS.includes(s.bodyMethod)) {
      s.bodyMethod = 'bridgman';
      notes.push('Normalized body construction method');
    }
    if (s.perspectiveGrid !== undefined && !PERSPECTIVE_GRIDS.includes(s.perspectiveGrid)) {
      s.perspectiveGrid = 'none';
      notes.push('Normalized perspective grid mode');
    }
    if (s.expression !== undefined && !FACIAL_EXPRESSIONS.includes(s.expression)) {
      s.expression = 'neutral';
      notes.push('Normalized facial expression');
    }
    if (s.harmony !== undefined && !COLOR_HARMONIES.includes(s.harmony)) {
      s.harmony = 'analogous';
      notes.push('Normalized color harmony');
    }
    if (s.lightAzimuthDeg !== undefined) {
      const nextAz = clampNum(s.lightAzimuthDeg, 0, 360, 315);
      if (nextAz !== s.lightAzimuthDeg) { s.lightAzimuthDeg = nextAz; notes.push('Clamped lightAzimuthDeg to 0..360'); }
    }
    if (s.lightElevationDeg !== undefined) {
      const nextEl = clampNum(s.lightElevationDeg, -20, 90, 38);
      if (nextEl !== s.lightElevationDeg) { s.lightElevationDeg = nextEl; notes.push('Clamped lightElevationDeg to -20..90'); }
    }
    if (!Array.isArray(s.layers) || s.layers.length === 0) {
      s.layers = [
        { id: 'layer-bg', name: 'Backdrop', visible: true, color: s.bgColor, kind: 'background', opacity: 1 },
        { id: 'layer-type', name: 'Title Text', visible: true, color: '#111827', kind: 'typography', text: s.title || 'Artwork', opacity: 1 },
      ];
      notes.push('Rebuilt missing SVG layers');
    } else {
      s.layers = s.layers.map((l) => {
        const nextOpacity = clampNum(l.opacity, 0, 1, 1);
        const nextColor = isValidHexColor(l.color) ? l.color : '#1D4ED8';
        if (nextOpacity !== l.opacity || nextColor !== l.color) notes.push(`Repaired layer "${l.name}"`);
        return { ...l, opacity: nextOpacity, color: nextColor };
      });
    }
  } else if (kind === '3d') {
    const d = p as unknown as Scene3DSpec;
    if (!SCENE_3D_PRESETS.includes(d.preset)) { d.preset = 'sculpture'; notes.push('Normalized 3D preset'); }
    if (!isValidHexColor(d.primaryColor)) { d.primaryColor = '#1D4ED8'; notes.push('Repaired 3D primary color'); }
    if (!isValidHexColor(d.accentColor)) { d.accentColor = '#38BDF8'; notes.push('Repaired 3D accent color'); }
    if (!isValidHexColor(d.fogColor)) { d.fogColor = '#E7E9ED'; notes.push('Repaired 3D fog color'); }
    const nextExp = clampNum(d.explodeAmount, 0, 1, 0);
    if (nextExp !== d.explodeAmount) { d.explodeAmount = nextExp; notes.push('Clamped explodeAmount to 0..1'); }
    const nextWarm = clampNum(d.lightWarmth, 0, 1, 0.65);
    if (nextWarm !== d.lightWarmth) { d.lightWarmth = nextWarm; notes.push('Clamped lightWarmth to 0..1'); }
    if (d.preset === 'humanoid') {
      const def = defaultHumanConfig();
      const h = d.human ?? def;
      d.human = {
        proportion: HUMAN_PROPORTIONS.includes(h.proportion) ? h.proportion : def.proportion,
        pose: HUMAN_POSES.includes(h.pose) ? h.pose : def.pose,
        build: HUMAN_BUILDS.includes(h.build) ? h.build : def.build,
        hairStyle: HUMAN_HAIR_STYLES.includes(h.hairStyle) ? h.hairStyle : def.hairStyle,
        outfitStyle: HUMAN_OUTFIT_STYLES.includes(h.outfitStyle) ? h.outfitStyle : def.outfitStyle,
        skinColor: isValidHexColor(h.skinColor) ? h.skinColor : def.skinColor,
        hairColor: isValidHexColor(h.hairColor) ? h.hairColor : def.hairColor,
        showLoomisGuides: Boolean(h.showLoomisGuides),
      };
      if (!p.human) notes.push('Initialized missing Loomis human config');
    }
  } else if (kind === 'video') {
    const v = p as unknown as VideoSpec;
    const dur = clampNum(v.durationSec, 2, 60, 6);
    if (dur !== v.durationSec) { v.durationSec = dur; notes.push('Clamped video duration to 2..60s'); }
    if (!isValidHexColor(v.primaryColor)) { v.primaryColor = '#1D4ED8'; notes.push('Repaired video primary color'); }
    if (!isValidHexColor(v.accentColor)) { v.accentColor = '#38BDF8'; notes.push('Repaired video accent color'); }
    if (!isValidHexColor(v.bgColor)) { v.bgColor = '#111827'; notes.push('Repaired video background color'); }
    v.brightness = clampNum(v.brightness, 0.6, 1.4, 1);
    v.contrast = clampNum(v.contrast, 0.6, 1.5, 1);
    v.saturation = clampNum(v.saturation, 0, 1.8, 1);
    v.speed = clampNum(v.speed, 0.5, 2, 1);
  } else if (kind === 'audio') {
    const a = p as unknown as AudioSpec;
    const bpm = Math.round(clampNum(a.bpm, 40, 220, 96));
    if (bpm !== a.bpm) { a.bpm = bpm; notes.push('Clamped BPM to 40..220'); }
    const root = Math.round(clampNum(a.rootNote, 36, 84, 60));
    if (root !== a.rootNote) { a.rootNote = root; notes.push('Clamped MIDI root note'); }
    if (a.scaleName !== undefined && !MUSICAL_SCALES[a.scaleName]) {
      a.scaleName = 'minor-pentatonic';
      notes.push('Normalized musical scale');
    }
    if (a.waveform !== undefined && !AUDIO_WAVEFORMS.includes(a.waveform)) {
      a.waveform = 'triangle';
      notes.push('Normalized oscillator waveform');
    }
    if (a.swing !== undefined) {
      const nextSwing = clampNum(a.swing, 0, 0.35, 0);
      if (nextSwing !== a.swing) { a.swing = nextSwing; notes.push('Clamped audio swing to 0..0.35'); }
    }
    if (!Array.isArray(a.steps) || a.steps.length !== 4 || a.steps.some((row) => !Array.isArray(row) || row.length !== 16)) {
      a.steps = [
        [1, 0, 0, 0, 0, 0, 1, 0, 1, 0, 0, 0, 0, 0, 0, 0],
        [0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0, 0, 1, 0, 0, 0],
        [1, 0, 1, 0, 1, 0, 1, 0, 1, 0, 1, 0, 1, 0, 1, 0],
        [1, 0, 0, 0, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0, 0],
      ];
      notes.push('Rebuilt invalid 4x16 audio step matrix');
    }
  } else if (kind === 'game') {
    const g = p as unknown as GameSpec;
    const spd = clampNum(g.speedScale, 0.5, 2.0, 1);
    if (spd !== g.speedScale) { g.speedScale = spd; notes.push('Clamped game speedScale'); }
    if (!isValidHexColor(g.primaryColor)) { g.primaryColor = '#1D4ED8'; notes.push('Repaired game primary color'); }
    if (!isValidHexColor(g.accentColor)) { g.accentColor = '#38BDF8'; notes.push('Repaired game accent color'); }
    if (g.visualTheme !== undefined && !GAME_VISUAL_THEMES.includes(g.visualTheme)) {
      g.visualTheme = 'nebula';
      notes.push('Normalized game visual theme');
    }
    if (g.enemyShape !== undefined && !GAME_ENEMY_SHAPES.includes(g.enemyShape)) {
      g.enemyShape = 'orb';
      notes.push('Normalized game enemy shape');
    }
    if (!Array.isArray(g.words) || g.words.length === 0) {
      g.words = ['CRAFT', 'AUDIO', 'PIXEL', 'LIGHT', 'ORBIT'];
      notes.push('Restored missing puzzle words');
    }
  } else if (kind === 'research') {
    const r = p as unknown as ResearchSpec;
    if (!Array.isArray(r.sections) || r.sections.length === 0) {
      r.sections = [{ heading: 'Overview', bullets: ['Clarify core goals and offline delivery target.'] }];
      notes.push('Restored empty research sections');
    }
  }

  return {
    payload: p as unknown as T,
    repaired: notes.length > 0,
    notes,
  };
}
