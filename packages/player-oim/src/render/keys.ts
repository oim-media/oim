/**
 * @license
 * Copyright (c) 2026 Xue Studios LLC
 * SPDX-License-Identifier: Apache-2.0
 */

/**
 * The player's key set.
 *
 * Keys live here, embedded at build time, because the player runs in a strict
 * zero-network sandbox: verifying a file never contacts any server.
 *
 * `not_after` is what makes rotation possible at all. Without it, a key
 * compromised tomorrow stays trusted forever by every copy already out there,
 * and there is no way to reach those copies.
 */
export interface PlayerKey {
  kid: string;
  jwk: JsonWebKey;
  /** ISO date. The backend stops signing with this key after it. Compared
   *  with `signed_at`, which the signer writes, so it does NOT stop a thief. */
  not_after?: string;
  /** ISO date. After it (plus CLOCK_SKEW_MS), THIS player stops trusting the
   *  key, judged by the device clock. Only set on a key that was COMPROMISED:
   *  a routine rotation leaves old keys trusted forever, so nobody has to
   *  re-sign their works (decided 26 Sept 2026; the earlier plan expired every
   *  key on a calendar and forced mass re-signing). */
  verify_until?: string;
}

export const EMBEDDED_KEYS: PlayerKey[] = [
  {
    kid: 'v1',
    jwk: {
      kty: 'EC',
      crv: 'P-256',
      x: '5Qavr4M_npVognquI5k5D9K8wcXBXM9Z0mZHjqyehAs',
      y: 'oh7rz5Q7SlZT_ms2buyOw0bPX77QsXimc0X92Ymj2_o',
    },
  },
  {
    // Standby key. Every player shipped from now on already trusts it, so if
    // v1 is ever compromised the backend can switch to v2 at once and a new
    // player can give v1 a verify_until. Its private half is a reserve key
    // held offline by Xue Studios and is not used day to day.
    kid: 'v2',
    jwk: { kty: 'EC', crv: 'P-256', x: 'pRSLtFHe9p8sR8jyqP5eoaBGbHdJgjjrdClda2lNp4A', y: 'oopYYhgja8m2iAlSMPigeWw-F72KJLNCRFQzlyWdt2I' },
  },
];

const B64URL = /^[A-Za-z0-9_-]{1,100}$/;

/**
 * TESTING BUILD ONLY. Extra trusted keys a page declares for local e2e.
 * Strict: malformed entries are dropped, only the public EC P-256 fields are
 * kept, and a kid that is embedded is never shadowed. Never throws.
 */
export function sanitizeTestKeys(raw: unknown): PlayerKey[] {
  const out: PlayerKey[] = [];
  if (!Array.isArray(raw)) return out;
  for (const item of raw.slice(0, 16)) {
    const kid = item && typeof item.kid === 'string' ? item.kid : '';
    const jwk = item && item.jwk;
    if (!kid || kid.length > 64 || EMBEDDED_KEYS.some((k) => k.kid === kid) || out.some((k) => k.kid === kid)) continue;
    if (!jwk || jwk.kty !== 'EC' || jwk.crv !== 'P-256' || !B64URL.test(jwk.x) || !B64URL.test(jwk.y)) continue;
    out.push({ kid, jwk: { kty: 'EC', crv: 'P-256', x: jwk.x, y: jwk.y } });
  }
  return out;
}

// The verify worker cannot see the page global: the page thread sends the keys in the message.
let registeredTestKeys: PlayerKey[] = [];

/** Page thread: the keys the page declared, ready to send to the worker. */
export function readTestKeys(): PlayerKey[] {
  return __OIM_TESTING__ ? sanitizeTestKeys((globalThis as any).__OIM_TEST_TRUSTED_KEYS__) : [];
}

/** Worker side: remember the keys that came in the message. */
export function registerTestKeys(raw: unknown): void {
  if (__OIM_TESTING__) registeredTestKeys = sanitizeTestKeys(raw);
}

export function embeddedKey(kid: string): PlayerKey | null {
  for (let i = 0; i < EMBEDDED_KEYS.length; i++) {
    if (EMBEDDED_KEYS[i].kid === kid) return EMBEDDED_KEYS[i];
  }
  if (__OIM_TESTING__) {
    return registeredTestKeys.find((k) => k.kid === kid) || readTestKeys().find((k) => k.kid === kid) || null;
  }
  return null;
}

/**
 * The window that actually applies to a kid: the earliest of what the player
 * carries and what the server published for it.
 *
 * Keys learned from the server used to be exempt, which made retiring one
 * pointless for whoever had already fetched it. The earliest date wins in both
 * directions: the server can retire a key sooner than planned, and nobody can
 * widen a window already burned into a released player.
 */
export function effectiveNotAfter(kid: string, jwk?: { not_after?: string } | null): string | undefined {
  const embedded = embeddedKey(kid)?.not_after;
  const published = jwk && typeof jwk.not_after === 'string' ? jwk.not_after : undefined;
  if (!embedded) return published;
  if (!published) return embedded;
  return Date.parse(published) < Date.parse(embedded) ? published : embedded;
}

/**
 * A file with no `signed_at` cannot be judged: it predates signed dates, and
 * refusing it would break every file made before this change.
 */
export function signatureIsWithinKeyWindow(key: PlayerKey, signedAt?: string): boolean {
  if (!key.not_after || !signedAt) return true;
  const signed = Date.parse(signedAt);
  const limit = Date.parse(key.not_after);
  if (isNaN(signed) || isNaN(limit)) return true;
  return signed <= limit;
}

/** A device clock a few days off must not switch valid works off. */
export const CLOCK_SKEW_MS = 7 * 24 * 60 * 60 * 1000;

/**
 * Whether this player no longer trusts `kid`, judged by the device clock.
 *
 * Unlike `not_after`, nothing here comes from the file, so a stolen key cannot
 * argue its way past it. A key with no verify_until anywhere is trusted: that
 * is the normal case. When a date exists, the earliest one wins, so the server
 * can shorten a key's life but never extend one burned into a player. A kid
 * this player neither carries nor got from the server is not trusted.
 */
export function keyExpiredAt(kid: string, serverJwk: { verify_until?: string; [field: string]: unknown } | null | undefined, now: number = Date.now()): boolean {
  const embedded = embeddedKey(kid)?.verify_until;
  const published = serverJwk && typeof serverJwk.verify_until === 'string' ? serverJwk.verify_until : undefined;
  if (!embeddedKey(kid) && !serverJwk) return true;
  const dates = [embedded, published].filter((d): d is string => !!d && !isNaN(Date.parse(d)));
  if (dates.length === 0) return false;
  const limit = Math.min(...dates.map((d) => Date.parse(d)));
  return now > limit + CLOCK_SKEW_MS;
}
