/**
 * @license
 * Copyright (c) 2026 Xue Studios LLC
 * SPDX-License-Identifier: Apache-2.0
 */
import { test } from 'vitest';
import assert from 'node:assert/strict';
import {
  THEME_STORAGE_KEY,
  normalizeTheme,
  persistTheme,
  readStoredTheme,
  toggleUiTheme,
} from './theme';

test('normalizeTheme defaults to light for missing or unknown values', () => {
  assert.equal(normalizeTheme(undefined), 'light');
  assert.equal(normalizeTheme(null), 'light');
  assert.equal(normalizeTheme(''), 'light');
  assert.equal(normalizeTheme('yellow-neon'), 'light');
  assert.equal(normalizeTheme('light'), 'light');
  assert.equal(normalizeTheme('dark'), 'dark');
});

test('toggleUiTheme flips cleanly between light and dark', () => {
  assert.equal(toggleUiTheme('light'), 'dark');
  assert.equal(toggleUiTheme('dark'), 'light');
});

test('readStoredTheme and persistTheme round-trip using storage interface', () => {
  const map = new Map<string, string>();
  const mockStorage = {
    getItem: (key: string) => map.get(key) ?? null,
    setItem: (key: string, value: string) => {
      map.set(key, value);
    },
  };

  assert.equal(readStoredTheme(mockStorage), 'light');
  persistTheme('dark', mockStorage);
  assert.equal(map.get(THEME_STORAGE_KEY), 'dark');
  assert.equal(readStoredTheme(mockStorage), 'dark');
  persistTheme('light', mockStorage);
  assert.equal(readStoredTheme(mockStorage), 'light');
});

test('readStoredTheme falls back to light when storage throws', () => {
  const brokenStorage = {
    getItem: () => {
      throw new Error('blocked');
    },
  };
  assert.equal(readStoredTheme(brokenStorage), 'light');
});
