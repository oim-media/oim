/**
 * @license
 * Copyright (c) 2026 Xue Studios LLC
 * SPDX-License-Identifier: Apache-2.0
 */

export interface SfntFont {
  sfntVersion: number;
  tables: Map<string, Uint8Array>;
}

/**
 * Deterministic fixed Mac-epoch timestamp (2026-01-01T00:00:00Z = 3849984000s since 1904-01-01)
 * so repeated exports across processes and timezones produce byte-identical output.
 */
export const DETERMINISTIC_HEAD_TIMESTAMP = 3849984000n;

export function calcTableChecksum(bytes: Uint8Array): number {
  let sum = 0;
  const paddedLen = (bytes.length + 3) & ~3;
  for (let i = 0; i < paddedLen; i += 4) {
    const b0 = bytes[i] ?? 0;
    const b1 = bytes[i + 1] ?? 0;
    const b2 = bytes[i + 2] ?? 0;
    const b3 = bytes[i + 3] ?? 0;
    const word = ((b0 << 24) | (b1 << 16) | (b2 << 8) | b3) >>> 0;
    sum = (sum + word) >>> 0;
  }
  return sum;
}

export function unpackSfnt(bytes: Uint8Array): SfntFont {
  if (bytes.length < 12) {
    throw new Error('Invalid SFNT binary: too short');
  }
  const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const sfntVersion = dv.getUint32(0, false);
  const numTables = dv.getUint16(4, false);
  if (12 + numTables * 16 > bytes.length) {
    throw new Error('Invalid SFNT binary: table directory truncated');
  }

  const tables = new Map<string, Uint8Array>();
  for (let i = 0; i < numTables; i++) {
    const rec = 12 + i * 16;
    const tag = String.fromCharCode(bytes[rec], bytes[rec + 1], bytes[rec + 2], bytes[rec + 3]);
    const offset = dv.getUint32(rec + 8, false);
    const length = dv.getUint32(rec + 12, false);
    if (offset + length > bytes.length) {
      throw new Error(`Invalid SFNT binary: table "${tag}" extends past EOF`);
    }
    tables.set(tag, bytes.slice(offset, offset + length));
  }

  return { sfntVersion, tables };
}

/**
 * Pack SFNT tables into a valid, sorted, 4-byte-padded OpenType binary with
 * recomputed per-table checksums and `head.checkSumAdjustment`.
 */
export function packSfnt(font: SfntFont): Uint8Array {
  const tags = [...font.tables.keys()].sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
  const numTables = tags.length;

  let maxPow2 = 1;
  let entrySelector = 0;
  while (maxPow2 * 2 <= numTables) {
    maxPow2 *= 2;
    entrySelector++;
  }
  const searchRange = maxPow2 * 16;
  const rangeShift = numTables * 16 - searchRange;

  // Clone head table with zeroed checkSumAdjustment before computing checksums.
  const tableData = new Map<string, Uint8Array>();
  for (const tag of tags) {
    const raw = font.tables.get(tag)!;
    const copy = raw.slice();
    if (tag === 'head' && copy.length >= 12) {
      copy[8] = 0;
      copy[9] = 0;
      copy[10] = 0;
      copy[11] = 0;
    }
    tableData.set(tag, copy);
  }

  let totalSize = 12 + numTables * 16;
  const offsets = new Map<string, number>();
  for (const tag of tags) {
    offsets.set(tag, totalSize);
    const len = tableData.get(tag)!.length;
    totalSize += (len + 3) & ~3;
  }

  const out = new Uint8Array(totalSize);
  const dv = new DataView(out.buffer);
  dv.setUint32(0, font.sfntVersion, false);
  dv.setUint16(4, numTables, false);
  dv.setUint16(6, searchRange, false);
  dv.setUint16(8, entrySelector, false);
  dv.setUint16(10, rangeShift, false);

  for (let i = 0; i < numTables; i++) {
    const tag = tags[i];
    const data = tableData.get(tag)!;
    const off = offsets.get(tag)!;
    const rec = 12 + i * 16;
    for (let k = 0; k < 4; k++) {
      out[rec + k] = tag.charCodeAt(k) & 0xff;
    }
    dv.setUint32(rec + 4, calcTableChecksum(data), false);
    dv.setUint32(rec + 8, off, false);
    dv.setUint32(rec + 12, data.length, false);
    out.set(data, off);
  }

  const headOffset = offsets.get('head');
  if (headOffset !== undefined) {
    const wholeChecksum = calcTableChecksum(out);
    const adjustment = (0xb1b0afba - wholeChecksum) >>> 0;
    dv.setUint32(headOffset + 8, adjustment, false);
  }

  return out;
}

/**
 * Fix `head.created` and `head.modified` to a deterministic timestamp so
 * builds do not depend on wall-clock time or local timezone.
 */
export function patchHeadTimestamps(
  head: Uint8Array,
  timestamp: bigint = DETERMINISTIC_HEAD_TIMESTAMP
): Uint8Array {
  const copy = head.slice();
  if (copy.length < 36) return copy;
  const dv = new DataView(copy.buffer, copy.byteOffset, copy.byteLength);
  dv.setBigInt64(20, timestamp, false);
  dv.setBigInt64(28, timestamp, false);
  return copy;
}

export interface Os2Patch {
  weightClass: number;
  italic: boolean;
  ascender: number;
  descender: number;
  lineGap: number;
  winAscent: number;
  winDescent: number;
  xHeight: number;
  capHeight: number;
}

/**
 * Patch `OS/2` table so `fsType = 0` (installable embedding), weight, italic flags,
 * and typographic/win metrics are strictly accurate.
 */
export function patchOs2Table(os2: Uint8Array, patch: Os2Patch): Uint8Array {
  const len = Math.max(os2.length, 96);
  const copy = new Uint8Array(len);
  copy.set(os2, 0);
  const dv = new DataView(copy.buffer, copy.byteOffset, copy.byteLength);

  // Ensure OS/2 version >= 4 so sxHeight, sCapHeight, and USE_TYPO_METRICS are valid.
  const curVer = dv.getUint16(0, false);
  if (curVer < 4) dv.setUint16(0, 4, false);

  dv.setUint16(4, patch.weightClass, false); // usWeightClass
  dv.setUint16(8, 0, false); // fsType = 0 (installable embedding)

  let fsSelection = 0x0080; // USE_TYPO_METRICS
  if (patch.italic) fsSelection |= 0x0001;
  if (patch.weightClass >= 700) fsSelection |= 0x0020; // BOLD
  if (!patch.italic && patch.weightClass < 700) fsSelection |= 0x0040; // REGULAR
  dv.setUint16(62, fsSelection, false);

  dv.setInt16(68, Math.round(patch.ascender), false); // sTypoAscender
  dv.setInt16(70, Math.round(patch.descender), false); // sTypoDescender
  dv.setInt16(72, Math.round(patch.lineGap), false); // sTypoLineGap
  dv.setUint16(74, Math.max(0, Math.round(patch.winAscent)), false); // usWinAscent
  dv.setUint16(76, Math.max(0, Math.round(patch.winDescent)), false); // usWinDescent

  dv.setInt16(86, Math.round(patch.xHeight), false); // sxHeight
  dv.setInt16(88, Math.round(patch.capHeight), false); // sCapHeight

  return copy;
}

export function patchHheaMetrics(
  hhea: Uint8Array,
  ascender: number,
  descender: number,
  lineGap: number
): Uint8Array {
  const copy = hhea.slice();
  if (copy.length < 10) return copy;
  const dv = new DataView(copy.buffer, copy.byteOffset, copy.byteLength);
  dv.setInt16(4, Math.round(ascender), false);
  dv.setInt16(6, Math.round(descender), false);
  dv.setInt16(8, Math.round(lineGap), false);
  return copy;
}

function encodeUtf16BE(str: string): Uint8Array {
  const out = new Uint8Array(str.length * 2);
  for (let i = 0; i < str.length; i++) {
    const code = str.charCodeAt(i);
    out[i * 2] = (code >>> 8) & 0xff;
    out[i * 2 + 1] = code & 0xff;
  }
  return out;
}

function encodeMacRomanAscii(str: string): Uint8Array {
  const out = new Uint8Array(str.length);
  for (let i = 0; i < str.length; i++) {
    const code = str.charCodeAt(i);
    out[i] = code < 128 ? code : 0x3f; // '?' fallback for non-ASCII in Mac Roman
  }
  return out;
}

/**
 * Build a deterministic, spec-sorted OpenType `name` table (Format 0) with both
 * Macintosh (platform 1, English) and Windows Unicode BMP (platform 3, en-US) records.
 */
export function buildNameTable(recordsById: Readonly<Record<number, string>>): Uint8Array {
  interface NameEntry {
    platformID: number;
    encodingID: number;
    languageID: number;
    nameID: number;
    bytes: Uint8Array;
  }

  const entries: NameEntry[] = [];
  const ids = Object.keys(recordsById)
    .map(Number)
    .filter((id) => Number.isInteger(id) && typeof recordsById[id] === 'string' && recordsById[id].length > 0)
    .sort((a, b) => a - b);

  for (const nameID of ids) {
    const text = recordsById[nameID];
    // Platform 1 (Macintosh, Roman, English)
    entries.push({
      platformID: 1,
      encodingID: 0,
      languageID: 0,
      nameID,
      bytes: encodeMacRomanAscii(text),
    });
    // Platform 3 (Windows, Unicode BMP, en-US 0x0409)
    entries.push({
      platformID: 3,
      encodingID: 1,
      languageID: 0x0409,
      nameID,
      bytes: encodeUtf16BE(text),
    });
  }

  // OpenType spec requires NameRecords sorted by (platformID, encodingID, languageID, nameID).
  entries.sort(
    (a, b) =>
      a.platformID - b.platformID ||
      a.encodingID - b.encodingID ||
      a.languageID - b.languageID ||
      a.nameID - b.nameID
  );

  const storageOffset = 6 + entries.length * 12;
  let stringTotal = 0;
  for (const e of entries) stringTotal += e.bytes.length;

  const out = new Uint8Array(storageOffset + stringTotal);
  const dv = new DataView(out.buffer);
  dv.setUint16(0, 0, false); // format = 0
  dv.setUint16(2, entries.length, false); // count
  dv.setUint16(4, storageOffset, false); // storageOffset

  let strCursor = 0;
  for (let i = 0; i < entries.length; i++) {
    const e = entries[i];
    const rec = 6 + i * 12;
    dv.setUint16(rec, e.platformID, false);
    dv.setUint16(rec + 2, e.encodingID, false);
    dv.setUint16(rec + 4, e.languageID, false);
    dv.setUint16(rec + 6, e.nameID, false);
    dv.setUint16(rec + 8, e.bytes.length, false);
    dv.setUint16(rec + 10, strCursor, false);
    out.set(e.bytes, storageOffset + strCursor);
    strCursor += e.bytes.length;
  }

  return out;
}
