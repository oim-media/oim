/**
 * @license
 * Copyright (c) 2026 Xue Studios LLC
 * SPDX-License-Identifier: Apache-2.0
 */
import { useMemo } from 'react';
import type { FontMetrics, GridConfig, SnapGuideLine } from '@oim-media/font-studio';

export interface GlyphGridOverlayProps {
  grid: GridConfig;
  metrics: FontMetrics;
  overshoot: number;
  zoomPercent: number;
  vbMinX: number;
  vbMinY: number;
  vbWidth: number;
  vbHeight: number;
  snapGuides: readonly SnapGuideLine[];
}

const SQRT3 = Math.sqrt(3);

/**
 * Renders the selectable typographic background grid (rectilinear, dots, isometric 30°/60°,
 * or italic slant-aligned), subtle optical overshoot lines, and live smart snap guides.
 * Drawn inside `<g transform="scale(1,-1)">` in exact font-unit coordinates.
 */
export function GlyphGridOverlay({
  grid,
  metrics,
  overshoot,
  zoomPercent,
  vbMinX,
  vbMinY,
  vbWidth,
  vbHeight,
  snapGuides,
}: GlyphGridOverlayProps) {
  // Visible bounds in font Y-up coordinates (expanded slightly to cover wide viewports)
  const padX = Math.round(vbWidth * 0.6);
  const padY = Math.round(vbHeight * 0.25);
  const minX = vbMinX - padX;
  const maxX = vbMinX + vbWidth + padX;
  const minY = -(vbMinY + vbHeight) - padY;
  const maxY = -vbMinY + padY;

  // Keep grid legible when zoomed out without changing the logical snap step
  const scale = zoomPercent / 100;
  const minVisualStep = scale < 0.75 ? 25 : scale < 1.1 ? 15 : 5;
  const visualStep = useMemo(() => {
    let s = Math.max(5, grid.step);
    while (s < minVisualStep) s *= 2;
    return s;
  }, [grid.step, minVisualStep]);

  const { minorD, majorD, dots } = useMemo(() => {
    if (grid.kind === 'none') {
      return { minorD: '', majorD: '', dots: [] as Array<{ x: number; y: number }> };
    }

    const minor: string[] = [];
    const major: string[] = [];
    const pts: Array<{ x: number; y: number }> = [];
    const s = visualStep;

    if (grid.kind === 'rectilinear') {
      const majorStep = s * 5;
      const startX = Math.floor(minX / s) * s;
      for (let x = startX; x <= maxX; x += s) {
        const seg = `M${x} ${minY}V${maxY}`;
        if (Math.abs(x % majorStep) < 0.01) major.push(seg);
        else minor.push(seg);
      }
      const startY = Math.floor(minY / s) * s;
      for (let y = startY; y <= maxY; y += s) {
        const seg = `M${minX} ${y}H${maxX}`;
        if (Math.abs(y % majorStep) < 0.01) major.push(seg);
        else minor.push(seg);
      }
    } else if (grid.kind === 'dots') {
      // Cap total dots to stay ultra-lightweight even on ultrawide screens
      let dotStep = s;
      while (((maxX - minX) / dotStep) * ((maxY - minY) / dotStep) > 2200) {
        dotStep *= 2;
      }
      const startX = Math.floor(minX / dotStep) * dotStep;
      const startY = Math.floor(minY / dotStep) * dotStep;
      for (let x = startX; x <= maxX; x += dotStep) {
        for (let y = startY; y <= maxY; y += dotStep) {
          pts.push({ x, y });
        }
      }
    } else if (grid.kind === 'isometric') {
      const isoStep = Math.max(20, s);
      const colW = (isoStep * SQRT3) / 2;
      const tan30 = 1 / SQRT3;
      const spanX = maxX - minX;
      // Vertical columns
      const startCol = Math.floor(minX / colW);
      const endCol = Math.ceil(maxX / colW);
      for (let col = startCol; col <= endCol; col++) {
        const x = Number((col * colW).toFixed(2));
        minor.push(`M${x} ${minY}V${maxY}`);
      }
      // +30° diagonals (y = x * tan30 + c) and -30° diagonals (y = -x * tan30 + c)
      const cMinPlus = Math.floor((minY - maxX * tan30) / isoStep) * isoStep;
      const cMaxPlus = Math.ceil((maxY - minX * tan30) / isoStep) * isoStep;
      for (let c = cMinPlus; c <= cMaxPlus; c += isoStep) {
        const y0 = Number((minX * tan30 + c).toFixed(2));
        const y1 = Number(((minX + spanX) * tan30 + c).toFixed(2));
        minor.push(`M${minX} ${y0}L${maxX} ${y1}`);
      }
      const cMinMinus = Math.floor((minY + minX * tan30) / isoStep) * isoStep;
      const cMaxMinus = Math.ceil((maxY + maxX * tan30) / isoStep) * isoStep;
      for (let c = cMinMinus; c <= cMaxMinus; c += isoStep) {
        const y0 = Number((-minX * tan30 + c).toFixed(2));
        const y1 = Number((-(minX + spanX) * tan30 + c).toFixed(2));
        minor.push(`M${minX} ${y0}L${maxX} ${y1}`);
      }
    } else if (grid.kind === 'italic') {
      const slant = grid.slantDeg ?? 12;
      const tan = Math.tan((slant * Math.PI) / 180);
      const majorStep = s * 5;
      const startY = Math.floor(minY / s) * s;
      for (let y = startY; y <= maxY; y += s) {
        const seg = `M${minX} ${y}H${maxX}`;
        if (Math.abs(y % majorStep) < 0.01) major.push(seg);
        else minor.push(seg);
      }
      const shiftMin = Math.min(minY * tan, maxY * tan);
      const shiftMax = Math.max(minY * tan, maxY * tan);
      const startBaseX = Math.floor((minX - shiftMax) / s) * s;
      const endBaseX = Math.ceil((maxX - shiftMin) / s) * s;
      for (let bx = startBaseX; bx <= endBaseX; bx += s) {
        const x0 = Number((bx + minY * tan).toFixed(2));
        const x1 = Number((bx + maxY * tan).toFixed(2));
        const seg = `M${x0} ${minY}L${x1} ${maxY}`;
        if (Math.abs(bx % majorStep) < 0.01) major.push(seg);
        else minor.push(seg);
      }
    }

    return { minorD: minor.join(''), majorD: major.join(''), dots: pts };
  }, [grid.kind, grid.slantDeg, visualStep, minX, maxX, minY, maxY]);

  const dotRadius = Math.max(1.2, 2.2 / scale);
  const overshootYs =
    overshoot > 0 ? [-overshoot, metrics.xHeight + overshoot, metrics.capHeight + overshoot] : [];

  return (
    <g transform="scale(1,-1)" pointerEvents="none" data-grid-kind={grid.kind}>
      {minorD && (
        <path
          d={minorD}
          fill="none"
          stroke="var(--ui-border)"
          strokeOpacity={0.65}
          strokeWidth={1}
          vectorEffect="non-scaling-stroke"
        />
      )}
      {majorD && (
        <path
          d={majorD}
          fill="none"
          stroke="var(--ui-border-strong)"
          strokeOpacity={0.75}
          strokeWidth={1}
          vectorEffect="non-scaling-stroke"
        />
      )}
      {dots.length > 0 && (
        <g fill="var(--ui-border-strong)" fillOpacity={0.85}>
          {dots.map((p) => (
            <circle key={`${p.x}:${p.y}`} cx={p.x} cy={p.y} r={dotRadius} />
          ))}
        </g>
      )}

      {/* Subtle optical overshoot reference lines */}
      {overshootYs.map((y) => (
        <line
          key={`ov-${y}`}
          x1={minX}
          x2={maxX}
          y1={y}
          y2={y}
          stroke="var(--ui-border-strong)"
          strokeOpacity={0.5}
          strokeWidth={1}
          strokeDasharray="3 5"
          vectorEffect="non-scaling-stroke"
        />
      ))}

      {/* Active smart snap guide lines while dragging */}
      {snapGuides.map((g, i) => (
        <line
          key={`sg-${i}`}
          x1={g.x1}
          y1={g.y1}
          x2={g.x2}
          y2={g.y2}
          stroke="var(--ui-hand-dot)"
          strokeOpacity={0.9}
          strokeWidth={1.25}
          strokeDasharray={g.kind === 'point' ? '4 3' : undefined}
          vectorEffect="non-scaling-stroke"
          data-snap-guide={g.kind}
        />
      ))}
    </g>
  );
}
