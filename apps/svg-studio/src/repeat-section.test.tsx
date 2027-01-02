/**
 * @license
 * Copyright (c) 2026 Xue Studios LLC
 * SPDX-License-Identifier: Apache-2.0
 */
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, expect, it } from 'vitest';
import App from './App';

afterEach(cleanup);

const rows = () => document.querySelectorAll('[data-testid^="layer-row-"]').length;
const field = (id: string) => document.querySelector<HTMLInputElement>(`#repeat-${id}`)!;

it('repeats the selected layer in a closed ring, and one undo takes all the copies away', async () => {
  render(<App />);
  fireEvent.click(screen.getByText('Ejemplo: Icono Outline'));
  fireEvent.submit(screen.getByTestId('new-document-modal').querySelector('form')!);
  fireEvent.click(screen.getByText(/^(Capas|Layers)$/));
  fireEvent.click(await screen.findByTestId('layer-row-path-3'));
  const before = rows();

  fireEvent.click(screen.getByLabelText(/En anillo|In a ring/));
  // The circle of the sample is at the centre: nothing would be seen.
  expect(screen.getByText(/ya está en el centro|already at the centre/)).toBeTruthy();
  fireEvent.change(field('copies'), { target: { value: '23' } });
  expect(field('rotate').value).toBe('15');
  expect(field('dx').value).toBe('0');

  fireEvent.click(screen.getByRole('button', { name: /Repetir capa|Repeat layer/ }));
  expect(rows()).toBe(before + 23);
  fireEvent.keyDown(window, { key: 'z', ctrlKey: true });
  expect(rows()).toBe(before);
});
