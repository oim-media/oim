/**
 * @license
 * Copyright (c) 2026 Xue Studios LLC
 * SPDX-License-Identifier: Apache-2.0
 */

// Relative import, like the player's other shared modules: '@oim-media/core' pulls
// in the whole index and zod with it (see bundle-size.test.js).
import { EMBEDDED_FONT_NAME, EMBEDDED_FONT_MAX_BYTES } from '../../../core/src/embeddedFonts.js';

/**
 * Fonts shipped inside the .oim (contract 1.3.0).
 *
 * Each family is registered under its own name (`oim-<hash>-Family`), never
 * under the family's real name: a FontFace added to `document` is global, and
 * a subset registered as "Lora" would strip the characters from the host
 * page's own Lora text.
 */

export interface EmbeddedFontEntry {
  family: string;
  name: string;
  weight: number;
  style: 'normal' | 'italic';
  /** 1.27.0: "woff" is what writers emit; "woff2" is read forever. */
  format: 'woff' | 'woff2';
  data: string;
}

const MAX_BASE64 = Math.ceil(EMBEDDED_FONT_MAX_BYTES / 3) * 4;

const MAGIC = { woff: 'wOFF', woff2: 'wOF2' } as const;

// data is interpolated into url(data:...;base64,...): anything outside the alphabet could close the url().
const STRICT_BASE64 = /^[A-Za-z0-9+/]*={0,2}$/;

function hasMagic(base64: string, format: 'woff' | 'woff2'): boolean {
  try {
    return atob(base64.slice(0, 8)).startsWith(MAGIC[format]);
  } catch (_) {
    return false;
  }
}

/** The entries of `metadata.fonts` that are safe to register. The rest are dropped. */
export function readEmbeddedFonts(metadata: any): EmbeddedFontEntry[] {
  const list = metadata && Array.isArray(metadata.fonts) ? metadata.fonts : [];
  const out: EmbeddedFontEntry[] = [];
  for (const f of list) {
    if (!f || typeof f !== 'object') continue;
    if ((f.format !== 'woff' && f.format !== 'woff2') || typeof f.family !== 'string' || typeof f.data !== 'string') continue;
    if (typeof f.name !== 'string' || !EMBEDDED_FONT_NAME.test(f.name)) continue;
    if (f.style !== 'normal' && f.style !== 'italic') continue;
    if (typeof f.weight !== 'number' || f.weight < 100 || f.weight > 900) continue;
    if (f.data.length > MAX_BASE64 || f.data.length % 4 !== 0 || !STRICT_BASE64.test(f.data)) continue;
    if (!hasMagic(f.data, f.format)) continue;
    out.push({ family: f.family, name: f.name, weight: f.weight, style: f.style, format: f.format, data: f.data });
  }
  return out;
}

/** Variants already added, per font set. */
const NO_FONT_SET = {};
const registered = new WeakMap<object, Map<string, Promise<boolean>>>();

type MakeFace = (name: string, source: string, descriptors: FontFaceDescriptors) => FontFace;

/**
 * Registers the fonts and returns family -> internal name. A font that fails
 * to load is left out, so its layers fall back to asking Google.
 */
export async function registerEmbeddedFonts(
  entries: EmbeddedFontEntry[],
  fonts: Pick<FontFaceSet, 'add'> = document.fonts,
  make: MakeFace = (name, source, descriptors) => new FontFace(name, source, descriptors)
): Promise<Map<string, string>> {
  const map = new Map<string, string>();
  // Test DOMs without document.fonts pass undefined: they share one record.
  const owner: object = fonts ?? NO_FONT_SET;
  let done = registered.get(owner);
  if (!done) { done = new Map(); registered.set(owner, done); }
  const known = done;
  await Promise.all(entries.map(async (e) => {
    // A FontFace stays in the set for the life of the page: adding it again on
    // every mount (a gallery scrolled up and down) piled up copies until the tab ran out of memory.
    const key = `${e.name}|${e.weight}|${e.style}|${e.format}`;
    let loaded = known.get(key);
    if (!loaded) {
      loaded = (async () => {
        try {
          const face = make(e.name, `url(data:font/${e.format};base64,${e.data})`, { weight: String(e.weight), style: e.style });
          await face.load();
          fonts.add(face);
          return true;
        } catch (_) {
          // Left out on purpose: the layer keeps its family name and asks Google.
          known.delete(key);
          return false;
        }
      })();
      known.set(key, loaded);
    }
    if (await loaded) map.set(e.family, e.name);
  }));
  return map;
}

/** The CSS font-family of a layer: the embedded name first, the real family as fallback. */
export function embeddedFontFamily(family: string, map: Map<string, string>): string | null {
  const name = map.get(family);
  return name ? `'${name}', '${family}', sans-serif` : null;
}
