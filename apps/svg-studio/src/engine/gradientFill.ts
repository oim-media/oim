/**
 * @license
 * Copyright (c) 2026 Xue Studios LLC
 * SPDX-License-Identifier: Apache-2.0
 */

/** A layer's gradient fill as the inspector edits it; stored in <defs> and referenced as url(#id). */
export interface GradientStop {
  /** 0–1 along the gradient. */
  offset: number;
  color: string;
  /** 0–1. */
  opacity: number;
}

export interface FillGradient {
  type: 'linear' | 'radial';
  /** Degrees; 0 runs left to right, 90 top to bottom. Ignored for radial. */
  angle: number;
  stops: GradientStop[];
}

const GRADIENT_RE = /<(linearGradient|radialGradient)\b([^>]*?)(?:\/>|>([\s\S]*?)<\/\1>)/gi;

function attr(tag: string, name: string): string | null {
  const m = tag.match(new RegExp(`(?:^|\\s)${name}\\s*=\\s*(["'])([^"']*)\\1`, 'i'));
  return m ? m[2] : null;
}

function styleProp(tag: string, name: string): string | null {
  const style = attr(tag, 'style');
  const m = style?.match(new RegExp(`(?:^|;)\\s*${name}\\s*:\\s*([^;]+)`, 'i'));
  return m ? m[1].trim() : null;
}

/** "50%" → 0.5, "0.5" → 0.5. */
function fraction(value: string | null, fallback: number): number {
  if (value == null || value.trim() === '') return fallback;
  const n = parseFloat(value);
  if (!Number.isFinite(n)) return fallback;
  return value.trim().endsWith('%') ? n / 100 : n;
}

const esc = (v: string) =>
  v.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

const round = (n: number) => Math.round(n * 10000) / 10000;

export function gradientIdOf(fill: string | undefined | null): string | null {
  const m = fill?.match(/^\s*url\(\s*['"]?#([^'")\s]+)['"]?\s*\)\s*$/i);
  return m ? m[1] : null;
}

function findGradient(defsXml: string, id: string): RegExpMatchArray | null {
  for (const m of defsXml.matchAll(GRADIENT_RE)) {
    if (attr(m[2], 'id') === id) return m;
  }
  return null;
}

export function readGradient(defsXml: string, id: string): FillGradient | null {
  const m = findGradient(defsXml, id);
  if (!m) return null;
  const head = m[2];
  const stops = [...(m[3] ?? '').matchAll(/<stop\b([^>]*?)\/?>/gi)].map(([, s]) => ({
    offset: Math.min(1, Math.max(0, fraction(attr(s, 'offset'), 0))),
    color: styleProp(s, 'stop-color') ?? attr(s, 'stop-color') ?? '#000000',
    opacity: fraction(styleProp(s, 'stop-opacity') ?? attr(s, 'stop-opacity'), 1),
  }));
  if (m[1].toLowerCase() === 'radialgradient') return { type: 'radial', angle: 0, stops };
  const dx = fraction(attr(head, 'x2'), 1) - fraction(attr(head, 'x1'), 0);
  const dy = fraction(attr(head, 'y2'), 0) - fraction(attr(head, 'y1'), 0);
  const angle = (Math.atan2(dy, dx) * 180) / Math.PI;
  return { type: 'linear', angle: round((angle + 360) % 360), stops };
}

function serialize(id: string, g: FillGradient): string {
  const stops = [...g.stops]
    .sort((a, b) => a.offset - b.offset)
    .map(
      (s) =>
        `<stop offset="${round(s.offset)}" stop-color="${esc(s.color)}"${s.opacity < 1 ? ` stop-opacity="${round(s.opacity)}"` : ''}/>`
    )
    .join('');
  if (g.type === 'radial') return `<radialGradient id="${esc(id)}" cx="0.5" cy="0.5" r="0.5">${stops}</radialGradient>`;
  const rad = (g.angle * Math.PI) / 180;
  const cx = Math.cos(rad) / 2;
  const cy = Math.sin(rad) / 2;
  return `<linearGradient id="${esc(id)}" x1="${round(0.5 - cx)}" y1="${round(0.5 - cy)}" x2="${round(0.5 + cx)}" y2="${round(0.5 + cy)}">${stops}</linearGradient>`;
}

/**
 * Writes the gradient into defs, replacing any gradient with the same id.
 * shortcut: a rewritten gradient uses objectBoundingBox units, so an imported
 * userSpaceOnUse/gradientTransform gradient is normalised on its first edit.
 */
export function writeGradient(defsXml: string, id: string, g: FillGradient): string {
  const m = findGradient(defsXml, id);
  if (!m || m.index === undefined) return defsXml + serialize(id, g);
  return defsXml.slice(0, m.index) + serialize(id, g) + defsXml.slice(m.index + m[0].length);
}

export function newGradientId(defsXml: string, layerId: string): string {
  const base = `grad-${layerId}`;
  const taken = new Set([...defsXml.matchAll(/\bid\s*=\s*["']([^"']+)["']/gi)].map((m) => m[1]));
  if (!taken.has(base)) return base;
  let i = 2;
  while (taken.has(`${base}-${i}`)) i++;
  return `${base}-${i}`;
}
