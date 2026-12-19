/**
 * @license
 * Copyright (c) 2026 Xue Studios LLC
 * SPDX-License-Identifier: Apache-2.0
 */

const TTF_URL = /url\((https:\/\/fonts\.gstatic\.com\/[^)\s]+\.ttf)\)/;

/**
 * The TTF of a Google Fonts family. Without a browser User-Agent, Google's CSS API
 * answers with TTF links, which opentype.js reads (it does not read woff2).
 */
export async function fetchFontTtf(family: string, weight: number, fetchImpl: typeof fetch = fetch): Promise<ArrayBuffer> {
  const fail = (why: string) => new Error(`Could not load the font "${family}" (${why})`);
  const cssUrl = `https://fonts.googleapis.com/css2?family=${encodeURIComponent(family).replace(/%20/g, "+")}:wght@${weight}`;
  const cssRes = await fetchImpl(cssUrl);
  if (!cssRes.ok) throw fail(`HTTP ${cssRes.status}`);
  const ttf = (await cssRes.text()).match(TTF_URL)?.[1];
  if (!ttf) throw fail("no TTF file for that weight");
  const fontRes = await fetchImpl(ttf);
  if (!fontRes.ok) throw fail(`HTTP ${fontRes.status}`);
  return fontRes.arrayBuffer();
}
