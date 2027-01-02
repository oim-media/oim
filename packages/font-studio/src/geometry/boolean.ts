/**
 * @license
 * Copyright (c) 2026 Xue Studios LLC
 * SPDX-License-Identifier: Apache-2.0
 */

import {
  FillRule,
  PathBoolean,
  PathBooleanOperation,
  pathCubicSegmentSelfIntersection,
  pathFromCommands,
  pathSegmentIntersection,
  pathToCommands,
  type Path as PathBoolPath,
} from 'path-bool';
import type { Contour, ContourCommand } from '../schema/types.js';
import {
  contourSignedArea,
  contourToSegments,
  insertExtrema,
  isContourClosed,
  normalizeWinding,
  pointInContour,
  reverseContour,
  roundContoursToIntegers,
  type ContourSegment,
} from './contours.js';

export class GlyphGeometryError extends Error {
  readonly glyphName: string;
  readonly reasons: string[];

  constructor(glyphName: string, reasons: string[]) {
    super(`Geometry check failed for glyph "${glyphName}": ${reasons.join('; ')}`);
    this.name = 'GlyphGeometryError';
    this.glyphName = glyphName;
    this.reasons = reasons;
  }
}

type PathBoolCommand =
  | ['M', [number, number]]
  | ['L', [number, number]]
  | ['C', [number, number], [number, number], [number, number]]
  | ['Z'];

type PathBoolSegment =
  | ['L', [number, number], [number, number]]
  | ['C', [number, number], [number, number], [number, number], [number, number]];

const INTERSECTION_EPS = {
  point: 1e-4,
  linear: 1e-4,
  param: 1e-5,
  collinear: 1e-4,
};

function contoursToPathBool(contours: readonly Contour[]): PathBoolPath {
  const cmds: PathBoolCommand[] = [];
  for (const c of contours) {
    for (const cmd of c.commands) {
      if (cmd.type === 'M') {
        cmds.push(['M', [cmd.x, cmd.y]]);
      } else if (cmd.type === 'L') {
        cmds.push(['L', [cmd.x, cmd.y]]);
      } else if (cmd.type === 'C') {
        cmds.push(['C', [cmd.cp1x, cmd.cp1y], [cmd.cp2x, cmd.cp2y], [cmd.x, cmd.y]]);
      } else {
        cmds.push(['Z']);
      }
    }
  }
  return [...pathFromCommands(cmds)];
}

function ensureClosed(cmds: ContourCommand[]): ContourCommand[] {
  if (cmds.length > 0 && cmds[cmds.length - 1].type !== 'Z') {
    cmds.push({ type: 'Z' });
  }
  return cmds;
}

function pathBoolToContours(pbPath: PathBoolPath): Contour[] {
  const raw = pathToCommands(pbPath);
  const contours: Contour[] = [];
  let current: ContourCommand[] | null = null;
  let curX = 0;
  let curY = 0;

  for (const cmd of raw) {
    const tag = cmd[0];
    if (tag === 'M') {
      if (current && current.length > 0) contours.push({ commands: ensureClosed(current) });
      const [x, y] = cmd[1];
      current = [{ type: 'M', x, y }];
      curX = x;
      curY = y;
    } else if (tag === 'L' && current) {
      const [x, y] = cmd[1];
      current.push({ type: 'L', x, y });
      curX = x;
      curY = y;
    } else if (tag === 'C' && current) {
      const [cp1x, cp1y] = cmd[1];
      const [cp2x, cp2y] = cmd[2];
      const [x, y] = cmd[3];
      current.push({ type: 'C', cp1x, cp1y, cp2x, cp2y, x, y });
      curX = x;
      curY = y;
    } else if (tag === 'Q' && current) {
      const [qx, qy] = cmd[1];
      const [x, y] = cmd[2];
      current.push({
        type: 'C',
        cp1x: curX + (2 / 3) * (qx - curX),
        cp1y: curY + (2 / 3) * (qy - curY),
        cp2x: x + (2 / 3) * (qx - x),
        cp2y: y + (2 / 3) * (qy - y),
        x,
        y,
      });
      curX = x;
      curY = y;
    } else if ((tag === 'Z' || tag === 'z') && current) {
      if (current[current.length - 1].type !== 'Z') {
        current.push({ type: 'Z' });
      }
    }
  }
  if (current && current.length > 0) contours.push({ commands: ensureClosed(current) });
  return normalizeWinding(contours);
}

function runBoolean(
  groups: readonly (readonly Contour[])[],
  op: PathBooleanOperation,
  fillRule: FillRule = FillRule.NonZero
): Contour[] {
  const nonEmpty = groups.filter((g) => g.length > 0);
  if (nonEmpty.length === 0) return [];
  const inputs = nonEmpty.map((g) => ({
    path: contoursToPathBool(g),
    fillRule,
  }));
  const pb = new PathBoolean(inputs);
  const outPaths = pb.get(op);
  const out: Contour[] = [];
  for (const p of outPaths) {
    out.push(...pathBoolToContours(p));
  }
  return normalizeWinding(out);
}

export function unionContours(a: readonly Contour[], b: readonly Contour[]): Contour[] {
  if (a.length === 0) return normalizeWinding(b);
  if (b.length === 0) return normalizeWinding(a);
  return runBoolean([a, b], PathBooleanOperation.Union);
}

export function unionAllContours(groups: readonly (readonly Contour[])[]): Contour[] {
  const nonEmpty = groups.filter((g) => g.length > 0);
  if (nonEmpty.length === 0) return [];
  if (nonEmpty.length === 1) return removeOverlaps(nonEmpty[0]);
  return runBoolean(nonEmpty, PathBooleanOperation.Union);
}

export function subtractContours(subject: readonly Contour[], clip: readonly Contour[]): Contour[] {
  if (subject.length === 0) return [];
  if (clip.length === 0) return normalizeWinding(subject);
  return runBoolean([subject, clip], PathBooleanOperation.Difference);
}

export function intersectContours(a: readonly Contour[], b: readonly Contour[]): Contour[] {
  if (a.length === 0 || b.length === 0) return [];
  return runBoolean([a, b], PathBooleanOperation.Intersection);
}

/**
 * Remove self-overlaps and merge overlapping subpaths within a single contour list.
 */
export function removeOverlaps(contours: readonly Contour[]): Contour[] {
  if (contours.length === 0) return [];
  return runBoolean([contours], PathBooleanOperation.Union, FillRule.NonZero);
}

function toPathBoolSegment(seg: ContourSegment): PathBoolSegment {
  if (seg.type === 'L') {
    return ['L', [seg.p0.x, seg.p0.y], [seg.p1.x, seg.p1.y]];
  }
  return [
    'C',
    [seg.p0.x, seg.p0.y],
    [seg.p1.x, seg.p1.y],
    [seg.p2.x, seg.p2.y],
    [seg.p3.x, seg.p3.y],
  ];
}

function segBBox(seg: ContourSegment): [number, number, number, number] {
  if (seg.type === 'L') {
    return [
      Math.min(seg.p0.x, seg.p1.x),
      Math.min(seg.p0.y, seg.p1.y),
      Math.max(seg.p0.x, seg.p1.x),
      Math.max(seg.p0.y, seg.p1.y),
    ];
  }
  return [
    Math.min(seg.p0.x, seg.p1.x, seg.p2.x, seg.p3.x),
    Math.min(seg.p0.y, seg.p1.y, seg.p2.y, seg.p3.y),
    Math.max(seg.p0.x, seg.p1.x, seg.p2.x, seg.p3.x),
    Math.max(seg.p0.y, seg.p1.y, seg.p2.y, seg.p3.y),
  ];
}

function bboxDisjoint(a: [number, number, number, number], b: [number, number, number, number]): boolean {
  return a[2] < b[0] - 1e-4 || b[2] < a[0] - 1e-4 || a[3] < b[1] - 1e-4 || b[3] < a[1] - 1e-4;
}

export interface CleanlinessReport {
  ok: boolean;
  openContours: number[];
  selfIntersections: string[];
  overlaps: string[];
  windingErrors: number[];
}

/**
 * Inspect contours for open paths, self-intersections, cross-contour intersections,
 * overlapping outer contours, and winding violations.
 */
export function checkContourCleanliness(contours: readonly Contour[]): CleanlinessReport {
  const openContours: number[] = [];
  const selfIntersections: string[] = [];
  const overlaps: string[] = [];
  const windingErrors: number[] = [];

  interface IndexedSeg {
    contourIdx: number;
    segIdx: number;
    totalInContour: number;
    seg: ContourSegment;
    pbSeg: PathBoolSegment;
    box: [number, number, number, number];
  }

  const allSegs: IndexedSeg[] = [];
  const ENDPOINT_TOL = 1e-3;

  for (let ci = 0; ci < contours.length; ci++) {
    const c = contours[ci];
    if (!isContourClosed(c)) {
      openContours.push(ci);
    }
    const segs = contourToSegments(c);
    for (let si = 0; si < segs.length; si++) {
      const seg = segs[si];
      const pbSeg = toPathBoolSegment(seg);
      if (pbSeg[0] === 'C') {
        const selfHit = pathCubicSegmentSelfIntersection(pbSeg);
        // A handle resting on its own point is reported as t = [0, 0] or [1, 1]: a stop, not a loop.
        if (selfHit !== null && Math.abs(selfHit[1] - selfHit[0]) > ENDPOINT_TOL) {
          selfIntersections.push(`contour ${ci} segment ${si} self-intersects`);
        }
      }
      allSegs.push({
        contourIdx: ci,
        segIdx: si,
        totalInContour: segs.length,
        seg,
        pbSeg,
        box: segBBox(seg),
      });
    }
  }

  for (let i = 0; i < allSegs.length; i++) {
    const a = allSegs[i];
    for (let j = i + 1; j < allSegs.length; j++) {
      const b = allSegs[j];
      if (bboxDisjoint(a.box, b.box)) continue;

      const sameContour = a.contourIdx === b.contourIdx;
      const isAdjacent =
        sameContour &&
        (b.segIdx === a.segIdx + 1 || (a.segIdx === 0 && b.segIdx === a.totalInContour - 1));

      const hits = pathSegmentIntersection(a.pbSeg, b.pbSeg, INTERSECTION_EPS);
      for (const [ta, tb] of hits) {
        if (isAdjacent) {
          // Shared vertex between consecutive segments is normal.
          const isNextJoin = b.segIdx === a.segIdx + 1 && ta > 1 - ENDPOINT_TOL && tb < ENDPOINT_TOL;
          const isWrapJoin =
            a.segIdx === 0 && b.segIdx === a.totalInContour - 1 && ta < ENDPOINT_TOL && tb > 1 - ENDPOINT_TOL;
          if (isNextJoin || isWrapJoin) continue;
        }
        // Ignore pure endpoint-to-endpoint touch if non-overlapping; flag interior crossings.
        const aInterior = ta > ENDPOINT_TOL && ta < 1 - ENDPOINT_TOL;
        const bInterior = tb > ENDPOINT_TOL && tb < 1 - ENDPOINT_TOL;
        if (aInterior || bInterior) {
          if (sameContour) {
            selfIntersections.push(
              `contour ${a.contourIdx} segments ${a.segIdx} and ${b.segIdx} intersect`
            );
          } else {
            overlaps.push(
              `contours ${a.contourIdx} and ${b.contourIdx} intersect at segments ${a.segIdx}/${b.segIdx}`
            );
          }
          break;
        }
      }
    }
  }

  // Check nesting & winding consistency and unmerged same-sign overlaps.
  for (let i = 0; i < contours.length; i++) {
    const segs = contourToSegments(contours[i]);
    if (segs.length === 0) continue;
    const s = segs[0];
    const testPt =
      s.type === 'L'
        ? { x: (s.p0.x + s.p1.x) / 2, y: (s.p0.y + s.p1.y) / 2 }
        : {
            x: 0.125 * s.p0.x + 0.375 * s.p1.x + 0.375 * s.p2.x + 0.125 * s.p3.x,
            y: 0.125 * s.p0.y + 0.375 * s.p1.y + 0.375 * s.p2.y + 0.125 * s.p3.y,
          };
    let depth = 0;
    for (let j = 0; j < contours.length; j++) {
      if (i === j) continue;
      if (pointInContour(testPt, contours[j])) depth++;
    }
    const area = contourSignedArea(contours[i]);
    const wantCCW = depth % 2 === 0;
    if ((wantCCW && area < -0.5) || (!wantCCW && area > 0.5)) {
      windingErrors.push(i);
    }
  }

  const ok =
    openContours.length === 0 &&
    selfIntersections.length === 0 &&
    overlaps.length === 0 &&
    windingErrors.length === 0;

  return { ok, openContours, selfIntersections, overlaps, windingErrors };
}

function contoursCross(a: readonly ContourSegment[], b: readonly ContourSegment[]): boolean {
  return a.some((sa) => {
    const box = segBBox(sa);
    return b.some(
      (sb) =>
        !bboxDisjoint(box, segBBox(sb)) &&
        pathSegmentIntersection(toPathBoolSegment(sa), toPathBoolSegment(sb), INTERSECTION_EPS).length > 0
    );
  });
}

/**
 * Winding for a NonZero union. A contour inside another is its counter, whichever way it was
 * traced (`normalizeWinding`). One that crosses another is a stroke, not a counter: it keeps the
 * direction it was drawn in, read against the largest contour, so that overlapping strokes add up.
 */
function orientForUnion(contours: readonly Contour[]): Contour[] {
  const drawn = contours.filter((c) => Math.abs(contourSignedArea(c)) > 1e-4);
  const areas = drawn.map(contourSignedArea);
  const largest = areas.reduce((a, b) => (Math.abs(b) > Math.abs(a) ? b : a), 0);
  const segments = drawn.map(contourToSegments);
  const nested = normalizeWinding(drawn);
  return drawn.map((contour, i) => {
    if (!segments.some((other, j) => j !== i && contoursCross(segments[i], other))) return nested[i];
    return largest < 0 ? reverseContour(contour) : contour;
  });
}

export interface FinalizeOptions {
  glyphName?: string;
  mergeOverlaps?: boolean;
}

/**
 * Complete outline cleanup pipeline:
 * 1. Optional boolean overlap removal via path-bool
 * 2. Extrema insertion on all cubic curves
 * 3. Winding normalization (CCW outer / CW hole)
 * 4. Integer coordinate rounding
 * 5. Post-rounding cleanliness check — throws GlyphGeometryError naming the glyph if still dirty.
 */
export function finalizeContours(
  contours: readonly Contour[],
  options: FinalizeOptions = {}
): Contour[] {
  const glyphName = options.glyphName ?? '<unnamed>';
  if (contours.length === 0) return [];

  // Never silently close open input contours.
  const openInput = contours
    .map((c, i) => (isContourClosed(c) ? -1 : i))
    .filter((i) => i >= 0);
  if (openInput.length > 0) {
    throw new GlyphGeometryError(glyphName, [`open contours: ${openInput.join(', ')}`]);
  }

  // Normalize winding by nesting depth BEFORE NonZero boolean cleanup so hand-drawn
  // SVG subpaths whose counters share the outer contour's winding aren't filled solid.
  let work: Contour[] = options.mergeOverlaps ? removeOverlaps(orientForUnion(contours)) : normalizeWinding(contours);
  work = insertExtrema(work);
  work = normalizeWinding(work);
  work = roundContoursToIntegers(work);

  let report = checkContourCleanliness(work);
  if (!report.ok && options.mergeOverlaps !== false) {
    // Rounding to integers can occasionally pinch a sub-unit sliver into a crossing.
    // Run one deterministic boolean cleanup + re-round before rejecting the glyph.
    work = removeOverlaps(work);
    work = insertExtrema(work);
    work = normalizeWinding(work);
    work = roundContoursToIntegers(work);
    report = checkContourCleanliness(work);
  }

  if (!report.ok) {
    const reasons: string[] = [];
    if (report.openContours.length > 0) {
      reasons.push(`open contours: ${report.openContours.join(', ')}`);
    }
    if (report.selfIntersections.length > 0) {
      reasons.push(...report.selfIntersections.slice(0, 3));
    }
    if (report.overlaps.length > 0) {
      reasons.push(...report.overlaps.slice(0, 3));
    }
    if (report.windingErrors.length > 0) {
      reasons.push(`winding errors on contours: ${report.windingErrors.join(', ')}`);
    }
    throw new GlyphGeometryError(glyphName, reasons);
  }

  return work;
}
