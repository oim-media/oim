/**
 * @license
 * Copyright (c) 2026 Xue Studios LLC
 * SPDX-License-Identifier: Apache-2.0
 */
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import App from './App';
import { createStudioDocument, type StudioDocument } from './document';
import { executeEngineRequestAsync } from './engine.worker';
import { createMemoryStorage } from './storage';

afterEach(cleanup);
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
const openLetterR = async () => {
  const doc = createStudioDocument({ family: 'Uno', charset: 'spanish' });
  const st = createMemoryStorage([doc]);
  render(<App storage={st} initialDocument={doc} locale="es" autosaveDebounceMs={5} onDownloadFile={() => {}} />);
  await wait(300);
  fireEvent.click(document.querySelector('[data-glyph="R"]')!);
  await wait(200);
  return { st, doc };
};
const outline = async (st: { get(id: string): Promise<StudioDocument | null | undefined> }, id: string) =>
  JSON.stringify((await st.get(id))!.weights[400].glyphs.R.contours);
const openExport = () => {
  fireEvent.click(screen.getByRole('button', { name: 'Exportar' }));
  const close = screen.getByRole('dialog').querySelector<HTMLButtonElement>('button[type="button"]')!;
  close.focus();
  return close;
};

it('Escape on a button of the export dialog closes the dialog and keeps the letter open', async () => {
  await openLetterR();
  fireEvent.keyDown(openExport(), { key: 'Escape' });
  await wait(100);
  expect({ dialog: !!document.querySelector('[aria-modal="true"]'), letter: !!document.querySelector('[data-node-index]') })
    .toEqual({ dialog: false, letter: true });
});

it('keys pressed in the export dialog do not change the letter behind it', async () => {
  const { st, doc } = await openLetterR();
  const node = document.querySelector('[data-node-index="3"]')!;
  fireEvent.pointerDown(node, { pointerId: 1, button: 0 });
  fireEvent.pointerUp(node, { pointerId: 1, button: 0 });
  await wait(100);
  const before = await outline(st, doc.id);
  const close = openExport();
  fireEvent.keyDown(close, { key: 'ArrowLeft' });
  fireEvent.keyDown(close, { key: 'Delete' });
  await wait(500);
  expect(await outline(st, doc.id)).toBe(before);
});

it('any point can be selected and moved with the keyboard alone', async () => {
  const { st, doc } = await openLetterR();
  const node = document.querySelector<SVGElement>('[data-node-index="3"]')!;
  expect(node.getAttribute('tabindex')).toBe('0');
  expect(node.getAttribute('aria-label')).toBeTruthy();
  const at = async () => (await st.get(doc.id))!.weights[400].glyphs.R.contours[0].commands[3] as { x: number };
  const x = (await at()).x;
  fireEvent.keyDown(node, { key: 'Enter' });
  await wait(50);
  fireEvent.keyDown(document.querySelector('[data-node-index="3"]')!, { key: 'ArrowLeft' });
  await vi.waitFor(async () => expect((await at()).x).toBe(x - 1), 5000);
});

it('dropping a slider never says there are no notices while there are some', async () => {
  const doc = createStudioDocument({ family: 'Uno', charset: 'spanish' });
  const r = doc.weights[400].glyphs.R;
  r.handEdited = true;
  (r.contours[0].commands[0] as { y: number }).y = -420;
  const st = createMemoryStorage([doc]);
  // Validation answers late, as it does on a slow computer.
  const slow: typeof executeEngineRequestAsync = async (req) => {
    if (req.type === 'validate') await wait(80);
    return executeEngineRequestAsync(req);
  };
  render(<App storage={st} engineExecutor={slow} initialDocument={doc} locale="es" autosaveDebounceMs={5} onDownloadFile={() => {}} />);
  await wait(400);
  const header = document.querySelector('header')!;
  expect(header.textContent).toMatch(/\d+ avisos?/);
  const seen = new Set<string>();
  const mo = new MutationObserver(() => seen.add(/Sin avisos/.test(header.textContent ?? '') ? 'none' : 'some'));
  mo.observe(header, { subtree: true, childList: true, characterData: true });
  const slider = screen.getByLabelText('Grosor vertical');
  fireEvent.pointerDown(slider);
  fireEvent.change(slider, { target: { value: '100' } });
  fireEvent.pointerUp(slider);
  await wait(500);
  mo.disconnect();
  expect(seen.has('none')).toBe(false);
});
