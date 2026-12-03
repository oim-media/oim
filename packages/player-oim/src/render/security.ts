/**
 * @license
 * Copyright (c) 2026 Xue Studios LLC
 * SPDX-License-Identifier: Apache-2.0
 */

import { embeddedKey, effectiveNotAfter, signatureIsWithinKeyWindow, keyExpiredAt, type PlayerKey } from './keys.js';
import { hasNumberOutOfRange, serializeCanonical } from '../../../core/src/canonical.js';

export async function getPublicKey(kid: string): Promise<any> {
  // Always a plain JWK, never the PlayerKey wrapper: callers feed this straight
  // into crypto.subtle.importKey, and a two-shaped return is a trap for them.
  const local = embeddedKey(kid);
  return local ? local.jwk : null;
}

export { serializeCanonical };

export async function verifyMetadataSignature(metadata: any, origin?: string): Promise<boolean> {
  if (!metadata || typeof metadata !== 'object') return false;
  if (!metadata.signature || !metadata.key_version) {
    console.warn('[OimPlayer::Security] Metadata is not signed. Skipping signature verification (Legacy mode).');
    return true;
  }
  
  try {
    const keyJwk = await getPublicKey(metadata.key_version);
    if (!keyJwk) {
      console.error('[OimPlayer::Security] Public key not found for version:', metadata.key_version);
      return false;
    }

    // BINARY_SPEC 5.1 rule 3: such a number has no canonical form to verify.
    if (hasNumberOutOfRange(metadata)) return false;

    const canonicalBytes = serializeCanonical(metadata);

    const sigBinary = atob(metadata.signature);
    const sigBytes = new Uint8Array(sigBinary.length);
    for (let i = 0; i < sigBinary.length; i++) {
      sigBytes[i] = sigBinary.charCodeAt(i);
    }

    const verifyWithJwk = async (jwk: any, bytes: Uint8Array): Promise<boolean> => {
      const pubKey = await crypto.subtle.importKey(
        "jwk",
        jwk,
        { name: "ECDSA", namedCurve: "P-256" },
        true,
        ["verify"]
      );
      return crypto.subtle.verify(
        { name: "ECDSA", hash: { name: "SHA-256" } },
        pubKey,
        sigBytes,
        bytes as Uint8Array<ArrayBuffer> // never a SharedArrayBuffer here; TS 6 types require saying so
      );
    };

    let isValid = await verifyWithJwk(keyJwk, canonicalBytes);

    // Backward-compatibility fallback: files published before the
    // creator_user_id exclusion change were signed keeping that field at the root.
    if (!isValid && metadata.creator_user_id) {
      const legacyCleaned: Record<string, any> = {};
      const legacyKeys = Object.keys(metadata).filter(function (k) {
        return k !== 'signature' && k !== 'key_version' && k !== 'timestamp';
      }).sort();
      function legacySortKeys(obj: any): any {
        if (Array.isArray(obj)) return obj.map(legacySortKeys);
        if (obj !== null && typeof obj === 'object') {
          const sorted: Record<string, any> = {};
          const keys = Object.keys(obj).sort();
          for (let i = 0; i < keys.length; i++) {
            sorted[keys[i]] = legacySortKeys(obj[keys[i]]);
          }
          return sorted;
        }
        return obj;
      }
      for (let i = 0; i < legacyKeys.length; i++) {
        legacyCleaned[legacyKeys[i]] = legacySortKeys(metadata[legacyKeys[i]]);
      }
      const legacyBytes = new TextEncoder().encode(JSON.stringify(legacyCleaned));
      isValid = await verifyWithJwk(keyJwk, legacyBytes);
    }

    if (isValid) {
      const not_after = effectiveNotAfter(metadata.key_version, keyJwk);
      const key = { kid: metadata.key_version, jwk: keyJwk, not_after };
      if (!signatureIsWithinKeyWindow(key, metadata.signed_at)) {
        console.error('[OimPlayer::Security] Signature made after this key was retired.');
        return false;
      }
    }

    if (!isValid) {
      console.error('[OimPlayer::Security] Cryptographic signature VERIFICATION FAILED. Metadata was tampered with!');
    }
    return isValid;
  } catch (err) {
    console.error('[OimPlayer::Security] Error verifying signature:', err);
    return false;
  }
}

import { permissionOf, signatureStamp } from '../../../core/src/reeditPermission.js';
// The format limit, not a copied literal: `limits.js` does not pull in zod.
import { MAX_SLOTS, MAX_TOTAL_LAYERS, MAX_LAYER_DEPTH, LAYER_LIST_LIMITS as L } from '../../../core/src/limits.js';

const list = (v: unknown): any[] => (Array.isArray(v) ? v : []);

/** The first list of [layer] longer than the schema allows, as an error, or null. */
export function layerListError(layer: any): string | null {
  const over = (v: unknown, max: number, what: string) => (Array.isArray(v) && v.length > max ? `layer ${String(layer.id)}: max ${max} ${what}` : null);
  const paints = [...list(layer.fills), ...list(layer.strokes).map((s) => s?.paint)];
  const animations = list(layer.animations);
  const tracks = animations.flatMap((a) => list(a?.tracks));
  return over(layer.fills, L.fills, 'fills') ?? over(layer.strokes, L.strokes, 'strokes') ?? over(layer.effects, L.effects, 'effects')
    ?? over(layer.animations, L.animations, 'animations') ?? over(layer.interactions, L.interactions, 'interactions')
    ?? animations.reduce<string | null>((e, a) => e ?? over(a?.tracks, L.tracks, 'tracks'), null)
    ?? tracks.reduce<string | null>((e, t) => e ?? over(t?.keyframes, L.keyframes, 'keyframes'), null)
    ?? list(layer.interactions).reduce<string | null>((e, i) => e ?? over(i?.actions, L.actions, 'actions'), null)
    ?? paints.reduce<string | null>((e, p) => e ?? over(p?.gradient?.stops, L.stops, 'gradient stops') ?? over(p?.pattern?.tile?.paths, L.tilePaths, 'pattern tile paths'), null)
    ?? over(layer.geometry?.paths, L.paths, 'paths');
}

/**
 * What the player can say about a file, from strongest to weakest claim.
 * `image_mismatch` and `invalid_signature` mean the file was altered after
 * OIM signed it: its image or its metadata. An altered file is not shown.
 */
export type SecurityStatus =
  | 'verified'
  | 'verified_authorless'
  | 'image_unsealed'
  | 'unsigned'
  | 'expired_key'
  | 'invalid_signature'
  | 'image_mismatch'
  | 'no_metadata'
  | 'corrupt';

export interface VerdictInput {
  isSigned: boolean;
  isSigValid: boolean;
  keyExpired?: boolean;
  metadata: any;
  /** SHA-256 of the file's IDAT payloads (core `imageDataHash`), or null. */
  imageHash: string | null;
}

/**
 * The single place that decides a file's security status. Both load paths
 * (worker and main thread) call it; they used to carry their own copies and
 * the worker's never said "signed without authorship".
 *
 * The signature covers `image_hash`, so once the signature is valid the seal
 * can be trusted; what is checked here is that the image actually shipped in
 * the file is the one that was sealed. Files signed before the seal existed
 * carry no `image_hash` and get the weaker `image_unsealed`.
 */
export function securityVerdict(input: VerdictInput): SecurityStatus {
  if (!input.isSigned) return 'unsigned';
  if (!input.isSigValid) return 'invalid_signature';

  // Authentic but signed with a key this player no longer trusts. Checked
  // after tampering on purpose: an altered file is refused either way.
  if (input.keyExpired) return 'expired_key';

  // Only seals made by the current scheme are enforced. Previously a client
  // sent its own `image_hash` and the backend signed it unchecked (one sample
  // carries the SHA-256 of empty input), so a legacy hash proves nothing and
  // must not get a legitimate file refused.
  const meta = input.metadata || {};
  const seal = meta.image_hash_alg === IMAGE_HASH_ALG && typeof meta.image_hash === 'string' ? meta.image_hash : '';
  if (!seal) return 'image_unsealed';
  if (!input.imageHash || seal.toLowerCase() !== input.imageHash.toLowerCase()) return 'image_mismatch';

  return signatureStamp(permissionOf(input.metadata));
}

/** Whether the key that signed this file is past its verify_until, by the device clock. */
export async function keyExpiredForFile(metadata: any, now: number = Date.now()): Promise<boolean> {
  const kid = metadata && metadata.key_version;
  if (!kid) return false;
  return keyExpiredAt(kid, null, now);
}

/** The seal scheme the backend writes in `image_hash_alg`: SHA-256 of the IDAT payloads. */
export const IMAGE_HASH_ALG = 'sha256-idat';

/** Altered files are refused outright: neither their image nor their layers are shown. */
export function isRefused(status: SecurityStatus): boolean {
  return status === 'image_mismatch' || status === 'invalid_signature';
}

/** Marker in the error an altered file raises, so hosts can tell it from a broken one. */
export const ALTERED_FILE_ERROR = 'OIM_ALTERED';

export function validateOimMetadata(json: any): string[] {
  const errors: string[] = [];
  function fail(msg: string) { errors.push(msg); }
  function okStr(v: any, max?: number) { return typeof v === 'string' && v.length <= (max || 10000000); }
  function okNum(v: any) { return typeof v === 'number' && isFinite(v); }

  if (typeof json !== 'object' || json === null) { fail('metadata must be object'); return errors; }

  // 2.0 documents carry `layers`, and groups nest more layers in `children`.
  // Walk them with an explicit stack: recursion would overflow on a crafted chain.
  if (typeof json.oim === 'string' && json.oim.startsWith('2.')) {
    const layers = json.layers ?? [];
    if (!Array.isArray(layers)) { fail('layers must be array'); return errors; }
    const stack: Array<{ node: any; depth: number }> = [];
    let total = 0;
    // Counted on discovery, so an oversized list stops before it is copied in full.
    const discover = (list: any[], depth: number): boolean => {
      // Per list, as the schema does: a list the schema would refuse is refused here too.
      if (list.length > MAX_SLOTS) { fail(`max ${MAX_SLOTS} layers per list`); return false; }
      for (const node of list) {
        if (++total > MAX_TOTAL_LAYERS) { fail(`max ${MAX_TOTAL_LAYERS} layers in total`); return false; }
        stack.push({ node, depth });
      }
      return true;
    };
    if (discover(layers, 1)) {
      while (stack.length > 0) {
        const { node, depth } = stack.pop()!;
        if (depth > MAX_LAYER_DEPTH) { fail(`layer nesting deeper than ${MAX_LAYER_DEPTH}`); break; }
        if (typeof node !== 'object' || node === null || Array.isArray(node)) { fail('layer must be object'); break; }
        const tooLong = layerListError(node);
        if (tooLong) { fail(tooLong); break; }
        if (node.children === undefined) continue;
        if (!Array.isArray(node.children)) { fail('layer children must be array'); break; }
        if (!discover(node.children, depth + 1)) break;
      }
    }
  }

  const slots = json.slots || json.elements || [];
  if (!Array.isArray(slots)) { fail('slots must be array'); return errors; }
  if (slots.length > MAX_SLOTS) { fail(`max ${MAX_SLOTS} slots`); }

  for (let i = 0; i < slots.length; i++) {
    const s = slots[i];
    if (typeof s !== 'object' || s === null) { fail('slot[' + i + '] must be object'); continue; }
    // id is validated only when present — old files may omit it
    if (s.id !== undefined && s.id !== null && (typeof s.id !== 'string' || s.id.length > 128)) {
      fail('slot[' + i + '].id invalid');
    }

    const content = s.content;
    if (content !== undefined) {
      if (typeof content !== 'object' || content === null) {
        fail('slot[' + i + '].content must be object');
      } else {
        const keys = Object.keys(content);
        for (let k = 0; k < keys.length; k++) {
          const val = content[keys[k]];
          // Accept strings, numbers, booleans, arrays (multilingual list), and nested objects
          // (multilingual maps like { en: '...', es: '...' }). Only reject non-finite numbers.
          if (typeof val === 'string') {
            if (val.length > 10000000) fail('slot[' + i + '].content.' + keys[k] + ' too long');
          } else if (typeof val === 'object' && val !== null && !Array.isArray(val)) {
            // Nested language map — validate each leaf string
            const langKeys = Object.keys(val);
            for (let lk = 0; lk < langKeys.length; lk++) {
              if (!okStr(val[langKeys[lk]])) fail('slot[' + i + '].content.' + keys[k] + '.' + langKeys[lk] + ' invalid');
            }
          }
          // Arrays, numbers, booleans, null — accepted without deep validation
        }
      }
    }

    if (s.style) {
      if (typeof s.style !== 'object') fail('slot[' + i + '].style must be object');
      // `fillColor` and not `color`: contract 1.5.0 removed `color`, and a
      // removed field is no longer painted, so there is nothing to validate in it.
      else if (s.style.fillColor && (typeof s.style.fillColor !== 'string' || s.style.fillColor.length > 64)) fail('slot[' + i + '].style.fillColor invalid');
    }

    if (s.position && (!Array.isArray(s.position) || s.position.length < 2 || !okNum(s.position[0]) || !okNum(s.position[1]))) {
      fail('slot[' + i + '].position invalid');
    }
  }

  return errors;
}

export { sanitizeHtml, isSandboxImageSrc, neutralizeExternalCssUrls, requestsOutsideByCss, isSafeImageDataUri, sanitizeFontFamily } from '../../../scene/src/runtime/sanitize.js';

