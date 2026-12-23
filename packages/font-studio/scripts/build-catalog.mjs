/**
 * @license
 * Copyright (c) 2026 Xue Studios LLC
 * SPDX-License-Identifier: Apache-2.0
 */

// Builds data/reference-catalog.json: shape signatures only, never the font files.
//   node scripts/build-catalog.mjs <folder>
// The folder holds <slug>.ttf plus <slug>.json ({ "name": "Roboto" }) for OFL families; the
// @fontsource families this package already installs are added.

import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { loadFontkitOutlines, pkgRoot } from './font-outlines.mjs';

const { JsonReferenceCatalog, buildFontSignatureFromOutlines } = await import('../src/guardrails/similarity.ts');

const folder = process.argv[2];
if (!folder) throw new Error('Usage: node scripts/build-catalog.mjs <folder>');

const sources = readdirSync(folder)
  .filter((f) => f.endsWith('.ttf'))
  .map((f) => ({
    name: JSON.parse(readFileSync(path.join(folder, f.replace(/ttf$/, 'json')), 'utf8')).name,
    file: path.join(folder, f),
  }));

const installed = path.join(pkgRoot, 'node_modules', '@fontsource');
for (const pkg of readdirSync(installed)) {
  const file = path.join(installed, pkg, 'files', `${pkg}-latin-400-normal.woff`);
  if (!existsSync(file)) throw new Error(`Missing ${file}`);
  const { family } = JSON.parse(readFileSync(path.join(installed, pkg, 'metadata.json'), 'utf8'));
  sources.push({ name: family, file });
}

const signatures = sources
  .map(({ name, file }) =>
    buildFontSignatureFromOutlines({
      id: name.toLowerCase().replace(/[^a-z0-9]+/g, '-'),
      name,
      glyphs: loadFontkitOutlines(file),
    })
  )
  .sort((a, b) => (a.id < b.id ? -1 : 1));
if (new Set(signatures.map((s) => s.id)).size !== signatures.length) throw new Error('A family is repeated');

mkdirSync(path.join(pkgRoot, 'data'), { recursive: true });
const out = path.join(pkgRoot, 'data', 'reference-catalog.json');
const json = JSON.stringify(new JsonReferenceCatalog(signatures).toJSON());
writeFileSync(out, `${json}\n`);
console.log(`${signatures.length} fonts, ${(json.length / 1e6).toFixed(1)} MB`);
