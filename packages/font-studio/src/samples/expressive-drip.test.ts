/**
 * @license
 * Copyright (c) 2026 Xue Studios LLC
 * SPDX-License-Identifier: Apache-2.0
 */

import { describe, expect, it } from 'vitest';
import * as fontkit from 'fontkit';
import * as hb from 'harfbuzzjs';
import { fontEmbedding } from '@oim-media/core';
import {
  EXPRESSIVE_GLYPH_NAMES,
  createExpressiveDripProject,
} from './expressive-drip.js';
import { exportOtf } from '../export/otf.js';
import { updateDesignParams } from '../geometry/alphabet.js';
import { validateFont } from '../validate/validator.js';

describe('expressive hand-drawn SVG d glyphs (Gotera Display)', () => {
  it('parses all 8 hand-drawn SVG d glyphs, passes validateFont, and exports cleanly to OTF', () => {
    const { project, stats } = createExpressiveDripProject();

    expect(stats).toHaveLength(8);
    for (const s of stats) {
      expect(s.finalContours).toBeGreaterThanOrEqual(1);
      expect(s.finalTotalPoints).toBeGreaterThan(20);
      expect(project.glyphs[s.glyph].handEdited).toBe(true);
    }

    // Must pass validator with zero errors and zero false warnings.
    const report = validateFont(project);
    expect(report.errors).toEqual([]);
    expect(report.warnings).toEqual([]);
    expect(report.ok).toBe(true);

    // Export OTF alongside the complete Spanish alphabet.
    const { otf } = exportOtf(project);
    expect(otf.byteLength).toBeLessThan(2 * 1024 * 1024);

    // Core embedding check
    const verdict = fontEmbedding(otf);
    expect(verdict.ok).toBe(true);

    // Independent fontkit inspection of all 8 expressive glyphs + Spanish neighbors
    const fkFont = fontkit.create(Buffer.from(otf));
    if ('fonts' in fkFont) throw new Error('Unexpected collection');
    for (const ch of ['A', 'B', 'R', 'S', 'a', 'e', 'g', 'ñ', 'Á', 'á', 'é', 'H', 'O']) {
      const g = fkFont.glyphForCodePoint(ch.codePointAt(0)!);
      expect(g.id, `glyph ${ch}`).toBeGreaterThan(0);
      expect(g.path.commands.length, `outline commands for ${ch}`).toBeGreaterThan(5);
    }

    // HarfBuzz shaping check
    const blob = new hb.Blob(otf);
    const face = new hb.Face(blob);
    const font = new hb.Font(face);
    const buf = new hb.Buffer();
    buf.addText('SABER agua ñandú');
    buf.guessSegmentProperties();
    hb.shape(font, buf);
    const infos = buf.getGlyphInfos();
    expect(infos.length).toBe('SABER agua ñandú'.length);
    expect(infos.every((i) => i.codepoint > 0)).toBe(true);
  });

  it('preserves all 8 hand-drawn glyphs when global design parameters change', () => {
    const { project } = createExpressiveDripProject();
    const updated = updateDesignParams(project, { verticalStem: 84, horizontalStem: 54, serif: 0 });
    for (const name of EXPRESSIVE_GLYPH_NAMES) {
      expect(updated.glyphs[name].handEdited).toBe(true);
      expect(updated.glyphs[name].contours).toEqual(project.glyphs[name].contours);
    }
  });
});
