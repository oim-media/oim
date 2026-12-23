/**
 * @license
 * Copyright (c) 2026 Xue Studios LLC
 * SPDX-License-Identifier: Apache-2.0
 */

import { unzlibSync } from 'fflate';
import { describe, expect, it } from 'vitest';
import { createAldabaDisplayProject } from '../samples/aldaba-display.js';
import { MAX_SAMPLE_TEXT, renderSamplePng, SAMPLE_PNG_WIDTH } from './sample-png.js';

describe('renderSamplePng', () => {
  const project = createAldabaDisplayProject();

  it('writes a valid grayscale PNG with ink, and the same bytes every time', () => {
    const png = renderSamplePng(project, 'Ñandú 7');
    expect([...png.subarray(0, 8)]).toEqual([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
    const view = new DataView(png.buffer);
    const width = view.getUint32(16);
    const height = view.getUint32(20);
    expect(width).toBe(SAMPLE_PNG_WIDTH);
    const rows = unzlibSync(png.subarray(41, 41 + view.getUint32(33)));
    expect(rows.length).toBe(height * (width + 1));
    expect(rows.includes(255)).toBe(true);
    expect(rows.reduce((n, v, i) => n + (i % (width + 1) !== 0 && v === 0 ? 1 : 0), 0)).toBeGreaterThan(5000);
    expect(renderSamplePng(project, 'Ñandú 7')).toEqual(png);
  });

  it('refuses text that is empty or too long', () => {
    expect(() => renderSamplePng(project, '  ')).toThrow(/1 to 40/);
    expect(() => renderSamplePng(project, 'a'.repeat(MAX_SAMPLE_TEXT + 1))).toThrow(/1 to 40/);
  });
});
