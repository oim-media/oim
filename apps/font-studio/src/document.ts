/**
 * @license
 * Copyright (c) 2026 Xue Studios LLC
 * SPDX-License-Identifier: Apache-2.0
 */
import {
  boldParams,
  createFontProject,
  type DesignParams,
  type FontProject,
  type LicenseChoice,
} from '@oim-media/font-studio';

export type WeightKey = 400 | 700;

export interface StudioDocument {
  schemaVersion: 1;
  id: string;
  family: string;
  author: string;
  license: LicenseChoice | null;
  charset: 'spanish' | 'latin';
  weights: { 400: FontProject; 700?: FontProject };
  proofText: string;
  updatedAt: number;
}

export type AdjustableParamKey =
  | 'verticalStem'
  | 'horizontalStem'
  | 'contrast'
  | 'serif'
  | 'cornerRadius'
  | 'slant';

export interface ParamSpec {
  key: AdjustableParamKey;
  min: number;
  max: number;
  step: number;
  initial: number;
  decimals: number;
  unit?: string;
}

/** Exact UI parameter limits and initial values from the Font Studio design spec. */
export const PARAM_SPECS: readonly ParamSpec[] = [
  { key: 'verticalStem', min: 40, max: 150, step: 1, initial: 92, decimals: 0 },
  { key: 'horizontalStem', min: 30, max: 95, step: 1, initial: 54, decimals: 0 },
  { key: 'contrast', min: 0, max: 0.95, step: 0.01, initial: 0.28, decimals: 2 },
  { key: 'serif', min: 0, max: 90, step: 1, initial: 0, decimals: 0 },
  { key: 'cornerRadius', min: 0, max: 80, step: 1, initial: 0, decimals: 0 },
  { key: 'slant', min: -15, max: 25, step: 1, initial: 0, decimals: 0, unit: '°' },
];

export const INITIAL_PARAMS: DesignParams = {
  verticalStem: 92,
  horizontalStem: 54,
  contrast: 0.28,
  serif: 0,
  cornerRadius: 0,
  slant: 0,
  overshoot: 14,
};

export const DEFAULT_PROOF_TEXT = 'Orilla del mar';
export const SECONDARY_PROOF_TEXT = 'Pingüinos, corazón y 24 ñandúes';

export function clampParamValue(key: AdjustableParamKey, raw: number): number {
  const spec = PARAM_SPECS.find((s) => s.key === key);
  if (!spec || !Number.isFinite(raw)) return spec?.initial ?? 0;
  const clamped = Math.min(spec.max, Math.max(spec.min, raw));
  if (spec.decimals === 0) return Math.round(clamped);
  const factor = 10 ** spec.decimals;
  return Math.round(clamped * factor) / factor;
}

export const MAX_FAMILY_NAME_LENGTH = 64;
export const MAX_AUTHOR_LENGTH = 128;
export const MAX_PROOF_TEXT_LENGTH = 500;

export function sanitizeFamilyName(raw: string): string {
  const cleaned = raw
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^A-Za-z0-9 ]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, MAX_FAMILY_NAME_LENGTH);
  return cleaned.length > 0 ? cleaned : 'Orilla Uno';
}

export function slugifyFontName(family: string): string {
  const stem = family
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return stem || 'font';
}

export function createDocumentId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `font-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
}

/**
 * Return `desired` if unused among `existingNames`, otherwise append " 2", " 3", …
 * while staying within `MAX_FAMILY_NAME_LENGTH`.
 */
export function makeUniqueFamilyName(
  desired: string,
  existingNames: readonly string[]
): string {
  const base = sanitizeFamilyName(desired);
  const taken = new Set(existingNames.map((n) => n.trim().toLowerCase()));
  if (!taken.has(base.toLowerCase())) return base;
  for (let n = 2; n < 10000; n++) {
    const suffix = ` ${n}`;
    const candidate = `${base.slice(0, MAX_FAMILY_NAME_LENGTH - suffix.length).trimEnd()}${suffix}`;
    if (!taken.has(candidate.toLowerCase())) return candidate;
  }
  return base;
}

export interface CreateStudioDocumentOptions {
  id?: string;
  family?: string;
  author?: string;
  charset?: 'spanish' | 'latin';
  params?: Partial<DesignParams>;
  proofText?: string;
}

export function createStudioDocument(options: CreateStudioDocumentOptions = {}): StudioDocument {
  const family = sanitizeFamilyName(options.family ?? 'Orilla Uno');
  const charset = options.charset ?? 'spanish';
  const author = options.author ?? '';
  const project = createFontProject({
    familyName: family,
    styleName: 'Regular',
    weight: 400,
    charset,
    author: author.trim() || 'Unknown Author',
    params: { ...INITIAL_PARAMS, ...options.params },
  });

  return {
    schemaVersion: 1,
    id: options.id ?? createDocumentId(),
    family,
    author: author.slice(0, MAX_AUTHOR_LENGTH),
    license: null,
    charset,
    weights: { 400: project },
    proofText: (options.proofText ?? DEFAULT_PROOF_TEXT).slice(0, MAX_PROOF_TEXT_LENGTH),
    updatedAt: Date.now(),
  };
}

export function createBoldProjectFromRegular(regular: FontProject): FontProject {
  return createFontProject({
    familyName: regular.familyName,
    styleName: 'Bold',
    weight: 700,
    italic: regular.italic,
    charset: regular.charset === 'latin' ? 'latin' : 'spanish',
    author: regular.author,
    ...(regular.license ? { license: regular.license } : {}),
    metrics: regular.metrics,
    params: boldParams(regular.params),
  });
}

/**
 * Extract the glyph name referenced by an engine error message, if any.
 */
export function extractFailingGlyph(error: unknown): string | null {
  const msg = error instanceof Error ? error.message : String(error ?? '');
  const quoted = /glyph\s+"([^"]+)"/i.exec(msg);
  if (quoted?.[1]) return quoted[1];
  const schemaPath = /glyphs\.([A-Za-z0-9._-]+)/.exec(msg);
  if (schemaPath?.[1]) return schemaPath[1];
  const bracketed = /\bglyph\s+([A-Za-z0-9._-]+)/i.exec(msg);
  if (bracketed?.[1]) return bracketed[1];
  return null;
}

export interface GlyphGroup {
  id: 'uppercase' | 'lowercase' | 'figures' | 'symbols';
  glyphNames: string[];
}

const SPANISH_UPPER = [
  'A', 'B', 'C', 'D', 'E', 'F', 'G', 'H', 'I', 'J', 'K', 'L', 'M', 'N', 'Ntilde',
  'O', 'P', 'Q', 'R', 'S', 'T', 'U', 'V', 'W', 'X', 'Y', 'Z',
  'Aacute', 'Eacute', 'Iacute', 'Oacute', 'Uacute', 'Udieresis',
];

const SPANISH_LOWER = [
  'a', 'b', 'c', 'd', 'e', 'f', 'g', 'h', 'i', 'j', 'k', 'l', 'm', 'n', 'ntilde',
  'o', 'p', 'q', 'r', 's', 't', 'u', 'v', 'w', 'x', 'y', 'z',
  'aacute', 'eacute', 'iacute', 'oacute', 'uacute', 'udieresis',
];

const FIGURES = ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine'];

function isUpperLetter(cp: number): boolean {
  return (cp >= 0x41 && cp <= 0x5a) || (cp >= 0xc0 && cp <= 0xd6) || (cp >= 0xd8 && cp <= 0xde);
}

function isLowerLetter(cp: number): boolean {
  return (cp >= 0x61 && cp <= 0x7a) || (cp >= 0xdf && cp <= 0xf6) || (cp >= 0xf8 && cp <= 0xff);
}

/**
 * Group all encoded printable glyphs of a FontProject into display sections
 * matching the Font Studio mockups (Mayúsculas, Minúsculas, Cifras, Signos).
 */
export function groupProjectGlyphs(project: FontProject): GlyphGroup[] {
  const placed = new Set<string>();
  const upper: string[] = [];
  const lower: string[] = [];
  const figures: string[] = [];
  const symbols: string[] = [];

  const takeIfPresent = (list: string[], target: string[]) => {
    for (const name of list) {
      // A font of capitals only keeps its small letters without a character to type them.
      if (project.glyphs[name]?.codepoints.length && !placed.has(name)) {
        target.push(name);
        placed.add(name);
      }
    }
  };

  takeIfPresent(SPANISH_UPPER, upper);
  takeIfPresent(SPANISH_LOWER, lower);
  takeIfPresent(FIGURES, figures);

  const remaining = Object.values(project.glyphs)
    .filter(
      (g) =>
        !placed.has(g.name) &&
        g.codepoints.length > 0 &&
        g.name !== '.notdef' &&
        g.name !== 'space' &&
        g.name !== 'nbspace'
    )
    .sort((a, b) => a.codepoints[0] - b.codepoints[0]);

  for (const g of remaining) {
    const cp = g.codepoints[0];
    if (isUpperLetter(cp)) upper.push(g.name);
    else if (isLowerLetter(cp)) lower.push(g.name);
    else if (cp >= 0x30 && cp <= 0x39) figures.push(g.name);
    else symbols.push(g.name);
  }

  const groups: GlyphGroup[] = [
    { id: 'uppercase', glyphNames: upper },
    { id: 'lowercase', glyphNames: lower },
    { id: 'figures', glyphNames: figures },
    { id: 'symbols', glyphNames: symbols },
  ];
  return groups.filter((g) => g.glyphNames.length > 0);
}

/**
 * Glyphs nobody can type and no other glyph is built from, such as the small letters of a font of
 * capitals only: they are not on screen, so a warning about them would lead nowhere.
 */
export function unusedGlyphs(project: FontProject): Set<string> {
  const used = new Set<string>();
  const use = (name: string) => {
    if (used.has(name)) return;
    used.add(name);
    project.glyphs[name]?.components?.forEach((c) => use(c.glyph));
  };
  Object.values(project.glyphs)
    .filter((g) => g.codepoints.length > 0 || g.name === '.notdef')
    .forEach((g) => use(g.name));
  return new Set(Object.keys(project.glyphs).filter((name) => !used.has(name)));
}

const INTERNAL_GLYPH_CHARS: Record<string, string> = {
  dotlessi: 'ı',
  dotlessj: 'ȷ',
};

export function glyphDisplayChar(project: FontProject, glyphName: string): string {
  const g = project.glyphs[glyphName];
  if (g && g.codepoints.length > 0) {
    return String.fromCodePoint(g.codepoints[0]);
  }
  return INTERNAL_GLYPH_CHARS[glyphName] ?? glyphName;
}
