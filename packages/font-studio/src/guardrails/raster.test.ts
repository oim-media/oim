/**
 * @license
 * Copyright (c) 2026 Xue Studios LLC
 * SPDX-License-Identifier: Apache-2.0
 */

import { expect, it } from 'vitest';
import { dilatePackedMask, packMaskBits } from './raster.js';

it('dilates a packed mask like the pixel-by-pixel definition, across words and at the edges', () => {
  const size = 64;
  const radius = 2;
  const pixels = [[0, 0], [31, 5], [32, 20], [63, 10], [0, 41], [30, 63], [63, 63]];
  const mask = new Uint8Array(size * size);
  const expected = new Uint8Array(size * size);
  for (const [x, y] of pixels) {
    mask[y * size + x] = 1;
    for (let j = Math.max(0, y - radius); j <= Math.min(size - 1, y + radius); j++) {
      for (let i = Math.max(0, x - radius); i <= Math.min(size - 1, x + radius); i++) expected[j * size + i] = 1;
    }
  }
  expect(dilatePackedMask(packMaskBits(mask), radius, size)).toEqual(packMaskBits(expected));
});
