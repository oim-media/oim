/**
 * @license
 * Copyright (c) 2026 Xue Studios LLC
 * SPDX-License-Identifier: Apache-2.0
 */
import { readFileSync } from 'node:fs';
import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

const catalog = JSON.parse(
  readFileSync(new URL('../../packages/font-studio/data/reference-catalog.json', import.meta.url), 'utf8')
) as { signatures: { name: string }[] };

export default defineConfig({
  // The About dialog names these fonts; importing the catalog there would load its 3.9 MB.
  define: { __REFERENCE_FONTS__: JSON.stringify(catalog.signatures.map((s) => s.name)) },
  plugins: [react(), tailwindcss()],
  worker: {
    format: 'es',
  },
  test: {
    environment: 'happy-dom',
    setupFiles: ['src/test-setup.ts'],
    // The tests run the real engine, several seconds each on a busy computer.
    testTimeout: 20_000,
  },
});
