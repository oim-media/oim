/**
 * @license
 * Copyright (c) 2026 Xue Studios LLC
 * SPDX-License-Identifier: Apache-2.0
 */

import { describe, it, expect } from 'vitest';
import { readdirSync, readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { createRequire } from 'node:module';
import { verifyBytes } from './verify.js';

// `oim verify` checked every file against the 1.x schema, so a valid signed
// 2.0 file (every file the editor writes) was reported as broken.
const SPEC_DIR = dirname(createRequire(import.meta.url).resolve('@oim-media/spec/package.json'));
const VECTORS_2 = join(SPEC_DIR, 'vectors-2');
const VECTORS_TAMPERED = join(SPEC_DIR, 'vectors-tampered');
const files = readdirSync(VECTORS_2).filter((f) => f.endsWith('.oim.png'));

interface TamperedManifest {
  cases: Array<{ file: string; expected: 'image_mismatch' | 'invalid_signature' }>;
  accepted: Array<{ file: string; expected: 'verified' | 'verified_authorless' | 'image_unsealed' }>;
}

const tampered: TamperedManifest = JSON.parse(
  readFileSync(join(VECTORS_TAMPERED, 'manifest.json'), 'utf8'),
);

describe('oim verify on 2.0 files', () => {
  it.each(files)('%s is valid', async (file) => {
    const { issues } = await verifyBytes(readFileSync(join(VECTORS_2, file)));
    expect(issues).toEqual([]);
  });
});

describe('oim verify on tampered 2.0 files', () => {
  it('ships at least 5 tampered fixtures and an accepted unknown-chunk boundary fixture', () => {
    expect(tampered.cases.length).toBeGreaterThanOrEqual(5);
    expect(tampered.accepted.length).toBeGreaterThanOrEqual(1);
  });

  it.each(tampered.cases)('refuses $file ($expected)', async ({ file, expected }) => {
    const { issues } = await verifyBytes(readFileSync(join(VECTORS_TAMPERED, file)));
    expect(issues.length).toBeGreaterThan(0);
    if (expected === 'image_mismatch') {
      expect(issues.some((i) => i.includes('Tampered pixels'))).toBe(true);
    } else {
      expect(issues.some((i) => i.includes('Invalid cryptographic signature'))).toBe(true);
    }
  });

  it.each(tampered.accepted)('accepts $file ($expected)', async ({ file }) => {
    const { issues } = await verifyBytes(readFileSync(join(VECTORS_TAMPERED, file)));
    expect(issues).toEqual([]);
  });
});
