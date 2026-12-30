/**
 * @license
 * Copyright (c) 2026 Xue Studios LLC
 * SPDX-License-Identifier: Apache-2.0
 */

import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { exportOtf } from '../export/otf.js';
import { encodeWoff } from '../export/woff.js';
import { encodeWoff2 } from '../woff2.js';
import { createFontProject, resolveGlyphContours, updateDesignParams } from '../geometry/alphabet.js';
import { computeContoursBBox, flattenContour } from '../geometry/contours.js';
import type { FontProject } from '../schema/types.js';
import { createAldabaDisplayProject } from '../samples/aldaba-display.js';
import { createExpressiveDripProject } from '../samples/expressive-drip.js';
import { setGlyphSidebearings } from './metrics.js';
import {
  autoKernProject,
  computeExactPairDistance,
  getKerningValue,
  measurePairClearance,
  setKerningClassPair,
  setKerningPair,
} from './kerning.js';

describe('automatic spacing and kerning', () => {
  it('assigns larger sidebearings to straight stems than round and diagonal shapes', () => {
    const project = createFontProject({
      familyName: 'Space Test',
      charset: 'spanish',
      author: 'Xue Studios LLC',
    });

    const hLsb = project.glyphs.H.leftSideBearing;
    const oLsb = project.glyphs.O.leftSideBearing;
    const aLsb = project.glyphs.A.leftSideBearing;

    expect(hLsb).toBeGreaterThan(oLsb);
    expect(oLsb).toBeGreaterThanOrEqual(aLsb);

    // Accented glyphs inherit their base glyph advance width.
    expect(project.glyphs.aacute.advanceWidth).toBe(project.glyphs.a.advanceWidth);
    expect(project.glyphs.ntilde.advanceWidth).toBe(project.glyphs.n.advanceWidth);
  });

  it('supports manual sidebearing overrides and marks glyph handEdited', () => {
    const project = createFontProject({
      familyName: 'Manual SB',
      charset: 'basic',
      author: 'Xue Studios LLC',
    });
    setGlyphSidebearings(project, 'H', { leftSideBearing: 95, rightSideBearing: 95 });
    expect(project.glyphs.H.leftSideBearing).toBe(95);
    expect(project.glyphs.H.rightSideBearing).toBe(95);
    expect(project.glyphs.H.handEdited).toBe(true);
  });

  it('computes negative optical kerning for standard pairs and accented classes', () => {
    const project = createFontProject({
      familyName: 'Kern Test',
      charset: 'spanish',
      author: 'Xue Studios LLC',
    });

    for (const [l, r] of [
      ['A', 'V'],
      ['V', 'A'],
      ['T', 'o'],
      ['T', 'y'],
      ['L', 'T'],
      ['P', 'period'],
    ]) {
      expect(getKerningValue(project, l, r), `kern ${l}${r}`).toBeLessThan(0);
    }

    // Class kerning extends to Spanish accented members automatically.
    expect(getKerningValue(project, 'Aacute', 'V')).toBeLessThan(0);
    expect(getKerningValue(project, 'T', 'oacute')).toBeLessThan(0);

    // Manual pair and class overrides work cleanly.
    setKerningPair(project, 'A', 'V', -95);
    expect(getKerningValue(project, 'A', 'V')).toBe(-95);

    setKerningClassPair(project, 'L_A', 'R_V', -75);
    expect(getKerningValue(project, 'Aacute', 'V')).toBe(-75);
    // Individual pair still takes precedence over class pair.
    expect(getKerningValue(project, 'A', 'V')).toBe(-95);
  });

  it('prevents any two glyphs from touching across all printable pairs (including f7 and tall pairs)', () => {
    const projects = [
      createAldabaDisplayProject(),
      createExpressiveDripProject().project,
      createFontProject({
        familyName: 'Collision Audit',
        charset: 'spanish',
        author: 'Xue Studios LLC',
        params: { serif: 22, contrast: 0.3 },
      }),
    ];

    for (const project of projects) {
      const printable = Object.values(project.glyphs)
        .filter((g) => g.codepoints.length > 0 && g.name !== '.notdef' && g.name !== 'space' && g.name !== 'nbspace')
        .map((g) => g.name);

      const bboxes = new Map<string, ReturnType<typeof computeContoursBBox>>();
      const polys = new Map<string, ReturnType<typeof flattenContour>[]>();

      for (const name of printable) {
        const contours = resolveGlyphContours(project, name);
        bboxes.set(name, computeContoursBBox(contours));
        polys.set(name, contours.map((c) => flattenContour(c, 12)));
      }

      // Explicitly verify f + 7 and other f + tall combinations have comfortable 2D clearance.
      const minF7 = project.familyName === 'Gotera Display' ? 40 : 30;
      expect(measurePairClearance(project, 'f', 'seven'), `${project.familyName} f7`).toBeGreaterThanOrEqual(minF7);
      expect(measurePairClearance(project, 'f', 'T'), `${project.familyName} fT`).toBeGreaterThanOrEqual(28);
      expect(measurePairClearance(project, 'f', 'b'), `${project.familyName} fb`).toBeGreaterThanOrEqual(28);
      expect(measurePairClearance(project, 'f', 'quotedbl'), `${project.familyName} f"`).toBeGreaterThanOrEqual(28);

      const collisions: string[] = [];
      for (const lName of printable) {
        const lb = bboxes.get(lName);
        const lPolys = polys.get(lName);
        if (!lb || !lPolys || lPolys.length === 0) continue;
        const lAdv = project.glyphs[lName].advanceWidth;
        for (const rName of printable) {
          const rb = bboxes.get(rName);
          const rPolys = polys.get(rName);
          if (!rb || !rPolys || rPolys.length === 0) continue;
          const kern = getKerningValue(project, lName, rName);
          const xOffset = lAdv + kern;
          // Fast bbox rejection
          if (xOffset + rb.minX > lb.maxX + 2) continue;
          if (rb.minY > lb.maxY + 2 || lb.minY > rb.maxY + 2) continue;

          const clearance = computeExactPairDistance(lPolys, rPolys, xOffset);
          if (clearance <= 0) {
            collisions.push(`${lName}+${rName} (clearance=${clearance.toFixed(1)}u, kern=${kern})`);
          }
        }
      }

      expect(collisions, `touching pairs in ${project.familyName}`).toEqual([]);
    }
  });

  it('preserves manual kerning pairs (including 0) across autoKernProject and updateDesignParams, and reverts on null', () => {
    const project = createFontProject({
      familyName: 'Manual Kern Test',
      charset: 'spanish',
      author: 'Test Author',
    });

    const autoAV = getKerningValue(project, 'A', 'V');
    expect(autoAV).toBeLessThan(0);

    // Setting a manual value marks the pair manual and survives autoKernProject + updateDesignParams
    setKerningPair(project, 'A', 'V', -12);
    setKerningPair(project, 'T', 'o', 0);
    expect(project.kerning.pairs.find((p) => p.left === 'A' && p.right === 'V')).toEqual({
      left: 'A',
      right: 'V',
      value: -12,
      manual: true,
    });
    expect(project.kerning.pairs.find((p) => p.left === 'T' && p.right === 'o')).toEqual({
      left: 'T',
      right: 'o',
      value: 0,
      manual: true,
    });
    expect(getKerningValue(project, 'T', 'o')).toBe(0);

    autoKernProject(project);
    expect(getKerningValue(project, 'A', 'V')).toBe(-12);
    expect(getKerningValue(project, 'T', 'o')).toBe(0);

    const updated = updateDesignParams(project, { verticalStem: 118, contrast: 0.5, serif: 35 });
    expect(getKerningValue(updated, 'A', 'V')).toBe(-12);
    expect(getKerningValue(updated, 'T', 'o')).toBe(0);

    // Passing null removes the manual override and returns the pair to automatic kerning
    setKerningPair(project, 'A', 'V', null);
    expect(project.kerning.pairs.find((p) => p.left === 'A' && p.right === 'V')?.manual).toBeUndefined();
    expect(getKerningValue(project, 'A', 'V')).toBe(autoAV);
    // Other manual pairs remain intact
    expect(getKerningValue(project, 'T', 'o')).toBe(0);
  });

  it('setKerningPair rejects nonexistent glyphs and non-finite values without mutating the project', () => {
    const project = createFontProject({
      familyName: 'Strict Kern',
      charset: 'basic',
      author: 'Test Author',
    });
    const pairsBefore = structuredClone(project.kerning.pairs);
    const historyBefore = structuredClone(project.history);

    expect(() => setKerningPair(project, 'NoSuchLeft', 'A', -20)).toThrow(/does not exist/i);
    expect(() => setKerningPair(project, 'A', 'NoSuchRight', -20)).toThrow(/does not exist/i);
    expect(() => setKerningPair(project, 'constructor', 'A', -20)).toThrow(/does not exist/i);
    expect(() => setKerningPair(project, 'A', 'V', Number.NaN)).toThrow(/finite/i);
    expect(() => setKerningPair(project, 'A', 'V', Number.POSITIVE_INFINITY)).toThrow(/finite/i);

    expect(project.kerning.pairs).toEqual(pairsBefore);
    expect(project.history).toEqual(historyBefore);
  });

  it('exports a saved project to the same bytes as when it was saved, and draws the samples as they are but for ú and ü', async () => {
    const sample = (file: string) => readFileSync(fileURLToPath(new URL(`../../samples/${file}`, import.meta.url)));
    const bytes = (file: string) => new Uint8Array(sample(file));
    const saved = (file: string) => JSON.parse(sample(file).toString('utf8')) as FontProject;

    const aldaba = saved('aldaba-display.project.json');
    const { otf: aldabaOtf } = exportOtf(aldaba);
    expect(aldabaOtf).toEqual(bytes('aldaba-display.otf'));
    expect(encodeWoff(aldabaOtf)).toEqual(bytes('aldaba-display.woff'));
    expect(await encodeWoff2(aldabaOtf)).toEqual(bytes('aldaba-display.woff2'));

    const gotera = saved('gotera-display.project.json');
    expect(exportOtf(gotera).otf).toEqual(bytes('gotera-display.otf'));

    // The samples were saved before the accents of `u` were centred.
    for (const [now, before] of [[createAldabaDisplayProject(), aldaba], [createExpressiveDripProject().project, gotera]]) {
      const changed = Object.keys(before.glyphs).filter((name) =>
        now.glyphs[name].advanceWidth !== before.glyphs[name].advanceWidth ||
        JSON.stringify(resolveGlyphContours(now, name)) !== JSON.stringify(resolveGlyphContours(before, name)));
      expect(changed.sort()).toEqual(['uacute', 'udieresis']);
      expect(Object.keys(now.glyphs)).toEqual(Object.keys(before.glyphs));
      expect(now.kerning).toEqual(before.kerning);
    }
  }, 30_000);
});
