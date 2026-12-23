/**
 * @license
 * Copyright (c) 2026 Xue Studios LLC
 * SPDX-License-Identifier: Apache-2.0
 */

import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import * as fontkit from 'fontkit';
import { describe, expect, it } from 'vitest';
import { createFontProject } from '../geometry/alphabet.js';
import { encodeWoff2 } from '../woff2.js';
import { exportFontBundle } from './bundle.js';
import { OFL_1_1_BODY } from './license.js';
import { exportOtf } from './otf.js';
import { sha256Hex } from './sha256.js';
import { unpackSfnt } from './sfnt.js';

describe('license enforcement, name table, OFL.txt, and provenance.json', () => {
  it('refuses export when no license is chosen and explains all three options', async () => {
    const project = createFontProject({
      familyName: 'No License Font',
      charset: 'basic',
      author: 'Ada Lovelace',
    });
    expect(project.license).toBeUndefined();

    expect(() => exportOtf(project)).toThrow(/private.*OFL-1\.1.*CC0-1\.0/s);
    await expect(exportFontBundle(project)).rejects.toThrow(/private.*OFL-1\.1.*CC0-1\.0/s);
  });

  it('writes private license using the user author (never Xue Studios) and omits OFL.txt', async () => {
    const project = createFontProject({
      familyName: 'Private Display',
      charset: 'basic',
      author: 'Elena Morales',
      license: { type: 'private' },
    });

    const bundle = await exportFontBundle(project);
    expect(bundle.oflText).toBeUndefined();
    expect(bundle.files['OFL.txt']).toBeUndefined();

    const sfnt = unpackSfnt(bundle.otf);
    expect(sfnt.tables.has('meta')).toBe(false);

    const fk = fontkit.create(Buffer.from(bundle.otf)) as fontkit.Font;
    const records = (fk as unknown as { name: { records: Record<string, { en?: string }> } }).name
      .records;
    expect(records.copyright?.en).toContain('Elena Morales');
    expect(records.copyright?.en).not.toContain('Xue Studios');
    expect(records.license?.en).toContain("All rights reserved by the font's author");
    expect(records.description?.en).toContain('Made with OIM Font Studio');
    expect(records.uniqueSubfamily?.en).toContain('OIMFontStudio');

    // Never claim originality, uniqueness, or freedom from third-party rights.
    const allNameText = Object.values(records)
      .map((r) => r?.en ?? '')
      .join(' ')
      .toLowerCase();
    expect(allNameText).not.toMatch(/\b(original|unique|free of third-party|legally cleared)\b/);
  });

  it('writes full OFL.txt and name table records for OFL-1.1 with optional Reserved Font Name', async () => {
    const project = createFontProject({
      familyName: 'Sierra Display',
      charset: 'basic',
      author: 'Taller Norte',
      license: { type: 'OFL-1.1', reservedFontName: 'Sierra Display' },
    });

    const bundle = await exportFontBundle(project);
    expect(bundle.oflText).toBeDefined();
    expect(bundle.oflText).toContain('SIL OPEN FONT LICENSE Version 1.1 - 26 February 2007');
    expect(bundle.oflText).toContain('Copyright (c) Taller Norte, with Reserved Font Name "Sierra Display".');
    expect(bundle.oflText).toContain('PERMISSION & CONDITIONS');
    expect(bundle.oflText).toContain('TERMINATION');
    expect(bundle.oflText).toContain('DISCLAIMER');

    // Exact SHA-256 verification against the verbatim official SIL OFL 1.1 body (26 Feb 2007)
    const OFFICIAL_OFL_1_1_BODY_SHA256 =
      '6f9807a7127177a76fae2209e11f4b90d01a50cbfdb3dfe5704c2dcb2c68a3d1';
    expect(sha256Hex(OFL_1_1_BODY)).toBe(OFFICIAL_OFL_1_1_BODY_SHA256);

    const refOflPath = fileURLToPath(
      new URL('../../node_modules/@fontsource/inter/LICENSE', import.meta.url)
    );
    const refText = readFileSync(refOflPath, 'utf8').replace(/\r\n/g, '\n');
    const refBody = refText
      .slice(refText.indexOf('-----------------------------------------------------------\nSIL OPEN FONT LICENSE Version 1.1'))
      .trimEnd();
    expect(sha256Hex(refBody)).toBe(OFFICIAL_OFL_1_1_BODY_SHA256);
    expect(bundle.oflText).toContain(refBody);

    const fk = fontkit.create(Buffer.from(bundle.otf)) as fontkit.Font;
    const records = (fk as unknown as { name: { records: Record<string, { en?: string }> } }).name
      .records;
    expect(records.copyright?.en).toContain('Taller Norte');
    expect(records.copyright?.en).toContain('Reserved Font Name "Sierra Display"');
    expect(records.license?.en).toContain('SIL Open Font License, Version 1.1');
    expect(records.licenseURL?.en).toBe('https://openfontlicense.org');
  });

  it('writes CC0-1.0 records accurately and omits OFL.txt', async () => {
    const project = createFontProject({
      familyName: 'Public Sans',
      charset: 'basic',
      author: 'Studio Libre',
      license: { type: 'CC0-1.0' },
    });

    const bundle = await exportFontBundle(project);
    expect(bundle.oflText).toBeUndefined();

    const fk = fontkit.create(Buffer.from(bundle.otf)) as fontkit.Font;
    const records = (fk as unknown as { name: { records: Record<string, { en?: string }> } }).name
      .records;
    expect(records.copyright?.en).toContain('Studio Libre');
    expect(records.license?.en).toContain('CC0 1.0');
    expect(records.licenseURL?.en).toBe('https://creativecommons.org/publicdomain/zero/1.0/');
  });

  it('produces deterministic, PII-free, date-free provenance.json matching Node crypto SHA-256 across processes and timezones', async () => {
    const project = createFontProject({
      familyName: 'Prov Test',
      charset: 'basic',
      author: 'secret-person@example.com',
      license: { type: 'OFL-1.1' },
    });

    // Inject PII into free-text history.detail and unknown history.target to confirm provenance.json strips both
    project.history.push({
      op: 'edit-glyph',
      target: 'A',
      detail: 'edited by alice@private.example on laptop-42',
    });
    project.history.push({
      op: 'edit-glyph',
      target: 'ana.lopez',
      detail: 'should not leak via target',
    });
    project.history.push({
      op: 'set-kern-pair',
      target: 'A:V',
      detail: '-40',
    });
    project.history.push({
      op: 'set-kern-pair',
      target: 'ana:lopez',
      detail: '-10',
    });

    const bundle = await exportFontBundle(project, { woff2Encoder: encodeWoff2 });
    const rawJson = bundle.provenanceJson;

    // Pure-TS SHA-256 matches Node crypto SHA-256 bit-for-bit.
    expect(sha256Hex(bundle.otf)).toBe(createHash('sha256').update(bundle.otf).digest('hex'));
    expect(bundle.provenance.files['prov-test.otf'].sha256).toBe(
      createHash('sha256').update(bundle.otf).digest('hex')
    );
    expect(bundle.provenance.files['prov-test.woff'].sha256).toBe(
      createHash('sha256').update(bundle.woff).digest('hex')
    );
    expect(bundle.provenance.files['prov-test.woff2'].sha256).toBe(
      createHash('sha256').update(bundle.woff2!).digest('hex')
    );
    expect(bundle.provenance.files['OFL.txt'].sha256).toBe(
      createHash('sha256').update(bundle.oflText!).digest('hex')
    );

    // No personal data, no unknown target strings, no free-text history detail, and no ISO dates/timestamps in provenance.json.
    expect(rawJson).not.toContain('secret-person@example.com');
    expect(rawJson).not.toContain('alice@private.example');
    expect(rawJson).not.toContain('laptop-42');
    expect(rawJson).not.toContain('ana.lopez');
    expect(rawJson).not.toContain('ana:lopez');
    expect(bundle.provenance.operations.every((o) => !('detail' in o))).toBe(true);
    expect(bundle.provenance.operations).toContainEqual({ op: 'edit-glyph', glyph: 'A' });
    expect(bundle.provenance.operations).toContainEqual({ op: 'set-kern-pair', glyph: 'A:V' });
    expect(bundle.provenance.operations).toContainEqual({ op: 'edit-glyph' });
    expect(rawJson).not.toMatch(/\d{4}-\d{2}-\d{2}/);
    expect(rawJson).not.toMatch(/createdAt|updatedAt|timestamp/i);

    // When similarity check was not run, provenance.json must state it explicitly.
    expect(bundle.provenance.similarity.status).toBe('not-run');
    expect(bundle.provenance.similarity.catalogSize).toBe(0);
    expect(bundle.provenance.similarity.summary).toMatch(/not run/i);

    // Cross-process + cross-timezone determinism for OTF, WOFF, WOFF2, and provenance.json.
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
            if (existsSync(fileURLToPath(candidate))) return { url: candidate.href, shortCircuit: true };
          }
          if (specifier === '@oim-media/svg-studio') {
            return { url: pathToFileURL('${pkgDir.replace(/\\/g, '/')}../svg-studio/src/path-editor.ts').href, shortCircuit: true };
          }
          return nextResolve(specifier, context);
        }
      });
      const { createFontProject } = await import('./src/geometry/alphabet.ts');
      const { exportFontBundle } = await import('./src/export/bundle.ts');
      const { encodeWoff2 } = await import('./src/woff2.ts');
      const p = createFontProject({ familyName: 'Prov Test', charset: 'basic', author: 'secret-person@example.com', license: { type: 'OFL-1.1' } });
      p.history.push({ op: 'edit-glyph', target: 'A', detail: 'edited by alice@private.example on laptop-42' });
      p.history.push({ op: 'edit-glyph', target: 'ana.lopez', detail: 'should not leak via target' });
      p.history.push({ op: 'set-kern-pair', target: 'A:V', detail: '-40' });
      p.history.push({ op: 'set-kern-pair', target: 'ana:lopez', detail: '-10' });
      const b = await exportFontBundle(p, { woff2Encoder: encodeWoff2 });
      const h = (x) => createHash('sha256').update(x).digest('hex');
      process.stdout.write(JSON.stringify({
        otf: h(b.otf),
        woff: h(b.woff),
        woff2: h(b.woff2),
        provenance: h(b.provenanceJson),
      }));
    `;

    const run = (tz: string) =>
      JSON.parse(
        execFileSync(process.execPath, ['--input-type=module', '-e', script], {
          cwd: pkgDir,
          env: { ...process.env, TZ: tz },
          encoding: 'utf8',
        }).trim()
      ) as Record<string, string>;

    const utc = run('UTC');
    const tokyo = run('Asia/Tokyo');
    const expected = {
      otf: createHash('sha256').update(bundle.otf).digest('hex'),
      woff: createHash('sha256').update(bundle.woff).digest('hex'),
      woff2: createHash('sha256').update(bundle.woff2!).digest('hex'),
      provenance: createHash('sha256').update(bundle.provenanceJson).digest('hex'),
    };
    expect(utc).toEqual(expected);
    expect(tokyo).toEqual(expected);
  });

  it('blocks export when similarity verdict is near-identical', async () => {
    const project = createFontProject({
      familyName: 'Blocked Font',
      charset: 'basic',
      author: 'Xue Studios LLC',
      license: { type: 'OFL-1.1' },
    });

    await expect(
      exportFontBundle(project, {
        similarity: {
          status: 'near-identical',
          catalogSize: 20,
          summary: 'Near-identical match found in checked catalog (20 fonts).',
          topMatch: {
            fontName: 'Reference Sans',
            comparableGlyphs: 26,
            uniformIoU: 0.98,
            anisotropicIoU: 0.99,
            skeletonScore: 0.97,
            structuralScore: 0.96,
          },
        },
      })
    ).rejects.toThrow(/near-identical/i);
  });
});
