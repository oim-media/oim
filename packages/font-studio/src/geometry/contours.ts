/**
 * @license
 * Copyright (c) 2026 Xue Studios LLC
 * SPDX-License-Identifier: Apache-2.0
 */

import type { Contour, ContourCommand, Point } from '../schema/types.js';

export interface BBox {
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
  width: number;
  height: number;
}

export type AffineMatrix = readonly [number, number, number, number, number, number];

// Cubic Bezier circle approximation constant: 4/3 * tan(pi / 8)
export const KAPPA = 0.5522847498307936;

export interface SegmentLine {
  type: 'L';
  p0: Point;
  p1: Point;
}

export interface SegmentCubic {
  type: 'C';
  p0: Point;
  p1: Point;
  p2: Point;
  p3: Point;
}

export type ContourSegment = SegmentLine | SegmentCubic;

export function isContourClosed(contour: Contour): boolean {
  const cmds = contour.commands;
  if (cmds.length < 3) return false;
  if (cmds[0].type !== 'M') return false;
  if (cmds[cmds.length - 1].type !== 'Z') return false;
  return true;
}

/**
 * Extract drawable segments (L and C) from a contour, synthesizing the closing
 * line segment if the last point differs from the subpath start on Z.
 */
export function contourToSegments(contour: Contour): ContourSegment[] {
  const segs: ContourSegment[] = [];
  let start: Point | null = null;
  let cur: Point | null = null;

  for (const cmd of contour.commands) {
    if (cmd.type === 'M') {
      start = { x: cmd.x, y: cmd.y };
      cur = start;
    } else if (cmd.type === 'L' && cur) {
      const next = { x: cmd.x, y: cmd.y };
      if (Math.hypot(next.x - cur.x, next.y - cur.y) > 1e-9) {
        segs.push({ type: 'L', p0: cur, p1: next });
      }
      cur = next;
    } else if (cmd.type === 'C' && cur) {
      const next = { x: cmd.x, y: cmd.y };
      segs.push({
        type: 'C',
        p0: cur,
        p1: { x: cmd.cp1x, y: cmd.cp1y },
        p2: { x: cmd.cp2x, y: cmd.cp2y },
        p3: next,
      });
      cur = next;
    } else if (cmd.type === 'Z' && cur && start) {
      if (Math.hypot(start.x - cur.x, start.y - cur.y) > 1e-9) {
        segs.push({ type: 'L', p0: cur, p1: start });
      }
      cur = start;
    }
  }
  return segs;
}

export function segmentsToContour(segs: readonly ContourSegment[], closed = true): Contour {
  if (segs.length === 0) return { commands: [] };
  const commands: ContourCommand[] = [{ type: 'M', x: segs[0].p0.x, y: segs[0].p0.y }];
  for (const seg of segs) {
    if (seg.type === 'L') {
      commands.push({ type: 'L', x: seg.p1.x, y: seg.p1.y });
    } else {
      commands.push({
        type: 'C',
        cp1x: seg.p1.x,
        cp1y: seg.p1.y,
        cp2x: seg.p2.x,
        cp2y: seg.p2.y,
        x: seg.p3.x,
        y: seg.p3.y,
      });
    }
  }
  if (closed) {
    commands.push({ type: 'Z' });
  }
  return { commands };
}

/**
 * Exact Green's-theorem signed area for a closed contour with line and cubic segments.
 * In Y-up font coordinates:
 *   area > 0  => CCW (outer contour in CFF / PostScript)
 *   area < 0  => CW  (inner hole / counter in CFF / PostScript)
 */
export function contourSignedArea(contour: Contour): number {
  const segs = contourToSegments(contour);
  let area = 0;
  for (const s of segs) {
    if (s.type === 'L') {
      area += 0.5 * (s.p0.x * s.p1.y - s.p1.x * s.p0.y);
    } else {
      const { p0, p1, p2, p3 } = s;
      area +=
        (6 * (p0.x * p1.y - p1.x * p0.y) +
          3 * (p0.x * p2.y - p2.x * p0.y) +
          (p0.x * p3.y - p3.x * p0.y) +
          3 * (p1.x * p2.y - p2.x * p1.y) +
          3 * (p1.x * p3.y - p3.x * p1.y) +
          6 * (p2.x * p3.y - p3.x * p2.y)) /
        20;
    }
  }
  return area;
}

export function reverseContour(contour: Contour): Contour {
  const closed = isContourClosed(contour);
  const segs = contourToSegments(contour);
  if (segs.length === 0) return { commands: [] };
  const reversed: ContourSegment[] = [];
  for (let i = segs.length - 1; i >= 0; i--) {
    const s = segs[i];
    if (s.type === 'L') {
      reversed.push({ type: 'L', p0: s.p1, p1: s.p0 });
    } else {
      reversed.push({ type: 'C', p0: s.p3, p1: s.p2, p2: s.p1, p3: s.p0 });
    }
  }
  return segmentsToContour(reversed, closed);
}

export function evalCubic(p0: Point, p1: Point, p2: Point, p3: Point, t: number): Point {
  const u = 1 - t;
  const u2 = u * u;
  const u3 = u2 * u;
  const t2 = t * t;
  const t3 = t2 * t;
  return {
    x: u3 * p0.x + 3 * u2 * t * p1.x + 3 * u * t2 * p2.x + t3 * p3.x,
    y: u3 * p0.y + 3 * u2 * t * p1.y + 3 * u * t2 * p2.y + t3 * p3.y,
  };
}

export function splitCubicAt(
  p0: Point,
  p1: Point,
  p2: Point,
  p3: Point,
  t: number
): [SegmentCubic, SegmentCubic] {
  const lerp = (a: Point, b: Point): Point => ({
    x: a.x + (b.x - a.x) * t,
    y: a.y + (b.y - a.y) * t,
  });
  const m01 = lerp(p0, p1);
  const m12 = lerp(p1, p2);
  const m23 = lerp(p2, p3);
  const m012 = lerp(m01, m12);
  const m123 = lerp(m12, m23);
  const mid = lerp(m012, m123);
  return [
    { type: 'C', p0, p1: m01, p2: m012, p3: mid },
    { type: 'C', p0: mid, p1: m123, p2: m23, p3 },
  ];
}

function cubicDerivativeRoots1D(v0: number, v1: number, v2: number, v3: number): number[] {
  // B'(t) = 3 * (a*t^2 + 2*b*t + c)
  const a = -v0 + 3 * v1 - 3 * v2 + v3;
  const b = 2 * (v0 - 2 * v1 + v2);
  const c = v1 - v0;
  const roots: number[] = [];
  const eps = 1e-9;

  if (Math.abs(a) < eps) {
    if (Math.abs(b) > eps) {
      const t = -c / b;
      if (t > 1e-5 && t < 1 - 1e-5) roots.push(t);
    }
    return roots;
  }

  const disc = b * b - 4 * a * c;
  if (disc < 0) return roots;
  const sq = Math.sqrt(disc);
  for (const t of [(-b - sq) / (2 * a), (-b + sq) / (2 * a)]) {
    if (t > 1e-5 && t < 1 - 1e-5) roots.push(t);
  }
  return roots;
}

export function cubicExtremaParams(seg: SegmentCubic): number[] {
  const raw = [
    ...cubicDerivativeRoots1D(seg.p0.x, seg.p1.x, seg.p2.x, seg.p3.x),
    ...cubicDerivativeRoots1D(seg.p0.y, seg.p1.y, seg.p2.y, seg.p3.y),
  ].sort((a, b) => a - b);

  // Deduplicate close parameters so tiny micro-segments aren't created.
  const out: number[] = [];
  for (const t of raw) {
    if (out.length === 0 || t - out[out.length - 1] > 1e-3) {
      out.push(t);
    }
  }
  return out;
}

/**
 * Split every cubic curve at interior horizontal and vertical extrema points,
 * as required for clean OpenType/CFF outlines.
 */
export function insertExtrema(contours: readonly Contour[]): Contour[] {
  return contours.map((contour) => {
    const closed = isContourClosed(contour);
    const segs = contourToSegments(contour);
    const out: ContourSegment[] = [];

    for (const seg of segs) {
      if (seg.type === 'L') {
        out.push(seg);
        continue;
      }
      const ts = cubicExtremaParams(seg);
      if (ts.length === 0) {
        out.push(seg);
        continue;
      }
      let remaining: SegmentCubic = seg;
      let prevT = 0;
      for (const t of ts) {
        const localT = (t - prevT) / (1 - prevT);
        if (localT <= 1e-4 || localT >= 1 - 1e-4) continue;
        const [left, right] = splitCubicAt(
          remaining.p0,
          remaining.p1,
          remaining.p2,
          remaining.p3,
          localT
        );
        // Only keep split if the resulting piece has non-trivial length (> 0.5 units).
        if (
          Math.hypot(left.p3.x - left.p0.x, left.p3.y - left.p0.y) > 0.5 &&
          Math.hypot(right.p3.x - right.p0.x, right.p3.y - right.p0.y) > 0.5
        ) {
          out.push(left);
          remaining = right;
          prevT = t;
        }
      }
      out.push(remaining);
    }
    return segmentsToContour(out, closed);
  });
}

/**
 * Flatten a contour into a polyline for geometric queries (point-in-polygon, sidebearing profiles).
 */
export function flattenContour(contour: Contour, cubicSteps = 16): Point[] {
  const segs = contourToSegments(contour);
  const pts: Point[] = [];
  for (const seg of segs) {
    if (pts.length === 0) pts.push(seg.p0);
    if (seg.type === 'L') {
      pts.push(seg.p1);
    } else {
      for (let i = 1; i <= cubicSteps; i++) {
        pts.push(evalCubic(seg.p0, seg.p1, seg.p2, seg.p3, i / cubicSteps));
      }
    }
  }
  return pts;
}

/**
 * Even-odd point-in-polygon test on a flattened contour.
 */
export function pointInContour(pt: Point, contour: Contour): boolean {
  const poly = flattenContour(contour, 20);
  if (poly.length < 3) return false;
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const xi = poly[i].x;
    const yi = poly[i].y;
    const xj = poly[j].x;
    const yj = poly[j].y;
    const intersect = yi > pt.y !== yj > pt.y && pt.x < ((xj - xi) * (pt.y - yi)) / (yj - yi) + xi;
    if (intersect) inside = !inside;
  }
  return inside;
}

/**
 * Sample an interior point of a contour (or on-boundary midpoint offset slightly inward)
 * to determine nesting depth against other contours.
 */
function sampleContourTestPoint(contour: Contour): Point | null {
  const segs = contourToSegments(contour);
  if (segs.length === 0) return null;
  const s = segs[0];
  if (s.type === 'L') {
    return { x: (s.p0.x + s.p1.x) / 2, y: (s.p0.y + s.p1.y) / 2 };
  }
  return evalCubic(s.p0, s.p1, s.p2, s.p3, 0.5);
}

/**
 * Enforce CFF / PostScript winding convention in Y-up coordinates:
 * outer contours (even nesting depth) => CCW (positive area)
 * inner holes    (odd nesting depth)  => CW  (negative area)
 */
export function normalizeWinding(contours: readonly Contour[]): Contour[] {
  const nonEmpty = contours.filter((c) => Math.abs(contourSignedArea(c)) > 1e-4);
  return nonEmpty.map((contour, idx) => {
    const testPt = sampleContourTestPoint(contour);
    let depth = 0;
    if (testPt) {
      for (let j = 0; j < nonEmpty.length; j++) {
        if (j === idx) continue;
        if (pointInContour(testPt, nonEmpty[j])) depth++;
      }
    }
    const wantCCW = depth % 2 === 0;
    const area = contourSignedArea(contour);
    if ((wantCCW && area < 0) || (!wantCCW && area > 0)) {
      return reverseContour(contour);
    }
    return contour;
  });
}

export function computeContoursBBox(contours: readonly Contour[]): BBox | null {
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;

  const include = (x: number, y: number) => {
    if (x < minX) minX = x;
    if (x > maxX) maxX = x;
    if (y < minY) minY = y;
    if (y > maxY) maxY = y;
  };

  for (const c of contours) {
    const segs = contourToSegments(c);
    for (const seg of segs) {
      include(seg.p0.x, seg.p0.y);
      if (seg.type === 'L') {
        include(seg.p1.x, seg.p1.y);
      } else {
        include(seg.p3.x, seg.p3.y);
        for (const t of cubicExtremaParams(seg)) {
          const p = evalCubic(seg.p0, seg.p1, seg.p2, seg.p3, t);
          include(p.x, p.y);
        }
      }
    }
  }

  if (!Number.isFinite(minX)) return null;
  return {
    minX,
    minY,
    maxX,
    maxY,
    width: maxX - minX,
    height: maxY - minY,
  };
}

/**
 * Round all coordinates to integers, dropping degenerate zero-length segments
 * and redundant closing points.
 */
export function roundContoursToIntegers(contours: readonly Contour[]): Contour[] {
  const r = (v: number) => {
    const n = Math.round(v);
    return Object.is(n, -0) ? 0 : n;
  };

  const result: Contour[] = [];
  for (const contour of contours) {
    const closed = isContourClosed(contour);
    const segs = contourToSegments(contour);
    const rounded: ContourSegment[] = [];

    for (const seg of segs) {
      const p0 = { x: r(seg.p0.x), y: r(seg.p0.y) };
      if (seg.type === 'L') {
        const p1 = { x: r(seg.p1.x), y: r(seg.p1.y) };
        if (p0.x === p1.x && p0.y === p1.y) continue;
        rounded.push({ type: 'L', p0, p1 });
      } else {
        const p1 = { x: r(seg.p1.x), y: r(seg.p1.y) };
        const p2 = { x: r(seg.p2.x), y: r(seg.p2.y) };
        const p3 = { x: r(seg.p3.x), y: r(seg.p3.y) };
        if (p0.x === p3.x && p0.y === p3.y && p0.x === p1.x && p0.y === p1.y && p0.x === p2.x && p0.y === p2.y) {
          continue;
        }
        // Collapse near-collinear/degenerate cubic with zero endpoint distance
        if (p0.x === p3.x && p0.y === p3.y) {
          const d1 = Math.hypot(p1.x - p0.x, p1.y - p0.y);
          const d2 = Math.hypot(p2.x - p0.x, p2.y - p0.y);
          if (d1 <= 1 && d2 <= 1) continue;
        }
        rounded.push({ type: 'C', p0, p1, p2, p3 });
      }
    }

    if (rounded.length === 0) continue;

    // Ensure strict endpoint continuity after rounding.
    for (let i = 0; i < rounded.length; i++) {
      const prev = rounded[(i - 1 + rounded.length) % rounded.length];
      const prevEnd = prev.type === 'L' ? prev.p1 : prev.p3;
      if (closed || i > 0) {
        rounded[i].p0 = { x: prevEnd.x, y: prevEnd.y };
      }
    }

    // Merge consecutive collinear lines in the same direction (or remove zero-length).
    const cleaned: ContourSegment[] = [];
    for (const seg of rounded) {
      const end = seg.type === 'L' ? seg.p1 : seg.p3;
      if (seg.type === 'L' && seg.p0.x === end.x && seg.p0.y === end.y) continue;
      if (cleaned.length > 0 && seg.type === 'L') {
        const prev = cleaned[cleaned.length - 1];
        if (prev.type === 'L') {
          const dx1 = prev.p1.x - prev.p0.x;
          const dy1 = prev.p1.y - prev.p0.y;
          const dx2 = seg.p1.x - seg.p0.x;
          const dy2 = seg.p1.y - seg.p0.y;
          const cross = dx1 * dy2 - dy1 * dx2;
          const dot = dx1 * dx2 + dy1 * dy2;
          if (cross === 0 && dot > 0) {
            prev.p1 = seg.p1;
            continue;
          }
        }
      }
      cleaned.push(seg);
    }

    if (cleaned.length === 0) continue;

    // Avoid emitting a redundant explicit line back to M right before Z.
    const cmds: ContourCommand[] = [{ type: 'M', x: cleaned[0].p0.x, y: cleaned[0].p0.y }];
    for (let i = 0; i < cleaned.length; i++) {
      const seg = cleaned[i];
      const isLastClosingLine =
        closed &&
        i === cleaned.length - 1 &&
        seg.type === 'L' &&
        seg.p1.x === cleaned[0].p0.x &&
        seg.p1.y === cleaned[0].p0.y;
      if (isLastClosingLine) break;
      if (seg.type === 'L') {
        cmds.push({ type: 'L', x: seg.p1.x, y: seg.p1.y });
      } else {
        cmds.push({
          type: 'C',
          cp1x: seg.p1.x,
          cp1y: seg.p1.y,
          cp2x: seg.p2.x,
          cp2y: seg.p2.y,
          x: seg.p3.x,
          y: seg.p3.y,
        });
      }
    }
    if (closed) cmds.push({ type: 'Z' });
    const outContour: Contour = { commands: cmds };
    if (!closed || Math.abs(contourSignedArea(outContour)) > 0.5) {
      result.push(outContour);
    }
  }
  return result;
}

// --- Primitives ---

export function rectContour(
  x: number,
  y: number,
  width: number,
  height: number,
  cornerRadius = 0
): Contour {
  const w = Math.abs(width);
  const h = Math.abs(height);
  const x0 = width >= 0 ? x : x + width;
  const y0 = height >= 0 ? y : y + height;
  const x1 = x0 + w;
  const y1 = y0 + h;
  const r = Math.max(0, Math.min(cornerRadius, w / 2, h / 2));

  if (r < 1e-4) {
    return {
      commands: [
        { type: 'M', x: x0, y: y0 },
        { type: 'L', x: x1, y: y0 },
        { type: 'L', x: x1, y: y1 },
        { type: 'L', x: x0, y: y1 },
        { type: 'Z' },
      ],
    };
  }

  const k = r * KAPPA;
  const cmds: ContourCommand[] = [
    { type: 'M', x: x0 + r, y: y0 },
    { type: 'L', x: x1 - r, y: y0 },
    { type: 'C', cp1x: x1 - r + k, cp1y: y0, cp2x: x1, cp2y: y0 + r - k, x: x1, y: y0 + r },
    { type: 'L', x: x1, y: y1 - r },
    { type: 'C', cp1x: x1, cp1y: y1 - r + k, cp2x: x1 - r + k, cp2y: y1, x: x1 - r, y: y1 },
    { type: 'L', x: x0 + r, y: y1 },
    { type: 'C', cp1x: x0 + r - k, cp1y: y1, cp2x: x0, cp2y: y1 - r + k, x: x0, y: y1 - r },
    { type: 'L', x: x0, y: y0 + r },
    { type: 'C', cp1x: x0, cp1y: y0 + r - k, cp2x: x0 + r - k, cp2y: y0, x: x0 + r, y: y0 },
    { type: 'Z' },
  ];
  return { commands: cmds };
}

/**
 * Superellipse/oval contour (superness=0.55228475 is a true ellipse; 0.58-0.64 gives crisp typographic ovals).
 */
export function ellipseContour(
  cx: number,
  cy: number,
  rx: number,
  ry: number,
  superness = KAPPA
): Contour {
  const kx = rx * superness;
  const ky = ry * superness;
  return {
    commands: [
      { type: 'M', x: cx + rx, y: cy },
      { type: 'C', cp1x: cx + rx, cp1y: cy + ky, cp2x: cx + kx, cp2y: cy + ry, x: cx, y: cy + ry },
      { type: 'C', cp1x: cx - kx, cp1y: cy + ry, cp2x: cx - rx, cp2y: cy + ky, x: cx - rx, y: cy },
      { type: 'C', cp1x: cx - rx, cp1y: cy - ky, cp2x: cx - kx, cp2y: cy - ry, x: cx, y: cy - ry },
      { type: 'C', cp1x: cx + kx, cp1y: cy - ry, cp2x: cx + rx, cp2y: cy - ky, x: cx + rx, y: cy },
      { type: 'Z' },
    ],
  };
}

export function polygonContour(points: readonly Point[]): Contour {
  if (points.length < 3) {
    throw new Error('Polygon requires at least 3 points');
  }
  const cmds: ContourCommand[] = [{ type: 'M', x: points[0].x, y: points[0].y }];
  for (let i = 1; i < points.length; i++) {
    cmds.push({ type: 'L', x: points[i].x, y: points[i].y });
  }
  cmds.push({ type: 'Z' });
  const c: Contour = { commands: cmds };
  return contourSignedArea(c) < 0 ? reverseContour(c) : c;
}

/**
 * Build cubic Bezier segments approximating an elliptical arc from startDeg to endDeg (CCW positive).
 */
export function ellipticalArcCommands(
  cx: number,
  cy: number,
  rx: number,
  ry: number,
  startDeg: number,
  endDeg: number,
  includeMove = true
): ContourCommand[] {
  const startRad = (startDeg * Math.PI) / 180;
  const endRad = (endDeg * Math.PI) / 180;
  const total = endRad - startRad;
  const steps = Math.max(1, Math.ceil(Math.abs(total) / (Math.PI / 2)));
  const delta = total / steps;
  const alpha = (4 / 3) * Math.tan(delta / 4);

  const cmds: ContourCommand[] = [];
  if (includeMove) {
    cmds.push({
      type: 'M',
      x: cx + rx * Math.cos(startRad),
      y: cy + ry * Math.sin(startRad),
    });
  }

  for (let i = 0; i < steps; i++) {
    const t1 = startRad + i * delta;
    const t2 = t1 + delta;
    const c1 = Math.cos(t1);
    const s1 = Math.sin(t1);
    const c2 = Math.cos(t2);
    const s2 = Math.sin(t2);
    cmds.push({
      type: 'C',
      cp1x: cx + rx * (c1 - alpha * s1),
      cp1y: cy + ry * (s1 + alpha * c1),
      cp2x: cx + rx * (c2 + alpha * s2),
      cp2y: cy + ry * (s2 - alpha * c2),
      x: cx + rx * c2,
      y: cy + ry * s2,
    });
  }
  return cmds;
}

// --- Affine Transforms ---

export function transformContours(contours: readonly Contour[], m: AffineMatrix): Contour[] {
  const [a, b, c, d, e, f] = m;
  const det = a * d - b * c;
  const tx = (x: number, y: number) => a * x + c * y + e;
  const ty = (x: number, y: number) => b * x + d * y + f;

  return contours.map((contour) => {
    const commands: ContourCommand[] = contour.commands.map((cmd) => {
      if (cmd.type === 'M' || cmd.type === 'L') {
        return { type: cmd.type, x: tx(cmd.x, cmd.y), y: ty(cmd.x, cmd.y) };
      }
      if (cmd.type === 'C') {
        return {
          type: 'C',
          cp1x: tx(cmd.cp1x, cmd.cp1y),
          cp1y: ty(cmd.cp1x, cmd.cp1y),
          cp2x: tx(cmd.cp2x, cmd.cp2y),
          cp2y: ty(cmd.cp2x, cmd.cp2y),
          x: tx(cmd.x, cmd.y),
          y: ty(cmd.x, cmd.y),
        };
      }
      return { type: 'Z' };
    });
    const out: Contour = { commands };
    return det < 0 ? reverseContour(out) : out;
  });
}

export function translateContours(contours: readonly Contour[], dx: number, dy: number): Contour[] {
  if (dx === 0 && dy === 0) return contours.map((c) => ({ commands: c.commands.map((cmd) => ({ ...cmd })) }));
  return transformContours(contours, [1, 0, 0, 1, dx, dy]);
}

export function scaleContours(
  contours: readonly Contour[],
  sx: number,
  sy: number,
  origin: Point = { x: 0, y: 0 }
): Contour[] {
  return transformContours(contours, [
    sx,
    0,
    0,
    sy,
    origin.x - origin.x * sx,
    origin.y - origin.y * sy,
  ]);
}

export function rotateContours(
  contours: readonly Contour[],
  angleDeg: number,
  origin: Point = { x: 0, y: 0 }
): Contour[] {
  const rad = (angleDeg * Math.PI) / 180;
  const cos = Math.cos(rad);
  const sin = Math.sin(rad);
  return transformContours(contours, [
    cos,
    sin,
    -sin,
    cos,
    origin.x - cos * origin.x + sin * origin.y,
    origin.y - sin * origin.x - cos * origin.y,
  ]);
}

export function slantContours(
  contours: readonly Contour[],
  slantDeg: number,
  originY = 0
): Contour[] {
  if (Math.abs(slantDeg) < 1e-6) return contours.map((c) => ({ commands: c.commands.map((cmd) => ({ ...cmd })) }));
  const shear = Math.tan((slantDeg * Math.PI) / 180);
  return transformContours(contours, [1, 0, shear, 1, -shear * originY, 0]);
}

export function mirrorContours(
  contours: readonly Contour[],
  axis: 'x' | 'y',
  center = 0
): Contour[] {
  if (axis === 'x') {
    // Mirror horizontally across x = center
    return transformContours(contours, [-1, 0, 0, 1, 2 * center, 0]);
  }
  // Mirror vertically across y = center
  return transformContours(contours, [1, 0, 0, -1, 0, 2 * center]);
}
