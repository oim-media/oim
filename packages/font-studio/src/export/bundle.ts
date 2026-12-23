/**
 * @license
 * Copyright (c) 2026 Xue Studios LLC
 * SPDX-License-Identifier: Apache-2.0
 */

import type { FontProject, LicenseInfo } from '../schema/types.js';
import { assertAllowedFontName } from '../guardrails/protected-names.js';
import { generateOflText, requireExportLicense, type ResolvedLicense } from './license.js';
import { exportOtf } from './otf.js';
import {
  buildProvenance,
  type FontProvenance,
  type SimilarityProvenanceSummary,
} from './provenance.js';
import { encodeWoff } from './woff.js';

export interface ExportBundleOptions {
  license?: LicenseInfo;
  /** Optional similarity report to record in `provenance.json`. */
  similarity?: SimilarityProvenanceSummary;
  /**
   * Optional WOFF2 encoder (pass `encodeWoff2` from `@oim-media/font-studio/woff2`
   * in browser/Node environments; omit in Cloudflare Workers).
   */
  woff2Encoder?: (otf: Uint8Array) => Promise<Uint8Array>;
  /** Optional additional protected font names to enforce during export. */
  extraProtectedNames?: readonly string[];
  /** Base filename stem (defaults to kebab-case familyName). */
  fileStem?: string;
}

export interface FontExportBundle {
  fileStem: string;
  license: ResolvedLicense;
  otf: Uint8Array;
  woff: Uint8Array;
  woff2?: Uint8Array;
  oflText?: string;
  provenance: FontProvenance;
  provenanceJson: string;
  files: Record<string, Uint8Array | string>;
}

function defaultFileStem(familyName: string): string {
  return familyName
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

/**
 * Export a complete deterministic font package (OTF, WOFF, optional WOFF2,
 * `OFL.txt` when `OFL-1.1`, and `provenance.json`).
 *
 * Enforces an explicit license choice (`private`, `OFL-1.1`, or `CC0-1.0`) and
 * refuses export when a similarity check returned `near-identical`.
 */
export async function exportFontBundle(
  project: FontProject,
  options: ExportBundleOptions = {}
): Promise<FontExportBundle> {
  assertAllowedFontName(project.familyName, options.extraProtectedNames);
  const license = requireExportLicense(project, options.license);

  if (options.similarity?.status === 'near-identical') {
    const matchName = options.similarity.topMatch?.fontName ?? 'reference font';
    throw new Error(
      `Export blocked: font is near-identical to "${matchName}". ${options.similarity.summary}`
    );
  }

  const fileStem = options.fileStem ?? defaultFileStem(project.familyName);
  const { otf } = exportOtf(project, {
    license,
    extraProtectedNames: options.extraProtectedNames,
  });
  const woff = encodeWoff(otf);
  const woff2 = options.woff2Encoder ? await options.woff2Encoder(otf) : undefined;
  const oflText =
    license.type === 'OFL-1.1'
      ? generateOflText(project.author, license.reservedFontName)
      : undefined;

  const artifactFiles: Record<string, Uint8Array | string> = {
    [`${fileStem}.otf`]: otf,
    [`${fileStem}.woff`]: woff,
  };
  if (woff2) {
    artifactFiles[`${fileStem}.woff2`] = woff2;
  }
  if (oflText) {
    artifactFiles['OFL.txt'] = oflText;
  }

  const { provenance, json: provenanceJson } = buildProvenance({
    project,
    license,
    files: artifactFiles,
    similarity: options.similarity,
  });

  const files: Record<string, Uint8Array | string> = {
    ...artifactFiles,
    'provenance.json': provenanceJson,
  };

  return {
    fileStem,
    license,
    otf,
    woff,
    woff2,
    oflText,
    provenance,
    provenanceJson,
    files,
  };
}
