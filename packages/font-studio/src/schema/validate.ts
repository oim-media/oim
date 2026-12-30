/**
 * @license
 * Copyright (c) 2026 Xue Studios LLC
 * SPDX-License-Identifier: Apache-2.0
 */

import {
  FAMILY_NAME_PATTERN,
  SCHEMA_VERSION,
  UNITS_PER_EM,
  type Contour,
  type ContourCommand,
  type FontProject,
  type GlyphData,
} from './types.js';
import { assertNotFontPayload } from '../guardrails/font-sniff.js';

export interface SchemaIssue {
  path: string;
  message: string;
}

export interface SchemaValidationResult {
  valid: boolean;
  issues: SchemaIssue[];
}

function isObject(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

function isFiniteNumber(v: unknown): v is number {
  return typeof v === 'number' && Number.isFinite(v);
}

function validateContourCommand(cmd: unknown, path: string, issues: SchemaIssue[]): void {
  if (!isObject(cmd)) {
    issues.push({ path, message: 'Command must be an object' });
    return;
  }
  // Reject leaked editor IDs (e.g. from svg-studio global counters).
  if ('id' in cmd) {
    issues.push({ path, message: 'Contour command must not contain a transient "id" property' });
  }
  const t = cmd.type;
  if (t === 'M' || t === 'L') {
    if (!isFiniteNumber(cmd.x) || !isFiniteNumber(cmd.y)) {
      issues.push({ path, message: `${t} command requires finite x and y` });
    }
  } else if (t === 'C') {
    const keys: Array<keyof Extract<ContourCommand, { type: 'C' }>> = [
      'cp1x',
      'cp1y',
      'cp2x',
      'cp2y',
      'x',
      'y',
    ];
    for (const k of keys) {
      if (!isFiniteNumber(cmd[k])) {
        issues.push({ path: `${path}.${k}`, message: `C command requires finite ${k}` });
      }
    }
  } else if (t !== 'Z') {
    issues.push({ path, message: `Unsupported contour command type: ${String(t)}` });
  }
}

function validateContour(contour: unknown, path: string, issues: SchemaIssue[]): void {
  if (!isObject(contour) || !Array.isArray(contour.commands)) {
    issues.push({ path, message: 'Contour must have a commands array' });
    return;
  }
  for (let i = 0; i < contour.commands.length; i++) {
    validateContourCommand(contour.commands[i], `${path}.commands[${i}]`, issues);
  }
}

const MAX_COMPONENTS = 8;
const MAX_COMPONENT_DEPTH = 3;
/**
 * Overlap checks grow with the square of a glyph's size, so each glyph has its own limit.
 * The most ornate sample glyph has 53, and a full `latin` font about 3,000.
 */
const MAX_GLYPH_COMMANDS = 500;
const MAX_FONT_COMMANDS = 10_000;

function validateComponents(g: Record<string, unknown>, glyphs: Record<string, unknown>, path: string, issues: SchemaIssue[]): void {
  if (g.components !== undefined) {
    if (!Array.isArray(g.components) || g.components.length > MAX_COMPONENTS) {
      issues.push({ path: `${path}.components`, message: `components must be an array of at most ${MAX_COMPONENTS}` });
    } else {
      g.components.forEach((c: unknown, i) => {
        const valid =
          isObject(c) &&
          typeof c.glyph === 'string' &&
          Object.hasOwn(glyphs, c.glyph) &&
          ['dx', 'dy', 'scaleX', 'scaleY'].every((k) => c[k] === undefined || isFiniteNumber(c[k])) &&
          (c.anchor === undefined ||
            (isObject(c.anchor) && typeof c.anchor.base === 'string' && typeof c.anchor.mark === 'string'));
        if (!valid) {
          issues.push({ path: `${path}.components[${i}]`, message: 'component must reference an existing glyph with finite offsets and scales' });
        }
      });
    }
  }
  if (
    g.anchors !== undefined &&
    !(Array.isArray(g.anchors) && g.anchors.every((a) => isObject(a) && typeof a.name === 'string' && isFiniteNumber(a.x) && isFiniteNumber(a.y)))
  ) {
    issues.push({ path: `${path}.anchors`, message: 'anchors must have a name and finite x and y' });
  }
}

interface ExpandedSize { size: number; levels: number }

/**
 * Contours and commands a glyph has once its components are expanded (each reference counts too, so empty
 * ones are not free). Nesting past the limit, which includes any cycle, is Infinity.
 */
function expandedSize(glyphs: Record<string, unknown>, name: string, memo: Map<string, ExpandedSize>, depth = 0): ExpandedSize {
  if (depth > MAX_COMPONENT_DEPTH) return { size: Infinity, levels: 0 };
  const known = memo.get(name);
  if (known) return known;
  const g = glyphs[name] as GlyphData;
  const result: ExpandedSize = { size: g.contours.reduce((n, c) => n + 1 + c.commands.length, 0), levels: 0 };
  for (const c of g.components ?? []) {
    const child = expandedSize(glyphs, c.glyph, memo, depth + 1);
    result.size += 1 + child.size;
    result.levels = Math.max(result.levels, child.levels + 1);
  }
  if (result.levels > MAX_COMPONENT_DEPTH) result.size = Infinity;
  memo.set(name, result);
  return result;
}

export function validateProjectSchema(input: unknown): SchemaValidationResult {
  const issues: SchemaIssue[] = [];
  if (!isObject(input)) {
    return { valid: false, issues: [{ path: '$', message: 'Project must be an object' }] };
  }

  if (input.schemaVersion !== SCHEMA_VERSION) {
    issues.push({
      path: 'schemaVersion',
      message: `Expected schemaVersion ${SCHEMA_VERSION}, got ${String(input.schemaVersion)}`,
    });
  }

  if (typeof input.familyName !== 'string' || !FAMILY_NAME_PATTERN.test(input.familyName)) {
    issues.push({
      path: 'familyName',
      message: 'familyName must match ^[A-Za-z0-9 ]{1,64}$',
    });
  }

  if (typeof input.styleName !== 'string' || input.styleName.trim().length === 0 || input.styleName.length > 64) {
    issues.push({ path: 'styleName', message: 'styleName must be a non-empty string up to 64 chars' });
  }

  if (input.weight !== 400 && input.weight !== 700) {
    issues.push({ path: 'weight', message: 'weight must be 400 or 700' });
  }

  if (typeof input.italic !== 'boolean') {
    issues.push({ path: 'italic', message: 'italic must be a boolean' });
  }

  if (input.charset !== 'basic' && input.charset !== 'spanish' && input.charset !== 'latin') {
    issues.push({ path: 'charset', message: 'charset must be "basic", "spanish", or "latin"' });
  }

  if (!isObject(input.metrics)) {
    issues.push({ path: 'metrics', message: 'metrics must be an object' });
  } else {
    const m = input.metrics;
    if (m.unitsPerEm !== UNITS_PER_EM) {
      issues.push({ path: 'metrics.unitsPerEm', message: `unitsPerEm must be ${UNITS_PER_EM}` });
    }
    for (const key of ['ascender', 'descender', 'capHeight', 'xHeight', 'lineGap']) {
      if (!isFiniteNumber(m[key])) {
        issues.push({ path: `metrics.${key}`, message: `metrics.${key} must be a finite number` });
      }
    }
    if (isFiniteNumber(m.ascender) && m.ascender <= 0) {
      issues.push({ path: 'metrics.ascender', message: 'ascender must be positive' });
    }
    if (isFiniteNumber(m.descender) && m.descender >= 0) {
      issues.push({ path: 'metrics.descender', message: 'descender must be negative' });
    }
    if (isFiniteNumber(m.capHeight) && isFiniteNumber(m.xHeight) && m.xHeight >= m.capHeight) {
      issues.push({ path: 'metrics.xHeight', message: 'xHeight must be less than capHeight' });
    }
  }

  if (!isObject(input.params)) {
    issues.push({ path: 'params', message: 'params must be an object' });
  } else {
    const p = input.params;
    const checks: Array<[string, number, number]> = [
      ['verticalStem', 16, 280],
      ['horizontalStem', 10, 280],
      ['contrast', 0, 0.95],
      ['serif', 0, 120],
      ['cornerRadius', 0, 80],
      ['slant', -15, 25],
      ['overshoot', 0, 45],
    ];
    for (const [k, min, max] of checks) {
      const val = p[k];
      if (!isFiniteNumber(val) || val < min || val > max) {
        issues.push({ path: `params.${k}`, message: `params.${k} must be between ${min} and ${max}` });
      }
    }
  }

  if (!isObject(input.glyphs)) {
    issues.push({ path: 'glyphs', message: 'glyphs must be a record' });
  } else {
    const glyphs = input.glyphs;
    const issuesBefore = issues.length;
    for (const [key, g] of Object.entries(glyphs)) {
      const gp = `glyphs.${key}`;
      if (!isObject(g)) {
        issues.push({ path: gp, message: 'Glyph entry must be an object' });
        continue;
      }
      if (g.name !== key) {
        issues.push({ path: `${gp}.name`, message: `Glyph name "${String(g.name)}" must match key "${key}"` });
      }
      if (!Array.isArray(g.codepoints) || !g.codepoints.every((c) => Number.isInteger(c) && c >= 0 && c <= 0x10ffff)) {
        issues.push({ path: `${gp}.codepoints`, message: 'codepoints must be an array of valid Unicode integers' });
      }
      if (!Array.isArray(g.contours)) {
        issues.push({ path: `${gp}.contours`, message: 'contours must be an array' });
      } else {
        for (let i = 0; i < g.contours.length; i++) {
          validateContour(g.contours[i] as Contour, `${gp}.contours[${i}]`, issues);
        }
      }
      for (const nk of ['advanceWidth', 'leftSideBearing', 'rightSideBearing']) {
        if (!isFiniteNumber(g[nk])) {
          issues.push({ path: `${gp}.${nk}`, message: `${nk} must be a finite number` });
        }
      }
      if (typeof g.handEdited !== 'boolean') {
        issues.push({ path: `${gp}.handEdited`, message: 'handEdited must be a boolean' });
      }
      validateComponents(g, glyphs, gp, issues);
    }
    if (issues.length === issuesBefore) {
      const memo = new Map<string, ExpandedSize>();
      let total = 0;
      for (const name of Object.keys(glyphs)) {
        const { size } = expandedSize(glyphs, name, memo);
        total += size;
        if (size === Infinity) {
          issues.push({ path: `glyphs.${name}.components`, message: `components may nest at most ${MAX_COMPONENT_DEPTH} levels` });
        } else if (size > MAX_GLYPH_COMMANDS) {
          issues.push({ path: `glyphs.${name}`, message: `glyph expands to ${size} commands, more than ${MAX_GLYPH_COMMANDS}` });
        }
      }
      if (Number.isFinite(total) && total > MAX_FONT_COMMANDS) {
        issues.push({ path: 'glyphs', message: `font expands to ${total} commands, more than ${MAX_FONT_COMMANDS}` });
      }
    }
  }

  if (input.joined !== undefined) {
    const known = isObject(input.glyphs) ? input.glyphs : {};
    if (!Array.isArray(input.joined) || !input.joined.every((n) => typeof n === 'string' && Object.hasOwn(known, n))) {
      issues.push({ path: 'joined', message: 'joined must list existing glyph names' });
    }
  }

  if (!isObject(input.kerning)) {
    issues.push({ path: 'kerning', message: 'kerning must be an object' });
  } else {
    const k = input.kerning;
    const glyphTable = isObject(input.glyphs) ? input.glyphs : null;
    const hasGlyph = (name: unknown): name is string =>
      typeof name === 'string' &&
      name.length > 0 &&
      (glyphTable === null || Object.prototype.hasOwnProperty.call(glyphTable, name));

    if (!Array.isArray(k.pairs)) {
      issues.push({ path: 'kerning.pairs', message: 'kerning.pairs must be an array' });
    } else {
      for (let i = 0; i < k.pairs.length; i++) {
        const p = k.pairs[i];
        const pp = `kerning.pairs[${i}]`;
        if (!isObject(p)) {
          issues.push({ path: pp, message: 'kerning pair must be an object' });
          continue;
        }
        if (!hasGlyph(p.left)) {
          issues.push({ path: `${pp}.left`, message: `kerning pair left glyph "${String(p.left)}" does not exist` });
        }
        if (!hasGlyph(p.right)) {
          issues.push({ path: `${pp}.right`, message: `kerning pair right glyph "${String(p.right)}" does not exist` });
        }
        if (!isFiniteNumber(p.value)) {
          issues.push({ path: `${pp}.value`, message: 'kerning pair value must be a finite number' });
        }
        if (p.manual !== undefined && typeof p.manual !== 'boolean') {
          issues.push({ path: `${pp}.manual`, message: 'kerning pair manual flag must be a boolean' });
        }
      }
    }

    const leftClassNames = new Set<string>();
    const rightClassNames = new Set<string>();
    const validateClasses = (field: 'leftClasses' | 'rightClasses', targetSet: Set<string>) => {
      const list = k[field];
      if (!Array.isArray(list)) {
        issues.push({ path: `kerning.${field}`, message: `kerning.${field} must be an array` });
        return;
      }
      for (let i = 0; i < list.length; i++) {
        const cls = list[i];
        const cp = `kerning.${field}[${i}]`;
        if (!isObject(cls)) {
          issues.push({ path: cp, message: 'kerning class must be an object' });
          continue;
        }
        if (typeof cls.name !== 'string' || cls.name.trim().length === 0) {
          issues.push({ path: `${cp}.name`, message: 'kerning class name must be a non-empty string' });
        } else {
          targetSet.add(cls.name);
        }
        if (!Array.isArray(cls.members)) {
          issues.push({ path: `${cp}.members`, message: 'kerning class members must be an array' });
        } else {
          for (let j = 0; j < cls.members.length; j++) {
            if (!hasGlyph(cls.members[j])) {
              issues.push({
                path: `${cp}.members[${j}]`,
                message: `kerning class member "${String(cls.members[j])}" does not exist`,
              });
            }
          }
        }
      }
    };

    validateClasses('leftClasses', leftClassNames);
    validateClasses('rightClasses', rightClassNames);

    if (!Array.isArray(k.classPairs)) {
      issues.push({ path: 'kerning.classPairs', message: 'kerning.classPairs must be an array' });
    } else {
      for (let i = 0; i < k.classPairs.length; i++) {
        const cp = k.classPairs[i];
        const pathPrefix = `kerning.classPairs[${i}]`;
        if (!isObject(cp)) {
          issues.push({ path: pathPrefix, message: 'kerning classPair must be an object' });
          continue;
        }
        if (typeof cp.leftClass !== 'string' || !leftClassNames.has(cp.leftClass)) {
          issues.push({
            path: `${pathPrefix}.leftClass`,
            message: `kerning classPair leftClass "${String(cp.leftClass)}" does not exist`,
          });
        }
        if (typeof cp.rightClass !== 'string' || !rightClassNames.has(cp.rightClass)) {
          issues.push({
            path: `${pathPrefix}.rightClass`,
            message: `kerning classPair rightClass "${String(cp.rightClass)}" does not exist`,
          });
        }
        if (!isFiniteNumber(cp.value)) {
          issues.push({ path: `${pathPrefix}.value`, message: 'kerning classPair value must be a finite number' });
        }
      }
    }
  }

  if (typeof input.author !== 'string' || input.author.trim().length === 0) {
    issues.push({ path: 'author', message: 'author must be a non-empty string' });
  }

  if (input.license !== undefined) {
    if (!isObject(input.license)) {
      issues.push({ path: 'license', message: 'license must be an object when present' });
    } else if (
      input.license.type !== undefined &&
      input.license.type !== 'private' &&
      input.license.type !== 'OFL-1.1' &&
      input.license.type !== 'CC0-1.0'
    ) {
      issues.push({ path: 'license.type', message: 'license.type must be "private", "OFL-1.1", or "CC0-1.0"' });
    }
  }

  if (!Array.isArray(input.history)) {
    issues.push({ path: 'history', message: 'history must be an array' });
  }

  return { valid: issues.length === 0, issues };
}

export function assertValidProject(input: unknown): asserts input is FontProject {
  const res = validateProjectSchema(input);
  if (!res.valid) {
    const summary = res.issues.map((i) => `${i.path}: ${i.message}`).join('; ');
    throw new Error(`Invalid FontProject schema: ${summary}`);
  }
}

/**
 * Safely parse an external JSON string or UTF-8 byte buffer into a validated `FontProject`.
 * Sniffs raw bytes/text first so renamed or embedded font binaries are rejected before parsing.
 */
export function parseFontProjectJson(raw: string | Uint8Array): FontProject {
  assertNotFontPayload(raw, 'font project JSON');
  const text = typeof raw === 'string' ? raw : new TextDecoder('utf-8', { fatal: true }).decode(raw);
  const parsed: unknown = JSON.parse(text);
  assertValidProject(parsed);
  return parsed;
}
