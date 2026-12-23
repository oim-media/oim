/**
 * @license
 * Copyright (c) 2026 Xue Studios LLC
 * SPDX-License-Identifier: Apache-2.0
 */
import { readFileSync } from 'node:fs';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import App from './App';
import { createStudioDocument } from './document';
import { createMemoryStorage } from './storage';
import {
  THEME_STORAGE_KEY,
  persistTheme,
  readInitialTheme,
} from './theme';

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  document.documentElement.classList.remove('dark');
  delete document.documentElement.dataset.theme;
});

describe('Hito 4 — Themes, localization, keyboard focus, and reduced motion', () => {
  it('toggles light and dark theme, persists preference, and honors prefers-color-scheme', () => {
    const doc = createStudioDocument({ family: 'Orilla Tema' });
    const storage = createMemoryStorage([doc]);

    render(<App storage={storage} initialDocument={doc} locale="es" initialTheme="light" />);
    expect(document.documentElement.classList.contains('dark')).toBe(false);

    const toggle = screen.getByRole('button', { name: 'Cambiar a modo oscuro' });
    fireEvent.click(toggle);

    expect(document.documentElement.classList.contains('dark')).toBe(true);
    expect(document.documentElement.dataset.theme).toBe('dark');
    expect(screen.getByRole('button', { name: 'Cambiar a modo claro' })).toBeTruthy();

    // Persistence round-trip via storage
    const mem = new Map<string, string>();
    const fakeStore = {
      getItem: (k: string) => mem.get(k) ?? null,
      setItem: (k: string, v: string) => {
        mem.set(k, v);
      },
    };
    persistTheme('dark', fakeStore);
    expect(mem.get(THEME_STORAGE_KEY)).toBe('dark');
    expect(readInitialTheme(fakeStore)).toBe('dark');

    // Respects OS dark preference when storage is empty
    mem.clear();
    vi.spyOn(window, 'matchMedia').mockImplementation(
      (query: string) =>
        ({
          matches: query.includes('prefers-color-scheme: dark'),
          media: query,
          onchange: null,
          addListener: () => {},
          removeListener: () => {},
          addEventListener: () => {},
          removeEventListener: () => {},
          dispatchEvent: () => false,
        }) as MediaQueryList
    );
    expect(readInitialTheme(fakeStore)).toBe('dark');
  });

  it('renders complete English UI across main screen, export dialog, and glyph editor', async () => {
    const doc = createStudioDocument({ family: 'Orilla EN' });
    const storage = createMemoryStorage([doc]);

    render(<App storage={storage} initialDocument={doc} locale="en" initialTheme="light" />);
    expect(document.documentElement.lang).toBe('en');
    expect(screen.getByRole('heading', { name: 'Settings' })).toBeTruthy();
    expect(screen.getByLabelText('Vertical stem')).toBeTruthy();

    // Export dialog in English
    fireEvent.click(screen.getByRole('button', { name: 'Export' }));
    const dialog = await screen.findByRole('dialog');
    expect(dialog.textContent).toContain('Export font');
    expect(dialog.textContent).toContain('Private use');
    expect(dialog.textContent).toContain('Export ZIP');
    fireEvent.keyDown(window, { key: 'Escape' });

    // Glyph editor in English
    fireEvent.click(document.querySelector('button[data-glyph="R"]')!);
    await waitFor(() => expect(screen.getByText('Letter R')).toBeTruthy());
    expect(screen.getByRole('button', { name: 'Move' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Calculate spacing' })).toBeTruthy();
  });

  it('moves focus into ExportDialog, traps Tab inside it, and restores focus to Export button on close', async () => {
    const doc = createStudioDocument({ family: 'Orilla Foco' });
    const storage = createMemoryStorage([doc]);

    render(<App storage={storage} initialDocument={doc} locale="es" initialTheme="light" />);
    const exportBtn = screen.getByRole('button', { name: 'Exportar' });
    exportBtn.focus();
    expect(document.activeElement).toBe(exportBtn);

    fireEvent.click(exportBtn);
    const dialog = await screen.findByRole('dialog');
    expect(dialog.contains(document.activeElement)).toBe(true);

    // Tab from the last focusable button wraps back to the first element inside dialog
    const submitBtn = screen.getByRole('button', { name: 'Exportar ZIP' });
    submitBtn.focus();
    fireEvent.keyDown(window, { key: 'Tab' });
    expect(dialog.contains(document.activeElement)).toBe(true);
    expect(document.activeElement).not.toBe(submitBtn);

    // Shift+Tab from the first focusable element wraps back to the last inside dialog
    const closeIconBtn = dialog.querySelector('button[aria-label="Cerrar"]') as HTMLButtonElement;
    closeIconBtn.focus();
    fireEvent.keyDown(window, { key: 'Tab', shiftKey: true });
    expect(document.activeElement).toBe(submitBtn);

    // Escape closes dialog and restores focus to the Export trigger button
    fireEvent.keyDown(window, { key: 'Escape' });
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(document.activeElement).toBe(exportBtn);
  });

  it('closes the family menu on Escape and restores focus to the family button', async () => {
    const doc = createStudioDocument({ family: 'Orilla Menu' });
    const storage = createMemoryStorage([doc]);

    render(<App storage={storage} initialDocument={doc} locale="es" initialTheme="light" />);
    const trigger = screen.getByRole('button', { name: /Orilla Menu/ });
    trigger.focus();
    fireEvent.click(trigger);

    const menu = await screen.findByRole('menu');
    expect(menu.contains(document.activeElement)).toBe(true);

    fireEvent.keyDown(document, { key: 'Escape' });
    await waitFor(() => expect(screen.queryByRole('menu')).toBeNull());
    expect(document.activeElement).toBe(trigger);
  });

  it('includes prefers-reduced-motion rules and visible focus-visible styles in CSS', () => {
    const css = readFileSync('src/index.css', 'utf8');
    expect(css).toContain('prefers-reduced-motion: reduce');
    expect(css).toContain(':focus-visible');
    expect(css).toContain('min-height: 44px');
  });
});
