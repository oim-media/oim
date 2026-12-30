/**
 * @license
 * Copyright (c) 2026 Xue Studios LLC
 * SPDX-License-Identifier: Apache-2.0
 */
import {
  compileFontDesign,
  getCharsetEntries,
  glyphNameForCodepoint,
  DEFAULT_PARAMS,
  type DesignLetter,
  type FontDesign,
  type FontProject,
  type LicenseChoice,
} from '@oim-media/font-studio';
import {
  PARAM_SPECS,
  createDocumentId,
  type AdjustableParamKey,
  type StudioDocument,
  type WeightKey,
} from './document';

/** A font an agent is building: what each letter is, not a font file. */
export interface AgentDraft {
  design: FontDesign;
  license: LicenseChoice;
  author?: string;
  weights: WeightKey[];
}

/** Where the glyphs of one weight come from, by glyph name. */
export interface GlyphOrigins {
  /** Made by the agent. */
  made: string[];
  /** Built from a letter the agent made, as Ñ from N. */
  followers: string[];
  /** Still generated from the settings of the font. */
  pending: string[];
}

export interface CompiledAgentDraft {
  document: StudioDocument;
  origins: Partial<Record<WeightKey, GlyphOrigins>>;
}

function originsOf(project: FontProject, remaining: readonly string[]): GlyphOrigins {
  const notMade = new Set(remaining.map((ch) => glyphNameForCodepoint(ch.codePointAt(0)!)));
  const origins: GlyphOrigins = { made: [], followers: [], pending: [] };
  for (const g of Object.values(project.glyphs)) {
    if (g.codepoints.length === 0) continue;
    const isLetter = /[\p{L}\p{N}]/u.test(String.fromCodePoint(g.codepoints[0]));
    if (g.handEdited) origins.made.push(g.name);
    // The engine only lists the letters and figures that remain; signs have no base letter.
    else if (isLetter && !notMade.has(g.name)) origins.followers.push(g.name);
    else origins.pending.push(g.name);
  }
  return origins;
}

/** Throws with the engine's message when this version cannot draw the design. */
export function compileAgentDraft(draft: AgentDraft): CompiledAgentDraft {
  const { design, license } = draft;
  const author = draft.author?.trim() || 'OIM user';
  const origins: CompiledAgentDraft['origins'] = {};
  const build = (weight: WeightKey): FontProject => {
    const { project, remaining } = compileFontDesign(design, { weight, author, license: { type: license } });
    origins[weight] = originsOf(project, remaining);
    return project;
  };
  return {
    origins,
    document: {
      schemaVersion: 1,
      id: createDocumentId(),
      family: design.family,
      author: draft.author ?? '',
      license,
      charset: design.charset === 'latin' ? 'latin' : 'spanish',
      // A document always has a Regular, also when the agent only asked for the Bold.
      weights: { 400: build(400), ...(draft.weights.includes(700) ? { 700: build(700) } : {}) },
      proofText: design.family,
      updatedAt: Date.now(),
    },
  };
}

export interface ParamChange {
  key: AdjustableParamKey;
  from: number;
  to: number;
}

/** What one step of the agent changed. Letters as characters, in the order of the charset. */
export interface AgentChanges {
  drawn: string[];
  restyled: string[];
  spaced: string[];
  removed: string[];
  params: ParamChange[];
  /** Name, licence, author, weights, charset, capitals only or joined. */
  details: boolean;
}

const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
/** Postgres does not keep the order of the keys, so two equal letters can be written differently. */
const sourceOf = ({ source }: DesignLetter) =>
  source.kind === 'drawn' ? ['drawn', source.d] : [source.kind, Object.entries(source.params ?? {}).sort()];
const spacingOf = ({ left, right, joins }: DesignLetter) => [left ?? null, right ?? null, joins ?? null];

export function diffDrafts(before: AgentDraft, after: AgentDraft): AgentChanges {
  const keyOf = (l: DesignLetter) => `${l.char} ${l.weight ?? ''}`;
  const old = new Map(before.design.letters.map((l) => [keyOf(l), l]));
  const sets = { drawn: new Set<string>(), restyled: new Set<string>(), spaced: new Set<string>(), removed: new Set<string>() };
  for (const letter of after.design.letters) {
    const was = old.get(keyOf(letter));
    old.delete(keyOf(letter));
    if (!was || !same(sourceOf(was), sourceOf(letter))) {
      if (letter.source.kind === 'drawn') sets.drawn.add(letter.char);
      else if (letter.source.params || was) sets.restyled.add(letter.char);
      else sets.spaced.add(letter.char);
    } else if (!same(spacingOf(was), spacingOf(letter))) sets.spaced.add(letter.char);
  }
  for (const letter of old.values()) sets.removed.add(letter.char);

  const order = new Map(getCharsetEntries(after.design.charset).map((e, i) => [e.char, i]));
  const sorted = (set: Set<string>) => [...set].sort((a, b) => (order.get(a) ?? 0) - (order.get(b) ?? 0));
  const value = (draft: AgentDraft, key: AdjustableParamKey) => draft.design.params[key] ?? DEFAULT_PARAMS[key];
  const detailsOf = ({ design: d, license, author, weights }: AgentDraft) =>
    [d.family, d.charset, d.capitalsOnly ?? false, d.joined ?? false, license, author ?? '', [...weights].sort()];

  return {
    drawn: sorted(sets.drawn),
    restyled: sorted(sets.restyled),
    spaced: sorted(sets.spaced),
    removed: sorted(sets.removed),
    params: PARAM_SPECS.map(({ key }) => ({ key, from: value(before, key), to: value(after, key) })).filter((p) => p.from !== p.to),
    details: !same(detailsOf(before), detailsOf(after)),
  };
}

/** A new font, compared with nothing. */
export const startOf = (draft: AgentDraft): AgentChanges => ({
  ...diffDrafts({ ...draft, design: { ...draft.design, letters: [] } }, draft),
  params: [],
  details: false,
});

export const isEmptyChange = (c: AgentChanges): boolean =>
  !c.details && [c.drawn, c.restyled, c.spaced, c.removed, c.params].every((list) => list.length === 0);
