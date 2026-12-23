/**
 * @license
 * Copyright (c) 2026 Xue Studios LLC
 * SPDX-License-Identifier: Apache-2.0
 */

import { describe, expect, it } from 'vitest';
import { getCharsetEntries, getMissingCharacters } from './charsets.js';
import type { FontProject } from './types.js';

function emptyProject(charset: FontProject['charset'] = 'basic'): FontProject {
  return {
    schemaVersion: 1,
    familyName: 'Test Display',
    styleName: 'Regular',
    weight: 400,
    italic: false,
    charset,
    metrics: {
      unitsPerEm: 1000,
      ascender: 820,
      descender: -220,
      capHeight: 720,
      xHeight: 520,
      lineGap: 120,
    },
    params: {
      verticalStem: 90,
      horizontalStem: 68,
      contrast: 0.25,
      serif: 0,
      cornerRadius: 0,
      slant: 0,
      overshoot: 14,
    },
    glyphs: {},
    kerning: { pairs: [], leftClasses: [], rightClasses: [], classPairs: [] },
    author: 'Xue Studios LLC',
    history: [],
  };
}

describe('charsets', () => {
  it('basic includes A-Z, a-z, 0-9, space, nbspace, and ASCII punctuation', () => {
    const basic = getCharsetEntries('basic');
    const cps = new Set(basic.map((e) => e.codepoint));
    expect(cps.has(0x20)).toBe(true);
    expect(cps.has(0xa0)).toBe(true);
    expect(cps.has('A'.codePointAt(0)!)).toBe(true);
    expect(cps.has('z'.codePointAt(0)!)).toBe(true);
    expect(cps.has('0'.codePointAt(0)!)).toBe(true);
    expect(cps.has('!'.codePointAt(0)!)).toBe(true);
    expect(cps.has('~'.codePointAt(0)!)).toBe(true);
    expect(basic.length).toBe(96);
  });

  it('spanish includes all Spanish letters, inverted punctuation, guillemets, Euro, and ordinals', () => {
    const spanish = getCharsetEntries('spanish');
    const chars = new Set(spanish.map((e) => e.char));
    for (const ch of 'áéíóúüñÁÉÍÓÚÜÑ¿¡«»€ºª') {
      expect(chars.has(ch)).toBe(true);
    }
    expect(spanish.length).toBe(96 + 21);
  });

  it('latin is a superset of spanish with the rest of printable Latin-1', () => {
    const spanish = getCharsetEntries('spanish');
    const latin = getCharsetEntries('latin');
    const latinCps = new Set(latin.map((e) => e.codepoint));
    for (const entry of spanish) {
      expect(latinCps.has(entry.codepoint)).toBe(true);
    }
    expect(latinCps.has('ç'.codePointAt(0)!)).toBe(true);
    expect(latinCps.has('ß'.codePointAt(0)!)).toBe(true);
    expect(latinCps.has('Æ'.codePointAt(0)!)).toBe(true);
    expect(latin.length).toBeGreaterThan(spanish.length);
  });

  it('reports missing .notdef and missing characters without silently filling them', () => {
    const project = emptyProject('spanish');
    const report = getMissingCharacters(project);
    expect(report.missingNotdef).toBe(true);
    expect(report.missing.length).toBe(getCharsetEntries('spanish').length);
    expect(Object.keys(project.glyphs)).toHaveLength(0);
  });
});
