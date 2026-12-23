/**
 * @license
 * Copyright (c) 2026 Xue Studios LLC
 * SPDX-License-Identifier: Apache-2.0
 */

import type { Contour, ContourCommand, Point } from '../schema/types.js';
import { contourSignedArea, evalCubic, reverseContour } from './contours.js';
import { removeOverlaps } from './boolean.js';

export type StrokeSegment =
  | { type: 'L'; to: Point }
  | { type: 'C'; cp1: Point; cp2: Point; to: Point };

export interface StrokePath {
  start: Point;
  segments: StrokeSegment[];
  closed?: boolean;
}

export interface StrokeExpandOptions {
  /** Horizontal half-width * 2 (thickness of vertical strokes). */
  verticalWidth: number;
  /** Vertical half-height * 2 (thickness of horizontal strokes). */
  horizontalWidth: number;
  /** Optional width scale at the start of the path (default 1). */
  startScale?: number;
  /** Optional width scale at the end of the path (default 1). */
  endScale?: number;
  /** Optional width scale at the midpoint of the path (default 1, useful for thinned arches/crossings). */
  midScale?: number;
  /** Cap style at open ends. */
  cap?: 'butt' | 'round';
  /** Number of cubic fit chunks per curved segment (default 4). */
  subdivisions?: number;
}

interface SampledPoint {
  p: Point;
  tx: number;
  ty: number;
  nx: number;
  ny: number;
  tGlobal: number;
}

function cubicDeriv(p0: Point, p1: Point, p2: Point, p3: Point, t: number): Point {
  const u = 1 - t;
  return {
    x: 3 * u * u * (p1.x - p0.x) + 6 * u * t * (p2.x - p1.x) + 3 * t * t * (p3.x - p2.x),
    y: 3 * u * u * (p1.y - p0.y) + 6 * u * t * (p2.y - p1.y) + 3 * t * t * (p3.y - p2.y),
  };
}

function normalizeVec(x: number, y: number): { x: number; y: number } {
  const len = Math.hypot(x, y);
  if (len < 1e-9) return { x: 1, y: 0 };
  return { x: x / len, y: y / len };
}

function sampleStrokeCenterline(path: StrokePath, stepsPerCubic: number): SampledPoint[] {
  const raw: Array<{ p: Point; tx: number; ty: number }> = [];
  let cur = path.start;

  for (const seg of path.segments) {
    if (seg.type === 'L') {
      const dir = normalizeVec(seg.to.x - cur.x, seg.to.y - cur.y);
      if (raw.length === 0) {
        raw.push({ p: cur, tx: dir.x, ty: dir.y });
      }
      // Subdivide lines lightly so tapered strokes interpolate cleanly.
      const sub = 4;
      for (let i = 1; i <= sub; i++) {
        const t = i / sub;
        raw.push({
          p: { x: cur.x + (seg.to.x - cur.x) * t, y: cur.y + (seg.to.y - cur.y) * t },
          tx: dir.x,
          ty: dir.y,
        });
      }
      cur = seg.to;
    } else {
      for (let i = 0; i <= stepsPerCubic; i++) {
        if (i === 0 && raw.length > 0) continue;
        const t = i / stepsPerCubic;
        const p = evalCubic(cur, seg.cp1, seg.cp2, seg.to, t);
        let d = cubicDeriv(cur, seg.cp1, seg.cp2, seg.to, t);
        if (Math.hypot(d.x, d.y) < 1e-6) {
          const dt = t < 0.5 ? 1e-3 : -1e-3;
          const p2 = evalCubic(cur, seg.cp1, seg.cp2, seg.to, t + dt);
          d = dt > 0 ? { x: p2.x - p.x, y: p2.y - p.y } : { x: p.x - p2.x, y: p.y - p2.y };
        }
        const dir = normalizeVec(d.x, d.y);
        raw.push({ p, tx: dir.x, ty: dir.y });
      }
      cur = seg.to;
    }
  }

  // Compute cumulative arc length for smooth width-scale interpolation.
  const dists: number[] = [0];
  let total = 0;
  for (let i = 1; i < raw.length; i++) {
    total += Math.hypot(raw[i].p.x - raw[i - 1].p.x, raw[i].p.y - raw[i - 1].p.y);
    dists.push(total);
  }
  const denom = total > 1e-6 ? total : 1;

  return raw.map((item, idx) => ({
    p: item.p,
    tx: item.tx,
    ty: item.ty,
    nx: -item.ty,
    ny: item.tx,
    tGlobal: dists[idx] / denom,
  }));
}

function evalScaleProfile(t: number, startScale: number, midScale: number, endScale: number): number {
  // Smooth quadratic Bezier interpolation of width scale across [0, 1].
  const u = 1 - t;
  return u * u * startScale + 2 * u * t * midScale + t * t * endScale;
}

/**
 * Fit smooth Catmull-Rom / Hermite cubic segments through an ordered point list.
 */
function pointsToSmoothCommands(pts: readonly Point[], startWithMove: boolean): ContourCommand[] {
  if (pts.length === 0) return [];
  const cmds: ContourCommand[] = [];
  if (startWithMove) {
    cmds.push({ type: 'M', x: pts[0].x, y: pts[0].y });
  } else {
    cmds.push({ type: 'L', x: pts[0].x, y: pts[0].y });
  }
  if (pts.length === 2) {
    cmds.push({ type: 'L', x: pts[1].x, y: pts[1].y });
    return cmds;
  }

  for (let i = 0; i < pts.length - 1; i++) {
    const p0 = pts[Math.max(0, i - 1)];
    const p1 = pts[i];
    const p2 = pts[i + 1];
    const p3 = pts[Math.min(pts.length - 1, i + 2)];

    const chord = Math.hypot(p2.x - p1.x, p2.y - p1.y);
    if (chord < 1e-4) continue;

    // Detect sharp corner (tangent turn > ~35 deg) and emit a straight line.
    const t1x = p2.x - p0.x;
    const t1y = p2.y - p0.y;
    const t2x = p3.x - p1.x;
    const t2y = p3.y - p1.y;
    const cp1x = p1.x + t1x / 6;
    const cp1y = p1.y + t1y / 6;
    const cp2x = p2.x - t2x / 6;
    const cp2y = p2.y - t2y / 6;

    // Emit straight line when control points are nearly collinear with chord.
    const cross1 = Math.abs((cp1x - p1.x) * (p2.y - p1.y) - (cp1y - p1.y) * (p2.x - p1.x)) / chord;
    const cross2 = Math.abs((cp2x - p1.x) * (p2.y - p1.y) - (cp2y - p1.y) * (p2.x - p1.x)) / chord;
    if (cross1 < 0.15 && cross2 < 0.15) {
      cmds.push({ type: 'L', x: p2.x, y: p2.y });
    } else {
      cmds.push({ type: 'C', cp1x, cp1y, cp2x, cp2y, x: p2.x, y: p2.y });
    }
  }
  return cmds;
}

/**
 * Expand a centerline stroke into a clean closed outline using an elliptical calligraphic nib
 * (verticalWidth on vertical strokes, horizontalWidth on horizontal strokes).
 */
export function expandStroke(path: StrokePath, options: StrokeExpandOptions): Contour[] {
  const rxBase = Math.max(1, options.verticalWidth / 2);
  const ryBase = Math.max(1, options.horizontalWidth / 2);
  const startScale = options.startScale ?? 1;
  const endScale = options.endScale ?? 1;
  const midScale = options.midScale ?? (startScale + endScale) / 2;
  const steps = Math.max(4, options.subdivisions ?? 8);

  const samples = sampleStrokeCenterline(path, steps);
  if (samples.length < 2) return [];

  const leftSide: Point[] = [];
  const rightSide: Point[] = [];

  for (const s of samples) {
    const scale = evalScaleProfile(s.tGlobal, startScale, midScale, endScale);
    const rx = rxBase * scale;
    const ry = ryBase * scale;
    // Exact envelope offset of an axis-aligned elliptical pen (rx, ry) at unit normal (nx, ny):
    // offset = (rx^2 * nx, ry^2 * ny) / sqrt((rx * nx)^2 + (ry * ny)^2)
    const denom = Math.hypot(rx * s.nx, ry * s.ny) || 1;
    const ox = (rx * rx * s.nx) / denom;
    const oy = (ry * ry * s.ny) / denom;

    leftSide.push({ x: s.p.x + ox, y: s.p.y + oy });
    rightSide.push({ x: s.p.x - ox, y: s.p.y - oy });
  }

  if (path.closed) {
    const outer: Contour = {
      commands: [...pointsToSmoothCommands(leftSide, true), { type: 'Z' }],
    };
    const inner: Contour = {
      commands: [...pointsToSmoothCommands([...rightSide].reverse(), true), { type: 'Z' }],
    };
    const outerCCW = contourSignedArea(outer) < 0 ? reverseContour(outer) : outer;
    const innerCW = contourSignedArea(inner) > 0 ? reverseContour(inner) : inner;
    return removeOverlaps([outerCCW, innerCW]);
  }

  const cmds: ContourCommand[] = [...pointsToSmoothCommands(leftSide, true)];

  // End cap
  if (options.cap === 'round') {
    const last = samples[samples.length - 1];
    const lEnd = leftSide[leftSide.length - 1];
    const rEnd = rightSide[rightSide.length - 1];
    const capLen = Math.hypot(lEnd.x - rEnd.x, lEnd.y - rEnd.y) * 0.65;
    cmds.push({
      type: 'C',
      cp1x: lEnd.x + last.tx * capLen,
      cp1y: lEnd.y + last.ty * capLen,
      cp2x: rEnd.x + last.tx * capLen,
      cp2y: rEnd.y + last.ty * capLen,
      x: rEnd.x,
      y: rEnd.y,
    });
    cmds.push(...pointsToSmoothCommands([...rightSide].reverse().slice(1), false));
  } else {
    cmds.push(...pointsToSmoothCommands([...rightSide].reverse(), false));
  }

  // Start cap
  if (options.cap === 'round') {
    const first = samples[0];
    const rStart = rightSide[0];
    const lStart = leftSide[0];
    const capLen = Math.hypot(lStart.x - rStart.x, lStart.y - rStart.y) * 0.65;
    cmds.push({
      type: 'C',
      cp1x: rStart.x - first.tx * capLen,
      cp1y: rStart.y - first.ty * capLen,
      cp2x: lStart.x - first.tx * capLen,
      cp2y: lStart.y - first.ty * capLen,
      x: lStart.x,
      y: lStart.y,
    });
  }

  cmds.push({ type: 'Z' });
  const raw: Contour = { commands: cmds };
  const oriented = contourSignedArea(raw) < 0 ? reverseContour(raw) : raw;
  return removeOverlaps([oriented]);
}
