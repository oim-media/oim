/**
 * @license
 * Copyright (c) 2026 Xue Studios LLC
 * SPDX-License-Identifier: Apache-2.0
 */

import { describe, expect, it } from 'vitest';
import {
  boldParams,
  createFontProject,
  measureGlyphStroke,
  resetGlyph,
  resolveGlyphContours,
  setCustomGlyph,
  updateDesignParams,
} from './alphabet.js';
import { checkContourCleanliness } from './boolean.js';
import { computeContoursBBox, rectContour } from './contours.js';
import { getMissingCharacters } from '../schema/charsets.js';
import { getKerningValue, setKerningPair } from '../spacing/kerning.js';

describe('parametric base alphabet', () => {
  it('draws every glyph at slider positions that used to report a false self-intersection', () => {
    const start = { verticalStem: 92, horizontalStem: 54, contrast: 0.28, serif: 0, cornerRadius: 0, slant: 0 };
    for (const params of [{ verticalStem: 135 }, { verticalStem: 144 }, { cornerRadius: 1 }, { slant: -2 }]) {
      const project = createFontProject({
        familyName: 'Test Display',
        charset: 'spanish',
        author: 'Xue Studios LLC',
        params: { ...start, ...params },
      });
      expect(checkContourCleanliness(resolveGlyphContours(project, 'J')).ok).toBe(true);
    }
  });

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

  it('resetGlyph restores a hand-edited glyph to parametric outlines while preserving other edits and manual kerning', () => {
    const base = createFontProject({
      familyName: 'Reset Test',
      charset: 'spanish',
      author: 'Test Author',
      params: { verticalStem: 92, horizontalStem: 66, contrast: 0.28, serif: 12 },
    });
    const originalR = structuredClone(base.glyphs.R);

    setCustomGlyph(base, 'R', [rectContour(20, 0, 220, 700)], { advanceWidth: 260 });
    setCustomGlyph(base, 'A', [rectContour(30, 0, 240, 700)], { advanceWidth: 300 });
    setKerningPair(base, 'T', 'o', -15);
    expect(base.glyphs.R.handEdited).toBe(true);

    const restored = resetGlyph(base, 'R');
    // Original project is not mutated
    expect(base.glyphs.R.handEdited).toBe(true);
    // Restored glyph matches parametric generation
    expect(restored.glyphs.R.handEdited).toBe(false);
    expect(restored.glyphs.R.contours).toEqual(originalR.contours);
    expect(restored.glyphs.R.advanceWidth).toBe(originalR.advanceWidth);
    // Other hand-edited glyph and manual kerning stay intact
    expect(restored.glyphs.A.handEdited).toBe(true);
    expect(restored.glyphs.A.contours).toEqual(base.glyphs.A.contours);
    expect(getKerningValue(restored, 'T', 'o')).toBe(-15);

    expect(() => resetGlyph(base, 'nonexistent')).toThrow(/not found/i);
  });

  it('boldParams scales verticalStem by 1.55 (max 150) and horizontalStem by 1.41 (max 95)', () => {
    const regular = {
      verticalStem: 92,
      horizontalStem: 66,
      contrast: 0.28,
      serif: 15,
      cornerRadius: 6,
      slant: 4,
      overshoot: 14,
    };
    const bold = boldParams(regular);
    expect(bold.verticalStem).toBe(143);
    expect(bold.horizontalStem).toBe(93);
    expect(bold.contrast).toBe(0.28);
    expect(bold.serif).toBe(15);
    expect(bold.cornerRadius).toBe(6);
    expect(bold.slant).toBe(4);
    expect(regular.verticalStem).toBe(92);

    // Clamping at upper limits 150 and 95
    const heavyBold = boldParams({ ...regular, verticalStem: 120, horizontalStem: 80 });
    expect(heavyBold.verticalStem).toBe(150);
    expect(heavyBold.horizontalStem).toBe(95);
  });
});
