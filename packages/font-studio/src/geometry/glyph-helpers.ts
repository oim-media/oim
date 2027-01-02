/**
 * @license
 * Copyright (c) 2026 Xue Studios LLC
 * SPDX-License-Identifier: Apache-2.0
 */

import type { Contour, ContourCommand, DesignParams, Point } from '../schema/types.js';
import {
  KAPPA,
  contourSignedArea,
  ellipseContour,
  polygonContour,
  rectContour,
  reverseContour,
} from './contours.js';
import { unionAllContours } from './boolean.js';

/**
 * Fluent builder for continuous closed parametric contours (zero boolean seams).
 */
export class PathBuilder {
  private cmds: ContourCommand[] = [];

  M(x: number, y: number): this {
    this.cmds.push({ type: 'M', x, y });
    return this;
  }

  L(x: number, y: number): this {
    this.cmds.push({ type: 'L', x, y });
    return this;
  }

  C(cp1x: number, cp1y: number, cp2x: number, cp2y: number, x: number, y: number): this {
    this.cmds.push({ type: 'C', cp1x, cp1y, cp2x, cp2y, x, y });
    return this;
  }

  /** Close and return a contour oriented CCW (outer) or CW (counter). */
  close(orientation: 'ccw' | 'cw' = 'ccw'): Contour {
    this.cmds.push({ type: 'Z' });
    const c: Contour = { commands: this.cmds };
    const area = contourSignedArea(c);
    if (orientation === 'ccw' && area < 0) return reverseContour(c);
    if (orientation === 'cw' && area > 0) return reverseContour(c);
    return c;
  }
}

export interface SerifMetrics {
  ext: number;
  footH: number;
  bracketH: number;
}

/**
 * Compute smooth display flare/serif proportions from DesignParams.
 * Always keeps footH >= 18u when active so serifs never create micro-segments or thin pinches.
 */
export function serifMetrics(params: DesignParams, maxHeight: number, scale = 1): SerifMetrics {
  const s = Math.min(params.serif * scale, maxHeight * 0.22);
  if (s < 2) return { ext: 0, footH: 0, bracketH: 0 };
  const ext = s * 0.85;
  const footH = Math.max(18, Math.min(params.horizontalStem * 0.45, s * 0.72));
  const bracketH = Math.min(maxHeight * 0.32, footH + s * 1.45);
  return { ext, footH, bracketH };
}

export interface StemOpts {
  tl?: boolean;
  tr?: boolean;
  bl?: boolean;
  br?: boolean;
  serifScale?: number;
  cornerRadius?: number;
}

/**
 * Continuous vertical stem with smooth concave flared/bracketed serifs when `serif > 0`.
 */
export function makeStem(
  x: number,
  y0: number,
  y1: number,
  width: number,
  params: DesignParams,
  opts: StemOpts = {}
): Contour {
  const h = y1 - y0;
  const { ext, footH, bracketH } = serifMetrics(params, h, opts.serifScale ?? 1);
  const cr = opts.cornerRadius ?? params.cornerRadius;

  const tl = opts.tl ?? false;
  const tr = opts.tr ?? false;
  const bl = opts.bl ?? false;
  const br = opts.br ?? false;

  if (ext < 1.5 || (!tl && !tr && !bl && !br)) {
    return rectContour(x, y0, width, h, cr);
  }

  const xL = x;
  const xR = x + width;
  const pb = new PathBuilder();
  pb.M(bl ? xL - ext : xL, y0);
  pb.L(br ? xR + ext : xR, y0);

  if (br) {
    pb.L(xR + ext, y0 + footH);
    pb.C(
      xR + ext * 0.32,
      y0 + footH + (bracketH - footH) * 0.14,
      xR,
      y0 + footH + (bracketH - footH) * 0.56,
      xR,
      y0 + bracketH
    );
  }
  if (tr) {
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

  pb.L(tl ? xL - ext : xL, y1);

  if (tl) {
    pb.L(xL - ext, y1 - footH);
    pb.C(
      xL - ext * 0.32,
      y1 - footH - (bracketH - footH) * 0.14,
      xL,
      y1 - footH - (bracketH - footH) * 0.56,
      xL,
      y1 - bracketH
    );
  }
  if (bl) {
    pb.L(xL, y0 + bracketH);
    pb.C(
      xL,
      y0 + footH + (bracketH - footH) * 0.56,
      xL - ext * 0.32,
      y0 + footH + (bracketH - footH) * 0.14,
      xL - ext,
      y0 + footH
    );
  }
  return pb.close('ccw');
}

/**
 * Optical superelliptical oval ring (outer CCW + inner CW) for O, o, 0, Q.
 */
export function makeOvalRing(
  cx: number,
  cy: number,
  rx: number,
  ry: number,
  vStem: number,
  hStem: number,
  superness = 0.59
): Contour[] {
  const outer = ellipseContour(cx, cy, rx, ry, superness);
  const irx = Math.max(18, rx - vStem);
  const iry = Math.max(18, ry - hStem);
  const inner = reverseContour(ellipseContour(cx, cy, irx, iry, Math.max(KAPPA, superness - 0.02)));
  return [outer, inner];
}

/**
 * Diagonal bar with horizontal top/bottom cuts and exact perpendicular width `perpWidth`.
 * Used only for genuine diagonal intersections (X, x, #, %, slash).
 */
export function makeHorizontalCutDiagonal(
  xBottomCenter: number,
  yBottom: number,
  xTopCenter: number,
  yTop: number,
  perpWidth: number
): Contour {
  const dx = xTopCenter - xBottomCenter;
  const dy = yTop - yBottom;
  const len = Math.hypot(dx, dy) || 1;
  const hw = (perpWidth / 2) * (len / Math.max(1, Math.abs(dy)));
  return polygonContour([
    { x: xBottomCenter - hw, y: yBottom },
    { x: xBottomCenter + hw, y: yBottom },
    { x: xTopCenter + hw, y: yTop },
    { x: xTopCenter - hw, y: yTop },
  ]);
}

export function makeDiagonalSegment(p0: Point, p1: Point, perpWidth: number): Contour {
  const dx = p1.x - p0.x;
  const dy = p1.y - p0.y;
  const len = Math.hypot(dx, dy) || 1;
  const nx = (-dy / len) * (perpWidth / 2);
  const ny = (dx / len) * (perpWidth / 2);
  return polygonContour([
    { x: p0.x - nx, y: p0.y - ny },
    { x: p1.x - nx, y: p1.y - ny },
    { x: p1.x + nx, y: p1.y + ny },
    { x: p0.x + nx, y: p0.y + ny },
  ]);
}

/**
 * Continuous, twist-free, non-pinching parametric S-curve (for S and s).
 *
 * Topology (CCW, strictly positive thickness everywhere through the spine):
 *   Side A: upper-right outer terminal -> top outer crown -> upper-left outer flank
 *           -> LOWER spine wall -> lower-right INNER flank -> bottom INNER crown -> lower-left INNER terminal
 *   Side B: lower-left outer terminal -> bottom outer crown -> lower-right outer flank
 *           -> UPPER spine wall -> upper-left INNER flank -> top INNER crown -> upper-right INNER terminal
 */
export function makeSCurve(opts: {
  x0: number;
  width: number;
  yBottom: number;
  yTop: number;
  vStem: number;
  hStem: number;
  contrast: number;
}): Contour {
  const { x0, width, yBottom, yTop, vStem, hStem } = opts;
  const h = yTop - yBottom;
  const xL = x0;
  const xR = x0 + width;
  const midX = x0 + width * 0.5;

  const topLeft = xL + width * 0.04;
  const topRight = xR - width * 0.04;
  const botLeft = xL;
  const botRight = xR;

  const topH = hStem * 0.96;
  const botH = hStem * 0.98;
  const leftV = vStem * 0.98;
  const rightV = vStem * 1.02;

  const yTopIn = yTop - topH;
  const yBotIn = yBottom + botH;

  // Vertical positions of the 4 outer/inner vertical-tangent flanks
  const yUpFlank = yTop - h * 0.255;
  const yLoFlank = yBottom + h * 0.275;
  const yMid = yBottom + h * 0.515;

  // Spine vertical half-thickness ensures perpendicular diagonal thickness ~= verticalStem.
  const spineHalf = Math.max(hStem * 0.55, vStem * 0.5);

  // Upper-right & lower-left terminal positions
  const yTopTermOut = yTop - h * 0.205;
  const yTopTermIn = yTopTermOut - hStem * 0.08;
  const xTopTermIn = topRight - rightV * 0.92;

  const yBotTermOut = yBottom + h * 0.215;
  const yBotTermIn = yBotTermOut + hStem * 0.08;
  const xBotTermIn = botLeft + leftV * 0.92;

  const pb = new PathBuilder();
  // --- SIDE A: top-right outer -> top -> upper-left outer -> LOWER spine wall -> lower-right inner -> bottom inner -> bottom-left inner ---
  pb.M(topRight, yTopTermOut);
  pb.C(topRight, yTop - h * 0.06, midX + width * 0.28, yTop, midX, yTop);
  pb.C(topLeft + width * 0.16, yTop, topLeft, yTop - h * 0.09, topLeft, yUpFlank);
  // Smoothly sweep from vertical tangent at (topLeft, yUpFlank) through LOWER spine wall into vertical tangent at (botRight - rightV, yLoFlank)
  pb.C(
    topLeft,
    yMid - spineHalf * 0.35,
    midX - width * 0.14,
    yMid - spineHalf * 0.85,
    midX - width * 0.02,
    yMid - spineHalf * 1.02
  );
  pb.C(
    midX + width * 0.12,
    yMid - spineHalf * 1.22,
    botRight - rightV,
    yLoFlank + h * 0.14,
    botRight - rightV,
    yLoFlank
  );
  // Lower-right inner flank -> bottom inner crown -> bottom-left inner terminal
  pb.C(
    botRight - rightV,
    yBotIn + h * 0.07,
    midX + width * 0.22,
    yBotIn,
    midX - width * 0.01,
    yBotIn
  );
  pb.C(
    xBotTermIn + width * 0.12,
    yBotIn,
    xBotTermIn,
    yBotIn + (yBotTermIn - yBotIn) * 0.38,
    xBotTermIn,
    yBotTermIn
  );

  // Bottom-left terminal cut (crisp angled shear)
  pb.L(botLeft, yBotTermOut);

  // --- SIDE B: bottom-left outer -> bottom -> lower-right outer -> UPPER spine wall -> upper-left inner -> top inner -> top-right inner ---
  pb.C(botLeft, yBottom + h * 0.06, midX - width * 0.28, yBottom, midX - width * 0.01, yBottom);
  pb.C(botRight - width * 0.16, yBottom, botRight, yBottom + h * 0.09, botRight, yLoFlank);
  // Smoothly sweep from vertical tangent at (botRight, yLoFlank) through UPPER spine wall into vertical tangent at (topLeft + leftV, yUpFlank)
  pb.C(
    botRight,
    yMid + spineHalf * 0.35,
    midX + width * 0.14,
    yMid + spineHalf * 0.85,
    midX + width * 0.02,
    yMid + spineHalf * 1.02
  );
  pb.C(
    midX - width * 0.12,
    yMid + spineHalf * 1.22,
    topLeft + leftV,
    yUpFlank - h * 0.14,
    topLeft + leftV,
    yUpFlank
  );
  // Upper-left inner flank -> top inner crown -> upper-right inner terminal
  pb.C(
    topLeft + leftV,
    yTopIn - h * 0.07,
    midX - width * 0.22,
    yTopIn,
    midX,
    yTopIn
  );
  pb.C(
    xTopTermIn - width * 0.12,
    yTopIn,
    xTopTermIn,
    yTopIn - (yTopIn - yTopTermIn) * 0.38,
    xTopTermIn,
    yTopTermIn
  );

  return pb.close('ccw');
}

/**
 * Continuous open C-arc contour (for C, c, Euro base) with crisp angled terminals and ZERO booleans.
 */
export function makeOpenC(opts: {
  rx: number;
  ry: number;
  cy: number;
  vStem: number;
  hStem: number;
  gapAngleDeg?: number;
}): Contour {
  const { rx, ry, cy, vStem, hStem } = opts;
  const cx = rx;
  const a = ((opts.gapAngleDeg ?? 32) * Math.PI) / 180;
  const cosA = Math.cos(a);
  const sinA = Math.sin(a);
  const sup = 0.59;
  const kx = rx * sup;
  const ky = ry * sup;

  const irx = Math.max(24, rx - vStem);
  const iry = Math.max(24, ry - hStem);
  const ikx = irx * 0.57;
  const iky = iry * 0.57;

  // Outer upper/lower terminal endpoints on the ellipse
  const xTopOut = cx + rx * cosA;
  const yTopOut = cy + ry * sinA;
  const xBotOut = cx + rx * cosA;
  const yBotOut = cy - ry * sinA;

  const xTopIn = cx + irx * Math.cos(a * 0.94);
  const yTopIn = cy + iry * Math.sin(a * 0.94);
  const xBotIn = cx + irx * Math.cos(a * 0.94);
  const yBotIn = cy - iry * Math.sin(a * 0.94);

  // Tangent handle factor for partial arc from angle a to pi/2 (90 deg)
  const dt = Math.PI / 2 - a;
  const kArc = (4 / 3) * Math.tan(dt / 4);

  const pb = new PathBuilder();
  // Outer CCW: top terminal -> top crown -> left -> bottom crown -> bottom terminal
  pb.M(xTopOut, yTopOut);
  pb.C(
    xTopOut - rx * kArc * sinA,
    yTopOut + ry * kArc * cosA,
    cx + rx * kArc,
    cy + ry,
    cx,
    cy + ry
  );
  pb.C(cx - kx, cy + ry, cx - rx, cy + ky, cx - rx, cy);
  pb.C(cx - rx, cy - ky, cx - kx, cy - ry, cx, cy - ry);
  pb.C(
    cx + rx * kArc,
    cy - ry,
    xBotOut - rx * kArc * sinA,
    yBotOut - ry * kArc * cosA,
    xBotOut,
    yBotOut
  );

  // Bottom terminal cut -> inner CW: bottom terminal -> bottom inner -> left inner -> top inner -> top terminal
  pb.L(xBotIn, yBotIn);
  const aIn = a * 0.94;
  const dtIn = Math.PI / 2 - aIn;
  const kIn = (4 / 3) * Math.tan(dtIn / 4);
  const cosIn = Math.cos(aIn);
  const sinIn = Math.sin(aIn);

  pb.C(
    xBotIn - irx * kIn * sinIn,
    yBotIn - iry * kIn * cosIn,
    cx + irx * kIn,
    cy - iry,
    cx,
    cy - iry
  );
  pb.C(cx - ikx, cy - iry, cx - irx, cy - iky, cx - irx, cy);
  pb.C(cx - irx, cy + iky, cx - ikx, cy + iry, cx, cy + iry);
  pb.C(
    cx + irx * kIn,
    cy + iry,
    xTopIn - irx * kIn * sinIn,
    yTopIn + iry * kIn * cosIn,
    xTopIn,
    yTopIn
  );
  return pb.close('ccw');
}

/**
 * Calligraphic acute accent (tapered wedge: wider top-right, narrower bottom-left).
 */
export function makeAcuteContour(vStem: number, hStem: number, height = 132): Contour {
  const topW = Math.max(46, vStem * 0.94);
  const botW = Math.max(26, hStem * 0.58);
  const dx = height * 0.62;
  return polygonContour([
    { x: -dx * 0.45 - botW * 0.5, y: 0 },
    { x: -dx * 0.45 + botW * 0.5, y: 0 },
    { x: dx * 0.55 + topW * 0.5, y: height },
    { x: dx * 0.55 - topW * 0.5, y: height },
  ]);
}

/**
 * Smooth G1-continuous Spanish tilde wave (thick central diagonal, clean vertical-cut ends,
 * zero kinks and zero hairpin spikes).
 */
export function makeTildeContour(vStem: number, hStem: number, span = 270): Contour {
  const hw = span / 2;
  const thickMid = Math.max(40, Math.min(hStem * 0.9, vStem * 0.7));
  const thickEnd = Math.max(30, thickMid * 0.78);
  const amp = Math.max(22, thickMid * 0.42);
  const yBase = amp * 0.15;

  // Define wave centerline y(x) = yCenter + amp * sin(-pi * x / (2 * hw)) via 2 smooth cubics
  // with symmetric slope at x=0 so upper & lower edges stay G1 smooth across x=0!
  const midY = yBase + amp + thickMid * 0.5;
  const slopeMid = -(amp * 1.45) / hw; // Negative slope descending left-to-right through center
  const hCtrl = hw * 0.42;

  const leftBotY = yBase;
  const leftTopY = leftBotY + thickEnd;
  const rightBotY = yBase + amp * 0.7;
  const rightTopY = rightBotY + thickEnd;

  const pb = new PathBuilder();
  // Bottom edge left -> center -> right (smooth G1 across x=0)
  pb.M(-hw, leftBotY);
  pb.C(
    -hw * 0.7,
    leftBotY + amp * 1.35,
    -hCtrl,
    midY - thickMid * 0.5 - slopeMid * hCtrl,
    0,
    midY - thickMid * 0.5
  );
  pb.C(
    hCtrl,
    midY - thickMid * 0.5 + slopeMid * hCtrl,
    hw * 0.7,
    rightBotY - amp * 0.55,
    hw,
    rightBotY
  );
  // Right end cap
  pb.L(hw, rightTopY);
  // Top edge right -> center -> left (smooth G1 across x=0)
  pb.C(
    hw * 0.7,
    rightTopY - amp * 0.55,
    hCtrl,
    midY + thickMid * 0.5 + slopeMid * hCtrl,
    0,
    midY + thickMid * 0.5
  );
  pb.C(
    -hCtrl,
    midY + thickMid * 0.5 - slopeMid * hCtrl,
    -hw * 0.7,
    leftTopY + amp * 1.35,
    -hw,
    leftTopY
  );
  return pb.close('ccw');
}

/**
 * Clean continuous peaked circumflex chevron (6 vertices, zero booleans).
 */
export function makeCircumflexContour(vStem: number, hStem: number, span = 236, height = 132): Contour {
  const hw = span / 2;
  const legW = Math.max(38, hStem * 0.8);
  const legDx = hw;
  const legDy = height;
  const len = Math.hypot(legDx, legDy) || 1;
  const xStep = Math.min(hw * 0.72, (legW * len) / Math.max(1, legDy));
  const yApexIn = Math.max(24, height * (1 - xStep / Math.max(1, hw)));

  return polygonContour([
    { x: -hw, y: 0 },
    { x: -hw + xStep, y: 0 },
    { x: 0, y: Math.max(24, yApexIn) },
    { x: hw - xStep, y: 0 },
    { x: hw, y: 0 },
    { x: 0, y: height },
  ]);
}

/**
 * Clean continuous `<` or `>` chevron polygon (6 vertices, zero stair-steps, zero booleans).
 */
export function makeHorizontalChevron(
  xTip: number,
  xEnd: number,
  cy: number,
  halfH: number,
  thickness: number
): Contour {
  const dir = xEnd >= xTip ? 1 : -1;
  const dx = Math.abs(xEnd - xTip);
  const dy = halfH;
  const len = Math.hypot(dx, dy) || 1;
  // Thicker than this, the inner edges cross and the chevron loses its notch.
  const t = Math.min(thickness, (0.75 * dx * dy) / len);
  const xOff = (t * len) / Math.max(1, dy);
  const yOff = (t * len) / Math.max(1, dx);
  return polygonContour([
    { x: xTip, y: cy },
    { x: xEnd, y: cy + halfH },
    { x: xEnd, y: cy + halfH - yOff },
    { x: xTip + dir * xOff, y: cy },
    { x: xEnd, y: cy - halfH + yOff },
    { x: xEnd, y: cy - halfH },
  ]);
}

export { unionAllContours };
