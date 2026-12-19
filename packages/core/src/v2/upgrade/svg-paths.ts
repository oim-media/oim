/**
 * @license
 * Copyright (c) 2026 Xue Studios LLC
 * SPDX-License-Identifier: Apache-2.0
 */

// SVG at the door, paths inside. A 2.0 document carries no XML: an SVG is
// reduced to a list of path data, which every platform can draw without an
// XML parser or a sanitiser. The door itself is normalizeSvg (../svg/).

import { normalizeSvg } from "../svg/normalize.js";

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
  dash?: [number, number];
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

/** The paths of an SVG, or why it cannot be drawn. A thin wrapper over normalizeSvg, kept for callers that need no losses. */
export function svgToPaths(xml: unknown): SvgResult {
  if (typeof xml !== "string" || xml.trim() === "") return { ok: false, reason: "not an SVG string" };
  const result = normalizeSvg(xml);
  return result.ok ? { ok: true, value: result.value } : { ok: false, reason: result.reason };
}
