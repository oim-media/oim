/**
 * @license
 * Copyright (c) 2026 Xue Studios LLC
 * SPDX-License-Identifier: Apache-2.0
 */

import type { Contour, FontProject, Point } from '../schema/types.js';
import { getMissingCharacters } from '../schema/charsets.js';
import { checkContourCleanliness } from '../geometry/boolean.js';
import {
  computeContoursBBox,
  contourSignedArea,
  contourToSegments,
  evalCubic,
  flattenContour,
  scaleContours,
  translateContours,
  type ContourSegment,
} from '../geometry/contours.js';
import { LETTERS_FROM_N, measureGlyphStroke, resolveGlyphContours } from '../geometry/alphabet.js';

export type DiagnosticSeverity = 'error' | 'warning';

export type DiagnosticCode =
  | 'open-contour'
  | 'overlap'
  | 'self-intersection'
  | 'wrong-winding'
  | 'duplicate-point'
  | 'inconsistent-stroke'
  | 'thin-stroke'
  | 'join-step'
  | 'curve-kink'
  | 'tiny-fragment'
  | 'zero-width'
  | 'duplicate-codepoint'
  | 'missing-character'
  | 'misplaced-diacritic'
  | 'mark-position'
  | 'broken-stem'
  | 'metrics-clip'
  | 'not-from-drawing';

export interface FontDiagnostic {
  severity: DiagnosticSeverity;
  code: DiagnosticCode;
  glyph: string;
  message: string;
}

export interface ValidationReport {
  ok: boolean;
  errors: FontDiagnostic[];
  warnings: FontDiagnostic[];
}

function hasDuplicateConsecutivePoints(contour: Contour): boolean {
  let curX: number | null = null;
  let curY: number | null = null;
  for (const cmd of contour.commands) {
    if (cmd.type === 'M') {
      curX = cmd.x;
      curY = cmd.y;
    } else if (cmd.type === 'L') {
      if (curX !== null && curY !== null && Math.hypot(cmd.x - curX, cmd.y - curY) < 1e-6) {
        return true;
      }
      curX = cmd.x;
      curY = cmd.y;
    } else if (cmd.type === 'C') {
      if (
        curX !== null &&
        curY !== null &&
        Math.hypot(cmd.x - curX, cmd.y - curY) < 1e-6 &&
        Math.hypot(cmd.cp1x - curX, cmd.cp1y - curY) < 1e-6 &&
        Math.hypot(cmd.cp2x - curX, cmd.cp2y - curY) < 1e-6
      ) {
        return true;
      }
      curX = cmd.x;
      curY = cmd.y;
    }
  }
  return false;
}

function segLength(seg: ContourSegment): number {
  if (seg.type === 'L') {
    return Math.hypot(seg.p1.x - seg.p0.x, seg.p1.y - seg.p0.y);
  }
  let len = 0;
  let prev = seg.p0;
  const steps = 8;
  for (let i = 1; i <= steps; i++) {
    const p = evalCubic(seg.p0, seg.p1, seg.p2, seg.p3, i / steps);
    len += Math.hypot(p.x - prev.x, p.y - prev.y);
    prev = p;
  }
  return len;
}

function unitVec(dx: number, dy: number): Point | null {
  const len = Math.hypot(dx, dy);
  if (len < 1e-6) return null;
  return { x: dx / len, y: dy / len };
}

function segStartTangent(seg: ContourSegment): Point | null {
  if (seg.type === 'L') {
    return unitVec(seg.p1.x - seg.p0.x, seg.p1.y - seg.p0.y);
  }
  const d1 = unitVec(seg.p1.x - seg.p0.x, seg.p1.y - seg.p0.y);
  if (d1) return d1;
  const d2 = unitVec(seg.p2.x - seg.p0.x, seg.p2.y - seg.p0.y);
  if (d2) return d2;
  return unitVec(seg.p3.x - seg.p0.x, seg.p3.y - seg.p0.y);
}

function segEndTangent(seg: ContourSegment): Point | null {
  if (seg.type === 'L') {
    return unitVec(seg.p1.x - seg.p0.x, seg.p1.y - seg.p0.y);
  }
  const d1 = unitVec(seg.p3.x - seg.p2.x, seg.p3.y - seg.p2.y);
  if (d1) return d1;
  const d2 = unitVec(seg.p3.x - seg.p1.x, seg.p3.y - seg.p1.y);
  if (d2) return d2;
  return unitVec(seg.p3.x - seg.p0.x, seg.p3.y - seg.p0.y);
}

/** Signed turn angle in degrees (-180..180], positive = CCW left turn, negative = CW right turn. */
function signedTurnDeg(a: Point, b: Point): number {
  const cross = a.x * b.y - a.y * b.x;
  const dot = Math.max(-1, Math.min(1, a.x * b.x + a.y * b.y));
  return (Math.atan2(cross, dot) * 180) / Math.PI;
}

interface PolyEdge {
  contourIdx: number;
  p0: Point;
  p1: Point;
  nx: number; // Interior normal (left of travel for CCW outer / CW hole)
  ny: number;
  arcMid: number;
}

/**
 * Inspect local geometry defects across the ENTIRE outline of a glyph:
 * 1. `tiny-fragment`: debris contours or pinhole slivers
 * 2. `thin-stroke`: local minimum stroke thickness collapse or pinched figure-8 vertices
 * 3. `join-step`: micro-segments next to corners, hairpin spikes, and stair-step notches
 * 4. `curve-kink`: unexpected tangent discontinuities between consecutive cubic curves
 */
export function inspectOutlineQuality(
  contours: readonly Contour[],
  minStrokeThreshold: number
): Array<{ code: 'thin-stroke' | 'join-step' | 'curve-kink' | 'tiny-fragment'; message: string }> {
  const findings: Array<{
    code: 'thin-stroke' | 'join-step' | 'curve-kink' | 'tiny-fragment';
    message: string;
  }> = [];

  // --- 1. Tiny fragments and pinhole slivers ---
  for (let ci = 0; ci < contours.length; ci++) {
    const area = Math.abs(contourSignedArea(contours[ci]));
    const box = computeContoursBBox([contours[ci]]);
    if (!box) continue;
    const minDim = Math.min(box.width, box.height);
    const maxDim = Math.max(box.width, box.height);
    if (area < 400 || maxDim < 22 || minDim < 12) {
      findings.push({
        code: 'tiny-fragment',
        message: `Contour ${ci} is a tiny fragment/pinhole (area=${Math.round(area)}, ${Math.round(box.width)}x${Math.round(box.height)}u)`,
      });
    }
  }

  // --- 2. Join steps, micro-segments, hairpin spikes, and curve kinks ---
  let foundJoinStep = false;
  let foundCurveKink = false;

  for (let ci = 0; ci < contours.length; ci++) {
    const segs = contourToSegments(contours[ci]);
    const n = segs.length;
    if (n < 2) continue;

    // Detect repeated vertex on the same contour (figure-8 pinch where local thickness = 0).
    for (let i = 0; i < n; i++) {
      for (let j = i + 2; j < n; j++) {
        if (i === 0 && j === n - 1) continue;
        if (Math.hypot(segs[i].p0.x - segs[j].p0.x, segs[i].p0.y - segs[j].p0.y) <= 1.5) {
          findings.push({
            code: 'thin-stroke',
            message: `Contour ${ci} pinches to zero thickness at (${Math.round(segs[i].p0.x)}, ${Math.round(segs[i].p0.y)})`,
          });
        }
      }
    }

    const lengths = segs.map(segLength);
    const startTans = segs.map(segStartTangent);
    const endTans = segs.map(segEndTangent);

    for (let i = 0; i < n; i++) {
      const prevIdx = (i - 1 + n) % n;
      const nextIdx = (i + 1) % n;
      const seg = segs[i];
      const prev = segs[prevIdx];
      const len = lengths[i];

      const tIn = endTans[prevIdx];
      const tCurStart = startTans[i];
      const tCurEnd = endTans[i];
      const tOut = startTans[nextIdx];

      const enterTurn = tIn && tCurStart ? signedTurnDeg(tIn, tCurStart) : 0;
      const exitTurn = tCurEnd && tOut ? signedTurnDeg(tCurEnd, tOut) : 0;

      // (a) Unexpected tangent kink between two consecutive curves that should flow smoothly
      if (!foundCurveKink && prev.type === 'C' && seg.type === 'C') {
        const absTurn = Math.abs(enterTurn);
        if (absTurn > 14 && absTurn < 68 && lengths[prevIdx] > 8 && len > 8) {
          foundCurveKink = true;
          findings.push({
            code: 'curve-kink',
            message: `Unexpected ${Math.round(absTurn)}° curve kink on contour ${ci} at (${Math.round(seg.p0.x)}, ${Math.round(seg.p0.y)})`,
          });
        }
      }

      if (!foundJoinStep) {
        // (b) Micro-segment adjacent to a corner
        if (len < 10 && (Math.abs(enterTurn) > 22 || Math.abs(exitTurn) > 22)) {
          foundJoinStep = true;
          findings.push({
            code: 'join-step',
            message: `Micro-segment (${len.toFixed(1)}u) at join on contour ${ci} near (${Math.round(seg.p0.x)}, ${Math.round(seg.p0.y)})`,
          });
        }
        // (c) Hairpin / backward spike reversal
        else if (
          (Math.abs(enterTurn) > 135 && (len < 42 || lengths[prevIdx] < 42)) ||
          (Math.abs(exitTurn) > 135 && (len < 42 || lengths[nextIdx] < 42))
        ) {
          foundJoinStep = true;
          findings.push({
            code: 'join-step',
            message: `Hairpin spike near (${Math.round(seg.p0.x)}, ${Math.round(seg.p0.y)}) on contour ${ci}`,
          });
        }
        // (d) Zigzag stair-step notch: short segment between two opposite-sign sharp turns
        else if (
          len <= 32 &&
          Math.abs(enterTurn) >= 52 &&
          Math.abs(exitTurn) >= 52 &&
          Math.sign(enterTurn) !== Math.sign(exitTurn)
        ) {
          foundJoinStep = true;
          findings.push({
            code: 'join-step',
            message: `Stair-step notch (${Math.round(len)}u) between ${Math.round(enterTurn)}° and ${Math.round(exitTurn)}° turns at (${Math.round(seg.p0.x)}, ${Math.round(seg.p0.y)})`,
          });
        }
      }
    }
  }

  // --- 3. Local minimum stroke thickness across the ENTIRE outline ---
  if (!findings.some((f) => f.code === 'thin-stroke')) {
    const edges: PolyEdge[] = [];
    const contourArcTotal: number[] = [];

    for (let ci = 0; ci < contours.length; ci++) {
      const segs = contourToSegments(contours[ci]);
      let arc = 0;
      for (const seg of segs) {
        const pts: Point[] = [];
        if (seg.type === 'L') {
          const l = Math.hypot(seg.p1.x - seg.p0.x, seg.p1.y - seg.p0.y);
          const steps = Math.max(1, Math.ceil(l / 18));
          for (let k = 0; k <= steps; k++) {
            const t = k / steps;
            pts.push({
              x: seg.p0.x + (seg.p1.x - seg.p0.x) * t,
              y: seg.p0.y + (seg.p1.y - seg.p0.y) * t,
            });
          }
        } else {
          const l = segLength(seg);
          const steps = Math.max(4, Math.ceil(l / 14));
          for (let k = 0; k <= steps; k++) {
            pts.push(evalCubic(seg.p0, seg.p1, seg.p2, seg.p3, k / steps));
          }
        }

        for (let k = 0; k < pts.length - 1; k++) {
          const p0 = pts[k];
          const p1 = pts[k + 1];
          const el = Math.hypot(p1.x - p0.x, p1.y - p0.y);
          if (el < 0.5) continue;
          const tx = (p1.x - p0.x) / el;
          const ty = (p1.y - p0.y) / el;
          edges.push({
            contourIdx: ci,
            p0,
            p1,
            nx: -ty,
            ny: tx,
            arcMid: arc + el * 0.5,
          });
          arc += el;
        }
      }
      contourArcTotal[ci] = arc;
    }

    let worstDist = Infinity;
    let worstPt: Point | null = null;

    for (let i = 0; i < edges.length; i++) {
      const e = edges[i];
      const mx = (e.p0.x + e.p1.x) * 0.5;
      const my = (e.p0.y + e.p1.y) * 0.5;
      const totalArc = contourArcTotal[e.contourIdx] || 1;

      let bestRay = Infinity;
      for (let j = 0; j < edges.length; j++) {
        if (i === j) continue;
        const o = edges[j];

        // Skip nearby edges along the same contour so pointed vertices (V/A/teardrop tips) aren't flagged.
        if (o.contourIdx === e.contourIdx) {
          const rawDiff = Math.abs(o.arcMid - e.arcMid);
          const circDiff = Math.min(rawDiff, totalArc - rawDiff);
          if (circDiff < 48) continue;
        }

        // Only consider genuinely opposing walls (opposite inward normal).
        const normDot = e.nx * o.nx + e.ny * o.ny;
        if (normDot > -0.35) continue;

        // Ray-segment intersection: (mx, my) + d * (nx, ny) = o.p0 + u * (o.p1 - o.p0)
        const sx = o.p1.x - o.p0.x;
        const sy = o.p1.y - o.p0.y;
        const denom = e.nx * sy - e.ny * sx;
        if (Math.abs(denom) < 1e-6) continue;
        const rx = o.p0.x - mx;
        const ry = o.p0.y - my;
        const d = (rx * sy - ry * sx) / denom;
        const u = (rx * e.ny - ry * e.nx) / denom;
        if (d > 0.2 && d < bestRay && u >= -1e-4 && u <= 1 + 1e-4) {
          bestRay = d;
        }
      }

      if (bestRay < worstDist) {
        worstDist = bestRay;
        worstPt = { x: mx, y: my };
      }

      // Also check inward vertex-to-opposite-edge proximity (catches sharp hourglass pinches
      // where the narrowest point is right at a vertex rather than an edge midpoint).
      for (let j = 0; j < edges.length; j++) {
        if (i === j) continue;
        const o = edges[j];
        if (o.contourIdx === e.contourIdx) {
          const rawDiff = Math.abs(o.arcMid - e.arcMid);
          const circDiff = Math.min(rawDiff, totalArc - rawDiff);
          // Require generous perimeter separation so legitimate acute end-cap corners (K, X, acute, <) aren't flagged.
          if (circDiff < 95) continue;
        }
        const normDot = e.nx * o.nx + e.ny * o.ny;
        if (normDot > -0.65) continue;
        // Project e.p0 onto segment o.p0..o.p1
        const sx = o.p1.x - o.p0.x;
        const sy = o.p1.y - o.p0.y;
        const slen2 = sx * sx + sy * sy;
        if (slen2 < 1e-6) continue;
        const t = Math.max(0, Math.min(1, ((e.p0.x - o.p0.x) * sx + (e.p0.y - o.p0.y) * sy) / slen2));
        const qx = o.p0.x + t * sx;
        const qy = o.p0.y + t * sy;
        const vx = qx - e.p0.x;
        const vy = qy - e.p0.y;
        const dist = Math.hypot(vx, vy);
        // Must lie strictly on the interior side of BOTH edges (i.e. across solid stroke material, not outside air!).
        if (
          dist > 0.2 &&
          dist < worstDist &&
          vx * e.nx + vy * e.ny > dist * 0.45 &&
          -(vx * o.nx + vy * o.ny) > dist * 0.45
        ) {
          worstDist = dist;
          worstPt = e.p0;
        }
      }
    }

    if (worstPt && worstDist < minStrokeThreshold) {
      findings.push({
        code: 'thin-stroke',
        message: `Local stroke thickness drops to ${worstDist.toFixed(1)}u (< ${Math.round(minStrokeThreshold)}u) near (${Math.round(worstPt.x)}, ${Math.round(worstPt.y)})`,
      });
    }
  }

  return findings;
}

const HELPER_MARK_GLYPHS = new Set([
  'acute',
  'grave',
  'asciitilde',
  'dieresis',
  'asciicircum',
  'cedilla',
  'ring',
  'dotaccent',
  'hstem',
  'nArch',
]);

/**
 * Validate a FontProject for structural, typographic, local outline quality,
 * metric, and charset issues. Reports structured errors and warnings with glyph name and reason.
 */
export function validateFont(project: FontProject): ValidationReport {
  const errors: FontDiagnostic[] = [];
  const warnings: FontDiagnostic[] = [];

  const add = (severity: DiagnosticSeverity, code: DiagnosticCode, glyph: string, message: string) => {
    const diag: FontDiagnostic = { severity, code, glyph, message };
    if (severity === 'error') errors.push(diag);
    else warnings.push(diag);
  };

  // 1. Missing characters & .notdef check
  const missingReport = getMissingCharacters(project, project.charset);
  if (missingReport.missingNotdef) {
    add('error', 'missing-character', '.notdef', 'Required ".notdef" glyph is missing');
  }
  for (const entry of missingReport.missing) {
    add(
      'error',
      'missing-character',
      entry.glyphName,
      `Missing character "${entry.char}" (U+${entry.codepoint.toString(16).toUpperCase().padStart(4, '0')}) for charset "${project.charset}"`
    );
  }

  // 2. Duplicate codepoints across glyphs
  const codepointOwners = new Map<number, string>();
  for (const glyph of Object.values(project.glyphs)) {
    for (const cp of glyph.codepoints) {
      const prev = codepointOwners.get(cp);
      if (prev && prev !== glyph.name) {
        add(
          'error',
          'duplicate-codepoint',
          glyph.name,
          `Codepoint U+${cp.toString(16).toUpperCase().padStart(4, '0')} is already assigned to "${prev}"`
        );
      } else {
        codepointOwners.set(cp, glyph.name);
      }
    }
  }

  const minLocalStroke = Math.max(10, Math.min(18, project.params.horizontalStem * 0.28));

  // 3. Per-glyph geometry, local quality, width, duplicate points, metrics clipping, and diacritic placement
  for (const glyph of Object.values(project.glyphs)) {
    if (glyph.advanceWidth <= 0 && (glyph.codepoints.length > 0 || !HELPER_MARK_GLYPHS.has(glyph.name))) {
      add('error', 'zero-width', glyph.name, `Glyph has non-positive advanceWidth (${glyph.advanceWidth})`);
    }

    for (let ci = 0; ci < glyph.contours.length; ci++) {
      if (hasDuplicateConsecutivePoints(glyph.contours[ci])) {
        add('warning', 'duplicate-point', glyph.name, `Contour ${ci} contains duplicate consecutive points`);
      }
    }

    let resolved: Contour[];
    try {
      resolved = resolveGlyphContours(project, glyph.name);
    } catch (err) {
      add(
        'error',
        'self-intersection',
        glyph.name,
        err instanceof Error ? err.message : String(err)
      );
      continue;
    }

    if (resolved.length > 0) {
      const clean = checkContourCleanliness(resolved);
      if (clean.openContours.length > 0) {
        add('error', 'open-contour', glyph.name, `Open contour(s): ${clean.openContours.join(', ')}`);
      }
      for (const si of clean.selfIntersections) {
        add('error', 'self-intersection', glyph.name, si);
      }
      for (const ov of clean.overlaps) {
        add('error', 'overlap', glyph.name, ov);
      }
      if (clean.windingErrors.length > 0) {
        add(
          'error',
          'wrong-winding',
          glyph.name,
          `Incorrect contour winding direction on contour(s): ${clean.windingErrors.join(', ')}`
        );
      }

      // Local outline quality checks (skip helper marks whose dimensions may be intentionally small)
      if (!HELPER_MARK_GLYPHS.has(glyph.name) && glyph.name !== '.notdef') {
        const qualityFindings = inspectOutlineQuality(resolved, minLocalStroke);
        for (const f of qualityFindings) {
          add('warning', f.code, glyph.name, f.message);
        }
      }

      const box = computeContoursBBox(resolved);
      if (box) {
        if (box.maxY > project.metrics.ascender) {
          add(
            'warning',
            'metrics-clip',
            glyph.name,
            `Glyph top (${Math.round(box.maxY)}) exceeds ascender (${project.metrics.ascender})`
          );
        }
        if (box.minY < project.metrics.descender) {
          add(
            'warning',
            'metrics-clip',
            glyph.name,
            `Glyph bottom (${Math.round(box.minY)}) drops below descender (${project.metrics.descender})`
          );
        }

        // Standalone vertical position check for spacing marks/symbols (^ ~ ´ ¨ ` ¯)
        if (glyph.codepoints.length > 0) {
          const { capHeight, xHeight } = project.metrics;
          if (glyph.name === 'asciicircum' && box.minY < xHeight * 0.55) {
            add(
              'warning',
              'mark-position',
              glyph.name,
              `Standalone "^" sits too low (minY=${Math.round(box.minY)}, expected >= ${Math.round(xHeight * 0.55)})`
            );
          } else if (glyph.name === 'asciitilde') {
            const cy = (box.minY + box.maxY) / 2;
            if (cy < capHeight * 0.28 || cy > capHeight * 0.65) {
              add(
                'warning',
                'mark-position',
                glyph.name,
                `Standalone "~" is not vertically centered at mid-height (cy=${Math.round(cy)})`
              );
            }
          } else if (
            glyph.name === 'acute' ||
            glyph.name === 'grave' ||
            glyph.name === 'dieresis' ||
            glyph.name === 'macron'
          ) {
            if (box.minY < xHeight * 0.85) {
              add(
                'warning',
                'mark-position',
                glyph.name,
                `Standalone mark "${glyph.name}" sits too low (minY=${Math.round(box.minY)}, expected >= ${Math.round(xHeight * 0.85)})`
              );
            }
          }
        }

        // Continuous unbroken vertical stem check for thorn (þ): must span descender to ascender with no gap.
        if (glyph.name === 'thorn') {
          const { descender, xHeight, ascender } = project.metrics;
          const yLow = Math.round(descender * 0.55);
          const yHigh = Math.round(xHeight + (ascender - xHeight) * 0.45);
          if (box.minY > yLow || box.maxY < yHigh) {
            add(
              'error',
              'broken-stem',
              glyph.name,
              `Thorn stem does not span descender to ascender (minY=${Math.round(box.minY)}, maxY=${Math.round(box.maxY)})`
            );
          } else {
            const polys = resolved.map((c) => flattenContour(c, 12));
            let gapY: number | null = null;
            const steps = 28;
            for (let k = 0; k <= steps; k++) {
              const y = yLow + ((yHigh - yLow) * k) / steps;
              let hits = 0;
              for (const poly of polys) {
                for (let i = 0; i < poly.length; i++) {
                  const p0 = poly[i];
                  const p1 = poly[(i + 1) % poly.length];
                  if ((p0.y <= y && p1.y > y) || (p1.y <= y && p0.y > y)) {
                    hits++;
                  }
                }
              }
              if (hits < 2) {
                gapY = Math.round(y);
                break;
              }
            }
            if (gapY !== null) {
              add(
                'error',
                'broken-stem',
                glyph.name,
                `Thorn stem is disconnected/broken near y=${gapY}`
              );
            }
          }
        }
      }
    }

    // Misplaced diacritic check on 2-component base+mark glyphs
    if (glyph.components && glyph.components.length === 2) {
      const baseComp = glyph.components[0];
      const markComp = glyph.components[1];
      const anchorRef = markComp.anchor;
      const baseGlyph = project.glyphs[baseComp.glyph];
      const markGlyph = project.glyphs[markComp.glyph];
      if (anchorRef && (anchorRef.base === 'top' || anchorRef.base === 'bottom') && baseGlyph && markGlyph) {
        const baseContours = translateContours(
          scaleContours(
            resolveGlyphContours(project, baseComp.glyph),
            baseComp.scaleX ?? 1,
            baseComp.scaleY ?? 1
          ),
          baseComp.dx ?? 0,
          baseComp.dy ?? 0
        );
        const bAnchor = baseGlyph.anchors?.find((a) => a.name === anchorRef.base);
        const mAnchor = markGlyph.anchors?.find((a) => a.name === anchorRef.mark);
        const sx = markComp.scaleX ?? 1;
        const sy = markComp.scaleY ?? 1;
        let dx = markComp.dx ?? 0;
        let dy = markComp.dy ?? 0;
        if (bAnchor && mAnchor) {
          dx += (baseComp.dx ?? 0) + bAnchor.x - mAnchor.x * sx;
          dy += (baseComp.dy ?? 0) + bAnchor.y - mAnchor.y * sy;
        }
        const markContours = translateContours(
          scaleContours(resolveGlyphContours(project, markComp.glyph), sx, sy),
          dx,
          dy
        );

        const baseBox = computeContoursBBox(baseContours);
        const markBox = computeContoursBBox(markContours);
        if (baseBox && markBox) {
          const isTop = anchorRef.base === 'top';
          const isBottom = anchorRef.base === 'bottom';
          if (isTop) {
            const vGap = markBox.minY - baseBox.maxY;
            if (vGap < 10) {
              add(
                'warning',
                'misplaced-diacritic',
                glyph.name,
                `Top diacritic "${markComp.glyph}" collides with or sits too close to base (${Math.round(vGap)}u gap)`
              );
            } else if (vGap > 180) {
              add(
                'warning',
                'misplaced-diacritic',
                glyph.name,
                `Top diacritic "${markComp.glyph}" floats too high above base (${Math.round(vGap)}u gap)`
              );
            }
          } else if (isBottom) {
            const vGap = baseBox.minY - markBox.maxY;
            if (vGap > 120) {
              add(
                'warning',
                'misplaced-diacritic',
                glyph.name,
                `Bottom diacritic "${markComp.glyph}" sits too far below base (${Math.round(vGap)}u gap)`
              );
            }
          }
          const baseCx = (baseBox.minX + baseBox.maxX) / 2;
          const markCx = (markBox.minX + markBox.maxX) / 2;
          if (Math.abs(markCx - baseCx) > Math.max(120, baseBox.width * 0.35)) {
            add(
              'warning',
              'misplaced-diacritic',
              glyph.name,
              `Diacritic "${markComp.glyph}" is horizontally off-center by ${Math.round(markCx - baseCx)}u`
            );
          }
        }
      }
    }
  }

  // 4. Cross-letter stroke consistency check on reference vertical stems
  const capSamples: Array<{ name: string; width: number }> = [];
  for (const name of ['H', 'I', 'L', 'T', 'E', 'F']) {
    if (!project.glyphs[name]) continue;
    try {
      const m = measureGlyphStroke(project, name, { yRatio: 0.25 });
      if (m.horizontalCutWidth !== null) {
        capSamples.push({ name, width: m.horizontalCutWidth });
      }
    } catch {
      // Already reported above
    }
  }
  if (capSamples.length >= 3) {
    const sorted = [...capSamples].map((s) => s.width).sort((a, b) => a - b);
    const median = sorted[Math.floor(sorted.length / 2)];
    for (const s of capSamples) {
      const rel = Math.abs(s.width - median) / Math.max(1, median);
      if (rel > 0.32) {
        add(
          'warning',
          'inconsistent-stroke',
          s.name,
          `Measured stem width (${s.width}u) deviates ${Math.round(rel * 100)}% from capital median (${median}u)`
        );
      }
    }
  }

  // 5. Letters that a hand-drawn `n` could not give (see refreshLettersFromN)
  if (project.glyphs.n?.handEdited) {
    for (const name of LETTERS_FROM_N) {
      const glyph = project.glyphs[name];
      if (!glyph || glyph.handEdited || glyph.components?.some((c) => c.glyph === 'n')) continue;
      add('warning', 'not-from-drawing', name, `The drawn "n" cannot be joined into "${name}", so "${name}" keeps its generated shape. Draw "${name}" too, or change "n"`);
    }
  }

  return {
    ok: errors.length === 0,
    errors,
    warnings,
  };
}
