/**
 * @license
 * Copyright (c) 2026 Xue Studios LLC
 * SPDX-License-Identifier: Apache-2.0
 */

import type { Contour, ContourCommand, FontMetrics, FontProject, Point } from '../schema/types.js';

export type GridKind = 'none' | 'rectilinear' | 'dots' | 'isometric' | 'italic';

export interface GridConfig {
  kind: GridKind;
  /** Primary grid spacing in font units (1000 UPM). Typical values: 5, 10, 20, 50. */
  step: number;
  /** Slant angle in degrees used when `kind === 'italic'`. Defaults to 12 when font slant is 0. */
  slantDeg?: number;
}

export interface SnapGuideLine {
  kind: 'metric' | 'overshoot' | 'bearing' | 'point' | 'slant';
  /** Human-readable identifier (e.g. "capHeight", "baseline", "overshoot"). */
  label?: string;
  x1: number;
  y1: number;
  x2: number;
  y2: number;
}

export interface SnapOptions {
  /** Whether snapping is enabled at all (false when user holds Alt or disables magnet). */
  enabled?: boolean;
  /** Snap tolerance in font units for metrics, bearings, and other-point alignment. */
  tolerance?: number;
  /** Active geometric grid (rectilinear, dots, isometric, italic). */
  grid?: GridConfig;
  /** Font vertical metrics to snap against (baseline, xHeight, capHeight, descender, ascender). */
  metrics?: FontMetrics;
  /** Optical overshoot amount (e.g. 14 u) for round extremes above cap/x-height and below 0. */
  overshoot?: number;
  /** Advance width for snapping against left (0), center (adv/2), and right (adv) guides. */
  advanceWidth?: number;
  /** Other anchor points on the same glyph for smart X/Y (and italic-axis) alignment. */
  referencePoints?: readonly Point[];
  /** Optional origin point when Shift-constraining movement to clean angles. */
  constrainOrigin?: Point;
  /** Whether Shift angle-locking is active. */
  constrainAxis?: boolean;
}

export interface SnapResult {
  x: number;
  y: number;
  snappedX: boolean;
  snappedY: boolean;
  snapLabel: string | null;
  guides: SnapGuideLine[];
}

export interface TypographicGridReference {
  unitsPerEm: number;
  grid: Required<GridConfig>;
  metrics: {
    ascender: number;
    capHeight: number;
    capOvershoot: number;
    xHeight: number;
    xOvershoot: number;
    baseline: 0;
    baseOvershoot: number;
    descender: number;
  };
  stems: {
    vertical: number;
    horizontal: number;
    slantDeg: number;
  };
  axisVectors: Array<{ name: string; dx: number; dy: number }>;
}

const SQRT3 = Math.sqrt(3);

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

function safeStep(step: number): number {
  if (!Number.isFinite(step) || step <= 0) return 10;
  return Math.max(1, Math.min(250, step));
}

/**
 * Quantize a point `(x, y)` to the nearest orthogonal grid intersection `(k*step, m*step)`.
 */
export function quantizeToRectilinear(x: number, y: number, step: number): Point {
  const s = safeStep(step);
  return {
    x: Math.round(x / s) * s,
    y: Math.round(y / s) * s,
  };
}

/**
 * Quantize a point `(x, y)` to the nearest true 30°/60°/90° isometric lattice vertex.
 * Lattice columns sit at `col * (step * sqrt(3) / 2)`, with odd columns shifted vertically by `step / 2`.
 */
export function quantizeToIsometric(x: number, y: number, step: number): Point {
  const s = safeStep(step);
  const colW = (s * SQRT3) / 2;
  const baseCol = Math.round(x / colW);

  let bestX = x;
  let bestY = y;
  let bestDistSq = Infinity;

  for (let dc = -1; dc <= 1; dc++) {
    const col = baseCol + dc;
    const gx = col * colW;
    const yOffset = Math.abs(col) % 2 === 1 ? s / 2 : 0;
    const baseRow = Math.round((y - yOffset) / s);
    for (let dr = -1; dr <= 1; dr++) {
      const gy = (baseRow + dr) * s + yOffset;
      const dx = x - gx;
      const dy = y - gy;
      const d2 = dx * dx + dy * dy;
      if (d2 < bestDistSq) {
        bestDistSq = d2;
        bestX = gx;
        bestY = gy;
      }
    }
  }

  return { x: round2(bestX), y: round2(bestY) };
}

/**
 * Quantize a point `(x, y)` to a slant-aligned italic grid where vertical axes lean by `slantDeg`.
 */
export function quantizeToItalic(x: number, y: number, step: number, slantDeg: number): Point {
  const s = safeStep(step);
  const rad = (slantDeg * Math.PI) / 180;
  const tan = Math.tan(rad);
  const snappedY = Math.round(y / s) * s;
  const unslantedX = x - snappedY * tan;
  const snappedUnslantedX = Math.round(unslantedX / s) * s;
  const snappedX = snappedUnslantedX + snappedY * tan;
  return { x: round2(snappedX), y: round2(snappedY) };
}

/**
 * Constrain `(x, y)` relative to `origin` onto the nearest allowed angle:
 * - Default: 0° / 45° / 90°
 * - Isometric grid: 0° / 30° / 60° / 90°
 * - Italic grid: 0° (horizontal) or `slantDeg` (slanted stem axis)
 */
export function constrainPointAngle(
  x: number,
  y: number,
  origin: Point,
  grid?: GridConfig
): Point {
  const dx = x - origin.x;
  const dy = y - origin.y;
  const dist = Math.hypot(dx, dy);
  if (dist < 1e-4) return { x: origin.x, y: origin.y };

  let anglesDeg: number[];
  if (grid?.kind === 'isometric') {
    anglesDeg = [0, 30, 60, 90, 120, 150];
  } else if (grid?.kind === 'italic') {
    const slant = grid.slantDeg ?? 12;
    anglesDeg = [0, 90 - slant, 90];
  } else {
    anglesDeg = [0, 45, 90, 135];
  }

  let bestX = x;
  let bestY = y;
  let bestErr = Infinity;

  for (const deg of anglesDeg) {
    const rad = (deg * Math.PI) / 180;
    const ux = Math.cos(rad);
    const uy = Math.sin(rad);
    const proj = dx * ux + dy * uy;
    const px = origin.x + proj * ux;
    const py = origin.y + proj * uy;
    const err = Math.hypot(x - px, y - py);
    if (err < bestErr) {
      bestErr = err;
      bestX = px;
      bestY = py;
    }
  }

  return { x: round2(bestX), y: round2(bestY) };
}

/**
 * Snap a font-space point `(x, y)` with typographic priority:
 * 1. Metric lines, optical overshoot lines, and sidebearing guides
 * 2. Smart X/Y alignment to other anchor points on the same glyph
 * 3. Active geometric grid (rectilinear, dots, isometric, italic)
 */
export function snapPointToGrid(point: Point, options: SnapOptions = {}): SnapResult {
  const enabled = options.enabled ?? true;
  let x = point.x;
  let y = point.y;

  if (options.constrainAxis && options.constrainOrigin) {
    const locked = constrainPointAngle(x, y, options.constrainOrigin, options.grid);
    x = locked.x;
    y = locked.y;
  }

  // Any snap after the lock would pull the point off the line that Shift holds.
  if (!enabled || (options.constrainAxis && options.constrainOrigin)) {
    return {
      x: Math.round(x),
      y: Math.round(y),
      snappedX: false,
      snappedY: false,
      snapLabel: null,
      guides: [],
    };
  }

  const tol = Math.max(1, options.tolerance ?? 10);
  const guides: SnapGuideLine[] = [];
  let snappedX = false;
  let snappedY = false;
  let snapLabel: string | null = null;

  // 1. Horizontal typographic metric & overshoot lines
  if (options.metrics) {
    const m = options.metrics;
    const ov = Math.max(0, options.overshoot ?? 0);
    const yTargets: Array<{ y: number; kind: 'metric' | 'overshoot'; label: string }> = [
      { y: 0, kind: 'metric', label: 'baseline' },
      { y: m.xHeight, kind: 'metric', label: 'xHeight' },
      { y: m.capHeight, kind: 'metric', label: 'capHeight' },
      { y: m.descender, kind: 'metric', label: 'descender' },
      { y: m.ascender, kind: 'metric', label: 'ascender' },
    ];
    if (ov > 0) {
      yTargets.push(
        { y: -ov, kind: 'overshoot', label: 'baseOvershoot' },
        { y: m.xHeight + ov, kind: 'overshoot', label: 'xOvershoot' },
        { y: m.capHeight + ov, kind: 'overshoot', label: 'capOvershoot' }
      );
    }

    let bestDist = tol + 1;
    let bestTarget: (typeof yTargets)[number] | null = null;
    for (const t of yTargets) {
      const d = Math.abs(y - t.y);
      if (d <= tol && d < bestDist) {
        bestDist = d;
        bestTarget = t;
      }
    }
    if (bestTarget) {
      y = bestTarget.y;
      snappedY = true;
      snapLabel = bestTarget.label;
      guides.push({
        kind: bestTarget.kind,
        label: bestTarget.label,
        x1: -2000,
        y1: bestTarget.y,
        x2: 3000,
        y2: bestTarget.y,
      });
    }
  }

  // 2. Vertical sidebearing & horizontal center guides
  if (options.advanceWidth !== undefined) {
    const adv = options.advanceWidth;
    const xTargets: Array<{ x: number; label: string }> = [
      { x: 0, label: 'leftBearing' },
      { x: adv, label: 'rightBearing' },
      { x: Math.round(adv / 2), label: 'centerX' },
    ];
    let bestDist = tol + 1;
    let bestTarget: (typeof xTargets)[number] | null = null;
    for (const t of xTargets) {
      const d = Math.abs(x - t.x);
      if (d <= tol && d < bestDist) {
        bestDist = d;
        bestTarget = t;
      }
    }
    if (bestTarget) {
      x = bestTarget.x;
      snappedX = true;
      snapLabel = snapLabel ?? bestTarget.label;
      guides.push({
        kind: 'bearing',
        label: bestTarget.label,
        x1: bestTarget.x,
        y1: -600,
        x2: bestTarget.x,
        y2: 1400,
      });
    }
  }

  // 3. Smart alignment to other anchors on the same glyph
  const refs = options.referencePoints;
  if (refs && refs.length > 0) {
    if (!snappedX) {
      let bestDist = tol + 1;
      let bestRef: Point | null = null;
      for (const r of refs) {
        const d = Math.abs(x - r.x);
        if (d <= tol && d < bestDist) {
          bestDist = d;
          bestRef = r;
        }
      }
      if (bestRef) {
        x = bestRef.x;
        snappedX = true;
        guides.push({
          kind: 'point',
          x1: bestRef.x,
          y1: Math.min(y, bestRef.y) - 40,
          x2: bestRef.x,
          y2: Math.max(y, bestRef.y) + 40,
        });
      }
    }
    if (!snappedY) {
      let bestDist = tol + 1;
      let bestRef: Point | null = null;
      for (const r of refs) {
        const d = Math.abs(y - r.y);
        if (d <= tol && d < bestDist) {
          bestDist = d;
          bestRef = r;
        }
      }
      if (bestRef) {
        y = bestRef.y;
        snappedY = true;
        guides.push({
          kind: 'point',
          x1: Math.min(x, bestRef.x) - 40,
          y1: bestRef.y,
          x2: Math.max(x, bestRef.x) + 40,
          y2: bestRef.y,
        });
      }
    }
  }

  // 4. Geometric grid snap for any axis not already locked to a higher-priority metric/point
  const grid = options.grid;
  if (grid && grid.kind !== 'none') {
    const step = safeStep(grid.step);
    if (grid.kind === 'rectilinear' || grid.kind === 'dots') {
      const q = quantizeToRectilinear(x, y, step);
      if (!snappedX) {
        x = q.x;
        snappedX = true;
      }
      if (!snappedY) {
        y = q.y;
        snappedY = true;
      }
      if (!snapLabel) snapLabel = grid.kind;
    } else if (grid.kind === 'isometric') {
      const q = quantizeToIsometric(x, y, step);
      if (!snappedX && !snappedY) {
        x = q.x;
        y = q.y;
        snappedX = true;
        snappedY = true;
      } else if (!snappedX) {
        x = q.x;
        snappedX = true;
      } else if (!snappedY) {
        y = q.y;
        snappedY = true;
      }
      if (!snapLabel) snapLabel = 'isometric';
    } else if (grid.kind === 'italic') {
      const slant = grid.slantDeg ?? 12;
      const q = quantizeToItalic(x, y, step, slant);
      if (!snappedY) {
        y = q.y;
        snappedY = true;
      }
      if (!snappedX) {
        // Re-project X onto the slanted vertical grid line at the final Y
        const tan = Math.tan((slant * Math.PI) / 180);
        const unslanted = Math.round((x - y * tan) / step) * step;
        x = round2(unslanted + y * tan);
        snappedX = true;
      }
      if (!snapLabel) snapLabel = 'italic';
    }
  }

  return {
    x: round2(x),
    y: round2(y),
    snappedX,
    snappedY,
    snapLabel,
    guides,
  };
}

/**
 * Snap every anchor and control handle of a glyph's contours onto a grid & typographic metrics.
 * Useful both in the interactive editor and for MCP agents normalizing hand-drawn SVG paths.
 */
export function snapContoursToGrid(
  contours: readonly Contour[],
  grid: GridConfig,
  metrics?: FontMetrics,
  overshoot = 0,
  metricTolerance = 6
): Contour[] {
  const snapPt = (px: number, py: number): Point => {
    const res = snapPointToGrid(
      { x: px, y: py },
      { enabled: true, grid, metrics, overshoot, tolerance: metricTolerance }
    );
    return { x: res.x, y: res.y };
  };

  return contours.map((contour) => ({
    commands: contour.commands.map((cmd): ContourCommand => {
      if (cmd.type === 'Z') return { type: 'Z' };
      if (cmd.type === 'M') {
        const p = snapPt(cmd.x, cmd.y);
        return { type: 'M', x: p.x, y: p.y };
      }
      if (cmd.type === 'L') {
        const p = snapPt(cmd.x, cmd.y);
        return { type: 'L', x: p.x, y: p.y };
      }
      const c1 = snapPt(cmd.cp1x, cmd.cp1y);
      const c2 = snapPt(cmd.cp2x, cmd.cp2y);
      const end = snapPt(cmd.x, cmd.y);
      return {
        type: 'C',
        cp1x: c1.x,
        cp1y: c1.y,
        cp2x: c2.x,
        cp2y: c2.y,
        x: end.x,
        y: end.y,
      };
    }),
  }));
}

/**
 * Produce a compact, machine-readable typographic grid specification from a `FontProject`.
 * Designed to give MCP tools and AI agents exact snap planes, stem targets, and axis vectors.
 */
export function buildGridReferenceSpec(
  project: FontProject,
  grid: GridConfig = { kind: 'rectilinear', step: 10 }
): TypographicGridReference {
  const m = project.metrics;
  const ov = project.params.overshoot;
  const effectiveSlant =
    grid.slantDeg ?? (Math.abs(project.params.slant) > 0.1 ? project.params.slant : 12);
  const resolved: Required<GridConfig> = {
    kind: grid.kind,
    step: safeStep(grid.step),
    slantDeg: effectiveSlant,
  };

  const axisVectors: Array<{ name: string; dx: number; dy: number }> = [
    { name: 'horizontal', dx: 1, dy: 0 },
    { name: 'vertical', dx: 0, dy: 1 },
  ];
  if (resolved.kind === 'isometric') {
    axisVectors.push(
      { name: 'iso+30', dx: round2(SQRT3 / 2), dy: 0.5 },
      { name: 'iso-30', dx: round2(SQRT3 / 2), dy: -0.5 }
    );
  } else if (resolved.kind === 'italic') {
    const rad = (effectiveSlant * Math.PI) / 180;
    axisVectors.push({ name: 'italicStem', dx: round2(Math.sin(rad)), dy: round2(Math.cos(rad)) });
  }

  return {
    unitsPerEm: m.unitsPerEm,
    grid: resolved,
    metrics: {
      ascender: m.ascender,
      capHeight: m.capHeight,
      capOvershoot: m.capHeight + ov,
      xHeight: m.xHeight,
      xOvershoot: m.xHeight + ov,
      baseline: 0,
      baseOvershoot: -ov,
      descender: m.descender,
    },
    stems: {
      vertical: project.params.verticalStem,
      horizontal: project.params.horizontalStem,
      slantDeg: project.params.slant,
    },
    axisVectors,
  };
}
