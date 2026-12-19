/**
 * @license
 * Copyright (c) 2026 Xue Studios LLC
 * SPDX-License-Identifier: Apache-2.0
 */
import { describe, expect, it } from 'vitest';
import { gradientIdOf, newGradientId, readGradient, writeGradient, type FillGradient } from './gradientFill';

const G: FillGradient = {
  type: 'linear',
  angle: 90,
  stops: [
    { offset: 0, color: '#ff0000', opacity: 1 },
    { offset: 1, color: '#0000ff', opacity: 0.5 },
  ],
};

describe('gradientFill', () => {
  it('reads the id from a url() fill', () => {
    expect(gradientIdOf('url(#g1)')).toBe('g1');
    expect(gradientIdOf("url('#a-b')")).toBe('a-b');
    expect(gradientIdOf('#fff')).toBeNull();
    expect(gradientIdOf(undefined)).toBeNull();
  });

  it('round-trips a linear gradient through defs', () => {
    const defs = writeGradient('', 'g1', G);
    const back = readGradient(defs, 'g1');
    expect(back?.type).toBe('linear');
    expect(back?.angle).toBeCloseTo(90);
    expect(back?.stops).toEqual(G.stops);
  });

  it('replaces the gradient with the same id and keeps the rest of defs', () => {
    const other = '<clipPath id="c"><rect width="1" height="1"/></clipPath>';
    const once = writeGradient(other, 'g1', G);
    const twice = writeGradient(once, 'g1', { ...G, type: 'radial' });
    expect(twice).toContain(other);
    expect(twice.match(/id="g1"/g)).toHaveLength(1);
    expect(readGradient(twice, 'g1')?.type).toBe('radial');
  });

  it('reads stops written with style and percentages', () => {
    const defs =
      '<linearGradient id="x" x1="0" y1="0" x2="1" y2="0"><stop offset="20%" style="stop-color:#00ff00;stop-opacity:.4"/><stop offset="100%" stop-color="#000"/></linearGradient>';
    expect(readGradient(defs, 'x')).toEqual({
      type: 'linear',
      angle: 0,
      stops: [
        { offset: 0.2, color: '#00ff00', opacity: 0.4 },
        { offset: 1, color: '#000', opacity: 1 },
      ],
    });
  });

  it('returns null for a missing id', () => {
    expect(readGradient(writeGradient('', 'g1', G), 'nope')).toBeNull();
  });

  it('picks an id not used in defs', () => {
    const defs = writeGradient('', 'grad-a', G);
    expect(newGradientId(defs, 'a')).toBe('grad-a-2');
    expect(newGradientId('', 'a')).toBe('grad-a');
  });

  it('escapes colour and id so they cannot inject markup', () => {
    const defs = writeGradient('', 'a"b', {
      ...G,
      stops: [{ offset: 0, color: '#fff"/><script>x</script><stop x="', opacity: 1 }, G.stops[1]],
    });
    expect(defs).not.toContain('<script>');
    expect(defs).toContain('id="a&quot;b"');
  });
});
