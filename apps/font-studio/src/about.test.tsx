/**
 * @license
 * Copyright (c) 2026 Xue Studios LLC
 * SPDX-License-Identifier: Apache-2.0
 */
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, expect, it } from 'vitest';
import App from './App';
import { createStudioDocument } from './document';
import { createMemoryStorage } from './storage';

afterEach(cleanup);

const open = (locale: 'es' | 'en') => {
  const doc = createStudioDocument({ family: 'Uno', charset: 'spanish' });
  render(<App storage={createMemoryStorage([doc])} initialDocument={doc} locale={locale} />);
};

it('the header opens the licences and the fonts it compares with', () => {
  open('es');
  fireEvent.click(screen.getByRole('button', { name: 'Acerca de y licencias' }));
  const dialog = screen.getByRole('dialog') as HTMLDialogElement;
  expect(dialog.open).toBe(true);
  expect(dialog.querySelector('a[href="/licenses.txt"]')).not.toBeNull();
  expect(dialog.textContent).toContain('exportarla (98)');
  expect(dialog.textContent).toContain('Abril Fatface, Albert Sans');
  fireEvent.click(screen.getByRole('button', { name: 'Cerrar' }));
  expect(document.querySelector('dialog')).toBeNull();
});

it('the font menu opens it too, for phones', () => {
  open('en');
  fireEvent.click(screen.getByRole('button', { name: /Uno/ }));
  fireEvent.click(screen.getByRole('menuitem', { name: 'About and licences' }));
  expect(screen.getByRole('dialog').textContent).toContain('The fonts you design are yours');
});
