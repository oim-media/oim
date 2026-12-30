/**
 * @license
 * Copyright (c) 2026 Xue Studios LLC
 * SPDX-License-Identifier: Apache-2.0
 */

import type { FontProject, KerningClass, KerningClassPair, KerningPair, Point } from '../schema/types.js';
import { resolveGlyphContours } from '../geometry/alphabet.js';
import { computeContoursBBox, flattenContour } from '../geometry/contours.js';
import { computeEdgeProfile, type EdgeProfile } from './metrics.js';

const KERN_BANDS = 36;
const MIN_SAFE_CLEARANCE = 26;

function pointToSegmentDistSq(px: number, py: number, ax: number, ay: number, bx: number, by: number): number {
  const dx = bx - ax;
  const dy = by - ay;
  const lenSq = dx * dx + dy * dy;
  if (lenSq < 1e-9) return (px - ax) * (px - ax) + (py - ay) * (py - ay);
  const t = Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / lenSq));
  const cx = ax + t * dx;
  const cy = ay + t * dy;
  return (px - cx) * (px - cx) + (py - cy) * (py - cy);
}

function segmentsIntersect(
  ax: number,
  ay: number,
  bx: number,
  by: number,
  cx: number,
  cy: number,
  dx: number,
  dy: number
): boolean {
  const cross = (ux: number, uy: number, vx: number, vy: number) => ux * vy - uy * vx;
  const d1 = cross(dx - cx, dy - cy, ax - cx, ay - cy);
  const d2 = cross(dx - cx, dy - cy, bx - cx, by - cy);
  const d3 = cross(bx - ax, by - ay, cx - ax, cy - ay);
  const d4 = cross(bx - ax, by - ay, dx - ax, dy - ay);
  if (((d1 > 0 && d2 < 0) || (d1 < 0 && d2 > 0)) && ((d3 > 0 && d4 < 0) || (d3 < 0 && d4 > 0))) {
    return true;
  }
  return false;
}

function pointInPolygon(px: number, py: number, poly: readonly Point[]): boolean {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const xi = poly[i].x;
    const yi = poly[i].y;
    const xj = poly[j].x;
    const yj = poly[j].y;
    if ((yi > py) !== (yj > py) && px < ((xj - xi) * (py - yi)) / (yj - yi) + xi) {
      inside = !inside;
    }
  }
  return inside;
}

/**
 * Exact 2D Euclidean distance between two glyphs (left at origin, right shifted by xOffset).
 * Returns 0 if their outlines intersect or overlap; otherwise returns exact minimum distance
 * between their flattened polygon boundaries.
 */
export function computeExactPairDistance(
  leftPolys: readonly (readonly Point[])[],
  rightPolys: readonly (readonly Point[])[],
  xOffset: number
): number {
  let minSq = Infinity;

  // Quick point-in-polygon overlap test on one vertex per contour
  for (const rp of rightPolys) {
    if (rp.length === 0) continue;
    const px = rp[0].x + xOffset;
    const py = rp[0].y;
    let odd = false;
    for (const lp of leftPolys) {
      if (pointInPolygon(px, py, lp)) odd = !odd;
    }
    if (odd) return 0;
  }
  for (const lp of leftPolys) {
    if (lp.length === 0) continue;
    const px = lp[0].x - xOffset;
    const py = lp[0].y;
    let odd = false;
    for (const rp of rightPolys) {
      if (pointInPolygon(px, py, rp)) odd = !odd;
    }
    if (odd) return 0;
  }

  for (const lp of leftPolys) {
    const ln = lp.length;
    if (ln < 2) continue;
    for (let i = 0; i < ln; i++) {
      const a0 = lp[i];
      const a1 = lp[(i + 1) % ln];
      const aMinX = Math.min(a0.x, a1.x);
      const aMaxX = Math.max(a0.x, a1.x);
      const aMinY = Math.min(a0.y, a1.y);
      const aMaxY = Math.max(a0.y, a1.y);

      for (const rp of rightPolys) {
        const rn = rp.length;
        if (rn < 2) continue;
        for (let j = 0; j < rn; j++) {
          const b0x = rp[j].x + xOffset;
          const b0y = rp[j].y;
          const b1x = rp[(j + 1) % rn].x + xOffset;
          const b1y = rp[(j + 1) % rn].y;

          const curMin = Math.sqrt(minSq);
          if (Math.min(b0x, b1x) - aMaxX > curMin) continue;
          if (aMinX - Math.max(b0x, b1x) > curMin) continue;
          if (Math.min(b0y, b1y) - aMaxY > curMin) continue;
          if (aMinY - Math.max(b0y, b1y) > curMin) continue;

          if (segmentsIntersect(a0.x, a0.y, a1.x, a1.y, b0x, b0y, b1x, b1y)) {
            return 0;
          }
          const d1 = pointToSegmentDistSq(a0.x, a0.y, b0x, b0y, b1x, b1y);
          const d2 = pointToSegmentDistSq(a1.x, a1.y, b0x, b0y, b1x, b1y);
          const d3 = pointToSegmentDistSq(b0x, b0y, a0.x, a0.y, a1.x, a1.y);
          const d4 = pointToSegmentDistSq(b1x, b1y, a0.x, a0.y, a1.x, a1.y);
          const d = Math.min(d1, d2, d3, d4);
          if (d < minSq) {
            minSq = d;
            if (minSq < 1e-6) return 0;
          }
        }
      }
    }
  }
  return Number.isFinite(minSq) ? Math.sqrt(minSq) : Infinity;
}

interface ClassSpec {
  name: string;
  members: string[];
  representative: string;
}

const LEFT_CLASS_SPECS: ClassSpec[] = [
  { name: 'L_A', members: ['A', 'Agrave', 'Aacute', 'Acircumflex', 'Atilde', 'Adieresis', 'Aring'], representative: 'A' },
  { name: 'L_O', members: ['O', 'Ograve', 'Oacute', 'Ocircumflex', 'Otilde', 'Odieresis', 'D', 'Q'], representative: 'O' },
  { name: 'L_T', members: ['T'], representative: 'T' },
  { name: 'L_V', members: ['V'], representative: 'V' },
  { name: 'L_W', members: ['W'], representative: 'W' },
  { name: 'L_Y', members: ['Y', 'Yacute'], representative: 'Y' },
  { name: 'L_P', members: ['P'], representative: 'P' },
  { name: 'L_F', members: ['F'], representative: 'F' },
  { name: 'L_L', members: ['L'], representative: 'L' },
  { name: 'L_K', members: ['K'], representative: 'K' },
  { name: 'L_r', members: ['r'], representative: 'r' },
  { name: 'L_v', members: ['v'], representative: 'v' },
  { name: 'L_w', members: ['w'], representative: 'w' },
  { name: 'L_y', members: ['y', 'yacute', 'ydieresis'], representative: 'y' },
  { name: 'L_o', members: ['o', 'ograve', 'oacute', 'ocircumflex', 'otilde', 'odieresis', 'b', 'p'], representative: 'o' },
];

const RIGHT_CLASS_SPECS: ClassSpec[] = [
  { name: 'R_A', members: ['A', 'Agrave', 'Aacute', 'Acircumflex', 'Atilde', 'Adieresis', 'Aring'], representative: 'A' },
  { name: 'R_O', members: ['O', 'Ograve', 'Oacute', 'Ocircumflex', 'Otilde', 'Odieresis', 'C', 'G', 'Q'], representative: 'O' },
  { name: 'R_T', members: ['T'], representative: 'T' },
  { name: 'R_V', members: ['V'], representative: 'V' },
  { name: 'R_W', members: ['W'], representative: 'W' },
  { name: 'R_Y', members: ['Y', 'Yacute'], representative: 'Y' },
  { name: 'R_a', members: ['a', 'agrave', 'aacute', 'acircumflex', 'atilde', 'adieresis', 'aring'], representative: 'a' },
  {
    name: 'R_o',
    members: ['o', 'ograve', 'oacute', 'ocircumflex', 'otilde', 'odieresis', 'c', 'd', 'e', 'egrave', 'eacute', 'ecircumflex', 'edieresis', 'g', 'q'],
    representative: 'o',
  },
  { name: 'R_u', members: ['u', 'ugrave', 'uacute', 'ucircumflex', 'udieresis', 'r', 'n', 'ntilde', 'm'], representative: 'u' },
  { name: 'R_v', members: ['v', 'w', 'y', 'yacute', 'ydieresis'], representative: 'v' },
  { name: 'R_punct', members: ['period', 'comma'], representative: 'period' },
];

// Class-level kerning rules (GPOS PairPos Format 2)
const CLASS_PAIR_WEIGHTS: Array<[string, string, number]> = [
  ['L_A', 'R_T', 0.85],
  ['L_A', 'R_V', 0.9],
  ['L_A', 'R_W', 0.8],
  ['L_A', 'R_Y', 0.92],
  ['L_A', 'R_O', 0.45],
  ['L_A', 'R_v', 0.55],
  ['L_T', 'R_A', 0.85],
  ['L_T', 'R_O', 0.48],
  ['L_T', 'R_a', 0.82],
  ['L_T', 'R_o', 0.88],
  ['L_T', 'R_u', 0.72],
  ['L_T', 'R_v', 0.65],
  ['L_T', 'R_punct', 0.9],
  ['L_V', 'R_A', 0.9],
  ['L_V', 'R_O', 0.52],
  ['L_V', 'R_a', 0.85],
  ['L_V', 'R_o', 0.88],
  ['L_V', 'R_u', 0.72],
  ['L_V', 'R_punct', 0.95],
  ['L_W', 'R_A', 0.8],
  ['L_W', 'R_a', 0.76],
  ['L_W', 'R_o', 0.8],
  ['L_W', 'R_punct', 0.88],
  ['L_Y', 'R_A', 0.92],
  ['L_Y', 'R_O', 0.52],
  ['L_Y', 'R_a', 0.88],
  ['L_Y', 'R_o', 0.92],
  ['L_Y', 'R_u', 0.78],
  ['L_Y', 'R_punct', 0.98],
  ['L_P', 'R_A', 0.85],
  ['L_P', 'R_a', 0.55],
  ['L_P', 'R_o', 0.58],
  ['L_P', 'R_punct', 1.05],
  ['L_F', 'R_A', 0.88],
  ['L_F', 'R_a', 0.68],
  ['L_F', 'R_o', 0.72],
  ['L_F', 'R_punct', 0.95],
  ['L_L', 'R_T', 0.9],
  ['L_L', 'R_V', 0.9],
  ['L_L', 'R_W', 0.82],
  ['L_L', 'R_Y', 0.95],
  ['L_L', 'R_v', 0.68],
  ['L_K', 'R_O', 0.52],
  ['L_K', 'R_o', 0.58],
  ['L_K', 'R_u', 0.52],
  ['L_O', 'R_A', 0.45],
  ['L_O', 'R_T', 0.45],
  ['L_O', 'R_V', 0.52],
  ['L_O', 'R_Y', 0.55],
  ['L_r', 'R_a', 0.42],
  ['L_r', 'R_o', 0.4],
  ['L_r', 'R_punct', 0.88],
  ['L_v', 'R_a', 0.5],
  ['L_v', 'R_o', 0.48],
  ['L_v', 'R_punct', 0.85],
  ['L_w', 'R_a', 0.46],
  ['L_w', 'R_o', 0.44],
  ['L_w', 'R_punct', 0.82],
  ['L_y', 'R_a', 0.52],
  ['L_y', 'R_o', 0.5],
  ['L_y', 'R_punct', 0.88],
  ['L_o', 'R_v', 0.42],
];

// Explicit high-priority pairs (GPOS PairPos Format 1) that refine or complement classes.
const DIRECT_PAIR_WEIGHTS: Array<[string, string, number]> = [
  ['A', 'V', 0.95],
  ['V', 'A', 0.95],
  ['A', 'W', 0.84],
  ['W', 'A', 0.84],
  ['A', 'Y', 0.96],
  ['Y', 'A', 0.96],
  ['A', 'T', 0.88],
  ['T', 'A', 0.88],
  ['T', 'o', 0.92],
  ['T', 'y', 0.72],
  ['T', 'r', 0.72],
  ['L', 'T', 0.92],
  ['L', 'V', 0.92],
  ['L', 'Y', 0.96],
  ['P', 'period', 1.08],
  ['P', 'comma', 1.08],
  ['F', 'period', 0.98],
  ['F', 'comma', 0.98],
  ['f', 'quotedbl', -0.4], // Positive kerning to prevent f-quote collision
  ['Q', 'u', 0.3],
];

/**
 * Measure the closest horizontal clearance across all vertical bands between
 * two glyphs placed at left.advanceWidth + kern. Returns Infinity if vertical
 * ranges are completely disjoint (no overlapping y bands).
 */
export function measureBandClearance(
  leftAdv: number,
  leftProf: EdgeProfile,
  rightProf: EdgeProfile,
  kern = 0
): number {
  let minGap = Infinity;
  const n = Math.min(leftProf.rightBands.length, rightProf.leftBands.length);
  for (let b = 0; b < n; b++) {
    const lx = leftProf.rightBands[b];
    const rx = rightProf.leftBands[b];
    if (!Number.isFinite(lx) || !Number.isFinite(rx)) continue;
    const gap = leftAdv + kern + rx - lx;
    if (gap < minGap) minGap = gap;
  }
  return minGap;
}

/**
 * Measure the exact minimum 2D Euclidean clearance between any two glyphs in a project
 * after applying effective kerning (direct pair or class pair). Returns 0 if they touch/overlap.
 */
export function measurePairClearance(project: FontProject, leftName: string, rightName: string): number {
  const lg = project.glyphs[leftName];
  const rg = project.glyphs[rightName];
  if (!lg || !rg) return Infinity;
  const lContours = resolveGlyphContours(project, leftName);
  const rContours = resolveGlyphContours(project, rightName);
  if (lContours.length === 0 || rContours.length === 0) return Infinity;
  const lPolys = lContours.map((c) => flattenContour(c, 12));
  const rPolys = rContours.map((c) => flattenContour(c, 12));
  return computeExactPairDistance(lPolys, rPolys, lg.advanceWidth + getKerningValue(project, leftName, rightName));
}

/**
 * Measure the closest horizontal clearance across all vertical bands between
 * a left glyph and a right glyph placed at left.advanceWidth, and compute a safe
 * optical kerning adjustment that brings them closer without ever colliding.
 */
function computeOpticalKern(
  leftAdv: number,
  leftProf: EdgeProfile,
  rightProf: EdgeProfile,
  targetGap: number,
  strength: number
): number {
  const minBandGap = measureBandClearance(leftAdv, leftProf, rightProf, 0);

  if (!Number.isFinite(minBandGap)) {
    // Disjoint vertical heights (e.g. T + period or P + period): use bounding overhang safely.
    const rawKern = -Math.round(targetGap * 0.95 * strength);
    return Math.round(rawKern / 5) * 5;
  }

  if (strength < 0) {
    // Positive separation (e.g. f + quotedbl)
    const minNeeded = targetGap * 0.75;
    if (minBandGap < minNeeded) {
      return Math.round((minNeeded - minBandGap) / 5) * 5;
    }
    return 0;
  }

  const excess = minBandGap - targetGap;
  if (excess <= 10) return 0;

  // Never close more than 78% of excess gap and never bring closer than MIN_SAFE_CLEARANCE.
  const maxSafeClose = Math.max(0, minBandGap - Math.max(targetGap * 0.65, MIN_SAFE_CLEARANCE + 8));
  const rawClose = Math.min(140, Math.round(excess * Math.min(0.82, strength * 0.78)), Math.floor(maxSafeClose));
  const kern = -rawClose;
  const snapped = Math.round(kern / 5) * 5;
  return snapped <= -10 ? snapped : 0;
}

/**
 * Compute automatic optical kerning pairs (PairPos Format 1) and classes (PairPos Format 2)
 * directly from glyph silhouettes, then add positive anti-collision compensation for any
 * overhanging glyph pair (such as `f` before digits, tall letters, or diacritics).
 */
export function autoKernProject(project: FontProject): void {
  const { metrics, params } = project;
  const targetGap = Math.round(Math.max(48, params.verticalStem * 0.72));
  const minSafeClearance = Math.round(Math.max(30, params.verticalStem * 0.36));
  const yMin = metrics.descender - 40;
  const yMax = metrics.ascender + 40;

  const profileCache = new Map<string, EdgeProfile | null>();
  const getProfile = (name: string): EdgeProfile | null => {
    if (profileCache.has(name)) return profileCache.get(name)!;
    const g = project.glyphs[name];
    if (!g) {
      profileCache.set(name, null);
      return null;
    }
    const resolved = resolveGlyphContours(project, name);
    const prof = computeEdgeProfile(resolved, yMin, yMax, KERN_BANDS);
    profileCache.set(name, prof);
    return prof;
  };

  // Build active left/right classes containing only glyphs present in the project.
  const leftClasses: KerningClass[] = [];
  const leftRep = new Map<string, string>();
  const leftMembersByName = new Map<string, string[]>();
  for (const spec of LEFT_CLASS_SPECS) {
    const members = spec.members.filter((m) => Boolean(project.glyphs[m]));
    if (members.length === 0) continue;
    leftClasses.push({ name: spec.name, members });
    leftMembersByName.set(spec.name, members);
    leftRep.set(spec.name, project.glyphs[spec.representative] ? spec.representative : members[0]);
  }

  const rightClasses: KerningClass[] = [];
  const rightRep = new Map<string, string>();
  const rightMembersByName = new Map<string, string[]>();
  for (const spec of RIGHT_CLASS_SPECS) {
    const members = spec.members.filter((m) => Boolean(project.glyphs[m]));
    if (members.length === 0) continue;
    rightClasses.push({ name: spec.name, members });
    rightMembersByName.set(spec.name, members);
    rightRep.set(spec.name, project.glyphs[spec.representative] ? spec.representative : members[0]);
  }

  const classPairs: KerningClassPair[] = [];
  for (const [lCls, rCls, weight] of CLASS_PAIR_WEIGHTS) {
    const lName = leftRep.get(lCls);
    const rName = rightRep.get(rCls);
    if (!lName || !rName) continue;
    const lp = getProfile(lName);
    const rp = getProfile(rName);
    if (!lp || !rp) continue;
    let val = computeOpticalKern(project.glyphs[lName].advanceWidth, lp, rp, targetGap, weight);
    if (val < 0) {
      // Clamp negative class kerning so no accented or wide member collides.
      const lMembers = leftMembersByName.get(lCls) ?? [lName];
      const rMembers = rightMembersByName.get(rCls) ?? [rName];
      for (const lm of lMembers) {
        const lmp = getProfile(lm);
        if (!lmp) continue;
        const lAdv = project.glyphs[lm].advanceWidth;
        for (const rm of rMembers) {
          const rmp = getProfile(rm);
          if (!rmp) continue;
          const gap = measureBandClearance(lAdv, lmp, rmp, val);
          if (gap < minSafeClearance) {
            const safeVal = Math.min(0, Math.ceil((val + (minSafeClearance - gap)) / 5) * 5);
            if (safeVal > val) val = safeVal;
          }
        }
      }
    }
    if (val !== 0) {
      classPairs.push({ leftClass: lCls, rightClass: rCls, value: val });
    }
  }

  const manualPairs = project.kerning.pairs
    .filter((p) => p.manual && Boolean(project.glyphs[p.left]) && Boolean(project.glyphs[p.right]))
    .map((p) => ({ left: p.left, right: p.right, value: Math.round(p.value), manual: true as const }));
  const manualKeys = new Set(manualPairs.map((p) => `${p.left}\t${p.right}`));

  const pairMap = new Map<string, KerningPair>();
  for (const [lName, rName, weight] of DIRECT_PAIR_WEIGHTS) {
    if (!project.glyphs[lName] || !project.glyphs[rName]) continue;
    const key = `${lName}\t${rName}`;
    if (manualKeys.has(key)) continue;
    const lp = getProfile(lName);
    const rp = getProfile(rName);
    if (!lp || !rp) continue;
    const val = computeOpticalKern(project.glyphs[lName].advanceWidth, lp, rp, targetGap, weight);
    if (val !== 0) {
      pairMap.set(key, { left: lName, right: rName, value: val });
    }
  }
  for (const mp of manualPairs) {
    pairMap.set(`${mp.left}\t${mp.right}`, mp);
  }

  // Temporarily install kerning so we can audit every printable glyph pair for collisions.
  project.kerning = {
    pairs: Array.from(pairMap.values()),
    leftClasses,
    rightClasses,
    classPairs,
  };

  // Anti-collision pass: exact 2D polygon distance audit over every printable glyph pair.
  // Bounding-box filtering skips >95% of non-adjacent pairs instantly; any pair whose exact
  // 2D clearance falls below MIN_SAFE_CLEARANCE (e.g. overhanging `f` before `7`, capitals,
  // ascenders, or accented letters) receives positive kerning so no two glyphs ever touch,
  // except two joined letters, which are meant to.
  const joined = new Set(project.joined);
  const printable = Object.values(project.glyphs)
    .filter((g) => g.codepoints.length > 0 && g.name !== '.notdef' && g.name !== 'space' && g.name !== 'nbspace')
    .map((g) => g.name);

  const polyCache = new Map<string, Point[][]>();
  const bboxCache = new Map<string, ReturnType<typeof computeContoursBBox>>();
  for (const name of printable) {
    const cs = resolveGlyphContours(project, name);
    polyCache.set(name, cs.map((c) => flattenContour(c, 10)));
    bboxCache.set(name, computeContoursBBox(cs));
  }

  for (const lName of printable) {
    const lb = bboxCache.get(lName);
    const lPolys = polyCache.get(lName);
    if (!lb || !lPolys || lPolys.length === 0) continue;
    const lAdv = project.glyphs[lName].advanceWidth;

    for (const rName of printable) {
      if (manualKeys.has(`${lName}\t${rName}`)) continue;
      if (joined.has(lName) && joined.has(rName)) {
        // A pair of 0 also takes away what their kerning classes would add.
        if (getKerningValue(project, lName, rName) !== 0) {
          pairMap.set(`${lName}\t${rName}`, { left: lName, right: rName, value: 0 });
        }
        continue;
      }
      const rb = bboxCache.get(rName);
      const rPolys = polyCache.get(rName);
      if (!rb || !rPolys || rPolys.length === 0) continue;

      const curKern = getKerningValue(project, lName, rName);
      const xOffset = lAdv + curKern;
      // Fast bbox rejection: if horizontal or vertical bbox gap already exceeds minSafeClearance, skip.
      const dxBox = xOffset + rb.minX - lb.maxX;
      if (dxBox >= minSafeClearance) continue;
      const dyBox = Math.max(rb.minY - lb.maxY, lb.minY - rb.maxY);
      if (dyBox >= minSafeClearance) continue;

      let dist = computeExactPairDistance(lPolys, rPolys, xOffset);
      if (dist < minSafeClearance) {
        let extra = Math.max(5, Math.ceil((minSafeClearance - dist) / 5) * 5);
        // Step outward in 5u increments until true 2D Euclidean clearance >= minSafeClearance.
        for (let guard = 0; guard < 24; guard++) {
          dist = computeExactPairDistance(lPolys, rPolys, xOffset + extra);
          if (dist >= minSafeClearance) break;
          extra += Math.max(5, Math.ceil((minSafeClearance - dist) / 5) * 5);
        }
        const needed = curKern + extra;
        pairMap.set(`${lName}\t${rName}`, { left: lName, right: rName, value: needed });
      }
    }
  }

  project.kerning = {
    pairs: Array.from(pairMap.values()).sort((a, b) =>
      a.left === b.left ? a.right.localeCompare(b.right) : a.left.localeCompare(b.left)
    ),
    leftClasses,
    rightClasses,
    classPairs,
  };
}

/**
 * Set a manual individual kerning pair override (including `0`, which overrides class
 * kerning and survives `autoKernProject`), or pass `null` to remove the manual override
 * and return the pair to automatic kerning.
 */
export function setKerningPair(
  project: FontProject,
  left: string,
  right: string,
  value: number | null
): void {
  if (!Object.prototype.hasOwnProperty.call(project.glyphs, left)) {
    throw new Error(`Left glyph "${left}" does not exist in project`);
  }
  if (!Object.prototype.hasOwnProperty.call(project.glyphs, right)) {
    throw new Error(`Right glyph "${right}" does not exist in project`);
  }
  if (value !== null && (typeof value !== 'number' || !Number.isFinite(value))) {
    throw new Error(`Kerning pair value must be a finite number or null, got ${String(value)}`);
  }

  const idx = project.kerning.pairs.findIndex((p) => p.left === left && p.right === right);
  if (value === null) {
    if (idx >= 0) project.kerning.pairs.splice(idx, 1);
    autoKernProject(project);
    project.history.push({ op: 'set-kern-pair', target: `${left}:${right}`, detail: 'auto' });
    return;
  }
  const rounded = Math.round(value);
  if (idx >= 0) {
    project.kerning.pairs[idx] = { left, right, value: rounded, manual: true };
  } else {
    project.kerning.pairs.push({ left, right, value: rounded, manual: true });
  }
  project.history.push({ op: 'set-kern-pair', target: `${left}:${right}`, detail: String(rounded) });
}

/**
 * Set or remove a class kerning pair override.
 */
export function setKerningClassPair(
  project: FontProject,
  leftClass: string,
  rightClass: string,
  value: number
): void {
  const rounded = Math.round(value);
  const idx = project.kerning.classPairs.findIndex(
    (p) => p.leftClass === leftClass && p.rightClass === rightClass
  );
  if (rounded === 0) {
    if (idx >= 0) project.kerning.classPairs.splice(idx, 1);
  } else if (idx >= 0) {
    project.kerning.classPairs[idx].value = rounded;
  } else {
    project.kerning.classPairs.push({ leftClass, rightClass, value: rounded });
  }
  project.history.push({
    op: 'set-kern-class-pair',
    target: `${leftClass}:${rightClass}`,
    detail: String(rounded),
  });
}

/**
 * Look up effective kerning adjustment between two glyph names
 * (individual pair takes precedence over class pair, matching GPOS lookup order).
 */
export function getKerningValue(project: FontProject, left: string, right: string): number {
  const direct = project.kerning.pairs.find((p) => p.left === left && p.right === right);
  if (direct) return direct.value;

  const lCls = project.kerning.leftClasses.find((c) => c.members.includes(left));
  const rCls = project.kerning.rightClasses.find((c) => c.members.includes(right));
  if (lCls && rCls) {
    const cp = project.kerning.classPairs.find(
      (p) => p.leftClass === lCls.name && p.rightClass === rCls.name
    );
    if (cp) return cp.value;
  }
  return 0;
}
