/**
 * @license
 * Copyright (c) 2026 Xue Studios LLC
 * SPDX-License-Identifier: Apache-2.0
 */

import { describe, expect, it } from 'vitest';
import {
  computeContoursBBox,
  contourSignedArea,
  ellipseContour,
  insertExtrema,
  mirrorContours,
  normalizeWinding,
  polygonContour,
  rectContour,
  reverseContour,
  rotateContours,
  roundContoursToIntegers,
  scaleContours,
  slantContours,
  translateContours,
} from './contours.js';

describe('contours primitives and transforms', () => {
  it('computes exact signed area and enforces CFF winding (CCW outer, CW hole)', () => {
    const outer = rectContour(0, 0, 200, 300);
    const hole = rectContour(50, 50, 100, 200);
    expect(contourSignedArea(outer)).toBeCloseTo(60000, 4);

    // Deliberately pass inverted windings: outer CW, hole CCW
    const fixed = normalizeWinding([reverseContour(outer), hole]);
    expect(fixed).toHaveLength(2);
    expect(contourSignedArea(fixed[0])).toBeGreaterThan(0);
    expect(contourSignedArea(fixed[1])).toBeLessThan(0);
  });

  it('creates rounded rectangles, ellipses, and polygons with accurate bounding boxes', () => {
    const r = rectContour(10, 20, 100, 80, 15);
    const rb = computeContoursBBox([r])!;
    expect(rb.minX).toBeCloseTo(10, 3);
    expect(rb.minY).toBeCloseTo(20, 3);
    expect(rb.maxX).toBeCloseTo(110, 3);
    expect(rb.maxY).toBeCloseTo(100, 3);

    const e = ellipseContour(100, 200, 60, 90);
    const eb = computeContoursBBox([e])!;
    expect(eb.minX).toBeCloseTo(40, 3);
    expect(eb.maxX).toBeCloseTo(160, 3);
    expect(eb.minY).toBeCloseTo(110, 3);
    expect(eb.maxY).toBeCloseTo(290, 3);

    const tri = polygonContour([
      { x: 0, y: 0 },
      { x: 100, y: 0 },
      { x: 50, y: 100 },
    ]);
    expect(contourSignedArea(tri)).toBeCloseTo(5000, 4);
  });

  it('inserts extrema points on rotated ellipses', () => {
    const rotated = rotateContours([ellipseContour(100, 100, 80, 40)], 35, { x: 100, y: 100 });
    const beforeCubics = rotated[0].commands.filter((c) => c.type === 'C').length;
    const withExtrema = insertExtrema(rotated);
    const afterCubics = withExtrema[0].commands.filter((c) => c.type === 'C').length;
    expect(beforeCubics).toBe(4);
    expect(afterCubics).toBeGreaterThan(4);

    const boxBefore = computeContoursBBox(rotated)!;
    const boxAfter = computeContoursBBox(withExtrema)!;
    expect(boxAfter.minX).toBeCloseTo(boxBefore.minX, 2);
    expect(boxAfter.maxX).toBeCloseTo(boxBefore.maxX, 2);
    expect(boxAfter.minY).toBeCloseTo(boxBefore.minY, 2);
    expect(boxAfter.maxY).toBeCloseTo(boxBefore.maxY, 2);
  });

  it('preserves positive outer winding under mirror, scale, translate, and slant', () => {
    const base = [rectContour(0, 0, 100, 200)];
    const mirrored = mirrorContours(base, 'x', 50);
    expect(contourSignedArea(mirrored[0])).toBeCloseTo(20000, 4);

    const scaled = scaleContours(base, 2, 0.5);
    expect(contourSignedArea(scaled[0])).toBeCloseTo(20000, 4);

    const moved = translateContours(base, 50, -25);
    expect(computeContoursBBox(moved)!.minX).toBeCloseTo(50, 4);

    const slanted = slantContours(base, 10);
    expect(computeContoursBBox(slanted)!.maxX).toBeGreaterThan(130);
    expect(contourSignedArea(slanted[0])).toBeCloseTo(20000, 2);
  });

  it('rounds all coordinates cleanly to integers', () => {
    const rounded = roundContoursToIntegers([ellipseContour(100.3, 200.7, 50.4, 80.6)]);
    for (const cmd of rounded[0].commands) {
      if (cmd.type === 'M' || cmd.type === 'L') {
        expect(Number.isInteger(cmd.x)).toBe(true);
        expect(Number.isInteger(cmd.y)).toBe(true);
      } else if (cmd.type === 'C') {
        expect(Number.isInteger(cmd.cp1x)).toBe(true);
        expect(Number.isInteger(cmd.cp1y)).toBe(true);
        expect(Number.isInteger(cmd.cp2x)).toBe(true);
        expect(Number.isInteger(cmd.cp2y)).toBe(true);
        expect(Number.isInteger(cmd.x)).toBe(true);
        expect(Number.isInteger(cmd.y)).toBe(true);
      }
    }
  });
});
