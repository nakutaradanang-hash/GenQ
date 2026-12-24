import {
  DIRECTION_8_ANGLES,
  DIRECTION_8_META,
  type BodyConstructionMethod,
  type CameraPerspective,
  type ColorHarmonyMode,
  type Direction8,
  type DrawingTechnique,
  type FacialExpression,
  type HeadConstructionMethod,
  type PerspectiveGridMode,
  type SvgCompositionScene,
} from '../types/studio';
import { createDeterministicStream } from './gameRules';

/**
 * 3-Layer Procedural Photorealistic 2D Drawing & World Engine:
 * 1) Construction: Loomis, Asaro Planes, Reilly Rhythms, Bridgman Wedge, Hampton Bone Landmarks,
 *    Box Method, 68-Point Facial Landmarks (+ expressions), 7 Body methods incl. Robo Bean,
 *    Mannequinization, Muscle Origin-Insertion, analytic 2-bone 2D IK, & 1/2/3/5-pt/Isometric grids.
 * 2) Light & Shading: Lambert diffuse, Blinn-Phong specular, Fresnel rim, AO, fake SSS,
 *    bounce light, Notan 5-value quantization, Heightmap->Normal map, & 2D ray-cast shadow.
 * 3) Textures, Worlds & Styles: Value/fBm/Voronoi noise, Wood/Marble turbulence, Curl-flow
 *    Strand Hair, Scatter, L-System nature, Wave Function Collapse city + Shape Grammar,
 *    SDF Raymarching PBR sculpture, OKLCH color harmony, & 10 art styles (incl. Kuwahara/Watercolor/Stipple/Low-Poly).
 *
 * Pure zero-dependency TypeScript running cleanly in Node, Web Worker, and browser.
 */

export interface SceneDrawContext {
  w: number;
  h: number;
  seed: number;
  scene: SvgCompositionScene;
  technique: DrawingTechnique;
  showGuides: boolean;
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
  primary: string;
  secondary: string;
  ink: string;
  muted: string;
  bg: string;
  surface: string;
}

export interface SpriteFrameMeta {
  id: string;
  direction: Direction8;
  deg: number;
  x: number;
  y: number;
  w: number;
  h: number;
  col: number;
  row: number;
}

export interface SpriteSheetAtlasMetadata {
  format: 'karsa-sprite-atlas-v1';
  name: string;
  perspective: CameraPerspective;
  sheetWidth: number;
  sheetHeight: number;
  cols: number;
  rows: number;
  cellWidth: number;
  cellHeight: number;
  frames: SpriteFrameMeta[];
}

export function buildSpriteSheetAtlasMetadata(
  name: string,
  cellWidth: number,
  cellHeight: number,
  perspective: CameraPerspective = 'eye-level',
  cols = 4,
): SpriteSheetAtlasMetadata {
  const rows = Math.ceil(DIRECTION_8_ANGLES.length / cols);
  const frames: SpriteFrameMeta[] = DIRECTION_8_ANGLES.map((direction, i) => {
    const col = i % cols;
    const row = Math.floor(i / cols);
    return {
      id: `${name}_${direction.toLowerCase()}`,
      direction,
      deg: DIRECTION_8_META[direction].deg,
      x: col * cellWidth,
      y: row * cellHeight,
      w: cellWidth,
      h: cellHeight,
      col,
      row,
    };
  });
  return {
    format: 'karsa-sprite-atlas-v1',
    name,
    perspective,
    sheetWidth: cols * cellWidth,
    sheetHeight: rows * cellHeight,
    cols,
    rows,
    cellWidth,
    cellHeight,
    frames,
  };
}

export interface PixiSpritesheetFrame {
  frame: { x: number; y: number; w: number; h: number };
  rotated: boolean;
  trimmed: boolean;
  spriteSourceSize: { x: number; y: number; w: number; h: number };
  sourceSize: { w: number; h: number };
}

export interface PixiSpritesheetManifest {
  frames: Record<string, PixiSpritesheetFrame>;
  meta: {
    app: string;
    version: string;
    image: string;
    format: 'RGBA8888';
    size: { w: number; h: number };
    scale: string;
    perspective: CameraPerspective;
  };
}

/**
 * Generates a PixiJS-compatible `{ frames, meta }` spritesheet manifest
 * (reuses buildSpriteSheetAtlasMetadata to keep a single atlas layout source of truth).
 */
export function buildPixiSpritesheetManifest(
  name: string,
  cellWidth: number,
  cellHeight: number,
  perspective: CameraPerspective = 'eye-level',
  cols = 4,
): PixiSpritesheetManifest {
  const atlas = buildSpriteSheetAtlasMetadata(name, cellWidth, cellHeight, perspective, cols);
  const frames: Record<string, PixiSpritesheetFrame> = {};
  for (const f of atlas.frames) {
    frames[`${f.id}.png`] = {
      frame: { x: f.x, y: f.y, w: f.w, h: f.h },
      rotated: false,
      trimmed: false,
      spriteSourceSize: { x: 0, y: 0, w: f.w, h: f.h },
      sourceSize: { w: f.w, h: f.h },
    };
  }
  return {
    frames,
    meta: {
      app: 'Karsa Studio (PixiJS Atlas)',
      version: '1.0',
      image: `${name}-8dir-atlas.png`,
      format: 'RGBA8888',
      size: { w: atlas.sheetWidth, h: atlas.sheetHeight },
      scale: '1',
      perspective,
    },
  };
}

/**
 * Converts RGBA pixel data into crisp ASCII art (inspired by vietnh1009/ASCII-generator).
 */
export function renderPixelsToAscii(
  pixels: Uint8ClampedArray,
  width: number,
  height: number,
  cols = 64,
  invert = false,
): string {
  const ramp = invert ? ' .:-=+*#%@' : '@%#*+=-:. ';
  if (width <= 0 || height <= 0 || cols <= 0) return '';
  const stepX = Math.max(1, width / cols);
  const stepY = stepX * 2.0; // compensate character aspect ratio (~1:2)
  const rows = Math.max(1, Math.floor(height / stepY));
  const lines: string[] = [];
  for (let r = 0; r < rows; r++) {
    const py = Math.min(height - 1, Math.floor(r * stepY));
    let line = '';
    for (let c = 0; c < cols; c++) {
      const px = Math.min(width - 1, Math.floor(c * stepX));
      const idx = (py * width + px) * 4;
      const a = (pixels[idx + 3] ?? 255) / 255;
      const lum = (0.2126 * pixels[idx] + 0.7152 * pixels[idx + 1] + 0.0722 * pixels[idx + 2]) * a + 255 * (1 - a);
      const norm = Math.max(0, Math.min(1, lum / 255));
      line += ramp[Math.min(ramp.length - 1, Math.round(norm * (ramp.length - 1)))];
    }
    lines.push(line);
  }
  return lines.join('\n');
}

function getPerspectiveMetrics(perspective: CameraPerspective): {
  pitchBias: number;    // negative = looking down, positive = looking up
  verticalSquash: number;
  shoulderScale: number;
  hipScale: number;
  shadowOffsetY: number;
  jawBias: number;
  headScale: number;
  legScale: number;
  horizonRatio: number; // 0 = top of frame, 1 = bottom of frame
} {
  switch (perspective) {
    case 'high-angle':
      return { pitchBias: -0.24, verticalSquash: 0.88, shoulderScale: 1.12, hipScale: 0.84, shadowOffsetY: 0.3, jawBias: -0.14, headScale: 1.16, legScale: 0.82, horizonRatio: 0.2 };
    case 'low-angle':
      return { pitchBias: 0.26, verticalSquash: 0.98, shoulderScale: 0.92, hipScale: 1.16, shadowOffsetY: 0.1, jawBias: 0.18, headScale: 0.88, legScale: 1.14, horizonRatio: 0.84 };
    case 'isometric':
      return { pitchBias: -0.34, verticalSquash: 0.82, shoulderScale: 1.08, hipScale: 0.88, shadowOffsetY: 0.36, jawBias: -0.18, headScale: 1.06, legScale: 0.88, horizonRatio: 0.32 };
    case 'top-down':
      return { pitchBias: -0.58, verticalSquash: 0.62, shoulderScale: 1.22, hipScale: 0.68, shadowOffsetY: 0.48, jawBias: -0.36, headScale: 1.32, legScale: 0.62, horizonRatio: 0.08 };
    case 'eye-level':
    default:
      return { pitchBias: 0, verticalSquash: 1.0, shoulderScale: 1.0, hipScale: 1.0, shadowOffsetY: 0.18, jawBias: 0, headScale: 1.0, legScale: 1.0, horizonRatio: 0.5 };
  }
}

export function buildTechniqueDefs(ctx: SceneDrawContext): string {
  const hatchColor = ctx.technique === 'blueprint' ? '#38BDF8' : ctx.ink;
  const dotColor = ctx.technique === 'blueprint' ? '#60A5FA' : ctx.ink;
  const az = ((ctx.lightAzimuthDeg ?? 315) * Math.PI) / 180;
  const el = ((ctx.lightElevationDeg ?? 38) * Math.PI) / 180;
  const skinCx = Math.max(12, Math.min(88, Math.round(50 + Math.cos(az) * Math.cos(el) * 32)));
  const skinCy = Math.max(12, Math.min(88, Math.round(46 - Math.sin(el) * 28)));
  return `<defs>
  <linearGradient id="karsaSkyGrad" x1="0" y1="0" x2="0" y2="1">
    <stop offset="0%" stop-color="${ctx.bg}" />
    <stop offset="68%" stop-color="${ctx.surface}" />
    <stop offset="100%" stop-color="${ctx.secondary}" stop-opacity="0.22" />
  </linearGradient>
  <radialGradient id="karsaGlow" cx="50%" cy="50%" r="50%">
    <stop offset="0%" stop-color="${ctx.secondary}" stop-opacity="0.45" />
    <stop offset="100%" stop-color="${ctx.primary}" stop-opacity="0" />
  </radialGradient>
  <radialGradient id="karsaSkinLight" cx="${skinCx}%" cy="${skinCy}%" r="74%">
    <stop offset="0%" stop-color="#FFF3EA" />
    <stop offset="44%" stop-color="#E8B899" />
    <stop offset="78%" stop-color="#BA7A56" />
    <stop offset="100%" stop-color="#6F3F2A" />
  </radialGradient>
  <radialGradient id="karsaSkinDark" cx="${skinCx}%" cy="${skinCy}%" r="74%">
    <stop offset="0%" stop-color="#E2AE8A" />
    <stop offset="50%" stop-color="#B57956" />
    <stop offset="100%" stop-color="#5B3320" />
  </radialGradient>
  <radialGradient id="karsaSubsurface" cx="50%" cy="50%" r="50%">
    <stop offset="0%" stop-color="#DC5B5B" stop-opacity="0.28" />
    <stop offset="100%" stop-color="#DC5B5B" stop-opacity="0" />
  </radialGradient>
  <linearGradient id="karsaTorsoGrad" x1="${skinCx < 50 ? 0 : 1}" y1="0" x2="${skinCx < 50 ? 1 : 0}" y2="1">
    <stop offset="0%" stop-color="${ctx.secondary}" stop-opacity="0.95" />
    <stop offset="46%" stop-color="${ctx.primary}" />
    <stop offset="100%" stop-color="${ctx.ink}" stop-opacity="0.92" />
  </linearGradient>
  <linearGradient id="karsaRimGrad" x1="0" y1="0" x2="1" y2="0">
    <stop offset="0%" stop-color="#FFFFFF" stop-opacity="0.52" />
    <stop offset="25%" stop-color="#FFFFFF" stop-opacity="0" />
    <stop offset="78%" stop-color="${ctx.secondary}" stop-opacity="0" />
    <stop offset="100%" stop-color="${ctx.secondary}" stop-opacity="0.42" />
  </linearGradient>
  <linearGradient id="karsaHairSheen" x1="0" y1="0" x2="1" y2="1">
    <stop offset="0%" stop-color="#FFFFFF" stop-opacity="0.4" />
    <stop offset="42%" stop-color="${ctx.ink}" stop-opacity="0.92" />
    <stop offset="100%" stop-color="#090D16" />
  </linearGradient>
  <linearGradient id="karsaAtmosHaze" x1="0" y1="0" x2="0" y2="1">
    <stop offset="0%" stop-color="#DBEAFE" stop-opacity="0.34" />
    <stop offset="55%" stop-color="#EFF6FF" stop-opacity="0.08" />
    <stop offset="100%" stop-color="${ctx.secondary}" stop-opacity="0.16" />
  </linearGradient>
  <pattern id="karsaHatch" width="8" height="8" patternUnits="userSpaceOnUse" patternTransform="rotate(38)">
    <line x1="0" y1="0" x2="0" y2="8" stroke="${hatchColor}" stroke-width="1.2" opacity="0.24" />
  </pattern>
  <pattern id="karsaCrossHatch" width="8" height="8" patternUnits="userSpaceOnUse">
    <path d="M0 8L8 0M-2 2L2 -2M6 10L10 6" stroke="${hatchColor}" stroke-width="1" opacity="0.22" />
    <path d="M0 0L8 8" stroke="${hatchColor}" stroke-width="0.9" opacity="0.16" />
  </pattern>
  <pattern id="karsaHalftone" width="10" height="10" patternUnits="userSpaceOnUse">
    <circle cx="5" cy="5" r="2.1" fill="${dotColor}" opacity="0.20" />
  </pattern>
  <pattern id="karsaStipple" width="9" height="9" patternUnits="userSpaceOnUse">
    <circle cx="1.8" cy="2.1" r="0.9" fill="${dotColor}" opacity="0.34" />
    <circle cx="6.2" cy="4.4" r="0.7" fill="${dotColor}" opacity="0.26" />
    <circle cx="3.5" cy="7.3" r="0.85" fill="${dotColor}" opacity="0.3" />
  </pattern>
  <filter id="karsaKuwahara" x="-4%" y="-4%" width="108%" height="108%">
    <feMorphology operator="dilate" radius="0.9" result="d" />
    <feGaussianBlur in="d" stdDeviation="1.15" result="b" />
    <feComponentTransfer in="b">
      <feFuncR type="discrete" tableValues="0.06 0.22 0.42 0.62 0.82 0.96" />
      <feFuncG type="discrete" tableValues="0.06 0.22 0.42 0.62 0.82 0.96" />
      <feFuncB type="discrete" tableValues="0.08 0.24 0.44 0.64 0.84 0.96" />
    </feComponentTransfer>
  </filter>
  <filter id="karsaWatercolor" x="-5%" y="-5%" width="110%" height="110%">
    <feTurbulence type="fractalNoise" baseFrequency="0.028" numOctaves="3" seed="${ctx.seed % 997}" result="noise" />
    <feDisplacementMap in="SourceGraphic" in2="noise" scale="4.2" xChannelSelector="R" yChannelSelector="G" result="bleed" />
    <feGaussianBlur in="bleed" stdDeviation="0.45" />
  </filter>
  <filter id="karsaNotan5">
    <feColorMatrix type="saturate" values="0" />
    <feComponentTransfer>
      <feFuncR type="discrete" tableValues="0.08 0.28 0.50 0.74 0.94" />
      <feFuncG type="discrete" tableValues="0.08 0.28 0.50 0.74 0.94" />
      <feFuncB type="discrete" tableValues="0.08 0.28 0.50 0.74 0.94" />
    </feComponentTransfer>
  </filter>
</defs>`;
}

function getShadeOverlay(technique: DrawingTechnique): string {
  if (technique === 'hatching') return 'url(#karsaCrossHatch)';
  if (technique === 'halftone') return 'url(#karsaHalftone)';
  if (technique === 'stipple') return 'url(#karsaStipple)';
  return '';
}

function getTechniqueFilterAttr(ctx: SceneDrawContext): string {
  if (ctx.showNotan) return ' filter="url(#karsaNotan5)"';
  if (ctx.technique === 'kuwahara') return ' filter="url(#karsaKuwahara)"';
  if (ctx.technique === 'watercolor') return ' filter="url(#karsaWatercolor)"';
  return '';
}

/**
 * Andrew Loomis + Reilly Rhythm + Asaro Photorealistic Portrait Construction
 * supporting all 8 directions (S..SW) and 5 camera elevation perspectives.
 */
export function buildLoomisPortraitSvg(ctx: SceneDrawContext): string {
  const { w, h, primary, secondary, ink, muted, showGuides, technique, seed } = ctx;
  const direction: Direction8 = ctx.direction ?? 'S';
  const perspective: CameraPerspective = ctx.perspective ?? 'eye-level';
  const dirMeta = DIRECTION_8_META[direction];
  const persp = getPerspectiveMetrics(perspective);
  const rng = createDeterministicStream(seed);

  const isTall = h > w;
  const cx = isTall ? w * 0.52 : w * 0.72;
  const cy = isTall ? h * 0.5 : h * 0.44;
  const r = Math.min(w, h) * (isTall ? 0.25 : 0.22);

  // Direction projection: sin(yaw) gives horizontal facing (+right, -left), cos(yaw) gives front (+1) vs back (-1)
  const yaw = dirMeta.yawRad;
  const sinY = Math.sin(yaw);
  const cosY = Math.cos(yaw);
  const isBack = cosY < -0.15;
  const isSide = Math.abs(sinY) > 0.85;
  const faceShift = sinY * r * 0.68;
  const sideDir = sinY >= 0 ? 1 : -1;

  const jawDrop = r * (0.48 + rng.next() * 0.06 + persp.jawBias * 0.45);
  const browY = cy + persp.pitchBias * r * 0.55;
  const noseY = browY + r * 0.58 * persp.verticalSquash;
  const mouthY = browY + r * 0.9 * persp.verticalSquash;
  const chinY = cy + (r + jawDrop) * Math.max(0.76, persp.verticalSquash);

  const hairVariant = Math.floor(rng.next() * 4);
  const skinPalette = ['#F2D0B8', '#E6B89C', '#D49A75', '#C68A65'];
  const skinPick = skinPalette[Math.floor(rng.next() * skinPalette.length)];
  const isPhotoreal = technique === 'photoreal';
  const skinFill = technique === 'blueprint' ? 'none' : isPhotoreal ? (rng.next() > 0.35 ? 'url(#karsaSkinLight)' : 'url(#karsaSkinDark)') : skinPick;
  const skinShadow = isPhotoreal ? '#824D34' : '#A86E4E';
  const inkStroke = technique === 'blueprint' ? '#38BDF8' : ink;
  const strokeW = technique === 'cel' ? '2.6' : isPhotoreal ? '0.9' : '1.5';
  const shadeUrl = getShadeOverlay(technique);

  const guideColor = technique === 'blueprint' ? '#7DD3FC' : '#0284C7';
  const sidePlaneX = cx - faceShift * 0.62 - sideDir * r * (isSide ? 0.1 : 0.62);

  // Smooth sculpted hair silhouettes (cover full cranium from back views)
  const hairBackCover = isBack
    ? `<path d="M ${(cx - r * 0.98).toFixed(1)} ${(cy - r * 0.1).toFixed(1)} C ${(cx - r * 1.15).toFixed(1)} ${(cy - r * 1.24).toFixed(1)}, ${(cx + r * 1.15).toFixed(1)} ${(cy - r * 1.24).toFixed(1)}, ${(cx + r * 0.98).toFixed(1)} ${(cy - r * 0.1).toFixed(1)} Q ${(cx + r * 0.92).toFixed(1)} ${(cy + r * 1.04).toFixed(1)} ${cx.toFixed(1)} ${(cy + r * 1.14).toFixed(1)} Q ${(cx - r * 0.92).toFixed(1)} ${(cy + r * 1.04).toFixed(1)} ${(cx - r * 0.98).toFixed(1)} ${(cy - r * 0.1).toFixed(1)} Z" fill="${technique === 'blueprint' ? 'none' : isPhotoreal ? 'url(#karsaHairSheen)' : ink}" stroke="${inkStroke}" stroke-width="${strokeW}" />`
    : '';

  const hairPath =
    hairVariant === 0
      ? `M ${(cx - r * 0.96).toFixed(1)} ${(cy - r * 0.05).toFixed(1)} C ${(cx - r * 1.12).toFixed(1)} ${(cy - r * 1.24).toFixed(1)}, ${(cx + r * 1.12).toFixed(1)} ${(cy - r * 1.26).toFixed(1)}, ${(cx + r * 0.96).toFixed(1)} ${(cy - r * 0.08).toFixed(1)} C ${(cx + r * 0.72).toFixed(1)} ${(cy - r * 0.62).toFixed(1)}, ${(cx + faceShift * 0.25 + r * 0.1).toFixed(1)} ${(cy - r * 0.76).toFixed(1)}, ${(cx - r * 0.22).toFixed(1)} ${(cy - r * 0.58).toFixed(1)} C ${(cx - r * 0.58).toFixed(1)} ${(cy - r * 0.72).toFixed(1)}, ${(cx - r * 0.82).toFixed(1)} ${(cy - r * 0.45).toFixed(1)}, ${(cx - r * 0.96).toFixed(1)} ${(cy - r * 0.05).toFixed(1)} Z`
      : hairVariant === 1
        ? `M ${(cx - r * 1.02).toFixed(1)} ${(cy + r * 0.72).toFixed(1)} C ${(cx - r * 1.16).toFixed(1)} ${(cy - r * 1.22).toFixed(1)}, ${(cx + r * 1.16).toFixed(1)} ${(cy - r * 1.22).toFixed(1)}, ${(cx + r * 1.04).toFixed(1)} ${(cy + r * 0.68).toFixed(1)} L ${(cx + r * 0.76).toFixed(1)} ${(cy + r * 0.34).toFixed(1)} C ${(cx + r * 0.72).toFixed(1)} ${(cy - r * 0.68).toFixed(1)}, ${(cx - r * 0.72).toFixed(1)} ${(cy - r * 0.62).toFixed(1)}, ${(cx - r * 0.76).toFixed(1)} ${(cy + r * 0.4).toFixed(1)} Z`
        : hairVariant === 2
          ? `M ${(cx - r * 0.98).toFixed(1)} ${(cy - r * 0.02).toFixed(1)} C ${(cx - r * 1.18).toFixed(1)} ${(cy - r * 0.88).toFixed(1)}, ${(cx - r * 0.52).toFixed(1)} ${(cy - r * 1.3).toFixed(1)}, ${(cx + r * 0.08).toFixed(1)} ${(cy - r * 1.16).toFixed(1)} C ${(cx + r * 0.58).toFixed(1)} ${(cy - r * 1.3).toFixed(1)}, ${(cx + r * 1.16).toFixed(1)} ${(cy - r * 0.85).toFixed(1)}, ${(cx + r * 0.96).toFixed(1)} ${(cy - r * 0.04).toFixed(1)} C ${(cx + r * 0.58).toFixed(1)} ${(cy - r * 0.68).toFixed(1)}, ${(cx - r * 0.52).toFixed(1)} ${(cy - r * 0.66).toFixed(1)}, ${(cx - r * 0.98).toFixed(1)} ${(cy - r * 0.02).toFixed(1)} Z`
          : `M ${(cx - r * 0.96).toFixed(1)} ${(cy - r * 0.05).toFixed(1)} C ${(cx - r * 1.08).toFixed(1)} ${(cy - r * 1.18).toFixed(1)}, ${(cx + r * 1.08).toFixed(1)} ${(cy - r * 1.18).toFixed(1)}, ${(cx + r * 0.96).toFixed(1)} ${(cy - r * 0.05).toFixed(1)} C ${(cx + r * 0.5).toFixed(1)} ${(cy - r * 0.75).toFixed(1)}, ${(cx - r * 0.5).toFixed(1)} ${(cy - r * 0.75).toFixed(1)}, ${(cx - r * 0.96).toFixed(1)} ${(cy - r * 0.05).toFixed(1)} Z`;

  // Ears positioned accurately around the cranial circumference
  const showLeftEar = sinY > -0.25;
  const showRightEar = sinY < 0.25;
  const earsMarkup = `${showLeftEar ? `<ellipse cx="${(cx - r * (0.86 - Math.max(0, -sinY) * 0.25)).toFixed(1)}" cy="${(browY + r * 0.26).toFixed(1)}" rx="${(r * 0.13).toFixed(1)}" ry="${(r * 0.26).toFixed(1)}" fill="${technique === 'blueprint' ? 'none' : skinShadow}" stroke="${inkStroke}" stroke-width="1.2" opacity="0.88" />` : ''}${showRightEar ? `<ellipse cx="${(cx + r * (0.86 - Math.max(0, sinY) * 0.25)).toFixed(1)}" cy="${(browY + r * 0.26).toFixed(1)}" rx="${(r * 0.13).toFixed(1)}" ry="${(r * 0.26).toFixed(1)}" fill="${technique === 'blueprint' ? 'none' : skinShadow}" stroke="${inkStroke}" stroke-width="1.2" opacity="0.88" />` : ''}`;

  // Facial features with true foreshortening & photorealistic catchlights (hidden when facing back)
  const eyeLeftScale = Math.max(0.2, Math.cos(yaw - 0.35));
  const eyeRightScale = Math.max(0.2, Math.cos(yaw + 0.35));
  const eyeSpread = r * 0.26 * Math.max(0.18, Math.abs(cosY));
  const eyeLX = cx + faceShift - eyeSpread * (isSide ? 0.2 : 1);
  const eyeRX = cx + faceShift + eyeSpread * (isSide ? 0.2 : 1);
  const eyeY = browY + r * 0.17;
  const noseTipX = cx + faceShift + sinY * r * 0.36;

  const headMethod: HeadConstructionMethod = ctx.headMethod ?? (technique === 'photoreal' ? 'asaro' : 'loomis');
  const expression: FacialExpression = ctx.expression ?? 'neutral';
  const azRad = ((ctx.lightAzimuthDeg ?? 315) * Math.PI) / 180;
  const elRad = ((ctx.lightElevationDeg ?? 38) * Math.PI) / 180;
  const lightX = Math.cos(azRad) * Math.cos(elRad);
  const lightY = -Math.sin(elRad);
  const lightZ = Math.sin(azRad) * Math.cos(elRad);

  const smileLift = expression === 'smile' ? -r * 0.08 : expression === 'serious' ? r * 0.05 : expression === 'surprised' ? r * 0.09 : 0;
  const browLift = expression === 'surprised' ? -r * 0.07 : expression === 'determined' || expression === 'serious' ? r * 0.05 : 0;

  // Dynamic expression-aware mouth & brow offsets
  const featuresMarkup = isBack
    ? ''
    : `<g>
  ${isPhotoreal ? `<ellipse cx="${(eyeLX).toFixed(1)}" cy="${(eyeY + r * 0.32).toFixed(1)}" rx="${(r * 0.26).toFixed(1)}" ry="${(r * 0.18).toFixed(1)}" fill="url(#karsaSubsurface)" /><ellipse cx="${(eyeRX).toFixed(1)}" cy="${(eyeY + r * 0.32).toFixed(1)}" rx="${(r * 0.26).toFixed(1)}" ry="${(r * 0.18).toFixed(1)}" fill="url(#karsaSubsurface)" />` : ''}
  <g stroke="${inkStroke}" stroke-linecap="round" stroke-linejoin="round" fill="none">
    ${eyeLeftScale > 0.25 || !isSide ? `<path d="M ${(eyeLX - r * 0.19 * eyeLeftScale).toFixed(1)} ${(browY + r * 0.01 + browLift).toFixed(1)} Q ${eyeLX.toFixed(1)} ${(browY - r * 0.08 + browLift * 0.6).toFixed(1)} ${(eyeLX + r * 0.19 * eyeLeftScale).toFixed(1)} ${(browY + r * 0.02 + (expression === 'determined' ? browLift * 1.4 : browLift)).toFixed(1)}" stroke-width="${isPhotoreal ? '2.4' : '3.2'}" />` : ''}
    ${eyeRightScale > 0.25 || !isSide ? `<path d="M ${(eyeRX - r * 0.19 * eyeRightScale).toFixed(1)} ${(browY + r * 0.02 + (expression === 'determined' ? browLift * 1.4 : browLift)).toFixed(1)} Q ${eyeRX.toFixed(1)} ${(browY - r * 0.08 + browLift * 0.6).toFixed(1)} ${(eyeRX + r * 0.19 * eyeRightScale).toFixed(1)} ${(browY + r * 0.01 + browLift).toFixed(1)}" stroke-width="${isPhotoreal ? '2.4' : '3.2'}" />` : ''}
    ${eyeLeftScale > 0.25 ? `<ellipse cx="${eyeLX.toFixed(1)}" cy="${eyeY.toFixed(1)}" rx="${(r * 0.11 * eyeLeftScale).toFixed(1)}" ry="${(r * (expression === 'surprised' ? 0.082 : 0.056)).toFixed(1)}" fill="#F8FAFC" stroke="${inkStroke}" stroke-width="1.2" /><circle cx="${eyeLX.toFixed(1)}" cy="${eyeY.toFixed(1)}" r="${(r * 0.044).toFixed(1)}" fill="${inkStroke}" />${isPhotoreal ? `<circle cx="${(eyeLX - r * 0.018).toFixed(1)}" cy="${(eyeY - r * 0.016).toFixed(1)}" r="${(r * 0.016).toFixed(1)}" fill="#FFFFFF" stroke="none" />` : ''}` : ''}
    ${eyeRightScale > 0.25 ? `<ellipse cx="${eyeRX.toFixed(1)}" cy="${eyeY.toFixed(1)}" rx="${(r * 0.11 * eyeRightScale).toFixed(1)}" ry="${(r * (expression === 'surprised' ? 0.082 : 0.056)).toFixed(1)}" fill="#F8FAFC" stroke="${inkStroke}" stroke-width="1.2" /><circle cx="${eyeRX.toFixed(1)}" cy="${eyeY.toFixed(1)}" r="${(r * 0.044).toFixed(1)}" fill="${inkStroke}" />${isPhotoreal ? `<circle cx="${(eyeRX - r * 0.018).toFixed(1)}" cy="${(eyeY - r * 0.016).toFixed(1)}" r="${(r * 0.016).toFixed(1)}" fill="#FFFFFF" stroke="none" />` : ''}` : ''}
    <!-- Nose Bridge + Keystone Plane -->
    <path d="M ${(cx + faceShift * 0.9).toFixed(1)} ${(browY + r * 0.08).toFixed(1)} L ${noseTipX.toFixed(1)} ${noseY.toFixed(1)} L ${(cx + faceShift * 0.92).toFixed(1)} ${(noseY + r * 0.07).toFixed(1)}" stroke-width="${isPhotoreal ? '1.3' : '2'}" />
    ${isPhotoreal ? `<path d="M ${(cx + faceShift * 0.85).toFixed(1)} ${(browY + r * 0.09).toFixed(1)} L ${(noseTipX - sinY * 2).toFixed(1)} ${(noseY - r * 0.06).toFixed(1)}" stroke="#FFF7ED" stroke-width="3" opacity="0.58" />` : ''}
    <!-- Mouth & Philtrum -->
    <path d="M ${(cx + faceShift - r * 0.22 * Math.max(0.3, Math.abs(cosY))).toFixed(1)} ${(mouthY + smileLift * 0.5).toFixed(1)} Q ${(cx + faceShift).toFixed(1)} ${(mouthY + r * 0.08 - smileLift).toFixed(1)} ${(cx + faceShift + r * 0.22 * Math.max(0.3, Math.abs(cosY))).toFixed(1)} ${(mouthY + smileLift * 0.5).toFixed(1)}" stroke-width="${isPhotoreal ? '1.8' : '2.2'}" />
    ${expression === 'surprised' ? `<ellipse cx="${(cx + faceShift).toFixed(1)}" cy="${(mouthY + r * 0.07).toFixed(1)}" rx="${(r * 0.08).toFixed(1)}" ry="${(r * 0.09).toFixed(1)}" fill="#6B3030" stroke="${inkStroke}" stroke-width="1.2" />` : ''}
    ${isPhotoreal ? `<ellipse cx="${(cx + faceShift).toFixed(1)}" cy="${(mouthY + r * 0.075 - smileLift * 0.5).toFixed(1)}" rx="${(r * 0.14 * Math.max(0.3, Math.abs(cosY))).toFixed(1)}" ry="${(r * 0.032).toFixed(1)}" fill="#C4786A" opacity="0.45" stroke="none" /><ellipse cx="${(cx + faceShift).toFixed(1)}" cy="${(mouthY + r * 0.08 - smileLift * 0.5).toFixed(1)}" rx="${(r * 0.06).toFixed(1)}" ry="${(r * 0.015).toFixed(1)}" fill="#FFFFFF" opacity="0.5" stroke="none" />` : ''}
  </g>
</g>`;

  // Asaro planar PBR facets shaded directly with Lambert + Blinn-Phong + Fresnel + AO
  const asaroOverlay = (isPhotoreal || headMethod === 'asaro' || technique === 'low-poly') && !isBack
    ? buildAsaroPlanesSvg(cx, cy, r, faceShift, browY, noseY, chinY, lightX, lightY, lightZ, skinShadow, technique === 'low-poly')
    : '';

  // Construction method overlay: Loomis / Asaro / Reilly / Bridgman Wedge / Hampton / Box / 68 Landmarks
  const guides = showGuides || technique === 'blueprint' || headMethod === 'landmarks-68' || headMethod === 'box' || headMethod === 'reilly' || headMethod === 'bridgman-wedge' || headMethod === 'hampton'
    ? `<g opacity="0.82" fill="none" stroke="${guideColor}" stroke-dasharray="5 4" stroke-width="1.2">
  <!-- Loomis Cranial Ball -->
  <circle cx="${cx.toFixed(1)}" cy="${cy.toFixed(1)}" r="${r.toFixed(1)}" />
  <ellipse cx="${sidePlaneX.toFixed(1)}" cy="${(cy + r * 0.03).toFixed(1)}" rx="${(r * 0.32).toFixed(1)}" ry="${(r * 0.64).toFixed(1)}" />
  <path d="M ${(cx + faceShift * 0.2).toFixed(1)} ${(cy - r * 1.05).toFixed(1)} Q ${(cx + faceShift * 1.05).toFixed(1)} ${(cy + r * 0.25).toFixed(1)} ${(cx + faceShift * 0.8).toFixed(1)} ${chinY.toFixed(1)}" stroke-dasharray="none" stroke-width="1.4" />
  <line x1="${(cx - r * 1.28).toFixed(1)}" y1="${(browY - r * 0.62 * persp.verticalSquash).toFixed(1)}" x2="${(cx + r * 1.28).toFixed(1)}" y2="${(browY - r * 0.62 * persp.verticalSquash).toFixed(1)}" />
  <line x1="${(cx - r * 1.32).toFixed(1)}" y1="${browY.toFixed(1)}" x2="${(cx + r * 1.32).toFixed(1)}" y2="${browY.toFixed(1)}" stroke-dasharray="none" />
  <line x1="${(cx - r * 1.25).toFixed(1)}" y1="${noseY.toFixed(1)}" x2="${(cx + r * 1.25).toFixed(1)}" y2="${noseY.toFixed(1)}" />
  <line x1="${(cx - r * 1.1).toFixed(1)}" y1="${chinY.toFixed(1)}" x2="${(cx + r * 1.1).toFixed(1)}" y2="${chinY.toFixed(1)}" />
  ${buildHeadMethodOverlaySvg(headMethod, cx, cy, r, yaw, persp.pitchBias, browY, noseY, mouthY, chinY, faceShift, guideColor, expression)}
  <text x="${(cx + r * 1.35).toFixed(1)}" y="${(browY - r * 0.6).toFixed(1)}" font-size="9" fill="${guideColor}" stroke="none" font-family="monospace">H</text>
  <text x="${(cx + r * 1.37).toFixed(1)}" y="${(browY + 3).toFixed(1)}" font-size="9" fill="${guideColor}" stroke="none" font-family="monospace">B</text>
  <text x="${(cx + r * 1.31).toFixed(1)}" y="${(noseY + 3).toFixed(1)}" font-size="9" fill="${guideColor}" stroke="none" font-family="monospace">N</text>
  <text x="${(cx + r * 1.15).toFixed(1)}" y="${(chinY + 3).toFixed(1)}" font-size="9" fill="${guideColor}" stroke="none" font-family="monospace">C</text>
  <text x="${(cx - r * 1.26).toFixed(1)}" y="${(cy - r * 1.08).toFixed(1)}" font-size="9" fill="${guideColor}" stroke="none" font-family="monospace">${direction} ${dirMeta.deg}° · ${headMethod} · ${perspective}</text>
</g>`
    : '';

  const freckleScatter = (isPhotoreal && !isBack)
    ? generateProceduralScatter(cx + faceShift * 0.7, noseY - r * 0.04, r * 0.38, 18, seed + 59)
      .map((pt) => `<circle cx="${pt.x.toFixed(1)}" cy="${pt.y.toFixed(1)}" r="${pt.r.toFixed(2)}" fill="#7C4327" opacity="${(pt.a * 0.45).toFixed(2)}" />`)
      .join('')
    : '';

  const strandHairSvg = (ctx.strandHair || isPhotoreal) && technique !== 'blueprint'
    ? generateStrandHairPaths(cx, cy, r, yaw, seed + 11, isPhotoreal ? 26 : 16, inkStroke)
    : '';

  const crossContourSvg = ctx.showCrossContour
    ? `<g fill="none" stroke="${secondary}" stroke-width="1" opacity="0.55">
  <ellipse cx="${cx.toFixed(1)}" cy="${(cy - r * 0.38).toFixed(1)}" rx="${(r * 0.84).toFixed(1)}" ry="${(r * 0.16).toFixed(1)}" />
  <ellipse cx="${(cx + faceShift * 0.25).toFixed(1)}" cy="${(browY + r * 0.18).toFixed(1)}" rx="${(r * 0.82).toFixed(1)}" ry="${(r * 0.2).toFixed(1)}" />
  <ellipse cx="${(cx + faceShift * 0.35).toFixed(1)}" cy="${(noseY + r * 0.24).toFixed(1)}" rx="${(r * 0.62).toFixed(1)}" ry="${(r * 0.15).toFixed(1)}" />
</g>`
    : '';

  const shW = r * 1.32 * persp.shoulderScale * (isSide ? 0.62 : 1);

  return `<g${getTechniqueFilterAttr(ctx)}>
  <circle cx="${cx.toFixed(1)}" cy="${(cy + r * 0.12).toFixed(1)}" r="${(r * 1.62).toFixed(1)}" fill="url(#karsaGlow)" />
  <path d="M ${(cx - shW).toFixed(1)} ${h} Q ${(cx - shW * 0.72).toFixed(1)} ${(cy + r * 1.72).toFixed(1)} ${(cx - r * 0.34).toFixed(1)} ${(cy + r * 1.56).toFixed(1)} L ${(cx + r * 0.34).toFixed(1)} ${(cy + r * 1.56).toFixed(1)} Q ${(cx + shW * 0.72).toFixed(1)} ${(cy + r * 1.72).toFixed(1)} ${(cx + shW).toFixed(1)} ${h} Z" fill="${isPhotoreal ? 'url(#karsaTorsoGrad)' : primary}" stroke="${inkStroke}" stroke-width="${strokeW}" />
  <path d="M ${(cx - r * 0.28).toFixed(1)} ${(cy + r * 1.12).toFixed(1)} L ${(cx - r * 0.34).toFixed(1)} ${(cy + r * 1.62).toFixed(1)} Q ${cx.toFixed(1)} ${(cy + r * 1.76).toFixed(1)} ${(cx + r * 0.34).toFixed(1)} ${(cy + r * 1.62).toFixed(1)} L ${(cx + r * 0.28).toFixed(1)} ${(cy + r * 1.12).toFixed(1)} Z" fill="${skinShadow}" stroke="${inkStroke}" stroke-width="1.2" />
  ${earsMarkup}
  <path d="M ${(cx - r * 0.86).toFixed(1)} ${(cy - r * 0.06).toFixed(1)} C ${(cx - r * 0.94).toFixed(1)} ${(cy - r * 1.12).toFixed(1)}, ${(cx + r * 0.94).toFixed(1)} ${(cy - r * 1.12).toFixed(1)}, ${(cx + r * 0.86).toFixed(1)} ${(cy - r * 0.06).toFixed(1)} C ${(cx + r * 0.84 + faceShift * 0.14).toFixed(1)} ${(cy + r * 0.56).toFixed(1)}, ${(cx + r * 0.62 + faceShift * 0.22).toFixed(1)} ${(cy + r * 1.06).toFixed(1)}, ${(cx + r * 0.26 + faceShift * 0.34).toFixed(1)} ${(chinY - r * 0.06).toFixed(1)} Q ${(cx + faceShift * 0.38).toFixed(1)} ${(chinY + r * 0.04).toFixed(1)} ${(cx - r * 0.26 + faceShift * 0.34).toFixed(1)} ${(chinY - r * 0.06).toFixed(1)} C ${(cx - r * 0.62 + faceShift * 0.22).toFixed(1)} ${(cy + r * 1.06).toFixed(1)}, ${(cx - r * 0.84 + faceShift * 0.14).toFixed(1)} ${(cy + r * 0.56).toFixed(1)}, ${(cx - r * 0.86).toFixed(1)} ${(cy - r * 0.06).toFixed(1)} Z" fill="${skinFill}" stroke="${inkStroke}" stroke-width="${strokeW}" />
  ${!isBack && shadeUrl ? `<path d="M ${(cx + faceShift * 0.6).toFixed(1)} ${browY.toFixed(1)} L ${(cx + r * 0.82).toFixed(1)} ${browY.toFixed(1)} L ${(cx + r * 0.68).toFixed(1)} ${noseY.toFixed(1)} L ${(cx + faceShift * 0.4).toFixed(1)} ${chinY.toFixed(1)} Z" fill="${shadeUrl}" opacity="0.34" />` : ''}
  ${asaroOverlay}
  ${freckleScatter}
  ${featuresMarkup}
  ${hairBackCover || `<path d="${hairPath}" fill="${technique === 'blueprint' ? 'none' : isPhotoreal ? 'url(#karsaHairSheen)' : ink}" stroke="${inkStroke}" stroke-width="${strokeW}" />`}
  ${strandHairSvg}
  ${hairVariant === 3 ? `<circle cx="${(cx - r * 0.15 * cosY).toFixed(1)}" cy="${(cy - r * 1.14).toFixed(1)}" r="${(r * 0.32).toFixed(1)}" fill="${technique === 'blueprint' ? 'none' : muted}" stroke="${inkStroke}" stroke-width="${strokeW}" />` : ''}
  ${crossContourSvg}
  ${guides}
</g>`;
}

/**
 * Full-Body Human Figure combining Proko Line of Action, 8-head proportion grid,
 * Bridgman ribcage/pelvis wedges, full 8-direction facing, and camera elevation perspective.
 */
export function buildLoomisFigureSvg(ctx: SceneDrawContext, overrideBounds?: { cx: number; topY: number; figH: number; showLabel?: boolean }): string {
  const { w, h, primary, secondary, ink, muted, showGuides, technique, seed } = ctx;
  const direction: Direction8 = ctx.direction ?? 'S';
  const perspective: CameraPerspective = ctx.perspective ?? 'eye-level';
  const dirMeta = DIRECTION_8_META[direction];
  const persp = getPerspectiveMetrics(perspective);
  const rng = createDeterministicStream(seed);

  const isTall = h > w;
  const cx = overrideBounds?.cx ?? (isTall ? w * 0.52 : w * 0.72);
  const topY = overrideBounds?.topY ?? (isTall ? h * 0.23 : h * 0.1);
  const figH = (overrideBounds?.figH ?? (isTall ? h * 0.68 : h * 0.8)) * Math.max(0.76, persp.verticalSquash);
  const heads = overrideBounds ? 8 : rng.next() > 0.72 ? 6 : 8;
  const hh = figH / heads;

  const yaw = dirMeta.yawRad;
  const sinY = Math.sin(yaw);
  const cosY = Math.cos(yaw);
  const isBack = cosY < -0.15;
  const widthFactor = 0.48 + 0.52 * Math.abs(cosY); // narrower in side profile E/W
  const tilt = (rng.next() - 0.5) * 0.12;
  const isPhotoreal = technique === 'photoreal';

  const guideColor = technique === 'blueprint' ? '#7DD3FC' : '#0284C7';
  const strokeC = technique === 'blueprint' ? '#38BDF8' : ink;
  const fillBody = technique === 'blueprint' ? 'none' : isPhotoreal ? 'url(#karsaTorsoGrad)' : primary;
  const fillPelvis = technique === 'blueprint' ? 'none' : secondary;
  const shadeUrl = getShadeOverlay(technique);

  const headCy = topY + hh * (0.52 * persp.headScale);
  const ribCy = topY + hh * (1.28 + 0.9 * persp.headScale);
  const pelvisCy = ribCy + hh * (1.36 * (0.85 + 0.15 * persp.legScale));
  const shSpan = hh * 0.9 * widthFactor * persp.shoulderScale;
  const hipSpan = hh * 0.54 * widthFactor * persp.hipScale;
  const shL = { x: cx - shSpan, y: ribCy - hh * 0.62 - tilt * hh * 2 };
  const shR = { x: cx + shSpan, y: ribCy - hh * 0.62 + tilt * hh * 2 };
  const hipL = { x: cx - hipSpan, y: pelvisCy + tilt * hh * 2 };
  const hipR = { x: cx + hipSpan, y: pelvisCy - tilt * hh * 2 };
  const strideOffset = sinY * hh * 0.35;
  const legEndY = Math.min(topY + figH, pelvisCy + (topY + figH - pelvisCy) * Math.min(1, 0.72 + 0.28 * persp.legScale));
  const footL = { x: cx - hipSpan * 0.85 - strideOffset, y: legEndY };
  const footR = { x: cx + hipSpan * 0.95 + strideOffset, y: legEndY - hh * 0.06 };
  const kneeL = { x: (hipL.x + footL.x) * 0.5 - sinY * hh * 0.12, y: (pelvisCy + legEndY) * 0.52 };
  const kneeR = { x: (hipR.x + footR.x) * 0.5 + sinY * hh * 0.14, y: (pelvisCy + legEndY) * 0.5 };
  const elbowL = { x: shL.x - hh * 0.28 * widthFactor - sinY * hh * 0.12, y: shL.y + hh * 1.24 * (0.85 + 0.15 * persp.legScale) };
  const handL = { x: elbowL.x + hh * 0.12 * widthFactor + sinY * hh * 0.22, y: elbowL.y + hh * 1.08 * (0.85 + 0.15 * persp.legScale) };
  const elbowR = { x: shR.x + hh * 0.32 * widthFactor + sinY * hh * 0.12, y: shR.y + hh * 1.18 * (0.85 + 0.15 * persp.legScale) };
  const handR = { x: elbowR.x - hh * 0.16 * widthFactor - sinY * hh * 0.12, y: elbowR.y + hh * 1.02 * (0.85 + 0.15 * persp.legScale) };

  const gridLines: string[] = [];
  if (!overrideBounds && (showGuides || technique === 'blueprint')) {
    for (let i = 0; i <= heads; i++) {
      const y = topY + i * hh;
      gridLines.push(`<line x1="${(cx - hh * 1.65).toFixed(1)}" y1="${y.toFixed(1)}" x2="${(cx + hh * 1.65).toFixed(1)}" y2="${y.toFixed(1)}" stroke="${guideColor}" stroke-width="0.9" stroke-dasharray="4 4" opacity="0.6" />`);
      gridLines.push(`<text x="${(cx + hh * 1.72).toFixed(1)}" y="${(y + 3).toFixed(1)}" font-size="9" fill="${guideColor}" font-family="monospace">${i}</text>`);
    }
  }

  // Front/Back depth sorting: put facing side on top so E/W profiles overlap cleanly
  const backHeadMark = isBack
    ? `<path d="M ${(cx - hh * 0.36).toFixed(1)} ${(headCy - hh * 0.1).toFixed(1)} A ${(hh * 0.36).toFixed(1)} ${(hh * 0.48).toFixed(1)} 0 1 1 ${(cx + hh * 0.36).toFixed(1)} ${(headCy - hh * 0.1).toFixed(1)} Q ${cx.toFixed(1)} ${(headCy + hh * 0.42).toFixed(1)} ${(cx - hh * 0.36).toFixed(1)} ${(headCy - hh * 0.1).toFixed(1)} Z" fill="${ink}" opacity="0.88" />`
    : `<line x1="${(cx + sinY * hh * 0.24 - hh * 0.28).toFixed(1)}" y1="${(headCy + persp.pitchBias * hh * 0.2).toFixed(1)}" x2="${(cx + sinY * hh * 0.24 + hh * 0.28).toFixed(1)}" y2="${(headCy + persp.pitchBias * hh * 0.2).toFixed(1)}" stroke="${guideColor}" stroke-width="1" /><line x1="${(cx + sinY * hh * 0.28).toFixed(1)}" y1="${(headCy - hh * 0.45).toFixed(1)}" x2="${(cx + sinY * hh * 0.28).toFixed(1)}" y2="${(headCy + hh * 0.45).toFixed(1)}" stroke="${guideColor}" stroke-width="1" />`;

  const bodyMethod: BodyConstructionMethod = ctx.bodyMethod ?? 'bridgman';
  const bodyOverlay = buildBodyMethodOverlaySvg(
    bodyMethod,
    cx,
    headCy,
    ribCy,
    pelvisCy,
    hh,
    widthFactor * persp.shoulderScale,
    shL, shR, elbowL, elbowR, handL, handR,
    hipL, hipR, kneeL, kneeR, footL, footR,
    guideColor, secondary, muted, strokeC,
  );
  const crossContourBody = ctx.showCrossContour
    ? `<g fill="none" stroke="${secondary}" stroke-width="0.9" opacity="0.52">
  <ellipse cx="${cx.toFixed(1)}" cy="${(ribCy - hh * 0.25).toFixed(1)}" rx="${(hh * 0.72 * widthFactor * persp.shoulderScale).toFixed(1)}" ry="${(hh * 0.18).toFixed(1)}" />
  <ellipse cx="${cx.toFixed(1)}" cy="${(ribCy + hh * 0.35).toFixed(1)}" rx="${(hh * 0.56 * widthFactor).toFixed(1)}" ry="${(hh * 0.14).toFixed(1)}" />
  <ellipse cx="${cx.toFixed(1)}" cy="${pelvisCy.toFixed(1)}" rx="${(hh * 0.62 * widthFactor).toFixed(1)}" ry="${(hh * 0.15).toFixed(1)}" />
</g>`
    : '';

  return `<g${overrideBounds ? '' : getTechniqueFilterAttr(ctx)}>
  <ellipse cx="${cx.toFixed(1)}" cy="${(topY + figH + 4).toFixed(1)}" rx="${(hh * 1.25).toFixed(1)}" ry="${(hh * persp.shadowOffsetY).toFixed(1)}" fill="${ink}" opacity="0.2" />
  ${gridLines.join('')}
  ${!overrideBounds && (showGuides || technique === 'blueprint') ? `<path d="M ${cx.toFixed(1)} ${topY.toFixed(1)} Q ${(cx + hh * 0.5).toFixed(1)} ${ribCy.toFixed(1)} ${(cx - hh * 0.12).toFixed(1)} ${pelvisCy.toFixed(1)} T ${footR.x.toFixed(1)} ${footR.y.toFixed(1)}" fill="none" stroke="${secondary}" stroke-width="1.5" stroke-dasharray="6 4" opacity="0.72" />` : ''}
  <!-- Legs & Arms -->
  <g stroke="${strokeC}" stroke-width="${(hh * 0.23).toFixed(1)}" stroke-linecap="round" stroke-linejoin="round" fill="none">
    <path d="M ${hipL.x.toFixed(1)} ${hipL.y.toFixed(1)} L ${kneeL.x.toFixed(1)} ${kneeL.y.toFixed(1)} L ${footL.x.toFixed(1)} ${footL.y.toFixed(1)}" opacity="${sinY > 0.2 ? '0.68' : '0.9'}" />
    <path d="M ${hipR.x.toFixed(1)} ${hipR.y.toFixed(1)} L ${kneeR.x.toFixed(1)} ${kneeR.y.toFixed(1)} L ${footR.x.toFixed(1)} ${footR.y.toFixed(1)}" opacity="${sinY < -0.2 ? '0.68' : '0.94'}" />
    <path d="M ${shL.x.toFixed(1)} ${shL.y.toFixed(1)} L ${elbowL.x.toFixed(1)} ${elbowL.y.toFixed(1)} L ${handL.x.toFixed(1)} ${handL.y.toFixed(1)}" opacity="${sinY > 0.2 ? '0.72' : '0.92'}" />
    <path d="M ${shR.x.toFixed(1)} ${shR.y.toFixed(1)} L ${elbowR.x.toFixed(1)} ${elbowR.y.toFixed(1)} L ${handR.x.toFixed(1)} ${handR.y.toFixed(1)}" opacity="${sinY < -0.2 ? '0.72' : '0.96'}" />
  </g>
  <!-- Bridgman Ribcage & Pelvis Wedges -->
  <ellipse cx="${cx.toFixed(1)}" cy="${ribCy.toFixed(1)}" rx="${(hh * 0.72 * widthFactor * persp.shoulderScale).toFixed(1)}" ry="${(hh * 0.85).toFixed(1)}" fill="${fillBody}" stroke="${strokeC}" stroke-width="${isPhotoreal ? '1.1' : '1.8'}" />
  ${isBack ? `<line x1="${cx.toFixed(1)}" y1="${(ribCy - hh * 0.72).toFixed(1)}" x2="${cx.toFixed(1)}" y2="${(ribCy + hh * 0.7).toFixed(1)}" stroke="${strokeC}" stroke-width="1" opacity="0.45" />` : ''}
  ${shadeUrl ? `<ellipse cx="${cx.toFixed(1)}" cy="${ribCy.toFixed(1)}" rx="${(hh * 0.72 * widthFactor).toFixed(1)}" ry="${(hh * 0.85).toFixed(1)}" fill="${shadeUrl}" />` : ''}
  <polygon points="${(hipL.x - hh * 0.12).toFixed(1)},${(pelvisCy - hh * 0.32).toFixed(1)} ${(hipR.x + hh * 0.12).toFixed(1)},${(pelvisCy - hh * 0.32).toFixed(1)} ${(hipR.x + hh * 0.04).toFixed(1)},${(pelvisCy + hh * 0.42).toFixed(1)} ${(hipL.x - hh * 0.04).toFixed(1)},${(pelvisCy + hh * 0.42).toFixed(1)}" fill="${fillPelvis}" stroke="${strokeC}" stroke-width="${isPhotoreal ? '1.1' : '1.8'}" />
  ${bodyOverlay}
  ${crossContourBody}
  <!-- Joint Landmarks -->
  <g fill="${muted}" stroke="${strokeC}" stroke-width="1">
    <circle cx="${shL.x.toFixed(1)}" cy="${shL.y.toFixed(1)}" r="${(hh * 0.13).toFixed(1)}" />
    <circle cx="${shR.x.toFixed(1)}" cy="${shR.y.toFixed(1)}" r="${(hh * 0.13).toFixed(1)}" />
    <circle cx="${kneeL.x.toFixed(1)}" cy="${kneeL.y.toFixed(1)}" r="${(hh * 0.11).toFixed(1)}" />
    <circle cx="${kneeR.x.toFixed(1)}" cy="${kneeR.y.toFixed(1)}" r="${(hh * 0.11).toFixed(1)}" />
  </g>
  <!-- Head with 8-direction yaw & camera perspective foreshortening -->
  <ellipse cx="${cx.toFixed(1)}" cy="${headCy.toFixed(1)}" rx="${(hh * 0.36 * persp.headScale).toFixed(1)}" ry="${(hh * 0.48 * persp.headScale * (perspective === 'top-down' ? 0.86 : 1)).toFixed(1)}" fill="${technique === 'blueprint' ? 'none' : isPhotoreal ? 'url(#karsaSkinLight)' : '#E6B89C'}" stroke="${strokeC}" stroke-width="${isPhotoreal ? '1.1' : '1.8'}" />
  ${backHeadMark}
  ${overrideBounds?.showLabel ? `<line x1="${(cx - hh * 1.8).toFixed(1)}" y1="${(topY + figH * persp.horizonRatio).toFixed(1)}" x2="${(cx + hh * 1.8).toFixed(1)}" y2="${(topY + figH * persp.horizonRatio).toFixed(1)}" stroke="${muted}" stroke-width="0.6" stroke-dasharray="2 3" opacity="0.45" /><text x="${cx.toFixed(1)}" y="${(topY + figH + 22).toFixed(1)}" text-anchor="middle" font-size="11" font-weight="700" fill="${ink}" font-family="monospace">${direction} · ${dirMeta.deg}°</text>` : ''}
</g>`;
}

/**
 * 8-Direction Game Sprite Sheet Turnaround (4x2 atlas inspired by GAlbanese09/spritebrew).
 */
export function build8DirectionSpriteSheetSvg(ctx: SceneDrawContext): string {
  const { w, h, ink, muted, surface } = ctx;
  const cols = 4;
  const rows = 2;
  const padX = w * 0.04;
  const topOffset = h > w ? h * 0.25 : h * 0.275;
  const gridW = w - padX * 2;
  const gridH = h - topOffset - h * 0.05;
  const cellW = gridW / cols;
  const cellH = gridH / rows;

  const cells = DIRECTION_8_ANGLES.map((dir, i) => {
    const col = i % cols;
    const row = Math.floor(i / cols);
    const x = padX + col * cellW;
    const y = topOffset + row * cellH;
    const figMarkup = buildLoomisFigureSvg(
      { ...ctx, direction: dir, showGuides: false },
      { cx: x + cellW * 0.5, topY: y + cellH * 0.08, figH: cellH * 0.72, showLabel: true },
    );
    return `<g>
  <rect x="${(x + 3).toFixed(1)}" y="${(y + 3).toFixed(1)}" width="${(cellW - 6).toFixed(1)}" height="${(cellH - 6).toFixed(1)}" rx="8" fill="${surface}" fill-opacity="0.55" stroke="${muted}" stroke-opacity="0.3" />
  ${figMarkup}
</g>`;
  }).join('\n');

  const methodTag = [ctx.headMethod, ctx.bodyMethod].filter(Boolean).join('/');
  return `<g>
  <text x="${padX.toFixed(1)}" y="${(topOffset - 9).toFixed(1)}" font-size="11" font-weight="600" fill="${muted}" font-family="monospace">8-DIR TURNAROUND ATLAS · ${(ctx.perspective ?? 'eye-level').toUpperCase()}${methodTag ? ` · ${methodTag.toUpperCase()}` : ''}</text>
  ${cells}
</g>`;
}

/**
 * 3x3 Contact Sheet Grid Collage (inspired by gqgs/3x3-generator).
 * Showcases 9 distinct combinations of camera directions & drawing techniques from one seed.
 */
export function compose3x3GridSvg(ctx: SceneDrawContext): string {
  const cellSize = 240;
  const total = cellSize * 3;
  const dirs: Direction8[] = ['S', 'SE', 'E', 'NE', 'N', 'NW', 'W', 'SW', 'S'];
  const techs: DrawingTechnique[] = ['photoreal', 'clean', 'cel', 'hatching', 'halftone', 'blueprint', 'kuwahara', 'watercolor', 'stipple'];
  const rot = Math.abs(ctx.seed || 0) % 2;
  const pickedTechs = rot === 1
    ? [...techs.slice(0, 8), 'low-poly' as DrawingTechnique]
    : techs;
  const cells = dirs.map((dir, i) => {
    const col = i % 3;
    const row = Math.floor(i / 3);
    const x = col * cellSize;
    const y = row * cellSize;
    const tech = pickedTechs[i];
    const fig = buildLoomisFigureSvg(
      { ...ctx, w: cellSize, h: cellSize, direction: dir, technique: tech, showGuides: i === 8 },
      { cx: x + cellSize * 0.5, topY: y + 20, figH: cellSize - 56, showLabel: false },
    );
    return `<g>
  <rect x="${x + 2}" y="${y + 2}" width="${cellSize - 4}" height="${cellSize - 4}" rx="8" fill="${tech === 'blueprint' ? '#0C2340' : ctx.surface}" stroke="${ctx.muted}" stroke-opacity="0.3" />
  ${fig}
  <text x="${x + cellSize * 0.5}" y="${y + cellSize - 12}" text-anchor="middle" font-size="10" font-weight="700" fill="${tech === 'blueprint' ? '#7DD3FC' : ctx.ink}" font-family="monospace">${dir} · ${tech}</text>
</g>`;
  }).join('\n');

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${total} ${total}" width="${total}" height="${total}" role="img" aria-label="3x3 Character Study Sheet">
${buildTechniqueDefs(ctx)}
<rect width="${total}" height="${total}" fill="${ctx.bg}" />
${cells}
</svg>`;
}

export function buildProceduralSceneSvg(ctx: SceneDrawContext): string {
  const { w, h, scene, seed, primary, secondary, ink, muted, technique } = ctx;
  const rng = createDeterministicStream(seed);
  const shadeUrl = getShadeOverlay(technique);
  const gridOverlay = ctx.perspectiveGrid && ctx.perspectiveGrid !== 'none'
    ? buildPerspectiveGridSvg(w, h, ctx.perspectiveGrid, muted)
    : '';
  const atmosOverlay = ctx.showAtmosphere
    ? `<rect width="${w}" height="${h}" fill="url(#karsaAtmosHaze)" pointer-events="none" />`
    : '';
  const wrap = (inner: string) => `${gridOverlay}${inner}${atmosOverlay}`;

  if (scene === 'loomis-portrait') return wrap(buildLoomisPortraitSvg(ctx));
  if (scene === 'loomis-figure') return wrap(buildLoomisFigureSvg(ctx));
  if (scene === 'sprite-sheet-8dir') return wrap(build8DirectionSpriteSheetSvg(ctx));
  if (scene === 'lsystem-nature') return wrap(buildLSystemNatureSvg(ctx));
  if (scene === 'wfc-city') return wrap(buildWfcCitySvg(ctx));
  if (scene === 'sdf-sculpture') return wrap(buildSdfSculptureSvg(ctx));
  if (scene === 'parallax-scene') return wrap(buildParallaxSceneSvg(ctx));
  if (scene === 'game-props') return wrap(buildGamePropsSvg(ctx));
  if (scene === 'game-hud') return wrap(buildGameHudSvg(ctx));

  if (scene === 'cityscape') {
    const buildings: string[] = [];
    const count = 14;
    const bw = w / count;
    for (let i = 0; i < count; i++) {
      const x = i * bw - 4;
      const heightRatio = 0.24 + rng.next() * 0.5;
      const bh = h * heightRatio;
      const y = h - bh;
      const col = i % 3 === 0 ? ink : i % 3 === 1 ? primary : muted;
      buildings.push(`<rect x="${x.toFixed(1)}" y="${y.toFixed(1)}" width="${(bw + 8).toFixed(1)}" height="${bh.toFixed(1)}" fill="${col}" opacity="${(0.55 + rng.next() * 0.38).toFixed(2)}" />`);
      for (let wy = y + 18; wy < h - 30; wy += 24) {
        if (rng.next() > 0.38) {
          buildings.push(`<rect x="${(x + 12).toFixed(1)}" y="${wy.toFixed(1)}" width="${(bw * 0.52).toFixed(1)}" height="5" rx="2" fill="${secondary}" opacity="${(0.35 + rng.next() * 0.55).toFixed(2)}" />`);
        }
      }
    }
    const moonX = w * (0.62 + rng.next() * 0.22);
    const moonY = h * (0.2 + rng.next() * 0.14);
    return wrap(`<g>
  <circle cx="${moonX.toFixed(1)}" cy="${moonY.toFixed(1)}" r="${(Math.min(w, h) * 0.16).toFixed(1)}" fill="url(#karsaGlow)" />
  <circle cx="${moonX.toFixed(1)}" cy="${moonY.toFixed(1)}" r="${(Math.min(w, h) * 0.095).toFixed(1)}" fill="${secondary}" opacity="0.92" />
  ${buildings.join('\n  ')}
  ${shadeUrl ? `<rect width="${w}" height="${h}" fill="${shadeUrl}" opacity="0.4" />` : ''}
</g>`);
  }

  if (scene === 'ocean-sunset') {
    const sunX = w * (0.6 + rng.next() * 0.22);
    const horY = h * 0.6;
    const r = Math.min(w, h) * 0.19;
    const ripples: string[] = [];
    for (let i = 0; i < 9; i++) {
      const ry = horY + 14 + i * ((h - horY - 18) / 9);
      const rw = r * (1.8 - i * 0.12) * (0.85 + rng.next() * 0.3);
      ripples.push(`<rect x="${(sunX - rw / 2).toFixed(1)}" y="${ry.toFixed(1)}" width="${rw.toFixed(1)}" height="5" rx="2.5" fill="${secondary}" opacity="${(0.72 - i * 0.06).toFixed(2)}" />`);
    }
    return wrap(`<g>
  <circle cx="${sunX.toFixed(1)}" cy="${(horY - r * 0.28).toFixed(1)}" r="${(r * 1.45).toFixed(1)}" fill="url(#karsaGlow)" />
  <circle cx="${sunX.toFixed(1)}" cy="${(horY - r * 0.28).toFixed(1)}" r="${r.toFixed(1)}" fill="${primary}" />
  <rect x="0" y="${horY.toFixed(1)}" width="${w}" height="${(h - horY).toFixed(1)}" fill="${ink}" opacity="0.88" />
  <path d="M0 ${horY.toFixed(1)} Q ${(w * 0.25).toFixed(1)} ${(horY - 22).toFixed(1)} ${(w * 0.5).toFixed(1)} ${horY.toFixed(1)} T ${w} ${(horY - 10).toFixed(1)} L ${w} ${h} L 0 ${h} Z" fill="${primary}" opacity="0.32" />
  ${ripples.join('\n  ')}
  <path d="M ${(w * 0.68).toFixed(1)} ${(h * 0.26).toFixed(1)} q 14 -12 28 0 q 14 -12 28 0" fill="none" stroke="${ink}" stroke-width="2" opacity="0.55" />
</g>`);
  }

  if (scene === 'botanical') {
    const leaves: string[] = [];
    const baseCx = w * 0.72;
    const count = 7;
    for (let i = 0; i < count; i++) {
      const angle = -70 + (i / (count - 1)) * 120 + (rng.next() - 0.5) * 14;
      const len = Math.min(w, h) * (0.34 + rng.next() * 0.24);
      const col = i % 2 === 0 ? primary : secondary;
      leaves.push(`<g transform="translate(${baseCx.toFixed(1)} ${(h * 0.96).toFixed(1)}) rotate(${angle.toFixed(1)})">
    <path d="M 0 0 C -34 ${(-len * 0.35).toFixed(1)}, -28 ${(-len * 0.82).toFixed(1)}, 0 ${(-len).toFixed(1)} C 28 ${(-len * 0.82).toFixed(1)}, 34 ${(-len * 0.35).toFixed(1)}, 0 0 Z" fill="${col}" opacity="${(0.65 + rng.next() * 0.28).toFixed(2)}" stroke="${ink}" stroke-width="${technique === 'cel' ? '2.2' : '0.8'}" />
    <line x1="0" y1="0" x2="0" y2="${(-len * 0.92).toFixed(1)}" stroke="${ctx.surface}" stroke-width="1.5" opacity="0.55" />
  </g>`);
    }
    return wrap(`<g>
  <circle cx="${baseCx.toFixed(1)}" cy="${(h * 0.45).toFixed(1)}" r="${(Math.min(w, h) * 0.36).toFixed(1)}" fill="url(#karsaGlow)" />
  ${leaves.join('\n  ')}
  ${shadeUrl ? `<rect width="${w}" height="${h}" fill="${shadeUrl}" opacity="0.3" />` : ''}
</g>`);
  }

  if (scene === 'isometric') {
    const blocks: string[] = [];
    const baseX = h > w ? w * 0.5 : w * 0.68;
    const baseY = h > w ? h * 0.64 : h * 0.66;
    const u = Math.min(w, h) * 0.088;
    const coords = [
      [-1, -1, 1.5], [0, -1, 2.4], [1, -1, 1.2],
      [-1, 0, 1.0], [0, 0, 1.9], [1, 0, 2.1],
      [0, 1, 0.85], [1, 1, 1.3],
    ];
    for (const [gx, gy, bhBase] of coords) {
      const bh = bhBase * (0.75 + rng.next() * 0.5) * u;
      const sx = baseX + (gx - gy) * u * 1.15;
      const sy = baseY + (gx + gy) * u * 0.6;
      const top = `<polygon points="${sx},${sy - bh} ${sx + u},${sy - u * 0.52 - bh} ${sx},${sy - u * 1.04 - bh} ${sx - u},${sy - u * 0.52 - bh}" fill="${secondary}" opacity="0.92" stroke="${ink}" stroke-width="1" />`;
      const left = `<polygon points="${sx - u},${sy - u * 0.52 - bh} ${sx},${sy - bh} ${sx},${sy} ${sx - u},${sy - u * 0.52}" fill="${primary}" stroke="${ink}" stroke-width="1" />`;
      const right = `<polygon points="${sx},${sy - bh} ${sx + u},${sy - u * 0.52 - bh} ${sx + u},${sy - u * 0.52} ${sx},${sy}" fill="${ink}" opacity="0.82" stroke="${ink}" stroke-width="1" />`;
      blocks.push(`<g>${left}${right}${top}</g>`);
    }
    return wrap(`<g>${blocks.join('\n')}</g>`);
  }

  if (scene === 'emblem') {
    const cx = h > w ? w * 0.5 : w * 0.72;
    const cy = h > w ? h * 0.56 : h * 0.5;
    const r = Math.min(w, h) * 0.28;
    const sides = 5 + Math.floor(rng.next() * 4);
    const pts: string[] = [];
    for (let i = 0; i < sides; i++) {
      const a = (i / sides) * Math.PI * 2 - Math.PI / 2;
      pts.push(`${(cx + Math.cos(a) * r).toFixed(1)},${(cy + Math.sin(a) * r).toFixed(1)}`);
    }
    return wrap(`<g>
  <circle cx="${cx.toFixed(1)}" cy="${cy.toFixed(1)}" r="${(r * 1.25).toFixed(1)}" fill="none" stroke="${primary}" stroke-width="3" opacity="0.35" stroke-dasharray="10 6" />
  <polygon points="${pts.join(' ')}" fill="${primary}" stroke="${ink}" stroke-width="2.5" opacity="0.92" />
  <circle cx="${cx.toFixed(1)}" cy="${cy.toFixed(1)}" r="${(r * 0.54).toFixed(1)}" fill="${secondary}" stroke="${ctx.surface}" stroke-width="3" />
  <polygon points="${cx},${cy - r * 0.34} ${cx + r * 0.28},${cy + r * 0.2} ${cx - r * 0.28},${cy + r * 0.2}" fill="${ink}" />
</g>`);
  }

  if (scene === 'abstract-flow') {
    const ribbons: string[] = [];
    for (let i = 0; i < 6; i++) {
      const y0 = h * (0.14 + i * 0.14);
      const amp = 45 + rng.next() * 75;
      const col = i % 3 === 0 ? primary : i % 3 === 1 ? secondary : ink;
      ribbons.push(`<path d="M ${-40} ${y0.toFixed(1)} C ${(w * 0.3).toFixed(1)} ${(y0 - amp).toFixed(1)}, ${(w * 0.65).toFixed(1)} ${(y0 + amp).toFixed(1)}, ${(w + 40)} ${(y0 - amp * 0.4).toFixed(1)}" fill="none" stroke="${col}" stroke-width="${(18 + rng.next() * 28).toFixed(1)}" stroke-linecap="round" opacity="${(0.24 + rng.next() * 0.35).toFixed(2)}" />`);
    }
    return wrap(`<g>${ribbons.join('\n')}${shadeUrl ? `<rect width="${w}" height="${h}" fill="${shadeUrl}" opacity="0.25" />` : ''}</g>`);
  }

  const cx = w * (0.64 + rng.next() * 0.18);
  const cy = h * (0.3 + rng.next() * 0.18);
  const r = Math.min(w, h) * (0.16 + rng.next() * 0.08);
  const peakA = h * (0.5 + rng.next() * 0.14);
  const peakB = h * (0.62 + rng.next() * 0.12);
  return wrap(`<g>
  <circle cx="${cx.toFixed(1)}" cy="${cy.toFixed(1)}" r="${(r * 1.45).toFixed(1)}" fill="url(#karsaGlow)" />
  <circle cx="${cx.toFixed(1)}" cy="${cy.toFixed(1)}" r="${r.toFixed(1)}" fill="${primary}" opacity="0.92" />
  <path d="M0 ${(h * 0.76).toFixed(1)} Q ${(w * 0.25).toFixed(1)} ${peakA.toFixed(1)} ${(w * 0.56).toFixed(1)} ${(h * 0.72).toFixed(1)} T ${w} ${(h * 0.66).toFixed(1)} L ${w} ${h} L 0 ${h} Z" fill="${muted}" opacity="0.34" />
  <path d="M0 ${(h * 0.84).toFixed(1)} Q ${(w * 0.36).toFixed(1)} ${peakB.toFixed(1)} ${(w * 0.72).toFixed(1)} ${(h * 0.81).toFixed(1)} T ${w} ${(h * 0.75).toFixed(1)} L ${w} ${h} L 0 ${h} Z" fill="${ink}" opacity="0.88" />
  ${shadeUrl ? `<rect width="${w}" height="${h}" fill="${shadeUrl}" opacity="0.28" />` : ''}
</g>`);
}

// ════════════════════════════════════════════════════════════════════════════
// DOMAIN 1: 68 Facial Landmarks + Asaro Planes + Multi-Method Head Construction
// ════════════════════════════════════════════════════════════════════════════

export interface Point2D {
  x: number;
  y: number;
}

/**
 * Generates 68 anatomically ordered facial landmarks (jaw 0..16, brows 17..26,
 * nose 27..35, eyes 36..47, mouth 48..67) with yaw rotation, pitch foreshortening,
 * and procedural expression morphing.
 */
export function generateFaceLandmarks68(
  cx: number,
  cy: number,
  r: number,
  yawRad = 0,
  pitchBias = 0,
  expression: FacialExpression = 'neutral',
): Point2D[] {
  const sinY = Math.sin(yawRad);
  const cosY = Math.cos(yawRad);
  const shift = sinY * r * 0.65;
  const xScale = Math.max(0.28, Math.abs(cosY));
  const browY = cy + pitchBias * r * 0.5;
  const noseY = browY + r * 0.58;
  const mouthY = browY + r * 0.92;
  const chinY = cy + r * 1.48;
  const bLift = expression === 'surprised' ? -r * 0.08 : expression === 'serious' || expression === 'determined' ? r * 0.05 : 0;
  const mSmile = expression === 'smile' ? -r * 0.08 : expression === 'serious' ? r * 0.04 : 0;
  const pts: Point2D[] = [];

  // 0..16 Jaw contour
  for (let i = 0; i < 17; i++) {
    const t = i / 16;
    const ang = Math.PI * (0.08 + t * 0.84);
    pts.push({
      x: cx + Math.cos(ang) * r * 0.86 + shift * 0.25 * Math.sin(t * Math.PI),
      y: cy + Math.sin(ang) * (chinY - cy) * 0.96,
    });
  }
  // 17..21 Left brow & 22..26 Right brow
  for (let i = 0; i < 5; i++) {
    const t = i / 4;
    pts.push({ x: cx + shift - r * (0.52 - t * 0.34) * xScale, y: browY - Math.sin(t * Math.PI) * r * 0.07 + bLift });
  }
  for (let i = 0; i < 5; i++) {
    const t = i / 4;
    pts.push({ x: cx + shift + r * (0.18 + t * 0.34) * xScale, y: browY - Math.sin(t * Math.PI) * r * 0.07 + bLift });
  }
  // 27..30 Nose bridge & 31..35 Nose base
  for (let i = 0; i < 4; i++) {
    pts.push({ x: cx + shift + sinY * r * 0.08 * i, y: browY + r * 0.1 + i * r * 0.15 });
  }
  for (let i = 0; i < 5; i++) {
    const u = (i - 2) / 2;
    pts.push({ x: cx + shift + sinY * r * 0.3 + u * r * 0.18 * xScale, y: noseY + Math.abs(u) * r * 0.03 });
  }
  // 36..41 Left eye & 42..47 Right eye
  const eyeOpen = expression === 'surprised' ? r * 0.09 : r * 0.055;
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2;
    pts.push({ x: cx + shift - r * 0.28 * xScale + Math.cos(a) * r * 0.12 * xScale, y: browY + r * 0.18 + Math.sin(a) * eyeOpen });
  }
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2;
    pts.push({ x: cx + shift + r * 0.28 * xScale + Math.cos(a) * r * 0.12 * xScale, y: browY + r * 0.18 + Math.sin(a) * eyeOpen });
  }
  // 48..59 Outer mouth & 60..67 Inner mouth
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2;
    const cornerLift = Math.abs(Math.cos(a)) * mSmile;
    pts.push({ x: cx + shift + Math.cos(a) * r * 0.24 * xScale, y: mouthY + Math.sin(a) * r * (expression === 'surprised' ? 0.09 : 0.05) + cornerLift });
  }
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2;
    pts.push({ x: cx + shift + Math.cos(a) * r * 0.14 * xScale, y: mouthY + Math.sin(a) * r * (expression === 'surprised' ? 0.05 : 0.02) + mSmile * 0.5 });
  }
  return pts;
}

function buildAsaroPlanesSvg(
  cx: number,
  cy: number,
  r: number,
  faceShift: number,
  browY: number,
  noseY: number,
  chinY: number,
  lx: number,
  ly: number,
  lz: number,
  shadowHex: string,
  lowPoly: boolean,
): string {
  const facets: Array<{ pts: string; nx: number; ny: number; nz: number }> = [
    // Forehead left/right planes
    { pts: `${(cx - r * 0.65).toFixed(1)},${(cy - r * 0.62).toFixed(1)} ${(cx + faceShift * 0.4).toFixed(1)},${(cy - r * 0.72).toFixed(1)} ${(cx + faceShift * 0.6).toFixed(1)},${browY.toFixed(1)} ${(cx - r * 0.74).toFixed(1)},${(browY + r * 0.04).toFixed(1)}`, nx: -0.4, ny: -0.35, nz: 0.85 },
    { pts: `${(cx + faceShift * 0.4).toFixed(1)},${(cy - r * 0.72).toFixed(1)} ${(cx + r * 0.66).toFixed(1)},${(cy - r * 0.58).toFixed(1)} ${(cx + r * 0.78).toFixed(1)},${(browY + r * 0.06).toFixed(1)} ${(cx + faceShift * 0.6).toFixed(1)},${browY.toFixed(1)}`, nx: 0.48, ny: -0.32, nz: 0.82 },
    // Cheek left/right planes
    { pts: `${(cx - r * 0.76).toFixed(1)},${(browY + r * 0.1).toFixed(1)} ${(cx + faceShift * 0.5).toFixed(1)},${(browY + r * 0.12).toFixed(1)} ${(cx + faceShift * 0.4).toFixed(1)},${chinY.toFixed(1)} ${(cx - r * 0.55).toFixed(1)},${(noseY + r * 0.25).toFixed(1)}`, nx: -0.58, ny: 0.18, nz: 0.79 },
    { pts: `${(cx + faceShift * 0.5).toFixed(1)},${(browY + r * 0.12).toFixed(1)} ${(cx + r * 0.78).toFixed(1)},${(browY + r * 0.1).toFixed(1)} ${(cx + r * 0.64).toFixed(1)},${(noseY + r * 0.22).toFixed(1)} ${(cx + faceShift * 0.4).toFixed(1)},${chinY.toFixed(1)}`, nx: 0.62, ny: 0.22, nz: 0.75 },
    // Chin plane
    { pts: `${(cx + faceShift * 0.2 - r * 0.28).toFixed(1)},${(noseY + r * 0.36).toFixed(1)} ${(cx + faceShift * 0.2 + r * 0.28).toFixed(1)},${(noseY + r * 0.36).toFixed(1)} ${(cx + faceShift * 0.35).toFixed(1)},${chinY.toFixed(1)}`, nx: 0.0, ny: 0.52, nz: 0.85 },
  ];
  return `<g>${facets.map((f) => {
    const shade = computePbrShading(f.nx, f.ny, f.nz, lx, ly, lz, 0, 0, 1, 22, 0.88, 0.22);
    const fill = shade.total > 0.62 ? '#FFFFFF' : shadowHex;
    const op = lowPoly ? 0.34 : Math.abs(shade.total - 0.56) * 0.58;
    const stroke = lowPoly ? ` stroke="#0F172A" stroke-opacity="0.22" stroke-width="0.9"` : '';
    return `<polygon points="${f.pts}" fill="${fill}" opacity="${Math.max(0.06, Math.min(0.45, op)).toFixed(2)}"${stroke} />`;
  }).join('')}</g>`;
}

function buildHeadMethodOverlaySvg(
  method: HeadConstructionMethod,
  cx: number,
  cy: number,
  r: number,
  yaw: number,
  pitchBias: number,
  browY: number,
  noseY: number,
  mouthY: number,
  chinY: number,
  faceShift: number,
  color: string,
  expression: FacialExpression,
): string {
  if (method === 'reilly') {
    return `<g stroke="${color}" fill="none" stroke-dasharray="none" stroke-width="1.2" opacity="0.88">
  <path d="M ${(cx - r * 0.72).toFixed(1)} ${(browY - r * 0.1).toFixed(1)} Q ${cx.toFixed(1)} ${(noseY + r * 0.14).toFixed(1)} ${(cx + r * 0.72).toFixed(1)} ${(browY - r * 0.1).toFixed(1)}" />
  <path d="M ${(cx - r * 0.64).toFixed(1)} ${(mouthY + r * 0.08).toFixed(1)} Q ${(cx + faceShift * 0.4).toFixed(1)} ${(noseY - r * 0.06).toFixed(1)} ${(cx + r * 0.64).toFixed(1)} ${(mouthY + r * 0.08).toFixed(1)}" />
  <ellipse cx="${(cx + faceShift * 0.4).toFixed(1)}" cy="${(mouthY + r * 0.06).toFixed(1)}" rx="${(r * 0.46).toFixed(1)}" ry="${(r * 0.34).toFixed(1)}" />
</g>`;
  }
  if (method === 'bridgman-wedge') {
    return `<g stroke="${color}" fill="none" stroke-dasharray="none" stroke-width="1.4" opacity="0.9">
  <polygon points="${(cx - r * 0.76).toFixed(1)},${(cy - r * 0.85).toFixed(1)} ${(cx + r * 0.78).toFixed(1)},${(cy - r * 0.72).toFixed(1)} ${(cx + r * 0.86).toFixed(1)},${(browY + r * 0.25).toFixed(1)} ${(cx - r * 0.68).toFixed(1)},${(browY + r * 0.18).toFixed(1)}" />
  <polygon points="${(cx - r * 0.56).toFixed(1)},${(browY + r * 0.22).toFixed(1)} ${(cx + r * 0.58).toFixed(1)},${(browY + r * 0.22).toFixed(1)} ${(cx + r * 0.34 + faceShift * 0.4).toFixed(1)},${chinY.toFixed(1)} ${(cx - r * 0.32 + faceShift * 0.4).toFixed(1)},${chinY.toFixed(1)}" />
</g>`;
  }
  if (method === 'hampton') {
    return `<g stroke="${color}" fill="none" stroke-dasharray="none" stroke-width="1.25" opacity="0.9">
  <circle cx="${(cx + faceShift * 0.3 - r * 0.32).toFixed(1)}" cy="${(browY + r * 0.18).toFixed(1)}" r="${(r * 0.2).toFixed(1)}" />
  <circle cx="${(cx + faceShift * 0.3 + r * 0.32).toFixed(1)}" cy="${(browY + r * 0.18).toFixed(1)}" r="${(r * 0.2).toFixed(1)}" />
  <path d="M ${(cx - r * 0.78).toFixed(1)} ${(noseY - r * 0.08).toFixed(1)} L ${(cx + faceShift * 0.6).toFixed(1)} ${(noseY + r * 0.12).toFixed(1)} L ${(cx + r * 0.78).toFixed(1)} ${(noseY - r * 0.08).toFixed(1)}" />
  <polygon points="${(cx - r * 0.12 + faceShift * 0.6).toFixed(1)},${(noseY - r * 0.25).toFixed(1)} ${(cx + r * 0.12 + faceShift * 0.6).toFixed(1)},${(noseY - r * 0.25).toFixed(1)} ${(cx + faceShift * 0.6).toFixed(1)},${(noseY + r * 0.12).toFixed(1)}" />
</g>`;
  }
  if (method === 'box') {
    const bw = r * 0.88;
    const bh = r * 1.18;
    const d = r * 0.28 * (Math.sin(yaw) >= 0 ? -1 : 1);
    return `<g stroke="${color}" fill="none" stroke-dasharray="none" stroke-width="1.35" opacity="0.9">
  <rect x="${(cx - bw).toFixed(1)}" y="${(cy - bh * 0.82).toFixed(1)}" width="${(bw * 2).toFixed(1)}" height="${(bh * 1.9).toFixed(1)}" />
  <rect x="${(cx - bw + d).toFixed(1)}" y="${(cy - bh * 0.82 - r * 0.18).toFixed(1)}" width="${(bw * 2).toFixed(1)}" height="${(bh * 1.9).toFixed(1)}" opacity="0.55" />
  <line x1="${(cx - bw).toFixed(1)}" y1="${(cy - bh * 0.82).toFixed(1)}" x2="${(cx - bw + d).toFixed(1)}" y2="${(cy - bh * 0.82 - r * 0.18).toFixed(1)}" />
  <line x1="${(cx + bw).toFixed(1)}" y1="${(cy - bh * 0.82).toFixed(1)}" x2="${(cx + bw + d).toFixed(1)}" y2="${(cy - bh * 0.82 - r * 0.18).toFixed(1)}" />
</g>`;
  }
  if (method === 'landmarks-68') {
    const pts = generateFaceLandmarks68(cx, cy, r, yaw, pitchBias, expression);
    return `<g fill="${color}" stroke="none" opacity="0.9">${pts.map((p) => `<circle cx="${p.x.toFixed(1)}" cy="${p.y.toFixed(1)}" r="2.1" />`).join('')}</g>`;
  }
  return '';
}

// ════════════════════════════════════════════════════════════════════════════
// DOMAIN 2: Analytic 2-Bone IK Skeleton 2D & 7 Body Construction Methods
// ════════════════════════════════════════════════════════════════════════════

/** Analytic Law-of-Cosines 2-bone Inverse Kinematics solver for 2D limbs. */
export function solveTwoBoneIk2D(
  rootX: number,
  rootY: number,
  targetX: number,
  targetY: number,
  len1: number,
  len2: number,
  bendDir: 1 | -1 = 1,
): { elbow: Point2D; end: Point2D; clamped: boolean } {
  const dx = targetX - rootX;
  const dy = targetY - rootY;
  const rawDist = Math.hypot(dx, dy);
  const minDist = Math.abs(len1 - len2) + 1e-4;
  const maxDist = len1 + len2 - 1e-4;
  const dist = Math.max(minDist, Math.min(maxDist, rawDist));
  const clamped = Math.abs(dist - rawDist) > 1e-3;
  const baseAng = Math.atan2(dy, dx);
  const cosA = Math.max(-1, Math.min(1, (len1 * len1 + dist * dist - len2 * len2) / (2 * len1 * dist)));
  const ang1 = baseAng + bendDir * Math.acos(cosA);
  const elbow: Point2D = { x: rootX + Math.cos(ang1) * len1, y: rootY + Math.sin(ang1) * len1 };
  const end: Point2D = clamped
    ? { x: rootX + Math.cos(baseAng) * dist, y: rootY + Math.sin(baseAng) * dist }
    : { x: targetX, y: targetY };
  return { elbow, end, clamped };
}

function buildBodyMethodOverlaySvg(
  method: BodyConstructionMethod,
  cx: number,
  headCy: number,
  ribCy: number,
  pelvisCy: number,
  hh: number,
  wScale: number,
  shL: Point2D, shR: Point2D, elL: Point2D, elR: Point2D, haL: Point2D, haR: Point2D,
  hipL: Point2D, hipR: Point2D, knL: Point2D, knR: Point2D, ftL: Point2D, ftR: Point2D,
  guideColor: string,
  secondary: string,
  muted: string,
  strokeC: string,
): string {
  if (method === 'robo-bean') {
    return `<g fill="none" stroke="${guideColor}" stroke-width="1.6" opacity="0.88">
  <rect x="${(cx - hh * 0.65 * wScale).toFixed(1)}" y="${(ribCy - hh * 0.72).toFixed(1)}" width="${(hh * 1.3 * wScale).toFixed(1)}" height="${(hh * 1.25).toFixed(1)}" rx="${(hh * 0.32).toFixed(1)}" />
  <rect x="${(cx - hh * 0.56 * wScale).toFixed(1)}" y="${(pelvisCy - hh * 0.36).toFixed(1)}" width="${(hh * 1.12 * wScale).toFixed(1)}" height="${(hh * 0.85).toFixed(1)}" rx="${(hh * 0.25).toFixed(1)}" />
</g>`;
  }
  if (method === 'vilppu-gesture' || method === 'hampton-gesture') {
    return `<g fill="none" stroke="${secondary}" stroke-width="1.8" opacity="0.85">
  <path d="M ${cx.toFixed(1)} ${headCy.toFixed(1)} C ${(cx + hh * 0.52).toFixed(1)} ${ribCy.toFixed(1)}, ${(cx - hh * 0.38).toFixed(1)} ${pelvisCy.toFixed(1)}, ${ftR.x.toFixed(1)} ${ftR.y.toFixed(1)}" />
  <line x1="${shL.x.toFixed(1)}" y1="${shL.y.toFixed(1)}" x2="${shR.x.toFixed(1)}" y2="${shR.y.toFixed(1)}" stroke="${guideColor}" stroke-dasharray="4 3" />
  <line x1="${hipL.x.toFixed(1)}" y1="${hipL.y.toFixed(1)}" x2="${hipR.x.toFixed(1)}" y2="${hipR.y.toFixed(1)}" stroke="${guideColor}" stroke-dasharray="4 3" />
</g>`;
  }
  if (method === 'mannequin') {
    const joints = [shL, shR, elL, elR, haL, haR, hipL, hipR, knL, knR, ftL, ftR];
    return `<g fill="${muted}" stroke="${strokeC}" stroke-width="1">${joints.map((j) => `<circle cx="${j.x.toFixed(1)}" cy="${j.y.toFixed(1)}" r="${(hh * 0.1).toFixed(1)}" />`).join('')}</g>`;
  }
  if (method === 'ik-2d') {
    const ikL = solveTwoBoneIk2D(shL.x, shL.y, haL.x, haL.y, hh * 1.15, hh * 1.05, -1);
    const ikR = solveTwoBoneIk2D(shR.x, shR.y, haR.x, haR.y, hh * 1.15, hh * 1.05, 1);
    return `<g fill="none" stroke="#10B981" stroke-width="1.6" stroke-dasharray="3 2">
  <polyline points="${shL.x.toFixed(1)},${shL.y.toFixed(1)} ${ikL.elbow.x.toFixed(1)},${ikL.elbow.y.toFixed(1)} ${ikL.end.x.toFixed(1)},${ikL.end.y.toFixed(1)}" />
  <polyline points="${shR.x.toFixed(1)},${shR.y.toFixed(1)} ${ikR.elbow.x.toFixed(1)},${ikR.elbow.y.toFixed(1)} ${ikR.end.x.toFixed(1)},${ikR.end.y.toFixed(1)}" />
  <circle cx="${ikL.elbow.x.toFixed(1)}" cy="${ikL.elbow.y.toFixed(1)}" r="3.5" fill="#10B981" />
  <circle cx="${ikR.elbow.x.toFixed(1)}" cy="${ikR.elbow.y.toFixed(1)}" r="3.5" fill="#10B981" />
</g>`;
  }
  if (method === 'muscle-origin') {
    return `<g fill="#DC2626" fill-opacity="0.22" stroke="#B91C1C" stroke-width="1" opacity="0.9">
  <ellipse cx="${(cx - hh * 0.32 * wScale).toFixed(1)}" cy="${(ribCy - hh * 0.25).toFixed(1)}" rx="${(hh * 0.28 * wScale).toFixed(1)}" ry="${(hh * 0.18).toFixed(1)}" />
  <ellipse cx="${(cx + hh * 0.32 * wScale).toFixed(1)}" cy="${(ribCy - hh * 0.25).toFixed(1)}" rx="${(hh * 0.28 * wScale).toFixed(1)}" ry="${(hh * 0.18).toFixed(1)}" />
  <ellipse cx="${((hipL.x + knL.x) * 0.5).toFixed(1)}" cy="${((hipL.y + knL.y) * 0.5).toFixed(1)}" rx="${(hh * 0.16).toFixed(1)}" ry="${(hh * 0.52).toFixed(1)}" />
  <ellipse cx="${((hipR.x + knR.x) * 0.5).toFixed(1)}" cy="${((hipR.y + knR.y) * 0.5).toFixed(1)}" rx="${(hh * 0.16).toFixed(1)}" ry="${(hh * 0.52).toFixed(1)}" />
</g>`;
  }
  return '';
}

// ════════════════════════════════════════════════════════════════════════════
// DOMAIN 3: Perspective Grid System (1, 2, 3, 5-Point & Isometric)
// ════════════════════════════════════════════════════════════════════════════

export function buildPerspectiveGridSvg(w: number, h: number, mode: PerspectiveGridMode, color = '#64748B'): string {
  if (mode === 'none') return '';
  const hy = h * 0.52;
  const rays = (vx: number, vy: number, count = 10) => {
    const lines: string[] = [];
    for (let i = 0; i < count; i++) {
      const a = (i / count) * Math.PI * 2;
      lines.push(`<line x1="${vx.toFixed(1)}" y1="${vy.toFixed(1)}" x2="${(vx + Math.cos(a) * Math.max(w, h) * 1.4).toFixed(1)}" y2="${(vy + Math.sin(a) * Math.max(w, h) * 1.4).toFixed(1)}" />`);
    }
    return lines.join('');
  };
  if (mode === 'isometric') {
    const lines: string[] = [];
    const step = 48;
    for (let x = -h; x < w + h; x += step) {
      lines.push(`<line x1="${x}" y1="0" x2="${(x + h * 1.732).toFixed(1)}" y2="${h}" />`);
      lines.push(`<line x1="${x}" y1="0" x2="${(x - h * 1.732).toFixed(1)}" y2="${h}" />`);
    }
    return `<g stroke="${color}" stroke-width="0.8" opacity="0.24" fill="none">${lines.join('')}</g>`;
  }
  if (mode === '1-point') {
    return `<g stroke="${color}" stroke-width="0.9" opacity="0.28" fill="none">
  <line x1="0" y1="${hy.toFixed(1)}" x2="${w}" y2="${hy.toFixed(1)}" stroke-dasharray="6 4" />
  ${rays(w * 0.5, hy, 12)}
  <circle cx="${(w * 0.5).toFixed(1)}" cy="${hy.toFixed(1)}" r="4" fill="${color}" />
</g>`;
  }
  if (mode === '2-point') {
    return `<g stroke="${color}" stroke-width="0.85" opacity="0.26" fill="none">
  <line x1="0" y1="${hy.toFixed(1)}" x2="${w}" y2="${hy.toFixed(1)}" stroke-dasharray="6 4" />
  ${rays(w * 0.08, hy, 10)}${rays(w * 0.92, hy, 10)}
</g>`;
  }
  if (mode === '3-point') {
    return `<g stroke="${color}" stroke-width="0.8" opacity="0.25" fill="none">
  <line x1="0" y1="${(h * 0.36).toFixed(1)}" x2="${w}" y2="${(h * 0.36).toFixed(1)}" stroke-dasharray="6 4" />
  ${rays(w * 0.06, h * 0.36, 8)}${rays(w * 0.94, h * 0.36, 8)}${rays(w * 0.5, h * 1.15, 10)}
</g>`;
  }
  // 5-point curvilinear fisheye grid
  const cx = w * 0.5;
  const cy = h * 0.5;
  const r = Math.min(w, h) * 0.46;
  return `<g stroke="${color}" stroke-width="0.9" opacity="0.28" fill="none">
  <circle cx="${cx.toFixed(1)}" cy="${cy.toFixed(1)}" r="${r.toFixed(1)}" />
  <ellipse cx="${cx.toFixed(1)}" cy="${cy.toFixed(1)}" rx="${(r * 0.55).toFixed(1)}" ry="${r.toFixed(1)}" />
  <ellipse cx="${cx.toFixed(1)}" cy="${cy.toFixed(1)}" rx="${r.toFixed(1)}" ry="${(r * 0.55).toFixed(1)}" />
  <line x1="${(cx - r).toFixed(1)}" y1="${cy.toFixed(1)}" x2="${(cx + r).toFixed(1)}" y2="${cy.toFixed(1)}" />
  <line x1="${cx.toFixed(1)}" y1="${(cy - r).toFixed(1)}" x2="${cx.toFixed(1)}" y2="${(cy + r).toFixed(1)}" />
</g>`;
}

// ════════════════════════════════════════════════════════════════════════════
// DOMAIN 4: PBR Shading (Lambert, Blinn-Phong, Fresnel, AO, SSS, Bounce, Notan-5)
// ════════════════════════════════════════════════════════════════════════════

export interface PbrShadeResult {
  diffuse: number;
  specular: number;
  fresnel: number;
  sss: number;
  bounce: number;
  ao: number;
  total: number;
  notan5: number;
}

export function quantizeNotan5(value: number): number {
  const v = Math.max(0, Math.min(1, value));
  return Math.round(v * 4) / 4;
}

/** Computes physically-inspired lighting terms for photorealistic shading. */
export function computePbrShading(
  nx: number, ny: number, nz: number,
  lx: number, ly: number, lz: number,
  vx = 0, vy = 0, vz = 1,
  specPower = 32,
  ao = 1.0,
  sssStrength = 0.18,
): PbrShadeResult {
  const nLen = Math.hypot(nx, ny, nz) || 1;
  const lLen = Math.hypot(lx, ly, lz) || 1;
  const vLen = Math.hypot(vx, vy, vz) || 1;
  const N = [nx / nLen, ny / nLen, nz / nLen];
  const L = [lx / lLen, ly / lLen, lz / lLen];
  const V = [vx / vLen, vy / vLen, vz / vLen];
  const ndl = N[0] * L[0] + N[1] * L[1] + N[2] * L[2];
  const diffuse = Math.max(0, ndl);
  // Half-vector Blinn-Phong specular
  const hx = L[0] + V[0];
  const hy = L[1] + V[1];
  const hz = L[2] + V[2];
  const hLen = Math.hypot(hx, hy, hz) || 1;
  const ndh = Math.max(0, (N[0] * hx + N[1] * hy + N[2] * hz) / hLen);
  const specular = diffuse > 0 ? Math.pow(ndh, specPower) : 0;
  // Schlick-inspired Fresnel rim
  const ndv = Math.max(0, N[0] * V[0] + N[1] * V[1] + N[2] * V[2]);
  const fresnel = Math.pow(1 - ndv, 3.0);
  // Wrapped fake subsurface scattering
  const sss = Math.max(0, (-ndl + 0.35) / 1.35) * sssStrength;
  // Ground bounce light upward-facing penalty
  const bounce = Math.max(0, N[1]) * 0.12;
  const total = Math.max(0, Math.min(1, (0.12 + diffuse * 0.68 + bounce + sss) * ao + specular * 0.42 + fresnel * 0.22));
  return { diffuse, specular, fresnel, sss, bounce, ao, total, notan5: quantizeNotan5(total) };
}

/** Converts a grayscale heightmap into RGB tangent-space normals (0..255). */
export function computeNormalFromHeightmap(
  heights: Float32Array,
  width: number,
  height: number,
  strength = 2.0,
): Uint8ClampedArray {
  const out = new Uint8ClampedArray(width * height * 4);
  const sample = (x: number, y: number) => heights[Math.max(0, Math.min(height - 1, y)) * width + Math.max(0, Math.min(width - 1, x))];
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const dx = (sample(x + 1, y) - sample(x - 1, y)) * strength;
      const dy = (sample(x, y + 1) - sample(x, y - 1)) * strength;
      const len = Math.hypot(-dx, -dy, 1) || 1;
      const i = (y * width + x) * 4;
      out[i] = Math.round(((-dx / len) * 0.5 + 0.5) * 255);
      out[i + 1] = Math.round(((-dy / len) * 0.5 + 0.5) * 255);
      out[i + 2] = Math.round(((1 / len) * 0.5 + 0.5) * 255);
      out[i + 3] = 255;
    }
  }
  return out;
}

/** 2D ray-circle shadow visibility test from sample point to 2D light source. */
export function castShadow2D(
  px: number,
  py: number,
  lightX: number,
  lightY: number,
  occluders: ReadonlyArray<{ x: number; y: number; r: number }>,
): boolean {
  const dx = lightX - px;
  const dy = lightY - py;
  const distSq = dx * dx + dy * dy;
  if (distSq < 1e-6) return false;
  for (const occ of occluders) {
    const t = Math.max(0, Math.min(1, ((occ.x - px) * dx + (occ.y - py) * dy) / distSq));
    if (t <= 0.02 || t >= 0.98) continue;
    const cx = px + dx * t;
    const cy = py + dy * t;
    if ((occ.x - cx) ** 2 + (occ.y - cy) ** 2 < occ.r * occ.r) return true;
  }
  return false;
}

// ════════════════════════════════════════════════════════════════════════════
// DOMAIN 5: Procedural Textures (Value/fBm, Voronoi, Wood/Marble, Hair, Scatter)
// ════════════════════════════════════════════════════════════════════════════

function hash2i(ix: number, iy: number, seed: number): number {
  let n = Math.imul(ix, 374761393) + Math.imul(iy, 668265263) + Math.imul(seed, 1442695041);
  n = (n ^ (n >>> 13)) >>> 0;
  n = Math.imul(n, 1274126177) >>> 0;
  return ((n ^ (n >>> 16)) >>> 0) / 4294967296;
}

export function valueNoise2D(x: number, y: number, seed = 42): number {
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  const fx = x - ix;
  const fy = y - iy;
  const ux = fx * fx * (3 - 2 * fx);
  const uy = fy * fy * (3 - 2 * fy);
  const a = hash2i(ix, iy, seed);
  const b = hash2i(ix + 1, iy, seed);
  const c = hash2i(ix, iy + 1, seed);
  const d = hash2i(ix + 1, iy + 1, seed);
  return a + (b - a) * ux + (c - a) * uy + (a - b - c + d) * ux * uy;
}

export function fbm2D(x: number, y: number, octaves = 4, seed = 42): number {
  let sum = 0;
  let amp = 0.5;
  let freq = 1;
  let norm = 0;
  for (let i = 0; i < octaves; i++) {
    sum += valueNoise2D(x * freq, y * freq, seed + i * 31) * amp;
    norm += amp;
    amp *= 0.5;
    freq *= 2.02;
  }
  return norm > 0 ? sum / norm : 0;
}

export function voronoiNoise2D(x: number, y: number, seed = 42): number {
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  let minD = 9;
  for (let dy = -1; dy <= 1; dy++) {
    for (let dx = -1; dx <= 1; dx++) {
      const px = ix + dx + hash2i(ix + dx, iy + dy, seed);
      const py = iy + dy + hash2i(ix + dx, iy + dy, seed + 97);
      const d = Math.hypot(x - px, y - py);
      if (d < minD) minD = d;
    }
  }
  return Math.min(1, minD);
}

export function sampleWoodMarble(x: number, y: number, mode: 'wood' | 'marble', seed = 42): number {
  const turb = fbm2D(x * 1.4, y * 1.4, 4, seed);
  if (mode === 'wood') {
    const ring = (Math.hypot(x, y * 0.45) * 6 + turb * 3.2) % 1;
    return ring < 0 ? ring + 1 : ring;
  }
  return (Math.sin((x + y * 0.7) * 5.2 + turb * 6.0) + 1) * 0.5;
}

export function generateProceduralScatter(
  cx: number,
  cy: number,
  radius: number,
  count: number,
  seed: number,
): Array<{ x: number; y: number; r: number; a: number }> {
  const rng = createDeterministicStream(seed);
  const out: Array<{ x: number; y: number; r: number; a: number }> = [];
  for (let i = 0; i < count; i++) {
    const ang = rng.next() * Math.PI * 2;
    const dist = Math.sqrt(rng.next()) * radius;
    out.push({
      x: cx + Math.cos(ang) * dist,
      y: cy + Math.sin(ang) * dist,
      r: 0.7 + rng.next() * 1.6,
      a: 0.25 + rng.next() * 0.65,
    });
  }
  return out;
}

function generateStrandHairPaths(
  cx: number,
  cy: number,
  r: number,
  yaw: number,
  seed: number,
  count: number,
  color: string,
): string {
  const rng = createDeterministicStream(seed);
  const sinY = Math.sin(yaw);
  const strands: string[] = [];
  for (let i = 0; i < count; i++) {
    const t = i / Math.max(1, count - 1);
    const startAng = Math.PI * (1.08 + t * 0.84);
    const sx = cx + Math.cos(startAng) * r * 0.82;
    const sy = cy + Math.sin(startAng) * r * 0.9;
    const curl = (rng.next() - 0.5) * r * 0.28 - sinY * r * 0.18;
    const len = r * (0.22 + rng.next() * 0.22);
    const isHighlight = i % 5 === 0;
    strands.push(`<path d="M ${sx.toFixed(1)} ${sy.toFixed(1)} Q ${(sx + curl).toFixed(1)} ${(sy + len * 0.48).toFixed(1)} ${(sx + curl * 0.6).toFixed(1)} ${(sy + len).toFixed(1)}" fill="none" stroke="${isHighlight ? '#FFFFFF' : color}" stroke-width="${isHighlight ? '0.9' : '1.15'}" stroke-linecap="round" opacity="${isHighlight ? '0.26' : '0.3'}" />`);
  }
  return `<g>${strands.join('')}</g>`;
}

// ════════════════════════════════════════════════════════════════════════════
// DOMAIN 6: Nature & Worlds (L-System Trees, fBm Clouds, Particles)
// ════════════════════════════════════════════════════════════════════════════

export function expandLSystem(axiom: string, rules: Record<string, string>, iterations = 3): string {
  let current = axiom;
  for (let i = 0; i < iterations; i++) {
    let next = '';
    for (const ch of current) next += rules[ch] ?? ch;
    current = next;
    if (current.length > 1800) break;
  }
  return current;
}

function buildLSystemNatureSvg(ctx: SceneDrawContext): string {
  const { w, h, seed, primary, secondary, ink, muted } = ctx;
  const rng = createDeterministicStream(seed);
  const seq = expandLSystem('F', { F: 'F[+F]F[-F]F' }, 3);
  const stack: Array<{ x: number; y: number; ang: number }> = [];
  const isTall = h > w;
  let x = isTall ? w * 0.5 : w * 0.64;
  let y = h * 0.88;
  let ang = -Math.PI / 2;
  const step = Math.min(w, h) * (isTall ? 0.036 : 0.042);
  const branches: string[] = [];
  const leaves: string[] = [];

  for (const ch of seq) {
    if (ch === 'F') {
      const nx = x + Math.cos(ang) * step * (0.85 + rng.next() * 0.25);
      const ny = y + Math.sin(ang) * step * (0.85 + rng.next() * 0.25);
      const thick = Math.max(1.1, 4.8 - stack.length * 1.1);
      branches.push(`<line x1="${x.toFixed(1)}" y1="${y.toFixed(1)}" x2="${nx.toFixed(1)}" y2="${ny.toFixed(1)}" stroke="${ink}" stroke-width="${thick.toFixed(1)}" stroke-linecap="round" />`);
      x = nx;
      y = ny;
    } else if (ch === '+') {
      ang += 0.42 + (rng.next() - 0.5) * 0.14;
    } else if (ch === '-') {
      ang -= 0.42 + (rng.next() - 0.5) * 0.14;
    } else if (ch === '[') {
      stack.push({ x, y, ang });
    } else if (ch === ']') {
      leaves.push(`<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="${(3.5 + rng.next() * 4.5).toFixed(1)}" fill="${rng.next() > 0.4 ? primary : secondary}" opacity="0.72" />`);
      const prev = stack.pop();
      if (prev) { x = prev.x; y = prev.y; ang = prev.ang; }
    }
  }
  const clouds = [0, 1, 2, 3].map((i) => {
    const cx = w * (0.2 + i * 0.22 + rng.next() * 0.08);
    const cy = h * (0.18 + (i % 2) * 0.12);
    const rx = Math.min(w, h) * (0.12 + rng.next() * 0.08);
    return `<ellipse cx="${cx.toFixed(1)}" cy="${cy.toFixed(1)}" rx="${rx.toFixed(1)}" ry="${(rx * 0.34).toFixed(1)}" fill="#FFFFFF" opacity="${(0.32 + fbm2D(i * 1.3, 0.5, 3, seed) * 0.35).toFixed(2)}" />`;
  }).join('');
  const particles = generateProceduralScatter(w * 0.62, h * 0.48, Math.min(w, h) * 0.42, 22, seed + 211)
    .map((pt) => `<circle cx="${pt.x.toFixed(1)}" cy="${pt.y.toFixed(1)}" r="${(pt.r * 0.9).toFixed(2)}" fill="${secondary}" opacity="${(pt.a * 0.7).toFixed(2)}" />`)
    .join('');
  return `<g${getTechniqueFilterAttr(ctx)}>
  ${clouds}
  <path d="M0 ${(h * 0.76).toFixed(1)} Q ${(w * 0.3).toFixed(1)} ${(h * 0.62).toFixed(1)} ${(w * 0.68).toFixed(1)} ${(h * 0.72).toFixed(1)} T ${w} ${(h * 0.64).toFixed(1)} L ${w} ${h} L 0 ${h} Z" fill="${muted}" opacity="0.28" />
  <rect x="0" y="${(h * 0.85).toFixed(1)}" width="${w}" height="${(h * 0.15).toFixed(1)}" fill="${primary}" opacity="0.24" />
  ${branches.join('')}
  ${leaves.join('')}
  ${particles}
</g>`;
}

// ════════════════════════════════════════════════════════════════════════════
// DOMAIN 7: Wave Function Collapse City + Shape Grammar & SDF Raymarching
// ════════════════════════════════════════════════════════════════════════════

export type WfcTile = 'grass' | 'road' | 'plaza' | 'building' | 'water';

/** Deterministic constraint-based Wave Function Collapse tile grid generator. */
export function generateWfcGrid(cols: number, rows: number, seed = 42): WfcTile[][] {
  const rng = createDeterministicStream(seed);
  const allowedNeighbors: Record<WfcTile, readonly WfcTile[]> = {
    water: ['water', 'grass', 'plaza'],
    grass: ['grass', 'water', 'road', 'plaza'],
    road: ['road', 'grass', 'plaza', 'building'],
    plaza: ['plaza', 'road', 'building', 'grass', 'water'],
    building: ['building', 'road', 'plaza'],
  };
  const all: WfcTile[] = ['grass', 'road', 'plaza', 'building', 'water'];
  const grid: WfcTile[][] = Array.from({ length: rows }, () => new Array<WfcTile>(cols).fill('grass'));

  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      let candidates = [...all];
      if (c > 0) candidates = candidates.filter((t) => allowedNeighbors[grid[r][c - 1]].includes(t));
      if (r > 0) candidates = candidates.filter((t) => allowedNeighbors[grid[r - 1][c]].includes(t));
      if (candidates.length === 0) candidates = ['grass'];
      grid[r][c] = candidates[Math.floor(rng.next() * candidates.length)];
    }
  }
  return grid;
}

function buildWfcCitySvg(ctx: SceneDrawContext): string {
  const { w, h, seed, primary, secondary, ink, muted, surface } = ctx;
  const cols = 8;
  const rows = 5;
  const grid = generateWfcGrid(cols, rows, seed);
  const rng = createDeterministicStream(seed + 19);
  const isTall = h > w;
  const cellW = (w * (isTall ? 0.82 : 0.56)) / cols;
  const cellH = (h * (isTall ? 0.52 : 0.66)) / rows;
  const ox = isTall ? (w - cellW * cols) * 0.5 : w * 0.38;
  const oy = isTall ? h * 0.34 : h * 0.2;
  const parts: string[] = [];

  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const tile = grid[r][c];
      const x = ox + c * cellW;
      const y = oy + r * cellH;
      const baseColor = tile === 'water' ? '#0EA5E9' : tile === 'grass' ? '#4ADE80' : tile === 'road' ? muted : tile === 'plaza' ? surface : ink;
      parts.push(`<rect x="${x.toFixed(1)}" y="${y.toFixed(1)}" width="${(cellW - 2).toFixed(1)}" height="${(cellH - 2).toFixed(1)}" rx="4" fill="${baseColor}" opacity="${tile === 'road' ? '0.45' : tile === 'grass' ? '0.32' : '0.88'}" />`);
      if (tile === 'building') {
        const bh = cellH * (0.45 + rng.next() * 0.45);
        parts.push(`<rect x="${(x + 4).toFixed(1)}" y="${(y + cellH - bh - 4).toFixed(1)}" width="${(cellW - 10).toFixed(1)}" height="${bh.toFixed(1)}" rx="2" fill="${primary}" stroke="${ink}" stroke-width="0.9" />`);
        parts.push(`<rect x="${(x + 8).toFixed(1)}" y="${(y + cellH - bh + 4).toFixed(1)}" width="${(cellW * 0.28).toFixed(1)}" height="4" fill="${secondary}" opacity="0.88" />`);
      }
    }
  }
  return `<g${getTechniqueFilterAttr(ctx)}>${parts.join('')}</g>`;
}

export function sdfSphere(px: number, py: number, pz: number, r: number): number {
  return Math.hypot(px, py, pz) - r;
}

export function sdfRoundBox(px: number, py: number, pz: number, bx: number, by: number, bz: number, rad = 0.08): number {
  const qx = Math.abs(px) - bx;
  const qy = Math.abs(py) - by;
  const qz = Math.abs(pz) - bz;
  return Math.hypot(Math.max(qx, 0), Math.max(qy, 0), Math.max(qz, 0)) + Math.min(Math.max(qx, qy, qz), 0) - rad;
}

export function sdfSmoothUnion(d1: number, d2: number, k = 0.25): number {
  const h = Math.max(0, Math.min(1, 0.5 + (0.5 * (d2 - d1)) / Math.max(1e-4, k)));
  return d2 * (1 - h) + d1 * h - k * h * (1 - h);
}

function buildSdfSculptureSvg(ctx: SceneDrawContext): string {
  const { w, h, primary, secondary, ink, seed } = ctx;
  const az = ((ctx.lightAzimuthDeg ?? 315) * Math.PI) / 180;
  const el = ((ctx.lightElevationDeg ?? 38) * Math.PI) / 180;
  const lx = Math.cos(az) * Math.cos(el);
  const ly = -Math.sin(el);
  const lz = Math.sin(az) * Math.cos(el);
  const rng = createDeterministicStream(seed);
  const offX = (rng.next() - 0.5) * 0.3;

  const sceneSdf = (x: number, y: number, z: number) =>
    sdfSmoothUnion(
      sdfSphere(x - 0.28 + offX, y - 0.14, z, 0.56),
      sdfRoundBox(x + 0.32 + offX, y + 0.26, z, 0.36, 0.44, 0.32, 0.12),
      0.32,
    );

  const isTall = h > w;
  const size = Math.min(w, h) * (isTall ? 0.66 : 0.62);
  const ox = isTall ? (w - size) * 0.5 : w * 0.56;
  const oy = isTall ? h * 0.3 : h * 0.5 - size * 0.5;
  const grid = 22;
  const cell = size / grid;
  const cells: string[] = [];

  for (let py = 0; py < grid; py++) {
    for (let px = 0; px < grid; px++) {
      const ux = ((px + 0.5) / grid) * 2.4 - 1.2;
      const uy = ((py + 0.5) / grid) * 2.4 - 1.2;
      let t = 0.2;
      let hit = false;
      for (let s = 0; s < 18; s++) {
        const d = sceneSdf(ux, uy, 2.2 - t);
        if (d < 0.025) { hit = true; break; }
        t += d;
        if (t > 4.2) break;
      }
      if (!hit) continue;
      const z = 2.2 - t;
      const eps = 0.02;
      const nx = sceneSdf(ux + eps, uy, z) - sceneSdf(ux - eps, uy, z);
      const ny = sceneSdf(ux, uy + eps, z) - sceneSdf(ux, uy - eps, z);
      const nz = sceneSdf(ux, uy, z + eps) - sceneSdf(ux, uy, z - eps);
      const shade = computePbrShading(nx, ny, nz, lx, ly, lz, 0, 0, 1, 28, 0.94, 0.14);
      const level = ctx.showNotan || ctx.technique === 'cel' ? shade.notan5 : shade.total;
      const color = level > 0.66 ? secondary : level > 0.36 ? primary : ink;
      cells.push(`<rect x="${(ox + px * cell).toFixed(1)}" y="${(oy + py * cell).toFixed(1)}" width="${(cell + 0.8).toFixed(1)}" height="${(cell + 0.8).toFixed(1)}" rx="${(cell * 0.18).toFixed(1)}" fill="${color}" opacity="${(0.32 + level * 0.68).toFixed(2)}" />`);
    }
  }
  return `<g${getTechniqueFilterAttr(ctx)}>
  <circle cx="${(ox + size * 0.5).toFixed(1)}" cy="${(oy + size * 0.5).toFixed(1)}" r="${(size * 0.58).toFixed(1)}" fill="url(#karsaGlow)" />
  ${cells.join('')}
</g>`;
}

// ════════════════════════════════════════════════════════════════════════════
// DOMAIN 8: Pure Pixel Kuwahara Painterly Filter
// ════════════════════════════════════════════════════════════════════════════

export function applyKuwaharaToRgba(
  src: Uint8ClampedArray,
  width: number,
  height: number,
  radius = 2,
): Uint8ClampedArray {
  const out = new Uint8ClampedArray(src.length);
  const r = Math.max(1, Math.min(4, Math.floor(radius)));
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      let bestVar = Infinity;
      let bestR = 0;
      let bestG = 0;
      let bestB = 0;
      const quads: Array<[number, number, number, number]> = [
        [-r, 0, -r, 0],
        [0, r, -r, 0],
        [-r, 0, 0, r],
        [0, r, 0, r],
      ];
      for (const [x0, x1, y0, y1] of quads) {
        let sr = 0, sg = 0, sb = 0, sl = 0, sl2 = 0, n = 0;
        for (let dy = y0; dy <= y1; dy++) {
          const yy = Math.max(0, Math.min(height - 1, y + dy));
          for (let dx = x0; dx <= x1; dx++) {
            const xx = Math.max(0, Math.min(width - 1, x + dx));
            const i = (yy * width + xx) * 4;
            const cr = src[i], cg = src[i + 1], cb = src[i + 2];
            const lum = 0.2126 * cr + 0.7152 * cg + 0.0722 * cb;
            sr += cr; sg += cg; sb += cb; sl += lum; sl2 += lum * lum; n++;
          }
        }
        const mean = sl / n;
        const variance = sl2 / n - mean * mean;
        if (variance < bestVar) {
          bestVar = variance;
          bestR = sr / n; bestG = sg / n; bestB = sb / n;
        }
      }
      const o = (y * width + x) * 4;
      out[o] = Math.round(bestR);
      out[o + 1] = Math.round(bestG);
      out[o + 2] = Math.round(bestB);
      out[o + 3] = src[o + 3];
    }
  }
  return out;
}

// ════════════════════════════════════════════════════════════════════════════
// DOMAIN 9: Perceptual OKLCH Color Harmony
// ════════════════════════════════════════════════════════════════════════════

function srgbToLinear(c: number): number {
  const s = c / 255;
  return s <= 0.04045 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
}
function linearToSrgb(c: number): number {
  const cl = Math.max(0, Math.min(1, c));
  const s = cl <= 0.0031308 ? cl * 12.92 : 1.055 * Math.pow(cl, 1 / 2.4) - 0.055;
  return Math.round(Math.max(0, Math.min(255, s * 255)));
}

export function hexToOklch(hex: string): { L: number; C: number; h: number } {
  const clean = hex.replace('#', '');
  const full = clean.length === 3 ? clean.split('').map((c) => c + c).join('') : clean.padEnd(6, '0');
  const r = srgbToLinear(parseInt(full.slice(0, 2), 16) || 0);
  const g = srgbToLinear(parseInt(full.slice(2, 4), 16) || 0);
  const b = srgbToLinear(parseInt(full.slice(4, 6), 16) || 0);
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  const L = 0.2104542553 * l + 0.7936177850 * m - 0.0040720468 * s;
  const A = 1.9779984951 * l - 2.4285922050 * m + 0.4505937099 * s;
  const B = 0.0259040371 * l + 0.7827717662 * m - 0.8086757660 * s;
  const C = Math.hypot(A, B);
  const h = ((Math.atan2(B, A) * 180) / Math.PI + 360) % 360;
  return { L, C, h };
}

export function oklchToHex(L: number, C: number, h: number): string {
  const rad = (h * Math.PI) / 180;
  const a = C * Math.cos(rad);
  const b = C * Math.sin(rad);
  const l = (L + 0.3963377774 * a + 0.2158037573 * b) ** 3;
  const m = (L - 0.1055613458 * a - 0.0638541728 * b) ** 3;
  const s = (L - 0.0894841775 * a - 1.2914855480 * b) ** 3;
  const r = linearToSrgb(4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s);
  const g = linearToSrgb(-1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s);
  const bl = linearToSrgb(-0.0041960863 * l - 0.7034186147 * m + 1.7076147010 * s);
  return `#${r.toString(16).padStart(2, '0')}${g.toString(16).padStart(2, '0')}${bl.toString(16).padStart(2, '0')}`;
}

export function generateOklchHarmony(baseHex: string, mode: ColorHarmonyMode): string[] {
  const { L, C, h } = hexToOklch(baseHex);
  const wrapH = (deg: number) => ((deg % 360) + 360) % 360;
  if (mode === 'complementary') return [baseHex, oklchToHex(L, C, wrapH(h + 180)), oklchToHex(Math.min(0.9, L + 0.12), C * 0.7, h)];
  if (mode === 'split-complementary') return [baseHex, oklchToHex(L, C, wrapH(h + 150)), oklchToHex(L, C, wrapH(h + 210))];
  if (mode === 'triadic') return [baseHex, oklchToHex(L, C, wrapH(h + 120)), oklchToHex(L, C, wrapH(h + 240))];
  return [baseHex, oklchToHex(L, C, wrapH(h + 30)), oklchToHex(L, C, wrapH(h - 30))];
}

// ════════════════════════════════════════════════════════════════════════════
// DOMAIN 10: Game Asset Generators (Parallax Backdrop, PBR Prop Sheet, HUD Kit)
// ════════════════════════════════════════════════════════════════════════════

function buildParallaxSceneSvg(ctx: SceneDrawContext): string {
  const { w, h, seed, primary, secondary, ink, muted } = ctx;
  const rng = createDeterministicStream(seed + 409);
  const buildRidge = (baseY: number, amp: number, segs: number, fill: string, opacity: number) => {
    const pts: string[] = [`M 0 ${h}`, `L 0 ${baseY.toFixed(1)}`];
    for (let i = 1; i <= segs; i++) {
      const px = (i / segs) * w;
      const py = baseY - Math.sin((i / segs) * Math.PI * (1.2 + rng.next() * 0.8)) * amp * 0.55 - rng.next() * amp * 0.45;
      pts.push(`L ${px.toFixed(1)} ${py.toFixed(1)}`);
    }
    pts.push(`L ${w} ${h} Z`);
    return `<path d="${pts.join(' ')}" fill="${fill}" opacity="${opacity.toFixed(2)}" />`;
  };
  const sunX = w * (0.28 + rng.next() * 0.52);
  const sunY = h * (0.26 + rng.next() * 0.14);
  const sunR = Math.min(w, h) * 0.14;
  const stars = Array.from({ length: 18 }, () =>
    `<circle cx="${(rng.next() * w).toFixed(1)}" cy="${(rng.next() * h * 0.48).toFixed(1)}" r="${(0.8 + rng.next() * 1.8).toFixed(1)}" fill="#FFFFFF" opacity="${(0.3 + rng.next() * 0.55).toFixed(2)}" />`,
  ).join('');
  const embers = generateProceduralScatter(w * 0.5, h * 0.72, Math.min(w, h) * 0.48, 16, seed + 511)
    .map((p) => `<circle cx="${p.x.toFixed(1)}" cy="${p.y.toFixed(1)}" r="${(p.r * 1.1).toFixed(1)}" fill="${secondary}" opacity="${(p.a * 0.78).toFixed(2)}" />`)
    .join('');

  return `<g${getTechniqueFilterAttr(ctx)}>
  ${stars}
  <circle cx="${sunX.toFixed(1)}" cy="${sunY.toFixed(1)}" r="${(sunR * 1.8).toFixed(1)}" fill="url(#karsaGlow)" />
  <circle cx="${sunX.toFixed(1)}" cy="${sunY.toFixed(1)}" r="${sunR.toFixed(1)}" fill="${secondary}" opacity="0.88" />
  ${buildRidge(h * 0.58, h * 0.22, 8, muted, 0.3)}
  ${buildRidge(h * 0.68, h * 0.16, 10, primary, 0.48)}
  ${buildRidge(h * 0.79, h * 0.13, 12, primary, 0.72)}
  ${buildRidge(h * 0.9, h * 0.08, 14, ink, 0.92)}
  ${embers}
</g>`;
}

function buildGamePropsSvg(ctx: SceneDrawContext): string {
  const { w, h, seed, primary, secondary, ink, muted, surface } = ctx;
  const rng = createDeterministicStream(seed + 733);
  const isTall = h > w;
  const cols = isTall ? 2 : 3;
  const rows = isTall ? 3 : 2;
  const gridW = w * (isTall ? 0.82 : 0.62);
  const gridH = h * (isTall ? 0.56 : 0.68);
  const ox = isTall ? (w - gridW) * 0.5 : w * 0.34;
  const oy = isTall ? h * 0.3 : h * 0.18;
  const cellW = gridW / cols;
  const cellH = gridH / rows;
  const pad = Math.min(cellW, cellH) * 0.12;
  const az = ((ctx.lightAzimuthDeg ?? 315) * Math.PI) / 180;
  const el = ((ctx.lightElevationDeg ?? 38) * Math.PI) / 180;
  const shade = computePbrShading(0.35, -0.35, 0.86, Math.cos(az) * Math.cos(el), -Math.sin(el), Math.sin(az) * Math.cos(el));
  const rimOp = Math.max(0.2, Math.min(0.85, shade.fresnel + shade.specular * 0.6)).toFixed(2);
  const labels = ['BLADE', 'SHIELD', 'POTION', 'CHEST', 'KEY', 'CRYSTAL'];
  const items: string[] = [];

  for (let i = 0; i < 6; i++) {
    const col = i % cols;
    const row = Math.floor(i / cols);
    const x = ox + col * cellW;
    const y = oy + row * cellH;
    const cx = x + cellW * 0.5;
    const cy = y + cellH * 0.46;
    const s = Math.min(cellW, cellH) * 0.28;
    const accent = i % 2 === 0 ? primary : secondary;
    let icon = '';
    if (i === 0) {
      icon = `<g transform="rotate(${(-28 + rng.next() * 14).toFixed(1)} ${cx} ${cy})"><polygon points="${cx},${cy - s * 1.15} ${cx + s * 0.22},${cy + s * 0.35} ${cx - s * 0.22},${cy + s * 0.35}" fill="${surface}" stroke="${ink}" stroke-width="1.6"/><rect x="${cx - s * 0.48}" y="${cy + s * 0.32}" width="${s * 0.96}" height="${s * 0.18}" rx="3" fill="${accent}" stroke="${ink}" stroke-width="1.4"/><rect x="${cx - s * 0.12}" y="${cy + s * 0.48}" width="${s * 0.24}" height="${s * 0.46}" rx="3" fill="${ink}"/></g>`;
    } else if (i === 1) {
      icon = `<path d="M ${cx} ${cy - s} L ${cx + s * 0.85} ${cy - s * 0.52} Q ${cx + s * 0.8} ${cy + s * 0.48} ${cx} ${cy + s * 1.05} Q ${cx - s * 0.8} ${cy + s * 0.48} ${cx - s * 0.85} ${cy - s * 0.52} Z" fill="${accent}" stroke="${ink}" stroke-width="1.8"/><path d="M ${cx} ${cy - s * 0.65} L ${cx + s * 0.48} ${cy - s * 0.35} Q ${cx + s * 0.44} ${cy + s * 0.26} ${cx} ${cy + s * 0.64} Z" fill="#FFFFFF" opacity="${rimOp}"/>`;
    } else if (i === 2) {
      icon = `<circle cx="${cx}" cy="${cy + s * 0.18}" r="${s * 0.68}" fill="${secondary}" stroke="${ink}" stroke-width="1.6"/><rect x="${cx - s * 0.24}" y="${cy - s * 0.88}" width="${s * 0.48}" height="${s * 0.42}" rx="4" fill="${surface}" stroke="${ink}" stroke-width="1.4"/><ellipse cx="${cx - s * 0.2}" cy="${cy - s * 0.02}" rx="${s * 0.14}" ry="${s * 0.28}" fill="#FFFFFF" opacity="0.55"/>`;
    } else if (i === 3) {
      icon = `<rect x="${cx - s * 0.88}" y="${cy - s * 0.42}" width="${s * 1.76}" height="${s * 1.15}" rx="6" fill="${primary}" stroke="${ink}" stroke-width="1.8"/><line x1="${cx - s * 0.88}" y1="${cy + s * 0.06}" x2="${cx + s * 0.88}" y2="${cy + s * 0.06}" stroke="${ink}" stroke-width="2"/><rect x="${cx - s * 0.18}" y="${cy - s * 0.1}" width="${s * 0.36}" height="${s * 0.36}" rx="3" fill="${secondary}" stroke="${ink}" stroke-width="1.2"/>`;
    } else if (i === 4) {
      icon = `<circle cx="${cx - s * 0.42}" cy="${cy}" r="${s * 0.42}" fill="none" stroke="${secondary}" stroke-width="${(s * 0.18).toFixed(1)}"/><line x1="${cx - s * 0.02}" y1="${cy}" x2="${cx + s * 0.92}" y2="${cy}" stroke="${ink}" stroke-width="${(s * 0.16).toFixed(1)}" stroke-linecap="round"/><line x1="${cx + s * 0.62}" y1="${cy}" x2="${cx + s * 0.62}" y2="${cy + s * 0.36}" stroke="${ink}" stroke-width="${(s * 0.14).toFixed(1)}"/>`;
    } else {
      icon = `<polygon points="${cx},${cy - s * 1.08} ${cx + s * 0.62},${cy - s * 0.15} ${cx},${cy + s * 1.02} ${cx - s * 0.62},${cy - s * 0.15}" fill="${accent}" stroke="${ink}" stroke-width="1.5"/><polygon points="${cx},${cy - s * 1.08} ${cx + s * 0.62},${cy - s * 0.15} ${cx},${cy + s * 1.02}" fill="#FFFFFF" opacity="${rimOp}"/>`;
    }
    items.push(`<g><rect x="${(x + pad * 0.5).toFixed(1)}" y="${(y + pad * 0.5).toFixed(1)}" width="${(cellW - pad).toFixed(1)}" height="${(cellH - pad).toFixed(1)}" rx="10" fill="${surface}" stroke="${muted}" stroke-opacity="0.35" stroke-width="1.2"/>${icon}<text x="${cx.toFixed(1)}" y="${(y + cellH - pad * 0.95).toFixed(1)}" text-anchor="middle" font-size="10" font-family="monospace" font-weight="600" fill="${ink}" opacity="0.78">${labels[i]}</text></g>`);
  }
  return `<g${getTechniqueFilterAttr(ctx)}>${items.join('')}</g>`;
}

function buildGameHudSvg(ctx: SceneDrawContext): string {
  const { w, h, seed, primary, secondary, ink, muted, surface } = ctx;
  const rng = createDeterministicStream(seed + 919);
  const isTall = h > w;
  const ox = isTall ? w * 0.08 : w * 0.36;
  const oy = isTall ? h * 0.28 : h * 0.14;
  const pw = isTall ? w * 0.84 : w * 0.58;
  const ph = isTall ? h * 0.62 : h * 0.72;
  const hpPct = (0.58 + rng.next() * 0.32).toFixed(2);
  const mpPct = (0.42 + rng.next() * 0.44).toFixed(2);
  const radarR = Math.min(pw, ph) * 0.14;
  const rx = ox + pw - radarR - 18;
  const ry = oy + radarR + 18;
  const slots = [0, 1, 2, 3].map((i) => {
    const sw = Math.min(54, (pw - 64) / 4);
    const sx = ox + 16 + i * (sw + 10);
    const sy = oy + ph - sw - 54;
    return `<rect x="${sx.toFixed(1)}" y="${sy.toFixed(1)}" width="${sw.toFixed(1)}" height="${sw.toFixed(1)}" rx="8" fill="${surface}" stroke="${i === 0 ? primary : muted}" stroke-width="${i === 0 ? '2.2' : '1.2'}"/><text x="${(sx + 8).toFixed(1)}" y="${(sy + 16).toFixed(1)}" font-size="10" font-family="monospace" fill="${ink}" opacity="0.65">${i + 1}</text>`;
  }).join('');

  return `<g${getTechniqueFilterAttr(ctx)}>
  <rect x="${ox.toFixed(1)}" y="${oy.toFixed(1)}" width="${pw.toFixed(1)}" height="${ph.toFixed(1)}" rx="14" fill="${ink}" fill-opacity="0.06" stroke="${muted}" stroke-opacity="0.35" stroke-dasharray="6 4"/>
  <!-- HP & MP Bars -->
  <rect x="${(ox + 16).toFixed(1)}" y="${(oy + 18).toFixed(1)}" width="${(pw * 0.52).toFixed(1)}" height="14" rx="7" fill="${ink}" opacity="0.16"/>
  <rect x="${(ox + 16).toFixed(1)}" y="${(oy + 18).toFixed(1)}" width="${(pw * 0.52 * Number(hpPct)).toFixed(1)}" height="14" rx="7" fill="${primary}"/>
  <rect x="${(ox + 16).toFixed(1)}" y="${(oy + 40).toFixed(1)}" width="${(pw * 0.4).toFixed(1)}" height="10" rx="5" fill="${ink}" opacity="0.14"/>
  <rect x="${(ox + 16).toFixed(1)}" y="${(oy + 40).toFixed(1)}" width="${(pw * 0.4 * Number(mpPct)).toFixed(1)}" height="10" rx="5" fill="${secondary}"/>
  <text x="${(ox + 18).toFixed(1)}" y="${(oy + 70).toFixed(1)}" font-size="11" font-family="monospace" font-weight="700" fill="${ink}">SCORE ${(1200 + Math.floor(rng.next() * 8800)).toLocaleString()}</text>
  <!-- Minimap Radar -->
  <circle cx="${rx.toFixed(1)}" cy="${ry.toFixed(1)}" r="${radarR.toFixed(1)}" fill="${surface}" stroke="${ink}" stroke-width="1.6" opacity="0.92"/>
  <circle cx="${rx.toFixed(1)}" cy="${ry.toFixed(1)}" r="${(radarR * 0.52).toFixed(1)}" fill="none" stroke="${muted}" stroke-dasharray="3 3"/>
  <circle cx="${(rx + (rng.next() - 0.5) * radarR).toFixed(1)}" cy="${(ry + (rng.next() - 0.5) * radarR).toFixed(1)}" r="4" fill="${primary}"/>
  <circle cx="${rx.toFixed(1)}" cy="${ry.toFixed(1)}" r="3.5" fill="${ink}"/>
  <!-- Action Slots & Quest Strip -->
  ${slots}
  <rect x="${(ox + 16).toFixed(1)}" y="${(oy + ph - 38).toFixed(1)}" width="${(pw - 32).toFixed(1)}" height="24" rx="6" fill="${surface}" stroke="${muted}" stroke-opacity="0.4"/>
  <text x="${(ox + 26).toFixed(1)}" y="${(oy + ph - 22).toFixed(1)}" font-size="10" font-family="monospace" fill="${ink}" opacity="0.82">QUEST · REACH THE NORTHERN BEACON</text>
</g>`;
}

