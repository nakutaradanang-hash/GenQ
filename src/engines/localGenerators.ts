import JSZip from 'jszip';
import {
  BODY_CONSTRUCTION_METHODS,
  COLOR_HARMONIES,
  DRAWING_TECHNIQUES,
  FACIAL_EXPRESSIONS,
  GAME_ENEMY_SHAPES,
  GAME_VISUAL_THEMES,
  HEAD_CONSTRUCTION_METHODS,
  HUMAN_HAIR_STYLES,
  HUMAN_OUTFIT_STYLES,
  HUMAN_POSES,
  HUMAN_PROPORTIONS,
  SVG_SCENE_MODES,
  WEB_LAYOUT_STYLES,
  type AudioGenre,
  type AudioSpec,
  type BodyConstructionMethod,
  type ColorHarmonyMode,
  type DrawingTechnique,
  type FacialExpression,
  type GameArchetype,
  type GameEnemyShape,
  type GameSpec,
  type GameVisualTheme,
  type HeadConstructionMethod,
  type HumanCharacterConfig,
  type ImageAspectRatio,
  type PerspectiveGridMode,
  type ProjectKind,
  type ResearchSpec,
  type Scene3DPreset,
  type Scene3DSpec,
  type StudioProject,
  type SvgCompositionScene,
  type SvgLayer,
  type SvgSpec,
  type VideoSpec,
  type WebLayoutStyle,
  type WebSpec,
} from '../types/studio';
import { generateDramaScriptAndBible, generateVideoShots } from './videoEngine';
import { createDeterministicStream, fnv1a32 } from './gameRules';
import { inferScene3DPreset, resolveLightingRig } from './scene3DEngine';
import {
  analyzePromptSemantics,
  defaultHumanConfig,
  extractKeywords,
  repairProjectPayload,
  type PromptDomain,
  type PromptSemantics,
} from './localAiMemory';
import { buildPixiSpritesheetManifest, buildProceduralSceneSvg, buildTechniqueDefs, generateOklchHarmony } from './loomisDrawingEngine';
import { getMusicalScaleForAudio } from './wavEncoder';

export { extractKeywords } from './localAiMemory';

export interface GenerateOptions {
  variant?: number;
  preferredScene?: SvgCompositionScene;
  preferredTechnique?: DrawingTechnique;
  preferredLayout?: WebLayoutStyle;
  preferredPreset?: Scene3DPreset;
}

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
  { name: 'Cobalt Paper', bg: '#FAFAFA', surface: '#FFFFFF', text: '#111827', muted: '#64748B', accent: '#1D4ED8', secondary: '#0EA5E9' },
  { name: 'Forest Slate', bg: '#F4F7F5', surface: '#FFFFFF', text: '#10241D', muted: '#4B6358', accent: '#0F766E', secondary: '#10B981' },
  { name: 'Roast Espresso', bg: '#F8F5F1', surface: '#FFFFFF', text: '#231A14', muted: '#6E5D52', accent: '#9A3412', secondary: '#D97706' },
  { name: 'Midnight Ink', bg: '#0F1419', surface: '#161E26', text: '#F3F4F6', muted: '#9CA3AF', accent: '#3B82F6', secondary: '#38BDF8' },
  { name: 'Crimson Editorial', bg: '#FAF9F8', surface: '#FFFFFF', text: '#18181B', muted: '#52525B', accent: '#B91C1C', secondary: '#EA580C' },
  { name: 'Indigo Cyber', bg: '#0B1020', surface: '#141B30', text: '#E2E8F0', muted: '#94A3B8', accent: '#7C3AED', secondary: '#22D3EE' },
  { name: 'Terracotta Sand', bg: '#FBF6F0', surface: '#FFFFFF', text: '#2B1D17', muted: '#7A6358', accent: '#C2410C', secondary: '#F59E0B' },
  { name: 'Sakura Dusk', bg: '#FDF4F7', surface: '#FFFFFF', text: '#2A1821', muted: '#7B5968', accent: '#BE185D', secondary: '#F472B6' },
  { name: 'Nordic Frost', bg: '#F1F5F9', surface: '#FFFFFF', text: '#0F172A', muted: '#475569', accent: '#0369A1', secondary: '#38BDF8' },
  { name: 'Emerald Studio', bg: '#F2FBF7', surface: '#FFFFFF', text: '#0D261C', muted: '#3F6556', accent: '#047857', secondary: '#34D399' },
  { name: 'Amber Noir', bg: '#14110F', surface: '#1F1A16', text: '#FAF5EF', muted: '#A89F95', accent: '#D97706', secondary: '#FBBF24' },
  { name: 'Botanical Sage', bg: '#F5F7F2', surface: '#FFFFFF', text: '#1F2A1F', muted: '#5A6958', accent: '#3F6212', secondary: '#84CC16' },
];

function pickPalette(sem: PromptSemantics, variant = 0): Palette {
  let idx = (sem.seed + variant * 3) % PALETTES.length;
  if (sem.domain === 'coffee') idx = (2 + (variant % 2 === 1 ? 4 : 0)) % PALETTES.length; // Roast Espresso / Terracotta
  else if (sem.domain === 'nature') idx = variant % 2 === 0 ? 1 : 11;
  else if (sem.domain === 'cyber') idx = variant % 2 === 0 ? 5 : 3;
  else if (sem.domain === 'ocean') idx = variant % 2 === 0 ? 8 : 0;
  else if (sem.domain === 'portfolio') idx = variant % 2 === 0 ? 4 : 0;
  else if (sem.domain === 'food') idx = variant % 2 === 0 ? 6 : 2;
  else if (sem.mood === 'dark') idx = variant % 2 === 0 ? 10 : 3;
  else if (sem.mood === 'playful') idx = variant % 2 === 0 ? 7 : 9;
  else if (sem.mood === 'warm') idx = variant % 2 === 0 ? 6 : 2;

  const base = { ...PALETTES[idx] };
  if (sem.colorHint) base.accent = sem.colorHint;
  if (sem.secondaryColorHint) base.secondary = sem.secondaryColorHint;
  return base;
}

function escapeXml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

const DOMAIN_COPY: Record<
  PromptDomain,
  { taglines: string[]; cta: string[]; features: Array<[string, string]>; stats: Array<[string, string]> }
> = {
  coffee: {
    taglines: [
      'Small-batch craft roasting, calm spaces, and slow pours crafted for every morning.',
      'Single-origin beans roasted weekly with balanced acidity and warm hospitality.',
    ],
    cta: ['Explore Menu', 'Order Fresh Beans'],
    features: [
      ['Origin Selection', 'Ethically sourced seasonal harvests from volcanic highlands and family farms.'],
      ['Precision Roast', 'Small-drum profiles tuned to highlight caramel, citrus, and toasted cacao notes.'],
      ['Calm Bar Experience', 'Warm timber seating, acoustic comfort, and unhurried manual pour-overs.'],
    ],
    stats: [['Roast Cadence', 'Weekly'], ['Single Origins', '8 Lots'], ['Extraction', '92°C']],
  },
  food: {
    taglines: [
      'Honest seasonal ingredients prepared daily with bold spice and modern restraint.',
      'Handmade plates, open-fire flavors, and warm table service from noon till late.',
    ],
    cta: ['View Menu', 'Reserve Table'],
    features: [
      ['Daily Market Sourcing', 'Produce, herbs, and coastal catch delivered fresh every dawn.'],
      ['Open Kitchen Craft', 'Balanced sauces, wood-charred aromatics, and zero shortcut bases.'],
      ['Express Takeaway', 'Heat-retaining eco packaging ready in under 15 minutes.'],
    ],
    stats: [['Fresh Prep', 'Daily'], ['Signature Plates', '18+'], ['Pickup', '15 min']],
  },
  cyber: {
    taglines: [
      'Precision-engineered systems built for low latency, high resilience, and bold interfaces.',
      'Next-generation digital infrastructure combining speed, clarity, and edge autonomy.',
    ],
    cta: ['Launch Console', 'Explore Specs'],
    features: [
      ['Edge-First Compute', 'Zero-bloat runtime engineered to respond smoothly on entry-level hardware.'],
      ['Deterministic Security', 'Isolated sandboxes, local-first storage, and strict schema validation.'],
      ['Modular API Layer', 'Plug-and-play pipelines ready for web, mobile, and embedded deployments.'],
    ],
    stats: [['Latency', '< 40 ms'], ['Uptime', '99.9%'], ['Footprint', 'Ultra-Lite']],
  },
  ocean: {
    taglines: [
      'Coastal journeys, sunlit horizons, and tranquil stays shaped by the tide.',
      'Discover calm coves, marine sanctuaries, and salt-air architecture.',
    ],
    cta: ['Plan Escape', 'Explore Coast'],
    features: [
      ['Tidal Routes', 'Curated morning swims, reef paddles, and golden-hour shoreline walks.'],
      ['Eco Stays', 'Cross-ventilated timber pavilions powered by solar arrays and rainwater.'],
      ['Local Guides', 'Small-group trips led by coastal conservationists and fishermen.'],
    ],
    stats: [['Visibility', '18 m'], ['Water Temp', '28°C'], ['Beach Access', 'Direct']],
  },
  nature: {
    taglines: [
      'Botanical clarity, restorative trails, and living designs rooted in the landscape.',
      'Grow calmer spaces through native plants, filtered light, and sustainable craft.',
    ],
    cta: ['Browse Field Guide', 'Start Growing'],
    features: [
      ['Native Species', 'Resilient flora adapted to tropical rain, dry seasons, and shaded courtyards.'],
      ['Soil & Water Care', 'Simple composting habits and drip watering schedules that save 40% water.'],
      ['Seasonal Calendar', 'Month-by-month planting, pruning, and harvest reminders offline.'],
    ],
    stats: [['Water Saved', '40%'], ['Plant Profiles', '120+'], ['Care Level', 'Beginner']],
  },
  portfolio: {
    taglines: [
      'Selected works, interactive studies, and editorial direction designed with quiet precision.',
      'Visual storytelling across identity, motion, product systems, and tactile craft.',
    ],
    cta: ['View Selected Work', 'Start a Project'],
    features: [
      ['Brand Systems', 'Crisp typographic hierarchies, adaptive palettes, and cohesive asset kits.'],
      ['Interactive Builds', 'Prototype-to-production websites, 3D scenes, and micro-interactions.'],
      ['Art Direction', 'Clear creative framing tailored for digital products and print editions.'],
    ],
    stats: [['Case Studies', '24'], ['Disciplines', '4 Core'], ['Availability', 'Open']],
  },
  shop: {
    taglines: [
      'Thoughtfully made essentials with effortless ordering, clear pricing, and fast delivery.',
      'Durable everyday goods crafted in limited runs with transparent materials.',
    ],
    cta: ['Browse Collection', 'Shop Essentials'],
    features: [
      ['Honest Materials', 'Heavyweight cotton, brushed steel, and vegetable-tanned finishes built to last.'],
      ['Simple Checkout', 'Clear sizing guides, zero hidden fees, and one-tap local pickup options.'],
      ['Lifetime Care', 'Repair instructions and spare parts included with every flagship piece.'],
    ],
    stats: [['Dispatch', '24 hrs'], ['Warranty', '2 Years'], ['Rating', '4.9/5']],
  },
  music: {
    taglines: [
      'Warm analog textures, spatial mixes, and independent releases engineered for late nights.',
      'Original loops, stems, and live sessions crafted for creators and attentive listeners.',
    ],
    cta: ['Listen Now', 'Explore Stems'],
    features: [
      ['Spatial Mixing', 'Balanced stereo and 5.1 surround masters tuned for headphones and studio monitors.'],
      ['Royalty-Free Packs', 'Clean BPM-labeled drums, pads, and harmonic beds ready to drop into projects.'],
      ['Offline Player', 'Instant playback with zero buffering even on limited mobile connections.'],
    ],
    stats: [['Format', '24-bit WAV'], ['Channels', '2.0 / 5.1'], ['Catalog', '140+']],
  },
  game: {
    taglines: [
      'Tight arcade loops, crisp silhouettes, and instant 60fps playability on any phone.',
      'Hand-tuned physics, responsive touch controls, and zero-bloat procedural worlds.',
    ],
    cta: ['Play Demo', 'See Features'],
    features: [
      ['Responsive Feel', 'Coyote time, input buffering, subtle hitstop, and crisp Web Audio effects.'],
      ['Low-RAM Engine', 'Fixed-capacity particle pools and dynamic scaling built for 2GB Android phones.'],
      ['Shareable Builds', 'Exports as one standalone HTML5 file with built-in touch buttons.'],
    ],
    stats: [['Frame Target', '60 fps'], ['Payload', '< 20 KB'], ['Touch Ready', 'Yes']],
  },
  human: {
    taglines: [
      'Character studies built from Loomis planes, Bridgman forms, and dynamic gesture lines.',
      'Structured anatomy references and pose turnarounds designed for artists and 3D builders.',
    ],
    cta: ['Open Character Rig', 'Inspect Anatomy'],
    features: [
      ['Loomis Head Planes', 'Cranial sphere, flattened sides, hairline/brow/nose/chin thirds, and jaw wedge.'],
      ['Dynamic Proportions', 'Switch instantly between Heroic 8-head, Realistic 7.5, Stylized 6, and Chibi 3.5.'],
      ['Turnaround Ready', 'Consistent lighting, construction guides, and GLB/OBJ/FBX export pipelines.'],
    ],
    stats: [['Head Ratios', '3.5–8x'], ['Poses', '5 Core'], ['Export', 'GLB / OBJ']],
  },
  architecture: {
    taglines: [
      'Timeless proportion, passive ventilation, and tactile local stone and timber craft.',
      'Calm residential and public pavilions shaped around sunlight, shadow, and breeze.',
    ],
    cta: ['View Blueprints', 'Book Consultation'],
    features: [
      ['Passive Climate', 'Deep eaves, shaded courtyards, and stack ventilation cut cooling demand.'],
      ['Structural Honesty', 'Exposed joinery, local masonry, and durable low-maintenance finishes.'],
      ['3D Previews', 'Interactive spatial walkthroughs ready for mobile review before groundbreaking.'],
    ],
    stats: [['Shading', 'Passive'], ['Materials', 'Local'], ['Scale', '1:50']],
  },
  vehicle: {
    taglines: [
      'Balanced chassis geometry, electric torque, and utilitarian detail built for real terrain.',
      'Modular mobility platforms uniting aerodynamic silhouettes and easy field service.',
    ],
    cta: ['Explore Specs', 'Configure Build'],
    features: [
      ['Modular Chassis', 'Quick-swap battery bays, suspension arms, and utility rack hardpoints.'],
      ['Terrain Optics', 'High-clearance stance paired with rugged wheel arches and LED visibility.'],
      ['Lightweight CAD', 'Exportable 3D models ready for prototyping and game engine integration.'],
    ],
    stats: [['Drivetrain', 'AWD'], ['Clearance', 'High'], ['Format', 'GLB / STL']],
  },
  health: {
    taglines: [
      'Practical daily movement, breathwork, and sustainable recovery built for busy schedules.',
      'Calm evidence-informed routines with clear cues and zero noisy dashboards.',
    ],
    cta: ['Start Routine', 'View Program'],
    features: [
      ['Guided Sessions', 'Short 10–25 minute flows paced for morning mobility or evening wind-down.'],
      ['Gentle Progression', 'Clear beginner, steady, and strength tracks without overwhelming charts.'],
      ['Offline Friendly', 'Save favorite routines locally so practice never waits on connectivity.'],
    ],
    stats: [['Session Len', '15 min'], ['Equipment', 'None'], ['Access', 'Offline']],
  },
  education: {
    taglines: [
      'Step-by-step mastery with visual breakdowns, short drills, and practical projects.',
      'Structured offline guides designed to help learners build real skills faster.',
    ],
    cta: ['Start Learning', 'View Curriculum'],
    features: [
      ['Visual First', 'Every core idea paired with clean diagrams, worked examples, and checklists.'],
      ['Bite-Sized Lessons', 'Focused 5-minute modules easy to absorb on mobile commutes.'],
      ['Self-Check Drills', 'Active recall prompts and mini-projects to lock in real retention.'],
    ],
    stats: [['Modules', '12 Core'], ['Pace', 'Self-led'], ['Mode', 'Offline']],
  },
  general: {
    taglines: [
      'A crisp, responsive digital experience crafted around clarity, speed, and focus.',
      'Minimalist mobile-first architecture with strong hierarchy and zero clutter.',
    ],
    cta: ['Get Started', 'Learn More'],
    features: [
      ['Focused Core Flow', 'Direct navigation and clear actions tuned for effortless reading on any screen.'],
      ['Offline Ready', 'Self-contained HTML and CSS with zero external script bottlenecks.'],
      ['Cohesive System', 'Balanced spacing, sharp contrast ratios, and an adaptable color palette.'],
    ],
    stats: [['Speed Target', '< 1s'], ['Bundle Size', '< 16 KB'], ['Layout', 'Responsive']],
  },
};

export function generateLocalWebSpec(prompt: string, opts?: GenerateOptions): WebSpec {
  const variant = opts?.variant ?? 0;
  const sem = analyzePromptSemantics(prompt, variant);
  const pal = pickPalette(sem, variant);
  const rng = createDeterministicStream(sem.seed);
  const pack = DOMAIN_COPY[sem.domain];
  const kwA = sem.keywords[0] || sem.domain;
  const kwB = sem.keywords[1] || 'craft';
  const baseHash = fnv1a32(sem.cleaned);
  const layoutStyle =
    opts?.preferredLayout && variant === 0
      ? opts.preferredLayout
      : WEB_LAYOUT_STYLES[(baseHash + variant) % WEB_LAYOUT_STYLES.length];

  const tagline = pack.taglines[variant % pack.taglines.length];
  const ctaLabel = pack.cta[variant % pack.cta.length];

  const features = pack.features.map(([fTitle, fDesc], i) =>
    i === 0 && kwA !== 'general'
      ? { title: `${fTitle} — ${kwA.charAt(0).toUpperCase() + kwA.slice(1)}`, description: fDesc }
      : { title: fTitle, description: fDesc },
  );

  return {
    title: sem.title,
    tagline,
    ctaLabel,
    accentHex: pal.accent,
    bgHex: pal.bg,
    surfaceHex: pal.surface,
    textHex: pal.text,
    mutedHex: pal.muted,
    summary: `${layoutStyle.toUpperCase()} layout · ${pal.name} palette focused on ${kwA} and ${kwB}.`,
    features,
    highlights: pack.stats.map(([label, value]) => ({ label, value })),
    includeAudioWidget: sem.domain === 'music' || sem.domain === 'game' || rng.next() > 0.4,
    includeMiniGame: sem.domain === 'game',
    layoutStyle,
    seed: sem.seed,
    variant,
  };
}

function inferSvgAspectRatio(prompt: string, scene: SvgCompositionScene): ImageAspectRatio {
  const p = prompt.toLowerCase();
  if (/9:16|story|reel|tiktok|vertical|phone wallpaper/.test(p)) return '9:16';
  if (/3:4|portrait|poster|cover|potret|figure/.test(p) || scene === 'loomis-figure') return '3:4';
  if (/1:1|square|logo|icon|avatar|emblem|badge|kotak/.test(p) || scene === 'emblem') return '1:1';
  if (/21:9|ultrawide|banner|header|spanduk/.test(p)) return '21:9';
  return '16:9';
}

export function generateLocalSvgSpec(prompt: string, opts?: GenerateOptions): SvgSpec {
  const variant = opts?.variant ?? 0;
  const sem = analyzePromptSemantics(prompt, variant);
  const pal = pickPalette(sem, variant);
  const rng = createDeterministicStream(sem.seed);

  const baseHash = fnv1a32(sem.cleaned);
  const p = sem.cleaned;
  let scene: SvgCompositionScene =
    sem.sceneHint ?? (variant === 0 ? opts?.preferredScene : undefined) ?? 'horizon';
  if (!sem.sceneHint && !(variant === 0 && opts?.preferredScene)) {
    if (sem.domain === 'cyber' || sem.domain === 'architecture') scene = variant % 2 === 0 ? 'cityscape' : 'wfc-city';
    else if (sem.domain === 'ocean') scene = variant % 2 === 0 ? 'ocean-sunset' : 'horizon';
    else if (sem.domain === 'nature') scene = variant % 2 === 0 ? 'lsystem-nature' : 'botanical';
    else if (sem.domain === 'human') scene = variant % 2 === 0 ? 'loomis-portrait' : 'loomis-figure';
    else if (sem.domain === 'portfolio' || sem.domain === 'music') scene = variant % 2 === 0 ? 'abstract-flow' : 'sdf-sculpture';
    else {
      scene = SVG_SCENE_MODES[(baseHash + variant) % SVG_SCENE_MODES.length];
    }
  } else if (variant > 0 && sem.isPortraitOrHuman) {
    const cycle: SvgCompositionScene[] = ['loomis-portrait', 'loomis-figure', 'sprite-sheet-8dir'];
    scene = cycle[variant % cycle.length];
  }

  let technique: DrawingTechnique =
    sem.techniqueHint ?? (variant === 0 ? opts?.preferredTechnique : undefined) ?? 'clean';
  if (!sem.techniqueHint && variant > 0) {
    technique = DRAWING_TECHNIQUES[(baseHash + variant) % DRAWING_TECHNIQUES.length];
  }

  const explicitHeadMethod: HeadConstructionMethod | undefined = /\basaro\b|planar\s*head|planes/.test(p)
    ? 'asaro'
    : /\breilly\b|rhythm\s*line/.test(p)
      ? 'reilly'
      : /bridgman[\s-]*wedge|wedge\s*head/.test(p)
        ? 'bridgman-wedge'
        : /\bhampton\b/.test(p) && !/gesture/.test(p)
          ? 'hampton'
          : /\bbox\s*method\b|head\s*box|kubus/.test(p)
            ? 'box'
            : /68|landmark/.test(p)
              ? 'landmarks-68'
              : /\bloomis\b/.test(p)
                ? 'loomis'
                : undefined;

  const explicitBodyMethod: BodyConstructionMethod | undefined = /robo[\s-]*bean/.test(p)
    ? 'robo-bean'
    : /vilppu/.test(p)
      ? 'vilppu-gesture'
      : /hampton[\s-]*gesture/.test(p)
        ? 'hampton-gesture'
        : /mannequin|manekin/.test(p)
          ? 'mannequin'
          : /\bik[\s-]*2d\b|inverse\s*kinematic/.test(p)
            ? 'ik-2d'
            : /muscle|origin[\s-]*insertion|otot/.test(p)
              ? 'muscle-origin'
              : /bridgman/.test(p)
                ? 'bridgman'
                : undefined;

  const perspectiveGrid: PerspectiveGridMode | undefined = /5[\s-]?point|fisheye|curvilinear/.test(p)
    ? '5-point'
    : /3[\s-]?point/.test(p)
      ? '3-point'
      : /2[\s-]?point/.test(p)
        ? '2-point'
        : /1[\s-]?point/.test(p)
          ? '1-point'
          : /isometric|iso\s*grid/.test(p)
            ? 'isometric'
            : undefined;

  const explicitExpression: FacialExpression | undefined = /smile|senyum|happy/.test(p)
    ? 'smile'
    : /serious|serius|stern/.test(p)
      ? 'serious'
      : /surprise|kaget|shock/.test(p)
        ? 'surprised'
        : /determined|tegas|heroic|fierce/.test(p)
          ? 'determined'
          : undefined;

  const explicitHarmony: ColorHarmonyMode | undefined = /split[\s-]*comp/.test(p)
    ? 'split-complementary'
    : /complementary|komplemen/.test(p)
      ? 'complementary'
      : /triadic|triad/.test(p)
        ? 'triadic'
        : /analogous|analog/.test(p)
          ? 'analogous'
          : undefined;

  // Deterministic anti-repetition rotation when regenerating the same prompt (variant > 0)
  const isCharacterScene = scene === 'loomis-portrait' || scene === 'loomis-figure' || scene === 'sprite-sheet-8dir';
  const headMethod: HeadConstructionMethod | undefined =
    explicitHeadMethod ?? (isCharacterScene && variant > 0 ? HEAD_CONSTRUCTION_METHODS[(baseHash + variant) % HEAD_CONSTRUCTION_METHODS.length] : undefined);
  const bodyMethod: BodyConstructionMethod | undefined =
    explicitBodyMethod ?? (isCharacterScene && variant > 0 ? BODY_CONSTRUCTION_METHODS[(baseHash + variant) % BODY_CONSTRUCTION_METHODS.length] : undefined);
  const expression: FacialExpression | undefined =
    explicitExpression ?? (isCharacterScene && variant > 0 ? FACIAL_EXPRESSIONS[(baseHash + variant) % FACIAL_EXPRESSIONS.length] : undefined);
  const harmony: ColorHarmonyMode | undefined =
    explicitHarmony ?? (variant > 0 ? COLOR_HARMONIES[(baseHash + variant) % COLOR_HARMONIES.length] : undefined);

  const showNotan = /\bnotan\b|5[\s-]?value|five[\s-]?value/.test(p) || undefined;
  const showCrossContour = /cross[\s-]*contour|wire\s*contour/.test(p) || undefined;
  const showAtmosphere = /atmospher|haze|kabut|aerial\s*perspective/.test(p) || undefined;
  const strandHair = /strand\s*hair|curly\s*hair|hair\s*flow|rambut/.test(p) || undefined;
  const explicitLight = /rim\s*light|backlit/.test(p) ? 135 : /side\s*light/.test(p) ? 270 : undefined;
  const lightAzimuthDeg = explicitLight ?? (variant > 0 ? (315 + variant * 47) % 360 : 315);
  const lightElevationDeg = /low[\s-]?key|noir|dramatic/.test(p) ? 18 : 38;

  const paletteColors = harmony ? generateOklchHarmony(pal.accent, harmony) : null;
  const accentColor = paletteColors ? paletteColors[0] : pal.accent;
  const secondaryColor = paletteColors ? paletteColors[1] : pal.secondary;

  const direction = /back\s*view|rear|belakang/.test(p)
    ? 'N'
    : /left\s*profile|kiri/.test(p)
      ? 'W'
      : /right\s*profile|kanan/.test(p)
        ? 'E'
        : /3\/4|three.?quarter|diagonal/.test(p)
          ? 'SE'
          : 'S';
  const perspective = /top[\s-]?down|bird|atas/.test(p)
    ? 'top-down'
    : /isometric|iso\b/.test(p)
      ? 'isometric'
      : /low[\s-]?angle|worm|hero shot|bawah/.test(p)
        ? 'low-angle'
        : /high[\s-]?angle|overhead/.test(p)
          ? 'high-angle'
          : 'eye-level';

  const showGuides = Boolean(
    sem.humanHints.showLoomisGuides ||
    scene === 'loomis-portrait' ||
    scene === 'loomis-figure' ||
    technique === 'blueprint' ||
    (headMethod && headMethod !== 'loomis') ||
    (bodyMethod && bodyMethod !== 'bridgman') ||
    perspectiveGrid,
  );

  const aspectRatio = scene === 'sprite-sheet-8dir' ? '16:9' : inferSvgAspectRatio(prompt, scene);
  const bgColor = technique === 'blueprint' ? '#0C2340' : pal.bg;
  const textColor = technique === 'blueprint' ? '#E0F2FE' : pal.text;
  const subtitle = sem.keywords.length ? `${sem.keywords.slice(0, 3).join(' · ')} · ${scene}` : `${scene} · ${technique}`;

  const layers: SvgLayer[] = [
    { id: 'layer-bg', name: 'Backdrop', visible: true, color: bgColor, accentColor: pal.surface, kind: 'background', opacity: 1 },
    { id: 'layer-grid', name: 'Draft Grid', visible: technique === 'blueprint' || showGuides, color: technique === 'blueprint' ? '#38BDF8' : pal.muted, kind: 'grid', opacity: technique === 'blueprint' ? 0.25 : 0.12 },
    { id: 'layer-sun', name: 'Primary Scene', visible: true, color: accentColor, accentColor: secondaryColor, kind: 'sun', opacity: 0.96 },
    { id: 'layer-horizon', name: 'Depth Tone', visible: true, color: textColor, accentColor: pal.muted, kind: 'horizon', opacity: 0.9 },
    { id: 'layer-shapes', name: 'Accent Marks', visible: true, color: secondaryColor, accentColor: accentColor, kind: 'shapes', opacity: 0.85 },
    { id: 'layer-type', name: 'Title Text', visible: true, color: textColor, accentColor: pal.muted, kind: 'typography', text: sem.title, opacity: 1 },
  ];

  return {
    aspectRatio,
    imageSize: '2K',
    title: sem.title,
    subtitle,
    bgColor,
    layers,
    scene,
    technique,
    showGuides,
    direction,
    perspective,
    headMethod,
    bodyMethod,
    perspectiveGrid,
    expression,
    harmony,
    lightAzimuthDeg,
    lightElevationDeg,
    showNotan,
    showCrossContour,
    showAtmosphere,
    strandHair,
    seed: sem.seed,
    variant,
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

export function buildLayeredSvgMarkup(spec: SvgSpec): string {
  const { w, h } = getAspectDimensions(spec.aspectRatio);
  const scene: SvgCompositionScene = spec.scene ?? 'horizon';
  const technique: DrawingTechnique = spec.technique ?? 'clean';
  const seed = spec.seed ?? fnv1a32(`${spec.title}:${scene}:${technique}`);
  const bgLayer = spec.layers.find((l) => l.kind === 'background');
  const sceneLayer = spec.layers.find((l) => l.kind === 'sun');
  const depthLayer = spec.layers.find((l) => l.kind === 'horizon');
  const typeLayer = spec.layers.find((l) => l.kind === 'typography');

  const drawCtx = {
    w,
    h,
    seed,
    scene,
    technique,
    showGuides: Boolean(spec.showGuides),
    direction: spec.direction ?? 'S',
    perspective: spec.perspective ?? 'eye-level',
    headMethod: spec.headMethod,
    bodyMethod: spec.bodyMethod,
    perspectiveGrid: spec.perspectiveGrid,
    expression: spec.expression,
    harmony: spec.harmony,
    lightAzimuthDeg: spec.lightAzimuthDeg,
    lightElevationDeg: spec.lightElevationDeg,
    showNotan: spec.showNotan,
    showCrossContour: spec.showCrossContour,
    showAtmosphere: spec.showAtmosphere,
    strandHair: spec.strandHair,
    primary: sceneLayer?.color || '#1D4ED8',
    secondary: sceneLayer?.accentColor || '#38BDF8',
    ink: depthLayer?.color || (technique === 'blueprint' ? '#E0F2FE' : '#111827'),
    muted: depthLayer?.accentColor || '#64748B',
    bg: technique === 'blueprint' ? '#0C2340' : bgLayer?.color || spec.bgColor || '#FAFAFA',
    surface: technique === 'blueprint' ? '#0F2E54' : bgLayer?.accentColor || '#FFFFFF',
  };

  const groups = spec.layers
    .filter((l) => l.visible)
    .map((layer) => {
      const safeName = escapeXml(layer.name);
      const safeId = escapeXml(layer.id);
      const op = Math.max(0, Math.min(1, layer.opacity)).toFixed(2);
      switch (layer.kind) {
        case 'background':
          return `<g id="${safeId}" data-layer="${safeName}" opacity="${op}">
  <rect width="${w}" height="${h}" fill="${technique === 'blueprint' ? '#0C2340' : 'url(#karsaSkyGrad)'}" />
  <rect x="${Math.round(w * 0.035)}" y="${Math.round(h * 0.045)}" width="${Math.round(w * 0.93)}" height="${Math.round(h * 0.91)}" rx="16" fill="none" stroke="${escapeXml(drawCtx.muted)}" stroke-opacity="0.16" />
</g>`;
        case 'grid': {
          const lines: string[] = [];
          const step = Math.round(Math.min(w, h) / 10);
          for (let x = step; x < w; x += step) lines.push(`<line x1="${x}" y1="0" x2="${x}" y2="${h}" stroke="${escapeXml(layer.color)}" stroke-width="1" />`);
          for (let y = step; y < h; y += step) lines.push(`<line x1="0" y1="${y}" x2="${w}" y2="${y}" stroke="${escapeXml(layer.color)}" stroke-width="1" />`);
          return `<g id="${safeId}" data-layer="${safeName}" opacity="${op}">${lines.join('')}</g>`;
        }
        case 'sun':
          return `<g id="${safeId}" data-layer="${safeName}" opacity="${op}">${buildProceduralSceneSvg(drawCtx)}</g>`;
        case 'horizon':
          // Extra corner registration ticks for editorial / Loomis / blueprint frames
          if (technique === 'blueprint' || spec.showGuides) {
            return `<g id="${safeId}" data-layer="${safeName}" opacity="0.55" stroke="${escapeXml(technique === 'blueprint' ? '#7DD3FC' : drawCtx.muted)}" stroke-width="1.5" fill="none">
  <path d="M22 46 V22 H46 M${w - 46} 22 H${w - 22} V46 M22 ${h - 46} V${h - 22} H46 M${w - 46} ${h - 22} H${w - 22} V${h - 46}" />
</g>`;
          }
          return `<g id="${safeId}" data-layer="${safeName}" opacity="${op}" />`;
        case 'shapes': {
          const pillW = Math.round(Math.min(w, h) * 0.16);
          const pillX = Math.round(w * (scene === 'sprite-sheet-8dir' ? 0.04 : 0.075));
          const pillY = Math.round(h > w || scene === 'sprite-sheet-8dir' ? h * 0.058 : h * 0.11);
          return `<g id="${safeId}" data-layer="${safeName}" opacity="${op}">
  <rect x="${pillX}" y="${pillY}" width="${pillW}" height="6" rx="3" fill="${escapeXml(layer.color)}" />
  <circle cx="${pillX + pillW + 14}" cy="${pillY + 3}" r="4" fill="${escapeXml(layer.accentColor || layer.color)}" />
</g>`;
        }
        case 'typography': {
          const rawTitle = (layer.text || spec.title).trim();
          const words = rawTitle.split(/\s+/).filter(Boolean);
          const isTall = h > w;
          const isSheet = scene === 'sprite-sheet-8dir';
          const wrapLen = isSheet ? 60 : isTall ? 24 : 14;
          const lines: string[] = [];
          for (const word of words) {
            const current = lines[lines.length - 1];
            if (!current || (current + ' ' + word).length > wrapLen) lines.push(word);
            else lines[lines.length - 1] = `${current} ${word}`;
          }
          const displayLines = lines.slice(0, isSheet ? 1 : isTall ? 2 : 3);
          const textX = Math.round(w * (isSheet ? 0.04 : 0.075));
          const titleSize = Math.round(Math.min(w, h) * (isSheet ? 0.056 : isTall ? 0.056 : displayLines.length > 2 ? 0.068 : 0.078));
          const lineHeight = Math.round(titleSize * 1.15);
          const startY = Math.round(isSheet ? h * 0.135 : isTall ? h * 0.115 : h * 0.28);
          const subSize = Math.round(Math.min(w, h) * (isSheet ? 0.022 : isTall ? 0.024 : 0.03));
          const tspans = displayLines
            .map((line, i) => `<tspan x="${textX}" dy="${i === 0 ? 0 : lineHeight}">${escapeXml(line)}</tspan>`)
            .join('');
          const subY = startY + (displayLines.length - 1) * lineHeight + Math.round(titleSize * (isSheet ? 0.65 : 0.72));
          return `<g id="${safeId}" data-layer="${safeName}" opacity="${op}">
  <text x="${textX}" y="${startY}" font-family="Plus Jakarta Sans, system-ui, sans-serif" font-size="${titleSize}" font-weight="700" fill="${escapeXml(typeLayer?.color || layer.color)}">${tspans}</text>
  <text x="${textX}" y="${subY}" font-family="Plus Jakarta Sans, system-ui, sans-serif" font-size="${subSize}" font-weight="500" fill="${escapeXml(layer.accentColor || layer.color)}" opacity="0.82">${escapeXml(spec.subtitle)}</text>
</g>`;
        }
        default:
          return '';
      }
    })
    .join('\n');

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" width="${w}" height="${h}" role="img" aria-label="${escapeXml(spec.title)}">
${buildTechniqueDefs(drawCtx)}
${groups}
</svg>`;
}

export function generateLocal3DSpec(prompt: string, opts?: GenerateOptions): Scene3DSpec {
  const variant = opts?.variant ?? 0;
  const sem = analyzePromptSemantics(prompt, variant);
  const pal = pickPalette(sem, variant);
  const p = sem.cleaned;
  const rng = createDeterministicStream(sem.seed);
  const inferred = inferScene3DPreset(prompt);
  const preset: Scene3DPreset =
    inferred === 'sculpture' && opts?.preferredPreset && variant === 0
      ? opts.preferredPreset
      : inferred;

  const lightingRig = /cyber|neon|night|synth|malam/.test(p)
    ? 'cyber'
    : /noir|dark|dramatic|monochrome/.test(p)
      ? 'noir'
      : /gold|sunset|warm|dawn|senja|emas/.test(p)
        ? 'golden'
        : preset === 'station' || preset === 'spire'
          ? 'noir'
          : preset === 'humanoid'
            ? (variant % 2 === 0 ? 'studio' : 'golden')
            : 'studio';
  const rig = resolveLightingRig(lightingRig, preset);
  const materialFinish = /chrome|metal|steel|gold|bronze|besi|logam|armor/.test(p)
    ? 'metal'
    : /ceramic|gloss|porcelain|glass|kaca|keramik/.test(p)
      ? 'ceramic'
      : /stone|clay|wood|matte|batu|kayu|loomis/.test(p)
        ? 'matte'
        : 'balanced';

  let human: HumanCharacterConfig | undefined;
  if (preset === 'humanoid') {
    const def = defaultHumanConfig();
    const h = sem.humanHints;
    human = {
      proportion: h.proportion ?? HUMAN_PROPORTIONS[(Math.floor(rng.next() * 3) + variant) % HUMAN_PROPORTIONS.length],
      pose: h.pose ?? HUMAN_POSES[(Math.floor(rng.next() * HUMAN_POSES.length) + variant) % HUMAN_POSES.length],
      build: h.build ?? def.build,
      hairStyle: h.hairStyle ?? HUMAN_HAIR_STYLES[(Math.floor(rng.next() * HUMAN_HAIR_STYLES.length) + variant) % HUMAN_HAIR_STYLES.length],
      outfitStyle: h.outfitStyle ?? HUMAN_OUTFIT_STYLES[(Math.floor(rng.next() * HUMAN_OUTFIT_STYLES.length) + variant) % HUMAN_OUTFIT_STYLES.length],
      skinColor: h.skinColor ?? ['#F3D2C1', '#D29B74', '#E6B89C', '#8D5B3E'][Math.floor(rng.next() * 4)],
      hairColor: h.hairColor ?? ['#18181B', '#5C3A21', '#D4A843', '#1E3A8A', '#7C2D12'][Math.floor(rng.next() * 5)],
      showLoomisGuides: h.showLoomisGuides ?? true,
    };
  }

  return {
    preset,
    title: sem.title,
    primaryColor: pal.accent,
    accentColor: pal.secondary,
    fogColor: rig.bgColor,
    lightWarmth: lightingRig === 'golden' ? 0.92 : lightingRig === 'noir' ? 0.25 : 0.65,
    autoRotate: true,
    explodeAmount: 0,
    lightingRig,
    materialFinish,
    wireframe: false,
    direction: 'S',
    perspective: preset === 'terrain' ? 'isometric' : 'eye-level',
    human,
    seed: sem.seed,
    variant,
  };
}

export function generateLocalVideoSpec(prompt: string, opts?: GenerateOptions): VideoSpec {
  const variant = opts?.variant ?? 0;
  const sem = analyzePromptSemantics(prompt, variant);
  const pal = pickPalette(sem, variant);
  const p = sem.cleaned;
  const baseHash = fnv1a32(sem.cleaned);
  const styles: VideoSpec['style'][] = ['kinetic', 'horizon', 'pulse', 'editorial'];
  const style: VideoSpec['style'] = /ocean|sea|horizon|calm|nature/.test(p)
    ? 'horizon'
    : /music|beat|pulse|dance|audio/.test(p)
      ? 'pulse'
      : /brand|editorial|story|news|cafe/.test(p)
        ? 'editorial'
        : styles[(baseHash + variant) % styles.length];
  const presetPool = ['docu_real', 'golden_hour', 'blockbuster', 'film_noir', 'moody_drama', 'watercolor'];
  const stylePreset = /noir|black and white|monochrome|classic/.test(p)
    ? 'film_noir'
    : /sunset|gold|warm|coffee|kopi|dawn/.test(p)
      ? 'golden_hour'
      : /epic|cinema|film|drama|launch/.test(p)
        ? 'blockbuster'
        : /paint|soft|dream|water/.test(p)
          ? 'watercolor'
          : presetPool[(baseHash + variant) % presetPool.length];
  const aspectRatio: '16:9' | '9:16' = /vertical|reel|tiktok|short|portrait|9:16/.test(p) ? '9:16' : '16:9';
  const isDrama = /\b(drama|minidrama|episode|dialogue|dialog|script|naskah|skrip|story|cerita)\b/.test(p);
  const durationSec = isDrama ? 12 : /multi|long|10s/.test(p) ? 10 : variant % 2 === 1 ? 8 : 6;
  const kws = sem.keywords.slice(0, 4);
  const drama = isDrama
    ? generateDramaScriptAndBible(prompt, sem.title, kws, durationSec, sem.seed, stylePreset)
    : null;

  return {
    title: sem.title,
    subtitle: drama ? drama.scriptSummary : kws.length ? kws.join(' · ') : 'Motion sequence',
    aspectRatio,
    style,
    primaryColor: pal.accent,
    accentColor: pal.secondary,
    bgColor: sem.mood === 'warm' ? '#1C1613' : sem.mood === 'futuristic' ? '#0B1020' : '#111827',
    durationSec,
    fps: 30,
    stylePreset,
    shots: drama ? drama.shots : generateVideoShots(kws, sem.title, durationSec),
    ...(drama ? { characters: drama.characters, episodeNumber: 1, scriptSummary: drama.scriptSummary } : {}),
    showSubtitles: true,
    captionPosition: 'bottom',
    audioBed: sem.mood === 'bold' ? 'pulse' : sem.mood === 'warm' ? 'warm' : 'ambient',
    brightness: 1,
    contrast: 1,
    saturation: 1,
    speed: 1,
    narrationEnabled: false,
    seed: sem.seed,
    variant,
  };
}

const AUDIO_GROOVES: Record<AudioGenre, number[][][]> = {
  lofi: [
    [
      [1, 0, 0, 0, 0, 0, 1, 0, 1, 0, 0, 0, 0, 0, 0, 0],
      [0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0, 0, 1, 0, 0, 1],
      [1, 0, 1, 0, 1, 0, 1, 0, 1, 0, 1, 0, 1, 1, 1, 0],
      [1, 0, 0, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0],
    ],
    [
      [1, 0, 0, 1, 0, 0, 0, 0, 1, 0, 1, 0, 0, 0, 0, 0],
      [0, 0, 0, 0, 1, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0],
      [0, 1, 1, 0, 1, 0, 1, 1, 0, 1, 1, 0, 1, 0, 1, 0],
      [1, 0, 0, 0, 1, 0, 0, 0, 0, 0, 1, 0, 0, 1, 0, 0],
    ],
  ],
  ambient: [
    [
      [1, 0, 0, 0, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0, 0],
      [0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0, 0, 1, 0, 0, 0],
      [1, 0, 0, 1, 0, 0, 1, 0, 0, 0, 1, 0, 0, 1, 0, 0],
      [1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0],
    ],
    [
      [1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1, 0, 0, 0],
      [0, 0, 1, 0, 0, 0, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0],
      [1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0],
      [0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0, 1, 0],
    ],
  ],
  chiptune: [
    [
      [1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 1, 0],
      [0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 1, 0, 1],
      [1, 0, 1, 1, 0, 1, 1, 0, 1, 0, 1, 1, 0, 1, 0, 1],
      [1, 0, 0, 1, 0, 0, 1, 0, 1, 0, 0, 1, 0, 1, 0, 0],
    ],
    [
      [1, 0, 1, 0, 1, 0, 0, 0, 1, 0, 1, 0, 1, 0, 0, 1],
      [0, 0, 0, 0, 1, 0, 1, 0, 0, 0, 0, 0, 1, 0, 1, 0],
      [1, 1, 0, 1, 1, 0, 1, 1, 1, 1, 0, 1, 1, 0, 1, 1],
      [1, 0, 0, 0, 1, 0, 1, 0, 0, 1, 0, 1, 1, 0, 1, 0],
    ],
  ],
  synthwave: [
    [
      [1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0],
      [0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0, 0, 1, 0, 1, 0],
      [1, 0, 1, 0, 1, 0, 1, 0, 1, 0, 1, 0, 1, 0, 1, 1],
      [1, 1, 0, 1, 1, 0, 1, 1, 1, 1, 0, 1, 0, 1, 1, 0],
    ],
  ],
  acoustic: [
    [
      [1, 0, 0, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 0, 0],
      [0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0, 0, 1, 0, 0, 0],
      [1, 0, 0, 1, 1, 0, 0, 1, 1, 0, 0, 1, 1, 0, 1, 0],
      [1, 0, 0, 0, 0, 0, 1, 0, 1, 0, 0, 1, 0, 0, 0, 0],
    ],
  ],
};

export function generateLocalAudioSpec(prompt: string, opts?: GenerateOptions): AudioSpec {
  const variant = opts?.variant ?? 0;
  const sem = analyzePromptSemantics(prompt, variant);
  const p = sem.cleaned;
  const rng = createDeterministicStream(sem.seed);
  let genre: AudioGenre = 'lofi';
  let bpm = 86;
  let rootNote = 60;
  if (/lofi|lo-fi|chillhop|chill\s*beat|study/.test(p)) { genre = 'lofi'; bpm = 76 + Math.floor(rng.next() * 16); rootNote = 57 + Math.floor(rng.next() * 8); }
  else if (/ambient|calm|sleep|medit|relax|tenang/.test(p)) { genre = 'ambient'; bpm = 64 + Math.floor(rng.next() * 14); rootNote = 55 + Math.floor(rng.next() * 7); }
  else if (/retro|8bit|chip|arcade|game|pixel/.test(p)) { genre = 'chiptune'; bpm = 122 + Math.floor(rng.next() * 18); rootNote = 60 + Math.floor(rng.next() * 8); }
  else if (/synth|neon|drive|night|wave|cyber/.test(p)) { genre = 'synthwave'; bpm = 104 + Math.floor(rng.next() * 18); rootNote = 53 + Math.floor(rng.next() * 8); }
  else if (/acoustic|guitar|folk|warm|coffee|kopi/.test(p)) { genre = 'acoustic'; bpm = 88 + Math.floor(rng.next() * 18); rootNote = 58 + Math.floor(rng.next() * 8); }
  else { bpm = 78 + Math.floor(rng.next() * 20); rootNote = 57 + Math.floor(rng.next() * 9); }

  const grooves = AUDIO_GROOVES[genre];
  const baseSteps = grooves[(Math.floor(rng.next() * grooves.length) + variant) % grooves.length];
  // Subtle seeded groove variation on hi-hat row so different prompts never produce identical loops
  const steps = baseSteps.map((row, rIdx) =>
    rIdx === 2 && variant > 0 ? row.map((v, sIdx) => (sIdx % 4 === 3 && rng.next() > 0.55 ? 1 - v : v)) : [...row],
  );
  const scaleInfo = getMusicalScaleForAudio(genre, sem.seed + variant * 13);
  const wavePool: Array<NonNullable<AudioSpec['waveform']>> =
    genre === 'chiptune' ? ['square', 'triangle', 'sawtooth']
      : genre === 'synthwave' ? ['sawtooth', 'square', 'triangle']
        : genre === 'ambient' ? ['sine', 'triangle']
          : ['triangle', 'sine', 'square'];
  const waveform = wavePool[(Math.floor(rng.next() * wavePool.length) + variant) % wavePool.length];
  const swing = genre === 'lofi' || genre === 'acoustic' ? Number((0.08 + rng.next() * 0.14).toFixed(2)) : 0;

  return {
    title: sem.title,
    genre,
    bpm,
    rootNote,
    steps,
    durationBars: variant % 2 === 1 ? 4 : 2,
    ttsScript: `Previewing ${sem.title}. ${/^[aeiou]/i.test(genre) ? 'An' : 'A'} ${genre} groove in ${scaleInfo.name} paced at ${bpm} beats per minute.`,
    scaleName: scaleInfo.name,
    waveform,
    swing,
    seed: sem.seed,
    variant,
  };
}

const DOMAIN_WORDS: Partial<Record<PromptDomain, string[]>> = {
  ocean: ['OCEAN', 'CORAL', 'LIGHT', 'DRIFT', 'SHORE'],
  cyber: ['CYBER', 'PULSE', 'LASER', 'PROXY', 'ORBIT'],
  nature: ['FLORA', 'CEDAR', 'GROVE', 'MOSSY', 'RIVER'],
  coffee: ['ROAST', 'AROMA', 'CREMA', 'BEANS', 'BLEND'],
  music: ['CHORD', 'TEMPO', 'AUDIO', 'SYNTH', 'VINYL'],
  human: ['SKETCH', 'LOOMIS', 'FRAME', 'POSES', 'LINES'],
};

export function generateLocalGameSpec(prompt: string, opts?: GenerateOptions): GameSpec {
  const variant = opts?.variant ?? 0;
  const sem = analyzePromptSemantics(prompt, variant);
  const p = sem.cleaned;
  const pal = pickPalette(sem, variant);
  const rng = createDeterministicStream(sem.seed);
  let archetype: GameArchetype = 'orbit-defender';
  if (/race|car|drift|road|highway|drive|speed|balap|mobil|jalan/.test(p)) archetype = 'lane-racer';
  else if (/jump|hop|run|platform|lompat|lari|sky/.test(p)) archetype = 'sky-hopper';
  else if (/word|puzzle|glyph[\s-]?grid|kata|teka|memory|match|senior/.test(p)) archetype = 'glyph-grid';

  const difficulty = /easy|mudah|relax|casual|santai/.test(p)
    ? 'easy'
    : /hard|extreme|sulit|pro|boss/.test(p)
      ? 'hard'
      : 'normal';

  const visualTheme: GameVisualTheme = /cyber|neon|grid|synth/.test(p)
    ? 'grid'
    : /mountain|peak|forest|sky|nature/.test(p)
      ? 'peaks'
      : /sunset|dusk|warm|desert/.test(p)
        ? 'dusk'
        : GAME_VISUAL_THEMES[(Math.floor(rng.next() * GAME_VISUAL_THEMES.length) + variant) % GAME_VISUAL_THEMES.length];
  const enemyShape: GameEnemyShape = GAME_ENEMY_SHAPES[(Math.floor(rng.next() * GAME_ENEMY_SHAPES.length) + variant) % GAME_ENEMY_SHAPES.length];
  const themeBg: Record<GameVisualTheme, string> = {
    nebula: '#0B1120',
    peaks: '#0F172A',
    grid: '#111827',
    dusk: '#1E1426',
  };

  const baseWords = sem.keywords
    .filter((w) => w.length >= 3 && w.length <= 7)
    .map((w) => w.toUpperCase());
  const defaultWords = DOMAIN_WORDS[sem.domain] ?? ['CRAFT', 'AUDIO', 'PIXEL', 'LIGHT', 'ORBIT'];
  const words = Array.from(new Set([...baseWords, ...defaultWords])).slice(0, 5);

  return {
    title: sem.title,
    archetype,
    primaryColor: pal.accent,
    accentColor: pal.secondary,
    bgColor: archetype === 'glyph-grid' ? '#F8FAFC' : themeBg[visualTheme],
    speedScale: difficulty === 'easy' ? 0.85 : difficulty === 'hard' ? 1.25 : 1,
    difficulty,
    visualTheme,
    enemyShape,
    seed: sem.seed,
    variant,
    words,
  };
}

export function generateLocalResearchSpec(prompt: string, opts?: GenerateOptions): ResearchSpec {
  const variant = opts?.variant ?? 0;
  const sem = analyzePromptSemantics(prompt, variant);
  const focus = sem.keywords.length ? sem.keywords.join(', ') : sem.domain;
  const isId = sem.language === 'id';

  const domainTips: Record<PromptDomain, string[]> = {
    human: isId
      ? ['Gunakan bola kranium Loomis, sisi datar pelipis, dan garis sepertiga (hairline/alis/hidung/dagu).', 'Gabungkan blok rusuk & panggul Bridgman serta line of action Proko untuk pose hidup.', 'Sediakan toggle panduan anatomi agar mudah ditinjau sebagai referensi 2D/3D.']
      : ['Construct the head with a Loomis cranial ball, flattened side planes, and thirds (hairline/brow/nose/chin).', 'Pair Bridgman ribcage/pelvis wedges with a Proko line of action for expressive contrapposto.', 'Toggle construction guides cleanly when exporting GLB/OBJ/SVG turnaround sheets.'],
    coffee: isId
      ? ['Soroti asal biji kopi, profil sangrai, dan rasa utama dalam 3 kata singkat.', 'Tampilkan menu dan tombol pesan cepat agar mudah dijangkau ibu jari di layar HP.']
      : ['Lead with bean origin, roast profile, and tasting notes in concise scannable rows.', 'Keep the menu and quick-order action reachable within one thumb sweep on mobile.'],
    cyber: isId
      ? ['Kunci anggaran RAM dan ukuran bundel sejak awal agar tetap lancar di perangkat RAM 2GB.', 'Validasi skema masukan dan gunakan eksekusi Worker untuk proses berat.']
      : ['Budget RAM and bundle size early so interfaces stay fluid on 2GB entry-level phones.', 'Validate every payload schema and push heavy computation off the main thread.'],
    ocean: isId
      ? ['Gunakan gradasi cakrawala lembut, kontras teks tajam, dan informasi waktu pasang/cuaca ringkas.']
      : ['Pair layered horizon lighting with high-contrast copy and concise coastal itinerary details.'],
    nature: isId
      ? ['Fokus pada tanaman lokal tahan cuaca dan panduan perawatan sederhana per musim.']
      : ['Prioritize native resilient species with clear seasonal watering and sunlight schedules.'],
    game: isId
      ? ['Terapkan delta-time clamp, coyote time, input buffer, dan pool partikel nol-GC.', 'Gunakan tombol sentuh >=48px di bawah kanvas agar tidak menutupi area bermain.']
      : ['Ship clamped dt, coyote time, input buffering, and fixed-capacity zero-GC particle pools.', 'Place >=48px touch controls below the canvas to keep gameplay unobstructed.'],
    music: isId
      ? ['Pisahkan kanal Stereo 2.0 dan Surround 5.1 (FL, FR, FC, LFE <120Hz, BL, BR).']
      : ['Deliver balanced Stereo 2.0 alongside standards-compliant 5.1 WAV surround stems.'],
    portfolio: isId
      ? ['Tonjolkan 3–6 karya terkuat dengan konteks singkat, hasil terukur, dan navigasi tenang.']
      : ['Curate 3–6 strongest works with concise framing, outcomes, and generous negative space.'],
    shop: isId
      ? ['Jelas harga, bahan utama, dan alur pesan satu langkah tanpa pop-up mengganggu.']
      : ['Keep pricing, material honesty, and checkout flow transparent without distracting modals.'],
    architecture: isId
      ? ['Optimalkan pencahayaan silang, ventilasi pasif, dan perbandingan skala di model 3D.']
      : ['Maximize cross-ventilation, passive shading eaves, and mobile 3D massing reviews.'],
    vehicle: isId
      ? ['Rancang siluet modular, clearance jelas, dan ekspor GLB/STL siap cetak atau simulasi.']
      : ['Design modular chassis proportions with clean GLB/STL export geometry.'],
    health: isId
      ? ['Utamakan rutinitas singkat 15 menit yang mudah diikuti ulang secara offline.']
      : ['Keep routines digestible (10–25 min) with calm visual cues and offline bookmarking.'],
    education: isId
      ? ['Pecah topik kompleks ke diagram visual, latihan cepat, dan cek pemahaman mandiri.']
      : ['Break complex concepts into visual diagrams, short drills, and self-check examples.'],
    food: isId
      ? ['Tampilkan menu andalan, bahan segar harian, dan estimasi waktu siap saji.']
      : ['Highlight signature plates, daily sourcing, and realistic prep turnaround times.'],
    general: isId
      ? ['Tetapkan satu tujuan inti sebelum menambah fitur tambahan agar layar tetap bersih.']
      : ['Lock one clear primary goal before adding secondary features to keep interfaces uncluttered.'],
  };

  return {
    query: prompt.trim(),
    summary: isId
      ? `Ringkasan riset offline untuk "${sem.title}" berfokus pada ${focus} (domain: ${sem.domain}, nuansa: ${sem.mood}).`
      : `Offline structured brief for "${sem.title}" focused on ${focus} (domain: ${sem.domain}, mood: ${sem.mood}).`,
    sections: [
      {
        heading: isId ? 'Wawasan Inti Domain' : 'Domain-Specific Insights',
        bullets: domainTips[sem.domain],
      },
      {
        heading: isId ? 'Arah Teknis & Performa Mobile' : 'Technical & Mobile Direction',
        bullets: isId
          ? [
              `Prioritaskan keterbacaan di layar 360px dengan target sentuh >=44px untuk konteks ${sem.keywords[0] || sem.domain}.`,
              'Terapkan caching IndexedDB lokal, aset vektor ringan, dan mode self-repair otomatis.',
              'Batasi animasi hanya pada transform dan opacity agar mulus di Android RAM 2GB.',
            ]
          : [
              `Design for 360px screens first with >=44px touch targets tailored to ${sem.keywords[0] || sem.domain}.`,
              'Use offline-first IndexedDB persistence, crisp vector assets, and automatic self-repair checks.',
              'Restrict animations to transform/opacity for stable frame pacing on 2GB RAM Android devices.',
            ],
      },
      {
        heading: isId ? 'Ekspor & Langkah Berikutnya' : 'Export & Next Steps',
        bullets: isId
          ? [
              'Ekspor ke format terbuka (HTML/ZIP, SVG/PNG, GLB/GLTF/FBX/OBJ/STL, WAV 5.1, WebM/MP4).',
              'Uji variasi prompt baru atau simpan catatan pengetahuan khusus ke memori AI lokal.',
            ]
          : [
              'Export cleanly to open formats (HTML/ZIP, SVG/PNG, GLB/GLTF/FBX/OBJ/STL, 5.1 WAV, WebM/MP4).',
              'Iterate using the Variation shuffle button or teach custom rules to Local AI memory.',
            ],
      },
    ],
    sources: [{ title: isId ? 'Ringkasan Pengetahuan AI Lokal' : 'Local Offline Knowledge Brief', url: '#local-brief' }],
    seed: sem.seed,
    variant,
  };
}

export function createLocalProject(
  prompt: string,
  kind: ProjectKind,
  opts?: GenerateOptions,
): StudioProject {
  const now = Date.now();
  const localId = `karsa_${now}_${Math.random().toString(36).slice(2, 7)}`;
  const cleanPrompt = prompt.trim();
  const sem = analyzePromptSemantics(cleanPrompt, opts?.variant ?? 0);

  let rawPayload: StudioProject['payload'];
  let summary = '';

  switch (kind) {
    case 'web': {
      const p = generateLocalWebSpec(cleanPrompt, opts);
      rawPayload = p;
      summary = p.summary;
      break;
    }
    case 'svg': {
      const p = generateLocalSvgSpec(cleanPrompt, opts);
      rawPayload = p;
      summary = `${p.scene} (${p.technique}) · ${p.aspectRatio}.`;
      break;
    }
    case '3d': {
      const p = generateLocal3DSpec(cleanPrompt, opts);
      rawPayload = p;
      summary = p.preset === 'humanoid' && p.human
        ? `3D Loomis ${p.human.proportion} character (${p.human.pose}, ${p.human.outfitStyle}).`
        : `Interactive 3D ${p.preset} scene (${p.lightingRig || 'studio'}).`;
      break;
    }
    case 'video': {
      const p = generateLocalVideoSpec(cleanPrompt, opts);
      rawPayload = p;
      summary = `${p.durationSec}s ${p.aspectRatio} ${p.style} (${p.stylePreset}).`;
      break;
    }
    case 'audio': {
      const p = generateLocalAudioSpec(cleanPrompt, opts);
      rawPayload = p;
      summary = `${p.genre} groove at ${p.bpm} BPM (${p.durationBars} bars).`;
      break;
    }
    case 'game': {
      const p = generateLocalGameSpec(cleanPrompt, opts);
      rawPayload = p;
      summary = `Playable ${p.archetype} game (${p.difficulty || 'normal'}).`;
      break;
    }
    case 'research': {
      const p = generateLocalResearchSpec(cleanPrompt, opts);
      rawPayload = p;
      summary = p.summary;
      break;
    }
  }

  // Automatic self-repair validation before returning any generated artifact
  const repaired = repairProjectPayload(kind, rawPayload);

  return {
    localId,
    title: sem.title,
    kind,
    prompt: cleanPrompt,
    summary,
    engine: 'local',
    payload: repaired.payload,
    repairNotes: repaired.notes.length ? repaired.notes : undefined,
    createdAt: now,
    updatedAt: now,
  };
}

export function buildWebsiteHtml(spec: WebSpec): string {
  const esc = escapeXml;
  const layout: WebLayoutStyle = spec.layoutStyle ?? 'editorial';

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

  const heroArtSvg = layout === 'bento'
    ? `<svg viewBox="0 0 320 260" fill="none" xmlns="http://www.w3.org/2000/svg">
        <rect x="12" y="12" width="142" height="114" rx="18" fill="${esc(spec.accentHex)}" opacity="0.9"/>
        <rect x="166" y="12" width="142" height="72" rx="18" fill="${esc(spec.surfaceHex)}" stroke="rgba(127,127,127,0.2)"/>
        <rect x="166" y="96" width="142" height="152" rx="18" fill="${esc(spec.textHex)}" opacity="0.88"/>
        <rect x="12" y="138" width="142" height="110" rx="18" fill="${esc(spec.surfaceHex)}" stroke="rgba(127,127,127,0.2)"/>
        <circle cx="83" cy="193" r="28" fill="${esc(spec.accentHex)}" opacity="0.22"/>
        <circle cx="237" cy="172" r="32" fill="${esc(spec.accentHex)}" opacity="0.72"/>
      </svg>`
    : layout === 'showcase'
      ? `<svg viewBox="0 0 320 260" fill="none" xmlns="http://www.w3.org/2000/svg">
          <rect width="320" height="260" rx="22" fill="${esc(spec.textHex)}"/>
          <circle cx="215" cy="96" r="82" fill="${esc(spec.accentHex)}" opacity="0.34"/>
          <circle cx="152" cy="132" r="56" fill="${esc(spec.accentHex)}" opacity="0.92"/>
          <path d="M24 218H296" stroke="#fff" stroke-opacity="0.22" stroke-width="2"/>
          <rect x="34" y="34" width="90" height="10" rx="5" fill="#fff" opacity="0.75"/>
        </svg>`
      : `<svg viewBox="0 0 320 260" fill="none" xmlns="http://www.w3.org/2000/svg">
          <rect width="320" height="260" rx="22" fill="${esc(spec.surfaceHex)}" stroke="rgba(127,127,127,0.16)"/>
          <circle cx="195" cy="112" r="68" fill="${esc(spec.accentHex)}" opacity="0.14"/>
          <circle cx="195" cy="112" r="44" fill="${esc(spec.accentHex)}" opacity="0.9"/>
          <path d="M24 198Q98 148 176 186T300 174V236Q300 246 290 246H34Q24 246 24 236Z" fill="${esc(spec.textHex)}" opacity="0.12"/>
          <path d="M24 212Q114 176 208 206T300 198V236Q300 246 290 246H34Q24 246 24 236Z" fill="${esc(spec.textHex)}" opacity="0.86"/>
          <rect x="44" y="42" width="64" height="10" rx="5" fill="${esc(spec.textHex)}" opacity="0.18"/>
          <rect x="44" y="62" width="40" height="8" rx="4" fill="${esc(spec.accentHex)}" opacity="0.55"/>
        </svg>`;

  const layoutCss =
    layout === 'centered'
      ? `.hero { display: flex; flex-direction: column; align-items: center; text-align: center; gap: 28px; padding: 60px 0 44px; } h1 { max-width: 18ch; } .tagline { margin-inline: auto; } .actions { justify-content: center; } .hero-art { justify-content: center; }`
      : layout === 'split'
        ? `.hero { display: grid; grid-template-columns: 1fr 1fr; gap: 40px; align-items: center; padding: 54px 0 44px; } .hero-art { order: -1; justify-content: flex-start; }`
        : layout === 'bento'
          ? `.hero { display: grid; grid-template-columns: 1.15fr 0.85fr; gap: 36px; align-items: center; padding: 48px 0 38px; } .features { grid-template-columns: repeat(3, 1fr); } .feature:first-child { grid-column: span 2; background: var(--accent); color: #fff; } .feature:first-child p, .feature:first-child .num { color: rgba(255,255,255,0.86); }`
          : `.hero { display: grid; grid-template-columns: 1.2fr 0.8fr; gap: 36px; align-items: center; padding: 52px 0 44px; }`;

  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width,initial-scale=1" />
  <title>${esc(spec.title)}</title>
  <style>
    :root { --bg: ${esc(spec.bgHex)}; --surface: ${esc(spec.surfaceHex)}; --text: ${esc(spec.textHex)}; --muted: ${esc(spec.mutedHex)}; --accent: ${esc(spec.accentHex)}; }
    * { box-sizing: border-box; }
    body { margin: 0; font-family: system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif; background: var(--bg); color: var(--text); line-height: 1.6; }
    .wrap { max-width: 1040px; margin: 0 auto; padding: 0 20px; }
    header { display: flex; align-items: center; justify-content: space-between; padding: 20px 0; border-bottom: 1px solid rgba(127,127,127,0.18); }
    .brand { font-weight: 700; font-size: 1.05rem; letter-spacing: -0.02em; }
    nav { display: flex; gap: 20px; font-size: 0.9rem; color: var(--muted); }
    nav a { color: inherit; text-decoration: none; }
    ${layoutCss}
    .hero-art { display: flex; justify-content: flex-end; }
    .hero-art svg { width: 100%; max-width: 310px; height: auto; border-radius: 18px; }
    @media (max-width: 720px) { .hero, .features { display: grid !important; grid-template-columns: 1fr !important; text-align: left !important; } .feature:first-child { grid-column: auto !important; } .hero-art { order: 0; justify-content: flex-start; } .hero-art svg { max-width: 240px; } }
    h1 { font-size: clamp(2.1rem, 4.6vw, 3.35rem); line-height: 1.06; letter-spacing: -0.03em; margin: 0 0 16px; max-width: 14ch; text-wrap: balance; }
    .tagline { font-size: 1.05rem; color: var(--muted); max-width: 46ch; margin: 0 0 26px; }
    .actions { display: flex; flex-wrap: wrap; gap: 12px; }
    .btn { display: inline-flex; align-items: center; min-height: 44px; padding: 0 22px; border-radius: 10px; background: var(--accent); color: #fff; font-weight: 600; font-size: 0.95rem; text-decoration: none; border: none; cursor: pointer; }
    .btn-ghost { display: inline-flex; align-items: center; min-height: 44px; padding: 0 18px; border-radius: 10px; background: transparent; color: var(--text); font-weight: 500; font-size: 0.95rem; border: 1px solid rgba(127,127,127,0.28); cursor: pointer; }
    .stats { display: grid; grid-template-columns: repeat(auto-fit, minmax(160px, 1fr)); gap: 16px; padding: 28px 0; border-top: 1px solid rgba(127,127,127,0.18); border-bottom: 1px solid rgba(127,127,127,0.18); }
    .stat-val { font-size: 1.4rem; font-weight: 700; font-variant-numeric: tabular-nums; }
    .stat-lbl { font-size: 0.82rem; color: var(--muted); }
    .features { display: grid; grid-template-columns: repeat(auto-fit, minmax(240px, 1fr)); gap: 22px; padding: 48px 0 64px; }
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
        <div class="hero-art" aria-hidden="true">${heroArtSvg}</div>
      </section>
      <section class="stats">${highlightsHtml}</section>
      <section class="features" id="features">${featuresHtml}</section>
    </main>
    <footer id="contact">
      <span>${esc(spec.title)}</span>
      <span>Built with Karsa Studio · ${esc(layout)}</span>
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
const keys=new Set(),bullets=[],foes=[],parts=[];
const stars=Array.from({length:28},(_,i)=>({x:rnd(),y:rnd()*0.72,r:0.8+rnd()*1.6,sp:0.01+(i%3)*0.015}));
const SFX_WAVE=SPEC.enemyShape==='diamond'?'square':SPEC.enemyShape==='hex'?'sawtooth':'triangle';
function sfx(f,d=0.07){try{const ac=new (window.AudioContext||window.webkitAudioContext)();const o=ac.createOscillator(),g=ac.createGain();o.type=SFX_WAVE;o.frequency.value=f;g.gain.setValueAtTime(0.06,ac.currentTime);g.gain.exponentialRampToValueAtTime(0.001,ac.currentTime+d);o.connect(g);g.connect(ac.destination);o.start();o.stop(ac.currentTime+d+0.02);}catch{}}
function drawBackdrop(t){
  ctx.fillStyle=SPEC.bgColor; ctx.fillRect(0,0,W,H);
  const th=SPEC.visualTheme||'nebula';
  if(th==='grid'){ctx.strokeStyle=SPEC.primaryColor;ctx.globalAlpha=0.16;for(let x=0;x<W;x+=48){ctx.beginPath();ctx.moveTo(x,0);ctx.lineTo(x,H);ctx.stroke();}for(let y=(t*40)%48;y<H;y+=48){ctx.beginPath();ctx.moveTo(0,y);ctx.lineTo(W,y);ctx.stroke();}ctx.globalAlpha=1;}
  else if(th==='peaks'){ctx.fillStyle=SPEC.primaryColor;ctx.globalAlpha=0.18;ctx.beginPath();ctx.moveTo(0,H);for(let x=0;x<=W+60;x+=60)ctx.lineTo(x,H*0.68-Math.abs(Math.sin(x*0.008+t*0.18))*70);ctx.lineTo(W,H);ctx.fill();ctx.globalAlpha=1;}
  else if(th==='dusk'){const g=ctx.createLinearGradient(0,0,0,H);g.addColorStop(0,SPEC.bgColor);g.addColorStop(1,SPEC.accentColor+'33');ctx.fillStyle=g;ctx.fillRect(0,0,W,H);}
  ctx.fillStyle='#ffffff';for(const s of stars){const sy=((s.y+t*s.sp)%1)*H;ctx.globalAlpha=0.28+s.r*0.18;ctx.fillRect(s.x*W,sy,s.r,s.r);}ctx.globalAlpha=1;
}
function drawFoe(f){
  if(SPEC.archetype==='lane-racer'){ctx.fillRect(f.x-16,f.y-24,32,48);return;}
  const sh=SPEC.enemyShape||'orb';
  if(sh==='diamond'){ctx.beginPath();ctx.moveTo(f.x,f.y-16);ctx.lineTo(f.x+16,f.y);ctx.lineTo(f.x,f.y+16);ctx.lineTo(f.x-16,f.y);ctx.closePath();ctx.fill();}
  else if(sh==='saucer'){ctx.beginPath();ctx.ellipse(f.x,f.y,19,8,0,0,Math.PI*2);ctx.fill();ctx.beginPath();ctx.arc(f.x,f.y-4,8,Math.PI,0);ctx.fill();}
  else if(sh==='hex'){ctx.beginPath();for(let k=0;k<6;k++){const a=(k/6)*Math.PI*2;const px=f.x+Math.cos(a)*15,py=f.y+Math.sin(a)*15;k?ctx.lineTo(px,py):ctx.moveTo(px,py);}ctx.closePath();ctx.fill();}
  else{ctx.beginPath();ctx.arc(f.x,f.y,15,0,Math.PI*2);ctx.fill();}
}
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
  drawBackdrop(ts*0.001);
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
  ctx.fillStyle = '#f97316'; for(const f of foes) drawFoe(f);
  for(let i=parts.length-1;i>=0;i--){ const p=parts[i]; p.l-=dt; p.x+=p.vx*dt; p.y+=p.vy*dt; if(p.l<=0){parts.splice(i,1);continue;} ctx.globalAlpha=p.l*2.8; ctx.fillStyle=p.c; ctx.fillRect(p.x-2,p.y-2,4,4); } ctx.globalAlpha=1;
  ctx.restore(); requestAnimationFrame(loop);
}
requestAnimationFrame(loop);
</script>
</body>
</html>`;
}

/**
 * Bundles playable HTML5 game source, PixiJS 8-direction atlas manifest,
 * matching parallax backdrop, prop sheet, HUD kit, and soundtrack spec into a single ZIP.
 */
export async function buildGameAssetZip(spec: GameSpec): Promise<Blob> {
  const zip = new JSZip();
  const baseName = spec.title.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '') || 'karsa-game';
  const variant = spec.variant ?? 0;

  const heroSpec = generateLocalSvgSpec(`${spec.title} 8 direction sprite sheet isometric photoreal`, { variant });
  const parallaxSpec = generateLocalSvgSpec(`${spec.title} parallax side-scroller background atmosphere ${spec.visualTheme ?? 'nebula'}`, { variant });
  const propsSpec = generateLocalSvgSpec(`${spec.title} game props sheet weapon potion chest`, { variant });
  const hudSpec = generateLocalSvgSpec(`${spec.title} game HUD kit minimap health bar`, { variant });
  const soundtrackSpec = generateLocalAudioSpec(`${spec.title} ${spec.archetype} soundtrack`, { variant });
  const pixiManifest = buildPixiSpritesheetManifest(baseName, 240, 240, heroSpec.perspective ?? 'isometric', 4);

  zip.file('index.html', buildStandaloneGameHtml(spec));
  zip.file('game.spec.json', JSON.stringify(spec, null, 2));
  zip.file('assets/hero-8dir-atlas.svg', buildLayeredSvgMarkup({ ...heroSpec, scene: 'sprite-sheet-8dir' }));
  zip.file('assets/hero-8dir-pixi.json', JSON.stringify(pixiManifest, null, 2));
  zip.file('assets/parallax-bg.svg', buildLayeredSvgMarkup({ ...parallaxSpec, scene: 'parallax-scene' }));
  zip.file('assets/props-sheet.svg', buildLayeredSvgMarkup({ ...propsSpec, scene: 'game-props' }));
  zip.file('assets/hud-kit.svg', buildLayeredSvgMarkup({ ...hudSpec, scene: 'game-hud' }));
  zip.file('assets/soundtrack.spec.json', JSON.stringify(soundtrackSpec, null, 2));
  zip.file(
    'README.md',
    `# ${spec.title}\n\nGenerated offline by Karsa Studio.\n\n## Contents\n- \`index.html\` — standalone playable HTML5 game (${spec.archetype}, theme: ${spec.visualTheme ?? 'nebula'}, enemy: ${spec.enemyShape ?? 'orb'})\n- \`game.spec.json\` — structured game specification\n- \`assets/hero-8dir-atlas.svg\` & \`assets/hero-8dir-pixi.json\` — 8-direction turnaround atlas with PixiJS manifest\n- \`assets/parallax-bg.svg\` — layered parallax side-scroller background\n- \`assets/props-sheet.svg\` — matching game prop icons\n- \`assets/hud-kit.svg\` — modular HUD overlay kit\n- \`assets/soundtrack.spec.json\` — procedural audio loop specification (${soundtrackSpec.genre}, ${soundtrackSpec.bpm} BPM, scale: ${soundtrackSpec.scaleName ?? 'minor-pentatonic'})\n`,
  );
  return zip.generateAsync({ type: 'blob' });
}

