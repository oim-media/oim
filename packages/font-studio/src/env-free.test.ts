/**
 * @license
 * Copyright (c) 2026 Xue Studios LLC
 * SPDX-License-Identifier: Apache-2.0
 */

import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { expect, it } from 'vitest';

function collectSourceFiles(dir: string): string[] {
  const out: string[] = [];
  for (const entry of readdirSync(dir)) {
    const full = join(dir, entry);
    if (statSync(full).isDirectory()) {
      out.push(...collectSourceFiles(full));
    } else if (entry.endsWith('.ts') && !entry.endsWith('.test.ts')) {
      out.push(full);
    }
  }
  return out;
}

// The engine must run cleanly in browsers, Node, and Cloudflare Workers without DOM, network, or fs.
it('engine source files use no DOM, network, or filesystem APIs', () => {
  const srcDir = fileURLToPath(new URL('./', import.meta.url));
  const files = collectSourceFiles(srcDir);
  expect(files.length).toBeGreaterThan(8);

  const forbidden = /\b(document\.|window\.|DOMParser|XMLSerializer|fetch\(|XMLHttpRequest|WebSocket|node:fs|from ['"]fs['"])/;
  const offenders = files.filter((f) => forbidden.test(readFileSync(f, 'utf8')));
  expect(offenders).toEqual([]);

  // Core entrypoint must never import woff2-encoder (kept strictly inside /woff2).
  const woff2Importers = files
    .filter((f) => !f.endsWith('woff2.ts'))
    .filter((f) => /\bwoff2-encoder\b|\bexport\/woff2\.js\b/.test(readFileSync(f, 'utf8')));
  expect(woff2Importers).toEqual([]);
});
