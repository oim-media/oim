/**
 * @license
 * Copyright (c) 2026 Xue Studios LLC
 * SPDX-License-Identifier: Apache-2.0
 */

import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import * as hb from 'harfbuzzjs';
import * as fontkit from 'fontkit';
import { fontEmbedding } from '@oim-media/core';
import { createFontProject } from '../geometry/alphabet.js';
import { getKerningValue, setKerningPair } from '../spacing/kerning.js';
import { exportOtf } from './otf.js';
import { unpackSfnt } from './sfnt.js';

function shapeAdvance(otf: Uint8Array, text: string, features?: Record<string, boolean>): number {
  const blob = new hb.Blob(otf);
  const face = new hb.Face(blob);
  const font = new hb.Font(face);
  const buffer = new hb.Buffer();
  buffer.addText(text);
  buffer.guessSegmentProperties();
  const featureList = features
    ? Object.entries(features).map(([tag, enabled]) => new hb.Feature(tag, enabled ? 1 : 0))
    : undefined;
  hb.shape(font, buffer, featureList);
  const positions = buffer.getGlyphPositions();
  return positions.reduce((sum, p) => sum + p.xAdvance, 0);
}

describe('OTF and binary GPOS export', () => {
  it('passes @oim-media/core fontEmbedding and independent fontkit inspection', () => {
    const project = createFontProject({
      familyName: 'Aldaba Test',
      styleName: 'Bold',
      weight: 700,
      italic: false,
      charset: 'spanish',
      author: 'Xue Studios LLC',
      license: { type: 'OFL-1.1' },
      params: { serif: 24, contrast: 0.32 },
    });

    const { otf, gposFormat1Subtables, gposHasFormat2 } = exportOtf(project);
    expect(gposFormat1Subtables).toBeGreaterThanOrEqual(1);
    expect(gposHasFormat2).toBe(true);
    expect(otf.byteLength).toBeLessThan(2 * 1024 * 1024);

    // Core embedding gate
    const verdict = fontEmbedding(otf);
    expect(verdict.ok).toBe(true);
    if (verdict.ok) {
      expect(verdict.info.format).toBe('otf');
      expect(verdict.info.fsType).toBe(0);
      expect(verdict.info.weightClass).toBe(700);
      expect(verdict.info.italic).toBe(false);
      expect(verdict.info.family).toBe('Aldaba Test');
    }

    // No `meta` table emitted
    const sfnt = unpackSfnt(otf);
    expect(sfnt.tables.has('GPOS')).toBe(true);
    expect(sfnt.tables.has('CFF ')).toBe(true);
    expect(sfnt.tables.has('meta')).toBe(false);

    // Independent read-back via fontkit (different library from opentype.js)
    const fkFont = fontkit.create(Buffer.from(otf));
    if ('fonts' in fkFont) {
      throw new Error('Unexpected font collection');
    }
    expect(fkFont.familyName).toBe('Aldaba Test');
    expect(fkFont.subfamilyName).toBe('Bold');
    expect(fkFont.copyright).toContain('Xue Studios LLC');
    expect(fkFont.unitsPerEm).toBe(1000);
    expect(fkFont.ascent).toBe(project.metrics.ascender);
    expect(fkFont.descent).toBe(project.metrics.descender);
    expect(fkFont.capHeight).toBe(project.metrics.capHeight);
    expect(fkFont.xHeight).toBe(project.metrics.xHeight);

    const fkOs2 = (fkFont as unknown as { 'OS/2': { fsType: Record<string, boolean> | number; usWeightClass: number } })['OS/2'];
    expect(fkOs2.usWeightClass).toBe(700);

    const fkName = (fkFont as unknown as { name: { records: Record<string, { en?: string }> } }).name;
    expect(fkName.records.description?.en).toContain('Made with OIM Font Studio');
    expect(fkName.records.license?.en).toContain('SIL Open Font License, Version 1.1');
    expect(fkName.records.licenseURL?.en).toContain('openfontlicense.org');

    // Verify glyphs, advance widths, and non-empty outlines match project
    for (const ch of ['A', 'H', 'O', 'n', 'ñ', 'á', '€', '¿']) {
      const g = fkFont.glyphForCodePoint(ch.codePointAt(0)!);
      expect(g.id).toBeGreaterThan(0);
      const projGlyph = Object.values(project.glyphs).find((pg) => pg.codepoints.includes(ch.codePointAt(0)!))!;
      expect(g.advanceWidth).toBe(projGlyph.advanceWidth);
      expect(g.path.commands.length).toBeGreaterThan(0);
    }
  });

  it('shapes individual pairs, class pairs, and kern on/off accurately in harfbuzzjs without double-kerning', () => {
    const project = createFontProject({
      familyName: 'Kern Verify',
      charset: 'spanish',
      author: 'Xue Studios LLC',
      license: { type: 'OFL-1.1' },
    });
    // Set an explicit known override on AV so we can verify exact advance delta & precedence over L_A/R_V class.
    setKerningPair(project, 'A', 'V', -85);

    const { otf } = exportOtf(project);

    const avOff = shapeAdvance(otf, 'AV', { kern: false });
    const avOn = shapeAdvance(otf, 'AV', { kern: true });
    expect(avOff).toBe(project.glyphs.A.advanceWidth + project.glyphs.V.advanceWidth);
    expect(avOn - avOff).toBe(-85); // Exact override, NOT doubled with class pair!

    // Class pair (PairPos Format 2): Á + V has no direct pair, so it must come from L_A + R_V class.
    const expectedClassKern = getKerningValue(project, 'Aacute', 'V');
    expect(expectedClassKern).toBeLessThan(0);
    const aacuteVOff = shapeAdvance(otf, 'ÁV', { kern: false });
    const aacuteVOn = shapeAdvance(otf, 'ÁV', { kern: true });
    expect(aacuteVOn - aacuteVOff).toBe(expectedClassKern);

    // Spanish accented lowercase class kerning: T + ó
    const expectedToKern = getKerningValue(project, 'T', 'oacute');
    expect(expectedToKern).toBeLessThan(0);
    const toOff = shapeAdvance(otf, 'Tó', { kern: false });
    const toOn = shapeAdvance(otf, 'Tó', { kern: true });
    expect(toOn - toOff).toBe(expectedToKern);
  });

  it('emits a manual kerning pair set to 0 in GPOS Format 1 so it overrides negative class kerning in OTF', () => {
    const project = createFontProject({
      familyName: 'Zero Kern Override',
      charset: 'spanish',
      author: 'Test Author',
      license: { type: 'OFL-1.1' },
    });

    // Class L_A + R_V provides negative kerning for AV and ÁV
    const classKern = getKerningValue(project, 'Aacute', 'V');
    expect(classKern).toBeLessThan(0);

    // Override AV specifically to 0 (manual: true)
    setKerningPair(project, 'A', 'V', 0);
    const { otf } = exportOtf(project);

    const avOff = shapeAdvance(otf, 'AV', { kern: false });
    const avOn = shapeAdvance(otf, 'AV', { kern: true });
    expect(avOn - avOff).toBe(0);

    // Non-overridden class member ÁV still receives the negative class kerning
    const aacuteVOff = shapeAdvance(otf, 'ÁV', { kern: false });
    const aacuteVOn = shapeAdvance(otf, 'ÁV', { kern: true });
    expect(aacuteVOn - aacuteVOff).toBe(classKern);
  });

  it('handles > 18,000 kerning pairs past the 16-bit offset limit using Extension Positioning (LookupType 9)', () => {
    const project = createFontProject({
      familyName: 'Many Pairs',
      charset: 'latin',
      author: 'Xue Studios LLC',
      license: { type: 'OFL-1.1' },
    });

    const names = Object.keys(project.glyphs).filter((n) => n !== '.notdef' && n !== 'space' && n !== 'nbspace');
    const pairs: Array<{ left: string; right: string; value: number }> = [];
    // 140 x 140 = 19,600 pairs (> 78 KB raw PairPos data, exceeding 65,535 bytes!)
    const subset = names.slice(0, 140);
    for (const l of subset) {
      for (const r of subset) {
        pairs.push({ left: l, right: r, value: l === 'A' && r === 'V' ? -90 : l === 'z' && r === 'a' ? -45 : -15 });
      }
    }
    project.kerning.pairs = pairs;

    const result = exportOtf(project);
    expect(result.gposFormat1Subtables).toBeGreaterThan(1);
    expect(result.gposUsedExtension).toBe(true);

    // Verify in HarfBuzz that pairs from BOTH early and late subtables apply cleanly!
    const avDelta = shapeAdvance(result.otf, 'AV', { kern: true }) - shapeAdvance(result.otf, 'AV', { kern: false });
    expect(avDelta).toBe(-90);

    const zaDelta = shapeAdvance(result.otf, 'za', { kern: true }) - shapeAdvance(result.otf, 'za', { kern: false });
    expect(zaDelta).toBe(-45);
  });

  it('produces byte-identical OTF SHA-256 across separate processes and timezones', () => {
    const pkgDir = fileURLToPath(new URL('../../', import.meta.url));
    const script = `
      import { existsSync } from 'node:fs';
      import { registerHooks } from 'node:module';
      import { fileURLToPath, pathToFileURL } from 'node:url';
      import { createHash } from 'node:crypto';
      registerHooks({
        resolve(specifier, context, nextResolve) {
          if (specifier.startsWith('.') && specifier.endsWith('.js') && context.parentURL) {
            const candidate = new URL(specifier.slice(0, -3) + '.ts', context.parentURL);
            if (existsSync(fileURLToPath(candidate))) {
              return { url: candidate.href, shortCircuit: true };
            }
          }
          if (specifier === '@oim-media/svg-studio') {
            return { url: pathToFileURL('${pkgDir.replace(/\\/g, '/')}../svg-studio/src/index.ts').href, shortCircuit: true };
          }
          if (specifier.startsWith('.') && !specifier.endsWith('.ts') && !specifier.endsWith('.js') && context.parentURL) {
            const candidate = new URL(specifier + '.ts', context.parentURL);
            if (existsSync(fileURLToPath(candidate))) {
              return { url: candidate.href, shortCircuit: true };
            }
          }
          return nextResolve(specifier, context);
        }
      });
      const { createFontProject } = await import('./src/geometry/alphabet.ts');
      const { exportOtf } = await import('./src/export/otf.ts');
      const p = createFontProject({ familyName: 'Determ Font', charset: 'basic', author: 'Xue Studios LLC', license: { type: 'OFL-1.1' } });
      const { otf } = exportOtf(p);
      process.stdout.write(createHash('sha256').update(otf).digest('hex'));
    `;

    // Run in two fresh processes with distinct TZ settings using node's native TS stripping or tsx/vitest?
    // Node 22+ strips types, or we can run via node --experimental-strip-types; let's check directly:
    const runWithTz = (tz: string) =>
      execFileSync(process.execPath, ['--input-type=module', '-e', script], {
        cwd: pkgDir,
        env: { ...process.env, TZ: tz },
        encoding: 'utf8',
      }).trim();

    const hashUtc = runWithTz('UTC');
    const hashTokyo = runWithTz('Asia/Tokyo');
    const hashMexico = runWithTz('America/Mexico_City');

    expect(hashUtc).toMatch(/^[0-9a-f]{64}$/);
    expect(hashTokyo).toBe(hashUtc);
    expect(hashMexico).toBe(hashUtc);

    // Also matches in-process export
    const localProject = createFontProject({
      familyName: 'Determ Font',
      charset: 'basic',
      author: 'Xue Studios LLC',
      license: { type: 'OFL-1.1' },
    });
    const localHash = createHash('sha256').update(exportOtf(localProject).otf).digest('hex');
    expect(localHash).toBe(hashUtc);
  });
});
