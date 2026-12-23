/**
 * @license
 * Copyright (c) 2026 Xue Studios LLC
 * SPDX-License-Identifier: Apache-2.0
 */
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import App from './App';

afterEach(cleanup);

const layers = () => document.querySelectorAll('[data-testid^="layer-row-"]');

it('the header opens the licences, and Delete does not reach the drawing behind', async () => {
  render(<App />);
  // The app starts on the new-document dialog: take the sample icon.
  fireEvent.click(screen.getByText('Ejemplo: Icono Outline'));
  fireEvent.submit(screen.getByTestId('new-document-modal').querySelector('form')!);
  fireEvent.click(screen.getByText(/^(Capas|Layers)$/));
  await vi.waitFor(() => expect(layers().length).toBeGreaterThan(0));
  const before = layers().length;
  fireEvent.click(layers()[0]);

  fireEvent.click(screen.getByRole('button', { name: /Acerca de y licencias|About and licences/ }));
  const dialog = document.querySelector('dialog')!;
  expect(dialog.open).toBe(true);
  expect(dialog.querySelector('a[href="/licenses.txt"]')).not.toBeNull();
  fireEvent.keyDown(dialog, { key: 'Delete' });
  expect(layers().length).toBe(before);

  dialog.close();
  fireEvent(dialog, new Event('close'));
  expect(document.querySelector('dialog')).toBeNull();
  // The same key does delete it once the dialog is gone.
  fireEvent.keyDown(document.body, { key: 'Delete' });
  expect(layers().length).toBe(before - 1);
});
