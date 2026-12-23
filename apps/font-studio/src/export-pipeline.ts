/**
 * @license
 * Copyright (c) 2026 Xue Studios LLC
 * SPDX-License-Identifier: Apache-2.0
 */
import {
  FAMILY_NAME_PATTERN,
  JsonReferenceCatalog,
  checkFontSimilarity,
  checkProtectedFontName,
  exportFontBundle,
  validateFont,
  type FontProject,
  type LicenseChoice,
  type ReferenceCatalog,
} from '@oim-media/font-studio';
import { strToU8, zipSync } from 'fflate';
import { slugifyFontName, type WeightKey } from './document';

export interface ExportFamilyInput {
  family: string;
  author: string;
  license: LicenseChoice | null;
  regular: FontProject;
  bold?: FontProject;
}

export interface ExportFamilyOptions {
  /** Override reference catalog (defaults to lazy-loaded 98-font catalog). */
  catalog?: ReferenceCatalog;
  /** Override WOFF2 encoder (defaults to lazy-loaded `@oim-media/font-studio/woff2`). */
  woff2Encoder?: (otf: Uint8Array) => Promise<Uint8Array>;
}

export interface ExportReviewNotice {
  weight: WeightKey;
  matchedFont: string;
}

export type ExportFailureCode =
  | 'missing-license'
  | 'missing-author'
  | 'invalid-name'
  | 'protected-name'
  | 'validation-error'
  | 'similarity-blocked'
  | 'download-failed'
  | 'export-failed';

export interface ExportFamilySuccess {
  ok: true;
  zipBytes: Uint8Array;
  fileName: string;
  fileNames: string[];
  reviewMatches: ExportReviewNotice[];
  catalogSize: number;
}

export interface ExportFamilyFailure {
  ok: false;
  code: ExportFailureCode;
  message: string;
  failingGlyph?: string | null;
  matchedName?: string;
  weight?: WeightKey;
}

export type ExportFamilyResult = ExportFamilySuccess | ExportFamilyFailure;

/**
 * Cache an async loader only on success; rejected promises clear the cache immediately
 * so a transient network failure never permanently wedges export until reload.
 */
export function createRetryableLoader<T>(loader: () => Promise<T>): () => Promise<T> {
  let cached: Promise<T> | null = null;
  return () => {
    if (!cached) {
      cached = loader().catch((err) => {
        cached = null;
        throw err;
      });
    }
    return cached;
  };
}

let catalogLoaderImpl: () => Promise<ReferenceCatalog> = createRetryableLoader(() =>
  import('@oim-media/font-studio/reference-catalog.json').then((mod) =>
    JsonReferenceCatalog.fromJSON(mod.default ?? mod)
  )
);

let woff2LoaderImpl: () => Promise<(otf: Uint8Array) => Promise<Uint8Array>> = createRetryableLoader(
  () => import('@oim-media/font-studio/woff2').then((mod) => mod.encodeWoff2)
);

/** Test hook to replace the lazy loaders (always wrapped in retryable caching). */
export function setExportLoadersForTest(overrides?: {
  loadCatalog?: () => Promise<ReferenceCatalog>;
  loadWoff2?: () => Promise<(otf: Uint8Array) => Promise<Uint8Array>>;
}): void {
  catalogLoaderImpl = createRetryableLoader(
    overrides?.loadCatalog ??
      (() =>
        import('@oim-media/font-studio/reference-catalog.json').then((mod) =>
          JsonReferenceCatalog.fromJSON(mod.default ?? mod)
        ))
  );
  woff2LoaderImpl = createRetryableLoader(
    overrides?.loadWoff2 ??
      (() => import('@oim-media/font-studio/woff2').then((mod) => mod.encodeWoff2))
  );
}

export { slugifyFontName };

function findUnclosedGlyph(project: FontProject): string | null {
  for (const glyph of Object.values(project.glyphs)) {
    for (const contour of glyph.contours) {
      if (contour.commands.length === 0) continue;
      if (contour.commands[contour.commands.length - 1].type !== 'Z') {
        return glyph.name;
      }
    }
  }
  return null;
}

function prepareProjectForExport(
  project: FontProject,
  family: string,
  author: string,
  license: LicenseChoice
): FontProject {
  return {
    ...project,
    familyName: family,
    author,
    license: { type: license },
  };
}

/**
 * Full export pipeline (Screen 4):
 * 1. Enforce explicit license choice and OFL author requirement.
 * 2. Enforce family name syntax and protected typeface name guardrails.
 * 3. Reject unclosed or invalid glyphs, naming the failing glyph.
 * 4. Compare against the 98-font open-source ReferenceCatalog: block near-identical, report review matches.
 * 5. Build deterministic OTF, WOFF, WOFF2, one OFL.txt (if OFL-1.1), and provenance per weight inside a ZIP.
 */
export async function exportFamily(
  input: ExportFamilyInput,
  options: ExportFamilyOptions = {}
): Promise<ExportFamilyResult> {
  const { license } = input;
  if (license !== 'private' && license !== 'OFL-1.1' && license !== 'CC0-1.0') {
    return {
      ok: false,
      code: 'missing-license',
      message: 'An explicit license choice is required before exporting.',
    };
  }

  const trimmedAuthor = input.author.trim();
  if (license === 'OFL-1.1' && trimmedAuthor.length === 0) {
    return {
      ok: false,
      code: 'missing-author',
      message: 'SIL Open Font License 1.1 requires an author name.',
    };
  }

  const trimmedFamily = input.family.trim();
  if (!FAMILY_NAME_PATTERN.test(trimmedFamily)) {
    return {
      ok: false,
      code: 'invalid-name',
      message: 'Font name must use 1–64 ASCII letters, digits, or spaces.',
    };
  }

  const protectedCheck = checkProtectedFontName(trimmedFamily);
  if (protectedCheck.blocked) {
    return {
      ok: false,
      code: 'protected-name',
      matchedName: protectedCheck.matchedName,
      message: protectedCheck.reason ?? `Protected font name "${trimmedFamily}" is not allowed.`,
    };
  }

  const effectiveAuthor = trimmedAuthor || 'Unknown Author';
  const weights: Array<{ key: WeightKey; suffix: 'regular' | 'bold'; project: FontProject }> = [
    {
      key: 400,
      suffix: 'regular',
      project: prepareProjectForExport(input.regular, trimmedFamily, effectiveAuthor, license),
    },
  ];
  if (input.bold) {
    weights.push({
      key: 700,
      suffix: 'bold',
      project: prepareProjectForExport(input.bold, trimmedFamily, effectiveAuthor, license),
    });
  }

  // Step 2: Outline validation per weight (unclosed contours & structural errors)
  for (const w of weights) {
    const unclosed = findUnclosedGlyph(w.project);
    if (unclosed) {
      return {
        ok: false,
        code: 'validation-error',
        weight: w.key,
        failingGlyph: unclosed,
        message: `Glyph "${unclosed}" has an unclosed contour.`,
      };
    }
    const report = validateFont(w.project);
    if (!report.ok && report.errors.length > 0) {
      const first = report.errors[0];
      return {
        ok: false,
        code: 'validation-error',
        weight: w.key,
        failingGlyph: first.glyph ?? null,
        message: first.message,
      };
    }
  }

  // Step 3: Lazy-loaded similarity check against 98 free fonts
  let catalog: ReferenceCatalog;
  try {
    catalog = options.catalog ?? (await catalogLoaderImpl());
  } catch (err) {
    return {
      ok: false,
      code: 'download-failed',
      message: err instanceof Error ? err.message : 'Failed to download reference catalog',
    };
  }

  const reviewMatches: ExportReviewNotice[] = [];
  const simByWeight = new Map<WeightKey, ReturnType<typeof checkFontSimilarity>>();

  for (const w of weights) {
    const sim = checkFontSimilarity(w.project, catalog);
    simByWeight.set(w.key, sim);
    if (sim.report.status === 'near-identical') {
      const matchedName = sim.report.topMatch?.fontName ?? 'reference font';
      return {
        ok: false,
        code: 'similarity-blocked',
        weight: w.key,
        matchedName,
        message: sim.report.summary,
      };
    }
    if (sim.report.status === 'review' && sim.report.topMatch) {
      reviewMatches.push({
        weight: w.key,
        matchedFont: sim.report.topMatch.fontName,
      });
    }
  }

  // Step 4: Export OTF + WOFF + WOFF2 + single OFL.txt + per-weight provenance into ZIP
  let woff2Encoder: (otf: Uint8Array) => Promise<Uint8Array>;
  try {
    woff2Encoder = options.woff2Encoder ?? (await woff2LoaderImpl());
  } catch (err) {
    return {
      ok: false,
      code: 'download-failed',
      message: err instanceof Error ? err.message : 'Failed to download WOFF2 encoder',
    };
  }

  try {
    const stem = slugifyFontName(trimmedFamily);
    const zipEntries: Record<string, Uint8Array> = {};
    let sharedOflText: string | undefined;

    for (const w of weights) {
      const sim = simByWeight.get(w.key)!;
      const fileStem = `${stem}-${w.suffix}`;
      const bundle = await exportFontBundle(w.project, {
        license: { type: license },
        similarity: sim.provenance,
        woff2Encoder,
        fileStem,
      });

      zipEntries[`${fileStem}.otf`] = bundle.otf;
      zipEntries[`${fileStem}.woff`] = bundle.woff;
      if (bundle.woff2) {
        zipEntries[`${fileStem}.woff2`] = bundle.woff2;
      }
      zipEntries[`provenance-${w.suffix}.json`] = strToU8(bundle.provenanceJson);
      if (bundle.oflText && !sharedOflText) {
        sharedOflText = bundle.oflText;
      }
    }

    if (sharedOflText) {
      zipEntries['OFL.txt'] = strToU8(sharedOflText);
    }

    const zipBytes = zipSync(zipEntries, { level: 6 });
    return {
      ok: true,
      zipBytes,
      fileName: `${stem}.zip`,
      fileNames: Object.keys(zipEntries),
      reviewMatches,
      catalogSize: catalog.size,
    };
  } catch (err) {
    return {
      ok: false,
      code: 'export-failed',
      message: err instanceof Error ? err.message : String(err),
    };
  }
}
