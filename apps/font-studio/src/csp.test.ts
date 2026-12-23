/**
 * @license
 * Copyright (c) 2026 Xue Studios LLC
 * SPDX-License-Identifier: Apache-2.0
 */
// @vitest-environment node
import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';

it('locks CSP to self-only connections with no Google domains or unsafe-eval', () => {
  const html = readFileSync('index.html', 'utf8');
  const csp = /http-equiv="Content-Security-Policy" content="([^"]+)"/.exec(html)?.[1] ?? '';
  expect(csp).toContain("default-src 'self'");
  expect(csp).toContain("connect-src 'self';");
  expect(csp).not.toContain('fonts.googleapis.com');
  expect(csp).not.toContain('fonts.gstatic.com');
  expect(csp).not.toContain('cdn.jsdelivr.net');
  const tokens = csp.split(/[\s;]+/);
  expect(tokens).not.toContain("'unsafe-eval'");
  expect(tokens.filter((t) => t.includes('*') || t.startsWith('http:'))).toEqual([]);
});
