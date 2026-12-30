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
import {
  MAX_AUTHOR_LENGTH,
  MAX_PROOF_TEXT_LENGTH,
  type StudioDocument,
} from './document';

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
  'schemaVersion', 'id', 'family', 'author', 'license', 'charset', 'weights', 'proofText', 'updatedAt',
]);
const ALLOWED_WEIGHT_KEYS = new Set(['400', '700']);
const ALLOWED_PROJECT_KEYS = new Set([
  'schemaVersion', 'familyName', 'styleName', 'weight', 'italic', 'charset',
  'metrics', 'params', 'glyphs', 'kerning', 'author', 'license', 'history', 'joined',
]);
const ALLOWED_METRICS_KEYS = new Set([
  'unitsPerEm', 'ascender', 'descender', 'capHeight', 'xHeight', 'lineGap',
]);
const ALLOWED_PARAM_KEYS = new Set([
  'verticalStem', 'horizontalStem', 'contrast', 'serif', 'cornerRadius', 'slant', 'overshoot',
]);
const ALLOWED_GLYPH_KEYS = new Set([
  'name', 'codepoints', 'contours', 'components', 'anchors',
  'advanceWidth', 'leftSideBearing', 'rightSideBearing', 'handEdited',
]);
const ALLOWED_CONTOUR_KEYS = new Set(['commands']);
const ALLOWED_CMD_Z_KEYS = new Set(['type']);
const ALLOWED_CMD_ML_KEYS = new Set(['type', 'x', 'y']);
const ALLOWED_CMD_C_KEYS = new Set(['type', 'cp1x', 'cp1y', 'cp2x', 'cp2y', 'x', 'y']);
const ALLOWED_COMPONENT_KEYS = new Set(['glyph', 'dx', 'dy', 'scaleX', 'scaleY', 'anchor']);
const ALLOWED_COMPONENT_ANCHOR_KEYS = new Set(['base', 'mark']);
const ALLOWED_ANCHOR_KEYS = new Set(['name', 'x', 'y']);
const ALLOWED_KERNING_KEYS = new Set(['pairs', 'leftClasses', 'rightClasses', 'classPairs']);
const ALLOWED_KERN_PAIR_KEYS = new Set(['left', 'right', 'value', 'manual']);
const ALLOWED_KERN_CLASS_KEYS = new Set(['name', 'members']);
const ALLOWED_KERN_CLASS_PAIR_KEYS = new Set(['leftClass', 'rightClass', 'value']);
const ALLOWED_LICENSE_INFO_KEYS = new Set(['type', 'reservedFontName']);
const ALLOWED_HISTORY_KEYS = new Set(['op', 'target', 'detail']);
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

function assertProjectNestedKeys(raw: Record<string, unknown>, prefix: string): void {
  if (isPlainObject(raw.metrics)) assertOnlyKeys(raw.metrics, ALLOWED_METRICS_KEYS, `${prefix}.metrics`);
  if (isPlainObject(raw.params)) assertOnlyKeys(raw.params, ALLOWED_PARAM_KEYS, `${prefix}.params`);
  if (raw.license !== undefined && isPlainObject(raw.license)) {
    assertOnlyKeys(raw.license, ALLOWED_LICENSE_INFO_KEYS, `${prefix}.license`);
  }

  if (isPlainObject(raw.glyphs)) {
    for (const [name, g] of Object.entries(raw.glyphs)) {
      if (!isPlainObject(g)) continue;
      const gp = `${prefix}.glyphs.${name}`;
      assertOnlyKeys(g, ALLOWED_GLYPH_KEYS, gp);
      if (Array.isArray(g.contours)) {
        for (let ci = 0; ci < g.contours.length; ci++) {
          const contour = g.contours[ci];
          if (!isPlainObject(contour)) continue;
          assertOnlyKeys(contour, ALLOWED_CONTOUR_KEYS, `${gp}.contours[${ci}]`);
          if (Array.isArray(contour.commands)) {
            for (let ki = 0; ki < contour.commands.length; ki++) {
              const cmd = contour.commands[ki];
              if (!isPlainObject(cmd)) continue;
              const allowed =
                cmd.type === 'Z'
                  ? ALLOWED_CMD_Z_KEYS
                  : cmd.type === 'M' || cmd.type === 'L'
                    ? ALLOWED_CMD_ML_KEYS
                    : cmd.type === 'C'
                      ? ALLOWED_CMD_C_KEYS
                      : null;
              if (allowed) assertOnlyKeys(cmd, allowed, `${gp}.contours[${ci}].commands[${ki}]`);
            }
          }
        }
      }
      if (Array.isArray(g.components)) {
        for (let i = 0; i < g.components.length; i++) {
          const comp = g.components[i];
          if (!isPlainObject(comp)) continue;
          assertOnlyKeys(comp, ALLOWED_COMPONENT_KEYS, `${gp}.components[${i}]`);
          if (comp.anchor !== undefined && isPlainObject(comp.anchor)) {
            assertOnlyKeys(comp.anchor, ALLOWED_COMPONENT_ANCHOR_KEYS, `${gp}.components[${i}].anchor`);
          }
        }
      }
      if (Array.isArray(g.anchors)) {
        for (let i = 0; i < g.anchors.length; i++) {
          const anchor = g.anchors[i];
          if (isPlainObject(anchor)) assertOnlyKeys(anchor, ALLOWED_ANCHOR_KEYS, `${gp}.anchors[${i}]`);
        }
      }
    }
  }

  if (isPlainObject(raw.kerning)) {
    const k = raw.kerning;
    assertOnlyKeys(k, ALLOWED_KERNING_KEYS, `${prefix}.kerning`);
    if (Array.isArray(k.pairs)) {
      for (let i = 0; i < k.pairs.length; i++) {
        if (isPlainObject(k.pairs[i])) assertOnlyKeys(k.pairs[i], ALLOWED_KERN_PAIR_KEYS, `${prefix}.kerning.pairs[${i}]`);
      }
    }
    for (const clsKey of ['leftClasses', 'rightClasses'] as const) {
      const list = k[clsKey];
      if (Array.isArray(list)) {
        for (let i = 0; i < list.length; i++) {
          if (isPlainObject(list[i])) assertOnlyKeys(list[i], ALLOWED_KERN_CLASS_KEYS, `${prefix}.kerning.${clsKey}[${i}]`);
        }
      }
    }
    if (Array.isArray(k.classPairs)) {
      for (let i = 0; i < k.classPairs.length; i++) {
        if (isPlainObject(k.classPairs[i])) {
          assertOnlyKeys(k.classPairs[i], ALLOWED_KERN_CLASS_PAIR_KEYS, `${prefix}.kerning.classPairs[${i}]`);
        }
      }
    }
  }

  if (Array.isArray(raw.history)) {
    for (let i = 0; i < raw.history.length; i++) {
      if (isPlainObject(raw.history[i])) {
        assertOnlyKeys(raw.history[i], ALLOWED_HISTORY_KEYS, `${prefix}.history[${i}]`);
      }
    }
  }
}

function validateWeightProject(raw: unknown, expectedWeight: 400 | 700): FontProject {
  if (!isPlainObject(raw)) {
    throw new ProjectFileError('invalid-schema', `weights.${expectedWeight} must be an object`);
  }
  const prefix = `weights.${expectedWeight}`;
  assertOnlyKeys(raw, ALLOWED_PROJECT_KEYS, prefix);
  assertProjectNestedKeys(raw, prefix);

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
 * Serialize a `StudioDocument` to clean JSON containing only known schema fields,
 * clamping strings to the exact parser limits so saved copies can always be reopened.
 */
export function serializeStudioDocument(doc: StudioDocument): string {
  const clean: StudioDocument = {
    schemaVersion: 1,
    id: doc.id,
    family: doc.family,
    author: doc.author.slice(0, MAX_AUTHOR_LENGTH),
    license: doc.license,
    charset: doc.charset,
    weights: {
      400: doc.weights[400],
      ...(doc.weights[700] ? { 700: doc.weights[700] } : {}),
    },
    proofText: doc.proofText.slice(0, MAX_PROOF_TEXT_LENGTH),
    updatedAt: doc.updatedAt,
  };
  return JSON.stringify(clean, null, 2);
}

/**
 * Strictly parse and validate an untrusted Font Studio project file.
 * Enforces the 5 MB ceiling, rejects imported font binaries, rejects unknown schema versions
 * and any unexpected extra fields at every nesting level, and validates every FontProject.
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
  if (typeof parsed.author !== 'string' || parsed.author.length > MAX_AUTHOR_LENGTH) {
    throw new ProjectFileError(
      'invalid-schema',
      `Document author must be a string up to ${MAX_AUTHOR_LENGTH} chars`
    );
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
  if (typeof parsed.proofText !== 'string' || parsed.proofText.length > MAX_PROOF_TEXT_LENGTH) {
    throw new ProjectFileError(
      'invalid-schema',
      `Document proofText must be a string up to ${MAX_PROOF_TEXT_LENGTH} chars`
    );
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
