/**
 * @license
 * Copyright (c) 2026 Xue Studios LLC
 * SPDX-License-Identifier: Apache-2.0
 */

import { describe, expect, it } from 'vitest';
import {
  DEFAULT_PARAMS,
  LETTERS_FROM_N,
  boldParams,
  createFontProject,
  measureGlyphStroke,
  resetGlyph,
  resolveGlyphContours,
  setCustomGlyph,
  updateDesignParams,
} from './alphabet.js';
import { checkContourCleanliness } from './boolean.js';
import { computeContoursBBox, flattenContour, rectContour, slantContours, translateContours } from './contours.js';
import { parseSvgPathToContours } from './svg-path.js';
import { getMissingCharacters } from '../schema/charsets.js';
import type { Contour, DesignParams } from '../schema/types.js';
import { getKerningValue, setKerningPair } from '../spacing/kerning.js';
import { autoSpaceProject } from '../spacing/metrics.js';
import { validateFont } from '../validate/validator.js';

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

  it('keeps the inside of a heavy J smooth, and lighter ones as they were', () => {
    const drawJ = (params: Partial<DesignParams>) => {
      const project = createFontProject({ familyName: 'Test Display', charset: 'basic', author: 'Xue Studios LLC', params });
      return { project, contours: resolveGlyphContours(project, 'J') };
    };
    // Bold of a 104/76 regular with serifs of 48 used to warn of a hairpin near (283, 252).
    const serifed = boldParams({ ...DEFAULT_PARAMS, verticalStem: 104, horizontalStem: 76, serif: 48 });
    expect(validateFont(drawJ(serifed).project).warnings.filter((w) => w.glyph === 'J')).toEqual([]);

    // The curve after the lowest inner point must leave to the left. At 143, the default bold, it turned back with no warning.
    for (const verticalStem of [92, 124, 125, 135, 143, 150]) {
      const curves = drawJ({ verticalStem, horizontalStem: 93 }).contours[0].commands.filter((c) => c.type === 'C');
      const [toBottom, toTerminal] = curves.slice(-2);
      expect(toTerminal.cp1y).toBe(toBottom.y);
      expect(toBottom.x - toTerminal.cp1x, `stem ${verticalStem}`).toBeGreaterThanOrEqual(9);
    }

    const regular = drawJ({}).contours;
    const x0 = computeContoursBBox(regular)!.minX;
    expect(regular[0].commands.filter((c) => c.type === 'C').at(-1)).toEqual(
      { type: 'C', cp1x: x0 + 127, cp1y: 49, cp2x: x0 + 81, cp2y: 82, x: x0 + 81, y: 127 });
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

  it('centres every accent on its letter, at any weight, slant or serif', () => {
    const centre = (contours: Contour[], slant: number) => {
      const box = computeContoursBBox(slantContours(contours, -slant))!;
      return (box.minX + box.maxX) / 2;
    };
    // The top of these is not over the middle of their outline, so their accents lean on purpose.
    const leaning = ['a', 'E'];
    for (const weight of [400, 700] as const) {
      for (const [slant, serif] of [[0, 0], [12, 0], [-8, 48]]) {
        const base = { ...DEFAULT_PARAMS, slant, serif };
        const project = createFontProject({
          familyName: 'Accent Test', charset: 'latin', weight, author: 'Xue Studios LLC', params: weight === 700 ? boldParams(base) : base,
        });
        const accented = Object.values(project.glyphs).filter((g) => g.components?.[1]?.anchor?.base === 'top');
        expect(accented.length).toBeGreaterThan(40);
        for (const { name, components } of accented) {
          const letter = project.glyphs[components![0].glyph];
          const top = letter.anchors!.find((a) => a.name === 'top')!;
          const off = top.x - top.y * Math.tan((slant * Math.PI) / 180) - centre(resolveGlyphContours(project, letter.name), slant);
          expect(Math.abs(off), `${name} ${weight} slant ${slant} serif ${serif}`).toBeLessThanOrEqual(leaning.includes(letter.name) ? 30 : 2);
        }
      }
    }
  }, 60_000);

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

describe('letters drawn by hand', () => {
  // Stems of 110, against 83 in the generated letters.
  const drawnN = () => parseSvgPathToContours(
    'M 60 0 L 170 0 L 170 300 C 176 388 214 420 262 420 C 312 420 330 384 330 320 L 330 0 L 440 0 ' +
      'L 440 340 C 440 460 388 524 300 524 C 240 524 200 500 170 448 L 170 510 L 60 510 Z');
  const box = () => [rectContour(60, 0, 500, 700)];
  const create = (options: Partial<Parameters<typeof createFontProject>[0]> = {}) =>
    createFontProject({ familyName: 'Drawn Test', charset: 'spanish', author: 'Test Author', ...options });
  const outlines = (project: ReturnType<typeof create>, name: string) => resolveGlyphContours(project, name);

  /** Widths of the strokes that a horizontal line crosses. */
  const stemsAt = (project: ReturnType<typeof create>, name: string, y: number) => {
    const xs = outlines(project, name).flatMap((c) => {
      const pts = flattenContour(c, 24);
      return pts.flatMap((a, i) => {
        const b = pts[(i + 1) % pts.length];
        return a.y <= y !== b.y <= y ? [a.x + ((y - a.y) / (b.y - a.y)) * (b.x - a.x)] : [];
      });
    }).sort((a, b) => a - b);
    return xs.flatMap((x, i) => (i % 2 ? [Math.round(x - xs[i - 1])] : []));
  };

  it('makes h, m and u from a drawn n, with its stems and in one piece', () => {
    const project = create({ drawnGlyphs: { n: drawnN() } });
    expect(stemsAt(project, 'n', 150)).toEqual([110, 110]);
    expect(stemsAt(project, 'h', 150)).toEqual([110, 110]);
    expect(stemsAt(project, 'h', 650)).toEqual([110]);
    expect(stemsAt(project, 'u', 400)).toEqual([110, 110]);
    // `m` is condensed to 88%, as the generated one. It used to end in a thin arch joined by a stub.
    const m = stemsAt(project, 'm', 150);
    expect(m).toHaveLength(3);
    for (const width of m) expect(Math.abs(width - 97)).toBeLessThanOrEqual(1);
    for (const name of LETTERS_FROM_N) {
      expect(outlines(project, name), name).toHaveLength(1);
      expect(checkContourCleanliness(outlines(project, name)).ok, name).toBe(true);
    }
    const report = validateFont(project);
    expect(report.errors).toEqual([]);
    expect(report.warnings.filter((w) => ['n', 'h', 'm', 'u', 'ntilde', 'uacute'].includes(w.glyph))).toEqual([]);
  });

  it('gives the same letters when n is drawn after the font is made, wherever it was drawn', () => {
    const first = create({ drawnGlyphs: { n: drawnN() } });
    const later = create();
    setCustomGlyph(later, 'n', translateContours(drawnN(), 300, 0));
    later.glyphs.n.handEdited = false;
    autoSpaceProject(later, { respectHandEdited: true });
    later.glyphs.n.handEdited = true;
    for (const name of ['n', 'ntilde', ...LETTERS_FROM_N]) expect(outlines(later, name), name).toEqual(outlines(first, name));

    // Moving a slider keeps them, and resetting n brings the generated ones back.
    const moved = updateDesignParams(first, { verticalStem: 60 });
    expect(stemsAt(moved, 'm', 150)).toEqual(stemsAt(first, 'm', 150));
    const reset = resetGlyph(first, 'n');
    for (const name of LETTERS_FROM_N) expect(outlines(reset, name), name).toEqual(outlines(create(), name));
  });

  it('keeps the generated letter, and names it, when the drawn n cannot give it', () => {
    const plain = create();
    const warned = (project: ReturnType<typeof create>) =>
      validateFont(project).warnings.filter((w) => w.code === 'not-from-drawing').map((w) => w.glyph);
    expect(warned(plain)).toEqual([]);

    const noStems = create({ drawnGlyphs: { n: box() } });
    expect(warned(noStems)).toEqual(['h', 'm', 'u']);
    for (const name of LETTERS_FROM_N) expect(outlines(noStems, name), name).toEqual(outlines(plain, name));

    // Square shoulders leave no crotch for the second arch of m.
    const square = 'M 50 0 L 150 0 L 150 410 L 330 410 L 330 0 L 430 0 L 430 510 L 50 510 Z';
    const squared = create({ drawnGlyphs: { n: parseSvgPathToContours(square) } });
    expect(warned(squared)).toEqual(['m']);
    expect(outlines(squared, 'm')).toEqual(outlines(plain, 'm'));

    // A drawn m is never replaced, nor warned of.
    const both = create({ drawnGlyphs: { m: box(), n: box() } });
    expect(warned(both)).toEqual(['h', 'u']);
    expect(both.glyphs.m.contours).toHaveLength(1);
  });

  it('does not need the generator of a letter that is drawn', () => {
    const params = { verticalStem: 280, horizontalStem: 200 };
    expect(() => create({ params })).toThrow(/"k"/);
    const project = create({ params, drawnGlyphs: { k: box() } });
    expect(project.glyphs.k.handEdited).toBe(true);
    expect(validateFont(project).ok).toBe(true);
    expect(updateDesignParams(project, params).glyphs.k.contours).toEqual(project.glyphs.k.contours);
  });

  it('builds every character with very thick strokes, and keeps the notch of the guillemets', () => {
    for (const params of [{ verticalStem: 150, horizontalStem: 135 }, { verticalStem: 150, horizontalStem: 150, contrast: 0, cornerRadius: 40 }]) {
      const project = create({ params });
      expect(validateFont(project).ok).toBe(true);
      // Six corners and the closing point; without the notch each one is a triangle.
      expect(outlines(project, 'guillemotleft').map((c) => flattenContour(c, 1).length)).toEqual([7, 7]);
    }
  });

  it('puts the accent over the middle of a drawn letter', () => {
    const wide = create({ drawnGlyphs: { o: [rectContour(400, 0, 700, 510)] } });
    const base = computeContoursBBox(outlines(wide, 'o'))!;
    const accent = computeContoursBBox(outlines(wide, 'oacute').filter((c) => computeContoursBBox([c])!.minY > 510))!;
    expect(Math.abs((accent.minX + accent.maxX) / 2 - (base.minX + base.maxX) / 2)).toBeLessThan(60);
  });

  it('centres the accent of an u made from a drawn n', () => {
    const project = create({ drawnGlyphs: { n: translateContours(drawnN(), 300, 0) } });
    const u = computeContoursBBox(outlines(project, 'u'))!;
    expect(Math.abs(project.glyphs.u.anchors![0].x - (u.minX + u.maxX) / 2)).toBeLessThanOrEqual(1);
  });

  it('leaves the other weight and the drawing itself alone', () => {
    const n = drawnN();
    const untouched = structuredClone(n);
    const plain = create({ weight: 700 });
    create({ drawnGlyphs: { n } });
    expect(n).toEqual(untouched);
    expect(create({ weight: 700 })).toEqual(plain);
    expect(() => create({ drawnGlyphs: { nope: box() } })).toThrow(/"nope"/);
  });
});
