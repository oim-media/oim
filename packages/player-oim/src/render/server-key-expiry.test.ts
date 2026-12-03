/**
 * @license
 * Copyright (c) 2026 Xue Studios LLC
 * SPDX-License-Identifier: Apache-2.0
 */

import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest';

/**
 * Strict offline key-expiry and pinned-key verification inside verifyMetadataSignature.
 *
 * Keys are never fetched over the network during playback: unknown kids and
 * mismatched pinned kids must fail locally without invoking fetch().
 */

const UNKNOWN_KID = 'v9-server-only';
const PINNED = 'vP-pinned';

async function firmarComoElServidor(metadata: any, privateKey: CryptoKey): Promise<string> {
  const { serializeCanonical } = await import('./security');
  const canonical = serializeCanonical(metadata);
  const der = await crypto.subtle.sign(
    { name: 'ECDSA', hash: { name: 'SHA-256' } },
    privateKey,
    canonical as unknown as BufferSource
  );
  let binary = '';
  const bytes = new Uint8Array(der);
  for (let i = 0; i < bytes.length; i++) binary += String.fromCharCode(bytes[i]);
  return btoa(binary);
}

async function veredictoEmbebido(signedAt: string, notAfter: string): Promise<boolean> {
  vi.resetModules();

  const par = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, [
    'sign',
    'verify',
  ]);
  const jwk = await crypto.subtle.exportKey('jwk', par.publicKey);

  const spy = vi.fn(() => Promise.reject(new Error('offline')));
  vi.stubGlobal('fetch', spy);

  const { EMBEDDED_KEYS } = await import('./keys');
  EMBEDDED_KEYS.push({
    kid: PINNED,
    jwk: { kty: 'EC', crv: 'P-256', x: jwk.x!, y: jwk.y! },
    not_after: notAfter,
  });

  const metadata: any = { slots: [], signed_at: signedAt };
  metadata.signature = await firmarComoElServidor(metadata, par.privateKey);
  metadata.key_version = PINNED;

  const { verifyMetadataSignature } = await import('./security');
  const res = await verifyMetadataSignature(metadata);
  expect(spy).not.toHaveBeenCalled();
  return res;
}

beforeEach(() => {
  vi.stubGlobal('indexedDB', undefined);
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.resetModules();
});

describe('offline expiry of embedded keys (zero network)', () => {
  it('a signature issued before not_after is valid', async () => {
    expect(await veredictoEmbebido('2026-06-01T00:00:00Z', '2026-12-31T00:00:00Z')).toBe(true);
  });

  it('a signature issued after not_after is NOT valid', async () => {
    expect(await veredictoEmbebido('2027-06-01T00:00:00Z', '2026-12-31T00:00:00Z')).toBe(false);
  });

  it('a non-embedded kid is rejected with zero fetch calls even if a server would publish it', async () => {
    vi.resetModules();
    const par = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify']);
    const jwk = await crypto.subtle.exportKey('jwk', par.publicKey);

    const spy = vi.fn(async () => ({
      ok: true,
      headers: { get: () => 'application/json' },
      json: async () => ({ keys: [{ ...jwk, kid: UNKNOWN_KID }] }),
    }));
    vi.stubGlobal('fetch', spy);

    const metadata: any = { slots: [], signed_at: '2026-06-01T00:00:00Z' };
    metadata.signature = await firmarComoElServidor(metadata, par.privateKey);
    metadata.key_version = UNKNOWN_KID;

    const { verifyMetadataSignature } = await import('./security');
    expect(await verifyMetadataSignature(metadata)).toBe(false);
    expect(spy).not.toHaveBeenCalled();
  });
});

describe('pinned embedded key cannot be overridden by a remote server', () => {
  it('a signature by a non-embedded key under an embedded kid fails without network calls', async () => {
    vi.resetModules();

    const pinned = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify']);
    const pinnedJwk = await crypto.subtle.exportKey('jwk', pinned.publicKey);
    const rotated = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify']);
    const rotatedJwk = await crypto.subtle.exportKey('jwk', rotated.publicKey);

    const spy = vi.fn(async () => ({
      ok: true,
      headers: { get: () => 'application/json' },
      json: async () => ({ keys: [{ ...rotatedJwk, kid: PINNED }] }),
    }));
    vi.stubGlobal('fetch', spy);

    const { EMBEDDED_KEYS } = await import('./keys');
    EMBEDDED_KEYS.push({ kid: PINNED, jwk: { kty: 'EC', crv: 'P-256', x: pinnedJwk.x!, y: pinnedJwk.y! } });

    const metadata: any = { slots: [], signed_at: '2026-06-01T00:00:00Z' };
    metadata.signature = await firmarComoElServidor(metadata, rotated.privateKey);
    metadata.key_version = PINNED;

    const { verifyMetadataSignature } = await import('./security');
    expect(await verifyMetadataSignature(metadata)).toBe(false);
    expect(spy).not.toHaveBeenCalled();
  });
});
