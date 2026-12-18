/**
 * @license
 * Copyright (c) 2026 Xue Studios LLC
 * SPDX-License-Identifier: Apache-2.0
 */

// Geometry helpers shared by the SVG door: transforms, lengths and basic shapes.

export type Matrix = [number, number, number, number, number, number];
export const IDENTITY: Matrix = [1, 0, 0, 1, 0, 0];

export const SHAPES = new Set(["path", "rect", "circle", "ellipse", "line", "polyline", "polygon"]);
export const CONTAINERS = new Set(["svg", "g"]);
/** Text for people, with nothing to draw. Its content is skipped. */
export const SILENT = new Set(["title", "desc", "metadata"]);

export function multiply(a: Matrix, b: Matrix): Matrix {
  return [
    a[0] * b[0] + a[2] * b[1],
    a[1] * b[0] + a[3] * b[1],
    a[0] * b[2] + a[2] * b[3],
    a[1] * b[2] + a[3] * b[3],
    a[0] * b[4] + a[2] * b[5] + a[4],
    a[1] * b[4] + a[3] * b[5] + a[5],
  ];
}

export const numbersIn = (text: string): number[] => (text.match(/-?(?:\d+\.?\d*|\.\d+)(?:e[-+]?\d+)?/gi) ?? []).map(Number);

export function parseTransform(text: string): Matrix | null {
  let matrix = IDENTITY;
  const calls = [...text.matchAll(/([a-zA-Z]+)\s*\(([^)]*)\)/g)];
  if (calls.length === 0 && text.trim() !== "") return null;
  for (const [, name, args] of calls) {
    const n = numbersIn(args);
    let next: Matrix;
    if (name === "matrix" && n.length === 6) next = n as Matrix;
    else if (name === "translate" && n.length >= 1) next = [1, 0, 0, 1, n[0], n[1] ?? 0];
    else if (name === "scale" && n.length >= 1) next = [n[0], 0, 0, n[1] ?? n[0], 0, 0];
    else if (name === "rotate" && n.length >= 1) {
      const r = (n[0] * Math.PI) / 180;
      const turn: Matrix = [Math.cos(r), Math.sin(r), -Math.sin(r), Math.cos(r), 0, 0];
      next = n.length >= 3 ? multiply(multiply([1, 0, 0, 1, n[1], n[2]], turn), [1, 0, 0, 1, -n[1], -n[2]]) : turn;
    } else if (name === "skewX" && n.length === 1) next = [1, 0, Math.tan((n[0] * Math.PI) / 180), 1, 0, 0];
    else if (name === "skewY" && n.length === 1) next = [1, Math.tan((n[0] * Math.PI) / 180), 0, 1, 0, 0];
    else return null;
    matrix = multiply(matrix, next);
  }
  return matrix;
}

export type Attrs = Record<string, string>;

export function attributesOf(text: string): Attrs {
  const attrs: Attrs = {};
  for (const [, name, , double, single] of text.matchAll(/([a-zA-Z_:][\w:.-]*)\s*=\s*("([^"]*)"|'([^']*)')/g)) {
    attrs[name] = double ?? single ?? "";
  }
  return attrs;
}

export const HORIZONTAL = new Set(["x", "width", "cx", "rx", "x1", "x2"]);
export const VERTICAL = new Set(["y", "height", "cy", "ry", "y1", "y2"]);

/** A length; a percentage is of the viewBox, as SVG resolves it (r: of its normalised diagonal). */
export const numIn = (attrs: Attrs, name: string, viewBox?: number[]): number => {
  const raw = attrs[name] ?? "0";
  const value = Number.parseFloat(raw);
  if (!Number.isFinite(value)) return 0;
  if (!raw.trim().endsWith("%") || !viewBox) return value;
  const [w, h] = [viewBox[2], viewBox[3]];
  const ref = HORIZONTAL.has(name) ? w : VERTICAL.has(name) ? h : Math.sqrt((w * w + h * h) / 2);
  return (value / 100) * ref;
};

/** The path data of a basic shape. */
export function shapeToPath(tag: string, a: Attrs, vb?: number[]): string | null {
  const num = (attrs: Attrs, name: string) => numIn(attrs, name, vb);
  if (tag === "path") return a.d?.trim() || null;
  if (tag === "rect") {
    const [x, y, w, h] = [num(a, "x"), num(a, "y"), num(a, "width"), num(a, "height")];
    if (!(w > 0) || !(h > 0)) return null;
    let rx = a.rx !== undefined ? num(a, "rx") : a.ry !== undefined ? num(a, "ry") : 0;
    let ry = a.ry !== undefined ? num(a, "ry") : rx;
    rx = Math.min(rx, w / 2);
    ry = Math.min(ry, h / 2);
    if (!(rx > 0) || !(ry > 0)) return `M${x} ${y}H${x + w}V${y + h}H${x}Z`;
    return (
      `M${x + rx} ${y}H${x + w - rx}A${rx} ${ry} 0 0 1 ${x + w} ${y + ry}V${y + h - ry}` +
      `A${rx} ${ry} 0 0 1 ${x + w - rx} ${y + h}H${x + rx}A${rx} ${ry} 0 0 1 ${x} ${y + h - ry}V${y + ry}` +
      `A${rx} ${ry} 0 0 1 ${x + rx} ${y}Z`
    );
  }
  if (tag === "circle" || tag === "ellipse") {
    const [cx, cy] = [num(a, "cx"), num(a, "cy")];
    const rx = tag === "circle" ? num(a, "r") : num(a, "rx");
    const ry = tag === "circle" ? rx : num(a, "ry");
    if (!(rx > 0) || !(ry > 0)) return null;
    return `M${cx - rx} ${cy}A${rx} ${ry} 0 1 0 ${cx + rx} ${cy}A${rx} ${ry} 0 1 0 ${cx - rx} ${cy}Z`;
  }
  if (tag === "line") return `M${num(a, "x1")} ${num(a, "y1")}L${num(a, "x2")} ${num(a, "y2")}`;
  const points = numbersIn(a.points ?? "");
  if (points.length < 4 || points.length % 2 !== 0) return null;
  let d = `M${points[0]} ${points[1]}`;
  for (let i = 2; i < points.length; i += 2) d += `L${points[i]} ${points[i + 1]}`;
  return tag === "polygon" ? `${d}Z` : d;
}

export const clamp01 = (n: number): number => Math.max(0, Math.min(1, n));

/** Parse a gradient coordinate: percentages become 0..1 in objectBoundingBox, or viewBox-scaled in userSpaceOnUse. */
export function gradCoord(raw: string | undefined, fallback: number, units: "objectBoundingBox" | "userSpaceOnUse"): number {
  if (raw === undefined || raw.trim() === "") return fallback;
  const trimmed = raw.trim();
  const value = Number.parseFloat(trimmed);
  if (!Number.isFinite(value)) return fallback;
  if (trimmed.endsWith("%")) return units === "objectBoundingBox" ? value / 100 : value;
  return value;
}

export function parseUnitPercent(raw: string | undefined, fallback: number): number {
  if (raw === undefined || raw.trim() === "") return fallback;
  const trimmed = raw.trim();
  const value = Number.parseFloat(trimmed);
  if (!Number.isFinite(value)) return fallback;
  return clamp01(trimmed.endsWith("%") ? value / 100 : value);
}

