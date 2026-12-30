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

  it('accepts only existing glyphs as joined', () => {
    expect(validateProjectSchema({ ...makeValidProject(), joined: ['.notdef'] }).valid).toBe(true);
    for (const joined of [['missing'], '.notdef', [1]]) {
      expect(validateProjectSchema({ ...makeValidProject(), joined }).issues.map((i) => i.path)).toEqual(['joined']);
    }
  });

  it('validates every kerning pair, class, and classPair entry for existing glyph names and finite values', () => {
    const withPairs = makeValidProject();
    withPairs.kerning.pairs.push({ left: '.notdef', right: '.notdef', value: -20, manual: true });
    withPairs.kerning.leftClasses.push({ name: 'L_A', members: ['.notdef'] });
    withPairs.kerning.rightClasses.push({ name: 'R_V', members: ['.notdef'] });
    withPairs.kerning.classPairs.push({ leftClass: 'L_A', rightClass: 'R_V', value: -35 });
    expect(validateProjectSchema(withPairs)).toEqual({ valid: true, issues: [] });

    // Unknown glyph in pair left (isolated)
    const badPairLeft = makeValidProject();
    badPairLeft.kerning.pairs.push({ left: 'MissingLeft', right: '.notdef', value: -10 });
    const rLeft = validateProjectSchema(badPairLeft);
    expect(rLeft.valid).toBe(false);
    expect(rLeft.issues.map((i) => i.path)).toEqual(['kerning.pairs[0].left']);

    // Unknown glyph in pair right (isolated)
    const badPairRight = makeValidProject();
    badPairRight.kerning.pairs.push({ left: '.notdef', right: 'MissingRight', value: -10 });
    const rRight = validateProjectSchema(badPairRight);
    expect(rRight.valid).toBe(false);
    expect(rRight.issues.map((i) => i.path)).toEqual(['kerning.pairs[0].right']);

    // Prototype property name rejected as nonexistent glyph
    const protoGlyph = makeValidProject();
    protoGlyph.kerning.pairs.push({ left: 'constructor', right: '.notdef', value: -10 });
    expect(validateProjectSchema(protoGlyph).valid).toBe(false);

    // Non-finite pair value (isolated)
    const badPairVal = makeValidProject();
    badPairVal.kerning.pairs.push({ left: '.notdef', right: '.notdef', value: Number.NaN });
    const rVal = validateProjectSchema(badPairVal);
    expect(rVal.valid).toBe(false);
    expect(rVal.issues.map((i) => i.path)).toEqual(['kerning.pairs[0].value']);

    // Non-boolean manual flag (isolated)
    const badManual = makeValidProject();
    (badManual.kerning.pairs as unknown[]).push({ left: '.notdef', right: '.notdef', value: -5, manual: 'yes' });
    const rManual = validateProjectSchema(badManual);
    expect(rManual.valid).toBe(false);
    expect(rManual.issues.map((i) => i.path)).toEqual(['kerning.pairs[0].manual']);

    // Unknown glyph inside leftClasses (isolated)
    const badLeftClass = makeValidProject();
    badLeftClass.kerning.leftClasses.push({ name: 'L_BAD', members: ['NoSuchGlyph'] });
    const rLCls = validateProjectSchema(badLeftClass);
    expect(rLCls.valid).toBe(false);
    expect(rLCls.issues.map((i) => i.path)).toEqual(['kerning.leftClasses[0].members[0]']);

    // Unknown glyph inside rightClasses (isolated)
    const badRightClass = makeValidProject();
    badRightClass.kerning.rightClasses.push({ name: 'R_BAD', members: ['NoSuchGlyph'] });
    const rRCls = validateProjectSchema(badRightClass);
    expect(rRCls.valid).toBe(false);
    expect(rRCls.issues.map((i) => i.path)).toEqual(['kerning.rightClasses[0].members[0]']);

    // Unknown leftClass in classPairs (isolated)
    const badCpLeft = makeValidProject();
    badCpLeft.kerning.rightClasses.push({ name: 'R_OK', members: ['.notdef'] });
    badCpLeft.kerning.classPairs.push({ leftClass: 'L_MISSING', rightClass: 'R_OK', value: -10 });
    const rCpLeft = validateProjectSchema(badCpLeft);
    expect(rCpLeft.valid).toBe(false);
    expect(rCpLeft.issues.map((i) => i.path)).toEqual(['kerning.classPairs[0].leftClass']);

    // Unknown rightClass in classPairs (isolated)
    const badCpRight = makeValidProject();
    badCpRight.kerning.leftClasses.push({ name: 'L_OK', members: ['.notdef'] });
    badCpRight.kerning.classPairs.push({ leftClass: 'L_OK', rightClass: 'R_MISSING', value: -10 });
    const rCpRight = validateProjectSchema(badCpRight);
    expect(rCpRight.valid).toBe(false);
    expect(rCpRight.issues.map((i) => i.path)).toEqual(['kerning.classPairs[0].rightClass']);

    // Non-finite value in classPairs (isolated)
    const badCpVal = makeValidProject();
    badCpVal.kerning.leftClasses.push({ name: 'L_OK', members: ['.notdef'] });
    badCpVal.kerning.rightClasses.push({ name: 'R_OK', members: ['.notdef'] });
    badCpVal.kerning.classPairs.push({ leftClass: 'L_OK', rightClass: 'R_OK', value: Infinity });
    const rCpVal = validateProjectSchema(badCpVal);
    expect(rCpVal.valid).toBe(false);
    expect(rCpVal.issues.map((i) => i.path)).toEqual(['kerning.classPairs[0].value']);
  });
});
