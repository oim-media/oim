/**
 * @license
 * Copyright (c) 2026 Xue Studios LLC
 * SPDX-License-Identifier: Apache-2.0
 */

import { describe, expect, it } from 'vitest';
import { assertValidProject, validateProjectSchema } from './validate.js';
import type { FontProject } from './types.js';

function makeValidProject(): FontProject {
  return {
    schemaVersion: 1,
    familyName: 'Aldaba Display',
    styleName: 'Regular',
    weight: 400,
    italic: false,
    charset: 'spanish',
    metrics: {
      unitsPerEm: 1000,
      ascender: 820,
      descender: -220,
      capHeight: 720,
      xHeight: 520,
      lineGap: 120,
    },
    params: {
      verticalStem: 92,
      horizontalStem: 64,
      contrast: 0.3,
      serif: 28,
      cornerRadius: 4,
      slant: 0,
      overshoot: 14,
    },
    glyphs: {
      '.notdef': {
        name: '.notdef',
        codepoints: [],
        contours: [
          {
            commands: [
              { type: 'M', x: 50, y: 0 },
              { type: 'L', x: 450, y: 0 },
              { type: 'L', x: 450, y: 700 },
              { type: 'L', x: 50, y: 700 },
              { type: 'Z' },
            ],
          },
        ],
        advanceWidth: 500,
        leftSideBearing: 50,
        rightSideBearing: 50,
        handEdited: false,
      },
    },
    kerning: { pairs: [], leftClasses: [], rightClasses: [], classPairs: [] },
    author: 'Xue Studios LLC',
    history: [{ op: 'create' }],
  };
}

describe('validateProjectSchema', () => {
  it('accepts a valid schemaVersion 1 project', () => {
    const project = makeValidProject();
    expect(validateProjectSchema(project)).toEqual({ valid: true, issues: [] });
    expect(() => assertValidProject(project)).not.toThrow();
  });

  it('rejects invalid familyName characters or length', () => {
    const p1 = { ...makeValidProject(), familyName: 'Bad_Name!' };
    expect(validateProjectSchema(p1).valid).toBe(false);
    const p2 = { ...makeValidProject(), familyName: 'A'.repeat(65) };
    expect(validateProjectSchema(p2).valid).toBe(false);
    const p3 = { ...makeValidProject(), familyName: '' };
    expect(validateProjectSchema(p3).valid).toBe(false);
  });

  it('rejects weights other than 400 or 700 and unitsPerEm other than 1000', () => {
    const p1 = { ...makeValidProject(), weight: 500 };
    expect(validateProjectSchema(p1).valid).toBe(false);
    const p2 = {
      ...makeValidProject(),
      metrics: { ...makeValidProject().metrics, unitsPerEm: 2048 },
    };
    expect(validateProjectSchema(p2).valid).toBe(false);
  });

  it('rejects contour commands carrying transient editor id fields', () => {
    const p = makeValidProject();
    (p.glyphs['.notdef'].contours[0].commands[0] as Record<string, unknown>).id = 'n1';
    const res = validateProjectSchema(p);
    expect(res.valid).toBe(false);
    expect(res.issues.some((i) => i.message.includes('"id"'))).toBe(true);
  });

  it('validates every kerning pair, class, and classPair entry for existing glyph names and finite values', () => {
    const withPairs = makeValidProject();
    withPairs.kerning.pairs.push({ left: '.notdef', right: '.notdef', value: -20, manual: true });
    withPairs.kerning.leftClasses.push({ name: 'L_A', members: ['.notdef'] });
    withPairs.kerning.rightClasses.push({ name: 'R_V', members: ['.notdef'] });
    withPairs.kerning.classPairs.push({ leftClass: 'L_A', rightClass: 'R_V', value: -35 });
    expect(validateProjectSchema(withPairs)).toEqual({ valid: true, issues: [] });

    // Unknown glyph in pair
    const badPairGlyph = makeValidProject();
    badPairGlyph.kerning.pairs.push({ left: 'MissingGlyph', right: '.notdef', value: -10 });
    const r1 = validateProjectSchema(badPairGlyph);
    expect(r1.valid).toBe(false);
    expect(r1.issues.some((i) => i.path === 'kerning.pairs[0].left')).toBe(true);

    // Prototype property name rejected as nonexistent glyph
    const protoGlyph = makeValidProject();
    protoGlyph.kerning.pairs.push({ left: 'constructor', right: '.notdef', value: -10 });
    expect(validateProjectSchema(protoGlyph).valid).toBe(false);

    // Non-finite pair value
    const badPairVal = makeValidProject();
    badPairVal.kerning.pairs.push({ left: '.notdef', right: '.notdef', value: Number.NaN });
    const r2 = validateProjectSchema(badPairVal);
    expect(r2.valid).toBe(false);
    expect(r2.issues.some((i) => i.path === 'kerning.pairs[0].value')).toBe(true);

    // Unknown glyph inside kerning class
    const badClassMember = makeValidProject();
    badClassMember.kerning.leftClasses.push({ name: 'L_BAD', members: ['NoSuchGlyph'] });
    const r3 = validateProjectSchema(badClassMember);
    expect(r3.valid).toBe(false);
    expect(r3.issues.some((i) => i.path === 'kerning.leftClasses[0].members[0]')).toBe(true);

    // Unknown class reference or non-finite value in classPairs
    const badClassPair = makeValidProject();
    badClassPair.kerning.leftClasses.push({ name: 'L_OK', members: ['.notdef'] });
    badClassPair.kerning.classPairs.push({ leftClass: 'L_OK', rightClass: 'R_MISSING', value: Infinity });
    const r4 = validateProjectSchema(badClassPair);
    expect(r4.valid).toBe(false);
    expect(r4.issues.some((i) => i.path === 'kerning.classPairs[0].rightClass')).toBe(true);
    expect(r4.issues.some((i) => i.path === 'kerning.classPairs[0].value')).toBe(true);
  });
});
