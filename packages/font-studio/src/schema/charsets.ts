/**
 * @license
 * Copyright (c) 2026 Xue Studios LLC
 * SPDX-License-Identifier: Apache-2.0
 */

import type { CharsetName, FontProject } from './types.js';

export interface CharsetEntry {
  codepoint: number;
  char: string;
  glyphName: string;
}

const SPECIAL_NAMES: Record<number, string> = {
  0x0020: 'space',
  0x0021: 'exclam',
  0x0022: 'quotedbl',
  0x0023: 'numbersign',
  0x0024: 'dollar',
  0x0025: 'percent',
  0x0026: 'ampersand',
  0x0027: 'quotesingle',
  0x0028: 'parenleft',
  0x0029: 'parenright',
  0x002a: 'asterisk',
  0x002b: 'plus',
  0x002c: 'comma',
  0x002d: 'hyphen',
  0x002e: 'period',
  0x002f: 'slash',
  0x0030: 'zero',
  0x0031: 'one',
  0x0032: 'two',
  0x0033: 'three',
  0x0034: 'four',
  0x0035: 'five',
  0x0036: 'six',
  0x0037: 'seven',
  0x0038: 'eight',
  0x0039: 'nine',
  0x003a: 'colon',
  0x003b: 'semicolon',
  0x003c: 'less',
  0x003d: 'equal',
  0x003e: 'greater',
  0x003f: 'question',
  0x0040: 'at',
  0x005b: 'bracketleft',
  0x005c: 'backslash',
  0x005d: 'bracketright',
  0x005e: 'asciicircum',
  0x005f: 'underscore',
  0x0060: 'grave',
  0x007b: 'braceleft',
  0x007c: 'bar',
  0x007d: 'braceright',
  0x007e: 'asciitilde',
  0x00a0: 'nbspace',
  0x00a1: 'exclamdown',
  0x00a2: 'cent',
  0x00a3: 'sterling',
  0x00a4: 'currency',
  0x00a5: 'yen',
  0x00a6: 'brokenbar',
  0x00a7: 'section',
  0x00a8: 'dieresis',
  0x00a9: 'copyright',
  0x00aa: 'ordfeminine',
  0x00ab: 'guillemotleft',
  0x00ac: 'logicalnot',
  0x00ae: 'registered',
  0x00af: 'macron',
  0x00b0: 'degree',
  0x00b1: 'plusminus',
  0x00b2: 'twosuperior',
  0x00b3: 'threesuperior',
  0x00b4: 'acute',
  0x00b5: 'mu',
  0x00b6: 'paragraph',
  0x00b7: 'periodcentered',
  0x00b8: 'cedilla',
  0x00b9: 'onesuperior',
  0x00ba: 'ordmasculine',
  0x00bb: 'guillemotright',
  0x00bc: 'onequarter',
  0x00bd: 'onehalf',
  0x00be: 'threequarters',
  0x00bf: 'questiondown',
  0x00c0: 'Agrave',
  0x00c1: 'Aacute',
  0x00c2: 'Acircumflex',
  0x00c3: 'Atilde',
  0x00c4: 'Adieresis',
  0x00c5: 'Aring',
  0x00c6: 'AE',
  0x00c7: 'Ccedilla',
  0x00c8: 'Egrave',
  0x00c9: 'Eacute',
  0x00ca: 'Ecircumflex',
  0x00cb: 'Edieresis',
  0x00cc: 'Igrave',
  0x00cd: 'Iacute',
  0x00ce: 'Icircumflex',
  0x00cf: 'Idieresis',
  0x00d0: 'Eth',
  0x00d1: 'Ntilde',
  0x00d2: 'Ograve',
  0x00d3: 'Oacute',
  0x00d4: 'Ocircumflex',
  0x00d5: 'Otilde',
  0x00d6: 'Odieresis',
  0x00d7: 'multiply',
  0x00d8: 'Oslash',
  0x00d9: 'Ugrave',
  0x00da: 'Uacute',
  0x00db: 'Ucircumflex',
  0x00dc: 'Udieresis',
  0x00dd: 'Yacute',
  0x00de: 'Thorn',
  0x00df: 'germandbls',
  0x00e0: 'agrave',
  0x00e1: 'aacute',
  0x00e2: 'acircumflex',
  0x00e3: 'atilde',
  0x00e4: 'adieresis',
  0x00e5: 'aring',
  0x00e6: 'ae',
  0x00e7: 'ccedilla',
  0x00e8: 'egrave',
  0x00e9: 'eacute',
  0x00ea: 'ecircumflex',
  0x00eb: 'edieresis',
  0x00ec: 'igrave',
  0x00ed: 'iacute',
  0x00ee: 'icircumflex',
  0x00ef: 'idieresis',
  0x00f0: 'eth',
  0x00f1: 'ntilde',
  0x00f2: 'ograve',
  0x00f3: 'oacute',
  0x00f4: 'ocircumflex',
  0x00f5: 'otilde',
  0x00f6: 'odieresis',
  0x00f7: 'divide',
  0x00f8: 'oslash',
  0x00f9: 'ugrave',
  0x00fa: 'uacute',
  0x00fb: 'ucircumflex',
  0x00fc: 'udieresis',
  0x00fd: 'yacute',
  0x00fe: 'thorn',
  0x00ff: 'ydieresis',
  0x20ac: 'Euro',
};

export function glyphNameForCodepoint(cp: number): string {
  if (SPECIAL_NAMES[cp]) return SPECIAL_NAMES[cp];
  if ((cp >= 0x41 && cp <= 0x5a) || (cp >= 0x61 && cp <= 0x7a)) {
    return String.fromCodePoint(cp);
  }
  return `uni${cp.toString(16).toUpperCase().padStart(4, '0')}`;
}

function makeEntries(codepoints: number[]): CharsetEntry[] {
  return codepoints.map((codepoint) => ({
    codepoint,
    char: String.fromCodePoint(codepoint),
    glyphName: glyphNameForCodepoint(codepoint),
  }));
}

const BASIC_CODEPOINTS: number[] = [];
// Printable ASCII (space through ~)
for (let cp = 0x0020; cp <= 0x007e; cp++) {
  BASIC_CODEPOINTS.push(cp);
}
// Non-breaking space
BASIC_CODEPOINTS.push(0x00a0);

const SPANISH_EXTRA_CODEPOINTS: number[] = [
  0x00e1, // á
  0x00e9, // é
  0x00ed, // í
  0x00f3, // ó
  0x00fa, // ú
  0x00fc, // ü
  0x00f1, // ñ
  0x00c1, // Á
  0x00c9, // É
  0x00cd, // Í
  0x00d3, // Ó
  0x00da, // Ú
  0x00dc, // Ü
  0x00d1, // Ñ
  0x00bf, // ¿
  0x00a1, // ¡
  0x00ab, // «
  0x00bb, // »
  0x20ac, // €
  0x00ba, // º
  0x00aa, // ª
];

const SPANISH_CODEPOINTS: number[] = [...BASIC_CODEPOINTS, ...SPANISH_EXTRA_CODEPOINTS];

const LATIN_CODEPOINTS: number[] = (() => {
  const seen = new Set<number>(SPANISH_CODEPOINTS);
  const out = [...SPANISH_CODEPOINTS];
  // Remaining printable Latin-1 Supplement (excluding U+00AD soft hyphen)
  for (let cp = 0x00a1; cp <= 0x00ff; cp++) {
    if (cp === 0x00ad || seen.has(cp)) continue;
    seen.add(cp);
    out.push(cp);
  }
  return out;
})();

const CHARSETS: Record<CharsetName, CharsetEntry[]> = {
  basic: makeEntries(BASIC_CODEPOINTS),
  spanish: makeEntries(SPANISH_CODEPOINTS),
  latin: makeEntries(LATIN_CODEPOINTS),
};

export function getCharsetEntries(charset: CharsetName): readonly CharsetEntry[] {
  return CHARSETS[charset];
}

export interface MissingCharacterReport {
  missingNotdef: boolean;
  missing: CharsetEntry[];
}

/**
 * Inspect a project against a target charset and report missing glyphs without
 * ever silently filling them in.
 */
export function getMissingCharacters(
  project: FontProject,
  charset: CharsetName = project.charset
): MissingCharacterReport {
  const presentCodepoints = new Set<number>();
  for (const glyph of Object.values(project.glyphs)) {
    for (const cp of glyph.codepoints) {
      presentCodepoints.add(cp);
    }
  }

  const missing: CharsetEntry[] = [];
  for (const entry of CHARSETS[charset]) {
    if (!presentCodepoints.has(entry.codepoint)) {
      missing.push(entry);
    }
  }

  return {
    missingNotdef: !Object.prototype.hasOwnProperty.call(project.glyphs, '.notdef'),
    missing,
  };
}
