/**
 * @license
 * Copyright (c) 2026 Xue Studios LLC
 * SPDX-License-Identifier: Apache-2.0
 */

import { Primitive, RenderContext } from "../types.js";

export type BarsEnvelope = "ramp" | "crest" | "valley" | "wave" | "flat" | "pulse";
export type BarsOrientation = "vertical" | "horizontal";
export type BarsAnchor = "end" | "start" | "center";

export interface BarsParams {
  envelope?: BarsEnvelope;
  orientation?: BarsOrientation;
  anchor?: BarsAnchor;
  flip?: boolean;
  count?: number;
  spread?: number;
  softness?: number;
  gap?: number;
}

const SAMPLES = 6;

const clamp = (v: unknown, min: number, max: number, fallback: number): number => {
  const n = Number(v ?? fallback);
  return Number.isFinite(n) ? Math.max(min, Math.min(max, n)) : fallback;
};

const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;
const f = (n: number): string => String(Math.round(n * 100) / 100);

function envelopeValue(envelope: BarsEnvelope, u: number, rngVal: number): number {
  switch (envelope) {
    case "crest":
      return 1 - Math.abs(2 * u - 1);
    case "valley":
      return Math.abs(2 * u - 1);
    case "wave":
      return 0.5 + 0.5 * Math.sin(u * Math.PI * 2 - Math.PI / 2);
    case "flat":
      return 1;
    case "pulse":
      return 0.15 + 0.85 * rngVal;
    case "ramp":
    default:
      return u;
  }
}

function buildStops(
  colors: string[],
  heightShare: number,
  anchor: BarsAnchor,
): Array<{ offset: number; color: string; opacity?: number }> {
  const first = colors[0];
  const n = colors.length;

  if (anchor === "center") {
    const half = Math.max(0.05, Math.min(0.5, heightShare * 0.5));
    const edgeA = Math.round((0.5 - half) * 1000) / 10;
    const edgeB = Math.round((0.5 + half) * 1000) / 10;
    const stops: Array<{ offset: number; color: string; opacity?: number }> = [];
    // Transparent outer region so `colors.background` shows through naturally.
    if (edgeA > 0) stops.push({ offset: 0, color: first, opacity: 0 });
    for (let s = 0; s < n; s++) {
      const t = n > 1 ? s / (n - 1) : 1;
      stops.push({
        offset: Math.round((edgeA + t * half * 100) * 10) / 10,
        color: colors[s],
        ...(s === 0 && edgeA > 0 ? { opacity: 0 } : {}),
      });
    }
    for (let s = n - 2; s >= 0; s--) {
      const t = n > 1 ? (n - 1 - s) / (n - 1) : 1;
      stops.push({
        offset: Math.round((50 + t * half * 100) * 10) / 10,
        color: colors[s],
        ...(s === 0 && edgeB < 100 ? { opacity: 0 } : {}),
      });
    }
    if (edgeB < 100) stops.push({ offset: 100, color: first, opacity: 0 });
    return stops;
  }

  const startPct = Math.round((1 - Math.max(0.08, Math.min(1, heightShare))) * 1000) / 10;
  const span = 100 - startPct;
  const stops: Array<{ offset: number; color: string; opacity?: number }> = [];
  // Leave the empty top/leading part of each bar transparent so the canvas
  // `Background` colour (or transparent backdrop) shows through and blends smoothly.
  if (startPct > 0) stops.push({ offset: 0, color: first, opacity: 0 });
  for (let s = 0; s < n; s++) {
    const t = n > 1 ? s / (n - 1) : 1;
    stops.push({
      offset: Math.round((startPct + t * span) * 10) / 10,
      color: colors[s],
      ...(s === 0 && startPct > 0 ? { opacity: 0 } : {}),
    });
  }
  return stops;
}

/**
 * Parametric fluted / prism gradient bars.
 *
 * Covers staircase ramps, symmetric prism crests, framing valleys, soundwaves,
 * fluted glass strips, and seeded pulse visualizers — vertically or horizontally,
 * anchored to either edge or mirrored from the center.
 */
export const renderBars: Primitive = (rawParams, ctx: RenderContext): string => {
  const p = rawParams as BarsParams;
  const { width: w, height: h, bleed } = ctx;

  const envelope: BarsEnvelope =
    p.envelope === "crest" ||
    p.envelope === "valley" ||
    p.envelope === "wave" ||
    p.envelope === "flat" ||
    p.envelope === "pulse"
      ? p.envelope
      : "ramp";
  const orientation: BarsOrientation = p.orientation === "horizontal" ? "horizontal" : "vertical";
  const anchor: BarsAnchor = p.anchor === "start" || p.anchor === "center" ? p.anchor : "end";

  const count = Math.round(clamp(p.count, 4, 32, 12));
  const spread = clamp(p.spread, -1, 1, 0.65);
  const softness = clamp(p.softness, 0, 40, 0);
  const gapRatio = clamp(p.gap, 0, 0.4, 0);

  const blurPx = (softness * Math.min(w, h)) / 1080;
  const pad = blurPx > 0 ? Math.ceil(blurPx * 2) : 0;

  const colors: string[] = [];
  for (let s = 0; s < SAMPLES; s++) {
    colors.push(ctx.ramp(s, SAMPLES));
  }

  const strength = Math.abs(spread);
  const reversed = Boolean(p.flip) !== (spread < 0);

  // Gradient axis vectors along each bar
  const [x1, y1, x2, y2]: [string, string, string, string] =
    orientation === "vertical"
      ? anchor === "start"
        ? ["0%", "100%", "0%", "0%"]
        : ["0%", "0%", "0%", "100%"]
      : anchor === "start"
        ? ["100%", "0%", "0%", "0%"]
        : ["0%", "0%", "100%", "0%"];

  const totalAlong = (orientation === "vertical" ? w : h) + pad * 2;
  const step = totalAlong / count;
  const barThickness = step * (1 - gapRatio);
  const gapOffset = (step - barThickness) / 2;
  // Tiny overlap when gap=0 prevents 1px subpixel seams between adjacent bars.
  const seamFix = gapRatio === 0 ? 0.6 : 0;

  const rects: string[] = [];

  for (let i = 0; i < count; i++) {
    const rawU = count > 1 ? i / (count - 1) : 0.5;
    const u = reversed ? 1 - rawU : rawU;
    const rngVal = ctx.rng.next();
    const e = envelopeValue(envelope, u, rngVal);
    const minShare = 1 - strength * 0.8;
    const heightShare = envelope === "flat" ? lerp(1, 0.55, strength * 0.4) : lerp(minShare, 1, e);

    const stops = buildStops(colors, heightShare, anchor);
    const gradId = ctx.defs.registerLinearGradient(stops, x1, y1, x2, y2);

    const pos = -pad + i * step + gapOffset;
    const size = barThickness + (i < count - 1 ? seamFix : 0);

    if (orientation === "vertical") {
      rects.push(
        `<rect x="${f(pos)}" y="${f(-pad)}" width="${f(size)}" height="${f(h + bleed + pad * 2)}" fill="url(#${gradId})"/>`,
      );
    } else {
      rects.push(
        `<rect x="${f(-pad)}" y="${f(pos)}" width="${f(w + pad * 2)}" height="${f(size)}" fill="url(#${gradId})"/>`,
      );
    }
  }

  const content = rects.join("");
  if (blurPx > 0) {
    const filterId = ctx.defs.registerBlur(Math.round(blurPx * 10) / 10);
    return `<g filter="url(#${filterId})">${content}</g>`;
  }
  return content;
};
