/**
 * @license
 * Copyright (c) 2026 Xue Studios LLC
 * SPDX-License-Identifier: Apache-2.0
 */

/**
 * Optional WOFF2 encoder entrypoint (`@oim-media/font-studio/woff2`).
 *
 * Runtime notes:
 * - Supported in browsers and Node.js without any network access (WASM is bundled inline).
 * - NOT supported in Cloudflare Workers, because `woff2-encoder` calls
 *   `WebAssembly.instantiate` on runtime bytes. Keep Workers on the core
 *   entrypoint (OTF + WOFF).
 * - Web applications with a strict Content-Security-Policy need `'wasm-unsafe-eval'`
 *   in `script-src` when importing `/woff2`.
 */

import { compress } from 'woff2-encoder';
import type { FontProject } from '../schema/types.js';
import { MAX_EXPORT_BYTES, exportOtf, type ExportOtfOptions } from './otf.js';

export interface ExportWoff2Result {
  woff2: Uint8Array;
  otf: Uint8Array;
  glyphOrder: string[];
}

/**
 * Encode a valid OpenType/SFNT binary into WOFF2 using the offline bundled
 * `woff2-encoder` WebAssembly module.
 */
export async function encodeWoff2(otf: Uint8Array): Promise<Uint8Array> {
  if (otf.byteLength < 12) {
    throw new Error('Cannot encode WOFF2: SFNT input is too short');
  }
  const dv = new DataView(otf.buffer, otf.byteOffset, otf.byteLength);
  const sfntVersion = dv.getUint32(0, false);
  if (sfntVersion !== 0x4f54544f && sfntVersion !== 0x00010000) {
    throw new Error(`Cannot encode WOFF2: unsupported SFNT version 0x${sfntVersion.toString(16)}`);
  }

  const encoded = await compress(otf);
  const woff2 = encoded instanceof Uint8Array ? encoded : new Uint8Array(encoded);
  if (
    woff2.byteLength < 4 ||
    woff2[0] !== 0x77 ||
    woff2[1] !== 0x4f ||
    woff2[2] !== 0x46 ||
    woff2[3] !== 0x32
  ) {
    throw new Error('WOFF2 encoder returned invalid binary (missing "wOF2" signature)');
  }
  if (woff2.byteLength > MAX_EXPORT_BYTES) {
    throw new Error(
      `Exported WOFF2 size (${woff2.byteLength} bytes) exceeds 2 MB limit (${MAX_EXPORT_BYTES} bytes)`
    );
  }
  return woff2;
}

/**
 * Export a FontProject to deterministic OTF + WOFF2.
 */
export async function exportWoff2(
  project: FontProject,
  options: ExportOtfOptions = {}
): Promise<ExportWoff2Result> {
  const { otf, glyphOrder } = exportOtf(project, options);
  const woff2 = await encodeWoff2(otf);
  return { woff2, otf, glyphOrder };
}
