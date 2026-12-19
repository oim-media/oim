/**
 * @license
 * Copyright (c) 2026 Xue Studios LLC
 * SPDX-License-Identifier: Apache-2.0
 */

const FACE = /@font-face\s*{([^}]*)}/g;
const TTF_URL = /url\((https:\/\/fonts\.gstatic\.com\/[^)\s]+\.ttf)\)/;
const ALL_WEIGHTS = "100,200,300,400,500,600,700,800,900";

/**
 * The TTF of a Google Fonts family at the weight it has nearest to the one asked for
 * (Bebas Neue only exists at 400). Google's v1 CSS API lists the weights that exist
 * and, without a browser User-Agent, links TTF files, which opentype.js reads.
 */
export async function loadFontTtf(
  family: string,
  weight: number,
  fetchImpl: typeof fetch = fetch
): Promise<{ ttf: ArrayBuffer; weight: number }> {
  const fail = (why: string) => new Error(`Could not load the font "${family}" (${why})`);
  const cssUrl = `https://fonts.googleapis.com/css?family=${encodeURIComponent(family).replace(/%20/g, "+")}:${ALL_WEIGHTS}`;
  const cssRes = await fetchImpl(cssUrl);
  if (!cssRes.ok) throw fail(`HTTP ${cssRes.status}`);
  const faces = [...(await cssRes.text()).matchAll(FACE)].flatMap(([, body]) => {
    const url = body.match(TTF_URL)?.[1];
    const w = Number(body.match(/font-weight:\s*(\d+)/)?.[1] ?? 400);
    return url && !/font-style:\s*italic/.test(body) ? [{ url, weight: w }] : [];
  });
  if (faces.length === 0) throw fail("no TTF file");
  const best = faces.reduce((a, b) => (Math.abs(b.weight - weight) < Math.abs(a.weight - weight) ? b : a));
  const fontRes = await fetchImpl(best.url);
  if (!fontRes.ok) throw fail(`HTTP ${fontRes.status}`);
  return { ttf: await fontRes.arrayBuffer(), weight: best.weight };
}

/** The TTF of a Google Fonts family, at the nearest weight it has. */
export async function fetchFontTtf(family: string, weight: number, fetchImpl: typeof fetch = fetch): Promise<ArrayBuffer> {
  return (await loadFontTtf(family, weight, fetchImpl)).ttf;
}
