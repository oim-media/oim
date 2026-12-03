/**
 * @license
 * Copyright (c) 2026 Xue Studios LLC
 * SPDX-License-Identifier: Apache-2.0
 */

import { describe, it, expect, beforeAll, afterAll, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { extractOIM } from '../../../core/src/binary.js';
import { verifyMetadataSignature, securityVerdict, isRefused } from './security.js';

const VECTORS_TAMPERED = join(__dirname, '..', '..', '..', 'spec', 'vectors-tampered');

interface TamperedManifest {
  cases: Array<{ file: string; expected: 'image_mismatch' | 'invalid_signature' }>;
  accepted: Array<{ file: string; expected: 'verified' | 'verified_authorless' | 'image_unsealed' }>;
}

const manifest: TamperedManifest = JSON.parse(
  readFileSync(join(VECTORS_TAMPERED, 'manifest.json'), 'utf8'),
);

describe('tampered 2.0 conformance vectors', { timeout: 15_000 }, () => {
  let fetchSpy: ReturnType<typeof vi.fn>;

  beforeAll(() => {
    fetchSpy = vi.fn().mockRejectedValue(new Error('offline'));
    vi.stubGlobal('fetch', fetchSpy);
  });

  afterAll(() => {
    vi.unstubAllGlobals();
  });

  it('ships at least 5 tampered fixtures and an accepted unknown-chunk boundary fixture', () => {
    expect(manifest.cases.length).toBeGreaterThanOrEqual(5);
    expect(manifest.accepted.length).toBeGreaterThanOrEqual(1);
  });

  it.each(manifest.cases)('refuses $file ($expected) with zero network calls', async ({ file, expected }) => {
    fetchSpy.mockClear();
    const bytes = readFileSync(join(VECTORS_TAMPERED, file));
    const { metadata, imageHash } = await extractOIM(new Blob([bytes], { type: 'image/png' }));
    const isSigValid = await verifyMetadataSignature(metadata);
    const verdict = securityVerdict({
      isSigned: Boolean(metadata?.signature && metadata?.key_version),
      isSigValid,
      metadata,
      imageHash,
    });
    expect(verdict).toBe(expected);
    expect(isRefused(verdict)).toBe(true);
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it.each(manifest.accepted)('accepts $file ($expected) with zero network calls', async ({ file, expected }) => {
    fetchSpy.mockClear();
    const bytes = readFileSync(join(VECTORS_TAMPERED, file));
    const { metadata, imageHash } = await extractOIM(new Blob([bytes], { type: 'image/png' }));
    const isSigValid = await verifyMetadataSignature(metadata);
    const verdict = securityVerdict({
      isSigned: Boolean(metadata?.signature && metadata?.key_version),
      isSigValid,
      metadata,
      imageHash,
    });
    expect(verdict).toBe(expected);
    expect(isRefused(verdict)).toBe(false);
    expect(fetchSpy).not.toHaveBeenCalled();
  });
});
