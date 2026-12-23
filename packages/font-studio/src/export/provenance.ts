/**
 * @license
 * Copyright (c) 2026 Xue Studios LLC
 * SPDX-License-Identifier: Apache-2.0
 */

import type { FontProject, HistoryEntry, LicenseChoice } from '../schema/types.js';
import { ENGINE_NAME, ENGINE_VERSION, type ResolvedLicense } from './license.js';
import { canonicalJson, sha256Hex } from './sha256.js';

export interface SimilarityProvenanceSummary {
  status: 'not-run' | 'not-enough-glyphs' | 'no-match' | 'review' | 'near-identical';
  catalogSize: number;
  summary: string;
  topMatch?: {
    fontName: string;
    comparableGlyphs: number;
    uniformIoU: number;
    anisotropicIoU: number;
    skeletonScore: number;
    structuralScore: number;
  };
}

export interface ProvenanceFileDigest {
  sha256: string;
  bytes: number;
}

/**
 * Sanitized provenance operation entry: strictly limited to operation name and optional
 * glyph/pair target identifier (free-text `detail` is stripped so PII can never leak).
 */
export interface ProvenanceOperation {
  op: string;
  glyph?: string;
}

/**
 * Deterministic provenance record written to `provenance.json`.
 * Contains ZERO personal data (no author PII, emails, hostnames, free-text details)
 * and ZERO dates/timestamps.
 */
export interface FontProvenance {
  schemaVersion: 1;
  engine: {
    name: string;
    version: string;
  };
  familyName: string;
  styleName: string;
  weight: 400 | 700;
  italic: boolean;
  charset: FontProject['charset'];
  license: {
    type: LicenseChoice;
    reservedFontName?: string;
  };
  projectSha256: string;
  operations: ProvenanceOperation[];
  files: Record<string, ProvenanceFileDigest>;
  similarity: SimilarityProvenanceSummary;
}

export interface BuildProvenanceInput {
  project: FontProject;
  license: ResolvedLicense;
  files: Record<string, Uint8Array | string>;
  similarity?: SimilarityProvenanceSummary;
}

/**
 * Compute deterministic SHA-256 of a FontProject (excluding personal metadata so
 * provenance stays free of PII while capturing every glyph, metric, param, and kerning rule).
 */
export function hashFontProject(project: FontProject): string {
  return sha256Hex(canonicalJson(project, false));
}

const SAFE_OP_RE = /^[a-z0-9_-]{1,40}$/;

function isExistingProjectTarget(rawTarget: string, project: FontProject): boolean {
  if (Object.prototype.hasOwnProperty.call(project.glyphs, rawTarget)) {
    return true;
  }
  const sep = rawTarget.indexOf(':');
  if (sep <= 0 || sep !== rawTarget.lastIndexOf(':') || sep === rawTarget.length - 1) {
    return false;
  }
  const left = rawTarget.slice(0, sep);
  const right = rawTarget.slice(sep + 1);
  if (
    Object.prototype.hasOwnProperty.call(project.glyphs, left) &&
    Object.prototype.hasOwnProperty.call(project.glyphs, right)
  ) {
    return true;
  }
  const hasLeftClass = project.kerning.leftClasses.some((c) => c.name === left);
  const hasRightClass = project.kerning.rightClasses.some((c) => c.name === right);
  return hasLeftClass && hasRightClass;
}

function sanitizeHistoryForProvenance(
  history: readonly HistoryEntry[],
  project: FontProject
): ProvenanceOperation[] {
  return history.map((entry) => {
    const op = SAFE_OP_RE.test(entry.op) ? entry.op : 'edit';
    const rawTarget = entry.target;
    if (rawTarget && isExistingProjectTarget(rawTarget, project)) {
      return { op, glyph: rawTarget };
    }
    return { op };
  });
}

/**
 * Build a deterministic, PII-free, timestamp-free `FontProvenance` object and its
 * canonical JSON string (`provenance.json`).
 */
export function buildProvenance(input: BuildProvenanceInput): {
  provenance: FontProvenance;
  json: string;
} {
  const { project, license, files, similarity } = input;
  const fileDigests: Record<string, ProvenanceFileDigest> = {};

  for (const name of Object.keys(files).sort()) {
    const content = files[name];
    const bytes = typeof content === 'string' ? new TextEncoder().encode(content) : content;
    fileDigests[name] = {
      sha256: sha256Hex(bytes),
      bytes: bytes.byteLength,
    };
  }

  const provenance: FontProvenance = {
    schemaVersion: 1,
    engine: {
      name: ENGINE_NAME,
      version: ENGINE_VERSION,
    },
    familyName: project.familyName,
    styleName: project.styleName,
    weight: project.weight,
    italic: project.italic,
    charset: project.charset,
    license: license.reservedFontName
      ? { type: license.type, reservedFontName: license.reservedFontName }
      : { type: license.type },
    projectSha256: hashFontProject(project),
    operations: sanitizeHistoryForProvenance(project.history, project),
    files: fileDigests,
    similarity: similarity ?? {
      status: 'not-run',
      catalogSize: 0,
      summary: 'Similarity check was not run before export (0 reference fonts checked).',
    },
  };

  return {
    provenance,
    json: canonicalJson(provenance, true),
  };
}
