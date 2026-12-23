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
});
