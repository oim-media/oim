/**
 * @license
 * Copyright (c) 2026 Xue Studios LLC
 * SPDX-License-Identifier: Apache-2.0
 */

export interface ProtectedNameMatch {
  blocked: boolean;
  matchedName?: string;
  reason?: string;
}

/**
 * Extensible default list of well-known commercial, trademarked, and system typeface names.
 * Callers can append additional names via `extraProtected`.
 */
export const DEFAULT_PROTECTED_FONT_NAMES: readonly string[] = [
  'Helvetica',
  'Helvetica Neue',
  'Neue Haas Grotesk',
  'Futura',
  'Gotham',
  'Times',
  'Times New Roman',
  'Arial',
  'Calibri',
  'Cambria',
  'Proxima Nova',
  'Garamond',
  'Avant Garde',
  'Frutiger',
  'Univers',
  'Gill Sans',
  'Myriad',
  'Minion',
  'Akzidenz Grotesk',
  'Avenir',
  'Bodoni',
  'Didot',
  'Baskerville',
  'Caslon',
  'Century Gothic',
  'Clarendon',
  'Comic Sans',
  'Copperplate',
  'Courier New',
  'Eurostile',
  'Franklin Gothic',
  'Georgia',
  'Impact',
  'Interstate',
  'Lucida Grande',
  'Lucida Sans',
  'Optima',
  'Palatino',
  'Papyrus',
  'Rockwell',
  'Sabon',
  'Segoe UI',
  'Tahoma',
  'Trade Gothic',
  'Trajan',
  'Trebuchet',
  'Verdana',
  'San Francisco',
  'SF Pro',
  'Circular',
  'Apercu',
  'Calibre',
  'Graphik',
  'Brandon Grotesque',
  'Suisse Intl',
  'GT America',
  'DIN',
  'FF DIN',
  'FF Meta',
  'Bebas Neue',
  'Noto Sans',
  'Playfair Display',
  'Poppins',
  'Roboto',
  'Open Sans',
  'Montserrat',
  'Lato',
  'Inter',
];

const CONFUSABLE_MAP: Readonly<Record<string, string>> = {
  // Visual lookalikes (Latin / digits / symbols)
  '0': 'o',
  '1': 'i',
  'l': 'i',
  '|': 'i',
  '!': 'i',
  '3': 'e',
  '4': 'a',
  '5': 's',
  '7': 't',
  '8': 'b',
  '@': 'a',
  '$': 's',
  // Cyrillic confusables
  '\u0430': 'a',
  '\u0435': 'e',
  '\u043e': 'o',
  '\u0440': 'p',
  '\u0441': 'c',
  '\u0443': 'y',
  '\u0445': 'x',
  '\u0456': 'i',
  '\u0455': 's',
  '\u04bb': 'h',
  '\u043a': 'k',
  '\u043c': 'm',
  '\u0442': 't',
  '\u0432': 'b',
  // Greek confusables
  '\u03b1': 'a',
  '\u03b2': 'b',
  '\u03b5': 'e',
  '\u03b7': 'n',
  '\u03b9': 'i',
  '\u03ba': 'k',
  '\u03bd': 'v',
  '\u03bf': 'o',
  '\u03c1': 'p',
  '\u03c4': 't',
  '\u03c5': 'u',
  '\u03c7': 'x',
};

const MODIFIER_TOKENS = new Set([
  'ai',
  'pro',
  'std',
  'lt',
  'mt',
  'bt',
  'ff',
  'gt',
  'itc',
  'new',
  'neue',
  'next',
  'neo',
  'nova',
  'plus',
  'ultra',
  'super',
  'extra',
  'display',
  'text',
  'sans',
  'serif',
  'mono',
  'slab',
  'grotesk',
  'grotesque',
  'condensed',
  'extended',
  'narrow',
  'wide',
  'rounded',
  'bold',
  'regular',
  'italic',
  'light',
  'medium',
  'semibold',
  'heavy',
  'black',
  'thin',
  'book',
  'web',
  'studio',
  'font',
  'type',
  'typeface',
  'custom',
  'clone',
  'remake',
  'free',
  'open',
  'libre',
  'my',
  'x',
]);

// Single-word protected names that are also common everyday English words:
// block them standalone or with font modifiers ("Times", "Times Pro", "TimesX"),
// and in multi-word trademarks ("Times New Roman"), but do NOT block unrelated
// everyday phrases like "Times Square".
const COMMON_WORD_PROTECTED = new Set([
  'times',
  'impact',
  'georgia',
  'circular',
  'minion',
  'inter',
]);

// Known modifier suffixes/prefixes (already confusable-folded, sorted longest-first) that may be
// glued directly onto a protected name without spaces, e.g. "HelveticaPro", "ArialNova", "FuturaStudio".
const GLUED_MODIFIERS: readonly string[] = [
  'grotesque',
  'condensed',
  'semibold',
  'typeface',
  'extended',
  'dispiai', // confusable-folded "display" (l -> i)
  'display',
  'grotesk',
  'rounded',
  'reguiar', // "regular"
  'studio',
  'medium',
  'custom',
  'remake',
  'narrow',
  'itaiic', // "italic"
  'serif',
  'uitra', // "ultra"
  'super',
  'extra',
  'heavy',
  'biack', // "black"
  'iight', // "light"
  'cione', // "clone"
  'iibre', // "libre"
  'sans',
  'mono',
  'siab', // "slab"
  'nova',
  'neue',
  'next',
  'pius', // "plus"
  'text',
  'wide',
  'boid', // "bold"
  'thin',
  'book',
  'font',
  'type',
  'free',
  'open',
  'pro',
  'std',
  'new',
  'neo',
  'web',
  'ai',
  'x',
];

/**
 * Fold Unicode compatibility forms, diacritics, case, and visual homoglyphs
 * (such as `l` -> `i`, `0` -> `o`, `rn` -> `m`, Cyrillic/Greek lookalikes).
 */
export function normalizeConfusableText(input: string): string {
  const nfkd = input
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();

  let mapped = '';
  for (const ch of nfkd) {
    mapped += CONFUSABLE_MAP[ch] ?? ch;
  }
  return mapped.replace(/rn/g, 'm').replace(/vv/g, 'w');
}

const NORMALIZED_MODIFIERS = new Set(
  [...MODIFIER_TOKENS].map((t) => normalizeConfusableText(t))
);

function tokenizeNormalized(input: string): string[] {
  // Split camelCase boundaries (e.g. "GothamX" -> "Gotham X", "HelveticaPro" -> "Helvetica Pro")
  // before case-folding so glued modifiers and version tags become clean tokens.
  const camelSplit = input.replace(/([a-z0-9])([A-Z])/g, '$1 $2');
  return normalizeConfusableText(camelSplit)
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
    .split(/\s+/)
    .filter(Boolean);
}

function skeletonOf(tokens: readonly string[]): string {
  return tokens.join('').replace(/[^a-z]/g, '');
}

function stripModifiers(tokens: readonly string[]): string[] {
  const stripped = tokens.filter((t) => !NORMALIZED_MODIFIERS.has(t) && !/^\d+$/.test(t));
  return stripped.length > 0 ? stripped : [...tokens];
}

/**
 * Peel known modifier suffixes glued without spaces (e.g. "helveticapro" -> "helvetica",
 * "arialnova" -> "arial", "futurastudio" -> "futura"). Returns the candidate plus peeled forms.
 */
function peelGluedSuffixes(skeleton: string): string[] {
  const forms = new Set<string>([skeleton]);
  let cur = skeleton;
  for (let pass = 0; pass < 3; pass++) {
    let peeled = false;
    for (const suffix of GLUED_MODIFIERS) {
      if (cur.length - suffix.length >= 3 && cur.endsWith(suffix)) {
        cur = cur.slice(0, cur.length - suffix.length);
        forms.add(cur);
        peeled = true;
        break;
      }
    }
    if (!peeled) break;
  }
  return [...forms];
}

function levenshtein(a: string, b: string): number {
  const m = a.length;
  const n = b.length;
  if (m === 0) return n;
  if (n === 0) return m;
  let prev = new Array<number>(n + 1);
  let curr = new Array<number>(n + 1);
  for (let j = 0; j <= n; j++) prev[j] = j;
  for (let i = 1; i <= m; i++) {
    curr[0] = i;
    const ca = a.charCodeAt(i - 1);
    for (let j = 1; j <= n; j++) {
      const cost = ca === b.charCodeAt(j - 1) ? 0 : 1;
      curr[j] = Math.min(prev[j] + 1, curr[j - 1] + 1, prev[j - 1] + cost);
    }
    const tmp = prev;
    prev = curr;
    curr = tmp;
  }
  return prev[n];
}

/**
 * Short protected names (<= 7 letters) require exact equality after homoglyph folding and
 * suffix stripping so everyday words (Winter, Enter, Aria, Future, Futuro, Sabor, Jabon,
 * Optimal, Latino, Impacto, Robot) are never falsely blocked. Edit distance applies only
 * to longer names (>= 8 letters: budget 1 for 8..9 letters so Circulo != Circular, 2 for >= 10).
 */
function maxAllowedDistance(len: number): number {
  if (len <= 7) return 0;
  if (len <= 9) return 1;
  return 2;
}

/**
 * Check whether a candidate font family name collides with a protected typeface name
 * via exact match, space-separated or glued modifier suffixes ("HelveticaPro", "ArialNova",
 * "FuturaStudio", "Helvetica AI"), homoglyphs ("Helvetlca", "H31v3t1ca"), or close edits
 * on longer names (>= 8 letters).
 */
export function checkProtectedFontName(
  candidate: string,
  extraProtected: readonly string[] = []
): ProtectedNameMatch {
  const rawTokens = tokenizeNormalized(candidate);
  if (rawTokens.length === 0) {
    return { blocked: false };
  }
  const fullSkeleton = skeletonOf(rawTokens);
  const coreTokens = stripModifiers(rawTokens);
  const coreSkeleton = skeletonOf(coreTokens);

  const candidateForms = new Set<string>([
    ...peelGluedSuffixes(fullSkeleton),
    ...peelGluedSuffixes(coreSkeleton),
  ]);

  const list =
    extraProtected.length > 0
      ? [...DEFAULT_PROTECTED_FONT_NAMES, ...extraProtected]
      : DEFAULT_PROTECTED_FONT_NAMES;

  for (const protectedName of list) {
    const pTokens = tokenizeNormalized(protectedName);
    const pFull = skeletonOf(pTokens);
    const pCore = skeletonOf(stripModifiers(pTokens));
    if (pFull.length < 3) continue;

    // 1. Exact full, core, or glued-suffix-peeled confusable match
    for (const form of candidateForms) {
      if (form === pFull) {
        return {
          blocked: true,
          matchedName: protectedName,
          reason: `Name "${candidate}" matches protected typeface "${protectedName}"`,
        };
      }
    }

    // 2. Token-level match: e.g. "Helvetica AI", "My Gotham Pro", "Times New Roman Studio"
    // Skip bare single-token matching for everyday English words (e.g. "Times" in "Times Square")
    // when combined with non-modifier words; standalone/modifier variants are already caught in Step 1.
    if (pTokens.length === 1) {
      if (!COMMON_WORD_PROTECTED.has(pFull)) {
        for (const tok of rawTokens) {
          if (tok === pTokens[0] || peelGluedSuffixes(tok).includes(pFull)) {
            return {
              blocked: true,
              matchedName: protectedName,
              reason: `Name "${candidate}" incorporates protected typeface name "${protectedName}"`,
            };
          }
        }
      }
    } else if (rawTokens.length >= pTokens.length) {
      for (let i = 0; i <= rawTokens.length - pTokens.length; i++) {
        let allEq = true;
        for (let k = 0; k < pTokens.length; k++) {
          if (rawTokens[i + k] !== pTokens[k]) {
            allEq = false;
            break;
          }
        }
        if (allEq) {
          return {
            blocked: true,
            matchedName: protectedName,
            reason: `Name "${candidate}" incorporates protected typeface name "${protectedName}"`,
          };
        }
      }
    }

    // 3. Fuzzy edit-distance match ONLY for longer protected names (>= 8 letters)
    const budget = maxAllowedDistance(pFull.length);
    if (budget > 0) {
      for (const form of candidateForms) {
        if (
          form.length >= 6 &&
          Math.abs(form.length - pFull.length) <= budget &&
          levenshtein(form, pFull) <= budget
        ) {
          return {
            blocked: true,
            matchedName: protectedName,
            reason: `Name "${candidate}" is too close to protected typeface "${protectedName}"`,
          };
        }
      }
    }

    // 4. For multi-word names with a distinctive core (>= 6 chars, e.g. "Proxima Nova", "Playfair Display")
    if (pCore.length >= 6 && pCore !== pFull) {
      const coreBudget = maxAllowedDistance(pCore.length);
      for (const form of candidateForms) {
        if (
          form === pCore ||
          (coreBudget > 0 &&
            Math.abs(form.length - pCore.length) <= coreBudget &&
            levenshtein(form, pCore) <= coreBudget)
        ) {
          return {
            blocked: true,
            matchedName: protectedName,
            reason: `Name "${candidate}" matches protected typeface "${protectedName}"`,
          };
        }
      }
    }
  }

  return { blocked: false };
}

/**
 * Throw a clear error if the candidate font family name is blocked by the protected list.
 */
export function assertAllowedFontName(
  candidate: string,
  extraProtected: readonly string[] = []
): void {
  const match = checkProtectedFontName(candidate, extraProtected);
  if (match.blocked) {
    throw new Error(`${match.reason}. Choose an independent family name.`);
  }
}
