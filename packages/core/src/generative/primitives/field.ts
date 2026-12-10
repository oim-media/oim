/**
 * @license
 * Copyright (c) 2026 Xue Studios LLC
 * SPDX-License-Identifier: Apache-2.0
 */

import { Primitive, RenderContext } from "../types.js";

/**
 * Banded colour fields: nested closed shapes, one per ramp colour, outermost
 * first, under one blur. The field overdraws past the canvas by twice the
 * blur so the bands reach the frame instead of fading into it.
 */
export interface FieldParams {
  kind?: "rings" | "waves" | "blobs" | "fan" | "portal";
  bands?: number;
  blur?: number;
  spread?: number;
  centerX?: number;
  centerY?: number;
  frequency?: number;
  amplitude?: number;
  anchor?: "top" | "bottom" | "left" | "right";
  wobble?: number;
  count?: number;
  radius?: number;
  inset?: number;
}

type Pt = [number, number];

const clamp = (v: unknown, min: number, max: number, fallback: number) => {
  const n = Number(v ?? fallback);
  return Number.isFinite(n) ? Math.max(min, Math.min(max, n)) : fallback;
};
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const f = (n: number) => String(Math.round(n * 10) / 10);
const poly = (pts: Pt[]) => `M${pts.map(([x, y]) => `${f(x)} ${f(y)}`).join("L")}Z`;

/** Smooth closed curve through the points (quadratic curves between midpoints). */
function smooth(pts: Pt[]): string {
  const mid = (a: Pt, b: Pt): Pt => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
  const start = mid(pts[pts.length - 1], pts[0]);
  let d = `M${f(start[0])} ${f(start[1])}`;
  pts.forEach((p, i) => {
    const m = mid(p, pts[(i + 1) % pts.length]);
    d += `Q${f(p[0])} ${f(p[1])} ${f(m[0])} ${f(m[1])}`;
  });
  return `${d}Z`;
}

/** Maps (along the anchor edge, depth into the canvas) to canvas coordinates. */
function fromEdge(anchor: string, w: number, h: number) {
  if (anchor === "top") return ([u, v]: Pt): Pt => [u, v];
  if (anchor === "left") return ([u, v]: Pt): Pt => [v, u];
  if (anchor === "right") return ([u, v]: Pt): Pt => [w - v, u];
  return ([u, v]: Pt): Pt => [u, h - v];
}

export const renderField: Primitive = (rawParams, ctx: RenderContext) => {
  const p = rawParams as FieldParams;
  const { width: w, height: h } = ctx;
  const bands = Math.round(clamp(p.bands, 3, 12, 8));
  const blur = (clamp(p.blur, 0, 80, 32) * w) / 1080;
  const spread = clamp(p.spread, 0, 1, 0.9);
  const o = 2 * blur;
  const anchor = p.anchor ?? "bottom";
  const along = anchor === "left" || anchor === "right" ? h : w;
  const deep = anchor === "left" || anchor === "right" ? w : h;
  const toCanvas = fromEdge(anchor, w, h);

  const shape = (t: number): string => {
    switch (p.kind) {
      case "waves": {
        const freq = clamp(p.frequency, 1, 8, 2);
        const amp = (clamp(p.amplitude, 0, 1, 0.3) * deep) / bands;
        const depth = (deep + o) * (1 - t * spread);
        const phase = ctx.rng.next() * Math.PI * 2;
        const pts: Pt[] = [[-o, -o]];
        for (let s = 0; s <= 32; s++) {
          const u = lerp(-o, along + o, s / 32);
          pts.push([u, depth + amp * Math.sin((u / along) * freq * Math.PI * 2 + phase)]);
        }
        pts.push([along + o, -o]);
        return poly(pts.map(toCanvas));
      }
      case "blobs": {
        const wobble = clamp(p.wobble, 0, 1, 0.4);
        const rMax = (Math.hypot(w, h) / 2 + o) * (1 + wobble / 2);
        const r = lerp(rMax, rMax * (1 - spread), t);
        const pts: Pt[] = [];
        for (let k = 0; k < 8; k++) {
          const a = (k / 8) * Math.PI * 2;
          const rr = r * (1 + (ctx.rng.next() - 0.5) * wobble * 0.5);
          pts.push([w / 2 + Math.cos(a) * rr, h / 2 + Math.sin(a) * rr]);
        }
        return smooth(pts);
      }
      case "fan": {
        const count = Math.round(clamp(p.count, 3, 16, 7));
        const rMax = Math.hypot(along, deep) + o;
        const r = lerp(rMax, rMax * (1 - spread), t);
        const origin: Pt = [along / 2, -o];
        const pts: Pt[] = [origin];
        for (let k = 0; k <= count * 2; k++) {
          const a = Math.PI * (k / (count * 2));
          const rr = k % 2 ? r : r * 0.75;
          pts.push([origin[0] - Math.cos(a) * rr, origin[1] + Math.sin(a) * rr]);
        }
        return poly(pts.map(toCanvas));
      }
      case "portal": {
        const inset = lerp(-o, (clamp(p.inset, 0, 1, 0.8) * spread * Math.min(w, h)) / 2, t);
        const x0 = inset, y0 = inset, x1 = w - inset, y1 = h - inset;
        const r = clamp(p.radius, 0, 1, 0.5) * Math.min(x1 - x0, y1 - y0);
        const rr = Math.min(r, (x1 - x0) / 2, (y1 - y0) / 2);
        return `M${f(x0 + rr)} ${f(y0)}H${f(x1 - rr)}A${f(rr)} ${f(rr)} 0 0 1 ${f(x1)} ${f(y0 + rr)}V${f(y1 - rr)}A${f(rr)} ${f(rr)} 0 0 1 ${f(x1 - rr)} ${f(y1)}H${f(x0 + rr)}A${f(rr)} ${f(rr)} 0 0 1 ${f(x0)} ${f(y1 - rr)}V${f(y0 + rr)}A${f(rr)} ${f(rr)} 0 0 1 ${f(x0 + rr)} ${f(y0)}Z`;
      }
      default: {
        const cx = clamp(p.centerX, 0, 1, 0.5) * w;
        const cy = clamp(p.centerY, 0, 1, 0.5) * h;
        const rMax = Math.max(Math.hypot(cx, cy), Math.hypot(w - cx, cy), Math.hypot(cx, h - cy), Math.hypot(w - cx, h - cy)) + o;
        const r = lerp(rMax, rMax * (1 - spread), t);
        return `M${f(cx - r)} ${f(cy)}A${f(r)} ${f(r)} 0 1 0 ${f(cx + r)} ${f(cy)}A${f(r)} ${f(r)} 0 1 0 ${f(cx - r)} ${f(cy)}Z`;
      }
    }
  };

  let paths = "";
  // The outermost band is the whole overdrawn canvas: an outline (a rounded portal, a wave
  // trough, a fan valley) would leave the corners bare.
  const frame = `M${f(-o)} ${f(-o)}H${f(w + o)}V${f(h + o)}H${f(-o)}Z`;
  for (let i = 0; i < bands; i++) paths += `<path d="${i === 0 ? frame : shape(i / bands)}" fill="${ctx.ramp(i, bands)}"/>`;
  if (blur <= 0) return `<g>${paths}</g>`;
  return `<g filter="url(#${ctx.defs.registerBlur(Math.round(blur * 100) / 100)})">${paths}</g>`;
};
