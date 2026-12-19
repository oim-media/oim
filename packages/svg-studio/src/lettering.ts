/**
 * @license
 * Copyright (c) 2026 Xue Studios LLC
 * SPDX-License-Identifier: Apache-2.0
 */
import type opentype from "opentype.js";
import { normalizeSvg, pathsToSvg } from "@oim-media/core/v2";

export type LetteringInput = {
  text: string;
  fontSize: number;
  letterSpacing?: number;
  lineHeight?: number;
  align?: "left" | "center" | "right";
  fill: string;
  stroke?: string;
  strokeWidth?: number;
};

/** The font has no glyph for these characters: drawing them would show empty boxes. */
export class MissingGlyphsError extends Error {
  constructor(readonly chars: string[]) {
    super(`The font has no glyph for: ${chars.join(" ")}`);
    this.name = "MissingGlyphsError";
  }
}

/** Caps CPU per call in the MCP Worker. */
export const MAX_LETTERING_CHARS = 200;

/** Hex, rgb()/hsl() or a named colour: the only paints lettering writes into the SVG. */
const COLOUR = /^(#[0-9a-f]{3,8}|(rgb|hsl)a?\([\d.,%\s]+\)|[a-z]+)$/i;

const r2 = (n: number) => Math.round(n * 100) / 100;

/**
 * Outlines text as clean path-only SVG (no <text>), ported from the SVG Studio
 * prototype's glyph layout without curves, textures or fallback boxes. The result
 * has passed normalizeSvg with no loss.
 */
export function letteringSvg(font: opentype.Font, input: LetteringInput): string {
  const { fontSize, letterSpacing = 0, lineHeight = 1.15, align = "center" } = input;
  const chars = Array.from(input.text);
  if (chars.length > MAX_LETTERING_CHARS) throw new Error(`Text is over ${MAX_LETTERING_CHARS} characters`);
  const lines = input.text.split(/\r?\n/).filter((l) => l.trim().length > 0);
  if (lines.length === 0) throw new Error("Text is empty");

  const missing = [...new Set(chars.filter((c) => !/\s/.test(c) && font.charToGlyph(c).index === 0))];
  if (missing.length > 0) throw new MissingGlyphsError(missing);

  for (const c of [input.fill, input.stroke]) {
    if (c !== undefined && !COLOUR.test(c)) throw new Error(`Not a colour: ${JSON.stringify(c)}`);
  }

  const scale = fontSize / font.unitsPerEm;
  const ascent = font.ascender * scale;
  const step = fontSize * lineHeight;

  // Lay out each line from x = 0; widths decide alignment afterwards.
  const laid = lines.map((line) => {
    const glyphs = font.stringToGlyphs(line);
    const xs: number[] = [];
    let x = 0;
    glyphs.forEach((g, i) => {
      xs.push(x);
      x += (g.advanceWidth ?? 0) * scale;
      if (i < glyphs.length - 1) x += font.getKerningValue(g, glyphs[i + 1]) * scale + letterSpacing;
    });
    return { glyphs, xs, width: x };
  });
  const width = Math.max(...laid.map((l) => l.width));

  const d = laid.map((l, li) => {
    const dx = align === "left" ? 0 : align === "right" ? width - l.width : (width - l.width) / 2;
    const baseline = ascent + li * step;
    return l.glyphs.map((g, i) => g.getPath(dx + l.xs[i], baseline, fontSize).toPathData(2)).join("");
  }).join("");
  const height = fontSize * lineHeight * (lines.length - 1) + (font.ascender - font.descender) * scale;

  const stroke = input.stroke ? ` stroke="${input.stroke}" stroke-width="${input.strokeWidth ?? 1}"` : "";
  const raw = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${r2(width)} ${r2(height)}"><path d="${d}" fill="${input.fill}"${stroke}/></svg>`;
  const r = normalizeSvg(raw);
  if (r.ok === false) throw new Error(`Lettering produced an SVG the core refuses: ${r.reason}`);
  if (r.losses.length > 0) throw new Error(`Lettering loses: ${r.losses.map((l) => l.reason).join("; ")}`);
  return pathsToSvg(r.value);
}
