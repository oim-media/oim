/**
 * @license
 * Copyright (c) 2026 Xue Studios LLC
 * SPDX-License-Identifier: Apache-2.0
 */

import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest';

/**
 * The testing build's hook: a page declares extra trusted keys through
 * `globalThis.__OIM_TEST_TRUSTED_KEYS__`. The constant is true only in
 * `oim-player.testing.js`; here it is stubbed on to exercise the hook.
 */

const b64url = (b: ArrayBuffer | Uint8Array) =>
  btoa(String.fromCharCode(...new Uint8Array(b as ArrayBuffer))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');

async function signedWith(kid: string) {
  const pair = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify']);
  const jwk = await crypto.subtle.exportKey('jwk', pair.publicKey);
  const { serializeCanonical } = await import('./security');
  const metadata: any = { layers: [], key_version: kid };
  const sig = await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, pair.privateKey, serializeCanonical(metadata) as Uint8Array<ArrayBuffer>);
  metadata.signature = btoa(String.fromCharCode(...new Uint8Array(sig)));
  return { metadata, entry: { kid, jwk: { kty: 'EC', crv: 'P-256', x: jwk.x, y: jwk.y } } };
}

beforeEach(() => {
  vi.resetModules();
  vi.stubGlobal('__OIM_TESTING__', true);
  vi.stubGlobal('indexedDB', undefined);
});
afterEach(() => {
  vi.unstubAllGlobals();
  delete (globalThis as any).__OIM_TEST_TRUSTED_KEYS__;
  vi.resetModules();
});

describe('testing build: extra trusted keys', () => {
  it('a file signed by a declared test key verifies, with no network', async () => {
    const spy = vi.fn(() => Promise.reject(new Error('no network expected')));
    vi.stubGlobal('fetch', spy);
    const { metadata, entry } = await signedWith('dev-e2e');
    (globalThis as any).__OIM_TEST_TRUSTED_KEYS__ = [entry];
    const { verifyMetadataSignature } = await import('./security');
    expect(await verifyMetadataSignature(metadata)).toBe(true);
    expect(spy).not.toHaveBeenCalled();
  });

  it('without the global the same file is invalid', async () => {
    const { metadata } = await signedWith('dev-e2e');
    const { verifyMetadataSignature } = await import('./security');
    expect(await verifyMetadataSignature(metadata)).toBe(false);
  });

  it('a test key with an embedded kid is ignored', async () => {
    const { metadata, entry } = await signedWith('v1');
    (globalThis as any).__OIM_TEST_TRUSTED_KEYS__ = [entry];
    const { verifyMetadataSignature } = await import('./security');
    expect(await verifyMetadataSignature(metadata)).toBe(false);
  });

  it('drops malformed entries, strips private fields and never throws', async () => {
    const { sanitizeTestKeys } = await import('./keys');
    const good = { kid: 'dev-a', jwk: { kty: 'EC', crv: 'P-256', x: 'abc', y: 'def', d: 'SECRET', extra: 1 } };
    const out = sanitizeTestKeys([
      good, null, 7, 'x', { kid: 5, jwk: good.jwk }, { kid: 'k', jwk: null },
      { kid: 'rsa', jwk: { kty: 'RSA', crv: 'P-256', x: 'a', y: 'b' } },
      { kid: 'bad-x', jwk: { kty: 'EC', crv: 'P-256', x: 'a b', y: 'b' } },
      { kid: 'v1', jwk: good.jwk },
      { kid: 'dev-a', jwk: good.jwk },
    ]);
    expect(out).toEqual([{ kid: 'dev-a', jwk: { kty: 'EC', crv: 'P-256', x: 'abc', y: 'def' } }]);
    expect(sanitizeTestKeys('nope')).toEqual([]);
    expect(sanitizeTestKeys(undefined)).toEqual([]);
  });

  it('the worker gets the keys in the message and trusts them', async () => {
    const { metadata, entry } = await signedWith('dev-e2e');
    (globalThis as any).__OIM_TEST_TRUSTED_KEYS__ = [entry];
    const { readTestKeys } = await import('./keys');
    expect(readTestKeys()).toEqual([entry]);
    // Worker side: no page global, only what the message carried.
    delete (globalThis as any).__OIM_TEST_TRUSTED_KEYS__;
    const { registerTestKeys } = await import('./keys');
    registerTestKeys([entry]);
    const { verifyMetadataSignature } = await import('./security');
    expect(await verifyMetadataSignature(metadata)).toBe(true);
  });

  it('is inert when the constant is false (production)', async () => {
    vi.stubGlobal('__OIM_TESTING__', false);
    const { metadata, entry } = await signedWith('dev-e2e');
    (globalThis as any).__OIM_TEST_TRUSTED_KEYS__ = [entry];
    const { verifyMetadataSignature } = await import('./security');
    expect(await verifyMetadataSignature(metadata)).toBe(false);
  });
});
