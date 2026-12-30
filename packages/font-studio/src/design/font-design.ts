/**
 * @license
 * Copyright (c) 2026 Xue Studios LLC
 * SPDX-License-Identifier: Apache-2.0
 */

/**
 * A font described letter by letter, so that it can be built over many small steps and
 * mix styles: each letter says where its shape comes from, and the rest of the font
 * comes from the shared parameters.
 *
 * Every source ends as plain outlines, and spacing, joins and export only see those. A new
 * way to make letters is a new `kind` in `SOURCES` and changes nothing for the others.
 */

import {
  type CharsetName,
  type Contour,
  type DesignParams,
  type FontProject,
  type FontWeight,
  type LicenseInfo,
} from '../schema/types.js';
import { getCharsetEntries, glyphNameForCodepoint } from '../schema/charsets.js';
import { DEFAULT_PARAMS, LETTERS_FROM_N, boldParams, createFontProject, generateOutlines } from '../geometry/alphabet.js';
import { parseSvgPathToContours } from '../geometry/svg-path.js';
import { isAccentedComposite, type GlyphMargins } from '../spacing/metrics.js';

/**
 * Raised only when an existing design would mean something else. Additions do not raise it:
 * an engine that does not know a `kind` or a field refuses the design and names it.
 */
export const FONT_DESIGN_VERSION = 1 as const;

export type LetterSource =
  /** An outline as an SVG path: font units, y up. */
  | { kind: 'drawn'; d: string }
  /** The generator, with its own parameters over the ones of the font. */
  | { kind: 'generated'; params?: Partial<DesignParams> };

export interface DesignLetter {
  char: string;
  /** Only in this weight. Without it, in every weight that has no letter of its own. */
  weight?: FontWeight;
  source: LetterSource;
  /** Side bearings in font units, instead of the computed ones. Negative overlaps the neighbour. */
  left?: number;
  right?: number;
  /** Whether it connects to its neighbours. Without it, what the font says. */
  joins?: boolean;
}

export interface FontDesign {
  designVersion: typeof FONT_DESIGN_VERSION;
  family: string;
  charset: CharsetName;
  /** Weight 400 of the letters that say nothing else; 700 is derived with `boldParams`. */
  params: Partial<DesignParams>;
  /** Typing a small letter gives its capital. */
  capitalsOnly?: boolean;
  /** The letters listed connect to each other, as in a script. */
  joined?: boolean;
  letters: DesignLetter[];
}

export interface CompiledDesign {
  project: FontProject;
  /** Letters and figures that still come from the shared parameters. */
  remaining: string[];
}

export class FontDesignError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'FontDesignError';
  }
}

interface SourceContext {
  name: string;
  /** Outlines of a glyph under `params` of weight 400, for the weight being built. */
  generate(name: string, params: Partial<DesignParams>): Contour[];
}

type SourceOf<K extends LetterSource['kind']> = Extract<LetterSource, { kind: K }>;

/** One entry per kind: its fields, and the outlines it gives. Null leaves the letter to the shared parameters. */
const SOURCES: { [K in LetterSource['kind']]: { fields: readonly string[]; draw(source: SourceOf<K>, ctx: SourceContext): Contour[] | null } } = {
  drawn: { fields: ['d'], draw: ({ d }) => parseSvgPathToContours(d) },
  generated: { fields: ['params'], draw: ({ params }, ctx) => (params ? ctx.generate(ctx.name, params) : null) },
};

const DESIGN_FIELDS = ['designVersion', 'family', 'charset', 'params', 'capitalsOnly', 'joined', 'letters'];
const LETTER_FIELDS = ['char', 'weight', 'source', 'left', 'right', 'joins'];
/** Wider than any side bearing a letter needs; it keeps a typo from hiding a letter. */
const MAX_MARGIN = 600;

function refuseUnknown(value: object, known: readonly string[], where: string): void {
  const extra = Object.keys(value).find((k) => !known.includes(k));
  if (extra !== undefined) throw new FontDesignError(`${where} uses "${extra}", which this version does not know`);
}

/** The letters of one weight by glyph name. Throws on anything this version would otherwise ignore. */
function lettersFor(design: FontDesign, weight: FontWeight): Map<string, DesignLetter> {
  if (design.designVersion !== FONT_DESIGN_VERSION) {
    throw new FontDesignError(`Design version ${String(design.designVersion)} is not supported`);
  }
  refuseUnknown(design, DESIGN_FIELDS, 'The design');
  const inCharset = new Set(getCharsetEntries(design.charset).map((e) => e.char));
  const out = new Map<string, DesignLetter>();
  for (const letter of design.letters) {
    const where = `Letter "${letter.char}"`;
    refuseUnknown(letter, LETTER_FIELDS, where);
    if (!Object.hasOwn(SOURCES, letter.source.kind)) {
      throw new FontDesignError(`${where} comes from "${letter.source.kind}", which this version cannot draw`);
    }
    refuseUnknown(letter.source, ['kind', ...SOURCES[letter.source.kind].fields], where);
    if (!inCharset.has(letter.char) || !letter.char.trim()) {
      throw new FontDesignError(`"${letter.char}" is not a drawable character of the "${design.charset}" charset`);
    }
    for (const side of [letter.left, letter.right]) {
      if (side !== undefined && !(Math.abs(side) <= MAX_MARGIN)) {
        throw new FontDesignError(`${where} has a margin outside -${MAX_MARGIN} to ${MAX_MARGIN}`);
      }
    }
    if (letter.weight !== undefined && letter.weight !== weight) continue;
    const name = glyphNameForCodepoint(letter.char.codePointAt(0)!);
    const other = out.get(name);
    if (other && other.weight === letter.weight) throw new FontDesignError(`${where} is listed twice`);
    if (!other || letter.weight !== undefined) out.set(name, letter);
  }
  return out;
}

/** Build one weight of a design as an ordinary project, ready to validate, compare and export. */
export function compileFontDesign(
  design: FontDesign,
  options: { weight: FontWeight; author: string; license: LicenseInfo }
): CompiledDesign {
  const { weight } = options;
  const letters = lettersFor(design, weight);
  const paramsFor = (own: Partial<DesignParams> = {}): Partial<DesignParams> => {
    const given = { ...design.params, ...own };
    return weight === 400 ? given : boldParams({ ...DEFAULT_PARAMS, ...given });
  };

  // Letters that share their parameters are generated together.
  const generated = new Map<string, Record<string, Contour[]>>();
  const keyOf = (params: Partial<DesignParams>) => JSON.stringify(Object.entries(params).sort());
  const generate = (name: string, params: Partial<DesignParams>): Contour[] => {
    const key = keyOf(params);
    let set = generated.get(key);
    if (!set) {
      const names = [...letters]
        .filter(([, l]) => l.source.kind === 'generated' && l.source.params && keyOf(l.source.params) === key)
        .map(([n]) => n);
      set = generateOutlines(names, { charset: design.charset, weight, params: paramsFor(params) });
      generated.set(key, set);
    }
    return set[name];
  };

  const drawnGlyphs: Record<string, Contour[]> = {};
  const margins: Record<string, GlyphMargins> = {};
  const joined: string[] = [];
  for (const [name, letter] of letters) {
    const { source } = letter;
    let contours: Contour[] | null;
    try {
      contours = SOURCES[source.kind].draw(source as never, { name, generate });
    } catch (err) {
      throw new FontDesignError(`Letter "${letter.char}" cannot be used: ${(err as Error).message}`);
    }
    if (contours) drawnGlyphs[name] = contours;
    if (letter.left !== undefined || letter.right !== undefined) margins[name] = { left: letter.left, right: letter.right };
    if (letter.joins ?? design.joined) joined.push(name);
  }

  const project = createFontProject({
    familyName: design.family,
    weight,
    charset: design.charset,
    author: options.author,
    license: options.license,
    params: paramsFor(),
    drawnGlyphs,
    margins,
    joined,
    capitalsOnly: design.capitalsOnly,
  });
  return { project, remaining: remainingCharacters(project, new Set(Object.keys(drawnGlyphs))) };
}

function remainingCharacters(project: FontProject, own: ReadonlySet<string>): string[] {
  const follows = (name: string): boolean => {
    if (own.has(name)) return true;
    const { components } = project.glyphs[name];
    if (isAccentedComposite(project.glyphs[name])) return follows(components![0].glyph);
    // `h`, `m` and `u` only keep `n` as a part while they follow its drawing.
    return LETTERS_FROM_N.includes(name) && own.has('n') && Boolean(components?.some((c) => c.glyph === 'n'));
  };
  const glyphOf = new Map(Object.values(project.glyphs).flatMap((g) => g.codepoints.map((cp) => [cp, g.name] as const)));
  return getCharsetEntries(project.charset)
    .filter((e) => /[\p{L}\p{N}]/u.test(e.char) && glyphOf.get(e.codepoint) === e.glyphName && !follows(e.glyphName))
    .map((e) => e.char);
}
