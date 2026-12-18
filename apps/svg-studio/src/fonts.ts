/**
 * @license
 * Copyright (c) 2026 Xue Studios LLC
 * SPDX-License-Identifier: Apache-2.0
 */
import { parse, type Font } from "opentype.js";

const CSS2 = "https://fonts.googleapis.com/css2";
const FILE = /url\((https:\/\/fonts\.gstatic\.com\/[^)\s'"]+\.woff2)\)/;

/**
 * Google fonts for lettering, fetched by the browser itself (no proxy of ours to abuse).
 * Browsers get woff2; opentype.js reads TrueType, so the file is decompressed here.
 */
export function createFontLoader(fetchImpl: typeof fetch = fetch) {
  const cache = new Map<string, Promise<Font>>();

  const load = async (family: string, weight: number): Promise<Font> => {
    const q = `family=${encodeURIComponent(family.trim()).replace(/%20/g, "+")}:wght@${weight}&display=swap`;
    const css = await fetchImpl(`${CSS2}?${q}`);
    if (!css.ok) throw new Error(`Google Fonts has no "${family}" (${css.status})`);
    const url = FILE.exec(await css.text())?.[1];
    if (!url) throw new Error(`No woff2 file for "${family}"`);
    const file = await fetchImpl(url);
    if (!file.ok) throw new Error(`Could not download "${family}" (${file.status})`);
    // The decoder (~300 KB of WASM) loads only when the first font is needed.
    const { default: decompress } = await import("woff2-encoder/decompress");
    const ttf = await decompress(new Uint8Array(await file.arrayBuffer()));
    return parse(ttf.buffer.slice(ttf.byteOffset, ttf.byteOffset + ttf.byteLength) as ArrayBuffer);
  };

  return (family: string, weight: number): Promise<Font> => {
    const key = `${family}:${weight}`;
    let p = cache.get(key);
    if (!p) {
      p = load(family, weight);
      p.catch(() => cache.delete(key));
      cache.set(key, p);
    }
    return p;
  };
}

export const loadFont = createFontLoader();
