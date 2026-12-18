/**
 * @license
 * Copyright (c) 2026 Xue Studios LLC
 * SPDX-License-Identifier: Apache-2.0
 */
/** Screen = document × zoom + (x, y). */
export type Viewport = { zoom: number; x: number; y: number };
export type Box = { minX: number; minY: number; maxX: number; maxY: number };
export type Handle = "nw" | "n" | "ne" | "e" | "se" | "s" | "sw" | "w";
type Pt = { x: number; y: number };

const MIN_ZOOM = 0.05;
const MAX_ZOOM = 64;
const MIN_SIZE = 0.5;

export const screenToDoc = (v: Viewport, sx: number, sy: number): Pt => ({ x: (sx - v.x) / v.zoom, y: (sy - v.y) / v.zoom });

export function zoomAt(v: Viewport, sx: number, sy: number, factor: number): Viewport {
  const zoom = Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, v.zoom * factor));
  const p = screenToDoc(v, sx, sy);
  return { zoom, x: sx - p.x * zoom, y: sy - p.y * zoom };
}

export function fitView(vb: { minX: number; minY: number; width: number; height: number }, w: number, h: number, margin = 40): Viewport {
  const zoom = Math.max(MIN_ZOOM, Math.min((w - 2 * margin) / vb.width, (h - 2 * margin) / vb.height));
  return { zoom, x: w / 2 - (vb.minX + vb.width / 2) * zoom, y: h / 2 - (vb.minY + vb.height / 2) * zoom };
}

/** The box after dragging one of its handles by (dx, dy) document units; the opposite side stays put. */
export function resizeBox(b: Box, handle: Handle, dx: number, dy: number, keepAspect: boolean): Box {
  let { minX, minY, maxX, maxY } = b;
  if (handle.includes("w")) minX = Math.min(minX + dx, maxX - MIN_SIZE);
  if (handle.includes("e")) maxX = Math.max(maxX + dx, minX + MIN_SIZE);
  if (handle.includes("n")) minY = Math.min(minY + dy, maxY - MIN_SIZE);
  if (handle.includes("s")) maxY = Math.max(maxY + dy, minY + MIN_SIZE);
  if (keepAspect && handle.length === 2) {
    const ratio = (b.maxX - b.minX) / (b.maxY - b.minY);
    const w = maxX - minX, h = maxY - minY;
    // The larger change wins; the other side follows.
    if (w / ratio >= h) {
      const nh = w / ratio;
      if (handle.includes("n")) minY = maxY - nh; else maxY = minY + nh;
    } else {
      const nw = h * ratio;
      if (handle.includes("w")) minX = maxX - nw; else maxX = minX + nw;
    }
  }
  return { minX, minY, maxX, maxY };
}

/** Rotation in degrees after moving the rotate handle from `from` to `to` around `c`. */
export function rotationFor(c: Pt, from: Pt, to: Pt, start: number, snap: boolean): number {
  const a0 = Math.atan2(from.y - c.y, from.x - c.x);
  const a1 = Math.atan2(to.y - c.y, to.x - c.x);
  const r = start + ((a1 - a0) * 180) / Math.PI;
  return snap ? Math.round(r / 15) * 15 : +r.toFixed(2);
}
