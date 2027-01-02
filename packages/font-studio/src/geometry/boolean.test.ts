/**
 * @license
 * Copyright (c) 2026 Xue Studios LLC
 * SPDX-License-Identifier: Apache-2.0
 */

import { describe, expect, it } from 'vitest';
import {
  GlyphGeometryError,
  checkContourCleanliness,
  finalizeContours,
  intersectContours,
  subtractContours,
  unionContours,
} from './boolean.js';
import { contourSignedArea, ellipseContour, rectContour, reverseContour } from './contours.js';
import type { Contour } from '../schema/types.js';

describe('boolean operations and contour cleanliness', () => {
  it('handles coincident edges cleanly in union and difference', () => {
    const left = [rectContour(0, 0, 100, 200)];
    const right = [rectContour(100, 0, 100, 200)]; // Shares exact edge x=100
    const merged = finalizeContours(unionContours(left, right), { glyphName: 'coincident' });
    expect(merged).toHaveLength(1);
    expect(contourSignedArea(merged[0])).toBeCloseTo(40000, 1);
    expect(checkContourCleanliness(merged).ok).toBe(true);
  });

  it('handles tangent curves cleanly', () => {
    const c1 = [ellipseContour(100, 100, 50, 50)];
    const c2 = [ellipseContour(200, 100, 50, 50)]; // Externally tangent at (150, 100)
    const u = finalizeContours(unionContours(c1, c2), { glyphName: 'tangent' });
    expect(u.length).toBeGreaterThanOrEqual(1);
    const totalArea = u.reduce((s, c) => s + contourSignedArea(c), 0);
    const expectedArea = 2 * Math.PI * 50 * 50;
    expect(Math.abs(totalArea - expectedArea) / expectedArea).toBeLessThan(0.01);
    expect(checkContourCleanliness(u).ok).toBe(true);
  });

  it('handles identical contours in union, difference, and intersection', () => {
    const a = [rectContour(20, 30, 150, 250)];
    const b = [rectContour(20, 30, 150, 250)];

    const u = finalizeContours(unionContours(a, b), { glyphName: 'idUnion' });
    expect(u).toHaveLength(1);
    expect(contourSignedArea(u[0])).toBeCloseTo(37500, 1);

    const diff = subtractContours(a, b);
    expect(diff).toHaveLength(0);

    const inter = finalizeContours(intersectContours(a, b), { glyphName: 'idInter' });
    expect(inter).toHaveLength(1);
    expect(contourSignedArea(inter[0])).toBeCloseTo(37500, 1);
  });

  it('handles nested holes (island inside hole inside outer) with alternating windings', () => {
    const outer = [rectContour(0, 0, 400, 400)];
    const hole = [rectContour(60, 60, 280, 280)];
    const island = [rectContour(140, 140, 120, 120)];

    const ring = subtractContours(outer, hole);
    const nested = finalizeContours(unionContours(ring, island), { glyphName: 'nested' });
    expect(nested).toHaveLength(3);
    const areas = nested.map((c) => contourSignedArea(c)).sort((a, b) => Math.abs(b) - Math.abs(a));
    expect(areas[0]).toBeGreaterThan(0); // Outer CCW
    expect(areas[1]).toBeLessThan(0); // Hole CW
    expect(areas[2]).toBeGreaterThan(0); // Island CCW
    expect(checkContourCleanliness(nested).ok).toBe(true);
  });

  it('handles very small shapes cleanly', () => {
    const tinyA = [rectContour(0, 0, 4, 4)];
    const tinyB = [rectContour(2, 2, 4, 4)];
    const u = finalizeContours(unionContours(tinyA, tinyB), { glyphName: 'tiny' });
    expect(u).toHaveLength(1);
    expect(contourSignedArea(u[0])).toBeCloseTo(28, 1);
    expect(checkContourCleanliness(u).ok).toBe(true);
  });

  it('detects self-intersections and open contours in checkContourCleanliness', () => {
    const bowtie: Contour = {
      commands: [
        { type: 'M', x: 0, y: 0 },
        { type: 'L', x: 100, y: 100 },
        { type: 'L', x: 100, y: 0 },
        { type: 'L', x: 0, y: 100 },
        { type: 'Z' },
      ],
    };
    const report = checkContourCleanliness([bowtie]);
    expect(report.ok).toBe(false);
    expect(report.selfIntersections.length).toBeGreaterThan(0);

    const open: Contour = {
      commands: [
        { type: 'M', x: 0, y: 0 },
        { type: 'L', x: 100, y: 0 },
        { type: 'L', x: 100, y: 100 },
      ],
    };
    const openReport = checkContourCleanliness([open]);
    expect(openReport.ok).toBe(false);
    expect(openReport.openContours).toEqual([0]);
  });

  it('accepts a handle resting on its own point, and still rejects a real loop', () => {
    const closed = (...c: [number, number, number, number, number, number]) => ({
      commands: [
        { type: 'M' as const, x: 183, y: 38 },
        { type: 'C' as const, cp1x: c[0], cp1y: c[1], cp2x: c[2], cp2y: c[3], x: c[4], y: c[5] },
        { type: 'L' as const, x: 137, y: 38 },
        { type: 'Z' as const },
      ],
    });
    expect(checkContourCleanliness([closed(183, 38, 137, 75, 137, 125)]).selfIntersections).toEqual([]);
    expect(checkContourCleanliness([closed(183, 38, 183, 125, 183, 125)]).selfIntersections).toEqual([]);
    expect(checkContourCleanliness([closed(383, 238, 0, 238, 200, 38)]).selfIntersections).toContain(
      'contour 0 segment 0 self-intersects'
    );
  });

  it('throws GlyphGeometryError with glyph name when finalizeContours cannot produce a clean contour', () => {
    const openBad: Contour = {
      commands: [
        { type: 'M', x: 0, y: 0 },
        { type: 'L', x: 100, y: 0 },
        { type: 'L', x: 100, y: 100 },
      ],
    };
    let caught: unknown;
    try {
      finalizeContours([openBad], { glyphName: 'BrokenGlyph', mergeOverlaps: false });
    } catch (e) {
      caught = e;
    }
    expect(caught).toBeInstanceOf(GlyphGeometryError);
    expect((caught as GlyphGeometryError).glyphName).toBe('BrokenGlyph');
    expect((caught as Error).message).toContain('BrokenGlyph');
  });

  it('catches post-rounding self-intersections and names the failing glyph', () => {
    // Non-intersecting float contour whose vertices invert past each other upon integer rounding.
    const roundingPinch: Contour = {
      commands: [
        { type: 'M', x: 0, y: 0 },
        { type: 'L', x: 100, y: 0 },
        { type: 'L', x: 100, y: 10.4 },
        { type: 'L', x: 40, y: 10.4 },
        { type: 'L', x: 50, y: 9.6 },
        { type: 'L', x: 0, y: 9.6 },
        { type: 'Z' },
      ],
    };
    expect(checkContourCleanliness([roundingPinch]).ok).toBe(true);
    let caught: unknown;
    try {
      finalizeContours([roundingPinch], { glyphName: 'PinchedAfterRound', mergeOverlaps: false });
    } catch (e) {
      caught = e;
    }
    expect(caught).toBeInstanceOf(GlyphGeometryError);
    expect((caught as GlyphGeometryError).glyphName).toBe('PinchedAfterRound');
  });

  it('adds up strokes that cross, whichever way the letter was traced', () => {
    const bar = rectContour(0, 100, 300, 50);
    const stem = rectContour(125, 0, 50, 250);
    const counter = rectContour(140, 20, 20, 20); // Inside the stem only.
    const ink = (contours: Contour[]) => contours.reduce((sum, c) => sum + contourSignedArea(c), 0);
    const whole = 300 * 50 + 50 * 250 - 50 * 50;
    for (const trace of [(c: Contour) => c, reverseContour]) {
      // The crossing used to come out hollow when a side of one stroke began inside the other.
      for (const order of [[bar, stem], [stem, bar]]) {
        const clean = finalizeContours(order.map(trace), { glyphName: 'Cross', mergeOverlaps: true });
        expect(clean).toHaveLength(1);
        expect(ink(clean)).toBe(whole);
      }
      expect(ink(finalizeContours([bar, stem, counter].map(trace), { glyphName: 'Cross', mergeOverlaps: true }))).toBe(whole - 400);
    }
  });

  it('preserves a hand-drawn counter even when traced with the same winding as the outer contour', () => {
    const outerCCW = rectContour(0, 0, 300, 300);
    const holeAlsoCCW = rectContour(80, 80, 140, 140); // Same CCW winding as outer!
    const clean = finalizeContours([outerCCW, holeAlsoCCW], {
      glyphName: 'SameWindingHole',
      mergeOverlaps: true,
    });
    expect(clean).toHaveLength(2);
    const areas = clean.map((c) => contourSignedArea(c)).sort((a, b) => Math.abs(b) - Math.abs(a));
    expect(areas[0]).toBeGreaterThan(0); // Outer CCW
    expect(areas[1]).toBeLessThan(0); // Hole automatically inverted to CW, NOT erased!
  });
});
