/**
 * @license
 * Copyright (c) 2026 Xue Studios LLC
 * SPDX-License-Identifier: Apache-2.0
 */

import { zlibSync } from 'fflate';
import type { FontProject } from '../schema/types.js';
import { MAX_EXPORT_BYTES, exportOtf, type ExportOtfOptions } from './otf.js';
import { calcTableChecksum } from './sfnt.js';

const WOFF_SIGNATURE = 0x774f4646; // 'wOFF'
const WOFF_HEADER_SIZE = 44;
const WOFF_DIR_ENTRY_SIZE = 20;

export interface ExportWoffResult {
  woff: Uint8Array;
  otf: Uint8Array;
  glyphOrder: string[];
}

interface RawSfntEntry {
  tag: string;
  checksum: number;
  data: Uint8Array;
}

function readSfntEntries(sfnt: Uint8Array): { flavor: number; entries: RawSfntEntry[] } {
  if (sfnt.length < 12) {
    throw new Error('Cannot encode WOFF: SFNT input is too short');
  }
  const dv = new DataView(sfnt.buffer, sfnt.byteOffset, sfnt.byteLength);
  const flavor = dv.getUint32(0, false);
  const numTables = dv.getUint16(4, false);
  if (12 + numTables * 16 > sfnt.length) {
    throw new Error('Cannot encode WOFF: SFNT table directory is truncated');
  }

  const entries: RawSfntEntry[] = [];
  for (let i = 0; i < numTables; i++) {
    const rec = 12 + i * 16;
    const tag = String.fromCharCode(sfnt[rec], sfnt[rec + 1], sfnt[rec + 2], sfnt[rec + 3]);
    const checksum = dv.getUint32(rec + 4, false);
    const offset = dv.getUint32(rec + 8, false);
    const length = dv.getUint32(rec + 12, false);
    if (offset + length > sfnt.length) {
      throw new Error(`Cannot encode WOFF: SFNT table "${tag}" extends past EOF`);
    }
    const data = sfnt.slice(offset, offset + length);
    entries.push({ tag, checksum: checksum || calcTableChecksum(data), data });
  }

  entries.sort((a, b) => (a.tag < b.tag ? -1 : a.tag > b.tag ? 1 : 0));
  return { flavor, entries };
}

/**
 * Deterministically wrap a valid OpenType/SFNT binary into WOFF 1.0 using
 * `fflate.zlibSync`. Runs in browsers, Node, and Cloudflare Workers.
 */
export function encodeWoff(otf: Uint8Array): Uint8Array {
  const { flavor, entries } = readSfntEntries(otf);
  const numTables = entries.length;

  let totalSfntSize = 12 + numTables * 16;
  const prepared: Array<{
    tag: string;
    origChecksum: number;
    origLength: number;
    payload: Uint8Array;
  }> = [];

  for (const entry of entries) {
    totalSfntSize += (entry.data.length + 3) & ~3;
    const compressed = zlibSync(entry.data, { level: 9 });
    // WOFF 1.0 spec: store compressed only if strictly smaller than original.
    const payload = compressed.length < entry.data.length ? compressed : entry.data;
    prepared.push({
      tag: entry.tag,
      origChecksum: entry.checksum,
      origLength: entry.data.length,
      payload,
    });
  }

  let cursor = WOFF_HEADER_SIZE + numTables * WOFF_DIR_ENTRY_SIZE;
  const offsets: number[] = [];
  for (const item of prepared) {
    offsets.push(cursor);
    cursor += (item.payload.length + 3) & ~3;
  }

  if (cursor > MAX_EXPORT_BYTES) {
    throw new Error(
      `Exported WOFF size (${cursor} bytes) exceeds 2 MB limit (${MAX_EXPORT_BYTES} bytes)`
    );
  }

  const out = new Uint8Array(cursor);
  const dv = new DataView(out.buffer);

  // WOFF 1.0 Header (44 bytes)
  dv.setUint32(0, WOFF_SIGNATURE, false);
  dv.setUint32(4, flavor, false);
  dv.setUint32(8, cursor, false);
  dv.setUint16(12, numTables, false);
  dv.setUint16(14, 0, false); // reserved
  dv.setUint32(16, totalSfntSize, false);
  dv.setUint16(20, 1, false); // majorVersion
  dv.setUint16(22, 0, false); // minorVersion
  // metaOffset..privLength remain 0

  for (let i = 0; i < numTables; i++) {
    const item = prepared[i];
    const off = offsets[i];
    const rec = WOFF_HEADER_SIZE + i * WOFF_DIR_ENTRY_SIZE;
    for (let k = 0; k < 4; k++) {
      out[rec + k] = item.tag.charCodeAt(k) & 0xff;
    }
    dv.setUint32(rec + 4, off, false);
    dv.setUint32(rec + 8, item.payload.length, false);
    dv.setUint32(rec + 12, item.origLength, false);
    dv.setUint32(rec + 16, item.origChecksum, false);
    out.set(item.payload, off);
  }

  return out;
}

/**
 * Export a FontProject directly to deterministic OTF + WOFF 1.0.
 */
export function exportWoff(project: FontProject, options: ExportOtfOptions = {}): ExportWoffResult {
  const { otf, glyphOrder } = exportOtf(project, options);
  const woff = encodeWoff(otf);
  return { woff, otf, glyphOrder };
}
