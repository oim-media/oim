/**
 * @license
 * Copyright (c) 2026 Xue Studios LLC
 * SPDX-License-Identifier: Apache-2.0
 */

import { describe, expect, it } from 'vitest';
import { createFontProject } from './alphabet.js';
import {
  buildGridReferenceSpec,
  constrainPointAngle,
  quantizeToIsometric,
  quantizeToItalic,
  quantizeToRectilinear,
  snapContoursToGrid,
  snapPointToGrid,
} from './grid.js';

describe('typographic grids and snapping', () => {
  const project = createFontProject({
    familyName: 'Grid Test',
    charset: 'spanish',
    author: 'Test Author',
  });

  it('quantizes cleanly to rectilinear, isometric 30/60, and italic slant-aligned grids', () => {
    expect(quantizeToRectilinear(114, 246, 10)).toEqual({ x: 110, y: 250 });

    // Isometric lattice: column step = 20 * sqrt(3)/2 ≈ 17.3205, odd columns shifted by +10 in Y
    const iso = quantizeToIsometric(18, 11, 20);
    expect(Math.abs(iso.x - 10 * Math.sqrt(3))).toBeLessThan(0.05);
    expect(iso.y).toBe(10);

    // Italic grid at 15 degrees: x shifts by y * tan(15°)
    const itPt = quantizeToItalic(100 + 200 * Math.tan((15 * Math.PI) / 180) + 1.5, 198, 20, 15);
    expect(itPt.y).toBe(200);
    expect(Math.abs(itPt.x - (100 + 200 * Math.tan((15 * Math.PI) / 180)))).toBeLessThan(0.05);
  });

  it('prioritizes typographic metrics, overshoot, and reference points over grid ticks', () => {
    // Near capHeight (700) -> snaps to 700 and emits a metric guide
    const capSnap = snapPointToGrid(
      { x: 123, y: 696 },
      {
        metrics: project.metrics,
        overshoot: project.params.overshoot,
        grid: { kind: 'rectilinear', step: 20 },
        tolerance: 8,
      }
    );
    expect(capSnap.y).toBe(project.metrics.capHeight);
    expect(capSnap.snapLabel).toBe('capHeight');
    expect(capSnap.guides.some((g) => g.kind === 'metric' && g.label === 'capHeight')).toBe(true);

    // Near optical overshoot (-14) -> snaps to -14
    const ovSnap = snapPointToGrid(
      { x: 200, y: -12 },
      {
        metrics: project.metrics,
        overshoot: 14,
        tolerance: 6,
      }
    );
    expect(ovSnap.y).toBe(-14);
    expect(ovSnap.guides.some((g) => g.kind === 'overshoot')).toBe(true);

    // Smart alignment to another anchor point
    const refSnap = snapPointToGrid(
      { x: 213, y: 251 },
      {
        referencePoints: [{ x: 209, y: 248 }],
        tolerance: 6,
      }
    );
    expect(refSnap.x).toBe(209);
    expect(refSnap.y).toBe(248);
    expect(refSnap.guides.filter((g) => g.kind === 'point')).toHaveLength(2);
  });

  it('constrains angles cleanly with Shift for orthogonal, isometric, and italic grids', () => {
    const ortho = constrainPointAngle(150, 108, { x: 100, y: 100 });
    expect(ortho).toEqual({ x: 150, y: 100 });

    const iso = constrainPointAngle(187, 152, { x: 100, y: 100 }, { kind: 'isometric', step: 20 });
    const angle = (Math.atan2(iso.y - 100, iso.x - 100) * 180) / Math.PI;
    expect(Math.abs(angle - 30)).toBeLessThan(0.5);
  });

  it('keeps the Shift line straight although a grid, a metric and another point are within reach', () => {
    const constrainOrigin = { x: 103, y: 505 };
    const snapped = snapPointToGrid(
      { x: 260, y: 508 },
      {
        constrainAxis: true,
        constrainOrigin,
        grid: { kind: 'rectilinear', step: 50 },
        metrics: project.metrics,
        referencePoints: [{ x: 262, y: 503 }],
      }
    );
    expect(snapped).toMatchObject({ x: 260, y: 505, snappedX: false, snappedY: false, guides: [] });
  });

  it('snaps whole contours and emits a complete MCP-friendly typographic grid reference', () => {
    const snapped = snapContoursToGrid(
      [
        {
          commands: [
            { type: 'M', x: 19.2, y: 1.4 },
            { type: 'L', x: 19.8, y: 698.6 },
            { type: 'L', x: 101.1, y: 699.2 },
            { type: 'L', x: 99.4, y: -1.1 },
            { type: 'Z' },
          ],
        },
      ],
      { kind: 'rectilinear', step: 10 },
      project.metrics,
      project.params.overshoot,
      6
    );
    expect(snapped[0].commands[0]).toEqual({ type: 'M', x: 20, y: 0 });
    expect(snapped[0].commands[1]).toEqual({ type: 'L', x: 20, y: 700 });

    const spec = buildGridReferenceSpec(project, { kind: 'isometric', step: 20 });
    expect(spec.metrics.capHeight).toBe(project.metrics.capHeight);
    expect(spec.metrics.capOvershoot).toBe(project.metrics.capHeight + project.params.overshoot);
    expect(spec.axisVectors.some((v) => v.name === 'iso+30')).toBe(true);
  });
});
