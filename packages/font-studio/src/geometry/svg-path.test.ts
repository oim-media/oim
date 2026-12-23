/**
 * @license
 * Copyright (c) 2026 Xue Studios LLC
 * SPDX-License-Identifier: Apache-2.0
 */

import { describe, expect, it } from 'vitest';
import {
  SvgPathParseError,
  contoursToSvgPath,
  parseSvgPathToContours,
  validateAndNormalizeSvgPath,
} from './svg-path.js';

describe('strict SVG path parser', () => {
  it('parses M L H V C S Q T A Z into clean ID-free cubic contours', () => {
    const d =
      'M 0 0 H 100 V 100 L 80 120 Q 50 150 20 120 T 0 100 C 0 80 10 60 20 50 S 10 20 0 0 Z';
    const contours = parseSvgPathToContours(d);
    expect(contours).toHaveLength(1);
    const cmds = contours[0].commands;
    expect(cmds[0]).toEqual({ type: 'M', x: 0, y: 0 });
    expect(cmds[cmds.length - 1]).toEqual({ type: 'Z' });
    // Quadratic Q/T elevated to C; no Q or transient id remains anywhere.
    for (const cmd of cmds) {
      expect(['M', 'L', 'C', 'Z']).toContain(cmd.type);
      expect('id' in cmd).toBe(false);
      expect('handleMode' in cmd).toBe(false);
    }
    // Calling twice produces deeply identical output (no global counter leakage).
    expect(parseSvgPathToContours(d)).toEqual(contours);
  });

  it('splits compact SVG arc flags like A50 50 0 01100 0 without losing the arc', () => {
    const normalized = validateAndNormalizeSvgPath('M0 0 A50 50 0 01100 0 Z');
    expect(normalized).toBe('M 0 0 A 50 50 0 0 1 100 0 Z');
    const contours = parseSvgPathToContours('M0 0 A50 50 0 01100 0 Z');
    expect(contours).toHaveLength(1);
    const cubics = contours[0].commands.filter((c) => c.type === 'C');
    expect(cubics.length).toBeGreaterThanOrEqual(2);
    const lastCubic = cubics[cubics.length - 1];
    if (lastCubic.type === 'C') {
      expect(lastCubic.x).toBeCloseTo(100, 4);
      expect(lastCubic.y).toBeCloseTo(0, 4);
    }
  });

  it('rejects truncated commands like M0 0 L100 0 L100 with exact position', () => {
    let caught: unknown;
    try {
      parseSvgPathToContours('M0 0 L100 0 L100');
    } catch (e) {
      caught = e;
    }
    expect(caught).toBeInstanceOf(SvgPathParseError);
    expect((caught as SvgPathParseError).position).toBe(16);
  });

  it('rejects injected junk tokens like M0 0 <script> L10 10 with exact position', () => {
    let caught: unknown;
    try {
      parseSvgPathToContours('M0 0 <script> L10 10');
    } catch (e) {
      caught = e;
    }
    expect(caught).toBeInstanceOf(SvgPathParseError);
    expect((caught as SvgPathParseError).position).toBe(5);
  });

  it('rejects overflowing numbers like L1e999 5 (Infinity) with exact position', () => {
    let caught: unknown;
    try {
      parseSvgPathToContours('M0 0 L1e999 5');
    } catch (e) {
      caught = e;
    }
    expect(caught).toBeInstanceOf(SvgPathParseError);
    expect((caught as SvgPathParseError).position).toBe(6);
  });

  it('rejects paths that do not start with M or m', () => {
    let caught: unknown;
    try {
      parseSvgPathToContours('L10 10 L20 20 Z');
    } catch (e) {
      caught = e;
    }
    expect(caught).toBeInstanceOf(SvgPathParseError);
    expect((caught as SvgPathParseError).position).toBe(0);
  });

  it('enforces maxLength and maxPoints limits', () => {
    expect(() => parseSvgPathToContours('M0 0 L10 10 Z', { maxLength: 5 })).toThrow(SvgPathParseError);
    expect(() => parseSvgPathToContours('M0 0 L10 0 L20 0 L30 0 Z', { maxPoints: 2 })).toThrow(
      SvgPathParseError
    );
  });

  it('round-trips contours cleanly via contoursToSvgPath', () => {
    const contours = parseSvgPathToContours('M0 0 L100 0 L100 200 L0 200 Z');
    const serialized = contoursToSvgPath(contours);
    expect(parseSvgPathToContours(serialized)).toEqual(contours);
  });
});
