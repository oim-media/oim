/**
 * @license
 * Copyright (c) 2026 Xue Studios LLC
 * SPDX-License-Identifier: Apache-2.0
 */

import { describe, expect, it } from 'vitest';
import { expandStroke } from './stroke.js';
import { checkContourCleanliness, finalizeContours } from './boolean.js';
import { computeContoursBBox } from './contours.js';

describe('elliptical stroke expansion', () => {
  it('expands vertical and horizontal strokes to their exact target thicknesses', () => {
    const vertical = finalizeContours(
      expandStroke(
        { start: { x: 100, y: 0 }, segments: [{ type: 'L', to: { x: 100, y: 500 } }] },
        { verticalWidth: 96, horizontalWidth: 64 }
      ),
      { glyphName: 'vStroke' }
    );
    const vBox = computeContoursBBox(vertical)!;
    expect(vBox.width).toBeCloseTo(96, 0);
    expect(vBox.height).toBeCloseTo(500, 0);
    expect(checkContourCleanliness(vertical).ok).toBe(true);

    const horizontal = finalizeContours(
      expandStroke(
        { start: { x: 0, y: 200 }, segments: [{ type: 'L', to: { x: 400, y: 200 } }] },
        { verticalWidth: 96, horizontalWidth: 64 }
      ),
      { glyphName: 'hStroke' }
    );
    const hBox = computeContoursBBox(horizontal)!;
    expect(hBox.width).toBeCloseTo(400, 0);
    expect(hBox.height).toBeCloseTo(64, 0);
    expect(checkContourCleanliness(horizontal).ok).toBe(true);
  });

  it('expands a curved arch smoothly with modulated contrast and clean contours', () => {
    const arch = finalizeContours(
      expandStroke(
        {
          start: { x: 100, y: 340 },
          segments: [
            {
              type: 'C',
              cp1: { x: 100, y: 490 },
              cp2: { x: 380, y: 490 },
              to: { x: 380, y: 340 },
            },
            { type: 'L', to: { x: 380, y: 0 } },
          ],
        },
        { verticalWidth: 90, horizontalWidth: 62, startScale: 0.78, midScale: 0.96, endScale: 1.0 }
      ),
      { glyphName: 'arch' }
    );
    expect(arch).toHaveLength(1);
    expect(checkContourCleanliness(arch).ok).toBe(true);
  });
});
