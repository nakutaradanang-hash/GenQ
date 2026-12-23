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
  customCss?: string;
}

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
}

export const SCENE_3D_PRESETS = ['sculpture', 'station', 'lighthouse', 'courtyard', 'pavilion', 'rover', 'spire'] as const;
export type Scene3DPreset = (typeof SCENE_3D_PRESETS)[number];
export type Scene3DLightingRig = 'studio' | 'golden' | 'noir' | 'cyber';
export type Scene3DMaterialFinish = 'balanced' | 'metal' | 'ceramic' | 'matte';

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
}

export type VideoCameraMotion = 'static' | 'zoom-in' | 'zoom-out' | 'pan-left' | 'pan-right';
export type VideoCaptionPosition = 'top' | 'center' | 'bottom';
export type VideoAudioBed = 'none' | 'ambient' | 'pulse' | 'warm';

export interface VideoShot {
  id: string;
  durationSec: number;
  caption: string;
  visualNote: string;
  transition: 'cut' | 'fade' | 'slide';
  cameraMotion?: VideoCameraMotion;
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
  showSubtitles?: boolean;
  captionPosition?: VideoCaptionPosition;
  narrationEnabled?: boolean;
  audioBed?: VideoAudioBed;
  brightness?: number; // 0.6..1.4
  contrast?: number;   // 0.6..1.5
  saturation?: number; // 0..1.8
  speed?: number;      // 0.5..2.0
}

export type AudioGenre = 'lofi' | 'ambient' | 'chiptune' | 'synthwave' | 'acoustic';

export interface AudioSpec {
  title: string;
  genre: AudioGenre;
  bpm: number;
  rootNote: number; // MIDI note
  steps: number[][]; // 4 tracks x 16 steps (0 or 1)
  durationBars: number;
  ttsScript: string;
}

export const GAME_ARCHETYPES = ['orbit-defender', 'sky-hopper', 'lane-racer', 'glyph-grid'] as const;
export type GameArchetype = (typeof GAME_ARCHETYPES)[number];
export type GameDifficulty = 'easy' | 'normal' | 'hard';

export interface GameSpec {
  title: string;
  archetype: GameArchetype;
  primaryColor: string;
  accentColor: string;
  bgColor: string;
  speedScale: number; // 0.7..1.5
  difficulty?: GameDifficulty;
  seed?: number;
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
  createdAt: number;
  updatedAt: number;
}

export interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  timestamp: number;
  model?: string;
}
