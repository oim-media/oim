/**
 * @license
 * Copyright (c) 2026 Xue Studios LLC
 * SPDX-License-Identifier: Apache-2.0
 */

import { describe, it, expect, vi, afterEach } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { extractOIM } from '../../../core/src/binary.js';

const VECTORS_2 = path.resolve(__dirname, '..', '..', '..', 'spec', 'vectors-2');
const VECTORS_TAMPERED = path.resolve(__dirname, '..', '..', '..', 'spec', 'vectors-tampered');
const SRC_DIR = path.resolve(__dirname, '..');

function listSourceFiles(dir: string): string[] {
  const out: string[] = [];
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) out.push(...listSourceFiles(p));
    else if (/\.(ts|js)$/.test(e.name) && !/\.test\.|\.d\.ts$/.test(e.name)) out.push(p);
  }
  return out;
}

/**
 * Every OIM player runs in a strict zero-network sandbox: verifying a file must
 * never make any outbound network call (only fetching the user's own .oim URL
 * in file-cache.ts is allowed).
 */
describe('el player no llama a casa (strict zero-network sandbox)', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('verifying a valid signed 2.0 fixture makes no network request at all', async () => {
    const spy = vi.fn(() => Promise.reject(new Error('no deberia salir a la red')));
    vi.stubGlobal('fetch', spy);

    const bytes = fs.readFileSync(path.join(VECTORS_2, 'basic-text.oim.png'));
    const { metadata } = await extractOIM(new Blob([bytes], { type: 'image/png' }));
    const { verifyMetadataSignature } = await import('./security');
    expect(await verifyMetadataSignature(metadata)).toBe(true);
    expect(spy).not.toHaveBeenCalled();
  });

  it('verifying tampered fixtures with valid 64-byte base64 signatures makes zero fetch calls', async () => {
    const spy = vi.fn(() => Promise.reject(new Error('no deberia salir a la red')));
    vi.stubGlobal('fetch', spy);

    const { verifyMetadataSignature } = await import('./security');
    for (const file of ['tampered-payload.oim.png', 'tampered-signature.oim.png']) {
      const bytes = fs.readFileSync(path.join(VECTORS_TAMPERED, file));
      const { metadata } = await extractOIM(new Blob([bytes], { type: 'image/png' }));
      expect(await verifyMetadataSignature(metadata), file).toBe(false);
    }
    expect(spy).not.toHaveBeenCalled();
  });

  it('an unknown key_version (v99) fails verification locally with zero fetch calls', async () => {
    const spy = vi.fn(() => Promise.reject(new Error('no deberia salir a la red')));
    vi.stubGlobal('fetch', spy);

    const { verifyMetadataSignature, keyExpiredForFile } = await import('./security');
    const sig = btoa('a'.repeat(64));
    expect(await verifyMetadataSignature({ slots: [], signature: sig, key_version: 'v99' })).toBe(false);
    expect(await keyExpiredForFile({ key_version: 'v99' })).toBe(true);
    expect(spy).not.toHaveBeenCalled();
  });

  it('no player source references api.oim.media, OIM_PLAYER_CONFIG, supabase, or key IndexedDB', () => {
    const securitySrc = fs.readFileSync(new URL('./security.ts', import.meta.url), 'utf8');
    expect(securitySrc).not.toMatch(/supabase/i);
    expect(securitySrc).not.toContain('blocked_domains');
    expect(securitySrc).not.toContain('isDomainGloballyBlocked');
    expect(securitySrc).not.toContain('indexedDB');
    expect(securitySrc).not.toMatch(/\bfetch\(/);

    const files = listSourceFiles(SRC_DIR);
    const apiRefs = files.filter((f) => /api\.oim\.media|OIM_PLAYER_CONFIG/.test(fs.readFileSync(f, 'utf8')));
    expect(apiRefs.map((f) => path.relative(SRC_DIR, f))).toEqual([]);

    const fetchers = files
      .filter((f) => /\bfetch\s*\(/.test(fs.readFileSync(f, 'utf8')))
      .map((f) => path.relative(SRC_DIR, f).replace(/\\/g, '/'));
    expect(fetchers).toEqual(['render/file-cache.ts']);
  });
});
