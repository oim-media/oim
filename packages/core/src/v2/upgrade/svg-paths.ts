/**
 * @license
 * Copyright (c) 2026 Xue Studios LLC
 * SPDX-License-Identifier: Apache-2.0
 */

// SVG at the door, paths inside. A 2.0 document carries no XML: an SVG is
// reduced to a list of path data, which every platform can draw without an
// XML parser or a sanitiser. Only a static profile is accepted -shapes and
// groups- and anything else is refused with its reason, never half-read.

import {
  CONTAINERS, IDENTITY, SHAPES, SILENT, attributesOf, clamp01, gradCoord, multiply, numbersIn, parseTransform, parseUnitPercent, shapeToPath,
  type Attrs, type Matrix,
} from "../svg/shapes.js";

export type PathGradientStop = {
  offset: number;
  color: string;
  opacity?: number;
};

export type PathGradient =
  | {
      type: "linear";
      x1: number;
      y1: number;
      x2: number;
      y2: number;
      units?: "objectBoundingBox" | "userSpaceOnUse";
      stops: PathGradientStop[];
    }
  | {
      type: "radial";
      cx: number;
      cy: number;
      r: number;
      fx?: number;
      fy?: number;
      units?: "objectBoundingBox" | "userSpaceOnUse";
      stops: PathGradientStop[];
    };

export type PathEntry = {
  d: string;
  fillRule?: "evenodd";
  fill?: string;
  fillGradient?: PathGradient;
  stroke?: string;
  strokeGradient?: PathGradient;
  strokeWidth?: number;
  cap?: "round" | "square";
  join?: "round" | "bevel";
  opacity?: number;
  transform?: number[];
};

export type SvgPaths = { viewBox: number[]; paths: PathEntry[] };
export type SvgResult = { ok: true; value: SvgPaths } | { ok: false; reason: string };

/**
 * A layer 1.x drew from SVG markup: the `svg` type, or an old library icon created
 * as `geo` with the SVG in its content. Its strokeColor tints the drawing.
 */
export function drawsMarkup(slot: { type?: unknown; raw: { content?: unknown } }): boolean {
  if (slot.type === "svg") return true;
  const content = slot.raw.content;
  const values = typeof content === "string" ? [content] : content && typeof content === "object" ? Object.values(content) : [];
  return values.some((v) => typeof v === "string" && /<svg/i.test(v));
}

// Presentation attributes that a child inherits from its group.
const INHERITED = ["fill", "stroke", "stroke-width", "stroke-linecap", "stroke-linejoin", "fill-rule"] as const;

function refusal(name: string, attrs: Attrs, gradients: Map<string, PathGradient>): string | null {
  for (const key of Object.keys(attrs)) {
    const lower = key.toLowerCase();
    if (lower === "style") return `<${name}> carries a style attribute`;
    if (lower.startsWith("on")) return `<${name}> carries an event handler (${key})`;
    if (lower === "href" || lower.endsWith(":href")) return `<${name}> carries a reference (${key})`;
  }
  for (const key of ["fill", "stroke"]) {
    const val = attrs[key] ?? "";
    if (/url\s*\(/i.test(val)) {
      const m = val.trim().match(/^url\(\s*['"]?#([a-zA-Z0-9_.:-]+)['"]?\s*\)$/i);
      if (!m || !gradients.has(m[1])) return `<${name}> paints with a reference (${key})`;
    }
  }
  return null;
}

function resolveUrlGradient(val: string | undefined, gradients: Map<string, PathGradient>): PathGradient | undefined {
  if (!val) return undefined;
  const m = val.trim().match(/^url\(\s*['"]?#([a-zA-Z0-9_.:-]+)['"]?\s*\)$/i);
  return m ? gradients.get(m[1]) : undefined;
}

export function svgToPaths(xml: unknown): SvgResult {
  if (typeof xml !== "string" || xml.trim() === "") return { ok: false, reason: "not an SVG string" };
  const source = xml.replace(/<!--[\s\S]*?-->/g, "").replace(/<\?[\s\S]*?\?>/g, "").replace(/<!DOCTYPE[^>]*>/gi, "");

  const paths: PathEntry[] = [];
  const stack: { name: string; matrix: Matrix; attrs: Attrs }[] = [];
  const gradients = new Map<string, PathGradient>();
  let currentGradient: { id: string; grad: PathGradient } | null = null;
  let inDefs = 0;
  let viewBox: number[] | undefined;
  let silent = 0;
  let sawSvg = false;

  for (const [, closing, name, rest, selfClosing] of source.matchAll(/<(\/?)([a-zA-Z][\w:-]*)([^>]*?)(\/?)>/g)) {
    if (SILENT.has(name)) {
      if (closing) silent--;
      else if (!selfClosing) silent++;
      continue;
    }
    if (silent > 0) continue;

    // Static <defs> containing <linearGradient> / <radialGradient> and <stop>.
    if (name === "defs") {
      if (closing) inDefs = Math.max(0, inDefs - 1);
      else if (!selfClosing) inDefs++;
      continue;
    }
    if (name === "linearGradient" || name === "radialGradient") {
      if (closing) {
        if (currentGradient && currentGradient.grad.stops.length >= 2) {
          gradients.set(currentGradient.id, currentGradient.grad);
        }
        currentGradient = null;
        continue;
      }
      const attrs = attributesOf(rest);
      for (const key of Object.keys(attrs)) {
        const lower = key.toLowerCase();
        if (lower.startsWith("on")) return { ok: false, reason: `<${name}> carries an event handler (${key})` };
        if (lower === "href" || lower.endsWith(":href")) return { ok: false, reason: `<${name}> carries a reference (${key})` };
      }
      const id = attrs.id?.trim();
      if (!id) return { ok: false, reason: `<${name}> has no id` };
      const units: "objectBoundingBox" | "userSpaceOnUse" =
        attrs.gradientUnits === "userSpaceOnUse" ? "userSpaceOnUse" : "objectBoundingBox";
      const grad: PathGradient =
        name === "linearGradient"
          ? {
              type: "linear",
              x1: gradCoord(attrs.x1, 0, units),
              y1: gradCoord(attrs.y1, 0, units),
              x2: gradCoord(attrs.x2, units === "objectBoundingBox" ? 1 : 0, units),
              y2: gradCoord(attrs.y2, 0, units),
              ...(units === "userSpaceOnUse" ? { units } : {}),
              stops: [],
            }
          : {
              type: "radial",
              cx: gradCoord(attrs.cx, 0.5, units),
              cy: gradCoord(attrs.cy, 0.5, units),
              r: Math.max(0, gradCoord(attrs.r, 0.5, units)),
              ...(attrs.fx !== undefined ? { fx: gradCoord(attrs.fx, 0.5, units) } : {}),
              ...(attrs.fy !== undefined ? { fy: gradCoord(attrs.fy, 0.5, units) } : {}),
              ...(units === "userSpaceOnUse" ? { units } : {}),
              stops: [],
            };
      if (!selfClosing) currentGradient = { id, grad };
      continue;
    }
    if (name === "stop") {
      if (closing) continue;
      if (!currentGradient) return { ok: false, reason: "<stop> outside gradient" };
      const attrs = attributesOf(rest);
      for (const key of Object.keys(attrs)) {
        if (key.toLowerCase().startsWith("on")) return { ok: false, reason: `<stop> carries an event handler (${key})` };
      }
      const color = (attrs["stop-color"] ?? "#000000").trim();
      if (/[;{}<>"]|url\(|expression\(/i.test(color)) return { ok: false, reason: "<stop> has an invalid stop-color" };
      const offset = parseUnitPercent(attrs.offset, 0);
      const stopOpacity = attrs["stop-opacity"] !== undefined ? parseUnitPercent(attrs["stop-opacity"], 1) : undefined;
      if (currentGradient.grad.stops.length < 32) {
        currentGradient.grad.stops.push({
          offset,
          color,
          ...(stopOpacity !== undefined && stopOpacity < 1 ? { opacity: stopOpacity } : {}),
        });
      }
      continue;
    }
    if (inDefs > 0) return { ok: false, reason: `<${name}> inside <defs> is outside the static profile` };

    if (closing) {
      stack.pop();
      continue;
    }
    if (!CONTAINERS.has(name) && !SHAPES.has(name)) return { ok: false, reason: `<${name}> is outside the static profile` };

    const attrs = attributesOf(rest);
    const refused = refusal(name, attrs, gradients);
    if (refused) return { ok: false, reason: refused };

    const parent = stack[stack.length - 1];
    const own = attrs.transform === undefined ? IDENTITY : parseTransform(attrs.transform);
    if (!own) return { ok: false, reason: `<${name}> has a transform that cannot be read` };
    const matrix = parent ? multiply(parent.matrix, own) : own;
    const inherited: Attrs = { ...(parent?.attrs ?? {}) };
    for (const key of INHERITED) if (attrs[key] !== undefined) inherited[key] = attrs[key];

    if (name === "svg" && !sawSvg) {
      sawSvg = true;
      const box = numbersIn(attrs.viewBox ?? "");
      const [w, h] = [Number.parseFloat(attrs.width ?? ""), Number.parseFloat(attrs.height ?? "")];
      if (box.length === 4) viewBox = box;
      else if (w > 0 && h > 0 && !/%/.test(`${attrs.width}${attrs.height}`)) viewBox = [0, 0, w, h];
    }

    if (SHAPES.has(name)) {
      const d = shapeToPath(name, attrs, viewBox);
      if (!d) continue;
      const entry: PathEntry = { d };
      // SVG fills in black when nothing says otherwise; `none` is written out.
      const fill = inherited.fill ?? "black";
      const fillGrad = resolveUrlGradient(fill, gradients);
      if (fillGrad) entry.fillGradient = fillGrad;
      else if (fill !== "none") entry.fill = fill;
      const stroke = inherited.stroke;
      if (stroke && stroke !== "none") {
        const strokeGrad = resolveUrlGradient(stroke, gradients);
        if (strokeGrad) entry.strokeGradient = strokeGrad;
        else entry.stroke = stroke;
        const width = Number.parseFloat(inherited["stroke-width"] ?? "1");
        entry.strokeWidth = Number.isFinite(width) ? width : 1;
        const cap = inherited["stroke-linecap"];
        const join = inherited["stroke-linejoin"];
        if (cap === "round" || cap === "square") entry.cap = cap;
        if (join === "round" || join === "bevel") entry.join = join;
      }
      if (inherited["fill-rule"] === "evenodd") entry.fillRule = "evenodd";
      const opacity = Number.parseFloat(attrs.opacity ?? "");
      if (Number.isFinite(opacity) && opacity < 1) entry.opacity = Math.max(0, opacity);
      if (matrix.some((v, i) => Math.abs(v - IDENTITY[i]) > 1e-9)) entry.transform = matrix.map((v) => Number(v.toFixed(6)));
      paths.push(entry);
    }
    if (CONTAINERS.has(name) && !selfClosing) stack.push({ name, matrix, attrs: inherited });
  }

  if (!sawSvg) return { ok: false, reason: "no <svg> element" };
  if (!viewBox) return { ok: false, reason: "the <svg> declares no viewBox nor a size in units" };
  if (paths.length === 0) return { ok: false, reason: "nothing to draw" };
  return { ok: true, value: { viewBox, paths } };
}
