export const PROJECT_KINDS = ['web', 'svg', '3d', 'video', 'audio', 'game', 'research'] as const;
export type ProjectKind = (typeof PROJECT_KINDS)[number];

export type EngineMode = 'local' | 'gemini';

export type ImageAspectRatio = '1:1' | '2:3' | '3:2' | '3:4' | '4:3' | '9:16' | '16:9' | '21:9';
export type ImageSize = '1K' | '2K' | '4K';

export interface WebFeature {
  title: string;
  description: string;
}

export interface WebHighlight {
  label: string;
  value: string;
}

export const WEB_LAYOUT_STYLES = ['editorial', 'split', 'centered', 'bento', 'showcase'] as const;
export type WebLayoutStyle = (typeof WEB_LAYOUT_STYLES)[number];

export interface WebSpec {
  title: string;
  tagline: string;
  ctaLabel: string;
  accentHex: string;
  bgHex: string;
  surfaceHex: string;
  textHex: string;
  mutedHex: string;
  summary: string;
  features: WebFeature[];
  highlights: WebHighlight[];
  includeAudioWidget: boolean;
  includeMiniGame: boolean;
  layoutStyle?: WebLayoutStyle;
  seed?: number;
  variant?: number;
  customCss?: string;
}

export const DIRECTION_8_ANGLES = ['S', 'SE', 'E', 'NE', 'N', 'NW', 'W', 'SW'] as const;
export type Direction8 = (typeof DIRECTION_8_ANGLES)[number];

export interface Direction8Meta {
  id: Direction8;
  deg: number;
  label: string;
  yawRad: number;
}

export const DIRECTION_8_META: Record<Direction8, Direction8Meta> = {
  S: { id: 'S', deg: 0, label: 'Front (0°)', yawRad: 0 },
  SE: { id: 'SE', deg: 45, label: '3/4 Front-R (45°)', yawRad: Math.PI * 0.25 },
  E: { id: 'E', deg: 90, label: 'Right (90°)', yawRad: Math.PI * 0.5 },
  NE: { id: 'NE', deg: 135, label: '3/4 Back-R (135°)', yawRad: Math.PI * 0.75 },
  N: { id: 'N', deg: 180, label: 'Back (180°)', yawRad: Math.PI },
  NW: { id: 'NW', deg: 225, label: '3/4 Back-L (225°)', yawRad: Math.PI * 1.25 },
  W: { id: 'W', deg: 270, label: 'Left (270°)', yawRad: Math.PI * 1.5 },
  SW: { id: 'SW', deg: 315, label: '3/4 Front-L (315°)', yawRad: Math.PI * 1.75 },
};

export const CAMERA_PERSPECTIVES = ['eye-level', 'high-angle', 'low-angle', 'isometric', 'top-down'] as const;
export type CameraPerspective = (typeof CAMERA_PERSPECTIVES)[number];

export const SVG_SCENE_MODES = [
  'horizon',
  'loomis-portrait',
  'loomis-figure',
  'sprite-sheet-8dir',
  'cityscape',
  'ocean-sunset',
  'botanical',
  'isometric',
  'abstract-flow',
  'emblem',
  'lsystem-nature',
  'wfc-city',
  'sdf-sculpture',
  'parallax-scene',
  'game-props',
  'game-hud',
] as const;
export type SvgCompositionScene = (typeof SVG_SCENE_MODES)[number];

export const DRAWING_TECHNIQUES = [
  'clean',
  'cel',
  'hatching',
  'halftone',
  'blueprint',
  'photoreal',
  'kuwahara',
  'watercolor',
  'stipple',
  'low-poly',
] as const;
export type DrawingTechnique = (typeof DRAWING_TECHNIQUES)[number];

export const HEAD_CONSTRUCTION_METHODS = [
  'loomis',
  'asaro',
  'reilly',
  'bridgman-wedge',
  'hampton',
  'box',
  'landmarks-68',
] as const;
export type HeadConstructionMethod = (typeof HEAD_CONSTRUCTION_METHODS)[number];

export const BODY_CONSTRUCTION_METHODS = [
  'bridgman',
  'hampton-gesture',
  'vilppu-gesture',
  'robo-bean',
  'mannequin',
  'ik-2d',
  'muscle-origin',
] as const;
export type BodyConstructionMethod = (typeof BODY_CONSTRUCTION_METHODS)[number];

export const PERSPECTIVE_GRIDS = [
  'none',
  '1-point',
  '2-point',
  '3-point',
  '5-point',
  'isometric',
] as const;
export type PerspectiveGridMode = (typeof PERSPECTIVE_GRIDS)[number];

export const FACIAL_EXPRESSIONS = [
  'neutral',
  'smile',
  'serious',
  'surprised',
  'determined',
] as const;
export type FacialExpression = (typeof FACIAL_EXPRESSIONS)[number];

export const COLOR_HARMONIES = [
  'analogous',
  'complementary',
  'split-complementary',
  'triadic',
] as const;
export type ColorHarmonyMode = (typeof COLOR_HARMONIES)[number];

export interface SvgLayer {
  id: string;
  name: string;
  visible: boolean;
  color: string;
  accentColor?: string;
  kind: 'background' | 'sun' | 'horizon' | 'shapes' | 'grid' | 'typography';
  text?: string;
  opacity: number;
}

export interface SvgSpec {
  aspectRatio: ImageAspectRatio;
  imageSize: ImageSize;
  title: string;
  subtitle: string;
  bgColor: string;
  layers: SvgLayer[];
  scene?: SvgCompositionScene;
  technique?: DrawingTechnique;
  showGuides?: boolean;
  direction?: Direction8;
  perspective?: CameraPerspective;
  headMethod?: HeadConstructionMethod;
  bodyMethod?: BodyConstructionMethod;
  perspectiveGrid?: PerspectiveGridMode;
  expression?: FacialExpression;
  harmony?: ColorHarmonyMode;
  lightAzimuthDeg?: number;
  lightElevationDeg?: number;
  showNotan?: boolean;
  showCrossContour?: boolean;
  showAtmosphere?: boolean;
  strandHair?: boolean;
  seed?: number;
  variant?: number;
}

export const SCENE_3D_PRESETS = [
  'sculpture',
  'station',
  'lighthouse',
  'courtyard',
  'pavilion',
  'rover',
  'spire',
  'humanoid',
  'terrain',
] as const;
export type Scene3DPreset = (typeof SCENE_3D_PRESETS)[number];
export type Scene3DLightingRig = 'studio' | 'golden' | 'noir' | 'cyber';
export type Scene3DMaterialFinish = 'balanced' | 'metal' | 'ceramic' | 'matte';

export const HUMAN_PROPORTIONS = ['heroic', 'realistic', 'stylized', 'chibi'] as const;
export type HumanProportionStyle = (typeof HUMAN_PROPORTIONS)[number];

export const HUMAN_POSES = ['a-pose', 'contrapposto', 'heroic', 'run', 'guard'] as const;
export type HumanPosePreset = (typeof HUMAN_POSES)[number];

export const HUMAN_BUILDS = ['athletic', 'slender', 'broad'] as const;
export type HumanBuild = (typeof HUMAN_BUILDS)[number];

export const HUMAN_HAIR_STYLES = ['short', 'bob', 'long', 'ponytail', 'spiky', 'bun', 'bald'] as const;
export type HumanHairStyle = (typeof HUMAN_HAIR_STYLES)[number];

export const HUMAN_OUTFIT_STYLES = ['casual', 'tunic', 'armor', 'techwear', 'robe'] as const;
export type HumanOutfitStyle = (typeof HUMAN_OUTFIT_STYLES)[number];

export interface HumanCharacterConfig {
  proportion: HumanProportionStyle;
  pose: HumanPosePreset;
  build: HumanBuild;
  hairStyle: HumanHairStyle;
  outfitStyle: HumanOutfitStyle;
  skinColor: string;
  hairColor: string;
  showLoomisGuides: boolean;
  direction?: Direction8;
  perspective?: CameraPerspective;
}

export interface Scene3DSpec {
  preset: Scene3DPreset;
  title: string;
  primaryColor: string;
  accentColor: string;
  fogColor: string;
  lightWarmth: number; // 0..1
  autoRotate: boolean;
  explodeAmount: number; // 0..1
  lightingRig?: Scene3DLightingRig;
  materialFinish?: Scene3DMaterialFinish;
  wireframe?: boolean;
  direction?: Direction8;
  perspective?: CameraPerspective;
  human?: HumanCharacterConfig;
  seed?: number;
  variant?: number;
}

export type VideoCameraMotion = 'static' | 'zoom-in' | 'zoom-out' | 'pan-left' | 'pan-right';
export type VideoCaptionPosition = 'top' | 'center' | 'bottom';
export type VideoAudioBed = 'none' | 'ambient' | 'pulse' | 'warm';

export const VIDEO_SHOT_FRAMINGS = ['wide', 'medium', 'closeup', 'over-shoulder', 'pov'] as const;
export type VideoShotFraming = (typeof VIDEO_SHOT_FRAMINGS)[number];

export interface DramaCharacter {
  id: string;
  name: string;
  appearance: string;
  outfit: string;
  voiceTone: string;
}

export interface VideoShot {
  id: string;
  durationSec: number;
  caption: string;
  visualNote: string;
  transition: 'cut' | 'fade' | 'slide';
  cameraMotion?: VideoCameraMotion;
  framing?: VideoShotFraming;
  speaker?: string;
  dialogue?: string;
  imagePrompt?: string;
  videoPrompt?: string;
}

export interface VideoSpec {
  title: string;
  subtitle: string;
  aspectRatio: '16:9' | '9:16';
  style: 'kinetic' | 'horizon' | 'pulse' | 'editorial';
  primaryColor: string;
  accentColor: string;
  bgColor: string;
  durationSec: number;
  fps: 24 | 30 | 60;
  sourceImageDataUrl?: string;
  stylePreset?: string;
  shots?: VideoShot[];
  characters?: DramaCharacter[];
  episodeNumber?: number;
  scriptSummary?: string;
  showSubtitles?: boolean;
  captionPosition?: VideoCaptionPosition;
  narrationEnabled?: boolean;
  audioBed?: VideoAudioBed;
  brightness?: number; // 0.6..1.4
  contrast?: number;   // 0.6..1.5
  saturation?: number; // 0..1.8
  speed?: number;      // 0.5..2.0
  seed?: number;
  variant?: number;
}

export type AudioGenre = 'lofi' | 'ambient' | 'chiptune' | 'synthwave' | 'acoustic';

export const RETRO_SFX_PRESETS = ['coin', 'laser', 'jump', 'explosion', 'powerup', 'hit', 'select', 'fanfare'] as const;
export type RetroSfxPreset = (typeof RETRO_SFX_PRESETS)[number];

export const AUDIO_WAVEFORMS = ['triangle', 'square', 'sawtooth', 'sine'] as const;
export type AudioWaveform = (typeof AUDIO_WAVEFORMS)[number];

export interface AudioSpec {
  title: string;
  genre: AudioGenre;
  bpm: number;
  rootNote: number; // MIDI note
  steps: number[][]; // 4 tracks x 16 steps (0 or 1)
  durationBars: number;
  ttsScript: string;
  scaleName?: string;
  waveform?: AudioWaveform;
  swing?: number;
  seed?: number;
  variant?: number;
}

export const GAME_ARCHETYPES = ['orbit-defender', 'sky-hopper', 'lane-racer', 'glyph-grid'] as const;
export type GameArchetype = (typeof GAME_ARCHETYPES)[number];
export type GameDifficulty = 'easy' | 'normal' | 'hard';
export const GAME_VISUAL_THEMES = ['nebula', 'peaks', 'grid', 'dusk'] as const;
export type GameVisualTheme = (typeof GAME_VISUAL_THEMES)[number];
export const GAME_ENEMY_SHAPES = ['orb', 'diamond', 'saucer', 'hex'] as const;
export type GameEnemyShape = (typeof GAME_ENEMY_SHAPES)[number];

export interface GameSpec {
  title: string;
  archetype: GameArchetype;
  primaryColor: string;
  accentColor: string;
  bgColor: string;
  speedScale: number; // 0.7..1.5
  difficulty?: GameDifficulty;
  visualTheme?: GameVisualTheme;
  enemyShape?: GameEnemyShape;
  seed?: number;
  variant?: number;
  words?: string[];
}

export interface ResearchSection {
  heading: string;
  bullets: string[];
}

export interface ResearchSource {
  title: string;
  url: string;
}

export interface ResearchSpec {
  query: string;
  summary: string;
  sections: ResearchSection[];
  sources: ResearchSource[];
  seed?: number;
  variant?: number;
}

export type ProjectPayload =
  | WebSpec
  | SvgSpec
  | Scene3DSpec
  | VideoSpec
  | AudioSpec
  | GameSpec
  | ResearchSpec;

export interface StudioProject {
  localId: string;
  title: string;
  kind: ProjectKind;
  prompt: string;
  summary: string;
  engine: EngineMode;
  payload: ProjectPayload;
  driveFileId?: string | null;
  syncedAt?: number | null;
  userRating?: -1 | 0 | 1;
  repairNotes?: string[];
  createdAt: number;
  updatedAt: number;
}

export interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  timestamp: number;
  model?: string;
  rating?: -1 | 0 | 1;
}
