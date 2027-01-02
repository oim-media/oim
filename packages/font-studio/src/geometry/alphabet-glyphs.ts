/**
 * @license
 * Copyright (c) 2026 Xue Studios LLC
 * SPDX-License-Identifier: Apache-2.0
 */

import type { Anchor, Contour, DesignParams, FontMetrics, GlyphComponent } from '../schema/types.js';
import {
  computeContoursBBox,
  ellipseContour,
  mirrorContours,
  polygonContour,
  rectContour,
  reverseContour,
  rotateContours,
  scaleContours,
  slantContours,
  translateContours,
} from './contours.js';
import { finalizeContours, GlyphGeometryError, subtractContours, unionAllContours } from './boolean.js';
import {
  PathBuilder,
  makeAcuteContour,
  makeCircumflexContour,
  makeDiagonalSegment,
  makeHorizontalChevron,
  makeHorizontalCutDiagonal,
  makeOpenC,
  makeOvalRing,
  makeSCurve,
  makeStem,
  makeTildeContour,
  serifMetrics,
} from './glyph-helpers.js';

export interface BuiltGlyph {
  contours: Contour[];
  components?: GlyphComponent[];
  anchors?: Anchor[];
  emptyAdvance?: number;
}

interface Env {
  m: FontMetrics;
  p: DesignParams;
  V: number;
  H: number;
  v: number;
  h: number;
  ov: number;
  cap: number;
  xH: number;
  asc: number;
  desc: number;
  diagThick: number;
  diagThin: number;
  lowDiagThick: number;
  lowDiagThin: number;
}

function makeEnv(m: FontMetrics, p: DesignParams): Env {
  const V = p.verticalStem;
  const H = p.horizontalStem;
  const v = Math.max(18, V * 0.9);
  const h = Math.max(14, H * 0.9);
  const c = p.contrast;
  const diagThick = V * 0.97;
  const diagThin = V * 0.94 * (1 - c) + Math.max(H * 1.06, V * 0.44) * c;
  const lowDiagThick = v * 0.96;
  const lowDiagThin = v * 0.93 * (1 - c) + Math.max(h * 1.06, v * 0.44) * c;
  const asc = Math.min(m.ascender - 30, m.capHeight + 36);
  const desc = Math.max(m.descender + 20, -205);
  return {
    m,
    p,
    V,
    H,
    v,
    h,
    ov: p.overshoot,
    cap: m.capHeight,
    xH: m.xHeight,
    asc,
    desc,
    diagThick,
    diagThin,
    lowDiagThick,
    lowDiagThin,
  };
}

/** How far past the ascender or descender a folded outline may reach before it is a spike. */
const SPIKE_ROOM = 60;

/**
 * Finalize contours that are ALREADY continuous (no boolean merge needed),
 * avoiding path-bool seams/micro-segments on single-contour parametric letters.
 * With very thick strokes an outline can fold over itself; those are merged instead of refused,
 * unless a corner shoots out of the line, which merging would leave as a spike.
 */
function finishDirect(name: string, contours: Contour[], env: Env, anchors?: Anchor[]): BuiltGlyph {
  const slanted = Math.abs(env.p.slant) > 1e-4 ? slantContours(contours, env.p.slant, 0) : contours;
  let clean: Contour[];
  try {
    clean = finalizeContours(slanted, { glyphName: name, mergeOverlaps: false });
  } catch (err) {
    if (!(err instanceof GlyphGeometryError)) throw err;
    clean = finalizeContours(slanted, { glyphName: name, mergeOverlaps: true });
    const box = computeContoursBBox(clean);
    if (!box || box.maxY > env.asc + SPIKE_ROOM || box.minY < env.desc - SPIKE_ROOM) throw err;
  }
  return { contours: clean, anchors: shiftAnchors(anchors, env.p.slant) };
}

/**
 * Finalize contours that have genuine intersecting strokes (X, x, Q tail, #, %, $, etc.)
 * using path-bool union.
 */
function finishMerged(name: string, parts: Contour[][], env: Env, anchors?: Anchor[]): BuiltGlyph {
  const merged = unionAllContours(parts);
  const slanted = Math.abs(env.p.slant) > 1e-4 ? slantContours(merged, env.p.slant, 0) : merged;
  const clean = finalizeContours(slanted, { glyphName: name, mergeOverlaps: true });
  return { contours: clean, anchors: shiftAnchors(anchors, env.p.slant) };
}

function shiftAnchors(anchors: Anchor[] | undefined, slant: number): Anchor[] | undefined {
  if (!anchors) return undefined;
  const tan = Math.abs(slant) > 1e-4 ? Math.tan((slant * Math.PI) / 180) : 0;
  return anchors.map((a) => ({
    name: a.name,
    x: Math.round(a.x + a.y * tan),
    y: Math.round(a.y),
  }));
}

function topAnchor(cx: number, y: number): Anchor[] {
  return [{ name: 'top', x: cx, y }];
}

/**
 * Helper to trace a continuous left stem edge going DOWN from y1 to y0
 * with optional smooth concave flared serifs at tl and bl.
 */
function traceLeftEdgeDown(
  pb: PathBuilder,
  xL: number,
  y1: number,
  y0: number,
  params: DesignParams,
  tl: boolean,
  bl: boolean,
  serifScale = 1
): void {
  const { ext, footH, bracketH } = serifMetrics(params, y1 - y0, serifScale);
  if (ext >= 1.5 && tl) {
    pb.L(xL - ext, y1);
    pb.L(xL - ext, y1 - footH);
    pb.C(
      xL - ext * 0.32,
      y1 - footH - (bracketH - footH) * 0.14,
      xL,
      y1 - footH - (bracketH - footH) * 0.56,
      xL,
      y1 - bracketH
    );
  } else {
    pb.L(xL, y1);
  }

  if (ext >= 1.5 && bl) {
    pb.L(xL, y0 + bracketH);
    pb.C(
      xL,
      y0 + footH + (bracketH - footH) * 0.56,
      xL - ext * 0.32,
      y0 + footH + (bracketH - footH) * 0.14,
      xL - ext,
      y0 + footH
    );
    pb.L(xL - ext, y0);
  } else {
    pb.L(xL, y0);
  }
}

/**
 * Helper to trace a continuous right stem edge going UP from y0 to y1
 * with optional smooth concave flared serifs at br and tr.
 */
function traceRightEdgeUp(
  pb: PathBuilder,
  xR: number,
  y0: number,
  y1: number,
  params: DesignParams,
  br: boolean,
  tr: boolean,
  serifScale = 1
): void {
  const { ext, footH, bracketH } = serifMetrics(params, y1 - y0, serifScale);
  if (ext >= 1.5 && br) {
    pb.L(xR + ext, y0);
    pb.L(xR + ext, y0 + footH);
    pb.C(
      xR + ext * 0.32,
      y0 + footH + (bracketH - footH) * 0.14,
      xR,
      y0 + footH + (bracketH - footH) * 0.56,
      xR,
      y0 + bracketH
    );
  } else {
    pb.L(xR, y0);
  }

  if (ext >= 1.5 && tr) {
    pb.L(xR, y1 - bracketH);
    pb.C(
      xR,
      y1 - footH - (bracketH - footH) * 0.56,
      xR + ext * 0.32,
      y1 - footH - (bracketH - footH) * 0.14,
      xR + ext,
      y1 - footH
    );
    pb.L(xR + ext, y1);
  } else {
    pb.L(xR, y1);
  }
}

/** Horizontal line intersection x(y) along line from (x0, y0) to (x1, y1). */
function lineXAtY(x0: number, y0: number, x1: number, y1: number, y: number): number {
  return x0 + ((x1 - x0) * (y - y0)) / (y1 - y0);
}

/** Exact intersection of two infinite lines (x1,y1)-(x2,y2) and (x3,y3)-(x4,y4). */
function intersectLines(
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  x3: number,
  y3: number,
  x4: number,
  y4: number
): { x: number; y: number } {
  const denom = (x1 - x2) * (y3 - y4) - (y1 - y2) * (x3 - x4);
  if (Math.abs(denom) < 1e-6) {
    return { x: (x2 + x4) / 2, y: (y2 + y4) / 2 };
  }
  const a = x1 * y2 - y1 * x2;
  const b = x3 * y4 - y3 * x4;
  return {
    x: (a * (x3 - x4) - (x1 - x2) * b) / denom,
    y: (a * (y3 - y4) - (y1 - y2) * b) / denom,
  };
}

/**
 * Continuous parametric A (1 CCW outer contour + 1 CW counter, zero booleans).
 */
function buildContinuousA(env: Env): BuiltGlyph {
  const { p, H, cap, ov, diagThick, diagThin } = env;
  const W = 590;
  const mid = W / 2;
  const yTop = cap + Math.round(ov * 0.35);
  const apexHalf = Math.max(32, (diagThin + diagThick) * 0.25);
  const barY = Math.round(cap * 0.27);
  const barH = Math.round(H * 0.9);
  const barTop = barY + barH;

  // Compute exact horizontal widths of left/right diagonal legs from perpendicular thickness.
  const lDx = mid - apexHalf - 0;
  const lLen = Math.hypot(lDx, yTop);
  const lHW = (diagThin * lLen) / yTop;

  const rDx = W - (mid + apexHalf);
  const rLen = Math.hypot(rDx, yTop);
  const rHW = (diagThick * rLen) / yTop;

  const xLOut0 = 0;
  const xLOutTop = mid - apexHalf;
  const xLIn0 = lHW;
  const xLInTop = mid - apexHalf + lHW * 0.55;

  const xROut0 = W;
  const xROutTop = mid + apexHalf;
  const xRIn0 = W - rHW;
  const xRInTop = mid + apexHalf - rHW * 0.55;

  const xBarBotL = lineXAtY(xLIn0, 0, xLInTop, yTop, barY);
  const xBarBotR = lineXAtY(xRIn0, 0, xRInTop, yTop, barY);
  const xBarTopL = lineXAtY(xLIn0, 0, xLInTop, yTop, barTop);
  const xBarTopR = lineXAtY(xRIn0, 0, xRInTop, yTop, barTop);

  // Inner apex height where inner edges meet
  const denom = (xLInTop - xLIn0) - (xRInTop - xRIn0);
  const tApex = Math.abs(denom) > 1e-4 ? (xRIn0 - xLIn0) / denom : 0.82;
  const yInnerApex = Math.min(cap - H * 1.15, Math.max(barTop + 80, tApex * yTop));
  const xInnerApex = lineXAtY(xLIn0, 0, xLInTop, yTop, yInnerApex);

  const outer = new PathBuilder()
    .M(xLOut0, 0)
    .L(xLIn0, 0)
    .L(xBarBotL, barY)
    .L(xBarBotR, barY)
    .L(xRIn0, 0)
    .L(xROut0, 0)
    .L(xROutTop, yTop)
    .L(xLOutTop, yTop)
    .close('ccw');

  const counter = new PathBuilder()
    .M(xBarTopL, barTop)
    .L(xInnerApex, yInnerApex)
    .L(xBarTopR, barTop)
    .close('cw');

  const topY = cap + Math.round(Math.max(26, Math.min(34, H * 0.45)));
  void p;
  return finishDirect('A', [outer, counter], env, topAnchor(mid, topY));
}

/**
 * Continuous parametric B (1 CCW outer + 2 CW counters, zero booleans).
 */
function buildContinuousB(env: Env): BuiltGlyph {
  const { p, V, H, cap } = env;
  const W = 545;
  const WTop = W - 26;
  const midY = Math.round(cap * 0.52);
  const hBar = H * 0.94;
  const sup = 0.6;

  const yLoTop = midY + hBar * 0.35;
  const yUpBot = midY - hBar * 0.35;
  const loCy = yLoTop / 2;
  const loRy = yLoTop / 2;
  const upCy = (yUpBot + cap) / 2;
  const upRy = (cap - yUpBot) / 2;

  const xBowlStart = V + 40;
  const xWaist = WTop - V * 1.18;
  const { ext, footH, bracketH } = serifMetrics(p, cap, 1);

  const outer = new PathBuilder();
  outer.M(ext >= 1.5 ? -ext : 0, 0);
  outer.L(xBowlStart, 0);
  // Lower outer bowl curving smoothly into rounded waist
  outer.C(xBowlStart + (W - xBowlStart) * sup, 0, W, loCy - loRy * sup, W, loCy);
  outer.C(W, loCy + loRy * 0.54, xWaist + (W - xWaist) * 0.56, midY - 16, xWaist, midY + 4);
  // Upper outer bowl curving smoothly out of rounded waist
  outer.C(xWaist + (WTop - xWaist) * 0.52, midY + 22, WTop, upCy - upRy * 0.54, WTop, upCy);
  outer.C(WTop, upCy + upRy * sup, xBowlStart + (WTop - xBowlStart) * sup, cap, xBowlStart, cap);
  // Left edge going down with smooth flared serifs
  traceLeftEdgeDown(outer, 0, cap, 0, p, true, true, 1);

  // Lower counter (CW)
  const iLoBot = Math.round(H * 0.96);
  const iLoTop = Math.round(midY - hBar * 0.48);
  const iLoCy = (iLoBot + iLoTop) / 2;
  const iLoRy = (iLoTop - iLoBot) / 2;
  const iLoR = W - V * 1.02;
  const lowerCounter = new PathBuilder()
    .M(V, iLoBot)
    .L(V, iLoTop)
    .L(xBowlStart, iLoTop)
    .C(xBowlStart + (iLoR - xBowlStart) * 0.58, iLoTop, iLoR, iLoCy + iLoRy * 0.58, iLoR, iLoCy)
    .C(iLoR, iLoCy - iLoRy * 0.58, xBowlStart + (iLoR - xBowlStart) * 0.58, iLoBot, xBowlStart, iLoBot)
    .close('cw');

  // Upper counter (CW)
  const iUpBot = Math.round(midY + hBar * 0.48);
  const iUpTop = Math.round(cap - H * 0.94);
  const iUpCy = (iUpBot + iUpTop) / 2;
  const iUpRy = (iUpTop - iUpBot) / 2;
  const iUpR = WTop - V * 0.98;
  const upperCounter = new PathBuilder()
    .M(V, iUpBot)
    .L(V, iUpTop)
    .L(xBowlStart, iUpTop)
    .C(xBowlStart + (iUpR - xBowlStart) * 0.58, iUpTop, iUpR, iUpCy + iUpRy * 0.58, iUpR, iUpCy)
    .C(iUpR, iUpCy - iUpRy * 0.58, xBowlStart + (iUpR - xBowlStart) * 0.58, iUpBot, xBowlStart, iUpBot)
    .close('cw');

  void footH;
  void bracketH;
  return finishDirect('B', [outer.close('ccw'), lowerCounter, upperCounter], env);
}

/**
 * Continuous parametric D (1 CCW outer + 1 CW counter, zero booleans).
 */
function buildContinuousD(env: Env): BuiltGlyph {
  const { p, V, H, cap } = env;
  const W = 575;
  const cy = cap / 2;
  const ry = cap / 2;
  const sup = 0.62;
  const xBowlStart = V + 46;
  const { ext } = serifMetrics(p, cap, 1);

  const outer = new PathBuilder();
  outer.M(ext >= 1.5 ? -ext : 0, 0);
  outer.L(xBowlStart, 0);
  outer.C(xBowlStart + (W - xBowlStart) * sup, 0, W, cy - ry * sup, W, cy);
  outer.C(W, cy + ry * sup, xBowlStart + (W - xBowlStart) * sup, cap, xBowlStart, cap);
  traceLeftEdgeDown(outer, 0, cap, 0, p, true, true, 1);

  const iBot = Math.round(H * 0.96);
  const iTop = Math.round(cap - H * 0.96);
  const iRy = (iTop - iBot) / 2;
  const iR = W - V * 1.04;
  const counter = new PathBuilder()
    .M(V, iBot)
    .L(V, iTop)
    .L(xBowlStart, iTop)
    .C(xBowlStart + (iR - xBowlStart) * 0.59, iTop, iR, cy + iRy * 0.59, iR, cy)
    .C(iR, cy - iRy * 0.59, xBowlStart + (iR - xBowlStart) * 0.59, iBot, xBowlStart, iBot)
    .close('cw');

  return finishDirect('D', [outer.close('ccw'), counter], env);
}

/**
 * Continuous parametric E (1 CCW outer contour with sculpted beaks, zero booleans).
 */
function buildContinuousE(env: Env): BuiltGlyph {
  const { p, V, H, cap } = env;
  const W = 490;
  const WBot = W + 16;
  const WMid = W - 52;
  const midY = Math.round(cap * 0.49 - H * 0.45);
  const hMid = Math.round(H * 0.9);
  const { ext, footH, bracketH } = serifMetrics(p, cap, 1);
  const beak = ext >= 1.5 ? Math.min(p.serif * 1.05, 38) : 0;
  const beakW = Math.max(18, Math.min(H * 0.55, p.serif * 0.72));
  const brkW = beak > 0 ? Math.min(130, beakW + p.serif * 1.4) : 0;

  const pb = new PathBuilder();
  pb.M(ext >= 1.5 ? -ext : 0, 0);
  pb.L(WBot, 0);
  if (beak > 0) {
    pb.L(WBot, H + beak);
    pb.L(WBot - beakW, H + beak);
    pb.C(WBot - beakW - (brkW - beakW) * 0.18, H + beak * 0.35, WBot - beakW - (brkW - beakW) * 0.58, H, WBot - brkW, H);
  } else {
    pb.L(WBot, H);
  }
  pb.L(V, H);
  pb.L(V, midY);
  pb.L(WMid, midY);
  pb.L(WMid, midY + hMid);
  pb.L(V, midY + hMid);
  pb.L(V, cap - H);
  if (beak > 0) {
    pb.L(W - brkW, cap - H);
    pb.C(W - beakW - (brkW - beakW) * 0.58, cap - H, W - beakW - (brkW - beakW) * 0.18, cap - H - beak * 0.35, W - beakW, cap - H - beak);
    pb.L(W, cap - H - beak);
    pb.L(W, cap);
  } else {
    pb.L(W, cap - H);
    pb.L(W, cap);
  }
  traceLeftEdgeDown(pb, 0, cap, 0, p, true, true, 1);
  void footH;
  void bracketH;
  const topY = cap + Math.round(Math.max(26, Math.min(34, H * 0.45)));
  return finishDirect('E', [pb.close('ccw')], env, topAnchor(W * 0.48, topY));
}

/**
 * Continuous parametric F (1 CCW outer contour, zero booleans).
 */
function buildContinuousF(env: Env): BuiltGlyph {
  const { p, V, H, cap } = env;
  const W = 470;
  const WMid = W - 58;
  const midY = Math.round(cap * 0.48 - H * 0.45);
  const hMid = Math.round(H * 0.9);
  const { ext, footH, bracketH } = serifMetrics(p, cap, 1);
  const beak = ext >= 1.5 ? Math.min(p.serif * 1.05, 38) : 0;
  const beakW = Math.max(18, Math.min(H * 0.55, p.serif * 0.72));
  const brkW = beak > 0 ? Math.min(130, beakW + p.serif * 1.4) : 0;

  const pb = new PathBuilder();
  pb.M(ext >= 1.5 ? -ext : 0, 0);
  if (ext >= 1.5) {
    pb.L(V + ext, 0);
    pb.L(V + ext, footH);
    pb.C(V + ext * 0.32, footH + (bracketH - footH) * 0.14, V, footH + (bracketH - footH) * 0.56, V, bracketH);
  } else {
    pb.L(V, 0);
  }
  pb.L(V, midY);
  pb.L(WMid, midY);
  pb.L(WMid, midY + hMid);
  pb.L(V, midY + hMid);
  pb.L(V, cap - H);
  if (beak > 0) {
    pb.L(W - brkW, cap - H);
    pb.C(W - beakW - (brkW - beakW) * 0.58, cap - H, W - beakW - (brkW - beakW) * 0.18, cap - H - beak * 0.35, W - beakW, cap - H - beak);
    pb.L(W, cap - H - beak);
    pb.L(W, cap);
  } else {
    pb.L(W, cap - H);
    pb.L(W, cap);
  }
  traceLeftEdgeDown(pb, 0, cap, 0, p, true, true, 1);
  return finishDirect('F', [pb.close('ccw')], env);
}

/**
 * Continuous parametric G (1 CCW outer contour, zero booleans, zero steps at spur!).
 */
function buildContinuousG(env: Env): BuiltGlyph {
  const { V, H, ov, cap } = env;
  const rx = 290;
  const ry = cap / 2 + ov;
  const cx = rx;
  const cy = cap / 2;
  const sup = 0.59;
  const kx = rx * sup;
  const ky = ry * sup;

  const vFlank = V * 1.04;
  const hCrown = H * 0.96;
  const irx = rx - vFlank;
  const iry = ry - hCrown;
  const ikx = irx * 0.57;
  const iky = iry * 0.57;

  // Upper-right opening at 34 degrees
  const a = (34 * Math.PI) / 180;
  const cosA = Math.cos(a);
  const sinA = Math.sin(a);
  const dt = Math.PI / 2 - a;
  const kArc = (4 / 3) * Math.tan(dt / 4);

  const xTopOut = cx + rx * cosA;
  const yTopOut = cy + ry * sinA;
  const aIn = a * 0.94;
  const kIn = (4 / 3) * Math.tan((Math.PI / 2 - aIn) / 4);
  const xTopIn = cx + irx * Math.cos(aIn);
  const yTopIn = cy + iry * Math.sin(aIn);

  const spurXOut = cx + rx;
  const spurXIn = spurXOut - V;
  const spurTop = Math.round(cap * 0.45);
  const barH = Math.round(H * 0.92);
  const barLeft = cx + 18;
  const ySpurBot = Math.round(cap * 0.16);
  const yInnerSpurBot = Math.round(hCrown + 62);

  const pb = new PathBuilder();
  // Outer CCW: upper-right terminal -> top -> left -> bottom -> smoothly curving up into right spur
  pb.M(xTopOut, yTopOut);
  pb.C(xTopOut - rx * kArc * sinA, yTopOut + ry * kArc * cosA, cx + rx * kArc, cy + ry, cx, cy + ry);
  pb.C(cx - kx, cy + ry, cx - rx, cy + ky, cx - rx, cy);
  pb.C(cx - rx, cy - ky, cx - kx, cy - ry, cx, cy - ry);
  pb.C(cx + rx * 0.56, cy - ry, spurXOut, cy - ry + (ySpurBot - (cy - ry)) * 0.42, spurXOut, ySpurBot);
  // Right vertical spur up to crossbar top -> left along crossbar -> down -> right -> down inner spur
  pb.L(spurXOut, spurTop);
  pb.L(barLeft, spurTop);
  pb.L(barLeft, spurTop - barH);
  pb.L(spurXIn, spurTop - barH);
  pb.L(spurXIn, yInnerSpurBot);
  // Inner CW back around bottom -> left -> top -> upper-right inner terminal
  pb.C(spurXIn, cy - iry + (yInnerSpurBot - (cy - iry)) * 0.25, cx + irx * 0.56, cy - iry, cx, cy - iry);
  pb.C(cx - ikx, cy - iry, cx - irx, cy - iky, cx - irx, cy);
  pb.C(cx - irx, cy + iky, cx - ikx, cy + iry, cx, cy + iry);
  pb.C(cx + irx * kIn, cy + iry, xTopIn - irx * kIn * Math.sin(aIn), yTopIn + iry * kIn * Math.cos(aIn), xTopIn, yTopIn);

  return finishDirect('G', [pb.close('ccw')], env);
}

/**
 * Continuous parametric H (1 CCW outer contour with flared serifs, zero booleans).
 */
function buildContinuousH(env: Env): BuiltGlyph {
  const { p, V, H, cap } = env;
  const W = 570;
  const barY = Math.round(cap * 0.5 - H * 0.48);
  const barH = Math.round(H * 0.94);
  const { ext, footH, bracketH } = serifMetrics(p, cap, 1);

  const pb = new PathBuilder();
  pb.M(ext >= 1.5 ? -ext : 0, 0);
  // Bottom of left stem (right foot serif)
  if (ext >= 1.5) {
    pb.L(V + ext, 0);
    pb.L(V + ext, footH);
    pb.C(V + ext * 0.32, footH + (bracketH - footH) * 0.14, V, footH + (bracketH - footH) * 0.56, V, bracketH);
  } else {
    pb.L(V, 0);
  }
  pb.L(V, barY);
  pb.L(W - V, barY);
  // Down inner edge of right stem (left foot serif)
  if (ext >= 1.5) {
    pb.L(W - V, bracketH);
    pb.C(W - V, footH + (bracketH - footH) * 0.56, W - V - ext * 0.32, footH + (bracketH - footH) * 0.14, W - V - ext, footH);
    pb.L(W - V - ext, 0);
  } else {
    pb.L(W - V, 0);
  }
  // Right edge of right stem going up (br & tr serifs)
  traceRightEdgeUp(pb, W, 0, cap, p, true, true, 1);
  // Down inner edge of right stem from top (tl serif)
  if (ext >= 1.5) {
    pb.L(W - V - ext, cap);
    pb.L(W - V - ext, cap - footH);
    pb.C(W - V - ext * 0.32, cap - footH - (bracketH - footH) * 0.14, W - V, cap - footH - (bracketH - footH) * 0.56, W - V, cap - bracketH);
  } else {
    pb.L(W - V, cap);
  }
  pb.L(W - V, barY + barH);
  pb.L(V, barY + barH);
  // Up inner edge of left stem to top (tr serif)
  if (ext >= 1.5) {
    pb.L(V, cap - bracketH);
    pb.C(V, cap - footH - (bracketH - footH) * 0.56, V + ext * 0.32, cap - footH - (bracketH - footH) * 0.14, V + ext, cap - footH);
    pb.L(V + ext, cap);
  } else {
    pb.L(V, cap);
  }
  // Down left outer edge of left stem (tl & bl serifs)
  traceLeftEdgeDown(pb, 0, cap, 0, p, true, true, 1);
  return finishDirect('H', [pb.close('ccw')], env);
}

/**
 * Continuous parametric J (1 CCW outer contour, zero booleans).
 */
function buildContinuousJ(env: Env): BuiltGlyph {
  const { p, V, H, ov, cap } = env;
  const W = 415;
  const stemX = W - V;
  const yCurveTop = Math.round(cap * 0.36);
  const { ext, footH, bracketH } = serifMetrics(p, cap - yCurveTop, 1);
  const xTermOut = 18;
  const yTermOut = Math.round(cap * 0.17);
  const xTermIn = xTermOut + V * 0.88;
  const yTermIn = yTermOut + H * 0.12;
  const midX = W * 0.44;
  const yBotIn = Math.round(H * 0.96 - ov);
  // From stems of 135 a fixed handle passes midX and the curve doubles back in a notch, so it stays to the left of it.
  const xBotHandle = Math.min(xTermIn + 46, midX - 9 - Math.max(0, V - 124) * 0.25);

  const pb = new PathBuilder();
  pb.M(xTermOut, yTermOut);
  // Outer bottom sweep -> right stem up -> top serifs -> inner right stem down -> inner bottom sweep
  pb.C(xTermOut, -ov + 28, midX - 115, -ov, midX, -ov);
  pb.C(midX + (W - midX) * 0.62, -ov, W, yCurveTop * 0.25, W, yCurveTop);
  traceRightEdgeUp(pb, W, yCurveTop, cap, p, false, true, 1);
  if (ext >= 1.5) {
    pb.L(stemX - ext, cap);
    pb.L(stemX - ext, cap - footH);
    pb.C(stemX - ext * 0.32, cap - footH - (bracketH - footH) * 0.14, stemX, cap - footH - (bracketH - footH) * 0.56, stemX, cap - bracketH);
  } else {
    pb.L(stemX, cap);
  }
  pb.L(stemX, yCurveTop);
  pb.C(stemX, yBotIn + (yCurveTop - yBotIn) * 0.26, midX + (stemX - midX) * 0.6, yBotIn, midX, yBotIn);
  pb.C(xBotHandle, yBotIn, xTermIn, yBotIn + (yTermIn - yBotIn) * 0.42, xTermIn, yTermIn);
  return finishDirect('J', [pb.close('ccw')], env);
}

/**
 * Continuous parametric K / k (1 CCW outer contour, zero booleans, zero steps).
 */
function buildContinuousK(
  name: string,
  W: number,
  stemH: number,
  armTopY: number,
  vStem: number,
  dThick: number,
  dThin: number,
  env: Env,
  serifScale = 1
): BuiltGlyph {
  const { p } = env;
  const joinY = Math.round(armTopY * 0.34);
  const { ext, footH, bracketH } = serifMetrics(p, stemH, serifScale);

  // Upper thin arm slope
  const armDx = W - dThin - vStem;
  const armDy = armTopY - joinY;
  const armLen = Math.hypot(armDx, armDy) || 1;
  const armHW = (dThin * armLen) / Math.max(1, armDy);

  const xArmTopOut = W - armHW;
  const xArmTopIn = W;
  const yArmStemHi = joinY + (dThin * armLen) / Math.max(1, armDx);

  // Lower leg branches cleanly off the underside of the upper arm with exact perpendicular thickness
  const legStartT = 0.28;
  const xLegTopIn = vStem + (W - vStem) * legStartT;
  const yLegTopIn = joinY + (armTopY - joinY) * legStartT;
  const targetLeg = name === 'k' ? Math.min(dThick, vStem * 0.96) : dThick * 0.96;

  // Solve horizontal leg width iteratively so the actual leg slope has exact perpendicular thickness targetLeg
  let legHW = targetLeg * 1.15;
  for (let it = 0; it < 5; it++) {
    const actualDx = Math.max(40, W - legHW - xLegTopIn);
    legHW = (targetLeg * Math.hypot(actualDx, yLegTopIn)) / Math.max(1, yLegTopIn);
  }

  // Exact parallel walls: inner edge (xLegTopIn, yLegTopIn)->(xLegBotIn, 0), outer edge shifted +legHW
  const xLegBotOut = W;
  const xLegBotIn = W - legHW;
  const crotch = intersectLines(
    xLegTopIn + legHW,
    yLegTopIn,
    xLegBotOut,
    0,
    vStem,
    joinY,
    xArmTopIn,
    armTopY
  );
  const xCrotchRight = crotch.x;
  const yCrotchRight = crotch.y;

  const pb = new PathBuilder();
  pb.M(ext >= 1.5 ? -ext : 0, 0);
  if (ext >= 1.5) {
    pb.L(vStem + ext, 0);
    pb.L(vStem + ext, footH);
    pb.C(vStem + ext * 0.32, footH + (bracketH - footH) * 0.14, vStem, footH + (bracketH - footH) * 0.56, vStem, bracketH);
  } else {
    pb.L(vStem, 0);
  }
  pb.L(vStem, joinY);
  pb.L(xLegTopIn, yLegTopIn);
  pb.L(xLegBotIn, 0);
  pb.L(xLegBotOut, 0);
  pb.L(xCrotchRight, yCrotchRight);
  pb.L(xArmTopIn, armTopY);
  pb.L(xArmTopOut, armTopY);
  pb.L(vStem, yArmStemHi);
  if (ext >= 1.5 && name === 'K') {
    pb.L(vStem, stemH - bracketH);
    pb.C(vStem, stemH - footH - (bracketH - footH) * 0.56, vStem + ext * 0.32, stemH - footH - (bracketH - footH) * 0.14, vStem + ext, stemH - footH);
    pb.L(vStem + ext, stemH);
  } else {
    pb.L(vStem, stemH);
  }
  traceLeftEdgeDown(pb, 0, stemH, 0, p, true, true, serifScale);
  return finishDirect(name, [pb.close('ccw')], env);
}

/**
 * Continuous parametric L (1 CCW outer contour, zero booleans).
 */
function buildContinuousL(env: Env): BuiltGlyph {
  const { p, V, H, cap } = env;
  const W = 475;
  const { ext, footH, bracketH } = serifMetrics(p, cap, 1);
  const beak = ext >= 1.5 ? Math.min(p.serif * 1.05, 38) : 0;
  const beakW = Math.max(18, Math.min(H * 0.55, p.serif * 0.72));
  const brkW = beak > 0 ? Math.min(130, beakW + p.serif * 1.4) : 0;

  const pb = new PathBuilder();
  pb.M(ext >= 1.5 ? -ext : 0, 0);
  pb.L(W, 0);
  if (beak > 0) {
    pb.L(W, H + beak);
    pb.L(W - beakW, H + beak);
    pb.C(W - beakW - (brkW - beakW) * 0.18, H + beak * 0.35, W - beakW - (brkW - beakW) * 0.58, H, W - brkW, H);
  } else {
    pb.L(W, H);
  }
  pb.L(V, H);
  if (ext >= 1.5) {
    pb.L(V, cap - bracketH);
    pb.C(V, cap - footH - (bracketH - footH) * 0.56, V + ext * 0.32, cap - footH - (bracketH - footH) * 0.14, V + ext, cap - footH);
    pb.L(V + ext, cap);
  } else {
    pb.L(V, cap);
  }
  traceLeftEdgeDown(pb, 0, cap, 0, p, true, true, 1);
  return finishDirect('L', [pb.close('ccw')], env);
}

/**
 * Continuous parametric M (1 CCW outer contour, zero booleans, balanced optical weight vs H/N).
 */
function buildContinuousM(env: Env): BuiltGlyph {
  const { p, V, cap, diagThick, diagThin } = env;
  const W = 720;
  const mid = W / 2;
  const leftW = Math.max(diagThin, V * 0.8);
  const rightW = V * 0.92;
  const { ext, footH, bracketH } = serifMetrics(p, cap, 1);

  const tipHalf = Math.max(22, (diagThick + diagThin) * 0.19);
  const dLeft = diagThick * 0.84;
  const dRight = diagThin * 0.88;

  // Solve exact parallel inner diagonals (\ thick, / thin) anchored cleanly from the top corners
  let lHW = dLeft * 1.1;
  for (let it = 0; it < 5; it++) {
    const dx = Math.max(40, mid - tipHalf + lHW - (leftW + lHW * 0.45));
    lHW = (dLeft * Math.hypot(dx, cap)) / cap;
  }
  let rHW = dRight * 1.1;
  for (let it = 0; it < 5; it++) {
    const dx = Math.max(40, W - rightW - rHW * 0.45 - (mid + tipHalf - rHW));
    rHW = (dRight * Math.hypot(dx, cap)) / cap;
  }

  const xLTop = leftW + lHW * 0.45;
  const xRTop = W - rightW - rHW * 0.45;
  // Exact inner-lower join heights where the parallel lower edges meet the vertical stems
  const yLeftInnerJoin = Math.round(
    (cap * (mid - tipHalf - leftW)) / Math.max(1, mid - tipHalf + lHW - xLTop)
  );
  const yRightInnerJoin = Math.round(
    (cap * (W - rightW - (mid + tipHalf))) / Math.max(1, xRTop - (mid + tipHalf - rHW))
  );
  const crotch = intersectLines(
    xLTop,
    cap,
    mid - tipHalf + lHW,
    0,
    xRTop,
    cap,
    mid + tipHalf - rHW,
    0
  );

  const pb = new PathBuilder();
  pb.M(ext >= 1.5 ? -ext : 0, 0);
  if (ext >= 1.5) {
    pb.L(leftW + ext, 0);
    pb.L(leftW + ext, footH);
    pb.C(leftW + ext * 0.32, footH + (bracketH - footH) * 0.14, leftW, footH + (bracketH - footH) * 0.56, leftW, bracketH);
  } else {
    pb.L(leftW, 0);
  }
  pb.L(leftW, yLeftInnerJoin);
  pb.L(mid - tipHalf, 0);
  pb.L(mid + tipHalf, 0);
  pb.L(W - rightW, yRightInnerJoin);
  if (ext >= 1.5) {
    pb.L(W - rightW, bracketH);
    pb.C(W - rightW, footH + (bracketH - footH) * 0.56, W - rightW - ext * 0.32, footH + (bracketH - footH) * 0.14, W - rightW - ext, footH);
    pb.L(W - rightW - ext, 0);
  } else {
    pb.L(W - rightW, 0);
  }
  traceRightEdgeUp(pb, W, 0, cap, p, true, true, 1);
  pb.L(xRTop, cap);
  pb.L(crotch.x, crotch.y);
  pb.L(xLTop, cap);
  traceLeftEdgeDown(pb, 0, cap, 0, p, true, true, 1);
  return finishDirect('M', [pb.close('ccw')], env);
}

/**
 * Continuous parametric N (1 CCW outer contour, zero booleans).
 */
function buildContinuousN(env: Env): BuiltGlyph {
  const { p, V, H, cap, diagThick, diagThin } = env;
  const W = 570;
  const stemW = Math.max(diagThin, V * 0.86);
  const { ext, footH, bracketH } = serifMetrics(p, cap, 1);
  const dLen = Math.hypot(W - stemW * 2, cap);
  const dHW = (diagThick * dLen) / cap;
  const yBotJoin = Math.round(cap * 0.22);
  const yTopJoin = Math.round(cap * 0.78);

  const pb = new PathBuilder();
  pb.M(ext >= 1.5 ? -ext : 0, 0);
  if (ext >= 1.5) {
    pb.L(stemW + ext, 0);
    pb.L(stemW + ext, footH);
    pb.C(stemW + ext * 0.32, footH + (bracketH - footH) * 0.14, stemW, footH + (bracketH - footH) * 0.56, stemW, bracketH);
  } else {
    pb.L(stemW, 0);
  }
  pb.L(stemW, yTopJoin);
  pb.L(W - stemW, 0);
  pb.L(W, 0);
  traceRightEdgeUp(pb, W, 0, cap, p, false, true, 1);
  if (ext >= 1.5) {
    pb.L(W - stemW - ext, cap);
    pb.L(W - stemW - ext, cap - footH);
    pb.C(W - stemW - ext * 0.32, cap - footH - (bracketH - footH) * 0.14, W - stemW, cap - footH - (bracketH - footH) * 0.56, W - stemW, cap - bracketH);
  } else {
    pb.L(W - stemW, cap);
  }
  pb.L(W - stemW, yBotJoin);
  pb.L(Math.max(stemW + 24, dHW * 0.95), cap);
  traceLeftEdgeDown(pb, 0, cap, 0, p, true, true, 1);
  const topY = cap + Math.round(Math.max(26, Math.min(34, H * 0.45)));
  return finishDirect('N', [pb.close('ccw')], env, topAnchor(W / 2, topY));
}

/**
 * Continuous parametric P (1 CCW outer + 1 CW counter, zero booleans).
 */
function buildContinuousP(env: Env): BuiltGlyph {
  const { p, V, H, cap } = env;
  const W = 515;
  const bowlBot = Math.round(cap * 0.42);
  const cy = (bowlBot + cap) / 2;
  const ry = (cap - bowlBot) / 2;
  const sup = 0.6;
  const xBowlStart = V + 44;
  const { ext, footH, bracketH } = serifMetrics(p, cap, 1);

  const outer = new PathBuilder();
  outer.M(ext >= 1.5 ? -ext : 0, 0);
  if (ext >= 1.5) {
    outer.L(V + ext, 0);
    outer.L(V + ext, footH);
    outer.C(V + ext * 0.32, footH + (bracketH - footH) * 0.14, V, footH + (bracketH - footH) * 0.56, V, bracketH);
  } else {
    outer.L(V, 0);
  }
  outer.L(V, bowlBot);
  outer.L(xBowlStart, bowlBot);
  outer.C(xBowlStart + (W - xBowlStart) * sup, bowlBot, W, cy - ry * sup, W, cy);
  outer.C(W, cy + ry * sup, xBowlStart + (W - xBowlStart) * sup, cap, xBowlStart, cap);
  traceLeftEdgeDown(outer, 0, cap, 0, p, true, true, 1);

  const iBot = Math.round(bowlBot + H * 0.95);
  const iTop = Math.round(cap - H * 0.95);
  const iRy = (iTop - iBot) / 2;
  const iR = W - V;
  const counter = new PathBuilder()
    .M(V, iBot)
    .L(V, iTop)
    .L(xBowlStart, iTop)
    .C(xBowlStart + (iR - xBowlStart) * 0.58, iTop, iR, cy + iRy * 0.58, iR, cy)
    .C(iR, cy - iRy * 0.58, xBowlStart + (iR - xBowlStart) * 0.58, iBot, xBowlStart, iBot)
    .close('cw');

  return finishDirect('P', [outer.close('ccw'), counter], env);
}

/**
 * Continuous parametric R (1 CCW outer + 1 CW counter, zero booleans, zero spikes/kinks).
 */
export function buildContinuousR(env: Env, curvedLeg = false): BuiltGlyph {
  const { p, V, H, cap, diagThick } = env;
  const W = 548;
  const WTop = W - 24;
  const bowlBot = Math.round(cap * 0.43);
  const cy = (bowlBot + cap) / 2;
  const ry = (cap - bowlBot) / 2;
  const sup = 0.6;
  const xBowlStart = V + 44;
  const { ext, footH, bracketH } = serifMetrics(p, cap, 1);

  const xLegStartIn = xBowlStart + 108;
  const legDx = W - diagThick - xLegStartIn;
  const legLen = Math.hypot(legDx, bowlBot) || 1;
  const legHW = (diagThick * legLen) / Math.max(1, bowlBot);
  const xLegFootIn = W - legHW;
  const xLegFootOut = W;
  const xBowlJoinOut = Math.min(WTop - 95, xLegStartIn + legHW * 1.02);
  const yBowlJoinOut = bowlBot + 14;

  const outer = new PathBuilder();
  outer.M(ext >= 1.5 ? -ext : 0, 0);
  if (ext >= 1.5) {
    outer.L(V + ext, 0);
    outer.L(V + ext, footH);
    outer.C(V + ext * 0.32, footH + (bracketH - footH) * 0.14, V, footH + (bracketH - footH) * 0.56, V, bracketH);
  } else {
    outer.L(V, 0);
  }
  outer.L(V, bowlBot);
  outer.L(xLegStartIn, bowlBot);

  if (curvedLeg) {
    // Graceful sweeping curved display leg with integrated flared foot (ZERO booleans!)
    const footExt = ext >= 1.5 ? ext * 0.9 : 0;
    outer.C(
      xLegStartIn + 42,
      bowlBot - 52,
      xLegFootIn - 18,
      115,
      xLegFootIn,
      0
    );
    outer.L(xLegFootOut + footExt, 0);
    if (footExt > 1) {
      outer.L(xLegFootOut + footExt, footH);
      outer.C(
        xLegFootOut + footExt * 0.25,
        footH + 14,
        xLegFootOut - 8,
        footH + 46,
        xLegFootOut - 22,
        footH + 74
      );
      outer.C(
        xLegFootOut - 58,
        175,
        xBowlJoinOut + 46,
        bowlBot - 42,
        xBowlJoinOut,
        yBowlJoinOut
      );
    } else {
      outer.C(
        xLegFootOut - 26,
        130,
        xBowlJoinOut + 44,
        bowlBot - 44,
        xBowlJoinOut,
        yBowlJoinOut
      );
    }
  } else {
    outer.L(xLegFootIn, 0);
    outer.L(xLegFootOut, 0);
    outer.L(xBowlJoinOut, yBowlJoinOut);
  }

  // Smoothly continue from (xBowlJoinOut, yBowlJoinOut) up around the right bowl to cap
  outer.C(
    xBowlJoinOut + (WTop - xBowlJoinOut) * 0.68,
    yBowlJoinOut + 24,
    WTop,
    cy - ry * 0.56,
    WTop,
    cy
  );
  outer.C(WTop, cy + ry * sup, xBowlStart + (WTop - xBowlStart) * sup, cap, xBowlStart, cap);
  traceLeftEdgeDown(outer, 0, cap, 0, p, true, true, 1);

  const iBot = Math.round(bowlBot + H * 0.95);
  const iTop = Math.round(cap - H * 0.95);
  const iRy = (iTop - iBot) / 2;
  const iR = WTop - V;
  const counter = new PathBuilder()
    .M(V, iBot)
    .L(V, iTop)
    .L(xBowlStart, iTop)
    .C(xBowlStart + (iR - xBowlStart) * 0.58, iTop, iR, cy + iRy * 0.58, iR, cy)
    .C(iR, cy - iRy * 0.58, xBowlStart + (iR - xBowlStart) * 0.58, iBot, xBowlStart, iBot)
    .close('cw');

  return finishDirect('R', [outer.close('ccw'), counter], env);
}

/**
 * Continuous parametric T (1 CCW outer contour, zero booleans).
 */
function buildContinuousT(env: Env): BuiltGlyph {
  const { p, V, H, cap } = env;
  const W = 535;
  const stemL = Math.round(W / 2 - V / 2);
  const stemR = stemL + V;
  const { ext, footH, bracketH } = serifMetrics(p, cap, 1.05);
  const beak = ext >= 1.5 ? Math.min(p.serif * 1.05, 38) : 0;
  const beakW = Math.max(18, Math.min(H * 0.55, p.serif * 0.72));
  const brkW = beak > 0 ? Math.min(130, beakW + p.serif * 1.4) : 0;

  const pb = new PathBuilder();
  pb.M(ext >= 1.5 ? stemL - ext : stemL, 0);
  if (ext >= 1.5) {
    pb.L(stemR + ext, 0);
    pb.L(stemR + ext, footH);
    pb.C(stemR + ext * 0.32, footH + (bracketH - footH) * 0.14, stemR, footH + (bracketH - footH) * 0.56, stemR, bracketH);
  } else {
    pb.L(stemR, 0);
  }
  pb.L(stemR, cap - H);
  if (beak > 0) {
    pb.L(W - brkW, cap - H);
    pb.C(W - beakW - (brkW - beakW) * 0.58, cap - H, W - beakW - (brkW - beakW) * 0.18, cap - H - beak * 0.35, W - beakW, cap - H - beak);
    pb.L(W, cap - H - beak);
    pb.L(W, cap);
    pb.L(0, cap);
    pb.L(0, cap - H - beak);
    pb.L(beakW, cap - H - beak);
    pb.C(beakW + (brkW - beakW) * 0.18, cap - H - beak * 0.35, beakW + (brkW - beakW) * 0.58, cap - H, brkW, cap - H);
  } else {
    pb.L(W, cap - H);
    pb.L(W, cap);
    pb.L(0, cap);
    pb.L(0, cap - H);
  }
  pb.L(stemL, cap - H);
  if (ext >= 1.5) {
    pb.L(stemL, bracketH);
    pb.C(stemL, footH + (bracketH - footH) * 0.56, stemL - ext * 0.32, footH + (bracketH - footH) * 0.14, stemL - ext, footH);
  } else {
    pb.L(stemL, 0);
  }
  return finishDirect('T', [pb.close('ccw')], env);
}

/**
 * Continuous parametric U (1 CCW outer contour, ZERO booleans, ZERO right-side step!).
 */
function buildContinuousU(env: Env): BuiltGlyph {
  const { p, V, H, ov, cap } = env;
  const W = 560;
  const rx = W / 2;
  const vR = Math.round(V * 0.94);
  const yCurveTop = Math.round(cap * 0.38);
  const yBotIn = Math.round(H * 0.96 - ov);
  const { ext, footH, bracketH } = serifMetrics(p, cap - yCurveTop, 1);

  const pb = new PathBuilder();
  // Start at left stem outer curve tangent -> bottom outer curve -> right stem outer up -> top right serifs
  pb.M(0, yCurveTop);
  pb.C(0, yCurveTop * 0.24, rx * 0.42, -ov, rx, -ov);
  pb.C(rx + rx * 0.58, -ov, W, yCurveTop * 0.24, W, yCurveTop);
  traceRightEdgeUp(pb, W, yCurveTop, cap, p, false, true, 1);
  // Top-left serif of right stem -> down inner right stem
  if (ext >= 1.5) {
    pb.L(W - vR - ext, cap);
    pb.L(W - vR - ext, cap - footH);
    pb.C(W - vR - ext * 0.32, cap - footH - (bracketH - footH) * 0.14, W - vR, cap - footH - (bracketH - footH) * 0.56, W - vR, cap - bracketH);
  } else {
    pb.L(W - vR, cap);
  }
  pb.L(W - vR, yCurveTop);
  // Smooth inner bottom curve -> up inner left stem -> top-right serif of left stem
  pb.C(W - vR, yBotIn + (yCurveTop - yBotIn) * 0.26, rx + (rx - vR) * 0.56, yBotIn, rx, yBotIn);
  pb.C(rx - (rx - V) * 0.56, yBotIn, V, yBotIn + (yCurveTop - yBotIn) * 0.26, V, yCurveTop);
  if (ext >= 1.5) {
    pb.L(V, cap - bracketH);
    pb.C(V, cap - footH - (bracketH - footH) * 0.56, V + ext * 0.32, cap - footH - (bracketH - footH) * 0.14, V + ext, cap - footH);
    pb.L(V + ext, cap);
  } else {
    pb.L(V, cap);
  }
  traceLeftEdgeDown(pb, 0, cap, yCurveTop, p, true, false, 1);

  const topY = cap + Math.round(Math.max(26, Math.min(34, H * 0.45)));
  return finishDirect('U', [pb.close('ccw')], env, topAnchor(rx, topY));
}

/**
 * Continuous parametric V / v (1 CCW outer contour, exact parallel walls: \ thick, / thin).
 */
function buildContinuousV(
  name: string,
  W: number,
  height: number,
  dThick: number,
  dThin: number,
  ov: number,
  env: Env
): BuiltGlyph {
  const mid = W / 2;
  const yBot = -Math.round(ov * 0.35);
  const apexHalf = Math.max(24, (dThick + dThin) * 0.24);
  const spanY = height - yBot;

  // Exact parallel walls: left \ has constant perpendicular thickness dThick, right / has dThin
  const lLen = Math.hypot(mid - apexHalf, spanY);
  const lHW = (dThick * lLen) / spanY;
  const rLen = Math.hypot(W - (mid + apexHalf), spanY);
  const rHW = (dThin * rLen) / spanY;

  const xLInTop = lHW;
  const xLInBot = mid - apexHalf + lHW;
  const xRInTop = W - rHW;
  const xRInBot = mid + apexHalf - rHW;
  const crotch = intersectLines(xLInTop, height, xLInBot, yBot, xRInTop, height, xRInBot, yBot);

  const outer = new PathBuilder()
    .M(mid - apexHalf, yBot)
    .L(mid + apexHalf, yBot)
    .L(W, height)
    .L(xRInTop, height)
    .L(crotch.x, crotch.y)
    .L(xLInTop, height)
    .L(0, height)
    .close('ccw');

  return finishDirect(name, [outer], env);
}

/**
 * Continuous parametric W / w (1 CCW outer contour, exact parallel walls: \ thick / thin \ thick / thin).
 */
function buildContinuousW(
  name: string,
  W: number,
  height: number,
  dThick: number,
  dThin: number,
  ov: number,
  env: Env
): BuiltGlyph {
  const yBot = -Math.round(ov * 0.35);
  const spanY = height - yBot;
  const midPeakY = Math.round(height * 0.84);
  const midSpanY = midPeakY - yBot;
  const q1 = W * 0.25;
  const q2 = W * 0.5;
  const q3 = W * 0.75;
  const footH = Math.max(22, (dThick + dThin) * 0.21);
  const peakHalf = Math.max(20, (dThick + dThin) * 0.21);
  const d1 = dThick * 0.9;
  const d2 = dThin * 0.9;

  // Stroke 1 (\ thick): outer (0, height) -> (q1 - footH, yBot)
  const hw1 = (d1 * Math.hypot(q1 - footH, spanY)) / spanY;
  // Stroke 4 (/ thin): outer (q3 + footH, yBot) -> (W, height)
  const hw4 = (d2 * Math.hypot(W - (q3 + footH), spanY)) / spanY;

  // Stroke 2 (/ thin): upper-left (q1 + footH - hw2, yBot) -> (q2 - peakHalf, midPeakY)
  let hw2 = d2 * 1.1;
  for (let it = 0; it < 5; it++) {
    const dx2 = q2 - peakHalf - (q1 + footH - hw2);
    hw2 = (d2 * Math.hypot(dx2, midSpanY)) / midSpanY;
  }

  // Stroke 3 (\ thick): upper-right (q2 + peakHalf, midPeakY) -> (q3 - footH + hw3, yBot)
  let hw3 = d1 * 1.1;
  for (let it = 0; it < 5; it++) {
    const dx3 = q3 - footH + hw3 - (q2 + peakHalf);
    hw3 = (d1 * Math.hypot(dx3, midSpanY)) / midSpanY;
  }

  // 3 exact inner/under crotch intersections
  const v1In = intersectLines(
    hw1,
    height,
    q1 - footH + hw1,
    yBot,
    q1 + footH - hw2,
    yBot,
    q2 - peakHalf,
    midPeakY
  );
  const midUnder = intersectLines(
    q1 + footH,
    yBot,
    q2 - peakHalf + hw2,
    midPeakY,
    q2 + peakHalf - hw3,
    midPeakY,
    q3 - footH,
    yBot
  );
  const v2In = intersectLines(
    q2 + peakHalf,
    midPeakY,
    q3 - footH + hw3,
    yBot,
    q3 + footH - hw4,
    yBot,
    W - hw4,
    height
  );

  const outer = new PathBuilder()
    .M(q1 - footH, yBot)
    .L(q1 + footH, yBot)
    .L(midUnder.x, midUnder.y)
    .L(q3 - footH, yBot)
    .L(q3 + footH, yBot)
    .L(W, height)
    .L(W - hw4, height)
    .L(v2In.x, v2In.y)
    .L(q2 + peakHalf, midPeakY)
    .L(q2 - peakHalf, midPeakY)
    .L(v1In.x, v1In.y)
    .L(hw1, height)
    .L(0, height)
    .close('ccw');

  return finishDirect(name, [outer], env);
}

/**
 * Continuous parametric Y (1 CCW outer contour, zero booleans).
 */
function buildContinuousY(env: Env): BuiltGlyph {
  const { p, V, H, cap, diagThick, diagThin } = env;
  const W = 545;
  const mid = W / 2;
  const stemL = Math.round(mid - V / 2);
  const stemR = stemL + V;
  const forkY = Math.round(cap * 0.43);
  const { ext, footH, bracketH } = serifMetrics(p, forkY, 1.05);

  const armY = cap - forkY;
  const lHW = (diagThick * Math.hypot(stemL, armY)) / armY;
  const rHW = (diagThin * Math.hypot(W - stemR, armY)) / armY;
  const yInnerFork = Math.round(forkY + Math.max(68, (diagThick + diagThin) * 0.56));

  const pb = new PathBuilder();
  pb.M(ext >= 1.5 ? stemL - ext : stemL, 0);
  if (ext >= 1.5) {
    pb.L(stemR + ext, 0);
    pb.L(stemR + ext, footH);
    pb.C(stemR + ext * 0.32, footH + (bracketH - footH) * 0.14, stemR, footH + (bracketH - footH) * 0.56, stemR, bracketH);
  } else {
    pb.L(stemR, 0);
  }
  pb.L(stemR, forkY);
  pb.L(W, cap);
  pb.L(W - rHW, cap);
  pb.L(mid, yInnerFork);
  pb.L(lHW, cap);
  pb.L(0, cap);
  pb.L(stemL, forkY);
  if (ext >= 1.5) {
    pb.L(stemL, bracketH);
    pb.C(stemL, footH + (bracketH - footH) * 0.56, stemL - ext * 0.32, footH + (bracketH - footH) * 0.14, stemL - ext, footH);
  } else {
    pb.L(stemL, 0);
  }

  const topY = cap + Math.round(Math.max(26, Math.min(34, H * 0.45)));
  return finishDirect('Y', [pb.close('ccw')], env, topAnchor(mid, topY));
}

/**
 * Continuous parametric Z / z (1 CCW outer contour, ZERO booleans, ZERO pinches!).
 */
function buildContinuousZ(
  name: string,
  W: number,
  height: number,
  hBar: number,
  dThick: number,
  env: Env,
  serifScale = 1
): BuiltGlyph {
  const { p } = env;
  const { ext } = serifMetrics(p, height, serifScale);
  const beak = ext >= 1.5 ? Math.min(p.serif * serifScale, 36) : 0;
  const beakW = Math.max(18, Math.min(hBar * 0.55, p.serif * 0.72));
  const brkW = beak > 0 ? Math.min(115, beakW + p.serif * 1.3) : 0;

  const diagSpanY = height - hBar * 2;
  const dLen = Math.hypot(W - dThick, diagSpanY);
  const dHW = (dThick * dLen) / Math.max(1, diagSpanY);

  // Diagonal connects cleanly from bottom-left (0, hBar) to top-right (W, height - hBar)
  const xDiagTopIn = W - dHW;
  const xDiagBotIn = dHW;

  const pb = new PathBuilder();
  pb.M(0, 0);
  pb.L(W, 0);
  if (beak > 0) {
    pb.L(W, hBar + beak);
    pb.L(W - beakW, hBar + beak);
    pb.C(W - beakW - (brkW - beakW) * 0.18, hBar + beak * 0.35, W - beakW - (brkW - beakW) * 0.58, hBar, W - brkW, hBar);
  } else {
    pb.L(W, hBar);
  }
  pb.L(xDiagBotIn, hBar);
  pb.L(W, height - hBar);
  pb.L(W, height);
  pb.L(0, height);
  if (beak > 0) {
    pb.L(0, height - hBar - beak);
    pb.L(beakW, height - hBar - beak);
    pb.C(beakW + (brkW - beakW) * 0.18, height - hBar - beak * 0.35, beakW + (brkW - beakW) * 0.58, height - hBar, brkW, height - hBar);
  } else {
    pb.L(0, height - hBar);
  }
  pb.L(xDiagTopIn, height - hBar);
  pb.L(0, hBar);
  return finishDirect(name, [pb.close('ccw')], env);
}

/**
 * Continuous parametric b / d / p / q / thorn (1 CCW outer + 1 CW counter, ZERO booleans, ZERO stair-steps!).
 * The bowl curves smoothly into the vertical stem at organic top/bottom crotches.
 */
function buildContinuousStemBowl(
  name: 'b' | 'd' | 'p' | 'q' | 'thorn',
  env: Env
): BuiltGlyph {
  const { p, v, h, ov, xH, asc, desc } = env;
  const W = 488;
  const isLeftStem = name === 'b' || name === 'p' || name === 'thorn';
  const yStemBot = name === 'p' || name === 'q' || name === 'thorn' ? desc : 0;
  const yStemTop = name === 'b' || name === 'd' || name === 'thorn' ? asc : xH;
  const yBowlBot = -ov;
  const yBowlTop = xH + ov;
  const cy = xH / 2;
  const ry = (yBowlTop - yBowlBot) / 2;

  // Smooth organic bowl-to-stem entry heights (eliminates any 15u stair-step!)
  const yJoinBot = Math.round(xH * 0.14);
  const yJoinTop = Math.round(xH * 0.86);
  const { ext, footH, bracketH } = serifMetrics(p, yStemTop - yStemBot, 0.85);

  if (isLeftStem) {
    const xCrown = v + (W - v) * 0.4;
    const outer = new PathBuilder();
    outer.M(ext >= 1.5 && name === 'p' ? -ext : 0, yStemBot);
    if (ext >= 1.5 && name === 'p') {
      outer.L(v + ext, yStemBot);
      outer.L(v + ext, yStemBot + footH);
      outer.C(v + ext * 0.32, yStemBot + footH + (bracketH - footH) * 0.14, v, yStemBot + footH + (bracketH - footH) * 0.56, v, yStemBot + bracketH);
    } else {
      outer.L(v, yStemBot);
    }
    // Rise straight up right side of stem to bottom crotch, then sweep smoothly DOWN to -ov and around right bowl!
    outer.L(v, yJoinBot);
    outer.C(v + 36, yBowlBot + 16, xCrown - 62, yBowlBot, xCrown, yBowlBot);
    outer.C(xCrown + (W - xCrown) * 0.62, yBowlBot, W, cy - ry * 0.58, W, cy);
    outer.C(W, cy + ry * 0.58, xCrown + (W - xCrown) * 0.62, yBowlTop, xCrown, yBowlTop);
    outer.C(xCrown - 62, yBowlTop, v + 36, yBowlTop - 16, v, yJoinTop);
    outer.L(v, yStemTop);
    traceLeftEdgeDown(outer, 0, yStemTop, yStemBot, p, true, name === 'p', 0.85);

    // Smooth counter with optically thinned stem joins (strictly >= 26u everywhere)
    const iR = W - v * 1.03;
    const iTop = yBowlTop - h * 0.94;
    const iBot = yBowlBot + h * 0.94;
    const iRy = (iTop - iBot) / 2;
    const iJoinBot = Math.max(yJoinBot + 32, iBot + 26);
    const iJoinTop = Math.min(yJoinTop - 32, iTop - 26);
    const ixCrown = v + (iR - v) * 0.38;

    const counter = new PathBuilder()
      .M(v, iJoinBot)
      .L(v, iJoinTop)
      .C(v + 38, iTop - 6, ixCrown - 36, iTop, ixCrown, iTop)
      .C(ixCrown + (iR - ixCrown) * 0.6, iTop, iR, cy + iRy * 0.56, iR, cy)
      .C(iR, cy - iRy * 0.56, ixCrown + (iR - ixCrown) * 0.6, iBot, ixCrown, iBot)
      .C(ixCrown - 36, iBot, v + 38, iBot + 6, v, iJoinBot)
      .close('cw');

    return finishDirect(name, [outer.close('ccw'), counter], env);
  }

  // Right-stem glyphs: d and q (mirror of b and p with crisp right stem)
  const stemL = W - v;
  const xCrown = stemL * 0.6;
  const outer = new PathBuilder();
  outer.M(ext >= 1.5 && name === 'q' ? stemL - ext : stemL, yStemBot);
  traceRightEdgeUp(outer, W, yStemBot, yStemTop, p, name === 'd' || name === 'q', false, 0.85);
  if (ext >= 1.5 && name === 'd') {
    outer.L(stemL - ext, yStemTop);
    outer.L(stemL - ext, yStemTop - footH);
    outer.C(stemL - ext * 0.32, yStemTop - footH - (bracketH - footH) * 0.14, stemL, yStemTop - footH - (bracketH - footH) * 0.56, stemL, yStemTop - bracketH);
  } else {
    outer.L(stemL, yStemTop);
  }
  outer.L(stemL, yJoinTop);
  outer.C(stemL - 36, yBowlTop - 16, xCrown + 62, yBowlTop, xCrown, yBowlTop);
  outer.C(xCrown * 0.38, yBowlTop, 0, cy + ry * 0.58, 0, cy);
  outer.C(0, cy - ry * 0.58, xCrown * 0.38, yBowlBot, xCrown, yBowlBot);
  outer.C(xCrown + 62, yBowlBot, stemL - 36, yBowlBot + 16, stemL, yJoinBot);
  if (ext >= 1.5 && name === 'q') {
    outer.L(stemL, yStemBot + bracketH);
    outer.C(stemL, yStemBot + footH + (bracketH - footH) * 0.56, stemL - ext * 0.32, yStemBot + footH + (bracketH - footH) * 0.14, stemL - ext, yStemBot + footH);
  } else {
    outer.L(stemL, yStemBot);
  }

  const iL = v * 1.03;
  const iTop = yBowlTop - h * 0.94;
  const iBot = yBowlBot + h * 0.94;
  const iRy = (iTop - iBot) / 2;
  const iJoinBot = Math.max(yJoinBot + 32, iBot + 26);
  const iJoinTop = Math.min(yJoinTop - 32, iTop - 26);
  const ixCrown = iL + (stemL - iL) * 0.62;

  const counter = new PathBuilder()
    .M(stemL, iJoinTop)
    .L(stemL, iJoinBot)
    .C(stemL - 38, iBot + 6, ixCrown + 36, iBot, ixCrown, iBot)
    .C(iL + (ixCrown - iL) * 0.4, iBot, iL, cy - iRy * 0.56, iL, cy)
    .C(iL, cy + iRy * 0.56, iL + (ixCrown - iL) * 0.4, iTop, ixCrown, iTop)
    .C(ixCrown + 36, iTop, stemL - 38, iTop - 6, stemL, iJoinTop)
    .close('cw');

  return finishDirect(name, [outer.close('ccw'), counter], env);
}

/**
 * Continuous parametric lowercase `a` (1 CCW outer + 1 CW counter, ZERO booleans!).
 */
function buildContinuousLowerA(env: Env, widthOverride?: number): BuiltGlyph {
  const { p, v, h, ov, xH } = env;
  const W = widthOverride ?? 468;
  const sx = W / 468;
  const sy = xH / 520;
  const stemL = W - v;
  const yTop = xH + ov;
  const yInTop = yTop - h * 0.94;
  const yArchTurn = Math.round(xH * 0.68);
  const yBowlTop = Math.round(xH * 0.58);
  const yBowlBot = -ov;
  const yBowlCy = (yBowlTop + yBowlBot) / 2;
  const bowlRy = (yBowlTop - yBowlBot) / 2;
  const yJoinBot = Math.round(xH * 0.11);
  const xBowlCrown = stemL * 0.52;
  const { ext, footH, bracketH } = serifMetrics(p, yArchTurn, 0.78);

  const outer = new PathBuilder();
  // Start at bottom of right stem -> right edge up with optional br foot -> over top arch -> upper-left terminal
  outer.M(stemL, 0);
  if (ext >= 1.5) {
    outer.L(W + ext, 0);
    outer.L(W + ext, footH);
    outer.C(W + ext * 0.32, footH + (bracketH - footH) * 0.14, W, footH + (bracketH - footH) * 0.56, W, bracketH);
  } else {
    outer.L(W, 0);
  }
  outer.L(W, yArchTurn);
  outer.C(W, yTop - 36 * sy, W * 0.78, yTop, W * 0.5, yTop);
  outer.C(W * 0.24, yTop, 42 * sx, yTop - 22 * sy, 34 * sx, xH - 102 * sy);
  // Crisp angled upper-left terminal cut -> inner arch curving right & down into stemL
  const termInX = Math.max(34 * sx + v * 0.85, 112 * sx);
  outer.L(termInX, xH - 116 * sy);
  outer.C(termInX + 10 * sx, yInTop - 16 * sy, W * 0.28, yInTop, W * 0.49, yInTop);
  outer.C(W * 0.68, yInTop, stemL, yInTop - 22 * sy, stemL, yArchTurn);
  outer.L(stemL, yBowlTop);
  // Smooth lower bowl outer curve around left -> bottom -> up into bottom crotch on stemL
  outer.C(stemL - 52 * sx, yBowlTop + 8 * sy, xBowlCrown + 44 * sx, yBowlTop, xBowlCrown, yBowlTop);
  outer.C(xBowlCrown * 0.36, yBowlTop, 0, yBowlCy + bowlRy * 0.62, 0, yBowlCy);
  outer.C(0, yBowlCy - bowlRy * 0.62, xBowlCrown * 0.36, yBowlBot, xBowlCrown, yBowlBot);
  outer.C(xBowlCrown + 58 * sx, yBowlBot, stemL - Math.max(42, 34 * sx), yBowlBot + 14 * sy, stemL, yJoinBot);
  outer.L(stemL, 0);

  // Smooth inner counter (CW) strictly inside the solid bowl walls with clear join margins
  const iL = Math.round(v * 0.98);
  const iR = stemL - 2;
  const iTop = Math.round(yBowlTop - h * 0.86);
  const iBot = Math.round(yBowlBot + h * 0.9);
  const iCy = (iTop + iBot) / 2;
  const iRy = Math.max(20, (iTop - iBot) / 2);
  const iCrown = iL + (iR - iL) * 0.52;
  const iJoinBot = Math.min(iCy - 8, Math.max(yJoinBot + 28, iBot + 22));
  const iJoinTop = Math.max(iCy + 8, Math.min(yBowlTop - 26, iTop - 14));

  const counter = new PathBuilder()
    .M(iR, iJoinTop)
    .L(iR, iJoinBot)
    .C(iR - 36 * sx, iBot + 6 * sy, iCrown + 32 * sx, iBot, iCrown, iBot)
    .C(iL + (iCrown - iL) * 0.38, iBot, iL, iCy - iRy * 0.6, iL, iCy)
    .C(iL, iCy + iRy * 0.6, iL + (iCrown - iL) * 0.38, iTop, iCrown, iTop)
    .C(iCrown + 32 * sx, iTop, iR - 36 * sx, iTop - 6 * sy, iR, iJoinTop)
    .close('cw');

  const topY = xH + Math.round(Math.max(46, h * 0.85));
  return finishDirect('a', [outer.close('ccw'), counter], env, topAnchor(W * 0.48, topY));
}

/**
 * Continuous parametric lowercase `e` (1 CCW outer + 1 CW eye counter, ZERO booleans!).
 */
function buildContinuousLowerE(env: Env): BuiltGlyph {
  const { v, h, ov, xH } = env;
  const rx = 236;
  const ry = xH / 2 + ov;
  const cx = rx;
  const cy = xH / 2;
  const sup = 0.59;
  const kx = rx * sup;
  const ky = ry * sup;

  const vFlank = v * 1.03;
  const hCrown = h * 0.94;
  const barH = Math.max(28, Math.round(h * 0.84));
  // Place crossbar bottom right at cy so inner-left arc meets crossbar horizontally with zero backtracking.
  const barBot = Math.round(cy - 6);
  const barTop = barBot + barH;

  const irx = rx - vFlank;
  const iry = ry - hCrown;
  const ikx = irx * 0.57;
  const iky = iry * 0.57;

  // Lower-right open terminal at -36 degrees
  const aBot = (36 * Math.PI) / 180;
  const cosB = Math.cos(aBot);
  const sinB = Math.sin(aBot);
  const kB = (4 / 3) * Math.tan((Math.PI / 2 - aBot) / 4);
  const xBotOut = cx + rx * cosB;
  const yBotOut = cy - ry * sinB;
  const xBotIn = cx + irx * Math.cos(aBot * 0.92);
  const yBotIn = cy - iry * Math.sin(aBot * 0.92);
  const kBIn = (4 / 3) * Math.tan((Math.PI / 2 - aBot * 0.92) / 4);

  const outer = new PathBuilder();
  outer.M(cx + rx, barBot);
  outer.C(cx + rx, cy + ky, cx + kx, cy + ry, cx, cy + ry);
  outer.C(cx - kx, cy + ry, cx - rx, cy + ky, cx - rx, cy);
  outer.C(cx - rx, cy - ky, cx - kx, cy - ry, cx, cy - ry);
  outer.C(cx + rx * kB, cy - ry, xBotOut - rx * kB * sinB, yBotOut - ry * kB * cosB, xBotOut, yBotOut);
  outer.L(xBotIn, yBotIn);
  outer.C(
    xBotIn - irx * kBIn * Math.sin(aBot * 0.92),
    yBotIn - iry * kBIn * Math.cos(aBot * 0.92),
    cx + irx * kBIn,
    cy - iry,
    cx,
    cy - iry
  );
  outer.C(cx - ikx, cy - iry, cx - irx, cy - iky, cx - irx, barBot);
  outer.L(cx + rx, barBot);

  // Upper almond eye counter (CW)
  const sinTopIn = Math.max(-0.9, Math.min(0.9, (barTop - cy) / iry));
  const dxEye = irx * Math.sqrt(1 - sinTopIn * sinTopIn);
  const eyeL = cx - dxEye;
  const eyeR = cx + dxEye;
  const eyeH = cy + iry - barTop;

  const eye = new PathBuilder()
    .M(eyeL, barTop)
    .C(eyeL, barTop + eyeH * 0.62, cx - dxEye * 0.56, cy + iry, cx, cy + iry)
    .C(cx + dxEye * 0.56, cy + iry, eyeR, barTop + eyeH * 0.62, eyeR, barTop)
    .close('cw');

  const topY = xH + Math.round(Math.max(46, h * 0.85));
  return finishDirect('e', [outer.close('ccw'), eye], env, topAnchor(cx, topY));
}

/**
 * Continuous parametric lowercase `f` (1 CCW outer contour, ZERO booleans, tight hook!).
 */
function buildContinuousLowerF(env: Env): BuiltGlyph {
  const { p, v, h, ov, xH, asc } = env;
  const stemL = 68;
  const stemR = stemL + v;
  const barR = stemR + 96;
  const hookR = stemR + 132;
  const yHookStart = asc - 148;
  const yTop = asc + ov;
  const yInTop = yTop - h * 0.94;
  const { ext, footH, bracketH } = serifMetrics(p, xH - h, 0.85);

  const pb = new PathBuilder();
  pb.M(ext >= 1.5 ? stemL - ext : stemL, 0);
  if (ext >= 1.5) {
    pb.L(stemR + ext, 0);
    pb.L(stemR + ext, footH);
    pb.C(stemR + ext * 0.32, footH + (bracketH - footH) * 0.14, stemR, footH + (bracketH - footH) * 0.56, stemR, bracketH);
  } else {
    pb.L(stemR, 0);
  }
  pb.L(stemR, xH - h * 0.92);
  pb.L(barR, xH - h * 0.92);
  pb.L(barR, xH);
  pb.L(stemR, xH);
  pb.L(stemR, yHookStart);
  pb.C(stemR, yInTop - 16, stemR + 34, yInTop, stemR + 82, yInTop);
  pb.L(hookR, yInTop - 6);
  pb.L(hookR, yTop - 8);
  pb.C(stemR + 96, yTop, stemL + 112, yTop, stemL + 88, yTop);
  pb.C(stemL + 22, yTop, stemL, asc - 52, stemL, yHookStart);
  pb.L(stemL, xH);
  pb.L(0, xH);
  pb.L(0, xH - h * 0.92);
  pb.L(stemL, xH - h * 0.92);
  if (ext >= 1.5) {
    pb.L(stemL, bracketH);
    pb.C(stemL, footH + (bracketH - footH) * 0.56, stemL - ext * 0.32, footH + (bracketH - footH) * 0.14, stemL - ext, footH);
  } else {
    pb.L(stemL, 0);
  }

  return finishDirect('f', [pb.close('ccw')], env);
}

/**
 * Continuous parametric lowercase `g` (1 CCW outer + 1 CW counter, ZERO booleans, smooth descender!).
 */
function buildContinuousLowerG(env: Env): BuiltGlyph {
  const { v, h, ov, xH, desc } = env;
  const W = 482;
  const stemL = W - v;
  const yBowlTop = xH + ov;
  const yBowlBot = -ov;
  const cy = xH / 2;
  const ry = (yBowlTop - yBowlBot) / 2;
  const yJoinTop = Math.round(xH * 0.86);
  const yJoinBot = Math.round(xH * 0.14);
  const xCrown = stemL * 0.6;

  const yHookInBot = Math.round(desc + h * 0.94);
  const xHookMid = W * 0.44;
  const xTailOut = 32;
  const yTailOut = Math.round(desc + 96);
  const xTailIn = xTailOut + v * 0.84;
  const yTailIn = yTailOut + h * 0.18;

  const outer = new PathBuilder();
  // Start at tail outer tip -> sweep smoothly right along descender bottom -> up right stem to xH!
  outer.M(xTailOut, yTailOut);
  outer.C(xTailOut + 18, desc + 22, xHookMid - 110, desc, xHookMid, desc);
  outer.C(W - 88, desc, W, desc + 58, W, 12);
  outer.L(W, xH);
  outer.L(stemL, xH);
  outer.L(stemL, yJoinTop);
  // Smooth left bowl outer curve
  outer.C(stemL - 36, yBowlTop - 16, xCrown + 62, yBowlTop, xCrown, yBowlTop);
  outer.C(xCrown * 0.38, yBowlTop, 0, cy + ry * 0.58, 0, cy);
  outer.C(0, cy - ry * 0.58, xCrown * 0.38, yBowlBot, xCrown, yBowlBot);
  outer.C(xCrown + 62, yBowlBot, stemL - 36, yBowlBot + 16, stemL, yJoinBot);
  // Continue smoothly down inner right stem into inner descender curve!
  outer.L(stemL, 12);
  outer.C(stemL, yHookInBot + 42, stemL - 62, yHookInBot, xHookMid, yHookInBot);
  outer.C(xTailIn + 46, yHookInBot, xTailIn + 8, yHookInBot + 24, xTailIn, yTailIn);

  // Smooth bowl counter (CW)
  const iL = v * 1.02;
  const iTop = yBowlTop - h * 0.93;
  const iBot = yBowlBot + h * 0.93;
  const iRy = (iTop - iBot) / 2;
  const iJoinTop = Math.min(yJoinTop - 36, iTop - 26);
  const iJoinBot = Math.max(yJoinBot + 36, iBot + 26);
  const ixCrown = iL + (stemL - iL) * 0.62;

  const counter = new PathBuilder()
    .M(stemL, iJoinTop)
    .L(stemL, iJoinBot)
    .C(stemL - 38, iBot + 6, ixCrown + 36, iBot, ixCrown, iBot)
    .C(iL + (ixCrown - iL) * 0.4, iBot, iL, cy - iRy * 0.56, iL, cy)
    .C(iL, cy + iRy * 0.56, iL + (ixCrown - iL) * 0.4, iTop, ixCrown, iTop)
    .C(ixCrown + 36, iTop, stemL - 38, iTop - 6, stemL, iJoinTop)
    .close('cw');

  return finishDirect('g', [outer.close('ccw'), counter], env);
}

/**
 * Continuous parametric lowercase `n` (1 CCW outer contour, ZERO booleans!).
 * Reused as a component by `h`, `m`, and `u`.
 */
function buildContinuousLowerN(env: Env, widthOverride?: number, withLeftStem = true): BuiltGlyph {
  const { p, v, h, ov, xH } = env;
  const W = widthOverride ?? 468;
  const rightInnerX = W - v;
  const yTop = xH + ov;
  const yInTop = yTop - h * 0.94;
  const yJoinOuter = Math.round(xH * 0.78);
  const joinThin = Math.max(32, h * (0.78 - 0.08 * p.contrast));
  const yJoinInner = yJoinOuter - joinThin;
  const archW = W - v;
  const crownX = v + archW * 0.46;
  const inCrownX = v + archW * 0.42;
  const yTurnOut = yTop - Math.min(archW * 0.36, xH * 0.3);
  const yTurnIn = yInTop - Math.min((rightInnerX - v) * 0.36, yInTop * 0.28);
  const { ext, footH, bracketH } = serifMetrics(p, yTurnIn, 0.82);

  const pb = new PathBuilder();
  if (withLeftStem) {
    pb.M(ext >= 1.5 ? -ext : 0, 0);
    if (ext >= 1.5) {
      pb.L(v + ext, 0);
      pb.L(v + ext, footH);
      pb.C(v + ext * 0.32, footH + (bracketH - footH) * 0.14, v, footH + (bracketH - footH) * 0.56, v, bracketH);
    } else {
      pb.L(v, 0);
    }
    pb.L(v, yJoinInner);
  } else {
    // Standalone second arch for `m` (anchors cleanly onto first arch's right stem)
    pb.M(v, yJoinInner);
  }

  // Smooth inner arch -> right inner stem -> right foot -> right outer stem -> outer arch
  pb.C(v + archW * 0.1, yJoinInner + (yInTop - yJoinInner) * 0.64, v + archW * 0.22, yInTop, inCrownX, yInTop);
  pb.C(inCrownX + (rightInnerX - inCrownX) * 0.6, yInTop, rightInnerX, yTurnIn + (yInTop - yTurnIn) * 0.58, rightInnerX, yTurnIn);
  if (ext >= 1.5) {
    pb.L(rightInnerX, bracketH);
    pb.C(rightInnerX, footH + (bracketH - footH) * 0.56, rightInnerX - ext * 0.32, footH + (bracketH - footH) * 0.14, rightInnerX - ext, footH);
    pb.L(rightInnerX - ext, 0);
    pb.L(W + ext, 0);
    pb.L(W + ext, footH);
    pb.C(W + ext * 0.32, footH + (bracketH - footH) * 0.14, W, footH + (bracketH - footH) * 0.56, W, bracketH);
  } else {
    pb.L(rightInnerX, 0);
    pb.L(W, 0);
  }
  pb.L(W, yTurnOut);
  pb.C(W, yTurnOut + (yTop - yTurnOut) * 0.62, crownX + (W - crownX) * 0.58, yTop, crownX, yTop);
  pb.C(v + archW * 0.22, yTop, v + archW * 0.08, yJoinOuter + (yTop - yJoinOuter) * 0.62, v, yJoinOuter);

  if (withLeftStem) {
    pb.L(v, xH);
    traceLeftEdgeDown(pb, 0, xH, 0, p, false, true, 0.82);
  }

  const topY = xH + Math.round(Math.max(46, h * 0.85));
  return finishDirect(withLeftStem ? 'n' : 'nArch', [pb.close('ccw')], env, [
    { name: 'top', x: W / 2, y: topY },
    { name: 'stemTop', x: 0, y: xH },
    { name: 'rightStem', x: W - v, y: 0 },
  ]);
}

/**
 * Continuous parametric lowercase `j` (1 CCW stem+hook + 1 CCW dot, ZERO booleans).
 */
function buildContinuousLowerJ(env: Env): BuiltGlyph {
  const { p, v, h, xH, asc, desc } = env;
  const stemL = 110;
  const stemR = stemL + v;
  const yHookIn = Math.round(desc + h * 0.94);
  const xEnd = 16;
  const { ext, footH, bracketH } = serifMetrics(p, xH, 0.85);

  const body = new PathBuilder();
  body.M(xEnd, desc);
  body.C(xEnd + 78, desc, stemR, desc + 34, stemR, 0);
  body.L(stemR, xH);
  if (ext >= 1.5) {
    body.L(stemL - ext, xH);
    body.L(stemL - ext, xH - footH);
    body.C(stemL - ext * 0.32, xH - footH - (bracketH - footH) * 0.14, stemL, xH - footH - (bracketH - footH) * 0.56, stemL, xH - bracketH);
  } else {
    body.L(stemL, xH);
  }
  body.L(stemL, 0);
  body.C(stemL, yHookIn + 22, stemL - 28, yHookIn, xEnd, yHookIn);

  const dotR = Math.max(v * 0.56, 44);
  const dotCy = Math.min(asc - dotR * 0.4, xH + 112 + dotR * 0.2);
  const dot = ellipseContour(stemL + v / 2, dotCy, dotR, dotR * 1.02);

  return finishDirect('j', [body.close('ccw'), dot], env);
}

/**
 * Continuous parametric lowercase `r` (1 CCW outer contour, ZERO booleans).
 */
function buildContinuousLowerR(env: Env): BuiltGlyph {
  const { p, v, h, ov, xH } = env;
  const yTop = xH + ov;
  const yInTop = yTop - h * 0.96;
  const yJoinOuter = Math.round(xH * 0.78);
  const joinThin = Math.max(32, h * 0.8);
  const yJoinInner = yJoinOuter - joinThin;
  const xEnd = v + 188;
  const { ext, footH, bracketH } = serifMetrics(p, yJoinInner, 0.85);

  const pb = new PathBuilder();
  pb.M(ext >= 1.5 ? -ext : 0, 0);
  if (ext >= 1.5) {
    pb.L(v + ext, 0);
    pb.L(v + ext, footH);
    pb.C(v + ext * 0.32, footH + (bracketH - footH) * 0.14, v, footH + (bracketH - footH) * 0.56, v, bracketH);
  } else {
    pb.L(v, 0);
  }
  pb.L(v, yJoinInner);
  pb.C(v + 30, yJoinInner + (yInTop - yJoinInner) * 0.52, v + 78, yInTop, v + 132, yInTop);
  pb.L(xEnd, yInTop - 6);
  pb.L(xEnd, yTop - 6);
  pb.C(v + 132, yTop, v + 48, yTop, v, yJoinOuter);
  pb.L(v, xH);
  traceLeftEdgeDown(pb, 0, xH, 0, p, true, true, 0.85);
  return finishDirect('r', [pb.close('ccw')], env);
}

/**
 * Continuous parametric lowercase `t` (1 CCW outer contour, ZERO booleans).
 */
function buildContinuousLowerT(env: Env): BuiltGlyph {
  const { v, h, ov, xH, asc } = env;
  const stemL = 88;
  const stemR = stemL + v;
  const topY = Math.min(asc - 25, xH + 175);
  const barR = stemR + 104;
  const hookR = stemR + 106;
  const yHookEnd = Math.round(-ov + h * 0.94);
  const yTurn = 118;

  const pb = new PathBuilder();
  pb.M(stemL, yTurn);
  pb.C(stemL, 20, stemL + 36, -ov, stemL + 112, -ov);
  pb.L(hookR, -ov);
  pb.L(hookR, yHookEnd);
  pb.L(stemR + 34, yHookEnd);
  pb.C(stemR + 8, yHookEnd, stemR, yHookEnd + 18, stemR, yTurn);
  pb.L(stemR, xH - h * 0.92);
  pb.L(barR, xH - h * 0.92);
  pb.L(barR, xH);
  pb.L(stemR, xH);
  pb.L(stemR, topY);
  pb.L(stemL, topY);
  pb.L(stemL, xH);
  pb.L(0, xH);
  pb.L(0, xH - h * 0.92);
  pb.L(stemL, xH - h * 0.92);
  return finishDirect('t', [pb.close('ccw')], env);
}

/**
 * Continuous parametric lowercase `y` (1 CCW outer contour, ZERO booleans, ZERO step at y=0!).
 */
function buildContinuousLowerY(env: Env): BuiltGlyph {
  const { h, xH, desc, lowDiagThick, lowDiagThin } = env;
  const W = 456;
  const spanDesc = xH - desc;
  const lLen = Math.hypot(W * 0.45, xH);
  const lHW = (lowDiagThick * lLen) / xH;
  const rLen = Math.hypot(W * 0.62, spanDesc);
  const rHW = (lowDiagThin * rLen) / spanDesc;

  // Right leg runs straight from (xDescL, desc) to (W - rHW, xH) (left edge) and (xDescR, desc) to (W, xH) (right edge)
  const xDescL = 112;
  const xDescR = xDescL + rHW;
  // Exact line intersection of left outer diagonal (0, xH) -> (xMeet, yMeet) with right leg's left edge!
  const xLTarget = W * 0.43;
  const sLeftOut = (xLTarget - 0) / -xH; // dx/dy
  const sRightLeft = (W - rHW - xDescL) / spanDesc;
  // Find y where left-outer edge hits right-left edge:
  // 0 + sLeftOut * (y - xH) = xDescL + sRightLeft * (y - desc)
  const yMeetOut = (xDescL - sRightLeft * desc + sLeftOut * xH) / (sLeftOut - sRightLeft);
  const xMeetOut = sLeftOut * (yMeetOut - xH);

  // Inner V-crotch where left-inner edge hits right-left edge:
  const yMeetIn = (xDescL - sRightLeft * desc + sLeftOut * xH - lHW) / (sLeftOut - sRightLeft);
  const xMeetIn = lHW + sLeftOut * (yMeetIn - xH);

  const outer = new PathBuilder()
    .M(xDescL, desc)
    .L(xDescR, desc)
    .L(W, xH)
    .L(W - rHW, xH)
    .L(xMeetIn, yMeetIn)
    .L(lHW, xH)
    .L(0, xH)
    .L(xMeetOut, yMeetOut)
    .close('ccw');

  const topY = xH + Math.round(Math.max(46, h * 0.85));
  return finishDirect('y', [outer], env, topAnchor(W / 2, topY));
}

/**
 * Continuous calligraphic ampersand `&` (1 CCW outer + 2 CW counters, ZERO booleans, ZERO spikes!).
 */
export function buildContinuousAmpersand(env: Env): BuiltGlyph {
  const { V, H, ov, cap } = env;
  const v = V * 0.9;
  const h = H * 0.88;
  const W = 540;
  const loCy = 205;
  const midY = 385;
  const upCy = 548;
  const xSpine = 225;

  const outer = new PathBuilder()
    // Start at bottom-right diagonal tail tip -> sweep up-left across lower-right -> lower bowl -> upper bowl -> diagonal back to tail
    .M(W, 0)
    .L(W - v * 1.05, 0)
    .L(388, 76)
    // Bottom outer curve of lower bowl
    .C(344, 18, 286, -ov, 210, -ov)
    .C(88, -ov, 14, 78, 14, loCy)
    .C(14, 294, 68, 354, 152, midY)
    // Upper-left outer curve of top loop
    .C(112, 424, 96, 476, 96, upCy)
    .C(96, 650, 172, cap + ov, 270, cap + ov)
    .C(364, cap + ov, 434, 646, 434, upCy)
    .C(434, 466, 384, 412, 294, 362)
    // Sweep down-right to lower-right crossing -> out to right arm -> down to tail
    .L(412, 218)
    .C(440, 256, 458, 302, 468, 352)
    .L(534, 352)
    .C(522, 270, 492, 200, 448, 144)
    .L(W, 64)
    .close('ccw');

  // Upper loop counter (CW)
  const upCounter = new PathBuilder()
    .M(270, cap + ov - h)
    .C(218, cap + ov - h, 180, 614, 180, upCy)
    .C(180, 492, 204, 448, 250, 410)
    .C(316, 452, 352, 492, 352, upCy)
    .C(352, 614, 318, cap + ov - h, 270, cap + ov - h)
    .close('cw');

  // Lower bowl counter (CW)
  const loCounter = new PathBuilder()
    .M(214, h - ov)
    .C(268, h - ov, 316, 52, 350, 114)
    .L(xSpine - 22, 318)
    .C(146, 296, 108, 258, 108, loCy)
    .C(108, 114, 150, h - ov, 214, h - ov)
    .close('cw');

  return finishDirect('ampersand', [outer, upCounter, loCounter], env);
}

function buildUppercase(name: string, env: Env): BuiltGlyph | null {
  const { p, V, H, ov, cap, diagThick, diagThin } = env;
  const topY = cap + Math.round(Math.max(26, Math.min(34, H * 0.45)));

  switch (name) {
    case 'A':
      return buildContinuousA(env);
    case 'B':
      return buildContinuousB(env);
    case 'C': {
      const c = makeOpenC({ rx: 278, ry: cap / 2 + ov, cy: cap / 2, vStem: V * 1.04, hStem: H * 0.96, gapAngleDeg: 32 });
      return finishDirect(name, [c], env, [
        { name: 'top', x: 278, y: topY },
        { name: 'bottom', x: 278, y: -ov },
      ]);
    }
    case 'D':
      return buildContinuousD(env);
    case 'E':
      return buildContinuousE(env);
    case 'F':
      return buildContinuousF(env);
    case 'G':
      return buildContinuousG(env);
    case 'H':
      return buildContinuousH(env);
    case 'I':
      return finishDirect(name, [makeStem(0, 0, cap, V, p, { tl: true, tr: true, bl: true, br: true, serifScale: 1.1 })], env, topAnchor(V / 2, topY));
    case 'J':
      return buildContinuousJ(env);
    case 'K':
      return buildContinuousK('K', 550, cap, cap, V, diagThick, diagThin, env, 1);
    case 'L':
      return buildContinuousL(env);
    case 'M':
      return buildContinuousM(env);
    case 'N':
      return buildContinuousN(env);
    case 'O':
      return finishDirect(name, makeOvalRing(300, cap / 2, 300, cap / 2 + ov, V * 1.04, H * 0.96, 0.59), env, topAnchor(300, topY));
    case 'P':
      return buildContinuousP(env);
    case 'Q': {
      const rx = 300;
      const ry = cap / 2 + ov;
      const ring = makeOvalRing(rx, cap / 2, rx, ry, V * 1.04, H * 0.96, 0.59);
      // Start tail strictly inside the solid outer oval wall so it never nicks the inner counter.
      const tail = new PathBuilder()
        .M(rx + 158, 122)
        .C(rx + 206, 76, rx + 244, 12, rx + 282, -54)
        .C(rx + 306, -96, rx + 332, -112, rx + 366, -104)
        .L(rx + 350, -158)
        .C(rx + 292, -172, rx + 238, -138, rx + 198, -68)
        .C(rx + 166, -12, rx + 132, 34, rx + 96, 56)
        .close('ccw');
      return finishMerged(name, [ring, [tail]], env);
    }
    case 'R':
      return buildContinuousR(env, false);
    case 'S':
      return finishDirect(
        name,
        [makeSCurve({ x0: 0, width: 495, yBottom: -ov, yTop: cap + ov, vStem: V, hStem: H, contrast: p.contrast })],
        env
      );
    case 'T':
      return buildContinuousT(env);
    case 'U':
      return buildContinuousU(env);
    case 'V':
      return buildContinuousV('V', 565, cap, diagThick, diagThin, ov, env);
    case 'W':
      return buildContinuousW('W', 780, cap, diagThick, diagThin, ov, env);
    case 'X': {
      // Genuine stroke crossing: union two crisp horizontal-cut diagonals (no glued serif boxes).
      const W = 540;
      const thick = makeHorizontalCutDiagonal(W - diagThick * 0.62, 0, diagThick * 0.62, cap, diagThick);
      const thin = makeHorizontalCutDiagonal(diagThin * 0.62, 0, W - diagThin * 0.62, cap, diagThin);
      return finishMerged(name, [[thick], [thin]], env);
    }
    case 'Y':
      return buildContinuousY(env);
    case 'Z':
      return buildContinuousZ('Z', 510, cap, H, diagThick, env, 1);
    default:
      return null;
  }
}

function buildLowercase(name: string, env: Env): BuiltGlyph | null {
  const { p, v, h, ov, xH, asc, lowDiagThick, lowDiagThin } = env;
  const topY = xH + Math.round(Math.max(46, h * 0.85));

  switch (name) {
    case 'a':
      return buildContinuousLowerA(env);
    case 'b':
    case 'd':
    case 'p':
    case 'q':
      return buildContinuousStemBowl(name, env);
    case 'c': {
      const c = makeOpenC({ rx: 224, ry: xH / 2 + ov, cy: xH / 2, vStem: v * 1.04, hStem: h * 0.94, gapAngleDeg: 34 });
      return finishDirect(name, [c], env, [
        { name: 'top', x: 224, y: topY },
        { name: 'bottom', x: 224, y: -ov },
      ]);
    }
    case 'e':
      return buildContinuousLowerE(env);
    case 'f':
      return buildContinuousLowerF(env);
    case 'g':
      return buildContinuousLowerG(env);
    case 'n':
      return buildContinuousLowerN(env);
    case 'nArch': {
      // Reusable second arch for `m`: embeds cleanly inside `n`'s right stem (x=0.35*v..v, yJoinInner..yJoinOuter)
      // with nothing poking above the arch curve -> ZERO seam or stair-step when unioned with `n`!
      const W = 468;
      const rightInnerX = W - v;
      const yTop = xH + ov;
      const yInTop = yTop - h * 0.94;
      const archW = W - v;
      const yTurnOut = yTop - Math.min(archW * 0.36, xH * 0.3);
      const yTurnIn = yInTop - Math.min((rightInnerX - v) * 0.36, yInTop * 0.28);
      // Match `n`'s right-leg yTurnOut exactly so the two arches meet at one crisp crotch with zero stub!
      const yJoinOuter = Math.round(yTurnOut);
      const joinThin = Math.max(36, h * 0.85);
      const yJoinInner = yJoinOuter - joinThin;
      const crownX = v + archW * 0.46;
      const inCrownX = v + archW * 0.42;
      const { ext, footH, bracketH } = serifMetrics(p, yTurnIn, 0.82);

      const pb = new PathBuilder();
      pb.M(v * 0.35, yJoinInner);
      pb.L(v, yJoinInner);
      pb.C(v + archW * 0.14, yJoinInner + (yInTop - yJoinInner) * 0.56, v + archW * 0.26, yInTop, inCrownX, yInTop);
      pb.C(inCrownX + (rightInnerX - inCrownX) * 0.6, yInTop, rightInnerX, yTurnIn + (yInTop - yTurnIn) * 0.58, rightInnerX, yTurnIn);
      if (ext >= 1.5) {
        pb.L(rightInnerX, bracketH);
        pb.C(rightInnerX, footH + (bracketH - footH) * 0.56, rightInnerX - ext * 0.32, footH + (bracketH - footH) * 0.14, rightInnerX - ext, footH);
        pb.L(rightInnerX - ext, 0);
        pb.L(W + ext, 0);
        pb.L(W + ext, footH);
        pb.C(W + ext * 0.32, footH + (bracketH - footH) * 0.14, W, footH + (bracketH - footH) * 0.56, W, bracketH);
      } else {
        pb.L(rightInnerX, 0);
        pb.L(W, 0);
      }
      pb.L(W, yTurnOut);
      pb.C(W, yTurnOut + (yTop - yTurnOut) * 0.62, crownX + (W - crownX) * 0.58, yTop, crownX, yTop);
      pb.C(v + archW * 0.24, yTop, v + archW * 0.08, yJoinOuter + (yTop - yJoinOuter) * 0.56, v, yJoinOuter);
      pb.L(v * 0.35, yJoinOuter);
      return finishDirect('nArch', [pb.close('ccw')], env, [{ name: '_mJoin', x: 0, y: 0 }]);
    }
    case 'hstem': {
      const stem = makeStem(0, -120, asc - xH, v, p, { tl: true, serifScale: 0.85 });
      return finishDirect(name, [stem], env, [{ name: '_stemTop', x: 0, y: 0 }]);
    }
    case 'h':
      return {
        contours: [],
        components: [
          { glyph: 'n', dx: 0, dy: 0 },
          { glyph: 'hstem', anchor: { base: 'stemTop', mark: '_stemTop' } },
        ],
      };
    case 'm': {
      // Reusable component referencing `n` (0.88x) + anchored `nArch` (0.88x) aligned cleanly to `n`'s rightStem!
      const sx = 0.88;
      return {
        contours: [],
        components: [
          { glyph: 'n', dx: 0, dy: 0, scaleX: sx, scaleY: 1 },
          { glyph: 'nArch', anchor: { base: 'rightStem', mark: '_mJoin' }, scaleX: sx, scaleY: 1 },
        ],
      };
    }
    case 'u': {
      const nW = 468;
      const dx = nW + (Math.abs(p.slant) > 1e-4 ? Math.round(xH * Math.tan((p.slant * Math.PI) / 180)) : 0);
      return {
        contours: [],
        components: [{ glyph: 'n', dx, dy: xH, scaleX: -1, scaleY: -1 }],
        anchors: shiftAnchors(topAnchor(nW / 2, topY), p.slant),
      };
    }
    case 'dotlessi': {
      const stem = makeStem(0, 0, xH, v, p, { tl: true, bl: true, br: true, serifScale: 0.85 });
      const dotR = Math.max(v * 0.56, 44);
      const dotCy = Math.min(asc - dotR * 0.4, xH + 112 + dotR * 0.2);
      return finishDirect(name, [stem], env, [
        { name: 'top', x: v / 2, y: topY },
        { name: 'dot', x: v / 2, y: dotCy },
      ]);
    }
    case 'dotaccent': {
      const dotR = Math.max(v * 0.56, 44);
      return finishDirect(name, [ellipseContour(0, 0, dotR, dotR * 1.02)], env, [{ name: '_dot', x: 0, y: 0 }]);
    }
    case 'i':
      return {
        contours: [],
        components: [
          { glyph: 'dotlessi', dx: 0, dy: 0 },
          { glyph: 'dotaccent', anchor: { base: 'dot', mark: '_dot' } },
        ],
        anchors: topAnchor(v / 2, topY),
      };
    case 'j':
      return buildContinuousLowerJ(env);
    case 'k':
      return buildContinuousK('k', 460, asc, xH, v, lowDiagThick, lowDiagThin, env, 0.85);
    case 'l':
      return finishDirect(name, [makeStem(0, 0, asc, v, p, { tl: true, bl: true, br: true, serifScale: 0.88 })], env);
    case 'o':
      return finishDirect(name, makeOvalRing(240, xH / 2, 240, xH / 2 + ov, v * 1.04, h * 0.94, 0.59), env, topAnchor(240, topY));
    case 'r':
      return buildContinuousLowerR(env);
    case 's':
      return finishDirect(
        name,
        [makeSCurve({ x0: 0, width: 405, yBottom: -ov, yTop: xH + ov, vStem: v, hStem: h, contrast: p.contrast })],
        env
      );
    case 't':
      return buildContinuousLowerT(env);
    case 'v':
      return buildContinuousV('v', 455, xH, lowDiagThick, lowDiagThin, ov, env);
    case 'w':
      return buildContinuousW('w', 645, xH, lowDiagThick, lowDiagThin, ov, env);
    case 'x': {
      const W = 445;
      const thick = makeHorizontalCutDiagonal(W - lowDiagThick * 0.62, 0, lowDiagThick * 0.62, xH, lowDiagThick);
      const thin = makeHorizontalCutDiagonal(lowDiagThin * 0.62, 0, W - lowDiagThin * 0.62, xH, lowDiagThin);
      return finishMerged(name, [[thick], [thin]], env);
    }
    case 'y':
      return buildContinuousLowerY(env);
    case 'z':
      return buildContinuousZ('z', 415, xH, h, lowDiagThick, env, 0.72);
    default:
      return null;
  }
}

function buildDigits(name: string, env: Env): BuiltGlyph | null {
  const { p, V, H, ov, cap, diagThick } = env;
  const dV = V * 0.95;
  const dH = H * 0.94;
  const { ext, footH, bracketH } = serifMetrics(p, cap, 0.95);

  switch (name) {
    case 'zero':
      return finishDirect(name, makeOvalRing(258, cap / 2, 258, cap / 2 + ov, dV * 1.03, dH * 0.96, 0.6), env);
    case 'one': {
      const stemL = 148;
      const stemR = stemL + dV;
      const pb = new PathBuilder();
      pb.M(ext >= 1.5 ? stemL - ext : stemL, 0);
      traceRightEdgeUp(pb, stemR, 0, cap, p, true, false, 1.1);
      pb.L(stemL - 12, cap);
      pb.L(16, cap - dH * 1.48);
      pb.L(16, cap - dH * 2.38);
      pb.L(stemL, cap - dH * 1.25);
      if (ext >= 1.5) {
        pb.L(stemL, bracketH);
        pb.C(stemL, footH + (bracketH - footH) * 0.56, stemL - ext * 0.32, footH + (bracketH - footH) * 0.14, stemL - ext, footH);
      } else {
        pb.L(stemL, 0);
      }
      return finishDirect(name, [pb.close('ccw')], env);
    }
    case 'two': {
      // Continuous twist-free sculpted '2' (1 CCW outer contour, ZERO booleans):
      // Outer upper-right wall sweeps down-left to RIGHT of diagonal (top of base bar at x=142, y=dH);
      // Inner upper-right wall sweeps down-left to LEFT outer edge (x=0, y=dH -> y=0).
      const W = 478;
      const yTop = cap + ov;
      const yInTop = yTop - dH * 0.96;
      const yArchFlank = cap - 190;
      const beak = ext >= 1.5 ? Math.min(p.serif * 0.8, 30) : 0;
      const xFootIn = Math.max(132, Math.round(dV * 1.48));
      const pb = new PathBuilder();
      pb.M(0, 0);
      pb.L(W, 0);
      pb.L(W, dH + beak);
      if (beak > 0) {
        pb.L(W - 22, dH + beak);
        pb.C(W - 36, dH + beak * 0.25, W - 70, dH, W - 102, dH);
      }
      pb.L(xFootIn, dH);
      // RIGHT/LOWER wall of diagonal sweeping up-right to OUTER right flank of arch
      pb.C(xFootIn + 142, 184, W, 314, W, yArchFlank);
      // Outer top arch -> upper-left outer terminal
      pb.C(W, yTop - 44, W * 0.78, yTop, W * 0.5, yTop);
      pb.C(W * 0.24, yTop, 32, yTop - 32, 26, cap - 160);
      pb.L(116, cap - 170);
      // Inner top arch -> INNER right flank -> LEFT/UPPER wall of diagonal down to (0, dH)
      pb.C(122, yInTop - 26, W * 0.28, yInTop, W * 0.49, yInTop);
      pb.C(W * 0.68, yInTop, W - dV, yInTop - 26, W - dV, yArchFlank);
      pb.C(W - dV, 356, 178, 224, 0, dH * 1.15);
      return finishDirect(name, [pb.close('ccw')], env);
    }
    case 'three': {
      // Continuous parametric '3' (1 CCW outer contour, ZERO booleans)
      const W = 470;
      const yTop = cap + ov;
      const yBot = -ov;
      const midY = Math.round(cap * 0.53);
      const yUpFlank = Math.round(midY + (yTop - midY) * 0.5);
      const yLoFlank = Math.round(yBot + (midY - yBot) * 0.48);
      const xWaistOut = W * 0.68;
      const xWaistIn = W * 0.36;
      const midHalf = Math.round(dH * 0.46);
      const yTopIn = yTop - dH * 0.94;
      const yBotIn = yBot + dH * 0.96;

      const pb = new PathBuilder();
      pb.M(28, cap - 135);
      pb.C(42, yTop - 16, W * 0.28, yTop, W * 0.48, yTop);
      pb.C(W * 0.78, yTop, W - 18, yTop - 38, W - 18, yUpFlank);
      pb.C(W - 18, midY + 46, xWaistOut + 52, midY + 12, xWaistOut, midY + 2);
      pb.C(xWaistOut + 64, midY - 12, W, midY - 56, W, yLoFlank);
      pb.C(W, yBot + 42, W * 0.76, yBot, W * 0.46, yBot);
      pb.C(W * 0.18, yBot, 22, 54, 16, 148);
      pb.L(16 + dV * 0.92, 156);
      pb.C(16 + dV * 0.92, yBotIn + 36, W * 0.28, yBotIn, W * 0.46, yBotIn);
      pb.C(W * 0.68, yBotIn, W - dV, yBotIn + 28, W - dV, yLoFlank);
      pb.C(W - dV, midY - midHalf - 24, W * 0.68, midY - midHalf, xWaistIn, midY - midHalf);
      pb.L(xWaistIn, midY + midHalf);
      pb.C(W * 0.66, midY + midHalf, W - 18 - dV * 0.96, midY + midHalf + 22, W - 18 - dV * 0.96, yUpFlank);
      pb.C(W - 18 - dV * 0.96, yTopIn - 24, W * 0.68, yTopIn, W * 0.48, yTopIn);
      pb.C(W * 0.28, yTopIn, 114, yTopIn - 20, 110, cap - 142);
      return finishDirect(name, [pb.close('ccw')], env);
    }
    case 'four': {
      // Continuous parametric '4' (1 CCW outer + 1 CW counter, exact parallel diagonal thickness)
      const W = 520;
      const stemL = W - dV - 72;
      const stemR = stemL + dV;
      const barY = Math.round(cap * 0.27);
      const barH = Math.round(dH * 0.96);
      const barTop = barY + barH;
      const diagDx = stemL - 24;
      const diagDy = cap - barTop;
      const diagTarget = Math.round(dH + (dV - dH) * 0.45);
      const dHW = (diagTarget * Math.hypot(diagDx, diagDy)) / Math.max(1, diagDy);
      const xInBot = Math.min(stemL - 36, dHW);
      const yInApex = Math.min(cap - dH * 1.4, barTop + ((stemL - xInBot) * diagDy) / Math.max(1, diagDx));

      const outer = new PathBuilder();
      outer.M(ext >= 1.5 ? stemL - ext : stemL, 0);
      if (ext >= 1.5) {
        outer.L(stemR + ext, 0);
        outer.L(stemR + ext, footH);
        outer.C(stemR + ext * 0.32, footH + (bracketH - footH) * 0.14, stemR, footH + (bracketH - footH) * 0.56, stemR, bracketH);
      } else {
        outer.L(stemR, 0);
      }
      outer.L(stemR, barY);
      outer.L(W, barY);
      outer.L(W, barTop);
      outer.L(stemR, barTop);
      outer.L(stemR, cap);
      outer.L(stemL - 24, cap);
      outer.L(0, barTop);
      outer.L(0, barY);
      outer.L(stemL, barY);
      if (ext >= 1.5) {
        outer.L(stemL, bracketH);
        outer.C(stemL, footH + (bracketH - footH) * 0.56, stemL - ext * 0.32, footH + (bracketH - footH) * 0.14, stemL - ext, footH);
      } else {
        outer.L(stemL, 0);
      }

      const counter = new PathBuilder()
        .M(xInBot, barTop)
        .L(stemL, yInApex)
        .L(stemL, barTop)
        .close('cw');

      return finishDirect(name, [outer.close('ccw'), counter], env);
    }
    case 'five': {
      // Continuous parametric '5' (1 CCW outer contour, ZERO booleans, ZERO micro-segments!)
      const W = 480;
      const yBot = -ov;
      const yBowlTop = Math.round(cap * 0.61);
      const yBowlCy = Math.round((yBowlTop + yBot) / 2);
      const bowlRy = (yBowlTop - yBot) / 2;
      const yInTop = yBowlTop - dH * 0.94;
      const yInBot = yBot + dH * 0.96;
      const iRy = (yInTop - yInBot) / 2;
      const xNeckTopL = 62;
      const xNeckBotL = 42;
      const xNeckTopR = xNeckTopL + dV * 0.92;
      const xNeckBotR = xNeckBotL + dV * 0.92;
      const xTermOut = 18;
      const yTermOut = 152;
      const xTermIn = xTermOut + dV * 0.94;
      const yTermIn = yTermOut + dH * 0.12;

      const pb = new PathBuilder();
      pb.M(xNeckTopL, cap);
      pb.L(W - 24, cap);
      pb.L(W - 24, cap - dH);
      pb.L(xNeckTopR, cap - dH);
      pb.L(xNeckBotR, yBowlTop - 16);
      // Smoothly transition from neck into upper outer curve of lower bowl -> right -> bottom -> left terminal
      pb.C(xNeckBotR + 42, yBowlTop + 4, W * 0.56, yBowlTop, W * 0.56, yBowlTop);
      pb.C(W * 0.82, yBowlTop, W, yBowlCy + bowlRy * 0.58, W, yBowlCy);
      pb.C(W, yBowlCy - bowlRy * 0.58, W * 0.8, yBot, W * 0.48, yBot);
      pb.C(W * 0.18, yBot, xTermOut, 62, xTermOut, yTermOut);
      pb.L(xTermIn, yTermIn);
      pb.C(xTermIn, yInBot + 36, W * 0.28, yInBot, W * 0.48, yInBot);
      pb.C(W * 0.72, yInBot, W - dV, yBowlCy - iRy * 0.56, W - dV, yBowlCy);
      pb.C(W - dV, yBowlCy + iRy * 0.56, W * 0.72, yInTop, W * 0.5, yInTop);
      pb.C(W * 0.28, yInTop, xNeckBotL + 42, yInTop - 10, xNeckBotL, yInTop - 44);
      return finishDirect(name, [pb.close('ccw')], env);
    }
    case 'six': {
      // Continuous parametric '6' (1 CCW outer + 1 CW lower counter, ZERO booleans)
      const W = 490;
      const yTop = cap + ov;
      const yBot = -ov;
      const yBowlTop = Math.round(cap * 0.59);
      const yBowlCy = Math.round((yBowlTop + yBot) / 2);
      const bowlRy = (yBowlTop - yBot) / 2;
      const xInL = dV;
      const yInTop = yTop - dH * 0.94;

      const outer = new PathBuilder();
      outer.M(W - 38, cap - 116);
      outer.C(W - 56, yTop - 16, W * 0.72, yTop, W * 0.54, yTop);
      outer.C(W * 0.18, yTop, 0, cap - 140, 0, yBowlCy);
      outer.C(0, yBowlCy - bowlRy * 0.6, W * 0.2, yBot, W * 0.5, yBot);
      outer.C(W * 0.8, yBot, W, yBowlCy - bowlRy * 0.58, W, yBowlCy);
      outer.C(W, yBowlCy + bowlRy * 0.58, W * 0.8, yBowlTop, W * 0.52, yBowlTop);
      outer.C(W * 0.3, yBowlTop, xInL + 26, yBowlTop - 20, xInL, yBowlTop - 72);
      // Inner arch rising smoothly to upper-right inner terminal
      outer.C(xInL, cap - 135, W * 0.3, yInTop, W * 0.54, yInTop);
      outer.C(W * 0.68, yInTop, W - 122, yInTop - 16, W - 122, cap - 128);

      const iR = W - dV;
      const iBot = yBot + dH * 0.94;
      const iTop = yBowlTop - dH * 0.92;
      const iCy = (iTop + iBot) / 2;
      const iRy = (iTop - iBot) / 2;
      const counter = reverseContour(ellipseContour((xInL + iR) / 2, iCy, (iR - xInL) / 2, iRy, 0.58));

      return finishDirect(name, [outer.close('ccw'), counter], env);
    }
    case 'seven': {
      // Continuous parametric '7' (1 CCW outer contour, ZERO booleans, ZERO stair-step!)
      const W = 475;
      const beak = ext >= 1.5 ? Math.min(p.serif * 0.8, 30) : 0;
      const dLen = Math.hypot(W * 0.62, cap - dH);
      const dHW = (diagThick * 0.95 * dLen) / (cap - dH);
      const xBotL = W * 0.24;
      const xBotR = xBotL + dHW;

      const pb = new PathBuilder();
      pb.M(xBotL, 0);
      pb.L(xBotR, 0);
      pb.L(W, cap - dH);
      pb.L(W, cap);
      pb.L(0, cap);
      if (beak > 0) {
        pb.L(0, cap - dH - beak);
        pb.L(22, cap - dH - beak);
        pb.C(38, cap - dH - beak * 0.25, 72, cap - dH, 106, cap - dH);
      } else {
        pb.L(0, cap - dH);
      }
      pb.L(W - dHW, cap - dH);
      return finishDirect(name, [pb.close('ccw')], env);
    }
    case 'eight': {
      // Continuous parametric '8' with rounded outer waist (1 CCW outer + 2 CW oval counters)
      const W = 490;
      const mid = W / 2;
      const yTop = cap + ov;
      const yBot = -ov;
      const midY = Math.round(cap * 0.53);
      const upRx = W * 0.45;
      const loRx = W * 0.5;
      const upCy = (yTop + midY) / 2;
      const upRy = (yTop - midY) / 2;
      const loCy = (midY + yBot) / 2;
      const loRy = (midY - yBot) / 2;
      const waistHalf = W * 0.3;

      const outer = new PathBuilder()
        .M(mid, yTop)
        .C(mid - upRx * 0.6, yTop, mid - upRx, upCy + upRy * 0.56, mid - upRx, upCy)
        .C(mid - upRx, upCy - upRy * 0.56, mid - waistHalf - 34, midY + 26, mid - waistHalf, midY)
        .C(mid - waistHalf - 40, midY - 28, mid - loRx, loCy + loRy * 0.56, mid - loRx, loCy)
        .C(mid - loRx, loCy - loRy * 0.56, mid - loRx * 0.6, yBot, mid, yBot)
        .C(mid + loRx * 0.6, yBot, mid + loRx, loCy - loRy * 0.56, mid + loRx, loCy)
        .C(mid + loRx, loCy + loRy * 0.56, mid + waistHalf + 40, midY - 28, mid + waistHalf, midY)
        .C(mid + waistHalf + 34, midY + 26, mid + upRx, upCy - upRy * 0.56, mid + upRx, upCy)
        .C(mid + upRx, upCy + upRy * 0.56, mid + upRx * 0.6, yTop, mid, yTop)
        .close('ccw');

      const upCounter = reverseContour(
        ellipseContour(mid, upCy, Math.max(24, upRx - dV * 0.96), Math.max(24, upRy - dH * 0.72), 0.57)
      );
      const loCounter = reverseContour(
        ellipseContour(mid, loCy, Math.max(24, loRx - dV * 1.02), Math.max(24, loRy - dH * 0.76), 0.58)
      );
      return finishDirect(name, [outer, upCounter, loCounter], env);
    }
    case 'nine': {
      const six = buildDigits('six', { ...env, p: { ...p, slant: 0 } })!;
      const box = computeContoursBBox(six.contours)!;
      const rotated = rotateContours(six.contours, 180, {
        x: (box.minX + box.maxX) / 2,
        y: cap / 2,
      });
      return finishDirect(name, rotated, env);
    }
    default:
      return null;
  }
}

function buildPunctuationAndMarks(name: string, env: Env): BuiltGlyph | null {
  const { p, V, H, v, h, ov, cap, xH, desc } = env;
  const dotR = Math.max(V * 0.54, 46);

  switch (name) {
    case '.notdef': {
      const outer = rectContour(50, 0, 440, cap);
      const inner = reverseContour(rectContour(108, 58, 324, cap - 116));
      return finishDirect(name, [outer, inner], env);
    }
    case 'space':
    case 'nbspace':
      return { contours: [], emptyAdvance: 260 };
    case 'period':
      return finishDirect(name, [ellipseContour(dotR, dotR - ov * 0.35, dotR, dotR)], env);
    case 'comma': {
      // Continuous smooth teardrop comma (ZERO booleans, ZERO kinks)
      const cx = dotR + 22;
      const cy = dotR;
      const pb = new PathBuilder()
        .M(cx, cy + dotR)
        .C(cx - dotR * 0.58, cy + dotR, cx - dotR, cy + dotR * 0.58, cx - dotR, cy)
        .C(cx - dotR, cy - dotR * 0.55, cx - dotR * 0.48, cy - dotR, cx + 2, cy - dotR)
        .C(cx - 2, -38, cx - 22, -84, 10, -118)
        .L(36, -152)
        .C(cx + dotR * 0.72, -104, cx + dotR, -28, cx + dotR, cy)
        .C(cx + dotR, cy + dotR * 0.58, cx + dotR * 0.58, cy + dotR, cx, cy + dotR)
        .close('ccw');
      return finishDirect(name, [pb], env);
    }
    case 'colon':
      return finishDirect(name, [ellipseContour(dotR, dotR, dotR, dotR), ellipseContour(dotR, xH - dotR, dotR, dotR)], env);
    case 'semicolon': {
      const comma = buildPunctuationAndMarks('comma', { ...env, p: { ...p, slant: 0 } })!;
      const top = ellipseContour(dotR + 22, xH - dotR, dotR, dotR);
      return finishDirect(name, [...comma.contours, top], env);
    }
    case 'exclam': {
      const dot = ellipseContour(dotR, dotR - ov * 0.3, dotR, dotR);
      const blade = polygonContour([
        { x: dotR - V * 0.34, y: dotR * 2 + 78 },
        { x: dotR + V * 0.34, y: dotR * 2 + 78 },
        { x: dotR + V * 0.54, y: cap },
        { x: dotR - V * 0.54, y: cap },
      ]);
      return finishDirect(name, [dot, blade], env);
    }
    case 'exclamdown': {
      const ex = buildPunctuationAndMarks('exclam', { ...env, p: { ...p, slant: 0 } })!;
      const box = computeContoursBBox(ex.contours)!;
      const flipped = rotateContours(ex.contours, 180, {
        x: (box.minX + box.maxX) / 2,
        y: (box.minY + box.maxY) / 2,
      });
      const fBox = computeContoursBBox(flipped)!;
      const targetTop = Math.min(xH + 15, desc + 25 + fBox.height);
      return finishDirect(name, translateContours(flipped, 0, targetTop - fBox.maxY), env);
    }
    case 'question': {
      // Continuous parametric question mark (1 CCW hook + 1 CCW dot, ZERO booleans)
      const W = 430;
      const cx = W * 0.48;
      const yTop = cap + ov;
      const yInTop = yTop - H * 0.94;
      const stemW = V * 0.88;
      const stemL = cx - stemW / 2;
      const stemR = cx + stemW / 2;
      const stemBot = dotR * 2 + 76;

      const hook = new PathBuilder()
        .M(28, cap - 172)
        .C(34, yTop - 28, W * 0.24, yTop, W * 0.5, yTop)
        .C(W * 0.8, yTop, W, yTop - 42, W, cap - 178)
        .C(W, cap - 304, stemR, 354, stemR, stemBot)
        .L(stemL, stemBot)
        .C(stemL, 382, W - V, cap - 284, W - V, cap - 178)
        .C(W - V, yInTop - 24, W * 0.68, yInTop, W * 0.5, yInTop)
        .C(W * 0.28, yInTop, 118, yInTop - 22, 114, cap - 176)
        .close('ccw');
      const dot = ellipseContour(cx, dotR - ov * 0.3, dotR, dotR);
      return finishDirect(name, [dot, hook], env);
    }
    case 'questiondown': {
      const q = buildPunctuationAndMarks('question', { ...env, p: { ...p, slant: 0 } })!;
      const box = computeContoursBBox(q.contours)!;
      const flipped = rotateContours(q.contours, 180, {
        x: (box.minX + box.maxX) / 2,
        y: (box.minY + box.maxY) / 2,
      });
      const fBox = computeContoursBBox(flipped)!;
      const targetTop = Math.min(xH + 15, desc + 25 + fBox.height);
      return finishDirect(name, translateContours(flipped, 0, targetTop - fBox.maxY), env);
    }
    case 'hyphen':
      return finishDirect(name, [rectContour(0, Math.round(xH * 0.52 - H * 0.45), 290, H * 0.92)], env);
    case 'underscore':
      return finishDirect(name, [rectContour(0, -110, 480, H * 0.72)], env);
    case 'plus': {
      const s = 380;
      const cy = Math.round(cap * 0.44);
      const t = H * 0.92;
      return finishMerged(name, [[rectContour(0, cy - t / 2, s, t)], [rectContour(s / 2 - t / 2, cy - s / 2, t, s)]], env);
    }
    case 'equal': {
      const w = 390;
      const t = H * 0.86;
      const cy = Math.round(cap * 0.44);
      return finishDirect(name, [rectContour(0, cy + 56, w, t), rectContour(0, cy - 56 - t, w, t)], env);
    }
    case 'slash':
      return finishDirect(name, [makeHorizontalCutDiagonal(45, desc + 40, 310, cap + 30, H * 0.96)], env);
    case 'backslash':
      return finishDirect(name, [makeHorizontalCutDiagonal(310, desc + 40, 45, cap + 30, H * 0.96)], env);
    case 'bar':
      return finishDirect(name, [rectContour(0, desc + 20, H * 0.9, cap - desc + 10)], env);
    case 'parenleft': {
      const yTop = cap + 30;
      const yBot = desc + 20;
      const t = Math.max(46, V * 0.74);
      const pb = new PathBuilder()
        .M(186, yTop)
        .C(48, yTop - 165, 48, yBot + 165, 186, yBot)
        .L(186 + t * 0.72, yBot)
        .C(48 + t, yBot + 165, 48 + t, yTop - 165, 186 + t * 0.72, yTop)
        .close('ccw');
      return finishDirect(name, [pb], env);
    }
    case 'parenright': {
      const pl = buildPunctuationAndMarks('parenleft', { ...env, p: { ...p, slant: 0 } })!;
      const box = computeContoursBBox(pl.contours)!;
      return finishDirect(name, mirrorContours(pl.contours, 'x', (box.minX + box.maxX) / 2), env);
    }
    case 'bracketleft': {
      const w = 205;
      const t = Math.max(44, H * 0.88);
      const yTop = cap + 30;
      const yBot = desc + 20;
      const pb = new PathBuilder()
        .M(0, yBot)
        .L(w, yBot)
        .L(w, yBot + t)
        .L(t, yBot + t)
        .L(t, yTop - t)
        .L(w, yTop - t)
        .L(w, yTop)
        .L(0, yTop)
        .close('ccw');
      return finishDirect(name, [pb], env);
    }
    case 'bracketright': {
      const bl = buildPunctuationAndMarks('bracketleft', { ...env, p: { ...p, slant: 0 } })!;
      const box = computeContoursBBox(bl.contours)!;
      return finishDirect(name, mirrorContours(bl.contours, 'x', (box.minX + box.maxX) / 2), env);
    }
    case 'braceleft': {
      const yTop = cap + 25;
      const yBot = desc + 25;
      const midY = Math.round((yTop + yBot) / 2);
      const t = Math.max(44, Math.min(72, V * 0.68));
      const hT = Math.max(38, Math.min(64, H * 0.66));
      const xTip = 24;
      const xStem = 116;
      const xEnd = 228;
      const brace = new PathBuilder()
        .M(xEnd, yTop)
        .C(xStem + 20, yTop, xStem, yTop - 36, xStem, yTop - 110)
        .L(xStem, midY + 95)
        .C(xStem, midY + 38, xTip + 48, midY + hT * 0.55, xTip, midY + hT * 0.45)
        .L(xTip, midY - hT * 0.45)
        .C(xTip + 48, midY - hT * 0.55, xStem, midY - 38, xStem, midY - 95)
        .L(xStem, yBot + 110)
        .C(xStem, yBot + 36, xStem + 20, yBot, xEnd, yBot)
        .L(xEnd, yBot + hT)
        .C(xStem + t + 14, yBot + hT, xStem + t, yBot + hT + 20, xStem + t, yBot + 110)
        .L(xStem + t, midY - 90)
        .C(xStem + t, midY - 26, xTip + t + 32, midY - 4, xTip + t * 0.9, midY)
        .C(xTip + t + 32, midY + 4, xStem + t, midY + 26, xStem + t, midY + 90)
        .L(xStem + t, yTop - 110)
        .C(xStem + t, yTop - hT - 20, xStem + t + 14, yTop - hT, xEnd, yTop - hT)
        .close('ccw');
      return finishDirect(name, [brace], env);
    }
    case 'braceright': {
      const bl = buildPunctuationAndMarks('braceleft', { ...env, p: { ...p, slant: 0 } })!;
      const box = computeContoursBBox(bl.contours)!;
      return finishDirect(name, mirrorContours(bl.contours, 'x', (box.minX + box.maxX) / 2), env);
    }
    case 'quotesingle':
      return finishDirect(
        name,
        [
          polygonContour([
            { x: 12, y: cap - 210 },
            { x: 12 + V * 0.45, y: cap - 210 },
            { x: 12 + V * 0.65, y: cap },
            { x: 0, y: cap },
          ]),
        ],
        env
      );
    case 'quotedbl': {
      const q1 = polygonContour([
        { x: 12, y: cap - 210 },
        { x: 12 + V * 0.45, y: cap - 210 },
        { x: 12 + V * 0.65, y: cap },
        { x: 0, y: cap },
      ]);
      const gap = Math.round(V * 0.95 + 48);
      return finishDirect(name, [q1, ...translateContours([q1], gap, 0)], env);
    }
    case 'less':
      return finishDirect(name, [makeHorizontalChevron(20, 365, Math.round(cap * 0.44), 185, H * 0.88)], env);
    case 'greater':
      return finishDirect(name, [makeHorizontalChevron(365, 20, Math.round(cap * 0.44), 185, H * 0.88)], env);
    case 'guillemotleft': {
      const cy = Math.round(xH * 0.5);
      const t = Math.max(42, h * 0.88);
      return finishDirect(
        name,
        [makeHorizontalChevron(16, 184, cy, 150, t), makeHorizontalChevron(204, 372, cy, 150, t)],
        env
      );
    }
    case 'guillemotright': {
      const cy = Math.round(xH * 0.5);
      const t = Math.max(42, h * 0.88);
      return finishDirect(
        name,
        [makeHorizontalChevron(184, 16, cy, 150, t), makeHorizontalChevron(372, 204, cy, 150, t)],
        env
      );
    }
    case 'Euro': {
      const body = translateContours(
        [makeOpenC({ rx: 278, ry: cap / 2 + ov, cy: cap / 2, vStem: V * 1.02, hStem: H * 0.94, gapAngleDeg: 34 })],
        65,
        0
      );
      const barH = Math.max(38, H * 0.78);
      const cy = cap / 2;
      const b1 = rectContour(0, cy + 48, 488, barH);
      const b2 = rectContour(0, cy - 48 - barH, 448, barH);
      return finishMerged(name, [body, [b1], [b2]], env);
    }
    case 'ordmasculine': {
      const rx = 148;
      const ry = 165;
      const cy = cap - ry + ov * 0.5;
      const ring = makeOvalRing(rx, cy, rx, ry, v * 0.76, h * 0.74, 0.58);
      const bar = rectContour(14, cy - ry - 78, rx * 2 - 28, Math.max(32, h * 0.62));
      return finishDirect(name, [...ring, bar], env);
    }
    case 'ordfeminine': {
      // Crisp superscript 'a' natively proportioned to match ordmasculine (~316w x 330h).
      const miniEnv: Env = {
        ...env,
        p: { ...p, slant: 0, serif: 0 },
        v: Math.max(52, v * 0.72),
        h: Math.max(36, h * 0.72),
        xH: 330,
        ov: 6,
      };
      const aBuilt = buildContinuousLowerA(miniEnv, 316);
      const placed = translateContours(aBuilt.contours, 0, cap - 330);
      const box = computeContoursBBox(placed)!;
      const bar = rectContour(box.minX + 10, box.minY - 76, box.width - 20, Math.max(32, h * 0.62));
      return finishDirect(name, [...placed, bar], env);
    }
    case 'numbersign': {
      const t = Math.max(44, H * 0.84);
      const s1 = makeHorizontalCutDiagonal(110, 40, 185, cap - 30, t);
      const s2 = makeHorizontalCutDiagonal(305, 40, 380, cap - 30, t);
      const b1 = rectContour(24, Math.round(cap * 0.62), 450, t);
      const b2 = rectContour(0, Math.round(cap * 0.28), 450, t);
      return finishMerged(name, [[s1], [s2], [b1], [b2]], env);
    }
    case 'dollar': {
      const sBuilt = buildUppercase('S', { ...env, p: { ...p, slant: 0 } })!;
      const box = computeContoursBBox(sBuilt.contours)!;
      const cx = (box.minX + box.maxX) / 2;
      const bar = rectContour(cx - H * 0.42, -90, H * 0.84, cap + 180);
      return finishMerged(name, [sBuilt.contours, [bar]], env);
    }
    case 'percent': {
      const diag = makeHorizontalCutDiagonal(115, 0, 445, cap, H * 0.9);
      const r = 128;
      const topO = makeOvalRing(r, cap - r, r, r * 1.05, V * 0.68, H * 0.66, 0.58);
      const botO = makeOvalRing(560 - r, r, r, r * 1.05, V * 0.68, H * 0.66, 0.58);
      return finishDirect(name, [diag, ...topO, ...botO], env);
    }
    case 'ampersand':
      return buildContinuousAmpersand(env);
    case 'asterisk': {
      const cx = 170;
      const cy = cap - 155;
      const r = 148;
      const t = Math.max(36, H * 0.7);
      const parts: Contour[][] = [];
      for (let i = 0; i < 5; i++) {
        const a = (i * 72 + 90) * (Math.PI / 180);
        parts.push([makeDiagonalSegment({ x: cx, y: cy }, { x: cx + Math.cos(a) * r, y: cy + Math.sin(a) * r }, t)]);
      }
      return finishMerged(name, parts, env);
    }
    case 'at': {
      // Proper @ sign: outer ring flowing smoothly into the inner 'a' right stem and bowl.
      const rx = 318;
      const ry = cap / 2 + ov;
      const cx = rx;
      const cy = cap / 2;
      const tV = Math.max(46, V * 0.62);
      const tH = Math.max(36, H * 0.66);

      // Outer C-like ring open at lower-right (-46 deg) so the bridge meets the right flank cleanly
      const aBot = (-46 * Math.PI) / 180;
      const irx = rx - tV;
      const iry = ry - tH;
      const sup = 0.58;

      const xTailOut = cx + rx * Math.cos(aBot);
      const yTailOut = cy + ry * Math.sin(aBot);
      const xTailIn = cx + irx * Math.cos(aBot * 0.92);
      const yTailIn = cy + iry * Math.sin(aBot * 0.92);

      // Inner 'a' dimensions centered slightly left inside the ring
      const aL = cx - 172;
      const aR = cx + 114;
      const aStemL = aR - tV * 0.94;
      const aTop = cy + 162;
      const aBotY = cy - 138;
      const aCy = (aTop + aBotY) / 2;
      const aRy = (aTop - aBotY) / 2;
      const aCrown = aL + (aStemL - aL) * 0.56;

      // Continuous outer ring + connecting U-cup + inner 'a' right stem
      const outer = new PathBuilder()
        // Start at lower-right outer tail -> sweep CCW around bottom, left, top, right flank -> down into U-cup
        .M(xTailOut, yTailOut)
        .C(xTailOut - 65, cy - ry, cx + rx * 0.42, cy - ry, cx, cy - ry)
        .C(cx - rx * sup, cy - ry, cx - rx, cy - ry * sup, cx - rx, cy)
        .C(cx - rx, cy + ry * sup, cx - rx * sup, cy + ry, cx, cy + ry)
        .C(cx + rx * sup, cy + ry, cx + rx, cy + ry * sup, cx + rx, cy)
        // Outer right flank descends smoothly into the lower-right cup beneath the inner 'a' stem
        .C(cx + rx, cy - 145, aR + 102, aBotY - 12, aR + 48, aBotY - 12)
        .C(aR + 2, aBotY - 12, aStemL + 10, aBotY + 2, aStemL, aBotY + 26)
        // Inner 'a' outer bowl: sweep bottom -> left -> top -> back to top of 'a' right stem
        .C(aStemL - 26, aBotY + 2, aCrown + 30, aBotY, aCrown, aBotY)
        .C(aL + (aCrown - aL) * 0.36, aBotY, aL, aCy - aRy * 0.58, aL, aCy)
        .C(aL, aCy + aRy * 0.58, aL + (aCrown - aL) * 0.36, aTop, aCrown, aTop)
        .C(aCrown + 36, aTop, aStemL - 28, aTop - 8, aStemL, aTop - 42)
        .L(aStemL, aTop)
        .L(aR, aTop)
        // Right side of inner 'a' stem descends -> turns up smoothly into the inner right wall of outer ring!
        .L(aR, aBotY + 52)
        .C(aR, aBotY + 28, aR + 20, aBotY + tH * 0.85, aR + 46, aBotY + tH * 0.85)
        .C(aR + 82, aBotY + tH * 0.85, cx + irx, cy - 115, cx + irx, cy)
        // Inner ring wall sweeps CW around top -> left -> bottom -> inner lower-right tail
        .C(cx + irx, cy + iry * 0.57, cx + irx * 0.57, cy + iry, cx, cy + iry)
        .C(cx - irx * 0.57, cy + iry, cx - irx, cy + iry * 0.57, cx - irx, cy)
        .C(cx - irx, cy - iry * 0.57, cx - irx * 0.57, cy - iry, cx, cy - iry)
        .C(cx + irx * 0.42, cy - iry, xTailIn - 50, cy - iry, xTailIn, yTailIn)
        .close('ccw');

      // Inner 'a' counter (CW)
      const iL = aL + tV * 0.96;
      const iR = aStemL - 3;
      const iTop = aTop - tH * 0.96;
      const iBot = aBotY + tH * 0.96;
      const iRy = (iTop - iBot) / 2;
      const iCrown = iL + (iR - iL) * 0.54;
      const counter = new PathBuilder()
        .M(iR, iTop - 32)
        .L(iR, iBot + 28)
        .C(iR - 22, iBot + 4, iCrown + 24, iBot, iCrown, iBot)
        .C(iL + (iCrown - iL) * 0.38, iBot, iL, aCy - iRy * 0.56, iL, aCy)
        .C(iL, aCy + iRy * 0.56, iL + (iCrown - iL) * 0.38, iTop, iCrown, iTop)
        .C(iCrown + 24, iTop, iR - 22, iTop - 4, iR, iTop - 32)
        .close('cw');

      return finishDirect(name, [outer, counter], env);
    }
    // --- Standalone spacing marks (placed at true typographic heights) & reusable diacritic helpers ---
    case 'acute': {
      const yBase = Math.round(cap - 115);
      return finishDirect(name, translateContours([makeAcuteContour(v, h, 132)], 0, yBase), env, [
        { name: '_top', x: 0, y: yBase },
      ]);
    }
    case 'grave': {
      const yBase = Math.round(cap - 115);
      return finishDirect(name, translateContours(mirrorContours([makeAcuteContour(v, h, 132)], 'x', 0), 0, yBase), env, [
        { name: '_top', x: 0, y: yBase },
      ]);
    }
    case 'tildecomb':
      return finishDirect(name, [makeTildeContour(v, h, 265)], env, [{ name: '_top', x: 0, y: 0 }]);
    case 'asciitilde': {
      // Standalone spacing tilde centered at math/mid height (matching + and =).
      const raw = makeTildeContour(v * 1.05, h * 1.05, 360);
      const box = computeContoursBBox([raw])!;
      const targetCy = Math.round(cap * 0.44);
      const dy = targetCy - Math.round((box.minY + box.maxY) / 2);
      return finishDirect(name, translateContours([raw], 0, dy), env);
    }
    case 'dieresis': {
      const r = Math.max(38, v * 0.48);
      const gap = Math.max(76, r * 2.15);
      const yBase = Math.round(cap - Math.round(r * 2) + 8);
      return finishDirect(
        name,
        [ellipseContour(-gap / 2, yBase + r, r, r), ellipseContour(gap / 2, yBase + r, r, r)],
        env,
        [{ name: '_top', x: 0, y: yBase }]
      );
    }
    case 'circumflexcomb':
      return finishDirect(name, [makeCircumflexContour(v, h, 232, 132)], env, [{ name: '_top', x: 0, y: 0 }]);
    case 'asciicircum': {
      // Standalone spacing caret placed at cap height (NOT on baseline).
      const cH = 240;
      const yBase = Math.round(cap - cH + 10);
      const raw = makeCircumflexContour(v * 1.04, h * 1.02, 330, cH);
      return finishDirect(name, translateContours([raw], 0, yBase), env);
    }
    case 'cedilla': {
      const t = Math.max(28, h * 0.52);
      const pb = new PathBuilder()
        .M(-t * 0.48, 8)
        .L(t * 0.48, 8)
        .L(t * 0.38, -54)
        .C(56, -56, 74, -84, 74, -112)
        .C(74, -148, 42, -172, -6, -172)
        .C(-34, -172, -52, -162, -62, -148)
        .L(-44, -118)
        .C(-32, -128, -20, -134, -4, -134)
        .C(22, -134, 34, -124, 34, -110)
        .C(34, -96, 18, -86, -t * 0.48, -86)
        .close('ccw');
      return finishDirect(name, [pb], env, [{ name: '_bottom', x: 0, y: 0 }]);
    }
    case 'ring':
    case 'degree': {
      const r = name === 'ring' ? 68 : 96;
      const ring = makeOvalRing(0, r, r, r, v * 0.44, h * 0.44, 0.57);
      const placed = name === 'degree' ? translateContours(ring, r, cap - r * 2) : ring;
      return finishDirect(name, placed, env, name === 'ring' ? [{ name: '_top', x: 0, y: 0 }] : undefined);
    }
    case 'macron':
      return finishDirect(name, [rectContour(0, cap - H * 0.7, 300, H * 0.7)], env);
    case 'periodcentered':
      return finishDirect(name, [ellipseContour(dotR, Math.round(xH * 0.5), dotR, dotR)], env);
    default:
      return null;
  }
}

const ACCENTED_RECIPES: Record<string, { base: string; mark: string; baseAnchor: string; markAnchor: string }> = {
  Agrave: { base: 'A', mark: 'grave', baseAnchor: 'top', markAnchor: '_top' },
  Aacute: { base: 'A', mark: 'acute', baseAnchor: 'top', markAnchor: '_top' },
  Acircumflex: { base: 'A', mark: 'circumflexcomb', baseAnchor: 'top', markAnchor: '_top' },
  Atilde: { base: 'A', mark: 'tildecomb', baseAnchor: 'top', markAnchor: '_top' },
  Adieresis: { base: 'A', mark: 'dieresis', baseAnchor: 'top', markAnchor: '_top' },
  Aring: { base: 'A', mark: 'ring', baseAnchor: 'top', markAnchor: '_top' },
  Ccedilla: { base: 'C', mark: 'cedilla', baseAnchor: 'bottom', markAnchor: '_bottom' },
  Egrave: { base: 'E', mark: 'grave', baseAnchor: 'top', markAnchor: '_top' },
  Eacute: { base: 'E', mark: 'acute', baseAnchor: 'top', markAnchor: '_top' },
  Ecircumflex: { base: 'E', mark: 'circumflexcomb', baseAnchor: 'top', markAnchor: '_top' },
  Edieresis: { base: 'E', mark: 'dieresis', baseAnchor: 'top', markAnchor: '_top' },
  Igrave: { base: 'I', mark: 'grave', baseAnchor: 'top', markAnchor: '_top' },
  Iacute: { base: 'I', mark: 'acute', baseAnchor: 'top', markAnchor: '_top' },
  Icircumflex: { base: 'I', mark: 'circumflexcomb', baseAnchor: 'top', markAnchor: '_top' },
  Idieresis: { base: 'I', mark: 'dieresis', baseAnchor: 'top', markAnchor: '_top' },
  Ntilde: { base: 'N', mark: 'tildecomb', baseAnchor: 'top', markAnchor: '_top' },
  Ograve: { base: 'O', mark: 'grave', baseAnchor: 'top', markAnchor: '_top' },
  Oacute: { base: 'O', mark: 'acute', baseAnchor: 'top', markAnchor: '_top' },
  Ocircumflex: { base: 'O', mark: 'circumflexcomb', baseAnchor: 'top', markAnchor: '_top' },
  Otilde: { base: 'O', mark: 'tildecomb', baseAnchor: 'top', markAnchor: '_top' },
  Odieresis: { base: 'O', mark: 'dieresis', baseAnchor: 'top', markAnchor: '_top' },
  Ugrave: { base: 'U', mark: 'grave', baseAnchor: 'top', markAnchor: '_top' },
  Uacute: { base: 'U', mark: 'acute', baseAnchor: 'top', markAnchor: '_top' },
  Ucircumflex: { base: 'U', mark: 'circumflexcomb', baseAnchor: 'top', markAnchor: '_top' },
  Udieresis: { base: 'U', mark: 'dieresis', baseAnchor: 'top', markAnchor: '_top' },
  Yacute: { base: 'Y', mark: 'acute', baseAnchor: 'top', markAnchor: '_top' },
  agrave: { base: 'a', mark: 'grave', baseAnchor: 'top', markAnchor: '_top' },
  aacute: { base: 'a', mark: 'acute', baseAnchor: 'top', markAnchor: '_top' },
  acircumflex: { base: 'a', mark: 'circumflexcomb', baseAnchor: 'top', markAnchor: '_top' },
  atilde: { base: 'a', mark: 'tildecomb', baseAnchor: 'top', markAnchor: '_top' },
  adieresis: { base: 'a', mark: 'dieresis', baseAnchor: 'top', markAnchor: '_top' },
  aring: { base: 'a', mark: 'ring', baseAnchor: 'top', markAnchor: '_top' },
  ccedilla: { base: 'c', mark: 'cedilla', baseAnchor: 'bottom', markAnchor: '_bottom' },
  egrave: { base: 'e', mark: 'grave', baseAnchor: 'top', markAnchor: '_top' },
  eacute: { base: 'e', mark: 'acute', baseAnchor: 'top', markAnchor: '_top' },
  ecircumflex: { base: 'e', mark: 'circumflexcomb', baseAnchor: 'top', markAnchor: '_top' },
  edieresis: { base: 'e', mark: 'dieresis', baseAnchor: 'top', markAnchor: '_top' },
  igrave: { base: 'dotlessi', mark: 'grave', baseAnchor: 'top', markAnchor: '_top' },
  iacute: { base: 'dotlessi', mark: 'acute', baseAnchor: 'top', markAnchor: '_top' },
  icircumflex: { base: 'dotlessi', mark: 'circumflexcomb', baseAnchor: 'top', markAnchor: '_top' },
  idieresis: { base: 'dotlessi', mark: 'dieresis', baseAnchor: 'top', markAnchor: '_top' },
  ntilde: { base: 'n', mark: 'tildecomb', baseAnchor: 'top', markAnchor: '_top' },
  ograve: { base: 'o', mark: 'grave', baseAnchor: 'top', markAnchor: '_top' },
  oacute: { base: 'o', mark: 'acute', baseAnchor: 'top', markAnchor: '_top' },
  ocircumflex: { base: 'o', mark: 'circumflexcomb', baseAnchor: 'top', markAnchor: '_top' },
  otilde: { base: 'o', mark: 'tildecomb', baseAnchor: 'top', markAnchor: '_top' },
  odieresis: { base: 'o', mark: 'dieresis', baseAnchor: 'top', markAnchor: '_top' },
  ugrave: { base: 'u', mark: 'grave', baseAnchor: 'top', markAnchor: '_top' },
  uacute: { base: 'u', mark: 'acute', baseAnchor: 'top', markAnchor: '_top' },
  ucircumflex: { base: 'u', mark: 'circumflexcomb', baseAnchor: 'top', markAnchor: '_top' },
  udieresis: { base: 'u', mark: 'dieresis', baseAnchor: 'top', markAnchor: '_top' },
  yacute: { base: 'y', mark: 'acute', baseAnchor: 'top', markAnchor: '_top' },
  ydieresis: { base: 'y', mark: 'dieresis', baseAnchor: 'top', markAnchor: '_top' },
};

function buildLatin1Extras(name: string, env: Env): BuiltGlyph | null {
  const { p, V, H, v, h, ov, cap, xH, asc, desc } = env;
  const noSlant = { ...env, p: { ...p, slant: 0 } };

  switch (name) {
    case 'AE': {
      // Dedicated continuous Æ ligature sharing one central vertical stem (ZERO overlap inside E!).
      const xStemL = 338;
      const xStemR = xStemL + V;
      const W = xStemR + 365;
      const WMid = xStemR + 312;
      const WTop = xStemR + 350;
      const barY = Math.round(cap * 0.27);
      const barH = Math.round(H * 0.9);
      const barTop = barY + barH;
      const midY = Math.round(cap * 0.49 - H * 0.45);
      const hMid = Math.round(H * 0.9);

      const dLen = Math.hypot(xStemL, cap);
      const lHW = (env.diagThin * dLen) / cap;
      const xBarBotL = lineXAtY(lHW, 0, xStemL + lHW * 0.45, cap, barY);
      const xBarTopL = lineXAtY(lHW, 0, xStemL + lHW * 0.45, cap, barTop);
      const yApexIn = Math.min(cap - H * 1.15, lineXAtY(0, lHW, cap, xStemL + lHW * 0.45, xStemL));
      const yInnerTop = Math.max(barTop + 90, Math.min(cap - H * 1.2, (cap * (xStemL - lHW)) / Math.max(1, xStemL - lHW * 0.55)));
      void yApexIn;

      const { ext } = serifMetrics(p, cap, 1);
      const beak = ext >= 1.5 ? Math.min(p.serif * 0.95, 34) : 0;
      const beakW = Math.max(18, Math.min(H * 0.55, p.serif * 0.72));
      const brkW = beak > 0 ? Math.min(115, beakW + p.serif * 1.3) : 0;

      const outer = new PathBuilder();
      outer.M(0, 0);
      outer.L(lHW, 0);
      outer.L(xBarBotL, barY);
      outer.L(xStemL, barY);
      outer.L(xStemL, 0);
      outer.L(W, 0);
      if (beak > 0) {
        outer.L(W, H + beak);
        outer.L(W - beakW, H + beak);
        outer.C(W - beakW - (brkW - beakW) * 0.18, H + beak * 0.35, W - beakW - (brkW - beakW) * 0.58, H, W - brkW, H);
      } else {
        outer.L(W, H);
      }
      outer.L(xStemR, H);
      outer.L(xStemR, midY);
      outer.L(WMid, midY);
      outer.L(WMid, midY + hMid);
      outer.L(xStemR, midY + hMid);
      outer.L(xStemR, cap - H);
      if (beak > 0) {
        outer.L(WTop - brkW, cap - H);
        outer.C(WTop - beakW - (brkW - beakW) * 0.58, cap - H, WTop - beakW - (brkW - beakW) * 0.18, cap - H - beak * 0.35, WTop - beakW, cap - H - beak);
        outer.L(WTop, cap - H - beak);
        outer.L(WTop, cap);
      } else {
        outer.L(WTop, cap - H);
        outer.L(WTop, cap);
      }
      outer.L(xStemL, cap);

      const counter = new PathBuilder()
        .M(xBarTopL, barTop)
        .L(xStemL, yInnerTop)
        .L(xStemL, barTop)
        .close('cw');

      return finishDirect(name, [outer.close('ccw'), counter], env);
    }
    case 'ae': {
      const noSerif = { ...noSlant, p: { ...noSlant.p, serif: 0 } };
      const a = buildContinuousLowerA(noSerif).contours;
      const e = translateContours(buildContinuousLowerE(noSerif).contours, 468 - v + 4, 0);
      return finishMerged(name, [a, e], env);
    }
    case 'Oslash': {
      const o = buildUppercase('O', noSlant)!.contours;
      const diag = makeHorizontalCutDiagonal(95, -55, 505, cap + 55, H * 0.9);
      return finishMerged(name, [o, [diag]], env);
    }
    case 'oslash': {
      const o = buildLowercase('o', noSlant)!.contours;
      const diag = makeHorizontalCutDiagonal(65, -50, 415, xH + 50, h * 0.88);
      return finishMerged(name, [o, [diag]], env);
    }
    case 'Eth': {
      const d = buildContinuousD(noSlant).contours;
      const bar = rectContour(-55, Math.round(cap * 0.48), 260, H * 0.88);
      return finishMerged(name, [d, [bar]], env);
    }
    case 'eth': {
      const o = buildLowercase('o', noSlant)!.contours;
      const slash = makeDiagonalSegment({ x: 145, y: xH + 45 }, { x: 420, y: asc - 45 }, h * 0.72);
      const neck = makeHorizontalCutDiagonal(355, xH - 85, 205, asc - 10, v * 0.82);
      return finishMerged(name, [o, [neck], [slash]], env);
    }
    case 'Thorn': {
      const W = 505;
      const yLo = Math.round(cap * 0.19);
      const yHi = Math.round(cap * 0.81);
      const cy = cap / 2;
      const ry = (yHi - yLo) / 2;
      const xB = V + 44;
      const outer = new PathBuilder();
      outer.M(0, 0);
      outer.L(V, 0);
      outer.L(V, yLo);
      outer.L(xB, yLo);
      outer.C(xB + (W - xB) * 0.6, yLo, W, cy - ry * 0.6, W, cy);
      outer.C(W, cy + ry * 0.6, xB + (W - xB) * 0.6, yHi, xB, yHi);
      outer.L(V, yHi);
      outer.L(V, cap);
      outer.L(0, cap);
      const iBot = yLo + H;
      const iTop = yHi - H;
      const iR = W - V;
      const counter = new PathBuilder()
        .M(V, iBot)
        .L(V, iTop)
        .L(xB, iTop)
        .C(xB + (iR - xB) * 0.58, iTop, iR, cy + (iTop - iBot) * 0.29, iR, cy)
        .C(iR, cy - (iTop - iBot) * 0.29, xB + (iR - xB) * 0.58, iBot, xB, iBot)
        .close('cw');
      return finishDirect(name, [outer.close('ccw'), counter], env);
    }
    case 'thorn':
      // Continuous unbroken stem from descender to ascender (zero cut / zero boolean gap!).
      return buildContinuousStemBowl('thorn', env);
    case 'germandbls': {
      const W = 468;
      const midY = Math.round(xH * 0.72);
      const outer = new PathBuilder()
        .M(0, 0)
        .L(v, 0)
        .L(v, asc - 140)
        .C(v, asc - 48, 128, asc - h, 200, asc - h)
        .C(286, asc - h, 336, asc - 52, 336, midY + 92)
        .C(336, midY + 28, 294, midY, 224, midY)
        .L(224, midY - h * 0.84)
        .C(318, midY - h * 0.84, 376, midY - 120, 376, xH * 0.34)
        .C(376, h - ov, 316, h - ov, 220, h - ov)
        .L(162, h - ov)
        .L(162, -ov)
        .L(230, -ov)
        .C(384, -ov, W, 62, W, xH * 0.34)
        .C(W, midY - 12, 412, midY + 14, 356, midY + 26)
        .C(402, midY + 52, 434, midY + 104, 434, midY + 178)
        .C(434, asc - 28, 338, asc + ov, 204, asc + ov)
        .C(78, asc + ov, 0, asc - 56, 0, asc - 160)
        .close('ccw');
      return finishDirect(name, [outer], env);
    }
    case 'cent': {
      const c = buildLowercase('c', noSlant)!.contours;
      const box = computeContoursBBox(c)!;
      const cx = (box.minX + box.maxX) / 2;
      const bar = rectContour(cx - h * 0.42, -90, h * 0.84, xH + 180);
      return finishMerged(name, [c, [bar]], env);
    }
    case 'sterling': {
      const f = buildContinuousLowerF(noSlant).contours;
      const bot = rectContour(20, 0, 420, H);
      return finishMerged(name, [f, [bot]], env);
    }
    case 'yen': {
      const y = buildContinuousY(noSlant).contours;
      const b1 = rectContour(60, Math.round(cap * 0.36), 420, H * 0.78);
      const b2 = rectContour(60, Math.round(cap * 0.18), 420, H * 0.78);
      return finishMerged(name, [y, [b1], [b2]], env);
    }
    case 'currency': {
      const cx = 240;
      const cy = Math.round(cap * 0.48);
      const ring = makeOvalRing(cx, cy, 165, 165, V * 0.72, H * 0.72, 0.58);
      const d1 = makeDiagonalSegment({ x: cx - 220, y: cy - 220 }, { x: cx + 220, y: cy + 220 }, H * 0.72);
      const d2 = makeDiagonalSegment({ x: cx - 220, y: cy + 220 }, { x: cx + 220, y: cy - 220 }, H * 0.72);
      const hole = ellipseContour(cx, cy, 165 - V * 0.72, 165 - H * 0.72, 0.57);
      return finishDirect(name, subtractContours(unionAllContours([ring, [d1], [d2]]), [hole]), env);
    }
    case 'brokenbar': {
      const t = H * 0.88;
      const mid = Math.round((cap + desc) / 2);
      return finishDirect(name, [rectContour(0, desc + 20, t, mid - desc - 60), rectContour(0, mid + 40, t, cap - mid - 10)], env);
    }
    case 'section': {
      // Balanced optical weight § section mark (180-deg symmetric double-S + tilted central oval counter).
      const W = 420;
      const mid = W / 2;
      const yTop = cap + ov;
      const yBot = desc + 35;
      const cy = Math.round((yTop + yBot) / 2);
      const R = yTop - cy; // ~442
      const tV = Math.max(46, Math.min(68, Math.round(V * 0.72)));
      const tH = Math.max(38, Math.min(58, Math.round(H * 0.8)));

      const px = (dx: number) => mid + dx;
      const py = (dy: number) => cy + dy;

      const outer = new PathBuilder()
        // Top-right outer tip -> over top crown -> upper-left outer belly -> upper-left waist
        .M(px(154), py(R - 102))
        .C(px(146), py(R - 22), px(96), py(R), px(0), py(R))
        .C(px(-108), py(R), px(-168), py(R - 46), px(-168), py(R - 138))
        .C(px(-168), py(R - 210), px(-144), py(162), px(-102), py(118))
        // Lower-left outer belly of central loop -> down into bottom-right inner curl
        .C(px(-156), py(82), px(-186), py(30), px(-186), py(-26))
        .C(px(-186), py(-94), px(-142), py(-140), px(-48), py(-174))
        .C(px(56), py(-212), px(106), py(-246), px(106), py(-(R - 132)))
        .C(px(106), py(-(R - tH - 18)), px(64), py(-(R - tH)), px(0), py(-(R - tH)))
        .C(px(-62), py(-(R - tH)), px(-94), py(-(R - tH - 22)), px(-100), py(-(R - 108)))
        // Bottom-left terminal cut -> exact 180-deg symmetric second half
        .L(px(-154), py(-(R - 102)))
        .C(px(-146), py(-(R - 22)), px(-96), py(-R), px(0), py(-R))
        .C(px(108), py(-R), px(168), py(-(R - 46)), px(168), py(-(R - 138)))
        .C(px(168), py(-(R - 210)), px(144), py(-162), px(102), py(-118))
        // Upper-right outer belly of central loop -> up into top-left inner curl
        .C(px(156), py(-82), px(186), py(-30), px(186), py(26))
        .C(px(186), py(94), px(142), py(140), px(48), py(174))
        .C(px(-56), py(212), px(-106), py(246), px(-106), py(R - 132))
        .C(px(-106), py(R - tH - 18), px(-64), py(R - tH), px(0), py(R - tH))
        .C(px(62), py(R - tH), px(94), py(R - tH - 22), px(100), py(R - 108))
        .close('ccw');

      // Tilted central counter (CW) concentrically inset by ~tV/tH from central loop walls
      const cRx = Math.max(58, 186 - tV - 4);
      const cRy = Math.max(58, 152 - tH);
      const counter = new PathBuilder()
        .M(px(-18), py(cRy))
        .C(px(58), py(cRy - 8), px(cRx), py(54), px(cRx), py(10))
        .C(px(cRx), py(-36), px(72), py(-cRy + 6), px(18), py(-cRy))
        .C(px(-58), py(-cRy + 8), px(-cRx), py(-54), px(-cRx), py(-10))
        .C(px(-cRx), py(36), px(-72), py(cRy - 6), px(-18), py(cRy))
        .close('cw');

      return finishDirect(name, [outer, counter], env);
    }
    case 'copyright':
    case 'registered': {
      const rx = 290;
      const ry = 290;
      const cx = rx;
      const cy = Math.round(cap * 0.5);
      const ring = makeOvalRing(cx, cy, rx, ry, V * 0.55, H * 0.55, 0.58);
      const miniEnv = { ...noSlant, p: { ...noSlant.p, serif: 0 } };
      const innerChar = name === 'copyright' ? buildUppercase('C', miniEnv)!.contours : buildContinuousR(miniEnv, false).contours;
      const scaled = scaleContours(innerChar, 0.48, 0.48);
      const sb = computeContoursBBox(scaled)!;
      const centered = translateContours(scaled, cx - (sb.minX + sb.maxX) / 2, cy - (sb.minY + sb.maxY) / 2);
      return finishDirect(name, [...ring, ...centered], env);
    }
    case 'logicalnot': {
      const t = H * 0.88;
      const y = Math.round(cap * 0.44);
      const pb = new PathBuilder()
        .M(0, y)
        .L(360 - t, y)
        .L(360 - t, y - 150)
        .L(360, y - 150)
        .L(360, y + t)
        .L(0, y + t)
        .close('ccw');
      return finishDirect(name, [pb], env);
    }
    case 'plusminus': {
      const plus = buildPunctuationAndMarks('plus', noSlant)!.contours;
      const bar = rectContour(0, 45, 380, H * 0.88);
      return finishDirect(name, [...translateContours(plus, 0, 55), bar], env);
    }
    case 'multiply': {
      const cy = Math.round(cap * 0.44);
      const r = 155;
      const t = H * 0.86;
      return finishMerged(
        name,
        [
          [makeDiagonalSegment({ x: 180 - r, y: cy - r }, { x: 180 + r, y: cy + r }, t)],
          [makeDiagonalSegment({ x: 180 - r, y: cy + r }, { x: 180 + r, y: cy - r }, t)],
        ],
        env
      );
    }
    case 'divide': {
      const cy = Math.round(cap * 0.44);
      const t = H * 0.86;
      const r = Math.max(44, V * 0.5);
      return finishDirect(
        name,
        [rectContour(0, cy - t / 2, 380, t), ellipseContour(190, cy + 145, r, r), ellipseContour(190, cy - 145, r, r)],
        env
      );
    }
    case 'mu': {
      const u = buildContinuousLowerN(noSlant).contours;
      const box = computeContoursBBox(u)!;
      const flipped = rotateContours(u, 180, { x: (box.minX + box.maxX) / 2, y: xH / 2 });
      const stem = makeStem(0, desc, xH, v, p, {});
      return finishMerged(name, [flipped, [stem]], env);
    }
    case 'paragraph': {
      // Continuous pilcrow ¶ (1 CCW outer contour, zero boolean micro-segments)
      const stemW = Math.round(V * 0.82);
      const hBar = Math.round(H * 0.85);
      const s1L = 210;
      const s1R = s1L + stemW;
      const s2L = 345;
      const s2R = s2L + stemW;
      const bowlR = 175;
      const bowlCy = cap - bowlR;
      const bowlBot = cap - bowlR * 2;
      const yFoot = desc + 30;
      const pb = new PathBuilder()
        .M(s1L, yFoot)
        .L(s1R, yFoot)
        .L(s1R, cap - hBar)
        .L(s2L, cap - hBar)
        .L(s2L, yFoot)
        .L(s2R, yFoot)
        .L(s2R, cap)
        .L(s1L, cap)
        .C(s1L - bowlR * 0.58, cap, s1L - bowlR, bowlCy + bowlR * 0.58, s1L - bowlR, bowlCy)
        .C(s1L - bowlR, bowlCy - bowlR * 0.58, s1L - bowlR * 0.58, bowlBot, s1L, bowlBot)
        .close('ccw');
      return finishDirect(name, [pb], env);
    }
    case 'onesuperior':
    case 'twosuperior':
    case 'threesuperior': {
      const miniEnv = { ...noSlant, p: { ...noSlant.p, serif: 0 } };
      const src = name === 'onesuperior' ? 'one' : name === 'twosuperior' ? 'two' : 'three';
      const d = buildDigits(src, miniEnv)!.contours;
      const scaled = translateContours(scaleContours(d, 0.56, 0.56), 0, cap - Math.round(cap * 0.56));
      return finishDirect(name, scaled, env);
    }
    case 'onequarter':
    case 'onehalf':
    case 'threequarters': {
      const miniEnv = { ...noSlant, p: { ...noSlant.p, serif: 0 } };
      const numName = name === 'threequarters' ? 'three' : 'one';
      const denName = name === 'onehalf' ? 'two' : 'four';
      const num = translateContours(scaleContours(buildDigits(numName, miniEnv)!.contours, 0.5, 0.5), 0, cap - Math.round(cap * 0.5));
      const den = translateContours(scaleContours(buildDigits(denName, miniEnv)!.contours, 0.5, 0.5), 340, 0);
      const slash = makeHorizontalCutDiagonal(160, 0, 410, cap, H * 0.72);
      return finishDirect(name, [...num, slash, ...den], env);
    }
    default:
      return null;
  }
}

export function buildParametricGlyph(name: string, metrics: FontMetrics, params: DesignParams): BuiltGlyph | null {
  if (ACCENTED_RECIPES[name]) {
    const r = ACCENTED_RECIPES[name];
    return {
      contours: [],
      components: [
        { glyph: r.base, dx: 0, dy: 0 },
        { glyph: r.mark, anchor: { base: r.baseAnchor, mark: r.markAnchor } },
      ],
    };
  }
  const env = makeEnv(metrics, params);
  return (
    buildUppercase(name, env) ??
    buildLowercase(name, env) ??
    buildDigits(name, env) ??
    buildPunctuationAndMarks(name, env) ??
    buildLatin1Extras(name, env)
  );
}

export const COMPONENT_HELPER_GLYPHS: readonly string[] = [
  'dotlessi',
  'dotaccent',
  'hstem',
  'nArch',
  'acute',
  'grave',
  'tildecomb',
  'dieresis',
  'circumflexcomb',
  'cedilla',
  'ring',
];
