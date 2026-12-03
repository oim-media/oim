/**
 * @license
 * Copyright (c) 2026 Xue Studios LLC
 * SPDX-License-Identifier: Apache-2.0
 */

import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest';
import { readFileSync } from 'node:fs';

/**
 * Rotating the signing key, rehearsed.
 *
 * The fixture was produced by the REAL backend (`sign_metadata` with
 * `OIM_KEY_VERSION` and `OIM_RETIRED_PUBLIC_KEYS` set): two throwaway keypairs,
 * the old one retired with a `not_after`, and three files signed around that
 * date. Regenerating it is in the runbook; the keys in it are disposable and
 * sign nothing real.
 *
 * What this pins is the whole procedure, which no unit test covers: a released
 * player keeps verifying old files, refuses what was signed after the old key
 * was retired, and learns the new key from the server when it meets it.
 */

const F = JSON.parse(readFileSync(new URL('./__fixtures__/rotation.json', import.meta.url), 'utf8'));

const claveVieja = {
  kid: F.jwk_vieja.kid,
  jwk: { kty: 'EC', crv: 'P-256', x: F.jwk_vieja.x, y: F.jwk_vieja.y },
  not_after: F.not_after,
};

beforeEach(() => {
  vi.resetModules();
  // No IndexedDB in this environment: the cache must not be what makes it pass.
  vi.stubGlobal('indexedDB', undefined);
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.resetModules();
});

describe('key rotation', () => {
  it('a new player, with the old expired key inside, still validates what was signed before — and without network', async () => {
    const spy = vi.fn(() => Promise.reject(new Error('no deberia salir a la red')));
    vi.stubGlobal('fetch', spy);

    const { EMBEDDED_KEYS } = await import('./keys');
    EMBEDDED_KEYS.push(claveVieja);

    const { verifyMetadataSignature } = await import('./security');
    expect(await verifyMetadataSignature(F.firmado_con_la_vieja_antes)).toBe(true);
    expect(spy).not.toHaveBeenCalled();
  });

  it('rejects what was signed with the old key AFTER retiring it, with zero network', async () => {
    const spy = vi.fn(() => Promise.reject(new Error('no deberia salir a la red')));
    vi.stubGlobal('fetch', spy);

    const { EMBEDDED_KEYS } = await import('./keys');
    EMBEDDED_KEYS.push(claveVieja);

    const { verifyMetadataSignature } = await import('./security');
    expect(await verifyMetadataSignature(F.firmado_con_la_vieja_despues)).toBe(false);
    expect(spy).not.toHaveBeenCalled();
  });

  it('an updated player embedding the new rotated key validates it with zero network', async () => {
    const spy = vi.fn(() => Promise.reject(new Error('no deberia salir a la red')));
    vi.stubGlobal('fetch', spy);

    const nueva = F.keys.find((k: any) => k.kid === F.firmado_con_la_nueva.key_version);
    const { EMBEDDED_KEYS } = await import('./keys');
    EMBEDDED_KEYS.push(claveVieja, {
      kid: nueva.kid,
      jwk: { kty: 'EC', crv: 'P-256', x: nueva.x, y: nueva.y },
    });

    const { verifyMetadataSignature } = await import('./security');
    expect(await verifyMetadataSignature(F.firmado_con_la_nueva)).toBe(true);
    expect(spy).not.toHaveBeenCalled();
  });

  it('a player without the new key refuses it locally without calling the server', async () => {
    const spy = vi.fn(async () => ({
      ok: true,
      headers: { get: () => 'application/json' },
      json: async () => ({ keys: F.keys }),
    }));
    vi.stubGlobal('fetch', spy);

    const { EMBEDDED_KEYS } = await import('./keys');
    EMBEDDED_KEYS.push(claveVieja);

    const { verifyMetadataSignature } = await import('./security');
    expect(await verifyMetadataSignature(F.firmado_con_la_nueva)).toBe(false);
    expect(await verifyMetadataSignature(F.firmado_con_la_vieja_despues)).toBe(false);
    expect(await verifyMetadataSignature(F.firmado_con_la_vieja_antes)).toBe(true);
    expect(spy).not.toHaveBeenCalled();
  });
});
