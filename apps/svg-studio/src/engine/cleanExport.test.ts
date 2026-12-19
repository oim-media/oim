/**
 * @license
 * Copyright (c) 2026 Xue Studios LLC
 * SPDX-License-Identifier: Apache-2.0
 */
// @vitest-environment node
import { expect, it } from 'vitest';
import { toCleanSvg } from './cleanExport';

it('bakes groups and transforms into plain paths', () => {
  const r = toCleanSvg('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 20 20"><g transform="translate(5 5)"><rect width="4" height="4" fill="#f00"/></g></svg>');
  expect(r.ok).toBe(true);
  if (r.ok) {
    expect(r.xml).not.toMatch(/transform=|<g\b|<rect\b/);
    expect(r.xml).toMatch(/<path\b/);
  }
});

it('refuses what OIM cannot draw, with the reason', () => {
  const r = toCleanSvg('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 20 20"><text>hi</text></svg>');
  expect(r.ok).toBe(false);
  if (!r.ok) expect(r.reason).toMatch(/text/i);
});
