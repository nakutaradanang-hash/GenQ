import type {
  AudioGenre,
  AudioSpec,
  GameArchetype,
  GameSpec,
  ProjectKind,
  ResearchSpec,
  Scene3DPreset,
  Scene3DSpec,
  StudioProject,
  SvgLayer,
  SvgSpec,
  VideoSpec,
  WebSpec,
} from '../types/studio';
import { generateVideoShots } from './videoEngine';
import { fnv1a32 } from './gameRules';
import { inferScene3DPreset, resolveLightingRig } from './scene3DEngine';

interface Palette {
  name: string;
  bg: string;
  surface: string;
  text: string;
  muted: string;
  accent: string;
  secondary: string;
}

const PALETTES: Palette[] = [
  {
    name: 'Cobalt Paper',
    bg: '#FAFAFA',
    surface: '#FFFFFF',
    text: '#111827',
    muted: '#6B7280',
    accent: '#1D4ED8',
    secondary: '#0EA5E9',
  },
  {
    name: 'Forest Slate',
    bg: '#F4F7F5',
    surface: '#FFFFFF',
    text: '#10241D',
    muted: '#4B6358',
    accent: '#0F766E',
    secondary: '#10B981',
  },
  {
    name: 'Roast Espresso',
    bg: '#F8F5F1',
    surface: '#FFFFFF',
    text: '#231A14',
    muted: '#6E5D52',
    accent: '#9A3412',
    secondary: '#D97706',
  },
  {
    name: 'Midnight Ink',
    bg: '#0F1419',
    surface: '#161E26',
    text: '#F3F4F6',
    muted: '#9CA3AF',
    accent: '#3B82F6',
    secondary: '#38BDF8',
  },
  {
    name: 'Crimson Editorial',
    bg: '#FAF9F8',
    surface: '#FFFFFF',
    text: '#18181B',
    muted: '#52525B',
    accent: '#B91C1C',
    secondary: '#EA580C',
  },
];

function pickPalette(prompt: string): Palette {
  const p = prompt.toLowerCase();
  if (/coffee|kopi|cafe|bakery|roast|tea|food|kuliner|warung/.test(p)) return PALETTES[2];
  if (/nature|forest|garden|eco|plant|green|hutan|taman|farm/.test(p)) return PALETTES[1];
  if (/night|dark|space|orbit|cyber|noir|malam|angkasa|synth/.test(p)) return PALETTES[3];
  if (/music|art|gallery|studio|editorial|news|fashion|merah|crimson/.test(p)) return PALETTES[4];
  if (/ocean|sea|tech|saas|app|cloud|blue|laut|biru|minimal/.test(p)) return PALETTES[0];
  return PALETTES[fnv1a32(prompt) % PALETTES.length];
}

function toTitleCase(input: string): string {
  const cleaned = input
    .trim()
    .replace(/[^\p{L}\p{N}\s'-]/gu, ' ')
    .replace(/\s+/g, ' ');
  if (!cleaned) return 'Untitled Project';
  const stop = new Set(['a', 'an', 'the', 'for', 'with', 'and', 'of', 'to', 'in', 'build', 'create', 'make', 'website', 'buat', 'buatkan', 'untuk', 'dengan', 'yang']);
  const words = cleaned.split(' ').filter(Boolean);
  const meaningful = words.filter((w) => !stop.has(w.toLowerCase()));
  const selected = (meaningful.length >= 2 ? meaningful : words).slice(0, 4);
  const acronyms = new Set(['3d', '2d', 'svg', 'ai', 'ui', 'ux', 'html', 'css', 'api', 'pwa', 'wav', 'bpm']);
  return selected
    .map((w) => {
      const lower = w.toLowerCase();
      if (acronyms.has(lower)) return lower.toUpperCase();
      return w.charAt(0).toUpperCase() + lower.slice(1);
    })
    .join(' ');
}

export function extractKeywords(prompt: string, max = 6): string[] {
  const stop = new Set(['a', 'an', 'the', 'for', 'with', 'and', 'or', 'of', 'to', 'in', 'on', 'build', 'create', 'make', 'me', 'my', 'app', 'site', 'page', 'website', 'buat', 'buatkan', 'untuk', 'dengan', 'dan', 'di', 'ke', 'dari']);
  const tokens = prompt
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s]/gu, ' ')
    .split(/\s+/)
    .filter((t) => t.length > 2 && !stop.has(t));
  return Array.from(new Set(tokens)).slice(0, max);
}

export function generateLocalWebSpec(prompt: string): WebSpec {
  const pal = pickPalette(prompt);
  const title = toTitleCase(prompt);
  const keywords = extractKeywords(prompt, 4);
  const primary = keywords[0] || 'experience';
  const secondary = keywords[1] || 'design';
  const isCoffee = /coffee|kopi|cafe/.test(prompt.toLowerCase());
  const isPortfolio = /portfolio|portofolio|designer|photo|studio/.test(prompt.toLowerCase());
  const isShop = /shop|store|toko|market|product|produk/.test(prompt.toLowerCase());

  const tagline = isCoffee
    ? 'Small-batch craft roasting, calm spaces, and slow pours crafted for every morning.'
    : isPortfolio
      ? 'Selected works, interactive studies, and editorial direction designed with quiet precision.'
      : isShop
        ? 'Thoughtfully made essentials with effortless ordering, clear pricing, and fast delivery.'
        : `A clean, fast, mobile-first digital experience built around ${primary} and ${secondary}.`;

  const ctaLabel = isShop ? 'Browse Collection' : isCoffee ? 'Explore Menu' : isPortfolio ? 'View Selected Work' : 'Get Started';

  return {
    title,
    tagline,
    ctaLabel,
    accentHex: pal.accent,
    bgHex: pal.bg,
    surfaceHex: pal.surface,
    textHex: pal.text,
    mutedHex: pal.muted,
    summary: `Responsive single-page site generated locally with ${pal.name} palette, interactive audio preview, and mobile-optimized typography.`,
    features: [
      {
        title: `Focused ${primary.charAt(0).toUpperCase() + primary.slice(1)} Flow`,
        description: `Direct navigation and clear actions designed for effortless reading on phones and desktops alike.`,
      },
      {
        title: 'Offline Ready Architecture',
        description: 'Self-contained HTML and CSS with zero external script dependencies so pages load instantaneously.',
      },
      {
        title: 'Adaptable Visual System',
        description: `Consistent spacing, crisp contrast ratios, and a restrained ${pal.name.toLowerCase()} color hierarchy.`,
      },
    ],
    highlights: [
      { label: 'Speed Target', value: '< 1s load' },
      { label: 'Bundle Size', value: '< 14 KB' },
      { label: 'Layout', value: 'Mobile-first' },
    ],
    includeAudioWidget: true,
    includeMiniGame: /game|play|interactive|fun|arcade|main/.test(prompt.toLowerCase()),
  };
}

export function generateLocalSvgSpec(prompt: string): SvgSpec {
  const pal = pickPalette(prompt);
  const title = toTitleCase(prompt);
  const keywords = extractKeywords(prompt, 3);
  const subtitle = keywords.length ? keywords.join(' · ') : 'Layered Vector';
  const layers: SvgLayer[] = [
    {
      id: 'layer-bg',
      name: 'Backdrop',
      visible: true,
      color: pal.bg,
      accentColor: pal.surface,
      kind: 'background',
      opacity: 1,
    },
    {
      id: 'layer-grid',
      name: 'Draft Grid',
      visible: true,
      color: pal.muted,
      kind: 'grid',
      opacity: 0.16,
    },
    {
      id: 'layer-sun',
      name: 'Focal Disc',
      visible: true,
      color: pal.accent,
      accentColor: pal.secondary,
      kind: 'sun',
      opacity: 0.92,
    },
    {
      id: 'layer-horizon',
      name: 'Terrain Waves',
      visible: true,
      color: pal.text,
      accentColor: pal.muted,
      kind: 'horizon',
      opacity: 0.85,
    },
    {
      id: 'layer-shapes',
      name: 'Geometry Accents',
      visible: true,
      color: pal.secondary,
      accentColor: pal.accent,
      kind: 'shapes',
      opacity: 0.78,
    },
    {
      id: 'layer-type',
      name: 'Title Text',
      visible: true,
      color: pal.text,
      accentColor: pal.muted,
      kind: 'typography',
      text: title,
      opacity: 1,
    },
  ];
  return {
    aspectRatio: '16:9',
    imageSize: '2K',
    title,
    subtitle,
    bgColor: pal.bg,
    layers,
  };
}

export function getAspectDimensions(ratio: SvgSpec['aspectRatio']): { w: number; h: number } {
  switch (ratio) {
    case '1:1': return { w: 800, h: 800 };
    case '2:3': return { w: 640, h: 960 };
    case '3:2': return { w: 960, h: 640 };
    case '3:4': return { w: 675, h: 900 };
    case '4:3': return { w: 880, h: 660 };
    case '9:16': return { w: 540, h: 960 };
    case '21:9': return { w: 1050, h: 450 };
    case '16:9':
    default: return { w: 960, h: 540 };
  }
}

function escapeXml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

export function buildLayeredSvgMarkup(spec: SvgSpec): string {
  const { w, h } = getAspectDimensions(spec.aspectRatio);
  const cx = w * 0.77;
  const cy = h * 0.43;
  const r = Math.min(w, h) * 0.21;

  const groups = spec.layers
    .filter((l) => l.visible)
    .map((layer) => {
      const safeName = escapeXml(layer.name);
      const safeId = escapeXml(layer.id);
      const op = Math.max(0, Math.min(1, layer.opacity)).toFixed(2);
      switch (layer.kind) {
        case 'background':
          return `<g id="${safeId}" data-layer="${safeName}" opacity="${op}">
  <rect width="${w}" height="${h}" fill="${escapeXml(layer.color)}" />
  <rect x="${Math.round(w * 0.04)}" y="${Math.round(h * 0.05)}" width="${Math.round(w * 0.92)}" height="${Math.round(h * 0.90)}" rx="18" fill="${escapeXml(layer.accentColor || layer.color)}" opacity="0.55" />
</g>`;
        case 'grid': {
          const lines: string[] = [];
          const step = Math.round(Math.min(w, h) / 10);
          for (let x = step; x < w; x += step) {
            lines.push(`<line x1="${x}" y1="0" x2="${x}" y2="${h}" stroke="${escapeXml(layer.color)}" stroke-width="1" />`);
          }
          for (let y = step; y < h; y += step) {
            lines.push(`<line x1="0" y1="${y}" x2="${w}" y2="${y}" stroke="${escapeXml(layer.color)}" stroke-width="1" />`);
          }
          return `<g id="${safeId}" data-layer="${safeName}" opacity="${op}">${lines.join('')}</g>`;
        }
        case 'sun':
          return `<g id="${safeId}" data-layer="${safeName}" opacity="${op}">
  <circle cx="${cx.toFixed(1)}" cy="${cy.toFixed(1)}" r="${(r * 1.28).toFixed(1)}" fill="${escapeXml(layer.accentColor || layer.color)}" opacity="0.18" />
  <circle cx="${cx.toFixed(1)}" cy="${cy.toFixed(1)}" r="${r.toFixed(1)}" fill="${escapeXml(layer.color)}" />
</g>`;
        case 'horizon':
          return `<g id="${safeId}" data-layer="${safeName}" opacity="${op}">
  <path d="M0 ${(h * 0.72).toFixed(1)} Q ${(w * 0.25).toFixed(1)} ${(h * 0.58).toFixed(1)} ${(w * 0.52).toFixed(1)} ${(h * 0.70).toFixed(1)} T ${w} ${(h * 0.64).toFixed(1)} L ${w} ${h} L 0 ${h} Z" fill="${escapeXml(layer.accentColor || layer.color)}" opacity="0.28" />
  <path d="M0 ${(h * 0.80).toFixed(1)} Q ${(w * 0.34).toFixed(1)} ${(h * 0.69).toFixed(1)} ${(w * 0.66).toFixed(1)} ${(h * 0.79).toFixed(1)} T ${w} ${(h * 0.76).toFixed(1)} L ${w} ${h} L 0 ${h} Z" fill="${escapeXml(layer.color)}" opacity="0.90" />
</g>`;
        case 'shapes':
          return `<g id="${safeId}" data-layer="${safeName}" opacity="${op}">
  <rect x="${(cx - r * 1.45).toFixed(1)}" y="${(cy - r * 0.35).toFixed(1)}" width="${(r * 0.55).toFixed(1)}" height="${(r * 0.55).toFixed(1)}" rx="10" transform="rotate(-14 ${(cx - r * 1.18).toFixed(1)} ${(cy - r * 0.08).toFixed(1)})" fill="${escapeXml(layer.color)}" />
  <polygon points="${(cx + r * 0.7).toFixed(1)},${(cy - r * 0.9).toFixed(1)} ${(cx + r * 1.15).toFixed(1)},${(cy - r * 0.25).toFixed(1)} ${(cx + r * 0.55).toFixed(1)},${(cy - r * 0.1).toFixed(1)}" fill="${escapeXml(layer.accentColor || layer.color)}" />
  <circle cx="${(w * 0.16).toFixed(1)}" cy="${(h * 0.22).toFixed(1)}" r="${(Math.min(w, h) * 0.025).toFixed(1)}" fill="${escapeXml(layer.color)}" />
</g>`;
        case 'typography': {
          const rawTitle = (layer.text || spec.title).trim();
          const words = rawTitle.split(/\s+/).filter(Boolean);
          const lines: string[] = [];
          for (const word of words) {
            const current = lines[lines.length - 1];
            if (!current || (current + ' ' + word).length > 15) {
              lines.push(word);
            } else {
              lines[lines.length - 1] = `${current} ${word}`;
            }
          }
          const displayLines = lines.slice(0, 3);
          const textX = Math.round(w * 0.08);
          const titleSize = Math.round(Math.min(w, h) * (displayLines.length > 2 ? 0.072 : 0.082));
          const lineHeight = Math.round(titleSize * 1.15);
          const startY = Math.round(h * 0.36) - Math.round(((displayLines.length - 1) * lineHeight) / 3);
          const subSize = Math.round(Math.min(w, h) * 0.032);
          const tspans = displayLines
            .map((line, i) => `<tspan x="${textX}" dy="${i === 0 ? 0 : lineHeight}">${escapeXml(line)}</tspan>`)
            .join('');
          const subY = startY + (displayLines.length - 1) * lineHeight + Math.round(titleSize * 0.72);
          return `<g id="${safeId}" data-layer="${safeName}" opacity="${op}">
  <text x="${textX}" y="${startY}" font-family="Plus Jakarta Sans, system-ui, sans-serif" font-size="${titleSize}" font-weight="700" fill="${escapeXml(layer.color)}">${tspans}</text>
  <text x="${textX}" y="${subY}" font-family="Plus Jakarta Sans, system-ui, sans-serif" font-size="${subSize}" font-weight="500" fill="${escapeXml(layer.accentColor || layer.color)}" opacity="0.82">${escapeXml(spec.subtitle)}</text>
</g>`;
        }
        default:
          return '';
      }
    })
    .join('\n');

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" width="${w}" height="${h}" role="img" aria-label="${escapeXml(spec.title)}">
${groups}
</svg>`;
}

export function generateLocal3DSpec(prompt: string): Scene3DSpec {
  const p = prompt.toLowerCase();
  const pal = pickPalette(prompt);
  const preset: Scene3DPreset = inferScene3DPreset(prompt);
  const lightingRig = /cyber|neon|night|synth|malam/.test(p)
    ? 'cyber'
    : /noir|dark|dramatic|monochrome/.test(p)
      ? 'noir'
      : /gold|sunset|warm|dawn|senja|emas/.test(p)
        ? 'golden'
        : preset === 'station' || preset === 'spire'
          ? 'noir'
          : 'studio';
  const rig = resolveLightingRig(lightingRig, preset);
  const materialFinish = /chrome|metal|steel|gold|bronze|besi|logam/.test(p)
    ? 'metal'
    : /ceramic|gloss|porcelain|glass|kaca|keramik/.test(p)
      ? 'ceramic'
      : /stone|clay|wood|matte|batu|kayu/.test(p)
        ? 'matte'
        : 'balanced';

  return {
    preset,
    title: toTitleCase(prompt),
    primaryColor: pal.accent,
    accentColor: pal.secondary,
    fogColor: rig.bgColor,
    lightWarmth: lightingRig === 'golden' ? 0.92 : lightingRig === 'noir' ? 0.25 : 0.65,
    autoRotate: true,
    explodeAmount: 0,
    lightingRig,
    materialFinish,
    wireframe: false,
  };
}

export function generateLocalVideoSpec(prompt: string): VideoSpec {
  const pal = pickPalette(prompt);
  const p = prompt.toLowerCase();
  const style: VideoSpec['style'] = /ocean|sea|horizon|calm|nature/.test(p)
    ? 'horizon'
    : /music|beat|pulse|dance|audio/.test(p)
      ? 'pulse'
      : /brand|editorial|story|news|cafe/.test(p)
        ? 'editorial'
        : 'kinetic';
  const stylePreset = /noir|black and white|monochrome|classic/.test(p)
    ? 'film_noir'
    : /sunset|gold|warm|coffee|kopi|dawn/.test(p)
      ? 'golden_hour'
      : /epic|cinema|film|drama|launch/.test(p)
        ? 'blockbuster'
        : /paint|soft|dream|water/.test(p)
          ? 'watercolor'
          : 'docu_real';
  const aspectRatio: '16:9' | '9:16' = /vertical|reel|tiktok|short|portrait|9:16/.test(p) ? '9:16' : '16:9';
  const kws = extractKeywords(prompt, 3);
  const title = toTitleCase(prompt);
  const durationSec = /story|multi|long|10s/.test(p) ? 10 : 6;
  return {
    title,
    subtitle: kws.length ? kws.join(' · ') : 'Motion sequence',
    aspectRatio,
    style,
    primaryColor: pal.accent,
    accentColor: pal.secondary,
    bgColor: /espresso|coffee|warm|dawn|horizon/.test(p) ? '#1C1613' : pal.bg === '#FAFAFA' || pal.bg === '#FAF9F8' || pal.bg === '#F8F5F1' || pal.bg === '#F4F7F5' ? '#111827' : pal.bg,
    durationSec,
    fps: 30,
    stylePreset,
    shots: generateVideoShots(kws, title, durationSec),
    showSubtitles: true,
    captionPosition: 'bottom',
    audioBed: 'ambient',
    brightness: 1,
    contrast: 1,
    saturation: 1,
    speed: 1,
    narrationEnabled: false,
  };
}

export function generateLocalAudioSpec(prompt: string): AudioSpec {
  const p = prompt.toLowerCase();
  let genre: AudioGenre = 'lofi';
  let bpm = 86;
  let rootNote = 60;
  if (/ambient|calm|sleep|medit|relax|tenang/.test(p)) { genre = 'ambient'; bpm = 68; rootNote = 57; }
  else if (/retro|8bit|chip|arcade|game|pixel/.test(p)) { genre = 'chiptune'; bpm = 128; rootNote = 64; }
  else if (/synth|neon|drive|night|wave|cyber/.test(p)) { genre = 'synthwave'; bpm = 112; rootNote = 55; }
  else if (/acoustic|guitar|folk|warm|coffee|kopi/.test(p)) { genre = 'acoustic'; bpm = 96; rootNote = 62; }

  const steps: number[][] =
    genre === 'ambient'
      ? [
          [1, 0, 0, 0, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0, 0],
          [0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0, 0, 1, 0, 0, 0],
          [1, 0, 0, 1, 0, 0, 1, 0, 0, 0, 1, 0, 0, 1, 0, 0],
          [1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0],
        ]
      : genre === 'chiptune'
        ? [
            [1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 1, 0],
            [0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 1, 0, 1],
            [1, 0, 1, 1, 0, 1, 1, 0, 1, 0, 1, 1, 0, 1, 0, 1],
            [1, 0, 0, 1, 0, 0, 1, 0, 1, 0, 0, 1, 0, 1, 0, 0],
          ]
        : [
            [1, 0, 0, 0, 0, 0, 1, 0, 1, 0, 0, 0, 0, 0, 0, 0],
            [0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0, 0, 1, 0, 0, 1],
            [1, 0, 1, 0, 1, 0, 1, 0, 1, 0, 1, 0, 1, 1, 1, 0],
            [1, 0, 0, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0],
          ];

  const title = toTitleCase(prompt);
  return {
    title,
    genre,
    bpm,
    rootNote,
    steps,
    durationBars: 2,
    ttsScript: `Previewing ${title}. ${/^[aeiou]/i.test(genre) ? 'An' : 'A'} ${genre} loop paced at ${bpm} beats per minute.`,
  };
}

export function generateLocalGameSpec(prompt: string): GameSpec {
  const p = prompt.toLowerCase();
  const pal = pickPalette(prompt);
  let archetype: GameArchetype = 'orbit-defender';
  if (/race|car|drift|road|highway|drive|speed|balap|mobil|jalan/.test(p)) archetype = 'lane-racer';
  else if (/jump|hop|run|platform|lompat|lari|sky/.test(p)) archetype = 'sky-hopper';
  else if (/word|puzzle|grid|kata|teka|memory|match|senior/.test(p)) archetype = 'glyph-grid';

  const difficulty = /easy|mudah|relax|casual|santai/.test(p)
    ? 'easy'
    : /hard|extreme|sulit|pro|boss/.test(p)
      ? 'hard'
      : 'normal';

  const baseWords = extractKeywords(prompt, 5)
    .filter((w) => w.length >= 3 && w.length <= 7)
    .map((w) => w.toUpperCase());
  const defaultWords = ['CRAFT', 'AUDIO', 'PIXEL', 'LIGHT', 'ORBIT'];
  const words = Array.from(new Set([...baseWords, ...defaultWords])).slice(0, 5);

  return {
    title: toTitleCase(prompt),
    archetype,
    primaryColor: pal.accent,
    accentColor: pal.secondary,
    bgColor: archetype === 'glyph-grid' ? '#F8FAFC' : archetype === 'lane-racer' ? '#111827' : '#0F172A',
    speedScale: difficulty === 'easy' ? 0.85 : difficulty === 'hard' ? 1.25 : 1,
    difficulty,
    seed: fnv1a32(prompt.trim().toLowerCase() || 'karsa-game'),
    words,
  };
}

export function generateLocalResearchSpec(prompt: string): ResearchSpec {
  const title = toTitleCase(prompt);
  const kws = extractKeywords(prompt, 5);
  const focus = kws.length ? kws.join(', ') : 'core design and implementation';
  return {
    query: prompt.trim(),
    summary: `Offline structured brief for "${title}". Organized around ${focus} with practical next steps and lightweight mobile considerations.`,
    sections: [
      {
        heading: 'Core Goals',
        bullets: [
          `Clarify the primary outcome for ${kws[0] || 'this project'} before adding secondary features.`,
          'Keep screens uncluttered so first-time visitors grasp the value within 3 seconds.',
          'Validate mobile legibility and thumb reach on entry-level Android screens.',
        ],
      },
      {
        heading: 'Architecture & Performance',
        bullets: [
          'Prefer compact inline assets, cached fonts, and offline-first storage.',
          'Cap visual animations to compositor transforms and opacity to stay smooth at low memory.',
          'Separate pure logic from UI state for instant updates and easier maintenance.',
        ],
      },
      {
        heading: 'Export & Distribution',
        bullets: [
          'Bundle outputs as standalone HTML, SVG, WAV, or WebM files with zero external lock-in.',
          'Keep project backups synced to Cloud SQL or Google Drive when connectivity returns.',
        ],
      },
    ],
    sources: [
      { title: 'Local Offline Knowledge Brief', url: '#local-brief' },
    ],
  };
}

export function createLocalProject(prompt: string, kind: ProjectKind): StudioProject {
  const now = Date.now();
  const localId = `karsa_${now}_${Math.random().toString(36).slice(2, 7)}`;
  const cleanPrompt = prompt.trim();
  const title = toTitleCase(cleanPrompt);

  let payload: StudioProject['payload'];
  let summary = '';

  switch (kind) {
    case 'web':
      payload = generateLocalWebSpec(cleanPrompt);
      summary = payload.summary;
      break;
    case 'svg':
      payload = generateLocalSvgSpec(cleanPrompt);
      summary = `${payload.layers.length}-layer editable vector (${payload.aspectRatio}).`;
      break;
    case '3d':
      payload = generateLocal3DSpec(cleanPrompt);
      summary = `Interactive 3D ${payload.preset} scene with studio lighting.`;
      break;
    case 'video':
      payload = generateLocalVideoSpec(cleanPrompt);
      summary = `${payload.durationSec}s ${payload.aspectRatio} ${payload.style} motion export.`;
      break;
    case 'audio':
      payload = generateLocalAudioSpec(cleanPrompt);
      summary = `${payload.genre} loop at ${payload.bpm} BPM with WAV export.`;
      break;
    case 'game':
      payload = generateLocalGameSpec(cleanPrompt);
      summary = `Playable ${payload.archetype} game ready to export as HTML.`;
      break;
    case 'research':
      payload = generateLocalResearchSpec(cleanPrompt);
      summary = payload.summary;
      break;
  }

  return {
    localId,
    title,
    kind,
    prompt: cleanPrompt,
    summary,
    engine: 'local',
    payload,
    createdAt: now,
    updatedAt: now,
  };
}

export function buildWebsiteHtml(spec: WebSpec): string {
  const esc = escapeXml;

  const featuresHtml = spec.features
    .map(
      (f, i) => `
      <article class="feature">
        <span class="num">0${i + 1}.</span>
        <h3>${esc(f.title)}</h3>
        <p>${esc(f.description)}</p>
      </article>`,
    )
    .join('\n');

  const highlightsHtml = spec.highlights
    .map(
      (h) => `
      <div class="stat">
        <div class="stat-val">${esc(h.value)}</div>
        <div class="stat-lbl">${esc(h.label)}</div>
      </div>`,
    )
    .join('\n');

  const audioWidget = spec.includeAudioWidget
    ? `<button type="button" class="btn-ghost" id="toneBtn">Preview Sound</button>
    <script>
      document.getElementById('toneBtn').addEventListener('click', function () {
        var ctx = new (window.AudioContext || window.webkitAudioContext)();
        [261.6, 329.6, 392.0, 523.2].forEach(function (freq, idx) {
          var osc = ctx.createOscillator();
          var gain = ctx.createGain();
          osc.type = 'sine';
          osc.frequency.value = freq;
          gain.gain.setValueAtTime(0.06, ctx.currentTime + idx * 0.14);
          gain.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + idx * 0.14 + 0.4);
          osc.connect(gain); gain.connect(ctx.destination);
          osc.start(ctx.currentTime + idx * 0.14);
          osc.stop(ctx.currentTime + idx * 0.14 + 0.42);
        });
      });
    </script>`
    : '';

  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width,initial-scale=1" />
  <title>${esc(spec.title)}</title>
  <style>
    :root {
      --bg: ${esc(spec.bgHex)};
      --surface: ${esc(spec.surfaceHex)};
      --text: ${esc(spec.textHex)};
      --muted: ${esc(spec.mutedHex)};
      --accent: ${esc(spec.accentHex)};
    }
    * { box-sizing: border-box; }
    body { margin: 0; font-family: system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif; background: var(--bg); color: var(--text); line-height: 1.6; }
    .wrap { max-width: 1040px; margin: 0 auto; padding: 0 20px; }
    header { display: flex; align-items: center; justify-content: space-between; padding: 20px 0; border-bottom: 1px solid rgba(127,127,127,0.18); }
    .brand { font-weight: 700; font-size: 1.05rem; letter-spacing: -0.02em; }
    nav { display: flex; gap: 20px; font-size: 0.9rem; color: var(--muted); }
    nav a { color: inherit; text-decoration: none; }
    .hero { display: grid; grid-template-columns: 1.2fr 0.8fr; gap: 36px; align-items: center; padding: 52px 0 44px; }
    .hero-art { display: flex; justify-content: flex-end; }
    .hero-art svg { width: 100%; max-width: 300px; height: auto; border-radius: 18px; }
    @media (max-width: 720px) { .hero { grid-template-columns: 1fr; padding: 40px 0 32px; } .hero-art { justify-content: flex-start; } .hero-art svg { max-width: 240px; } }
    h1 { font-size: clamp(2.1rem, 4.6vw, 3.35rem); line-height: 1.06; letter-spacing: -0.03em; margin: 0 0 16px; max-width: 14ch; text-wrap: balance; }
    .tagline { font-size: 1.05rem; color: var(--muted); max-width: 46ch; margin: 0 0 26px; }
    .actions { display: flex; flex-wrap: wrap; gap: 12px; }
    .btn { display: inline-flex; align-items: center; min-height: 44px; padding: 0 22px; border-radius: 10px; background: var(--accent); color: #fff; font-weight: 600; font-size: 0.95rem; text-decoration: none; border: none; cursor: pointer; }
    .btn-ghost { display: inline-flex; align-items: center; min-height: 44px; padding: 0 18px; border-radius: 10px; background: transparent; color: var(--text); font-weight: 500; font-size: 0.95rem; border: 1px solid rgba(127,127,127,0.28); cursor: pointer; }
    .stats { display: grid; grid-template-columns: repeat(auto-fit, minmax(160px, 1fr)); gap: 16px; padding: 28px 0; border-top: 1px solid rgba(127,127,127,0.18); border-bottom: 1px solid rgba(127,127,127,0.18); }
    .stat-val { font-size: 1.4rem; font-weight: 700; font-variant-numeric: tabular-nums; }
    .stat-lbl { font-size: 0.82rem; color: var(--muted); }
    .features { display: grid; grid-template-columns: repeat(auto-fit, minmax(240px, 1fr)); gap: 24px; padding: 48px 0 64px; }
    .feature { background: var(--surface); border: 1px solid rgba(127,127,127,0.16); border-radius: 14px; padding: 22px; }
    .num { font-size: 0.8rem; color: var(--accent); font-weight: 600; font-variant-numeric: tabular-nums; }
    .feature h3 { margin: 8px 0 6px; font-size: 1.05rem; }
    .feature p { margin: 0; color: var(--muted); font-size: 0.94rem; }
    footer { padding: 28px 0 40px; border-top: 1px solid rgba(127,127,127,0.18); font-size: 0.85rem; color: var(--muted); display: flex; justify-content: space-between; flex-wrap: wrap; gap: 12px; }
    ${spec.customCss || ''}
  </style>
</head>
<body>
  <div class="wrap">
    <header>
      <div class="brand">${esc(spec.title)}</div>
      <nav><a href="#features">Highlights</a><a href="#contact">Contact</a></nav>
    </header>
    <main>
      <section class="hero">
        <div>
          <h1>${esc(spec.title)}</h1>
          <p class="tagline">${esc(spec.tagline)}</p>
          <div class="actions">
            <a class="btn" href="#features">${esc(spec.ctaLabel)}</a>
            ${audioWidget}
          </div>
        </div>
        <div class="hero-art" aria-hidden="true">
          <svg viewBox="0 0 320 260" fill="none" xmlns="http://www.w3.org/2000/svg">
            <rect width="320" height="260" rx="22" fill="${esc(spec.surfaceHex)}" stroke="rgba(127,127,127,0.16)"/>
            <circle cx="195" cy="112" r="68" fill="${esc(spec.accentHex)}" opacity="0.14"/>
            <circle cx="195" cy="112" r="44" fill="${esc(spec.accentHex)}" opacity="0.9"/>
            <path d="M24 198Q98 148 176 186T300 174V236Q300 246 290 246H34Q24 246 24 236Z" fill="${esc(spec.textHex)}" opacity="0.12"/>
            <path d="M24 212Q114 176 208 206T300 198V236Q300 246 290 246H34Q24 246 24 236Z" fill="${esc(spec.textHex)}" opacity="0.86"/>
            <rect x="44" y="42" width="64" height="10" rx="5" fill="${esc(spec.textHex)}" opacity="0.18"/>
            <rect x="44" y="62" width="40" height="8" rx="4" fill="${esc(spec.accentHex)}" opacity="0.55"/>
          </svg>
        </div>
      </section>
      <section class="stats">${highlightsHtml}</section>
      <section class="features" id="features">${featuresHtml}</section>
    </main>
    <footer id="contact">
      <span>${esc(spec.title)}</span>
      <span>Built with Karsa Studio</span>
    </footer>
  </div>
</body>
</html>`;
}

export function buildStandaloneGameHtml(spec: GameSpec): string {
  const esc = escapeXml;
  const safeJson = JSON.stringify(spec).replace(/</g, '\\u003c');
  const hint = spec.archetype === 'sky-hopper'
    ? 'Space / Tap Jump · Esc Pause'
    : spec.archetype === 'lane-racer'
      ? 'Arrows / A-D Lane · Space Nitro'
      : spec.archetype === 'glyph-grid'
        ? 'Type the unscrambled word'
        : 'Arrows / A-D Move · Space Fire';

  if (spec.archetype === 'glyph-grid') {
    return `<!doctype html><html lang="en"><head><meta charset="utf-8"/><meta name="viewport" content="width=device-width,initial-scale=1"/>
<title>${esc(spec.title)}</title>
<style>body{margin:0;min-height:100vh;display:flex;align-items:center;justify-content:center;background:#F8FAFC;color:#0F172A;font-family:system-ui,sans-serif;padding:20px}
.card{width:100%;max-width:440px;background:#fff;border:1px solid #E2E8F0;border-radius:16px;padding:24px;text-align:center;box-shadow:0 8px 24px rgba(15,23,42,.06)}
.tiles{display:flex;gap:8px;justify-content:center;flex-wrap:wrap;margin:18px 0}.tile{width:46px;height:46px;border-radius:10px;border:1px solid #CBD5E1;display:flex;align-items:center;justify-content:center;font-weight:700;font-size:1.25rem}
form{display:flex;gap:8px}input{flex:1;min-height:44px;border-radius:10px;border:1px solid #CBD5E1;padding:0 12px;font-size:1rem;text-transform:uppercase}
button{min-height:44px;padding:0 18px;border-radius:10px;border:none;background:${esc(spec.primaryColor)};color:#fff;font-weight:600;cursor:pointer}</style></head>
<body><div class="card"><h1 style="margin:0 0 6px;font-size:1.4rem">${esc(spec.title)}</h1><div id="meta" style="font-size:.85rem;color:#64748B"></div>
<div class="tiles" id="tiles"></div><form id="f"><input id="in" autocomplete="off" placeholder="Unscramble"/><button type="submit">Check</button></form>
<p id="msg" style="min-height:1.2rem;font-size:.9rem;font-weight:600;color:${esc(spec.primaryColor)}"></p></div>
<script>const S=${safeJson};const W=(S.words&&S.words.length?S.words:['CRAFT','AUDIO','ORBIT']);let i=0,sc=0;
function draw(){const w=W[i%W.length];document.getElementById('meta').textContent='Word '+((i%W.length)+1)+'/'+W.length+' · Score '+sc;
document.getElementById('tiles').innerHTML=w.split('').reverse().map(c=>'<div class="tile">'+c+'</div>').join('');}
document.getElementById('f').onsubmit=e=>{e.preventDefault();const g=document.getElementById('in').value.trim().toUpperCase();
if(g===W[i%W.length]){sc+=20;i++;document.getElementById('msg').textContent='Correct!';document.getElementById('in').value='';draw();}
else document.getElementById('msg').textContent='Try again.';};draw();</script></body></html>`;
  }

  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width,initial-scale=1,user-scalable=no" />
<title>${esc(spec.title)}</title>
<style>
  html, body { margin: 0; height: 100%; background: ${esc(spec.bgColor)}; color: #f8fafc; font-family: system-ui, sans-serif; overflow: hidden; touch-action: manipulation; }
  canvas { display: block; width: 100vw; height: 100vh; }
  .hud { position: fixed; top: 14px; left: 16px; right: 16px; display: flex; justify-content: space-between; pointer-events: none; font-weight: 700; font-variant-numeric: tabular-nums; }
  .overlay { position: fixed; inset: 0; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 14px; background: rgba(15,23,42,0.86); text-align: center; padding: 20px; }
  button { min-height: 46px; padding: 0 28px; border-radius: 10px; border: none; background: ${esc(spec.primaryColor)}; color: #fff; font-weight: 700; font-size: 1rem; cursor: pointer; }
  .touch { position: fixed; bottom: 18px; left: 18px; right: 18px; display: flex; justify-content: space-between; gap: 10px; pointer-events: none; }
  .tbtn { pointer-events: auto; min-width: 68px; height: 58px; border-radius: 14px; background: rgba(255,255,255,0.16); color: #fff; font-size: 1.05rem; padding: 0 18px; }
</style>
</head>
<body>
<canvas id="c"></canvas>
<div class="hud"><span id="score">0</span><span id="hp">HP 3</span></div>
<div class="overlay" id="menu">
  <h1 style="margin:0;font-size:2rem">${esc(spec.title)}</h1>
  <p style="margin:0;opacity:0.75">${esc(hint)}</p>
  <button id="startBtn">Start</button>
</div>
<div class="touch" id="touchBar"></div>
<script>
const SPEC = ${safeJson};
const c = document.getElementById('c'), ctx = c.getContext('2d');
let W = 0, H = 0; function resize(){ W = c.width = innerWidth; H = c.height = innerHeight; } resize(); addEventListener('resize', resize);
let state='title', px=0, py=0, vy=0, lane=1, score=0, hp=3, last=0, fireCd=0, spawnT=0, hitstop=0, shake=0;
let seed=(SPEC.seed||133742)>>>0; const rnd=()=>{ seed^=seed<<13; seed^=seed>>>17; seed^=seed<<5; return ((seed>>>0)/4294967296); };
const keys=new Set(), bullets=[], foes=[], parts=[];
function sfx(f,d=0.07){try{const ac=new (window.AudioContext||window.webkitAudioContext)();const o=ac.createOscillator(),g=ac.createGain();o.type='triangle';o.frequency.value=f;g.gain.setValueAtTime(0.06,ac.currentTime);g.gain.exponentialRampToValueAtTime(0.001,ac.currentTime+d);o.connect(g);g.connect(ac.destination);o.start();o.stop(ac.currentTime+d+0.02);}catch{}}
function burst(x,y,col){for(let i=0;i<10&&parts.length<120;i++){const a=rnd()*Math.PI*2,s=70+rnd()*140;parts.push({x,y,vx:Math.cos(a)*s,vy:Math.sin(a)*s,l:0.35,c:col});}}
function start(){ state='playing'; score=0; hp=3; lane=1; px=SPEC.archetype==='sky-hopper'?Math.min(180,W*0.24):W/2; py=H-90; vy=0; bullets.length=0; foes.length=0; parts.length=0; document.getElementById('menu').style.display='none'; }
document.getElementById('startBtn').onclick = start;
addEventListener('keydown', e=>{ if(e.code==='Escape'||e.code==='KeyP'){ if(state==='playing'){state='paused';document.getElementById('menu').style.display='flex';document.getElementById('startBtn').textContent='Resume';}else if(state==='paused'){state='playing';document.getElementById('menu').style.display='none';} return;}
  if(state==='playing'&&SPEC.archetype==='lane-racer'&&!e.repeat){ if(e.code==='ArrowLeft'||e.code==='KeyA') lane=Math.max(0,lane-1); if(e.code==='ArrowRight'||e.code==='KeyD') lane=Math.min(2,lane+1); }
  keys.add(e.code); if(state!=='playing' && (e.code==='Enter'||e.code==='Space')) start(); });
addEventListener('keyup', e=>keys.delete(e.code)); addEventListener('blur', ()=>keys.clear());
const tb=document.getElementById('touchBar');
if(SPEC.archetype==='sky-hopper'){ tb.innerHTML='<button class="tbtn" id="jumpB" style="width:100%">JUMP</button>'; const b=document.getElementById('jumpB'); b.onpointerdown=e=>{e.preventDefault();keys.add('Space');}; b.onpointerup=()=>keys.delete('Space'); }
else if(SPEC.archetype==='lane-racer'){ tb.innerHTML='<button class="tbtn" id="lB">◀</button><button class="tbtn" id="rB">▶</button>'; document.getElementById('lB').onpointerdown=()=>lane=Math.max(0,lane-1); document.getElementById('rB').onpointerdown=()=>lane=Math.min(2,lane+1); }
else { tb.innerHTML='<button class="tbtn" id="lB">◀</button><button class="tbtn" id="fB">●</button><button class="tbtn" id="rB">▶</button>'; [['lB','ArrowLeft'],['rB','ArrowRight'],['fB','Space']].forEach(([id,k])=>{const b=document.getElementById(id);b.onpointerdown=e=>{e.preventDefault();keys.add(k);};b.onpointerup=()=>keys.delete(k);b.onpointerleave=()=>keys.delete(k);}); }
function loop(ts){
  const dt = Math.min((ts-last)/1000||0, 0.05); last=ts;
  ctx.save(); if(shake>0){ const m=shake*shake*8; ctx.translate((rnd()-0.5)*m,(rnd()-0.5)*m); shake=Math.max(0,shake-dt*2.4); }
  ctx.fillStyle = SPEC.bgColor; ctx.fillRect(0,0,W,H);
  if(state==='playing'){
    if(hitstop>0){ hitstop-=dt; } else if(SPEC.archetype==='sky-hopper'){
      if(keys.has('Space') && py>=H-92){ vy=-560; sfx(440); }
      vy+=1280*dt; py=Math.min(H-90, py+vy*dt);
      spawnT-=dt; if(spawnT<=0){ foes.push({x:W+24,y:rnd()<0.3?H-148:H-88,vx:-(250+score*1.1)*SPEC.speedScale,vy:0}); spawnT=Math.max(0.65,1.35-score*0.002); }
      for(let i=foes.length-1;i>=0;i--){ const f=foes[i]; f.x+=f.vx*dt; if(f.x<-30){ foes.splice(i,1); score+=15; continue; }
        if(Math.hypot(f.x-px,f.y-py)<26){ foes.splice(i,1); hp--; shake=0.7; burst(px,py,'#ef4444'); sfx(120,0.16); if(hp<=0){state='over';document.getElementById('menu').style.display='flex';document.getElementById('startBtn').textContent='Play Again';} } }
    } else if(SPEC.archetype==='lane-racer'){
      const rw=Math.min(360,W*0.76), rx=(W-rw)/2, lw=rw/3;
      const targetX=rx+lw*lane+lw/2; px+=(targetX-px)*Math.min(1,dt*14);
      ctx.fillStyle='#1f2937'; ctx.fillRect(rx,0,rw,H);
      ctx.strokeStyle='rgba(255,255,255,0.28)'; ctx.setLineDash([18,18]);
      for(let l=1;l<3;l++){ ctx.beginPath(); ctx.moveTo(rx+lw*l,0); ctx.lineTo(rx+lw*l,H); ctx.stroke(); } ctx.setLineDash([]);
      spawnT-=dt; if(spawnT<=0){ const ln=Math.floor(rnd()*3); foes.push({x:rx+lw*ln+lw/2,y:-40,vx:0,vy:(220+score*1.1)*SPEC.speedScale}); spawnT=Math.max(0.42,0.95-score*0.002); }
      for(let i=foes.length-1;i>=0;i--){ const f=foes[i]; f.y+=f.vy*dt; if(f.y>H+40){ foes.splice(i,1); score+=15; continue; }
        if(Math.hypot(f.x-px,f.y-py)<32){ foes.splice(i,1); hp--; shake=0.8; burst(px,py,'#ef4444'); sfx(110,0.18); if(hp<=0){state='over';document.getElementById('menu').style.display='flex';document.getElementById('startBtn').textContent='Play Again';} } }
    } else {
      const dir = (keys.has('ArrowRight')||keys.has('KeyD')?1:0) - (keys.has('ArrowLeft')||keys.has('KeyA')?1:0);
      px = Math.max(24, Math.min(W-24, px + dir*360*SPEC.speedScale*dt));
      fireCd -= dt; if(keys.has('Space') && fireCd<=0){ bullets.push({x:px,y:py-18}); fireCd=0.17; sfx(520,0.04); }
      spawnT -= dt; if(spawnT<=0){ foes.push({x:30+rnd()*(W-60), y:-20, vx:(rnd()-0.5)*70, vy:(95+rnd()*85+score*0.6)*SPEC.speedScale}); spawnT=Math.max(0.35, 1.05-score*0.002); }
      for(let i=bullets.length-1;i>=0;i--){ bullets[i].y -= 560*dt; if(bullets[i].y<-10) bullets.splice(i,1); }
      for(let i=foes.length-1;i>=0;i--){ const f=foes[i]; f.y+=f.vy*dt; f.x=Math.max(20,Math.min(W-20,f.x+f.vx*dt));
        let hit=false; for(let j=bullets.length-1;j>=0;j--){ if(Math.hypot(bullets[j].x-f.x, bullets[j].y-f.y)<22){ bullets.splice(j,1); hit=true; score+=10; hitstop=0.02; burst(f.x,f.y,SPEC.accentColor); sfx(280,0.06); break; } }
        if(hit){ foes.splice(i,1); continue; }
        if(f.y > H-30 || Math.hypot(f.x-px, f.y-py)<26){ foes.splice(i,1); hp--; shake=0.75; burst(px,py,'#ef4444'); sfx(120,0.16); if(hp<=0){ state='over'; document.getElementById('menu').style.display='flex'; document.getElementById('startBtn').textContent='Play Again'; } } }
    }
    document.getElementById('score').textContent = String(score);
    document.getElementById('hp').textContent = 'HP ' + hp;
  }
  ctx.fillStyle = SPEC.primaryColor;
  if(SPEC.archetype==='sky-hopper'){ ctx.fillRect(px-14,py-16,28,32); }
  else if(SPEC.archetype==='lane-racer'){ ctx.fillRect(px-16,py-24,32,48); }
  else { ctx.beginPath(); ctx.moveTo(px,py-18); ctx.lineTo(px-16,py+16); ctx.lineTo(px+16,py+16); ctx.closePath(); ctx.fill(); }
  ctx.fillStyle = SPEC.accentColor; for(const b of bullets) ctx.fillRect(b.x-3,b.y-8,6,14);
  ctx.fillStyle = '#f97316'; for(const f of foes){ if(SPEC.archetype==='lane-racer') ctx.fillRect(f.x-16,f.y-24,32,48); else { ctx.beginPath(); ctx.arc(f.x,f.y,15,0,Math.PI*2); ctx.fill(); } }
  for(let i=parts.length-1;i>=0;i--){ const p=parts[i]; p.l-=dt; p.x+=p.vx*dt; p.y+=p.vy*dt; if(p.l<=0){parts.splice(i,1);continue;} ctx.globalAlpha=p.l*2.8; ctx.fillStyle=p.c; ctx.fillRect(p.x-2,p.y-2,4,4); } ctx.globalAlpha=1;
  ctx.restore(); requestAnimationFrame(loop);
}
requestAnimationFrame(loop);
</script>
</body>
</html>`;
}
