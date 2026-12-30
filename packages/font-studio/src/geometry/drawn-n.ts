/**
 * @license
 * Copyright (c) 2026 Xue Studios LLC
 * SPDX-License-Identifier: Apache-2.0
 */

import type { Contour, DesignParams, FontMetrics, Point } from '../schema/types.js';
import {
  computeContoursBBox,
  contourToSegments,
  evalCubic,
  flattenContour,
  insertExtrema,
  segmentsToContour,
  slantContours,
  splitCubicAt,
  translateContours,
  type ContourSegment,
} from './contours.js';
import { makeStem } from './glyph-helpers.js';

/** Units a stem edge may move and still count as straight. */
const EDGE_TOLERANCE = 6;

/**
 * What `h` and `m` add to a hand-drawn `n`, in the coordinates of that `n`.
 * A part is null when the drawing has no place to join it.
 */
export interface DrawnNParts {
  /** The ascender of `h`, as wide as the left stem of the drawing. */
  ascender: Contour | null;
  /** The second arch of `m`: the arch of the drawing itself, moved onto its right stem. */
  secondArch: Contour | null;
}

/** Where the outline crosses a line, sorted: `y` for a horizontal line, `x` for a vertical one. */
function crossings(polys: readonly Point[][], at: number, line: 'y' | 'x'): number[] {
  const other = line === 'y' ? 'x' : 'y';
  const out: number[] = [];
  for (const poly of polys) {
    for (let i = 0; i < poly.length; i++) {
      const a = poly[i];
      const b = poly[(i + 1) % poly.length];
      if (a[line] <= at !== b[line] <= at) {
        out.push(a[other] + ((at - a[line]) / (b[line] - a[line])) * (b[other] - a[other]));
      }
    }
  }
  return out.sort((p, q) => p - q);
}

function splitAtX(seg: ContourSegment, x: number): [ContourSegment, ContourSegment] {
  if (seg.type === 'L') {
    const t = (x - seg.p0.x) / (seg.p1.x - seg.p0.x);
    const mid = { x, y: seg.p0.y + t * (seg.p1.y - seg.p0.y) };
    return [{ ...seg, p1: mid }, { ...seg, p0: mid }];
  }
  // Curves are split at their extrema first, so x only goes one way along each.
  const rising = seg.p3.x > seg.p0.x;
  let lo = 0;
  let hi = 1;
  for (let i = 0; i < 40; i++) {
    const t = (lo + hi) / 2;
    if (evalCubic(seg.p0, seg.p1, seg.p2, seg.p3, t).x < x === rising) lo = t;
    else hi = t;
  }
  return splitCubicAt(seg.p0, seg.p1, seg.p2, seg.p3, (lo + hi) / 2);
}

const endOf = (seg: ContourSegment): Point => (seg.type === 'L' ? seg.p1 : seg.p3);

/** The part of the outline to the right of `x` that hangs from its topmost stretch there: arch, right stem and foot. */
function cutArch(outline: Contour, x: number): { segs: ContourSegment[]; top: number; bottom: number } | null {
  const segs = contourToSegments(outline);
  const cuts = segs
    .map((seg, i) => ({ seg, i }))
    .filter(({ seg }) => seg.p0.x < x !== endOf(seg).x < x)
    .map(({ seg, i }) => ({ i, parts: splitAtX(seg, x) }))
    .sort((a, b) => b.parts[1].p0.y - a.parts[1].p0.y);
  if (cuts.length < 2) return null;
  // Outer contours run counter-clockwise: the outline leaves to the right below the arch and comes back above it.
  const [back, out] = cuts;
  const path: ContourSegment[] = [out.parts[1]];
  for (let i = (out.i + 1) % segs.length; i !== back.i; i = (i + 1) % segs.length) {
    if (i === out.i) return null;
    path.push(segs[i]);
  }
  path.push(back.parts[0]);
  if (path.some((seg) => endOf(seg).x < x - 1)) return null;
  return { segs: path, top: back.parts[1].p0.y, bottom: out.parts[1].p0.y };
}

/**
 * Fit the parts that `h` and `m` add to a hand-drawn `n`. Returns null when the drawing
 * does not have the build of an `n` (two straight stems from the baseline to the
 * x-height), so that no letter should be made from it.
 */
export function fitDrawnN(contours: readonly Contour[], metrics: FontMetrics, params: DesignParams): DrawnNParts | null {
  if (contours.length !== 1) return null;
  const { xHeight } = metrics;
  const [outline] = insertExtrema(slantContours(contours, -params.slant));
  const box = computeContoursBBox([outline])!;
  if (Math.abs(box.minY) > 20 || box.maxY < xHeight - 25 || box.maxY > xHeight + params.overshoot + 25) return null;

  const polys = [flattenContour(outline, 32)];
  const cuts = [0.38, 0.3, 0.46].map((r) => crossings(polys, xHeight * r, 'y'));
  const stems = cuts[0];
  if (cuts.some((c) => c.length !== 4 || c.some((x, i) => Math.abs(x - stems[i]) > EDGE_TOLERANCE))) return null;
  const [left, leftIn, , right] = stems;
  const rightWidth = stems[3] - stems[2];

  // The ascender grows from the left stem, which must reach it at full width with nothing sticking out beside it.
  let ascender: Contour | null = null;
  const joinY = xHeight - 120;
  const atJoin = crossings(polys, joinY - 5, 'y');
  const clearSide = [joinY, xHeight - 60, xHeight - 10].every((y) => (crossings(polys, y, 'y')[0] ?? left) >= left - EDGE_TOLERANCE);
  if (clearSide && atJoin.length >= 2 && Math.abs(atJoin[0] - left) <= EDGE_TOLERANCE && atJoin[1] >= leftIn - EDGE_TOLERANCE) {
    const top = Math.min(metrics.ascender - 30, metrics.capHeight + 36);
    ascender = makeStem(left, joinY, top, leftIn - left, params, { tl: true, serifScale: 0.85 });
  }

  // The second arch leaves the right stem where the shoulder of the first one is at least as high, or its cut end would show.
  let secondArch: Contour | null = null;
  const arch = cutArch(outline, leftIn + 1);
  if (arch && arch.bottom > xHeight * 0.46) {
    for (let inset = 1; inset <= rightWidth * 0.3; inset++) {
      const shoulder = crossings(polys, right - inset, 'x').at(-1);
      if (shoulder === undefined || shoulder < arch.top + 1) continue;
      const x = leftIn + 1;
      const tongue = rightWidth * 0.3;
      const start = { x: x - tongue, y: arch.bottom };
      const end = { x: x - tongue, y: arch.top };
      const closed = segmentsToContour([
        { type: 'L', p0: start, p1: { x, y: arch.bottom } },
        ...arch.segs,
        { type: 'L', p0: { x, y: arch.top }, p1: end },
      ]);
      secondArch = translateContours([closed], right - inset - x, 0)[0];
      break;
    }
  }

  const slanted = (c: Contour | null) => c && slantContours([c], params.slant)[0];
  return { ascender: slanted(ascender), secondArch: slanted(secondArch) };
}
