/**
 * @license
 * Copyright (c) 2026 Xue Studios LLC
 * SPDX-License-Identifier: Apache-2.0
 */

import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { createFontProject, setCustomGlyph } from '../geometry/alphabet.js';
import { rectContour, reverseContour } from '../geometry/contours.js';
import { createAldabaDisplayProject } from '../samples/aldaba-display.js';
import { inspectOutlineQuality, validateFont } from './validator.js';
import type { Contour, GlyphData } from '../schema/types.js';

describe('validateFont', () => {
  it('passes cleanly with zero errors and zero warnings on a freshly generated Spanish project', () => {
    const project = createFontProject({
      familyName: 'Clean Display',
      charset: 'spanish',
      author: 'Xue Studios LLC',
      params: { serif: 22, contrast: 0.3 },
    });
    const report = validateFont(project);
    expect(report.errors).toEqual([]);
    expect(report.warnings).toEqual([]);
    expect(report.ok).toBe(true);

    const aldabaReport = validateFont(createAldabaDisplayProject());
    expect(aldabaReport.errors).toEqual([]);
    expect(aldabaReport.warnings).toEqual([]);
    expect(aldabaReport.ok).toBe(true);

    const latinProject = createFontProject({
      familyName: 'Clean Latin',
      charset: 'latin',
      author: 'Xue Studios LLC',
      params: { serif: 22, contrast: 0.3 },
    });
    const latinReport = validateFont(latinProject);
    expect(latinReport.errors).toEqual([]);
    expect(latinReport.warnings).toEqual([]);
    expect(latinReport.ok).toBe(true);
  });

  it('reports open contour, self-intersection, overlap, wrong winding, and duplicate points', () => {
    const project = createFontProject({
      familyName: 'Broken Geo',
      charset: 'basic',
      author: 'Xue Studios LLC',
    });

    // Open contour
    project.glyphs.A.contours = [
      {
        commands: [
          { type: 'M', x: 50, y: 0 },
          { type: 'L', x: 200, y: 0 },
          { type: 'L', x: 200, y: 600 },
        ],
      },
    ];

    // Self-intersection (bowtie)
    project.glyphs.B.contours = [
      {
        commands: [
          { type: 'M', x: 50, y: 0 },
          { type: 'L', x: 350, y: 600 },
          { type: 'L', x: 350, y: 0 },
          { type: 'L', x: 50, y: 600 },
          { type: 'Z' },
        ],
      },
    ];

    // Overlapping two contours
    project.glyphs.C.contours = [rectContour(50, 0, 200, 400), rectContour(150, 100, 200, 400)];

    // Wrong winding (CW outer contour)
    project.glyphs.D.contours = [reverseContour(rectContour(50, 0, 250, 600))];

    // Duplicate consecutive point
    project.glyphs.E.contours = [
      {
        commands: [
          { type: 'M', x: 50, y: 0 },
          { type: 'L', x: 250, y: 0 },
          { type: 'L', x: 250, y: 0 },
          { type: 'L', x: 250, y: 600 },
          { type: 'L', x: 50, y: 600 },
          { type: 'Z' },
        ],
      },
    ];

    const report = validateFont(project);
    expect(report.ok).toBe(false);
    expect(report.errors.some((e) => e.glyph === 'A' && e.code === 'open-contour')).toBe(true);
    expect(report.errors.some((e) => e.glyph === 'B' && e.code === 'self-intersection')).toBe(true);
    expect(report.errors.some((e) => e.glyph === 'C' && e.code === 'overlap')).toBe(true);
    expect(report.errors.some((e) => e.glyph === 'D' && e.code === 'wrong-winding')).toBe(true);
    expect(report.warnings.some((w) => w.glyph === 'E' && w.code === 'duplicate-point')).toBe(true);
  });

  it('reports zero width, duplicate codepoint, missing character, misplaced diacritic, stroke inconsistency, and metrics clipping', () => {
    const project = createFontProject({
      familyName: 'Meta Issues',
      charset: 'spanish',
      author: 'Xue Studios LLC',
    });

    // Zero width
    project.glyphs.G.advanceWidth = 0;

    // Duplicate codepoint
    project.glyphs.K.codepoints = [0x4b, 0x41]; // Also claims 'A'

    // Missing character
    delete project.glyphs.Euro;

    // Misplaced diacritic: push acute down into 'a'
    project.glyphs.aacute.components![1].dy = -160;

    // Metrics clipping: tall glyph exceeding ascender
    setCustomGlyph(project, 'J', [rectContour(50, 0, 120, 960)], { advanceWidth: 240 });

    // Inconsistent stroke: make 'H' ultra-thick
    setCustomGlyph(project, 'H', [rectContour(50, 0, 260, 700)], { advanceWidth: 360 });

    const report = validateFont(project);
    expect(report.ok).toBe(false);
    expect(report.errors.some((e) => e.glyph === 'G' && e.code === 'zero-width')).toBe(true);
    expect(report.errors.some((e) => e.code === 'duplicate-codepoint')).toBe(true);
    expect(report.errors.some((e) => e.glyph === 'Euro' && e.code === 'missing-character')).toBe(true);
    expect(report.warnings.some((w) => w.glyph === 'aacute' && w.code === 'misplaced-diacritic')).toBe(true);
    expect(report.warnings.some((w) => w.glyph === 'J' && w.code === 'metrics-clip')).toBe(true);
    expect(report.warnings.some((w) => w.glyph === 'H' && w.code === 'inconsistent-stroke')).toBe(true);
  });

  it('detects local minimum stroke thickness collapse anywhere along the contour (thin-stroke)', () => {
    // Ribbon that pinches to 6u in the middle even though both ends are 100u wide.
    const pinched: Contour = {
      commands: [
        { type: 'M', x: 0, y: 0 },
        { type: 'L', x: 100, y: 0 },
        { type: 'L', x: 100, y: 150 },
        { type: 'L', x: 53, y: 250 },
        { type: 'L', x: 100, y: 350 },
        { type: 'L', x: 100, y: 500 },
        { type: 'L', x: 0, y: 500 },
        { type: 'L', x: 0, y: 350 },
        { type: 'L', x: 47, y: 250 },
        { type: 'L', x: 0, y: 150 },
        { type: 'Z' },
      ],
    };
    const findings = inspectOutlineQuality([pinched], 16);
    expect(findings.some((f) => f.code === 'thin-stroke')).toBe(true);
  });

  it('detects stair-step notches and micro-segments next to joins (join-step)', () => {
    const stepped: Contour = {
      commands: [
        { type: 'M', x: 0, y: 0 },
        { type: 'L', x: 90, y: 0 },
        { type: 'L', x: 90, y: -14 },
        { type: 'L', x: 240, y: -14 },
        { type: 'L', x: 240, y: 400 },
        { type: 'L', x: 0, y: 400 },
        { type: 'Z' },
      ],
    };
    const findings = inspectOutlineQuality([stepped], 16);
    expect(findings.some((f) => f.code === 'join-step')).toBe(true);
  });

  it('detects unexpected tangent kinks between consecutive cubic curves (curve-kink)', () => {
    const kinked: Contour = {
      commands: [
        { type: 'M', x: 0, y: 200 },
        { type: 'C', cp1x: 0, cp1y: 340, cp2x: 80, cp2y: 420, x: 200, y: 420 },
        // Deliberate 35-degree downward kink at (200, 420) instead of horizontal tangent
        { type: 'C', cp1x: 280, cp1y: 360, cp2x: 400, cp2y: 320, x: 400, y: 200 },
        { type: 'C', cp1x: 400, cp1y: 60, cp2x: 320, cp2y: 0, x: 200, y: 0 },
        { type: 'C', cp1x: 80, cp1y: 0, cp2x: 0, cp2y: 60, x: 0, y: 200 },
        { type: 'Z' },
      ],
    };
    const findings = inspectOutlineQuality([kinked], 16);
    expect(findings.some((f) => f.code === 'curve-kink')).toBe(true);
  });

  it('detects tiny boolean debris fragments and pinhole counters (tiny-fragment)', () => {
    const main = rectContour(0, 0, 300, 500);
    const debris = rectContour(340, 200, 8, 9);
    const findings = inspectOutlineQuality([main, debris], 16);
    expect(findings.some((f) => f.code === 'tiny-fragment')).toBe(true);
  });

  it('flags all 6 broken glyphs (S, s, b, y, ampersand, R) preserved from commit 42bdf39', () => {
    const fixturePath = fileURLToPath(
      new URL('./__fixtures__/commit-42bdf39-defects.json', import.meta.url)
    );
    const fixture = JSON.parse(readFileSync(fixturePath, 'utf8')) as {
      glyphs: Record<string, GlyphData>;
    };

    for (const name of ['S', 's', 'b', 'y', 'ampersand', 'R']) {
      const findings = inspectOutlineQuality(fixture.glyphs[name].contours, 16);
      expect(findings.length, `expected commit 42bdf39 glyph "${name}" to be flagged`).toBeGreaterThan(0);
    }
    expect(inspectOutlineQuality(fixture.glyphs.S.contours, 16).some((f) => f.code === 'thin-stroke')).toBe(true);
    expect(inspectOutlineQuality(fixture.glyphs.s.contours, 16).some((f) => f.code === 'thin-stroke')).toBe(true);
    expect(inspectOutlineQuality(fixture.glyphs.b.contours, 16).some((f) => f.code === 'join-step')).toBe(true);
    expect(inspectOutlineQuality(fixture.glyphs.y.contours, 16).some((f) => f.code === 'join-step')).toBe(true);
    expect(inspectOutlineQuality(fixture.glyphs.ampersand.contours, 16).some((f) => f.code === 'join-step')).toBe(true);
    expect(inspectOutlineQuality(fixture.glyphs.R.contours, 16).some((f) => f.code === 'join-step')).toBe(true);
  });

  it('validates standalone vertical positions for ^ ~ ´ ¨ ` ¯ and detects misplaced marks', () => {
    const project = createFontProject({
      familyName: 'Mark Pos',
      charset: 'latin',
      author: 'Xue Studios LLC',
    });

    const clean = validateFont(project);
    expect(clean.warnings.filter((w) => w.code === 'mark-position')).toEqual([]);

    for (const name of ['asciicircum', 'asciitilde', 'acute', 'grave', 'dieresis', 'macron']) {
      const broken = structuredClone(project);
      broken.glyphs[name].contours = [rectContour(20, 0, 120, 80)];
      const rep = validateFont(broken);
      expect(
        rep.warnings.some((w) => w.code === 'mark-position' && w.glyph === name),
        `expected mark-position warning for baseline "${name}"`
      ).toBe(true);
    }
  });

  it('validates continuous descender-to-ascender stem on thorn (þ) and catches cut stems', () => {
    const project = createFontProject({
      familyName: 'Thorn Check',
      charset: 'latin',
      author: 'Xue Studios LLC',
    });
    expect(validateFont(project).errors.filter((e) => e.code === 'broken-stem')).toEqual([]);

    const broken = structuredClone(project);
    broken.glyphs.thorn.contours = [
      rectContour(40, 0, 80, 740),
      rectContour(40, -205, 80, 80),
    ];
    const rep = validateFont(broken);
    expect(rep.errors.some((e) => e.code === 'broken-stem' && e.glyph === 'thorn')).toBe(true);
  });
});
