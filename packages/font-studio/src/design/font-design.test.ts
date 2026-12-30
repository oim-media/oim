/**
 * @license
 * Copyright (c) 2026 Xue Studios LLC
 * SPDX-License-Identifier: Apache-2.0
 */

import { readFileSync } from 'node:fs';
import { unzlibSync } from 'fflate';
import * as hb from 'harfbuzzjs';
import { describe, expect, it } from 'vitest';
import { exportOtf } from '../export/otf.js';
import { createFontProject, resolveGlyphContours } from '../geometry/alphabet.js';
import { computeContoursBBox } from '../geometry/contours.js';
import { renderSamplePng } from '../preview/sample-png.js';
import type { FontProject, FontWeight } from '../schema/types.js';
import { getKerningValue, measurePairClearance } from '../spacing/kerning.js';
import { validateFont } from '../validate/validator.js';
import { compileFontDesign, FontDesignError, type DesignLetter, type FontDesign } from './font-design.js';

const sample = (file: string) => new URL(`../../samples/${file}`, import.meta.url);
const load = (name: string) => JSON.parse(readFileSync(sample(`${name}.design.json`), 'utf8')) as FontDesign;
const compile = (design: FontDesign, weight: FontWeight = 400) =>
  compileFontDesign(design, { weight, author: 'Test Author', license: { type: 'private' } });
const blank = (letters: DesignLetter[] = [], more: Partial<FontDesign> = {}): FontDesign => ({
  designVersion: 1, family: 'Design Test', charset: 'spanish', params: {}, letters, ...more,
});
const block = 'M 60 0 L 60 700 L 460 700 L 460 0 Z';
const drawn = (char: string, more: Partial<DesignLetter> = {}): DesignLetter => ({ char, source: { kind: 'drawn', d: block }, ...more });
const thin = { verticalStem: 40, horizontalStem: 34, contrast: 0 };

/** Gray levels of a sample image, one row after another. */
function pixels(png: Uint8Array): Uint8Array {
  const view = new DataView(png.buffer, png.byteOffset);
  const width = view.getUint32(16);
  const rows = unzlibSync(png.slice(41, 41 + view.getUint32(33)));
  return rows.filter((_, i) => i % (width + 1) !== 0);
}

/** Share of the pixels that clearly differ from the image kept in `samples`. */
function difference(project: FontProject, text: string, file: string): number {
  const a = pixels(renderSamplePng(project, text));
  const b = pixels(readFileSync(sample(file)));
  expect(a.length).toBe(b.length);
  return a.reduce((n, v, i) => n + (Math.abs(v - b[i]) > 64 ? 1 : 0), 0) / a.length;
}

describe('font design', () => {
  it('without letters is the font of its parameters', () => {
    const { project, remaining } = compile(blank([], { params: { serif: 30 } }));
    const plain = createFontProject({ familyName: 'Design Test', charset: 'spanish', author: 'Test Author', license: { type: 'private' }, params: { serif: 30 } });
    expect(project.glyphs).toEqual(plain.glyphs);
    expect(project.kerning).toEqual(plain.kerning);
    expect(project.joined).toBeUndefined();
    expect(remaining).toHaveLength(26 * 2 + 10 + 7 * 2 + 2);
  });

  it('builds one font from drawn letters and letters of other parameters, a part at a time', () => {
    const whole = load('mixed-sample');
    const parts = [
      whole.letters.filter((l) => l.source.kind === 'drawn'),
      whole.letters.filter((l) => l.source.kind === 'generated' && /[A-Z]/.test(l.char)),
      whole.letters.filter((l) => /[0-9]/.test(l.char)),
    ];
    expect(parts.flat()).toHaveLength(whole.letters.length);

    let design: FontDesign = { ...whole, letters: [] };
    const left: number[] = [compile(design).remaining.length];
    for (const part of parts) {
      design = { ...design, letters: [...design.letters, ...part] };
      const { project, remaining } = compile(design);
      expect(validateFont(project).errors).toEqual([]);
      left.push(remaining.length);
    }
    expect(left).toEqual([...left].sort((a, b) => b - a));

    // The parts in another order give the same font.
    const shuffled = compile({ ...whole, letters: [...parts[2], ...parts[0], ...parts[1]] });
    const last = compile(design);
    for (const name of ['A', 'B', 'a', 'five', 'Aacute']) {
      expect(resolveGlyphContours(shuffled.project, name), name).toEqual(resolveGlyphContours(last.project, name));
    }
    // Accented letters follow their base, whatever it comes from.
    expect(last.remaining).not.toContain('Á');
    expect(last.remaining).toContain('á');
    expect(difference(last.project, 'Rueda Norte 24', 'mixed-sample.png')).toBeLessThan(0.002);
  });

  it('gives a letter its own parameters and leaves the rest', () => {
    const plain = compile(blank()).project;
    const { project } = compile(blank([{ char: 'o', source: { kind: 'generated', params: thin } }]));
    expect(resolveGlyphContours(project, 'o')).not.toEqual(resolveGlyphContours(plain, 'o'));
    expect(resolveGlyphContours(project, 'e')).toEqual(resolveGlyphContours(plain, 'e'));
    // Going back to the shared parameters is one entry more, not a rebuild.
    expect(compile(blank([{ char: 'o', source: { kind: 'generated' } }])).project.glyphs).toEqual(plain.glyphs);
  });

  it('uses the letter of a weight before the one of every weight', () => {
    const wide = 'M 60 0 L 60 700 L 660 700 L 660 0 Z';
    const design = blank([drawn('H'), { char: 'H', weight: 700, source: { kind: 'drawn', d: wide } }]);
    const width = (weight: FontWeight) => {
      const box = computeContoursBBox(resolveGlyphContours(compile(design, weight).project, 'H'))!;
      return box.maxX - box.minX;
    };
    expect(width(400)).toBe(400);
    expect(width(700)).toBe(600);
  });

  it('takes the margins as given, and an accented letter follows them', () => {
    const { project } = compile(blank([drawn('A', { left: 10, right: -25 })]));
    expect(project.glyphs.A).toMatchObject({ leftSideBearing: 10, rightSideBearing: -25, advanceWidth: 385 });
    expect(computeContoursBBox(resolveGlyphContours(project, 'A'))!.minX).toBe(10);
    expect(project.glyphs.Aacute.leftSideBearing).toBe(10);
  });

  it('with capitals only, a small letter types its capital', () => {
    const { project, remaining } = compile(blank([drawn('A')], { capitalsOnly: true }));
    expect(project.glyphs.A.codepoints).toEqual([65, 97]);
    expect(project.glyphs.Ntilde.codepoints).toEqual([0xd1, 0xf1]);
    expect(project.glyphs.a.codepoints).toEqual([]);
    expect(remaining.filter((c) => /\p{Ll}/u.test(c))).toEqual([]);
    expect(validateFont(project).errors).toEqual([]);
  });

  describe('joined', () => {
    const { project } = compile(load('joined-sample'));

    it('lets the letters touch, with no kerning between them', () => {
      expect(project.joined).toEqual(expect.arrayContaining(['a', 'n', 'aacute', 'ntilde']));
      const pairs = [['l', 'u'], ['u', 'n'], ['n', 'a'], ['n', 'u'], ['u', 'e'], ['e', 'v'], ['v', 'a'], ['ntilde', 'aacute']];
      for (const [l, r] of pairs) {
        expect(getKerningValue(project, l, r), l + r).toBe(0);
        expect(measurePairClearance(project, l, r), l + r).toBe(0);
      }
      expect(validateFont(project).errors).toEqual([]);
      expect(difference(project, 'luna nueva', 'joined-sample.png')).toBeLessThan(0.002);
    });

    it('keeps a letter that is not joined apart', () => {
      expect(measurePairClearance(project, 'a', 'b')).toBeGreaterThan(0);
      const { project: single } = compile(blank([drawn('A', { left: 0, right: 0 }), drawn('B', { left: 0, right: 0, joins: false })], { joined: true }));
      expect(single.joined).toContain('A');
      expect(single.joined).not.toContain('B');
      expect(getKerningValue(single, 'A', 'A')).toBe(0);
      expect(getKerningValue(single, 'A', 'B')).toBeGreaterThan(0);
    });

    it('stays joined in the exported font', () => {
      const font = new hb.Font(new hb.Face(new hb.Blob(exportOtf(project).otf)));
      const buffer = new hb.Buffer();
      buffer.addText('luna');
      buffer.guessSegmentProperties();
      hb.shape(font, buffer);
      expect(buffer.getGlyphPositions().map((p) => p.xAdvance)).toEqual([...'luna'].map((c) => project.glyphs[c].advanceWidth));
    });
  });

  it('refuses what it does not know instead of dropping it', () => {
    const refuse = (design: unknown) => expect(() => compile(design as FontDesign));
    refuse({ ...blank(), designVersion: 2 }).toThrow(/version 2 is not supported/);
    refuse({ ...blank(), ligatures: [] }).toThrow(/"ligatures"/);
    refuse(blank([{ ...drawn('A'), texture: 'dry' } as DesignLetter])).toThrow(/"A" uses "texture"/);
    refuse(blank([{ char: 'A', source: { kind: 'stroke' } } as unknown as DesignLetter])).toThrow(/"A" comes from "stroke"/);
    refuse(blank([drawn('A'), drawn('A')])).toThrow(/listed twice/);
    refuse(blank([drawn('漢')])).toThrow(/not a drawable character/);
    refuse(blank([drawn('A', { left: 5000 })])).toThrow(/margin/);
    refuse(blank([drawn('A', { left: Number.NaN })])).toThrow(/margin/);
    expect(() => compile(blank([{ char: 'A', source: { kind: 'drawn', d: 'M nope' } }]))).toThrow(FontDesignError);
  });
});
