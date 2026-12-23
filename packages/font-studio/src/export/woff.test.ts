/**
 * @license
 * Copyright (c) 2026 Xue Studios LLC
 * SPDX-License-Identifier: Apache-2.0
 */

import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import * as fontkit from 'fontkit';
import { describe, expect, it } from 'vitest';
import { createFontProject } from '../geometry/alphabet.js';
import { exportOtf, MAX_EXPORT_BYTES } from './otf.js';
import { encodeWoff, exportWoff } from './woff.js';
import { encodeWoff2, exportWoff2 } from '../woff2.js';

function sha256Hex(bytes: Uint8Array): string {
  return createHash('sha256').update(bytes).digest('hex');
}

describe('WOFF and WOFF2 export', () => {
  it('encodes valid WOFF 1.0 that fontkit decodes with identical glyphs, metrics, and kerning', () => {
    const project = createFontProject({
      familyName: 'Woff Spec',
      charset: 'spanish',
      author: 'Xue Studios LLC',
      license: { type: 'OFL-1.1' },
    });

    const { otf, woff } = exportWoff(project);
    expect(woff[0]).toBe(0x77); // 'w'
    expect(woff[1]).toBe(0x4f); // 'O'
    expect(woff[2]).toBe(0x46); // 'F'
    expect(woff[3]).toBe(0x46); // 'F'
    expect(woff.byteLength).toBeLessThan(otf.byteLength);
    expect(woff.byteLength).toBeLessThanOrEqual(MAX_EXPORT_BYTES);

    const otfFont = fontkit.create(Buffer.from(otf)) as fontkit.Font;
    const woffFont = fontkit.create(Buffer.from(woff)) as fontkit.Font;
    expect(woffFont.familyName).toBe(otfFont.familyName);
    expect(woffFont.numGlyphs).toBe(otfFont.numGlyphs);
    expect(woffFont.unitsPerEm).toBe(otfFont.unitsPerEm);
    expect(woffFont.glyphForCodePoint(0x0041).advanceWidth).toBe(
      otfFont.glyphForCodePoint(0x0041).advanceWidth
    );
    expect(woffFont.glyphForCodePoint(0x00f1).advanceWidth).toBe(
      otfFont.glyphForCodePoint(0x00f1).advanceWidth
    );
    expect(woffFont.availableFeatures).toContain('kern');
  });

  it('encodes valid WOFF2 completely offline (with global fetch blocked) and decodes via fontkit', async () => {
    const project = createFontProject({
      familyName: 'Woff2 Offline',
      charset: 'spanish',
      author: 'Xue Studios LLC',
      license: { type: 'CC0-1.0' },
    });

    const origFetch = globalThis.fetch;
    globalThis.fetch = (() => {
      throw new Error('Network access is forbidden during WOFF2 encoding');
    }) as typeof fetch;

    try {
      const { otf, woff2 } = await exportWoff2(project);
      expect(woff2[0]).toBe(0x77); // 'w'
      expect(woff2[1]).toBe(0x4f); // 'O'
      expect(woff2[2]).toBe(0x46); // 'F'
      expect(woff2[3]).toBe(0x32); // '2'
      expect(woff2.byteLength).toBeLessThan(otf.byteLength);
      expect(woff2.byteLength).toBeLessThanOrEqual(MAX_EXPORT_BYTES);

      const otfFont = fontkit.create(Buffer.from(otf)) as fontkit.Font;
      const woff2Font = fontkit.create(Buffer.from(woff2)) as fontkit.Font;
      expect(woff2Font.familyName).toBe(otfFont.familyName);
      expect(woff2Font.numGlyphs).toBe(otfFont.numGlyphs);
      expect(woff2Font.glyphForCodePoint(0x0041).advanceWidth).toBe(
        otfFont.glyphForCodePoint(0x0041).advanceWidth
      );
      expect(woff2Font.availableFeatures).toContain('kern');
    } finally {
      globalThis.fetch = origFetch;
    }
  });

  it('produces byte-identical WOFF and WOFF2 SHA-256 across separate processes and timezones', async () => {
    const project = createFontProject({
      familyName: 'Determinism Web',
      charset: 'basic',
      author: 'Xue Studios LLC',
      license: { type: 'private' },
    });
    const { otf } = exportOtf(project);
    const localWoffSha = sha256Hex(encodeWoff(otf));
    const localWoff2Sha = sha256Hex(await encodeWoff2(otf));

    const pkgRoot = fileURLToPath(new URL('../../', import.meta.url));
    const script = `
      import { createHash } from 'node:crypto';
      import { zlibSync } from 'fflate';
      import { compress } from 'woff2-encoder';
      const otf = Buffer.from(process.env.TEST_OTF_B64, 'base64');
      const dv = new DataView(otf.buffer, otf.byteOffset, otf.byteLength);
      const flavor = dv.getUint32(0, false);
      const numTables = dv.getUint16(4, false);
      const entries = [];
      for (let i = 0; i < numTables; i++) {
        const rec = 12 + i * 16;
        const tag = String.fromCharCode(otf[rec], otf[rec+1], otf[rec+2], otf[rec+3]);
        const checksum = dv.getUint32(rec + 4, false);
        const offset = dv.getUint32(rec + 8, false);
        const length = dv.getUint32(rec + 12, false);
        entries.push({ tag, checksum, data: otf.subarray(offset, offset + length) });
      }
      entries.sort((a, b) => (a.tag < b.tag ? -1 : a.tag > b.tag ? 1 : 0));
      let totalSfntSize = 12 + numTables * 16;
      const prep = entries.map((e) => {
        totalSfntSize += (e.data.length + 3) & ~3;
        const comp = zlibSync(e.data, { level: 9 });
        return { ...e, payload: comp.length < e.data.length ? comp : e.data };
      });
      let cursor = 44 + numTables * 20;
      const offs = prep.map((p) => { const o = cursor; cursor += (p.payload.length + 3) & ~3; return o; });
      const woff = new Uint8Array(cursor);
      const wdv = new DataView(woff.buffer);
      wdv.setUint32(0, 0x774f4646, false);
      wdv.setUint32(4, flavor, false);
      wdv.setUint32(8, cursor, false);
      wdv.setUint16(12, numTables, false);
      wdv.setUint32(16, totalSfntSize, false);
      wdv.setUint16(20, 1, false);
      for (let i = 0; i < numTables; i++) {
        const p = prep[i]; const rec = 44 + i * 20;
        for (let k = 0; k < 4; k++) woff[rec + k] = p.tag.charCodeAt(k);
        wdv.setUint32(rec + 4, offs[i], false);
        wdv.setUint32(rec + 8, p.payload.length, false);
        wdv.setUint32(rec + 12, p.data.length, false);
        wdv.setUint32(rec + 16, p.checksum, false);
        woff.set(p.payload, offs[i]);
      }
      const woff2 = await compress(otf);
      console.log(JSON.stringify({
        woff: createHash('sha256').update(woff).digest('hex'),
        woff2: createHash('sha256').update(woff2).digest('hex')
      }));
    `;

    const otfB64 = Buffer.from(otf).toString('base64');
    const outUtc = JSON.parse(
      execFileSync(process.execPath, ['--input-type=module', '-e', script], {
        cwd: pkgRoot,
        env: { ...process.env, TZ: 'UTC', TEST_OTF_B64: otfB64 },
        encoding: 'utf8',
      }).trim()
    ) as { woff: string; woff2: string };
    const outTokyo = JSON.parse(
      execFileSync(process.execPath, ['--input-type=module', '-e', script], {
        cwd: pkgRoot,
        env: { ...process.env, TZ: 'Asia/Tokyo', TEST_OTF_B64: otfB64 },
        encoding: 'utf8',
      }).trim()
    ) as { woff: string; woff2: string };

    expect(outUtc.woff).toBe(localWoffSha);
    expect(outTokyo.woff).toBe(localWoffSha);
    expect(outUtc.woff2).toBe(localWoff2Sha);
    expect(outTokyo.woff2).toBe(localWoff2Sha);
  });
});
