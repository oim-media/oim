/**
 * @license
 * Copyright (c) 2026 Xue Studios LLC
 * SPDX-License-Identifier: Apache-2.0
 */
/** Ported from the SVG Studio prototype (src/engine/iconGenerator.ts). */
import { normalizeSvg, pathsToSvg } from '@oim-media/core/v2';

export type OimColorRole =
  | 'none'
  | 'primary'
  | 'accent'
  | 'surface'
  | 'outline'
  | 'muted';


export type IconRenderMode = 'outline' | 'solid';


export type IconPresetCategory =
  | 'geometric'
  | 'seal'
  | 'badge'
  | 'frame'
  | 'divider';


export interface IconDrawSegment {
  id: string;
  type: 'line' | 'rect' | 'circle' | 'polygon';
  x1: number;
  y1: number;
  x2: number;
  y2: number;
}


export interface IconConfig {
  gridSize: 24 | 32 | 64 | 128;
  presetId: string;
  category: IconPresetCategory;
  renderMode: IconRenderMode;
  strokeWidth: number;
  strokeColor: string;
  fillColor: string;
  accentColor: string;
  strokeColorRole: OimColorRole;
  fillColorRole: OimColorRole;
  sides: number;
  cornerRadius: number;
  innerScale: number;
  rotation: number;
  customSegments: IconDrawSegment[];
}


export interface IconPresetSpec {
  id: string;
  name: string;
  category: IconPresetCategory;
  description: string;
}

export const ICON_PRESETS: IconPresetSpec[] = [
  {
    id: 'oim-prism',
    name: 'Prisma OIM',
    category: 'geometric',
    description: 'Geometría facetada con ejes concéntricos para trim draw',
  },
  {
    id: 'vector-compass',
    name: 'Brújula Vectorial',
    category: 'geometric',
    description: 'Retícula técnica con aguja cardinal continua',
  },
  {
    id: 'modular-circuit',
    name: 'Circuito Modular',
    category: 'geometric',
    description: 'Nodos enlazados en cuadrícula ortogonal',
  },
  {
    id: 'certified-seal',
    name: 'Sello Certificado',
    category: 'seal',
    description: 'Sello poligonal dentado con anillo interior y marca central',
  },
  {
    id: 'radial-stamp',
    name: 'Sello Radial',
    category: 'seal',
    description: 'Emblema radial paramétrico con muescas equidistantes',
  },
  {
    id: 'hex-badge',
    name: 'Insignia Hexagonal',
    category: 'badge',
    description: 'Escudo hexagonal modular con núcleo escalable',
  },
  {
    id: 'tech-shield',
    name: 'Escudo Técnico',
    category: 'badge',
    description: 'Insignia de seguridad OIM lista para Lottie',
  },
  {
    id: 'wireframe-hud',
    name: 'Marco Wireframe',
    category: 'frame',
    description: 'Contenedor técnico con esquinas biseladas y marcas de corte',
  },
  {
    id: 'corner-brackets',
    name: 'Esquinas de Encuadre',
    category: 'frame',
    description: 'Cuatro escuadras simétricas de precisión',
  },
  {
    id: 'diamond-divider',
    name: 'Divisor Diamante',
    category: 'divider',
    description: 'Separador horizontal simétrico con rombo central',
  },
];

export const DEFAULT_ICON_CONFIG: IconConfig = {
  gridSize: 64,
  presetId: 'oim-prism',
  category: 'geometric',
  renderMode: 'outline',
  strokeWidth: 2,
  strokeColor: '#E8FF00',
  fillColor: '#1E293B',
  accentColor: '#38BDF8',
  strokeColorRole: 'accent',
  fillColorRole: 'none',
  sides: 6,
  cornerRadius: 6,
  innerScale: 0.56,
  rotation: 0,
  customSegments: [],
};

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

function polygonPoints(
  cx: number,
  cy: number,
  r: number,
  sides: number,
  rotDeg: number
): string {
  const pts: string[] = [];
  const start = ((rotDeg - 90) * Math.PI) / 180;
  for (let i = 0; i < sides; i++) {
    const a = start + (i / sides) * Math.PI * 2;
    pts.push(`${round2(cx + Math.cos(a) * r)},${round2(cy + Math.sin(a) * r)}`);
  }
  return pts.join(' ');
}

function starburstPath(
  cx: number,
  cy: number,
  rOuter: number,
  rInner: number,
  points: number,
  rotDeg: number
): string {
  const cmds: string[] = [];
  const total = points * 2;
  const start = ((rotDeg - 90) * Math.PI) / 180;
  for (let i = 0; i < total; i++) {
    const r = i % 2 === 0 ? rOuter : rInner;
    const a = start + (i / total) * Math.PI * 2;
    const x = round2(cx + Math.cos(a) * r);
    const y = round2(cy + Math.sin(a) * r);
    cmds.push(`${i === 0 ? 'M' : 'L'}${x} ${y}`);
  }
  cmds.push('Z');
  return cmds.join(' ');
}

/**
 * Generates clean, Lottie-ready & Trim-ready OIM parametric SVG icon with strict Outline vs Solid separation
 */
export function generateParametricIconSvg(config: IconConfig): string {
  const size = config.gridSize;
  const cx = size / 2;
  const cy = size / 2;
  const pad = Math.max(3, size * 0.11);
  const r = size / 2 - pad;
  const rIn = r * Math.max(0.25, Math.min(0.85, config.innerScale));

  const isOutline = config.renderMode === 'outline';
  // Enforce OIM Outline rule: fill="none", unified stroke-width (1.5-2.5 scaled proportionally if grid > 32), round caps/joins
  const clampedStroke = isOutline
    ? Math.max(1.5, Math.min(2.5, config.strokeWidth))
    : Math.max(0, config.strokeWidth);

  const strokeAttrs = `stroke="${config.strokeColor}" stroke-width="${clampedStroke}" stroke-linecap="round" stroke-linejoin="round"`;
  const primaryFill = isOutline ? 'none' : config.fillColor;
  const accentFill = isOutline ? 'none' : config.accentColor;

  const shapes: string[] = [];

  switch (config.presetId) {
    case 'oim-prism': {
      const sides = Math.max(3, Math.min(12, Math.round(config.sides)));
      const outerPts = polygonPoints(cx, cy, r, sides, config.rotation);
      const innerPts = polygonPoints(cx, cy, rIn, sides, config.rotation + 180 / sides);
      shapes.push(`<polygon points="${outerPts}" fill="${primaryFill}" ${strokeAttrs}/>`);
      shapes.push(
        `<polygon points="${innerPts}" fill="${accentFill}" stroke="${isOutline ? config.strokeColor : config.accentColor}" stroke-width="${clampedStroke}" stroke-linecap="round" stroke-linejoin="round"/>`
      );
      shapes.push(`<circle cx="${round2(cx)}" cy="${round2(cy)}" r="${round2(r * 0.14)}" fill="${isOutline ? 'none' : config.strokeColor}" ${strokeAttrs}/>`);
      break;
    }

    case 'vector-compass': {
      shapes.push(`<circle cx="${cx}" cy="${cy}" r="${round2(r)}" fill="${primaryFill}" ${strokeAttrs}/>`);
      const needle = `M${cx} ${round2(cy - r * 0.72)} L${round2(cx + r * 0.22)} ${cy} L${cx} ${round2(cy + r * 0.72)} L${round2(cx - r * 0.22)} ${cy} Z`;
      shapes.push(`<path d="${needle}" fill="${accentFill}" ${strokeAttrs}/>`);
      shapes.push(
        `<path d="M${round2(cx - r * 0.85)} ${cy} L${round2(cx - r * 0.52)} ${cy} M${round2(cx + r * 0.52)} ${cy} L${round2(cx + r * 0.85)} ${cy}" fill="none" ${strokeAttrs}/>`
      );
      break;
    }

    case 'modular-circuit': {
      const o = r * 0.62;
      shapes.push(
        `<rect x="${round2(cx - o * 0.55)}" y="${round2(cy - o * 0.55)}" width="${round2(o * 1.1)}" height="${round2(o * 1.1)}" rx="${round2(config.cornerRadius * (size / 64))}" fill="${primaryFill}" ${strokeAttrs}/>`
      );
      shapes.push(
        `<path d="M${cx} ${round2(cy - o * 0.55)} L${cx} ${round2(cy - r)} M${cx} ${round2(cy + o * 0.55)} L${cx} ${round2(cy + r)} M${round2(cx - o * 0.55)} ${cy} L${round2(cx - r)} ${cy} M${round2(cx + o * 0.55)} ${cy} L${round2(cx + r)} ${cy}" fill="none" ${strokeAttrs}/>`
      );
      const nr = round2(Math.max(2, size * 0.055));
      shapes.push(`<circle cx="${cx}" cy="${round2(cy - r)}" r="${nr}" fill="${accentFill}" ${strokeAttrs}/>`);
      shapes.push(`<circle cx="${cx}" cy="${round2(cy + r)}" r="${nr}" fill="${accentFill}" ${strokeAttrs}/>`);
      shapes.push(`<circle cx="${round2(cx - r)}" cy="${cy}" r="${nr}" fill="${accentFill}" ${strokeAttrs}/>`);
      shapes.push(`<circle cx="${round2(cx + r)}" cy="${cy}" r="${nr}" fill="${accentFill}" ${strokeAttrs}/>`);
      break;
    }

    case 'certified-seal': {
      const teeth = Math.max(8, Math.min(20, Math.round(config.sides) * 2));
      const dStar = starburstPath(cx, cy, r, r * 0.82, teeth, config.rotation);
      shapes.push(`<path d="${dStar}" fill="${primaryFill}" ${strokeAttrs}/>`);
      shapes.push(`<circle cx="${cx}" cy="${cy}" r="${round2(rIn)}" fill="${accentFill}" ${strokeAttrs}/>`);
      const check = `M${round2(cx - rIn * 0.42)} ${round2(cy + rIn * 0.05)} L${round2(cx - rIn * 0.1)} ${round2(cy + rIn * 0.36)} L${round2(cx + rIn * 0.48)} ${round2(cy - rIn * 0.32)}`;
      shapes.push(`<path d="${check}" fill="none" ${strokeAttrs}/>`);
      break;
    }

    case 'radial-stamp': {
      shapes.push(`<circle cx="${cx}" cy="${cy}" r="${round2(r)}" fill="${primaryFill}" ${strokeAttrs}/>`);
      shapes.push(`<circle cx="${cx}" cy="${cy}" r="${round2(rIn)}" fill="${accentFill}" ${strokeAttrs}/>`);
      const spokes = Math.max(4, Math.min(16, Math.round(config.sides)));
      const spokeCmds: string[] = [];
      for (let i = 0; i < spokes; i++) {
        const a = ((config.rotation + (i * 360) / spokes) * Math.PI) / 180;
        spokeCmds.push(
          `M${round2(cx + Math.cos(a) * rIn)} ${round2(cy + Math.sin(a) * rIn)} L${round2(cx + Math.cos(a) * r)} ${round2(cy + Math.sin(a) * r)}`
        );
      }
      shapes.push(`<path d="${spokeCmds.join(' ')}" fill="none" ${strokeAttrs}/>`);
      break;
    }

    case 'hex-badge': {
      const hex = polygonPoints(cx, cy, r, 6, config.rotation);
      const innerHex = polygonPoints(cx, cy, rIn, 6, config.rotation);
      shapes.push(`<polygon points="${hex}" fill="${primaryFill}" ${strokeAttrs}/>`);
      shapes.push(`<polygon points="${innerHex}" fill="${accentFill}" ${strokeAttrs}/>`);
      break;
    }

    case 'tech-shield': {
      const w = r * 0.88;
      const top = cy - r * 0.92;
      const mid = cy + r * 0.1;
      const bot = cy + r * 0.96;
      const dShield = `M${cx} ${round2(top)} L${round2(cx + w)} ${round2(top + r * 0.32)} L${round2(cx + w * 0.9)} ${round2(mid)} Q${round2(cx + w * 0.55)} ${round2(bot - r * 0.2)} ${cx} ${round2(bot)} Q${round2(cx - w * 0.55)} ${round2(bot - r * 0.2)} ${round2(cx - w * 0.9)} ${round2(mid)} L${round2(cx - w)} ${round2(top + r * 0.32)} Z`;
      shapes.push(`<path d="${dShield}" fill="${primaryFill}" ${strokeAttrs}/>`);
      shapes.push(
        `<path d="M${cx} ${round2(top + r * 0.38)} L${cx} ${round2(bot - r * 0.38)} M${round2(cx - w * 0.45)} ${round2(cy - r * 0.05)} L${round2(cx + w * 0.45)} ${round2(cy - r * 0.05)}" fill="none" ${strokeAttrs}/>`
      );
      break;
    }

    case 'wireframe-hud': {
      const x1 = pad;
      const y1 = pad;
      const x2 = size - pad;
      const y2 = size - pad;
      const c = Math.max(3, Math.min(r * 0.45, config.cornerRadius * (size / 48)));
      const dFrame = `M${round2(x1 + c)} ${round2(y1)} L${round2(x2 - c)} ${round2(y1)} L${round2(x2)} ${round2(y1 + c)} L${round2(x2)} ${round2(y2 - c)} L${round2(x2 - c)} ${round2(y2)} L${round2(x1 + c)} ${round2(y2)} L${round2(x1)} ${round2(y2 - c)} L${round2(x1)} ${round2(y1 + c)} Z`;
      shapes.push(`<path d="${dFrame}" fill="${primaryFill}" ${strokeAttrs}/>`);
      shapes.push(
        `<path d="M${round2(x1 + c)} ${round2(cy)} L${round2(x1 + c * 2.2)} ${round2(cy)} M${round2(x2 - c * 2.2)} ${round2(cy)} L${round2(x2 - c)} ${round2(cy)}" fill="none" ${strokeAttrs}/>`
      );
      break;
    }

    case 'corner-brackets': {
      const x1 = pad;
      const y1 = pad;
      const x2 = size - pad;
      const y2 = size - pad;
      const arm = r * 0.55;
      const d = [
        `M${round2(x1)} ${round2(y1 + arm)} L${round2(x1)} ${round2(y1)} L${round2(x1 + arm)} ${round2(y1)}`,
        `M${round2(x2 - arm)} ${round2(y1)} L${round2(x2)} ${round2(y1)} L${round2(x2)} ${round2(y1 + arm)}`,
        `M${round2(x2)} ${round2(y2 - arm)} L${round2(x2)} ${round2(y2)} L${round2(x2 - arm)} ${round2(y2)}`,
        `M${round2(x1 + arm)} ${round2(y2)} L${round2(x1)} ${round2(y2)} L${round2(x1)} ${round2(y2 - arm)}`,
      ].join(' ');
      shapes.push(`<path d="${d}" fill="none" ${strokeAttrs}/>`);
      break;
    }

    case 'diamond-divider':
    default: {
      const x1 = pad;
      const x2 = size - pad;
      const dr = r * 0.34;
      shapes.push(
        `<path d="M${round2(x1)} ${cy} L${round2(cx - dr * 1.4)} ${cy} M${round2(cx + dr * 1.4)} ${cy} L${round2(x2)} ${cy}" fill="none" ${strokeAttrs}/>`
      );
      const dDiamond = `M${cx} ${round2(cy - dr)} L${round2(cx + dr)} ${cy} L${cx} ${round2(cy + dr)} L${round2(cx - dr)} ${cy} Z`;
      shapes.push(`<path d="${dDiamond}" fill="${accentFill}" ${strokeAttrs}/>`);
      break;
    }
  }

  // Append any user-drawn snap-to-grid segments
  for (const seg of config.customSegments) {
    if (seg.type === 'line') {
      shapes.push(
        `<line x1="${round2(seg.x1)}" y1="${round2(seg.y1)}" x2="${round2(seg.x2)}" y2="${round2(seg.y2)}" fill="none" ${strokeAttrs}/>`
      );
    } else if (seg.type === 'rect') {
      const rx = Math.min(seg.x1, seg.x2);
      const ry = Math.min(seg.y1, seg.y2);
      const rw = Math.max(2, Math.abs(seg.x2 - seg.x1));
      const rh = Math.max(2, Math.abs(seg.y2 - seg.y1));
      shapes.push(
        `<rect x="${round2(rx)}" y="${round2(ry)}" width="${round2(rw)}" height="${round2(rh)}" rx="${round2(config.cornerRadius * 0.5)}" fill="${primaryFill}" ${strokeAttrs}/>`
      );
    } else if (seg.type === 'circle') {
      const rad = Math.max(2, Math.hypot(seg.x2 - seg.x1, seg.y2 - seg.y1));
      shapes.push(
        `<circle cx="${round2(seg.x1)}" cy="${round2(seg.y1)}" r="${round2(rad)}" fill="${primaryFill}" ${strokeAttrs}/>`
      );
    }
  }

  const raw = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${size} ${size}">${shapes.join('')}</svg>`;
  // Leaves the module only as clean paths: nothing the .oim would refuse or lose.
  const result = normalizeSvg(raw);
  if (result.ok === false) throw new Error(`Icon cannot be drawn: ${result.reason}`);
  if (result.losses.length > 0) throw new Error(`Icon would lose: ${result.losses.map((l) => l.reason).join('; ')}`);
  return pathsToSvg(result.value);
}
