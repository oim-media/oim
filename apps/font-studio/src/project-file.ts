/**
 * @license
 * Copyright (c) 2026 Xue Studios LLC
 * SPDX-License-Identifier: Apache-2.0
 */
import {
  FAMILY_NAME_PATTERN,
  assertNotFontPayload,
  validateProjectSchema,
  type FontProject,
  type LicenseChoice,
} from '@oim-media/font-studio';
import type { StudioDocument } from './document';

/** Hard 5 MB ceiling for opened Font Studio project files. */
export const MAX_PROJECT_FILE_BYTES = 5 * 1024 * 1024;

export type ProjectFileErrorCode =
  | 'too-large'
  | 'font-file'
  | 'malformed'
  | 'unsupported-version'
  | 'extra-fields'
  | 'invalid-schema';

export class ProjectFileError extends Error {
  readonly code: ProjectFileErrorCode;
  readonly detail?: string;

  constructor(code: ProjectFileErrorCode, message: string, detail?: string) {
    super(message);
    this.name = 'ProjectFileError';
    this.code = code;
    this.detail = detail;
  }
}

const ALLOWED_DOC_KEYS = new Set([
  'schemaVersion',
  'id',
  'family',
  'author',
  'license',
  'charset',
  'weights',
  'proofText',
  'updatedAt',
]);

const ALLOWED_WEIGHT_KEYS = new Set(['400', '700']);

const ALLOWED_PROJECT_KEYS = new Set([
  'schemaVersion',
  'familyName',
  'styleName',
  'weight',
  'italic',
  'charset',
  'metrics',
  'params',
  'glyphs',
  'kerning',
  'author',
  'license',
  'history',
]);

const ALLOWED_METRICS_KEYS = new Set([
  'unitsPerEm',
  'ascender',
  'descender',
  'capHeight',
  'xHeight',
  'lineGap',
]);

const ALLOWED_PARAM_KEYS = new Set([
  'verticalStem',
  'horizontalStem',
  'contrast',
  'serif',
  'cornerRadius',
  'slant',
  'overshoot',
]);

const ALLOWED_KERNING_KEYS = new Set([
  'pairs',
  'leftClasses',
  'rightClasses',
  'classPairs',
]);

const ALLOWED_LICENSE_INFO_KEYS = new Set(['type', 'reservedFontName']);

const ALLOWED_LICENSES = new Set<LicenseChoice>(['private', 'OFL-1.1', 'CC0-1.0']);

function isPlainObject(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

function assertOnlyKeys(obj: Record<string, unknown>, allowed: ReadonlySet<string>, scope: string): void {
  for (const key of Object.keys(obj)) {
    if (key === '__proto__' || key === 'constructor' || key === 'prototype' || !allowed.has(key)) {
      throw new ProjectFileError(
        'extra-fields',
        `Unexpected field "${key}" in ${scope}`,
        `${scope}.${key}`
      );
    }
  }
}

function validateWeightProject(raw: unknown, expectedWeight: 400 | 700): FontProject {
  if (!isPlainObject(raw)) {
    throw new ProjectFileError('invalid-schema', `weights.${expectedWeight} must be an object`);
  }
  assertOnlyKeys(raw, ALLOWED_PROJECT_KEYS, `weights.${expectedWeight}`);
  if (isPlainObject(raw.metrics)) {
    assertOnlyKeys(raw.metrics, ALLOWED_METRICS_KEYS, `weights.${expectedWeight}.metrics`);
  }
  if (isPlainObject(raw.params)) {
    assertOnlyKeys(raw.params, ALLOWED_PARAM_KEYS, `weights.${expectedWeight}.params`);
  }
  if (isPlainObject(raw.kerning)) {
    assertOnlyKeys(raw.kerning, ALLOWED_KERNING_KEYS, `weights.${expectedWeight}.kerning`);
  }
  if (raw.license !== undefined && isPlainObject(raw.license)) {
    assertOnlyKeys(raw.license, ALLOWED_LICENSE_INFO_KEYS, `weights.${expectedWeight}.license`);
  }
  const schema = validateProjectSchema(raw);
  if (!schema.valid) {
    const first = schema.issues[0];
    throw new ProjectFileError(
      'invalid-schema',
      `Invalid font project (${first.path}): ${first.message}`,
      first.path
    );
  }
  const proj = raw as unknown as FontProject;
  if (proj.weight !== expectedWeight) {
    throw new ProjectFileError(
      'invalid-schema',
      `weights.${expectedWeight} weight field must be ${expectedWeight}`
    );
  }
  return proj;
}

/**
 * Serialize a `StudioDocument` to clean JSON containing only known schema fields.
 */
export function serializeStudioDocument(doc: StudioDocument): string {
  const clean: StudioDocument = {
    schemaVersion: 1,
    id: doc.id,
    family: doc.family,
    author: doc.author,
    license: doc.license,
    charset: doc.charset,
    weights: {
      400: doc.weights[400],
      ...(doc.weights[700] ? { 700: doc.weights[700] } : {}),
    },
    proofText: doc.proofText,
    updatedAt: doc.updatedAt,
  };
  return JSON.stringify(clean, null, 2);
}

/**
 * Strictly parse and validate an untrusted Font Studio project file.
 * Enforces the 5 MB ceiling, rejects imported font binaries, rejects unknown schema versions
 * and any unexpected extra fields, and validates every embedded FontProject completely.
 */
export function parseStudioDocumentFile(raw: Uint8Array | string): StudioDocument {
  const byteLength =
    typeof raw === 'string' ? new TextEncoder().encode(raw).byteLength : raw.byteLength;
  if (byteLength > MAX_PROJECT_FILE_BYTES) {
    throw new ProjectFileError(
      'too-large',
      `Project file exceeds the 5 MB limit (${byteLength} bytes)`
    );
  }

  try {
    assertNotFontPayload(raw, 'Font Studio project file');
  } catch (err) {
    throw new ProjectFileError(
      'font-file',
      err instanceof Error ? err.message : 'Imported font files are not allowed'
    );
  }

  let text: string;
  try {
    text =
      typeof raw === 'string' ? raw : new TextDecoder('utf-8', { fatal: true }).decode(raw);
  } catch {
    throw new ProjectFileError('malformed', 'File is not valid UTF-8 text');
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    throw new ProjectFileError('malformed', 'File is not valid JSON');
  }

  if (!isPlainObject(parsed)) {
    throw new ProjectFileError('malformed', 'Project file root must be a JSON object');
  }

  if (parsed.schemaVersion !== 1) {
    throw new ProjectFileError(
      'unsupported-version',
      `Unsupported project schemaVersion: ${String(parsed.schemaVersion)}`
    );
  }

  assertOnlyKeys(parsed, ALLOWED_DOC_KEYS, 'document');

  if (typeof parsed.id !== 'string' || parsed.id.trim().length === 0 || parsed.id.length > 128) {
    throw new ProjectFileError('invalid-schema', 'Document id must be a non-empty string');
  }
  if (typeof parsed.family !== 'string' || !FAMILY_NAME_PATTERN.test(parsed.family)) {
    throw new ProjectFileError('invalid-schema', 'Document family name is invalid');
  }
  if (typeof parsed.author !== 'string' || parsed.author.length > 128) {
    throw new ProjectFileError('invalid-schema', 'Document author must be a string up to 128 chars');
  }
  if (
    parsed.license !== null &&
    (typeof parsed.license !== 'string' || !ALLOWED_LICENSES.has(parsed.license as LicenseChoice))
  ) {
    throw new ProjectFileError('invalid-schema', 'Document license choice is invalid');
  }
  if (parsed.charset !== 'spanish' && parsed.charset !== 'latin') {
    throw new ProjectFileError('invalid-schema', 'Document charset must be "spanish" or "latin"');
  }
  if (typeof parsed.proofText !== 'string' || parsed.proofText.length > 500) {
    throw new ProjectFileError('invalid-schema', 'Document proofText must be a string up to 500 chars');
  }
  if (typeof parsed.updatedAt !== 'number' || !Number.isFinite(parsed.updatedAt)) {
    throw new ProjectFileError('invalid-schema', 'Document updatedAt must be a finite number');
  }

  if (!isPlainObject(parsed.weights)) {
    throw new ProjectFileError('invalid-schema', 'Document weights must be an object');
  }
  assertOnlyKeys(parsed.weights, ALLOWED_WEIGHT_KEYS, 'weights');
  if (!Object.prototype.hasOwnProperty.call(parsed.weights, '400')) {
    throw new ProjectFileError('invalid-schema', 'Document weights must include 400 (Regular)');
  }

  const regular = validateWeightProject(parsed.weights['400'], 400);
  const bold =
    parsed.weights['700'] !== undefined
      ? validateWeightProject(parsed.weights['700'], 700)
      : undefined;

  return {
    schemaVersion: 1,
    id: parsed.id,
    family: parsed.family,
    author: parsed.author,
    license: parsed.license as LicenseChoice | null,
    charset: parsed.charset,
    weights: {
      400: regular,
      ...(bold ? { 700: bold } : {}),
    },
    proofText: parsed.proofText,
    updatedAt: parsed.updatedAt,
  };
}
