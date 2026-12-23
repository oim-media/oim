/**
 * @license
 * Copyright (c) 2026 Xue Studios LLC
 * SPDX-License-Identifier: Apache-2.0
 */

export type DetectedFontFormat =
  | 'ttf'
  | 'otf'
  | 'woff'
  | 'woff2'
  | 'ttc'
  | 'svg-font'
  | 'css-font-face';

export interface FontSniffResult {
  isFont: boolean;
  format?: DetectedFontFormat;
  location?: 'binary' | 'data-uri' | 'raw-base64' | 'svg-markup';
  reason?: string;
}

const B64_TABLE = new Int8Array(128).fill(-1);
{
  const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
  for (let i = 0; i < alphabet.length; i++) {
    B64_TABLE[alphabet.charCodeAt(i)] = i;
  }
}

const MAX_NESTED_DECODE_BYTES = 512 * 1024;
const MAX_NESTED_DEPTH = 3;

/**
 * Pure-TS base64 decoder (no Node Buffer, no DOM atob) ignoring embedded whitespace/newlines.
 */
function decodeBase64(b64: string, maxBytes = 64): Uint8Array {
  const out: number[] = [];
  let buf = 0;
  let bits = 0;
  for (let i = 0; i < b64.length && out.length < maxBytes; i++) {
    const ch = b64.charCodeAt(i);
    if (ch === 61) break; // '=' padding
    if (ch === 32 || ch === 9 || ch === 10 || ch === 13) continue;
    if (ch >= 128) continue;
    const val = B64_TABLE[ch];
    if (val < 0) continue;
    buf = (buf << 6) | val;
    bits += 6;
    if (bits >= 8) {
      bits -= 8;
      out.push((buf >>> bits) & 0xff);
    }
  }
  return new Uint8Array(out);
}

function decodePercent(encoded: string, maxBytes = 64): Uint8Array {
  const out: number[] = [];
  for (let i = 0; i < encoded.length && out.length < maxBytes; i++) {
    if (encoded[i] === '%' && i + 2 < encoded.length) {
      const hex = encoded.slice(i + 1, i + 3);
      const parsed = Number.parseInt(hex, 16);
      if (!Number.isNaN(parsed)) {
        out.push(parsed);
        i += 2;
        continue;
      }
    }
    out.push(encoded.charCodeAt(i) & 0xff);
  }
  return new Uint8Array(out);
}

/**
 * Decode numeric decimal (`&#64;`), numeric hex (`&#x40;`), and common XML/HTML entities
 * so obfuscated markup like `&#64;font-face` or `&lt;font&gt;` is detected reliably.
 */
function decodeHtmlEntities(text: string): string {
  return text
    .replace(/&#x([0-9a-fA-F]{1,6});/g, (_, hex: string) => {
      const cp = Number.parseInt(hex, 16);
      return cp >= 0x20 && cp <= 0x10ffff ? String.fromCodePoint(cp) : '';
    })
    .replace(/&#(\d{1,7});/g, (_, dec: string) => {
      const cp = Number.parseInt(dec, 10);
      return cp >= 0x20 && cp <= 0x10ffff ? String.fromCodePoint(cp) : '';
    })
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&apos;/gi, "'")
    .replace(/&amp;/gi, '&');
}

function isKnownSfntFlavor(bytes: Uint8Array, off = 0): boolean {
  if (bytes.length < off + 4) return false;
  const b0 = bytes[off];
  const b1 = bytes[off + 1];
  const b2 = bytes[off + 2];
  const b3 = bytes[off + 3];
  return (
    (b0 === 0x4f && b1 === 0x54 && b2 === 0x54 && b3 === 0x4f) || // 'OTTO'
    (b0 === 0x00 && b1 === 0x01 && b2 === 0x00 && b3 === 0x00) || // TTF 1.0
    (b0 === 0x74 && b1 === 0x72 && b2 === 0x75 && b3 === 0x65) || // 'true'
    (b0 === 0x74 && b1 === 0x79 && b2 === 0x70 && b3 === 0x31)    // 'typ1'
  );
}

function looksLikeValidSfntHeader(bytes: Uint8Array): boolean {
  if (bytes.length < 12) return false;
  const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const numTables = dv.getUint16(4, false);
  const searchRange = dv.getUint16(6, false);
  const entrySelector = dv.getUint16(8, false);
  const rangeShift = dv.getUint16(10, false);
  if (numTables < 1 || numTables > 128) return false;
  let maxPow2 = 1;
  let expectedSelector = 0;
  while (maxPow2 * 2 <= numTables) {
    maxPow2 *= 2;
    expectedSelector++;
  }
  const expectedSearch = maxPow2 * 16;
  const expectedShift = numTables * 16 - expectedSearch;
  return (
    searchRange === expectedSearch &&
    entrySelector === expectedSelector &&
    rangeShift === expectedShift
  );
}

/**
 * Sniff raw binary bytes for font file signatures (TTF, OTF, WOFF, WOFF2, TTC)
 * purely by content — file extensions and MIME types are completely ignored.
 */
export function sniffFontBytes(bytes: Uint8Array, strict = false): FontSniffResult {
  if (bytes.length < 4) return { isFont: false };
  const b0 = bytes[0];
  const b1 = bytes[1];
  const b2 = bytes[2];
  const b3 = bytes[3];

  // 'OTTO' -> OpenType CFF (.otf)
  if (b0 === 0x4f && b1 === 0x54 && b2 === 0x54 && b3 === 0x4f) {
    if (!strict || (bytes.length >= 12 && looksLikeValidSfntHeader(bytes))) {
      return {
        isFont: true,
        format: 'otf',
        location: 'binary',
        reason: 'Detected OpenType CFF ("OTTO") font binary',
      };
    }
  }

  // 'wOFF' -> WOFF 1.0
  if (b0 === 0x77 && b1 === 0x4f && b2 === 0x46 && b3 === 0x46) {
    if (!strict || (bytes.length >= 8 && isKnownSfntFlavor(bytes, 4))) {
      return {
        isFont: true,
        format: 'woff',
        location: 'binary',
        reason: 'Detected WOFF 1.0 ("wOFF") font binary',
      };
    }
  }

  // 'wOF2' -> WOFF2
  if (b0 === 0x77 && b1 === 0x4f && b2 === 0x46 && b3 === 0x32) {
    if (!strict || (bytes.length >= 8 && isKnownSfntFlavor(bytes, 4))) {
      return {
        isFont: true,
        format: 'woff2',
        location: 'binary',
        reason: 'Detected WOFF2 ("wOF2") font binary',
      };
    }
  }

  // 'ttcf' -> TrueType / OpenType Collection
  if (b0 === 0x74 && b1 === 0x74 && b2 === 0x63 && b3 === 0x66) {
    if (!strict || (bytes.length >= 8 && bytes[4] === 0x00 && (bytes[5] === 0x01 || bytes[5] === 0x02))) {
      return {
        isFont: true,
        format: 'ttc',
        location: 'binary',
        reason: 'Detected TrueType/OpenType Collection ("ttcf") font binary',
      };
    }
  }

  // 0x00010000 -> TrueType (.ttf), 'true' (Apple TTF), or 'typ1'
  const isTtfMagic =
    (b0 === 0x00 && b1 === 0x01 && b2 === 0x00 && b3 === 0x00) ||
    (b0 === 0x74 && b1 === 0x72 && b2 === 0x75 && b3 === 0x65) ||
    (b0 === 0x74 && b1 === 0x79 && b2 === 0x70 && b3 === 0x31);
  if (isTtfMagic && (bytes.length >= 12 ? looksLikeValidSfntHeader(bytes) : !strict)) {
    return {
      isFont: true,
      format: 'ttf',
      location: 'binary',
      reason: 'Detected TrueType SFNT font binary',
    };
  }

  return { isFont: false };
}

/**
 * Sniff either raw bytes or text (including SVG documents, nested data URIs,
 * multiline/standalone base64, HTML entities, CSS, or JSON) to detect and reject
 * imported font files regardless of extension or wrapper.
 */
export function sniffFontPayload(input: Uint8Array | string): FontSniffResult {
  if (input instanceof Uint8Array) {
    const bin = sniffFontBytes(input, false);
    if (bin.isFont) return bin;
    const text = new TextDecoder('utf-8', { fatal: false }).decode(input);
    return sniffFontText(text, 0);
  }
  return sniffFontText(input, 0);
}

function sniffStandaloneBase64(text: string): FontSniffResult {
  // 1. Whole-payload multiline base64 (e.g. a base64 font file split with \n every 76 chars)
  const trimmed = text.trim();
  if (trimmed.length >= 16 && /^[A-Za-z0-9+/=\s]+$/.test(trimmed)) {
    const decoded = decodeBase64(trimmed, 64);
    const bin = sniffFontBytes(decoded, true);
    if (bin.isFont) {
      return {
        isFont: true,
        format: bin.format,
        location: 'raw-base64',
        reason: `Detected standalone base64-encoded ${bin.format?.toUpperCase()} font`,
      };
    }
  }

  // 2. Embedded base64 runs (including runs split with whitespace/newlines) inside larger text
  const b64BlockRe = /(?:[A-Za-z0-9+/]{12,}[A-Za-z0-9+/=\s]{4,})/g;
  let m: RegExpExecArray | null;
  while ((m = b64BlockRe.exec(text)) !== null) {
    const compact = m[0].replace(/\s+/g, '');
    if (compact.length < 16) continue;
    // Quick prefix filter for known font magic base64 starts (OTTO='T1RUT', wOFF='d09GR', wOF2='d09GM', ttcf='dHRjZ', TTF='AAEAA', true='dHJ1Z', typ1='dHlwM')
    if (!/^(?:T1RUT|d09GR|d09GM|dHRjZ|AAEAA|dHJ1Z|dHlwM)/.test(compact)) continue;
    const decoded = decodeBase64(compact, 64);
    const bin = sniffFontBytes(decoded, true);
    if (bin.isFont) {
      return {
        isFont: true,
        format: bin.format,
        location: 'raw-base64',
        reason: `Detected embedded base64 ${bin.format?.toUpperCase()} font payload`,
      };
    }
  }

  return { isFont: false };
}

function sniffFontText(rawText: string, depth: number): FontSniffResult {
  const decodedEntities = decodeHtmlEntities(rawText);
  const views = decodedEntities === rawText ? [rawText] : [rawText, decodedEntities];

  for (const text of views) {
    // 1. Check any data: URI (including base64 split across newlines and nested SVG/CSS data URIs)
    // The payload is optional so that a header without one is consumed whole: retrying at each
    // "data:" inside it would take quadratic time.
    const dataUriRegex = /data:([^,\s"'()]*)(?:,([^"'()<>]+))?/gi;
    let match: RegExpExecArray | null;
    while ((match = dataUriRegex.exec(text)) !== null) {
      const rawPayload = match[2];
      if (rawPayload === undefined) continue;
      const [mime, ...paramList] = match[1].toLowerCase().split(';');
      const params = paramList.map((p) => `;${p}`).join('');
      const isBase64 = params.includes(';base64');

      // For base64 payloads, allow whitespace/newlines inside the payload (stop before non-base64 delimiters)
      const b64PrefixMatch = isBase64 ? /^[A-Za-z0-9+/=\s]+/.exec(rawPayload) : null;
      const payload = isBase64 ? (b64PrefixMatch?.[0] ?? rawPayload) : rawPayload.split(/\s/)[0];

      const headBytes = isBase64 ? decodeBase64(payload, 64) : decodePercent(payload, 64);
      const bin = sniffFontBytes(headBytes, false);
      if (bin.isFont) {
        return {
          isFont: true,
          format: bin.format,
          location: 'data-uri',
          reason: `Detected embedded ${bin.format?.toUpperCase()} font inside data URI`,
        };
      }

      if (/^(font\/|application\/(x-)?font|application\/vnd\.ms-fontobject)/i.test(mime)) {
        return {
          isFont: true,
          format: 'woff',
          location: 'data-uri',
          reason: `Detected font MIME type "${mime}" in data URI`,
        };
      }

      // Recursively inspect nested SVG / XML / CSS / text data URIs (e.g. data:image/svg+xml;base64,...)
      if (
        depth < MAX_NESTED_DEPTH &&
        (mime === '' || /^(image\/svg\+xml|text\/|application\/xml|application\/xhtml)/.test(mime))
      ) {
        const fullBytes = isBase64
          ? decodeBase64(payload, MAX_NESTED_DECODE_BYTES)
          : decodePercent(payload, MAX_NESTED_DECODE_BYTES);
        const nestedText = new TextDecoder('utf-8', { fatal: false }).decode(fullBytes);
        const nested = sniffFontText(nestedText, depth + 1);
        if (nested.isFont) {
          return {
            ...nested,
            location: 'data-uri',
            reason: `${nested.reason} (inside nested data URI)`,
          };
        }
      }
    }

    // 2. Check for SVG <font> / <font-face> / <glyph> definitions
    if (/<(?:svg:)?font(?:\s|>|-face\b)/i.test(text) && /<(?:svg:)?(?:glyph|font-face)\b/i.test(text)) {
      return {
        isFont: true,
        format: 'svg-font',
        location: 'svg-markup',
        reason: 'Detected embedded SVG <font> / <glyph> font definition',
      };
    }

    // 3. Check for CSS @font-face declarations (also catches entity-encoded &#64;font-face via decoded view)
    if (/@font-face\s*\{/i.test(text)) {
      return {
        isFont: true,
        format: 'css-font-face',
        location: 'svg-markup',
        reason: 'Detected @font-face font import inside markup',
      };
    }

    // 4. Check for standalone / multiline raw base64 font binaries
    const rawB64 = sniffStandaloneBase64(text);
    if (rawB64.isFont) return rawB64;
  }

  return { isFont: false };
}

/**
 * Throw an error if the given binary or text payload is or embeds an existing font file.
 */
export function assertNotFontPayload(input: Uint8Array | string, context = 'input'): void {
  const result = sniffFontPayload(input);
  if (result.isFont) {
    throw new Error(
      `Rejected ${context}: importing existing font files as a base is not allowed (${result.reason}).`
    );
  }
}
