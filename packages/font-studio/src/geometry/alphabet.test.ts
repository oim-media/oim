/**
 * @license
 * Copyright (c) 2026 Xue Studios LLC
 * SPDX-License-Identifier: Apache-2.0
 */

import { describe, expect, it } from 'vitest';
import {
  createFontProject,
  measureGlyphStroke,
  resolveGlyphContours,
  setCustomGlyph,
  updateDesignParams,
} from './alphabet.js';
import { checkContourCleanliness } from './boolean.js';
import { computeContoursBBox, rectContour } from './contours.js';
import { getMissingCharacters } from '../schema/charsets.js';

describe('parametric base alphabet', () => {
  it('generates complete basic, spanish, and latin charsets with zero missing characters and clean outlines', () => {
    for (const charset of ['basic', 'spanish', 'latin'] as const) {
      const project = createFontProject({
        familyName: 'Test Display',
        charset,
        author: 'Xue Studios LLC',
        params: { serif: 22, contrast: 0.3 },
      });

      const missing = getMissingCharacters(project, charset);
      expect(missing.missingNotdef).toBe(false);
      expect(missing.missing).toEqual([]);

      // Every glyph with outlines must pass strict post-rounding cleanliness checks.
      for (const name of Object.keys(project.glyphs)) {
        const contours = resolveGlyphContours(project, name);
        if (name === 'space' || name === 'nbspace') {
          expect(contours).toHaveLength(0);
          continue;
        }
        expect(contours.length, `glyph ${name} should be visible`).toBeGreaterThan(0);
        const report = checkContourCleanliness(contours);
        expect(report.ok, `glyph ${name} cleanliness: ${JSON.stringify(report)}`).toBe(true);
      }
    }
  });

  it('uses reusable components for h, m, u and anchor-attached diacritics for Spanish accents', () => {
    const project = createFontProject({
      familyName: 'Comp Test',
      charset: 'spanish',
      author: 'Xue Studios LLC',
    });

    expect(project.glyphs.h.components?.some((c) => c.glyph === 'n')).toBe(true);
    expect(project.glyphs.m.components?.some((c) => c.glyph === 'n')).toBe(true);
    expect(project.glyphs.u.components?.some((c) => c.glyph === 'n')).toBe(true);

    for (const acc of ['aacute', 'eacute', 'iacute', 'oacute', 'uacute']) {
      const comps = project.glyphs[acc].components!;
      expect(comps).toHaveLength(2);
      expect(comps[1].glyph).toBe('acute');
      expect(comps[1].anchor).toEqual({ base: 'top', mark: '_top' });
    }
    // í uses dotlessi so the accent never collides with a dot.
    expect(project.glyphs.iacute.components![0].glyph).toBe('dotlessi');
    expect(project.glyphs.ntilde.components![0].glyph).toBe('n');
    expect(project.glyphs.ntilde.components![1].glyph).toBe('tildecomb');

    // Resolved accented glyph sits above the base glyph.
    const aBox = computeContoursBBox(resolveGlyphContours(project, 'a'))!;
    const aacuteBox = computeContoursBBox(resolveGlyphContours(project, 'aacute'))!;
    expect(aacuteBox.maxY).toBeGreaterThan(aBox.maxY + 80);
  });

  it('regenerates non-hand-edited glyphs when global params change while preserving hand-edited glyphs', () => {
    const project = createFontProject({
      familyName: 'Param Regen',
      charset: 'basic',
      author: 'Xue Studios LLC',
      params: { verticalStem: 86, horizontalStem: 62 },
    });

    const customContours = [rectContour(40, 0, 260, 700)];
    setCustomGlyph(project, 'A', customContours, { advanceWidth: 340 });
    expect(project.glyphs.A.handEdited).toBe(true);

    const hBefore = measureGlyphStroke(project, 'H', { yRatio: 0.25 }).horizontalCutWidth!;
    const updated = updateDesignParams(project, { verticalStem: 124, horizontalStem: 88 });
    const hAfter = measureGlyphStroke(updated, 'H', { yRatio: 0.25 }).horizontalCutWidth!;

    expect(hAfter).toBeGreaterThan(hBefore + 25);
    expect(updated.glyphs.A.handEdited).toBe(true);
    expect(updated.glyphs.A.contours).toEqual(project.glyphs.A.contours);
    expect(updated.glyphs.A.advanceWidth).toBe(340);
  });
});
