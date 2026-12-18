/**
 * @license
 * Copyright (c) 2026 Xue Studios LLC
 * SPDX-License-Identifier: Apache-2.0
 */
import opentype from 'opentype.js';

export interface FontCatalogEntry {
  id: string;
  name: string;
  family: string;
  source: 'bundled' | 'cdn' | 'builtin' | 'uploaded';
  url?: string;
  note: string;
}

export const BUILTIN_AND_CDN_FONTS: FontCatalogEntry[] = [
  {
    id: 'asap-bold',
    name: 'Asap Bold (WOFF Bézier)',
    family: 'Asap',
    source: 'bundled',
    url: 'https://cdn.jsdelivr.net/npm/@fontsource/asap@5.0.8/files/asap-latin-700-normal.woff',
    note: 'Fuente WOFF real empaquetada localmente con curvas Bézier Q/C',
  },
  {
    id: 'syne-extrabold',
    name: 'Syne ExtraBold (WOFF Bézier)',
    family: 'Syne',
    source: 'bundled',
    url: 'https://cdn.jsdelivr.net/npm/@fontsource/syne@5.0.8/files/syne-latin-800-normal.woff',
    note: 'Display vanguardista WOFF real con curvas Bézier Q/C',
  },
  {
    id: 'jetbrains-mono-bold',
    name: 'JetBrains Mono Bold (WOFF Bézier)',
    family: 'JetBrains Mono',
    source: 'bundled',
    url: 'https://cdn.jsdelivr.net/npm/@fontsource/jetbrains-mono@5.0.19/files/jetbrains-mono-latin-700-normal.woff',
    note: 'Monospace técnica WOFF real con curvas Bézier Q/C',
  },
  {
    id: 'archivo-black',
    name: 'Archivo Black (CDN WOFF)',
    family: 'Archivo Black',
    source: 'cdn',
    url: 'https://cdn.jsdelivr.net/npm/@fontsource/archivo-black@5.0.8/files/archivo-black-latin-400-normal.woff',
    note: 'Titulares compactos de alto impacto via CDN (CORS)',
  },
  {
    id: 'oim-display-sans',
    name: 'OIM Geometric Fallback',
    family: 'OIM Display Sans',
    source: 'builtin',
    note: 'Fallback geométrico de emergencia sin red',
  },
];

const bundledUrlRegistry = new Map<string, string>();

export function registerBundledFontUrls(urls: Record<string, string>): void {
  for (const [id, url] of Object.entries(urls)) {
    bundledUrlRegistry.set(id, url);
  }
}

// Simple stroked-to-ribbon polygon helper for constructing crisp geometric opentype.Path outlines
// Units per EM = 1000, capHeight = 720, baseline = 0
function addRect(path: opentype.Path, x: number, y: number, w: number, h: number) {
  path.moveTo(x, y);
  path.lineTo(x + w, y);
  path.lineTo(x + w, y + h);
  path.lineTo(x, y + h);
  path.close();
}

function addThickSegment(
  path: opentype.Path,
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  thickness: number
) {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const len = Math.hypot(dx, dy) || 1;
  const nx = (-dy / len) * (thickness / 2);
  const ny = (dx / len) * (thickness / 2);
  path.moveTo(x1 + nx, y1 + ny);
  path.lineTo(x2 + nx, y2 + ny);
  path.lineTo(x2 - nx, y2 - ny);
  path.lineTo(x1 - nx, y1 - ny);
  path.close();
}

function addRing(
  path: opentype.Path,
  cx: number,
  cy: number,
  rx: number,
  ry: number,
  thickness: number,
  steps = 20
) {
  // Outer contour CCW
  for (let i = 0; i <= steps; i++) {
    const a = (i / steps) * Math.PI * 2;
    const x = cx + Math.cos(a) * rx;
    const y = cy + Math.sin(a) * ry;
    if (i === 0) path.moveTo(x, y);
    else path.lineTo(x, y);
  }
  path.close();
  // Inner contour CW (hole)
  const irx = Math.max(20, rx - thickness);
  const iry = Math.max(20, ry - thickness);
  for (let i = steps; i >= 0; i--) {
    const a = (i / steps) * Math.PI * 2;
    const x = cx + Math.cos(a) * irx;
    const y = cy + Math.sin(a) * iry;
    if (i === steps) path.moveTo(x, y);
    else path.lineTo(x, y);
  }
  path.close();
}

function buildCharPath(char: string, mono: boolean): { path: opentype.Path; advance: number } {
  const p = new opentype.Path();
  const sw = mono ? 96 : 116; // stroke weight
  const H = 720;
  const W = mono ? 540 : 560;
  const L = 55;
  const R = L + W - 110;
  const M = (L + R) / 2;
  const adv = mono ? 620 : 620;

  // Handle accented base characters + diacritics
  const diacriticMap: Record<string, { base: string; mark: 'acute' | 'grave' | 'tilde' | 'umlaut' | 'cedilla' | 'circ' }> = {
    Á: { base: 'A', mark: 'acute' },
    É: { base: 'E', mark: 'acute' },
    Í: { base: 'I', mark: 'acute' },
    Ó: { base: 'O', mark: 'acute' },
    Ú: { base: 'U', mark: 'acute' },
    Ñ: { base: 'N', mark: 'tilde' },
    Ü: { base: 'U', mark: 'umlaut' },
    Ä: { base: 'A', mark: 'umlaut' },
    Ö: { base: 'O', mark: 'umlaut' },
    À: { base: 'A', mark: 'grave' },
    È: { base: 'E', mark: 'grave' },
    Ê: { base: 'E', mark: 'circ' },
    Ç: { base: 'C', mark: 'cedilla' },
  };

  const upper = char.toUpperCase();
  if (diacriticMap[upper]) {
    const { base, mark } = diacriticMap[upper];
    const baseRes = buildCharPath(base, mono);
    const bp = baseRes.path;
    const cx = baseRes.advance / 2;
    if (mark === 'acute') {
      addThickSegment(bp, cx - 35, H + 55, cx + 65, H + 150, 74);
    } else if (mark === 'grave') {
      addThickSegment(bp, cx + 35, H + 55, cx - 65, H + 150, 74);
    } else if (mark === 'tilde') {
      addThickSegment(bp, cx - 120, H + 85, cx, H + 125, 68);
      addThickSegment(bp, cx - 10, H + 125, cx + 120, H + 85, 68);
    } else if (mark === 'umlaut') {
      addRect(bp, cx - 110, H + 65, 76, 76);
      addRect(bp, cx + 34, H + 65, 76, 76);
    } else if (mark === 'circ') {
      addThickSegment(bp, cx - 90, H + 65, cx, H + 145, 68);
      addThickSegment(bp, cx, H + 145, cx + 90, H + 65, 68);
    } else if (mark === 'cedilla') {
      addRect(bp, cx - 35, -130, 72, 110);
    }
    return { path: bp, advance: baseRes.advance };
  }

  switch (upper) {
    case ' ':
      return { path: p, advance: mono ? 620 : 280 };
    case 'A':
      addThickSegment(p, L + 30, 0, M, H, sw);
      addThickSegment(p, M, H, R - 30, 0, sw);
      addRect(p, L + 95, 220, R - L - 190, sw * 0.9);
      return { path: p, advance: adv };
    case 'B':
      addRect(p, L, 0, sw, H);
      addRect(p, L, H - sw, W - 180, sw);
      addRect(p, L, H / 2 - sw / 2, W - 165, sw);
      addRect(p, L, 0, W - 165, sw);
      addRect(p, R - sw - 20, H / 2, sw, H / 2);
      addRect(p, R - sw, 0, sw, H / 2);
      return { path: p, advance: adv };
    case 'C':
      addRect(p, L, 0, sw, H);
      addRect(p, L, H - sw, R - L, sw);
      addRect(p, L, 0, R - L, sw);
      return { path: p, advance: mono ? 620 : 570 };
    case 'D':
      addRect(p, L, 0, sw, H);
      addRect(p, L, H - sw, R - L - 70, sw);
      addRect(p, L, 0, R - L - 70, sw);
      addThickSegment(p, R - 80, H - sw / 2, R, H - 140, sw);
      addRect(p, R - sw, 120, sw, H - 240);
      addThickSegment(p, R, 140, R - 80, sw / 2, sw);
      return { path: p, advance: adv };
    case 'E':
      addRect(p, L, 0, sw, H);
      addRect(p, L, H - sw, R - L, sw);
      addRect(p, L, H / 2 - sw / 2, R - L - 60, sw);
      addRect(p, L, 0, R - L, sw);
      return { path: p, advance: mono ? 620 : 560 };
    case 'F':
      addRect(p, L, 0, sw, H);
      addRect(p, L, H - sw, R - L, sw);
      addRect(p, L, H / 2 - sw / 2, R - L - 70, sw);
      return { path: p, advance: mono ? 620 : 530 };
    case 'G':
      addRect(p, L, 0, sw, H);
      addRect(p, L, H - sw, R - L, sw);
      addRect(p, L, 0, R - L, sw);
      addRect(p, R - sw, 0, sw, H * 0.48);
      addRect(p, M - 20, H * 0.48 - sw, R - M + 20, sw);
      return { path: p, advance: adv };
    case 'H':
      addRect(p, L, 0, sw, H);
      addRect(p, R - sw, 0, sw, H);
      addRect(p, L, H / 2 - sw / 2, R - L, sw);
      return { path: p, advance: adv };
    case 'I':
      if (mono) {
        addRect(p, M - sw / 2, 0, sw, H);
        addRect(p, L + 60, H - sw, R - L - 120, sw);
        addRect(p, L + 60, 0, R - L - 120, sw);
        return { path: p, advance: 620 };
      }
      addRect(p, L + 40, 0, sw, H);
      return { path: p, advance: 270 };
    case 'J':
      addRect(p, R - sw, 0, sw, H);
      addRect(p, L + 20, 0, R - L - 20, sw);
      addRect(p, L + 20, 0, sw, 200);
      return { path: p, advance: mono ? 620 : 530 };
    case 'K':
      addRect(p, L, 0, sw, H);
      addThickSegment(p, L + sw * 0.6, H * 0.44, R - 10, H - 20, sw);
      addThickSegment(p, L + sw * 0.9, H * 0.5, R - 10, 15, sw);
      return { path: p, advance: adv };
    case 'L':
      addRect(p, L, 0, sw, H);
      addRect(p, L, 0, R - L - 30, sw);
      return { path: p, advance: mono ? 620 : 520 };
    case 'M': {
      const Rm = R + 60;
      const Mm = (L + Rm) / 2;
      addRect(p, L, 0, sw, H);
      addRect(p, Rm - sw, 0, sw, H);
      addThickSegment(p, L + sw / 2, H - 20, Mm, 220, sw * 0.9);
      addThickSegment(p, Mm, 220, Rm - sw / 2, H - 20, sw * 0.9);
      return { path: p, advance: mono ? 620 : 690 };
    }
    case 'N':
      addRect(p, L, 0, sw, H);
      addRect(p, R - sw, 0, sw, H);
      addThickSegment(p, L + sw / 2, H - 15, R - sw / 2, 15, sw * 0.92);
      return { path: p, advance: adv };
    case 'O':
    case '0':
      addRing(p, M, H / 2, (R - L) / 2, H / 2, sw, 24);
      if (upper === '0') {
        addThickSegment(p, L + 100, 140, R - 100, H - 140, sw * 0.6);
      }
      return { path: p, advance: adv };
    case 'P':
      addRect(p, L, 0, sw, H);
      addRect(p, L, H - sw, R - L, sw);
      addRect(p, L, H * 0.45, R - L, sw);
      addRect(p, R - sw, H * 0.45, sw, H * 0.55);
      return { path: p, advance: mono ? 620 : 570 };
    case 'Q':
      addRing(p, M, H / 2, (R - L) / 2, H / 2, sw, 24);
      addThickSegment(p, M + 40, 200, R + 30, -30, sw * 0.85);
      return { path: p, advance: adv + 20 };
    case 'R':
      addRect(p, L, 0, sw, H);
      addRect(p, L, H - sw, R - L, sw);
      addRect(p, L, H * 0.46, R - L, sw);
      addRect(p, R - sw, H * 0.46, sw, H * 0.54);
      addThickSegment(p, M + 20, H * 0.48, R - 10, 10, sw);
      return { path: p, advance: adv };
    case 'S':
      addRect(p, L, H - sw, R - L, sw);
      addRect(p, L, H * 0.48, sw, H * 0.52);
      addRect(p, L, H * 0.46, R - L, sw);
      addRect(p, R - sw, 0, sw, H * 0.52);
      addRect(p, L, 0, R - L, sw);
      return { path: p, advance: mono ? 620 : 570 };
    case 'T':
      addRect(p, L, H - sw, R - L, sw);
      addRect(p, M - sw / 2, 0, sw, H);
      return { path: p, advance: mono ? 620 : 560 };
    case 'U':
      addRect(p, L, 0, sw, H);
      addRect(p, R - sw, 0, sw, H);
      addRect(p, L, 0, R - L, sw);
      return { path: p, advance: adv };
    case 'V':
      addThickSegment(p, L + 30, H, M, 0, sw);
      addThickSegment(p, M, 0, R - 30, H, sw);
      return { path: p, advance: adv };
    case 'W': {
      const Rw = R + 90;
      const q1 = L + (Rw - L) * 0.25;
      const q2 = L + (Rw - L) * 0.5;
      const q3 = L + (Rw - L) * 0.75;
      addThickSegment(p, L + 25, H, q1, 15, sw * 0.88);
      addThickSegment(p, q1, 15, q2, H * 0.6, sw * 0.88);
      addThickSegment(p, q2, H * 0.6, q3, 15, sw * 0.88);
      addThickSegment(p, q3, 15, Rw - 25, H, sw * 0.88);
      return { path: p, advance: mono ? 620 : 720 };
    }
    case 'X':
      addThickSegment(p, L + 20, 15, R - 20, H - 15, sw);
      addThickSegment(p, L + 20, H - 15, R - 20, 15, sw);
      return { path: p, advance: adv };
    case 'Y':
      addThickSegment(p, L + 20, H, M, H * 0.45, sw);
      addThickSegment(p, R - 20, H, M, H * 0.45, sw);
      addRect(p, M - sw / 2, 0, sw, H * 0.48);
      return { path: p, advance: mono ? 620 : 570 };
    case 'Z':
      addRect(p, L, H - sw, R - L, sw);
      addThickSegment(p, R - 30, H - sw / 2, L + 30, sw / 2, sw);
      addRect(p, L, 0, R - L, sw);
      return { path: p, advance: mono ? 620 : 570 };
    case '1':
      addRect(p, M - sw / 2, 0, sw, H);
      addThickSegment(p, L + 70, H - 140, M + 10, H - 20, sw * 0.9);
      addRect(p, L + 60, 0, R - L - 120, sw);
      return { path: p, advance: mono ? 620 : 480 };
    case '2':
      addRect(p, L, H - sw, R - L, sw);
      addRect(p, R - sw, H * 0.46, sw, H * 0.54);
      addRect(p, L, H * 0.46, R - L, sw);
      addRect(p, L, 0, sw, H * 0.52);
      addRect(p, L, 0, R - L, sw);
      return { path: p, advance: mono ? 620 : 560 };
    case '3':
      addRect(p, L, H - sw, R - L, sw);
      addRect(p, L + 60, H * 0.46, R - L - 60, sw);
      addRect(p, L, 0, R - L, sw);
      addRect(p, R - sw, 0, sw, H);
      return { path: p, advance: mono ? 620 : 560 };
    case '4':
      addRect(p, L, H * 0.38, sw, H * 0.62);
      addRect(p, L, H * 0.36, R - L, sw);
      addRect(p, R - sw, 0, sw, H);
      return { path: p, advance: mono ? 620 : 560 };
    case '5':
      addRect(p, L, H - sw, R - L, sw);
      addRect(p, L, H * 0.46, sw, H * 0.54);
      addRect(p, L, H * 0.46, R - L, sw);
      addRect(p, R - sw, 0, sw, H * 0.52);
      addRect(p, L, 0, R - L, sw);
      return { path: p, advance: mono ? 620 : 560 };
    case '6':
      addRect(p, L, 0, sw, H);
      addRect(p, L, H - sw, R - L, sw);
      addRect(p, L, H * 0.46, R - L, sw);
      addRect(p, R - sw, 0, sw, H * 0.52);
      addRect(p, L, 0, R - L, sw);
      return { path: p, advance: mono ? 620 : 560 };
    case '7':
      addRect(p, L, H - sw, R - L, sw);
      addThickSegment(p, R - 35, H - sw / 2, M - 40, 0, sw);
      return { path: p, advance: mono ? 620 : 540 };
    case '8':
      addRect(p, L, 0, sw, H);
      addRect(p, R - sw, 0, sw, H);
      addRect(p, L, H - sw, R - L, sw);
      addRect(p, L, H * 0.46, R - L, sw);
      addRect(p, L, 0, R - L, sw);
      return { path: p, advance: mono ? 620 : 560 };
    case '9':
      addRect(p, R - sw, 0, sw, H);
      addRect(p, L, H - sw, R - L, sw);
      addRect(p, L, H * 0.46, sw, H * 0.54);
      addRect(p, L, H * 0.46, R - L, sw);
      addRect(p, L, 0, R - L, sw);
      return { path: p, advance: mono ? 620 : 560 };
    case '-':
    case '—':
      addRect(p, L + 50, H * 0.44, R - L - 100, sw * 0.85);
      return { path: p, advance: mono ? 620 : 420 };
    case '.':
      addRect(p, L + 40, 0, sw, sw);
      return { path: p, advance: mono ? 620 : 250 };
    case ',':
      addRect(p, L + 40, 0, sw, sw);
      addThickSegment(p, L + 40 + sw * 0.6, 20, L + 30, -110, sw * 0.65);
      return { path: p, advance: mono ? 620 : 260 };
    case '!':
      addRect(p, L + 50, 180, sw, H - 180);
      addRect(p, L + 50, 0, sw, sw);
      return { path: p, advance: mono ? 620 : 270 };
    case ':':
      addRect(p, L + 40, 420, sw, sw);
      addRect(p, L + 40, 60, sw, sw);
      return { path: p, advance: mono ? 620 : 260 };
    case '/':
      addThickSegment(p, L + 50, 0, R - 50, H, sw * 0.85);
      return { path: p, advance: mono ? 620 : 450 };
    case '&':
      addRing(p, M - 30, 210, 175, 205, sw * 0.85, 18);
      addRing(p, M - 30, 540, 130, 155, sw * 0.85, 16);
      addThickSegment(p, L + 90, 520, R - 10, 10, sw * 0.85);
      return { path: p, advance: adv };
    case '+':
      addRect(p, M - sw / 2, 130, sw, 440);
      addRect(p, L + 40, 350 - sw / 2, R - L - 80, sw);
      return { path: p, advance: mono ? 620 : 520 };
    case 'ß':
      addRect(p, L, 0, sw, H);
      addRect(p, L, H - sw, R - L - 40, sw);
      addRect(p, M - 20, H * 0.45, R - M + 20, sw);
      addRect(p, R - sw, 0, sw, H * 0.5);
      addRect(p, M - 20, 0, R - M + 20, sw);
      return { path: p, advance: adv };
    default: {
      // Deterministic procedural geometric vector glyph for any non-Latin/CJK character (e.g. Japanese)
      const code = char.charCodeAt(0);
      const grid = 3;
      const cell = 150;
      const startX = L + 10;
      const startY = 80;
      addRect(p, startX, startY, grid * cell, sw * 0.65);
      addRect(p, startX, startY + grid * cell - sw * 0.65, grid * cell, sw * 0.65);
      for (let i = 0; i < 6; i++) {
        if ((code >> i) & 1) {
          const cx = startX + (i % grid) * cell;
          const cy = startY + Math.floor(i / grid) * cell + 60;
          addRect(p, cx, cy, cell * 0.82, sw * 0.68);
        }
      }
      addRect(p, startX + cell, startY, sw * 0.68, grid * cell);
      return { path: p, advance: mono ? 620 : 600 };
    }
  }
}

function createProceduralOpenTypeFont(familyName: string, mono: boolean): opentype.Font {
  const notdefPath = new opentype.Path();
  addRect(notdefPath, 60, 0, 440, 700);
  const notdefGlyph = new opentype.Glyph({
    name: '.notdef',
    unicode: 0,
    advanceWidth: 600,
    path: notdefPath,
  });

  const charset =
    ' ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789ÁÉÍÓÚÑÜÄÖÀÈÊÇáéíóúñüäöàèêçß-—.,!:/&+';
  const glyphs: opentype.Glyph[] = [notdefGlyph];
  const seen = new Set<number>([0]);

  for (const ch of charset) {
    const code = ch.charCodeAt(0);
    if (seen.has(code)) continue;
    seen.add(code);
    const { path, advance } = buildCharPath(ch, mono);
    glyphs.push(
      new opentype.Glyph({
        name: ch === ' ' ? 'space' : `u${code.toString(16)}`,
        unicode: code,
        advanceWidth: advance,
        path,
      })
    );
  }

  return new opentype.Font({
    familyName,
    styleName: 'Bold',
    unitsPerEm: 1000,
    ascender: 860,
    descender: -200,
    glyphs,
  });
}

const fontCache = new Map<string, opentype.Font>();

export function getBuiltinFont(id: 'oim-display-sans' | 'oim-geometric-mono'): opentype.Font {
  const existing = fontCache.get(id);
  if (existing) return existing;
  const created = createProceduralOpenTypeFont(
    id === 'oim-geometric-mono' ? 'OIM Geometric Mono' : 'OIM Display Sans',
    id === 'oim-geometric-mono'
  );
  fontCache.set(id, created);
  return created;
}

export function registerUploadedFont(
  fileName: string,
  buffer: ArrayBuffer
): { entry: FontCatalogEntry; font: opentype.Font; hasBezierCurves: boolean } {
  if (/\.woff2$/i.test(fileName)) {
    throw new Error(
      'opentype.js no descomprime WOFF2 (Brotli). Usa un archivo .ttf, .otf o .woff.'
    );
  }
  const font = opentype.parse(buffer);
  const samplePath = font.getPath('OIMo', 0, 72, 72);
  const hasBezierCurves = samplePath.commands.some(
    (c) => c.type === 'Q' || c.type === 'C'
  );
  const id = `uploaded-${Date.now()}-${fileName.replace(/[^a-zA-Z0-9]/g, '').slice(0, 12)}`;
  const family =
    font.names?.fontFamily?.en || fileName.replace(/\.(ttf|otf|woff)$/i, '');
  fontCache.set(id, font);
  return {
    entry: {
      id,
      name: `${family} (${hasBezierCurves ? 'Local Bézier' : 'Local'})`,
      family,
      source: 'uploaded',
      note: `Archivo local cargado (${fileName})`,
    },
    font,
    hasBezierCurves,
  };
}

export async function loadFontById(
  fontId: string,
  catalog: FontCatalogEntry[]
): Promise<{ font: opentype.Font; warning?: string }> {
  const cached = fontCache.get(fontId);
  if (cached) return { font: cached };

  if (fontId === 'oim-display-sans' || fontId === 'oim-geometric-mono') {
    return { font: getBuiltinFont(fontId) };
  }

  const entry = catalog.find((f) => f.id === fontId);
  const bundledUrl = bundledUrlRegistry.get(fontId);

  // Priority 1: Same-origin Vite-bundled WOFF asset (zero CORS, real Bezier Q/C curves)
  if (bundledUrl) {
    try {
      const resp = await fetch(bundledUrl);
      if (!resp.ok) {
        throw new Error(`HTTP ${resp.status}`);
      }
      const buffer = await resp.arrayBuffer();
      const font = opentype.parse(buffer);
      fontCache.set(fontId, font);
      return { font };
    } catch {
      // Fall through to CDN URL if bundled fetch fails
    }
  }

  // Priority 2: Remote CORS-enabled WOFF/TTF CDN
  if ((entry?.source === 'cdn' || entry?.source === 'bundled') && entry.url) {
    try {
      const resp = await fetch(entry.url, { mode: 'cors' });
      if (!resp.ok) {
        throw new Error(`HTTP ${resp.status}`);
      }
      const buffer = await resp.arrayBuffer();
      const font = opentype.parse(buffer);
      fontCache.set(fontId, font);
      return { font };
    } catch (err) {
      const reason = err instanceof Error ? err.message : 'CORS / Red';
      return {
        font: getBuiltinFont('oim-display-sans'),
        warning: `La fuente "${entry.name}" no pudo cargarse (${reason}). Se aplicó el fallback geométrico seguro sin <text>.`,
      };
    }
  }

  return { font: getBuiltinFont('oim-display-sans') };
}

/**
 * Helper to synthesize an on-the-fly path for characters missing from a font (e.g., CJK in Latin fonts)
 */
export function buildFallbackGlyphPath(
  char: string,
  x: number,
  baselineY: number,
  fontSize: number
): { pathData: string; advance: number } {
  const { path, advance } = buildCharPath(char, false);
  const scale = fontSize / 1000;
  const transformed = new opentype.Path();
  for (const cmd of path.commands) {
    if (cmd.type === 'M') {
      transformed.moveTo(x + cmd.x * scale, baselineY - cmd.y * scale);
    } else if (cmd.type === 'L') {
      transformed.lineTo(x + cmd.x * scale, baselineY - cmd.y * scale);
    } else if (cmd.type === 'Q') {
      transformed.quadraticCurveTo(
        x + cmd.x1 * scale,
        baselineY - cmd.y1 * scale,
        x + cmd.x * scale,
        baselineY - cmd.y * scale
      );
    } else if (cmd.type === 'C') {
      transformed.curveTo(
        x + cmd.x1 * scale,
        baselineY - cmd.y1 * scale,
        x + cmd.x2 * scale,
        baselineY - cmd.y2 * scale,
        x + cmd.x * scale,
        baselineY - cmd.y * scale
      );
    } else if (cmd.type === 'Z') {
      transformed.close();
    }
  }
  return { pathData: transformed.toPathData(2), advance: advance * scale };
}
