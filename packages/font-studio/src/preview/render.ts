/**
 * @license
 * Copyright (c) 2026 Xue Studios LLC
 * SPDX-License-Identifier: Apache-2.0
 */

import type { Contour, FontProject } from '../schema/types.js';
import { resolveGlyphContours } from '../geometry/alphabet.js';
import { getKerningValue } from '../spacing/kerning.js';

export interface PreviewOptions {
  padding?: number;
  lineHeightRatio?: number;
  fill?: string;
  background?: string;
  showMetrics?: boolean;
  kerning?: boolean;
}

export function buildCodepointMap(project: FontProject): Map<number, string> {
  const map = new Map<number, string>();
  for (const glyph of Object.values(project.glyphs)) {
    for (const cp of glyph.codepoints) {
      if (!map.has(cp)) map.set(cp, glyph.name);
    }
  }
  return map;
}

function fmt(n: number): string {
  const r = Math.round(n * 100) / 100;
  return String(Object.is(r, -0) ? 0 : r);
}

function contoursToSvgPathAt(
  contours: readonly Contour[],
  originX: number,
  baselineY: number,
  scale: number
): string {
  const parts: string[] = [];
  const sx = (x: number) => fmt(originX + x * scale);
  const sy = (y: number) => fmt(baselineY - y * scale);

  for (const c of contours) {
    for (const cmd of c.commands) {
      if (cmd.type === 'M' || cmd.type === 'L') {
        parts.push(`${cmd.type}${sx(cmd.x)} ${sy(cmd.y)}`);
      } else if (cmd.type === 'C') {
        parts.push(
          `C${sx(cmd.cp1x)} ${sy(cmd.cp1y)} ${sx(cmd.cp2x)} ${sy(cmd.cp2y)} ${sx(cmd.x)} ${sy(cmd.y)}`
        );
      } else {
        parts.push('Z');
      }
    }
  }
  return parts.join(' ');
}

export interface PlacedGlyph {
  contours: readonly Contour[];
  x: number;
}

/** Places a line of text: every glyph's outlines with its pen position in pixels, kerning included. */
export function layoutLine(
  project: FontProject,
  cpMap: ReadonlyMap<number, string>,
  contourCache: Map<string, Contour[]>,
  line: string,
  startX: number,
  size: number,
  useKerning: boolean
): { glyphs: PlacedGlyph[]; endX: number } {
  const scale = size / project.metrics.unitsPerEm;
  const glyphs: PlacedGlyph[] = [];
  let cursorX = startX;
  let prevName: string | null = null;

  for (const ch of line) {
    const cp = ch.codePointAt(0)!;
    const glyphName = cpMap.get(cp) ?? '.notdef';
    const glyph = project.glyphs[glyphName];
    if (!glyph) continue;

    if (useKerning && prevName) {
      const k = getKerningValue(project, prevName, glyphName);
      cursorX += k * scale;
    }

    let contours = contourCache.get(glyphName);
    if (!contours) {
      contours = resolveGlyphContours(project, glyphName);
      contourCache.set(glyphName, contours);
    }

    if (contours.length > 0) glyphs.push({ contours, x: cursorX });

    cursorX += glyph.advanceWidth * scale;
    prevName = glyphName;
  }

  return { glyphs, endX: cursorX };
}

const COLOR = /^(?:#[0-9a-f]{3,8}|[a-z]{1,32}|(?:rgb|hsl)a?\([\d\s.,%/]{1,64}\))$/i;

/** Colors go into the markup: anything else could add attributes, scripts or remote references. */
function assertColor(value: string): string {
  if (typeof value !== 'string' || !COLOR.test(value)) throw new Error('Preview colors must be hex, rgb(), hsl() or a color name');
  return value;
}

/**
 * Render arbitrary text into a self-contained SVG using only vector `<path>` outlines
 * from the FontProject (zero DOM, zero network, zero external fonts).
 */
export function renderPreview(
  project: FontProject,
  text: string,
  size = 72,
  options: PreviewOptions = {}
): string {
  const pad = options.padding ?? Math.round(size * 0.45);
  const lineRatio = options.lineHeightRatio ?? 1.32;
  const fill = assertColor(options.fill ?? '#141413');
  const background = assertColor(options.background ?? '#faf9f5');
  const useKerning = options.kerning ?? true;

  const cpMap = buildCodepointMap(project);
  const contourCache = new Map<string, Contour[]>();
  const lines = text.split('\n');
  const scale = size / project.metrics.unitsPerEm;
  const ascentPx = project.metrics.ascender * scale;
  const descentPx = -project.metrics.descender * scale;
  const lineHeight = size * lineRatio;

  const allPaths: string[] = [];
  const guideLines: string[] = [];
  let maxWidth = 0;

  for (let i = 0; i < lines.length; i++) {
    const baselineY = pad + ascentPx + i * lineHeight;
    const { glyphs, endX } = layoutLine(
      project,
      cpMap,
      contourCache,
      lines[i],
      pad,
      size,
      useKerning
    );
    for (const g of glyphs) allPaths.push(contoursToSvgPathAt(g.contours, g.x, baselineY, scale));
    if (endX + pad > maxWidth) maxWidth = endX + pad;

    if (options.showMetrics) {
      const ys: Array<[number, string]> = [
        [baselineY, '#d9534f'],
        [baselineY - project.metrics.xHeight * scale, '#3b82f6'],
        [baselineY - project.metrics.capHeight * scale, '#10b981'],
        [baselineY - project.metrics.ascender * scale, '#9ca3af'],
        [baselineY - project.metrics.descender * scale, '#9ca3af'],
      ];
      for (const [y, color] of ys) {
        guideLines.push(
          `<line x1="0" y1="${fmt(y)}" x2="100%" y2="${fmt(y)}" stroke="${color}" stroke-width="0.75" stroke-dasharray="4 4" opacity="0.55"/>`
        );
      }
    }
  }

  const width = Math.max(120, Math.ceil(maxWidth));
  const height = Math.ceil(pad + ascentPx + (lines.length - 1) * lineHeight + descentPx + pad);

  return [
    `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">`,
    `<rect width="100%" height="100%" fill="${background}"/>`,
    ...guideLines,
    allPaths.length > 0 ? `<path fill="${fill}" fill-rule="nonzero" d="${allPaths.join(' ')}"/>` : '',
    `</svg>`,
  ]
    .filter(Boolean)
    .join('\n');
}

export const SPECIMEN_PANGRAM_ES =
  'El pingüino Wenceslao hizo kilómetros bajo exhaustiva lluvia y frío';
export const SPECIMEN_HAMBURGEFONSTIV = 'Hamburgefonstiv';
export const SPECIMEN_KERNING_PAIRS = 'AV VA AW WA To Te Ty Tr LT LV P. P, Va Wo Ya ÁV Tó';

/**
 * Render a complete multi-tier vector SVG specimen sheet (no network, no `<text>`, no external fonts):
 * includes alphabet, "Hamburgefonstiv", Spanish pangram, numbers, punctuation, and kerning pairs.
 */
export function renderSpecimenSheet(project: FontProject): string {
  const width = 1280;
  const padX = 56;
  const cpMap = buildCodepointMap(project);
  const contourCache = new Map<string, Contour[]>();

  interface Row {
    text: string;
    size: number;
    gapBefore: number;
    kerning?: boolean;
    metrics?: boolean;
  }

  const rows: Row[] = [
    { text: `${project.familyName} ${project.styleName}`, size: 84, gapBefore: 48, metrics: true },
    { text: SPECIMEN_HAMBURGEFONSTIV, size: 78, gapBefore: 36, metrics: true },
    { text: 'ABCDEFGHIJKLMNOPQRSTUVWXYZ ÁÉÍÓÚÜÑ', size: 42, gapBefore: 36 },
    { text: 'abcdefghijklmnopqrstuvwxyz áéíóúüñ', size: 44, gapBefore: 18 },
    { text: '0123456789  ¿¡«»€ºª  .,;:!?-&%()[]{}', size: 40, gapBefore: 24 },
    { text: SPECIMEN_PANGRAM_ES, size: 32, gapBefore: 32 },
    { text: SPECIMEN_PANGRAM_ES, size: 24, gapBefore: 22 },
    { text: SPECIMEN_KERNING_PAIRS, size: 46, gapBefore: 34, kerning: true },
    { text: 'AV VA To Ty LT P. WA Ya ÁV Tó  (kern off)', size: 36, gapBefore: 18, kerning: false },
  ];

  const elements: string[] = [];
  let cursorY = 30;

  for (const row of rows) {
    const scale = row.size / project.metrics.unitsPerEm;
    const ascent = project.metrics.ascender * scale;
    const descent = -project.metrics.descender * scale;
    cursorY += row.gapBefore + ascent;

    if (row.metrics) {
      const guides: Array<[number, string]> = [
        [cursorY, '#d9534f'],
        [cursorY - project.metrics.xHeight * scale, '#3b82f6'],
        [cursorY - project.metrics.capHeight * scale, '#10b981'],
      ];
      for (const [y, color] of guides) {
        elements.push(
          `<line x1="${padX}" y1="${fmt(y)}" x2="${width - padX}" y2="${fmt(y)}" stroke="${color}" stroke-width="0.8" stroke-dasharray="4 4" opacity="0.45"/>`
        );
      }
    }

    const { glyphs } = layoutLine(project, cpMap, contourCache, row.text, padX, row.size, row.kerning ?? true);
    const paths = glyphs.map((g) => contoursToSvgPathAt(g.contours, g.x, cursorY, scale));
    if (paths.length > 0) {
      elements.push(`<path fill="#141413" fill-rule="nonzero" d="${paths.join(' ')}"/>`);
    }

    cursorY += descent;
  }

  const height = Math.ceil(cursorY + 56);
  return [
    `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">`,
    `<rect width="100%" height="100%" fill="#faf9f5"/>`,
    `<rect x="20" y="20" width="${width - 40}" height="${height - 40}" fill="none" stroke="#e2dfd7" stroke-width="1.5"/>`,
    ...elements,
    `</svg>`,
  ].join('\n');
}
