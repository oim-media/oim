/**
 * @license
 * Copyright (c) 2026 Xue Studios LLC
 * SPDX-License-Identifier: Apache-2.0
 */

import { describe, expect, it } from 'vitest';
import { exportFontBundle } from '../export/bundle.js';
import { createFontProject } from '../geometry/alphabet.js';
import { scaleContours, slantContours } from '../geometry/contours.js';
import { createAldabaDisplayProject } from '../samples/aldaba-display.js';
import {
  COMPARABLE_GLYPHS,
  JsonReferenceCatalog,
  MIN_COMPARABLE_GLYPHS,
  buildFontSignatureFromOutlines,
  checkFontSimilarity,
  checkSignatureAgainstCatalog,
  classifySimilarity,
  extractProjectSignature,
  type SimilarityCandidateScore,
} from './similarity.js';

describe('ReferenceCatalog similarity engine (fast unit suite)', () => {
  it('blocks exact, 8%-stretched, 20%-stretched, and 10deg-slanted copies via JSON catalog round-trip', () => {
    const base = createFontProject({
      familyName: 'Ref Grotesque',
      charset: 'basic',
      author: 'Xue Studios LLC',
      license: { type: 'OFL-1.1' },
      params: { verticalStem: 94, horizontalStem: 76, contrast: 0.18, serif: 0 },
    });

    const baseSig = extractProjectSignature(base, 'ref-grotesque');
    // Round-trip through pure JSON (catalog stores only compact signatures, never raw fonts).
    const rawJson = JSON.stringify(new JsonReferenceCatalog([baseSig]).toJSON());
    const catalog = JsonReferenceCatalog.fromJSON(JSON.parse(rawJson));
    expect(catalog.size).toBe(1);

    // 1. Exact copy -> near-identical
    const exact = checkFontSimilarity(base, catalog);
    expect(exact.report.status).toBe('near-identical');
    expect(exact.report.summary).toContain('checked catalog (1 fonts)');
    expect(exact.report.summary.toLowerCase()).not.toMatch(/\b(original|legal)\b/);

    // 2. Stretched +8% horizontally -> near-identical
    const stretch8 = structuredClone(base);
    for (const g of Object.values(stretch8.glyphs)) {
      if (g.contours.length > 0) g.contours = scaleContours(g.contours, 1.08, 1);
    }
    expect(checkFontSimilarity(stretch8, catalog).report.status).toBe('near-identical');

    // 3. Stretched +20% horizontally -> near-identical (anisotropic + ICP global affine catches it!)
    const stretch20 = structuredClone(base);
    for (const g of Object.values(stretch20.glyphs)) {
      if (g.contours.length > 0) g.contours = scaleContours(g.contours, 1.2, 1);
    }
    expect(checkFontSimilarity(stretch20, catalog).report.status).toBe('near-identical');

    // 4. Slanted +10deg -> near-identical (de-slanting restores upright match!)
    const slanted = structuredClone(base);
    for (const g of Object.values(slanted.glyphs)) {
      if (g.contours.length > 0) g.contours = slantContours(g.contours, 10);
    }
    expect(checkFontSimilarity(slanted, catalog).report.status).toBe('near-identical');
  });

  it('returns not-enough-glyphs below 12 comparable glyphs (including in provenance.json) and never blocks on skeleton alone', async () => {
    const base = createAldabaDisplayProject();
    const baseSig = extractProjectSignature(base, 'aldaba');
    const catalog = new JsonReferenceCatalog([baseSig]);

    // 1. Only 5 glyphs (3 comparable: A, B, C; I and l excluded) -> not-enough-glyphs
    const tiny5Outlines: Record<string, { contours: typeof base.glyphs.A.contours }> = {};
    for (const name of ['A', 'B', 'C', 'I', 'l']) {
      tiny5Outlines[name] = { contours: base.glyphs[name].contours };
    }
    const tiny5Sig = buildFontSignatureFromOutlines({
      id: 'tiny5',
      name: 'Tiny 5 Font',
      glyphs: tiny5Outlines,
    });
    expect(Object.keys(tiny5Sig.glyphs).length).toBeLessThan(MIN_COMPARABLE_GLYPHS);
    const report5 = checkSignatureAgainstCatalog(tiny5Sig, catalog);
    expect(report5.status).toBe('not-enough-glyphs');
    expect(report5.summary).not.toContain('No match in checked catalog');

    // 2. Exactly 11 comparable exact-copy glyphs (< 12) -> still not-enough-glyphs (and persisted in provenance.json)
    const partialProject = structuredClone(base);
    partialProject.familyName = 'Partial Eleven';
    const keep11 = new Set<string>(['.notdef', 'space', ...COMPARABLE_GLYPHS.slice(0, 11)]);
    for (const name of Object.keys(partialProject.glyphs)) {
      if (!keep11.has(name)) {
        delete partialProject.glyphs[name];
      }
    }
    partialProject.kerning = { pairs: [], leftClasses: [], rightClasses: [], classPairs: [] };
    const sim11 = checkFontSimilarity(partialProject, catalog);
    expect(sim11.report.status).toBe('not-enough-glyphs');
    expect(sim11.provenance.status).toBe('not-enough-glyphs');
    expect(sim11.provenance.summary).toContain('11/12');
    expect(sim11.provenance.summary).not.toContain('No match in checked catalog');

    const bundle = await exportFontBundle(partialProject, { similarity: sim11.provenance });
    const parsedProv = JSON.parse(bundle.provenanceJson);
    expect(parsedProv.similarity.status).toBe('not-enough-glyphs');
    expect(parsedProv.similarity.summary).toContain('11/12');

    // High Zhang-Suen skeleton score alone (1.0) with weak silhouette/affine NEVER blocks
    const syntheticScore: SimilarityCandidateScore = {
      fontId: 'ref',
      fontName: 'Ref',
      comparableGlyphs: 26,
      preFilterScore: 0.8,
      uniformIoU: 0.72,
      anisotropicIoU: 0.75,
      equalizedIoU: 0.78,
      skeletonScore: 1.0,
      globalAffineResidual: 0.035,
      globalAffineScore: 0.56,
      segmentMatchScore: 0.95,
      structuralScore: 0.66,
      affineMatrix: [1, 0, 0, 1],
      glyphs: [],
    };
    expect(classifySimilarity(syntheticScore)).toBe('no-match');
  });

  it('returns no-match with neutral wording for distinct styles (high-contrast flared vs heavy sans)', () => {
    const aldaba = createAldabaDisplayProject();
    const heavySans = createFontProject({
      familyName: 'Heavy Sans',
      charset: 'basic',
      author: 'Xue Studios LLC',
      license: { type: 'OFL-1.1' },
      params: { verticalStem: 122, horizontalStem: 98, contrast: 0.08, serif: 0 },
    });

    const catalog = new JsonReferenceCatalog([extractProjectSignature(heavySans, 'heavy-sans')]);
    const { report } = checkFontSimilarity(aldaba, catalog);
    expect(report.status).toBe('no-match');
    expect(report.summary).toBe('No match in checked catalog (1 fonts).');
  });
});
