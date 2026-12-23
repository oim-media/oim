/**
 * @license
 * Copyright (c) 2026 Xue Studios LLC
 * SPDX-License-Identifier: Apache-2.0
 */

import { describe, expect, it } from 'vitest';
import { exportOtf } from '../export/otf.js';
import { createFontProject } from '../geometry/alphabet.js';
import { scaleContours } from '../geometry/contours.js';
import { validateAndNormalizeSvgPath } from '../geometry/svg-path.js';
import { renderPreview } from '../preview/render.js';
import { validateProjectSchema } from '../schema/validate.js';
import { sniffFontPayload } from './font-sniff.js';
import { compressToBase64, decompressFromBase64 } from './raster.js';
import {
  DEFAULT_SIMILARITY_THRESHOLDS,
  JsonReferenceCatalog,
  checkSignatureAgainstCatalog,
  extractProjectSignature,
} from './similarity.js';

const grotesque = (verticalStem = 94) =>
  createFontProject({
    familyName: 'Ref Grotesque',
    charset: 'basic',
    author: 'Xue Studios LLC',
    license: { type: 'OFL-1.1' },
    params: { verticalStem, horizontalStem: 76, contrast: 0.18, serif: 0 },
  });

describe('similarity check against evasion', () => {
  it('still blocks a copy whose most distinctive letters were redrawn', () => {
    const copy = grotesque();
    // Drawn as another letter, so nothing of the original shape is left in these.
    for (const [i, name] of ['A', 'B', 'G', 'R', 'S', 'a', 'e', 'g'].entries()) {
      copy.glyphs[name].contours = structuredClone(copy.glyphs['LTJYVrfv'[i]].contours);
      delete copy.glyphs[name].components;
    }
    const catalog = new JsonReferenceCatalog([extractProjectSignature(grotesque(), 'ref')]);
    expect(checkSignatureAgainstCatalog(extractProjectSignature(copy), catalog).status).toBe('near-identical');
  });

  it('reports the worst verdict, even when another reference ranks higher', () => {
    const stretched = grotesque();
    for (const g of Object.values(stretched.glyphs)) g.contours = scaleContours(g.contours, 1.2, 1);
    const catalog = new JsonReferenceCatalog([
      extractProjectSignature(stretched, 'stretched'),
      extractProjectSignature(grotesque(110), 'bolder'),
    ]);
    // Only the uniform silhouette counts here: the stretched reference ranks first but does not reach it.
    const report = checkSignatureAgainstCatalog(extractProjectSignature(grotesque()), catalog, {
      ...DEFAULT_SIMILARITY_THRESHOLDS,
      blockAnisotropicIoU: 2,
      blockStrongAffineResidualMax: -1,
      blockWeightShiftEqualizedIoU: 2,
      reviewAnisotropicIoU: 2,
      reviewEqualizedIoU: 2,
      reviewUniformIoU: 0.7,
    });
    expect(report.matches[0].fontId).toBe('stretched');
    expect(report.status).toBe('review');
    expect(report.topMatch?.fontId).toBe('bolder');
  });
});

describe('hostile catalogs', () => {
  it('refuses a compressed payload larger or smaller than declared', () => {
    const bomb = compressToBase64(new Uint8Array(5_000_000));
    expect(() => decompressFromBase64(bomb, 1000)).toThrow(/not 1000 bytes/);
    expect(() => decompressFromBase64(compressToBase64(new Uint8Array(10)), 1000)).toThrow(/not 1000 bytes/);
    expect(decompressFromBase64(compressToBase64(new Uint8Array([1, 2, 3])), 3)).toEqual(new Uint8Array([1, 2, 3]));
  });

  it('rejects signatures without the exact expected shape', () => {
    const sig = extractProjectSignature(grotesque(), 'ref');
    const load = (patch: object) => () =>
      JsonReferenceCatalog.fromJSON({ schemaVersion: 2, signatures: [{ ...structuredClone(sig), ...patch }] });
    expect(load({})).not.toThrow();
    expect(load({ glyphNames: [...sig.glyphNames, 'A'] })).toThrow(/Invalid font signature/);
    expect(load({ glyphNames: [...sig.glyphNames.slice(1), '__proto__'] })).toThrow(/Invalid font signature/);
    expect(load({ glyphs: {} })).toThrow(/Invalid font signature/);
    expect(load({ maskBlob: 7 })).toThrow(/Invalid font signature/);
  });
});

describe('hostile projects', () => {
  it('rejects components that could expand without end, cycles and unknown glyphs', () => {
    const issuesFor = (edit: (glyphs: ReturnType<typeof grotesque>['glyphs']) => void) => {
      const project = grotesque();
      edit(project.glyphs);
      return validateProjectSchema(project).issues.map((i) => i.message).join(' ');
    };
    const chain = ['a', 'b', 'c', 'd', 'e', 'f'];
    expect(issuesFor(() => {})).toBe('');
    expect(
      issuesFor((g) => chain.slice(1).forEach((n, i) => (g[n].components = Array(8).fill({ glyph: chain[i] }))))
    ).toMatch(/nest at most 3/);
    expect(issuesFor((g) => (g.a.components = [{ glyph: 'a' }]))).toMatch(/nest at most 3/);
    // Within the depth limit, but repeated 512 times; empty contours weigh too.
    const line = { type: 'L' as const, x: 1, y: 1 };
    for (const contours of [[{ commands: [line, line] }], [{ commands: [] }]]) {
      expect(
        issuesFor((g) => {
          g.a.contours = contours;
          chain.slice(1, 4).forEach((n, i) => (g[n].components = Array(8).fill({ glyph: chain[i] })));
        })
      ).toMatch(/glyph expands to \d+ commands/);
    }
    // One heavy glyph, then many that each fit.
    expect(issuesFor((g) => (g.a.contours = [{ commands: Array(500).fill(line) }]))).toMatch(/glyph expands to 501 /);
    expect(
      issuesFor((g) => Object.values(g).forEach((glyph) => (glyph.contours = [{ commands: Array(400).fill(line) }])))
    ).toMatch(/font expands to/);
    expect(issuesFor((g) => (g.a.components = Array(9).fill({ glyph: 'b' })))).toMatch(/at most 8/);
    expect(issuesFor((g) => (g.a.components = [{ glyph: 'constructor' }]))).toMatch(/existing glyph/);
    expect(issuesFor((g) => (g.a.components = [{ glyph: 'b', dx: Number.NaN }]))).toMatch(/finite/);
    expect(issuesFor((g) => (g.a.anchors = [{ name: 'top', x: Infinity, y: 0 }]))).toMatch(/finite x and y/);
  });

  it('checks the protected names against family and style together', () => {
    const project = grotesque();
    project.familyName = 'Open';
    project.styleName = 'Sans';
    expect(() => exportOtf(project)).toThrow(/Open Sans/);
  });

  it('only accepts colors in the preview', () => {
    const project = grotesque();
    for (const bad of ['red"/><script>alert(1)</script>', 'url(https://example.com/x.svg#a)', '" onload="alert(1)']) {
      expect(() => renderPreview(project, 'A', 72, { fill: bad })).toThrow(/colors/);
      expect(() => renderPreview(project, 'A', 72, { background: bad })).toThrow(/colors/);
    }
    for (const ok of ['#fff', '#141413ff', 'white', 'rgb(10, 20, 30)', 'hsla(200 50% 40% / 0.5)']) {
      expect(renderPreview(project, 'A', 72, { fill: ok })).toContain(`fill="${ok}"`);
    }
  });
});

describe('hostile text', () => {
  it('sniffs repeated data: headers in linear time and still finds the font behind them', () => {
    const repeated = 'data:'.repeat(100_000);
    const t0 = performance.now();
    expect(sniffFontPayload(repeated).isFont).toBe(false);
    expect(performance.now() - t0).toBeLessThan(1000);
    expect(sniffFontPayload(`${repeated} url(data:font/woff2;charset=x;base64,AAAA)`)).toMatchObject({ isFont: true, location: 'data-uri' });
  });

  it('checks the length of a path before scanning it', () => {
    expect(() => validateAndNormalizeSvgPath(`M0 0 @font-face{}${' '.repeat(70_000)}`)).toThrow(/exceeds limit/);
  });
});
