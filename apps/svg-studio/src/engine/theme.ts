/**
 * @license
 * Copyright (c) 2026 Xue Studios LLC
 * SPDX-License-Identifier: Apache-2.0
 */
export type UiTheme = 'light' | 'dark';

export const THEME_STORAGE_KEY = 'oim-svg-studio-theme';

export function normalizeTheme(value: string | null | undefined): UiTheme {
  return value === 'dark' ? 'dark' : 'light';
}

export function toggleUiTheme(current: UiTheme): UiTheme {
  return current === 'dark' ? 'light' : 'dark';
}

export function readStoredTheme(
  storage?: Pick<Storage, 'getItem'> | null
): UiTheme {
  try {
    const store =
      storage !== undefined
        ? storage
        : typeof window !== 'undefined'
          ? window.localStorage
          : null;
    if (!store) return 'light';
    return normalizeTheme(store.getItem(THEME_STORAGE_KEY));
  } catch {
    return 'light';
  }
}

export function persistTheme(
  theme: UiTheme,
  storage?: Pick<Storage, 'setItem'> | null
): void {
  try {
    const store =
      storage !== undefined
        ? storage
        : typeof window !== 'undefined'
          ? window.localStorage
          : null;
    if (!store) return;
    store.setItem(THEME_STORAGE_KEY, theme);
  } catch {
    // Ignore storage quota or privacy-mode errors
  }
}

export function applyThemeToDocument(
  theme: UiTheme,
  doc: Document | null = typeof document !== 'undefined' ? document : null
): void {
  if (!doc) return;
  doc.documentElement.classList.toggle('dark', theme === 'dark');
  doc.documentElement.dataset.theme = theme;
}
