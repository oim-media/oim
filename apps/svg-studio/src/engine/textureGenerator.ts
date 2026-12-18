/**
 * @license
 * Copyright (c) 2026 Xue Studios LLC
 * SPDX-License-Identifier: Apache-2.0
 */
import type { TextureConfig, TexturePresetId } from '../types/oim';

export interface TexturePresetSpec {
  id: TexturePresetId;
  name: string;
  kind: 'filter' | 'pattern';
  description: string;
}

export const TEXTURE_PRESETS: TexturePresetSpec[] = [
  {
    id: 'none',
    name: 'Sin textura',
    kind: 'filter',
    description: 'Vectores limpios sin filtros ni patrones (coste GPU mínimo)',
  },
  {
    id: 'grain_35mm',
    name: 'Grano Analógico 35mm',
    kind: 'filter',
    description: 'Ruido orgánico de película compuesto sobre el alfa del vector',
  },
  {
    id: 'kraft_paper',
    name: 'Papel Orgánico / Kraft',
    kind: 'filter',
    description: 'Micro-relieve fibroso con iluminación difusa suave',
  },
  {
    id: 'watercolor_ink',
    name: 'Tinta Rugosa / Acuarela',
    kind: 'filter',
    description: 'Bordes orgánicos desplazados con feTurbulence + feDisplacementMap',
  },
  {
    id: 'emboss',
    name: 'Relieve / Emboss',
    kind: 'filter',
    description: 'Bisel especular vectorial endurecido en espacio sRGB',
  },
  {
    id: 'halftone',
    name: 'Semitono (Halftone)',
    kind: 'pattern',
    description: 'Trama vectorial 100% escalable de puntos de semitono',
  },
  {
    id: 'scanlines',
    name: 'Líneas Grabadas / Scanlines',
    kind: 'pattern',
    description: 'Grabado lineal de precisión y trama editorial',
  },
  {
    id: 'geometric_mesh',
    name: 'Trama Geométrica',
    kind: 'pattern',
    description: 'Malla romboidal vectorial reutilizable',
  },
];

export const DEFAULT_TEXTURE_CONFIG: TextureConfig = {
  preset: 'none',
  intensity: 0.45,
  scale: 1.0,
  octaves: 2,
  regionPaddingPct: 10,
  tintColor: '#E8FF00',
  applyMode: 'filter',
  seed: 7,
};

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

/**
 * Build Safari/WebKit-hardened <filter> or <pattern> defs markup
 * Always enforces: color-interpolation-filters="sRGB", numOctaves in [1..3], explicit x/y/width/height bounds
 */
export function buildProceduralTextureDefs(config: TextureConfig): {
  defsMarkup: string;
  filterId?: string;
  patternId?: string;
  isPattern: boolean;
} {
  if (config.preset === 'none') {
    return { defsMarkup: '', isPattern: false };
  }

  const octaves = Math.max(1, Math.min(3, Math.round(config.octaves)));
  const intensity = Math.max(0.05, Math.min(1, config.intensity));
  const scale = Math.max(0.4, Math.min(3, config.scale));
  const padPct = Math.max(5, Math.min(30, Math.round(config.regionPaddingPct)));
  const bounds = `x="-${padPct}%" y="-${padPct}%" width="${100 + padPct * 2}%" height="${100 + padPct * 2}%"`;
  const srgb = `color-interpolation-filters="sRGB"`;

  switch (config.preset) {
    case 'grain_35mm': {
      const freq = round2(0.65 / scale);
      const alpha = round2(0.18 + intensity * 0.42);
      const filterId = 'oim-tex-grain';
      return {
        isPattern: false,
        filterId,
        defsMarkup: `<filter id="${filterId}" ${bounds} ${srgb}><feTurbulence type="fractalNoise" baseFrequency="${freq}" numOctaves="${octaves}" seed="${config.seed}" result="noise"/><feColorMatrix type="matrix" values="0 0 0 0 1 0 0 0 0 1 0 0 0 0 1 0 0 0 ${alpha} 0" in="noise" result="grainAlpha"/><feComposite in="grainAlpha" in2="SourceAlpha" operator="in" result="clippedGrain"/><feBlend in="SourceGraphic" in2="clippedGrain" mode="overlay"/></filter>`,
      };
    }

    case 'kraft_paper': {
      const freq = round2(0.045 / scale);
      const surfaceScale = round2(0.8 + intensity * 2.4);
      const filterId = 'oim-tex-kraft';
      return {
        isPattern: false,
        filterId,
        defsMarkup: `<filter id="${filterId}" ${bounds} ${srgb}><feTurbulence type="fractalNoise" baseFrequency="${freq}" numOctaves="${octaves}" seed="${config.seed}" result="paperNoise"/><feDiffuseLighting in="paperNoise" lighting-color="#ffffff" surfaceScale="${surfaceScale}" result="paperLight"><feDistantLight azimuth="45" elevation="62"/></feDiffuseLighting><feComposite in="paperLight" in2="SourceAlpha" operator="in" result="clippedPaper"/><feBlend in="SourceGraphic" in2="clippedPaper" mode="multiply"/></filter>`,
      };
    }

    case 'watercolor_ink': {
      const freq = round2(0.032 / scale);
      const dispScale = round2(2 + intensity * 9);
      const filterId = 'oim-tex-watercolor';
      return {
        isPattern: false,
        filterId,
        defsMarkup: `<filter id="${filterId}" ${bounds} ${srgb}><feTurbulence type="turbulence" baseFrequency="${freq}" numOctaves="${octaves}" seed="${config.seed}" result="inkNoise"/><feDisplacementMap in="SourceGraphic" in2="inkNoise" scale="${dispScale}" xChannelSelector="R" yChannelSelector="G"/></filter>`,
      };
    }

    case 'emboss': {
      const blur = round2(0.6 + intensity * 1.4);
      const surface = round2(1.5 + intensity * 3.5);
      const filterId = 'oim-tex-emboss';
      return {
        isPattern: false,
        filterId,
        defsMarkup: `<filter id="${filterId}" ${bounds} ${srgb}><feGaussianBlur in="SourceAlpha" stdDeviation="${blur}" result="blur"/><feSpecularLighting in="blur" surfaceScale="${surface}" specularConstant="0.85" specularExponent="20" lighting-color="#ffffff" result="specOut"><fePointLight x="-4000" y="-6000" z="8000"/></feSpecularLighting><feComposite in="specOut" in2="SourceAlpha" operator="in" result="specClipped"/><feComposite in="SourceGraphic" in2="specClipped" operator="arithmetic" k1="0" k2="1" k3="0.65" k4="0"/></filter>`,
      };
    }

    case 'halftone': {
      const step = round2(8 * scale);
      const r = round2(Math.max(0.8, (step * 0.36) * (0.4 + intensity * 0.7)));
      const patternId = 'oim-pat-halftone';
      return {
        isPattern: true,
        patternId,
        defsMarkup: `<pattern id="${patternId}" width="${step}" height="${step}" patternUnits="userSpaceOnUse"><circle cx="${round2(step / 2)}" cy="${round2(step / 2)}" r="${r}" fill="${config.tintColor}" fill-opacity="${round2(0.35 + intensity * 0.55)}"/></pattern>`,
      };
    }

    case 'scanlines': {
      const step = round2(6 * scale);
      const sw = round2(Math.max(0.8, step * 0.28 * (0.4 + intensity * 0.8)));
      const patternId = 'oim-pat-scanlines';
      return {
        isPattern: true,
        patternId,
        defsMarkup: `<pattern id="${patternId}" width="${step}" height="${step}" patternUnits="userSpaceOnUse" patternTransform="rotate(35)"><line x1="0" y1="0" x2="0" y2="${step}" stroke="${config.tintColor}" stroke-width="${sw}" stroke-opacity="${round2(0.3 + intensity * 0.6)}"/></pattern>`,
      };
    }

    case 'geometric_mesh': {
      const step = round2(14 * scale);
      const half = round2(step / 2);
      const sw = round2(0.7 + intensity * 1.1);
      const patternId = 'oim-pat-mesh';
      return {
        isPattern: true,
        patternId,
        defsMarkup: `<pattern id="${patternId}" width="${step}" height="${step}" patternUnits="userSpaceOnUse"><path d="M${half} 0 L${step} ${half} L${half} ${step} L0 ${half} Z" fill="none" stroke="${config.tintColor}" stroke-width="${sw}" stroke-opacity="${round2(0.3 + intensity * 0.55)}"/></pattern>`,
      };
    }

    default:
      return { defsMarkup: '', isPattern: false };
  }
}

/**
 * Strip previously injected OIM procedural textures cleanly before applying a new one
 */
export function stripOimProceduralTexture(svgXml: string): string {
  let out = svgXml;
  // Remove previous oim-tex-* filters and oim-pat-* patterns (including prefixed variants like oim-xxxx-oim-tex-*)
  out = out.replace(
    /<filter\b[^>]*id\s*=\s*["'][^"']*oim-tex-[^"']*["'][^>]*>[\s\S]*?<\/filter>/gi,
    ''
  );
  out = out.replace(
    /<pattern\b[^>]*id\s*=\s*["'][^"']*oim-pat-[^"']*["'][^>]*>[\s\S]*?<\/pattern>/gi,
    ''
  );
  // Remove overlay pattern rect if present
  out = out.replace(/<rect\b[^>]*data-oim-texture-overlay="true"[^>]*\/?>/gi, '');
  // Unwrap data-oim-filter-wrap group
  out = out.replace(
    /<g\b[^>]*data-oim-filter-wrap="true"[^>]*>([\s\S]*?)<\/g>/gi,
    '$1'
  );
  // Remove empty defs
  out = out.replace(/<defs\b[^>]*>\s*<\/defs>/gi, '');
  return out;
}

/**
 * Inject a Safari/OIM-safe procedural filter or pattern onto any SVG document
 */
export function injectTextureIntoSvg(svgXml: string, config: TextureConfig): string {
  const clean = stripOimProceduralTexture(svgXml);
  if (config.preset === 'none') return clean;

  const built = buildProceduralTextureDefs(config);
  if (!built.defsMarkup) return clean;

  // Insert into existing <defs> or create new <defs> right after opening <svg ...>
  let withDefs = clean;
  if (/<defs\b[^>]*>/i.test(withDefs)) {
    withDefs = withDefs.replace(/<defs\b([^>]*)>/i, `<defs$1>${built.defsMarkup}`);
  } else {
    withDefs = withDefs.replace(/<svg\b([^>]*)>/i, `<svg$1><defs>${built.defsMarkup}</defs>`);
  }

  if (!built.isPattern && built.filterId) {
    // Wrap non-defs inner content in a filtered <g>
    const match = withDefs.match(/^(<svg\b[^>]*>(?:<defs\b[^>]*>[\s\S]*?<\/defs>)?)([\s\S]*)(<\/svg>)$/i);
    if (match) {
      return `${match[1]}<g data-oim-filter-wrap="true" filter="url(#${built.filterId})">${match[2]}</g>${match[3]}`;
    }
  } else if (built.isPattern && built.patternId) {
    // Apply pattern overlay clipped/blended over viewBox
    const vbMatch = withDefs.match(/\bviewBox\s*=\s*["']\s*([^"']+)\s*["']/i);
    let x = 0;
    let y = 0;
    let w = 600;
    let h = 240;
    if (vbMatch) {
      const parts = vbMatch[1].trim().split(/[\s,]+/).map(Number);
      if (parts.length === 4 && parts.every(Number.isFinite)) {
        [x, y, w, h] = parts;
      }
    }
    const overlay = `<rect data-oim-texture-overlay="true" x="${x}" y="${y}" width="${w}" height="${h}" fill="url(#${built.patternId})" pointer-events="none"/>`;
    return withDefs.replace(/<\/svg>\s*$/i, `${overlay}</svg>`);
  }

  return withDefs;
}
