/**
 * @license
 * Copyright (c) 2026 Xue Studios LLC
 * SPDX-License-Identifier: Apache-2.0
 */

import { describe, expect, it } from 'vitest';
import { createFontProject } from '../geometry/alphabet.js';
import { parseSvgPathToContours } from '../geometry/svg-path.js';
import { parseFontProjectJson } from '../schema/validate.js';
import { exportFontBundle } from '../export/bundle.js';
import { exportOtf } from '../export/otf.js';
import { encodeWoff, exportWoff } from '../export/woff.js';
import { encodeWoff2 } from '../woff2.js';
import { assertNotFontPayload, sniffFontPayload } from './font-sniff.js';
import { assertAllowedFontName, checkProtectedFontName } from './protected-names.js';
import { JsonReferenceCatalog } from './similarity.js';

describe('font-file content sniffing guardrail', () => {
  it('rejects real OTF, WOFF, WOFF2, and TTF binaries regardless of extension or wrapper', async () => {
    const project = createFontProject({
      familyName: 'Sniff Probe',
      charset: 'basic',
      author: 'Xue Studios LLC',
      license: { type: 'OFL-1.1' },
    });
    const { otf } = exportOtf(project);
    const woff = encodeWoff(otf);
    const woff2 = await encodeWoff2(otf);

    const fakeTtf = new Uint8Array(32);
    const dv = new DataView(fakeTtf.buffer);
    dv.setUint32(0, 0x00010000, false);
    dv.setUint16(4, 2, false);
    dv.setUint16(6, 32, false);
    dv.setUint16(8, 1, false);
    dv.setUint16(10, 0, false);

    expect(sniffFontPayload(otf)).toMatchObject({ isFont: true, format: 'otf', location: 'binary' });
    expect(sniffFontPayload(woff)).toMatchObject({ isFont: true, format: 'woff', location: 'binary' });
    expect(sniffFontPayload(woff2)).toMatchObject({ isFont: true, format: 'woff2', location: 'binary' });
    expect(sniffFontPayload(fakeTtf)).toMatchObject({ isFont: true, format: 'ttf', location: 'binary' });

    expect(() => assertNotFontPayload(otf, 'renamed.svg')).toThrow(/not allowed/i);
    expect(() => assertNotFontPayload(woff, 'renamed.json')).toThrow(/not allowed/i);
    expect(() => assertNotFontPayload(woff2, 'renamed.txt')).toThrow(/not allowed/i);
    expect(() => assertNotFontPayload(fakeTtf, 'renamed.bin')).toThrow(/not allowed/i);
  });

  it('detects multiline base64, standalone base64, nested SVG data URIs, and entity-encoded @font-face', async () => {
    const project = createFontProject({
      familyName: 'Hidden Probe',
      charset: 'basic',
      author: 'Xue Studios LLC',
      license: { type: 'OFL-1.1' },
    });
    const { otf } = exportOtf(project);
    const woff2 = await encodeWoff2(otf);

    const b64Otf = Buffer.from(otf.slice(0, 48)).toString('base64');
    const b64Woff2 = Buffer.from(woff2.slice(0, 48)).toString('base64');

    // 1. Disguised data URI with base64 split across newlines
    const splitB64 = `${b64Otf.slice(0, 12)}\n  ${b64Otf.slice(12, 28)}\r\n${b64Otf.slice(28)}`;
    const multilineDataUri = `<svg><style>/* data:application/octet-stream;base64,${splitB64} */</style></svg>`;
    expect(sniffFontPayload(multilineDataUri)).toMatchObject({
      isFont: true,
      format: 'otf',
      location: 'data-uri',
    });

    // 2. Font inside a nested SVG encoded as a data URI
    const innerSvg = `<svg xmlns="http://www.w3.org/2000/svg"><style>url("data:application/octet-stream;base64,${b64Woff2}")</style></svg>`;
    const nestedSvgDataUri = `<svg><image href="data:image/svg+xml;base64,${Buffer.from(innerSvg).toString('base64')}"/></svg>`;
    expect(sniffFontPayload(nestedSvgDataUri)).toMatchObject({
      isFont: true,
      format: 'woff2',
      location: 'data-uri',
    });

    // 3. Standalone / multiline raw base64 without any data: prefix
    expect(sniffFontPayload(b64Otf)).toMatchObject({
      isFont: true,
      format: 'otf',
      location: 'raw-base64',
    });
    expect(sniffFontPayload(`${b64Woff2.slice(0, 16)}\n${b64Woff2.slice(16)}`)).toMatchObject({
      isFont: true,
      format: 'woff2',
      location: 'raw-base64',
    });

    // 4. HTML/XML entity-encoded @font-face (&#64;font-face and &#x40;font-face)
    expect(sniffFontPayload(`<svg><style>&#64;font-face { font-family: "X"; }</style></svg>`)).toMatchObject({
      isFont: true,
      format: 'css-font-face',
      location: 'svg-markup',
    });
    expect(sniffFontPayload(`<svg><style>&#x40;font-face { font-family: "X"; }</style></svg>`)).toMatchObject({
      isFont: true,
      format: 'css-font-face',
      location: 'svg-markup',
    });

    // 5. SVG <font>/<glyph>
    const svgFontMarkup = `<svg><defs><font id="f"><font-face font-family="X"/><glyph unicode="A" d="M0 0L10 10Z"/></font></defs></svg>`;
    expect(sniffFontPayload(svgFontMarkup)).toMatchObject({
      isFont: true,
      format: 'svg-font',
      location: 'svg-markup',
    });

    // 6. All external content entrypoints enforce assertNotFontPayload
    expect(() => parseSvgPathToContours(b64Otf)).toThrow(/not allowed/i);
    expect(() => parseSvgPathToContours(`&#64;font-face { src: url(x); }`)).toThrow(/not allowed/i);
    expect(() => parseFontProjectJson(otf)).toThrow(/not allowed/i);
    expect(() => parseFontProjectJson(nestedSvgDataUri)).toThrow(/not allowed/i);
    expect(() => JsonReferenceCatalog.parseJSON(woff2)).toThrow(/not allowed/i);

    // Clean SVG path / markup passes without false positive
    const cleanSvg = `<svg viewBox="0 0 100 100"><path d="M10 10 L90 10 L90 90 Z"/></svg>`;
    expect(sniffFontPayload(cleanSvg).isFont).toBe(false);
    expect(() => assertNotFontPayload(cleanSvg)).not.toThrow();
  });
});

describe('protected font name guardrail', () => {
  it('blocks exact, glued-suffix, space-suffix, homoglyph, Cyrillic, and new protected names', () => {
    const shouldBlock = [
      // Glued protected name + known suffix or version tag
      'HelveticaPro',
      'ArialNova',
      'FuturaStudio',
      'GothamX',
      'gothamx',
      // Added protected names
      'Times',
      'Calibri',
      'Cambria',
      'Poppins',
      'Playfair Display',
      'Bebas Neue',
      'Noto Sans',
      'Interstate',
      'DIN',
      'Papyrus',
      // Classic variants, suffixes, homoglyphs, and Cyrillic lookalikes
      'Helvetica',
      'Helvetica AI',
      'Helvetica Pro',
      'Helvetlca',
      'He1vetica',
      'H31v3t1ca',
      'H\u0435lv\u0435t\u0456c\u0430', // 4 Cyrillic confusables
      'Helvetika',
      'Futura Display',
      'Gotham Next',
      'Times New Roman',
      'Times New R0man',
      'Arial',
      'Ar1al Studio',
      'Proxima Nova',
      'Proximanova AI',
      'Verdana',
    ];

    for (const name of shouldBlock) {
      const res = checkProtectedFontName(name);
      expect(res.blocked, `expected "${name}" to be blocked`).toBe(true);
      expect(() => assertAllowedFontName(name)).toThrow(/protected typeface/i);
    }
  });

  it('allows normal everyday words without false positives', () => {
    const normalWords = [
      'Winter',
      'Enter',
      'Aria',
      'Aerial',
      'Future',
      'Futuro',
      'Sabor',
      'Jabón',
      'Optimal',
      'Latino',
      'Circulo',
      'Impacto',
      'Robot',
      'Times Square',
      // Original project names
      'Aldaba Display',
      'Gotera Display',
      'Sierra Display',
      'Caliza Sans',
      'Viento Mono',
      'Bruma Serif',
    ];

    for (const name of normalWords) {
      const res = checkProtectedFontName(name);
      expect(res.blocked, `expected normal word "${name}" NOT to be blocked (matched ${res.matchedName})`).toBe(false);
    }
  });

  it('enforces protected names in exportOtf, exportWoff, exportFontBundle, and reservedFontName', async () => {
    // Extensible list blocks custom additions
    expect(checkProtectedFontName('Zocalo Display', ['Zocalo']).blocked).toBe(true);
    expect(checkProtectedFontName('Z0calo AI', ['Zocalo']).blocked).toBe(true);

    // Blocked family name fails in exportOtf, exportWoff, and exportFontBundle
    const blockedFamily = createFontProject({
      familyName: 'HelveticaPro',
      charset: 'basic',
      author: 'Xue Studios LLC',
      license: { type: 'OFL-1.1' },
    });
    expect(() => exportOtf(blockedFamily)).toThrow(/protected typeface/i);
    expect(() => exportWoff(blockedFamily)).toThrow(/protected typeface/i);
    await expect(exportFontBundle(blockedFamily)).rejects.toThrow(/protected typeface/i);

    // Blocked reservedFontName also fails in exportOtf, exportWoff, and exportFontBundle
    const blockedReserved = createFontProject({
      familyName: 'Aldaba Test',
      charset: 'basic',
      author: 'Xue Studios LLC',
      license: { type: 'OFL-1.1', reservedFontName: 'ArialNova' },
    });
    expect(() => exportOtf(blockedReserved)).toThrow(/protected typeface/i);
    expect(() => exportWoff(blockedReserved)).toThrow(/protected typeface/i);
    await expect(exportFontBundle(blockedReserved)).rejects.toThrow(/protected typeface/i);
  });
});
