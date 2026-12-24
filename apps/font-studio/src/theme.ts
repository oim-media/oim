/**
 * @license
 * Copyright (c) 2026 Xue Studios LLC
 * SPDX-License-Identifier: Apache-2.0
 */
import { flushSync } from 'react-dom';

export type UiTheme = 'light' | 'dark';

export const THEME_STORAGE_KEY = 'oim-font-studio-theme';

export function normalizeTheme(value: string | null | undefined): UiTheme | null {
  if (value === 'dark') return 'dark';
  if (value === 'light') return 'light';
  return null;
}

export function toggleUiTheme(current: UiTheme): UiTheme {
  return current === 'dark' ? 'light' : 'dark';
}

export function readInitialTheme(storage?: Pick<Storage, 'getItem'> | null): UiTheme {
  if (typeof window !== 'undefined') {
    const param = normalizeTheme(new URLSearchParams(window.location.search).get('theme'));
    if (param) return param;
  }
  try {
    const store =
      storage !== undefined
        ? storage
        : typeof window !== 'undefined'
          ? window.localStorage
          : null;
    const saved = store ? normalizeTheme(store.getItem(THEME_STORAGE_KEY)) : null;
    if (saved) return saved;
  } catch {
    // Ignore privacy-mode storage errors
  }
  if (typeof window !== 'undefined' && typeof window.matchMedia === 'function') {
    if (window.matchMedia('(prefers-color-scheme: dark)').matches) return 'dark';
  }
  return 'light';
}

export function persistTheme(theme: UiTheme, storage?: Pick<Storage, 'setItem'> | null): void {
  try {
    const store =
      storage !== undefined
        ? storage
        : typeof window !== 'undefined'
          ? window.localStorage
          : null;
    store?.setItem(THEME_STORAGE_KEY, theme);
  } catch {
    // Ignore quota or privacy-mode errors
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

/** Runs a React update as a crossfade of the page, or plainly where that is unwanted or unsupported. */
export function crossfade(update: () => void): void {
  if (prefersReducedMotion() || typeof document.startViewTransition !== 'function') {
    update();
    return;
  }
  // A skipped transition rejects `ready`: the update still happened.
  document.startViewTransition(() => flushSync(update)).ready.catch(() => {});
}

export function prefersReducedMotion(): boolean {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return false;
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}
