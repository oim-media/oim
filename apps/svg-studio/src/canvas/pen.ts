/**
 * @license
 * Copyright (c) 2026 Xue Studios LLC
 * SPDX-License-Identifier: Apache-2.0
 */
/** A pen point: a click is a corner; a drag sets its outgoing handle (the incoming one mirrors it). */
export type PenPoint = { x: number; y: number; out?: { x: number; y: number } };

const n = (v: number) => +v.toFixed(2);
const mirror = (p: PenPoint) => (p.out ? { x: 2 * p.x - p.out.x, y: 2 * p.y - p.out.y } : p);

function segment(a: PenPoint, b: PenPoint): string {
  if (!a.out && !b.out) return `L${n(b.x)} ${n(b.y)}`;
  const c1 = a.out ?? a, c2 = mirror(b);
  return `C${n(c1.x)} ${n(c1.y)} ${n(c2.x)} ${n(c2.y)} ${n(b.x)} ${n(b.y)}`;
}

export function penToD(points: PenPoint[], closed: boolean): string {
  if (points.length === 0) return "";
  let d = `M${n(points[0].x)} ${n(points[0].y)}`;
  for (let i = 1; i < points.length; i++) d += segment(points[i - 1], points[i]);
  if (closed && points.length > 2) {
    const last = points.at(-1)!, first = points[0];
    if (last.out || first.out) d += segment(last, first);
    d += "Z";
  }
  return d;
}

/** Esc: keep what was drawn as an open path (two points or more); with nothing drawn, leave the pen. */
export function penEscape(points: PenPoint[]): { commit: string | null; dropTool: boolean } {
  if (points.length === 0) return { commit: null, dropTool: true };
  return { commit: points.length >= 2 ? penToD(points, false) : null, dropTool: false };
}
