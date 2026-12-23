/**
 * @license
 * Copyright (c) 2026 Xue Studios LLC
 * SPDX-License-Identifier: Apache-2.0
 */
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { JsonReferenceCatalog } from '@oim-media/font-studio';
import { afterEach, expect, it } from 'vitest';
import App from './App';
import { createStudioDocument, type StudioDocument } from './document';
import { exportFamily, setExportLoadersForTest } from './export-pipeline';
import {
  MAX_PROJECT_FILE_BYTES,
  ProjectFileError,
  parseStudioDocumentFile,
  serializeStudioDocument,
} from './project-file';
import { createMemoryStorage } from './storage';

afterEach(() => {
  cleanup();
  setExportLoadersForTest();
});

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
const make = (family = 'Uno') => createStudioDocument({ family, charset: 'spanish' });
const start = async (doc: StudioDocument) => {
  const st = createMemoryStorage([doc]);
  render(<App storage={st} initialDocument={doc} locale="es" autosaveDebounceMs={5} onDownloadFile={() => {}} />);
  await wait(400);
  return st;
};
const openFile = async (text: string) => {
  if (!document.querySelector('input[type="file"]')) {
    fireEvent.click(screen.getAllByRole('button').find((b) => /Uno/.test(b.textContent ?? ''))!);
  }
  const bytes = new TextEncoder().encode(text);
  const file = new File([bytes], 'copy.fontstudio.json', { type: 'application/json' });
  Object.defineProperty(file, 'arrayBuffer', { value: async () => bytes.buffer });
  fireEvent.change(document.querySelector('input[type="file"]')!, { target: { files: [file] } });
  await wait(400);
};
const codeOf = (text: string) => {
  try {
    parseStudioDocumentFile(text);
    return 'accepted';
  } catch (e) {
    return e instanceof ProjectFileError ? e.code : `crash: ${String(e)}`;
  }
};
const broken = (change: (project: any) => void) => {
  const doc = JSON.parse(serializeStudioDocument(make()));
  change(doc.weights['400']);
  return codeOf(JSON.stringify(doc));
};

it('opening an older copy creates a separate font instead of replacing the newer one', async () => {
  const doc = make();
  const older = serializeStudioDocument(doc);
  const st = await start(doc);
  const slider = screen.getByLabelText('Grosor vertical');
  fireEvent.pointerDown(slider);
  fireEvent.change(slider, { target: { value: '110' } });
  fireEvent.pointerUp(slider);
  await waitFor(async () => expect((await st.get(doc.id))!.weights[400].params.verticalStem).toBe(110), {
    timeout: 3000,
  });
  await openFile(older);
  const saved = await Promise.all(
    (await st.list()).map(async (d) => (await st.get(d.id))!.weights[400].params.verticalStem)
  );
  expect(saved.sort((a, b) => a - b)).toEqual([92, 110]);
});

it('exporting stores author and license without activating undo', async () => {
  await start(make());
  const undo = () => screen.getAllByRole('button', { name: 'Deshacer' })[0] as HTMLButtonElement;
  expect(undo().disabled).toBe(true);
  fireEvent.click(screen.getByRole('button', { name: 'Exportar' }));
  fireEvent.change(screen.getByRole('textbox', { name: 'Autor' }), { target: { value: 'Test Author' } });
  fireEvent.click(screen.getByLabelText(/Uso privado/));
  fireEvent.click(screen.getByRole('button', { name: 'Exportar ZIP' }));
  await wait(100);
  expect(undo().disabled).toBe(true);
});

it('whatever the app lets you write can be saved as a copy and opened again', async () => {
  const doc = make();
  const st = await start(doc);
  const field = [
    ...document.querySelectorAll<HTMLInputElement>('main input:not([type="number"]):not([type="range"])'),
  ][0];
  const long = 'Orilla del mar '.repeat(50);
  fireEvent.change(field, { target: { value: field.maxLength > 0 ? long.slice(0, field.maxLength) : long } });
  await wait(100);
  const saved = (await st.get(doc.id))!;
  expect(saved.proofText.length).toBeGreaterThan(100);
  expect(codeOf(serializeStudioDocument(saved))).toBe('accepted');
});

it('refuses extra fields nested inside glyphs, contours, commands, components, and kerning pairs', () => {
  expect([
    broken((p) => { p.glyphs.A.note = 'x'; }),
    broken((p) => { p.glyphs.A.contours[0].note = 'x'; }),
    broken((p) => { p.glyphs.A.contours[0].commands[1].note = 'x'; }),
    broken((p) => { p.glyphs.aacute.components[0].note = 'x'; }),
    broken((p) => { p.kerning.pairs[0].note = 'x'; }),
  ]).toEqual(Array(5).fill('extra-fields'));
});

it('refuses letters and parameters with impossible schema data', () => {
  expect([
    broken((p) => { p.glyphs.A.contours[0].commands[1].x = 'left'; }),
    broken((p) => { p.glyphs.A.contours = 5; }),
    broken((p) => { p.glyphs.A.advanceWidth = null; }),
    broken((p) => { p.kerning.pairs[0].left = 'missing'; }),
    broken((p) => { p.params.verticalStem = 9999; }),
  ]).toEqual(Array(5).fill('invalid-schema'));
});

it('enforces the 5 MB ceiling directly inside parseStudioDocumentFile', () => {
  const oversized = new Uint8Array(MAX_PROJECT_FILE_BYTES + 1);
  let err: unknown = null;
  try {
    parseStudioDocumentFile(oversized);
  } catch (e) {
    err = e;
  }
  expect(err).toBeInstanceOf(ProjectFileError);
  expect((err as ProjectFileError).code).toBe('too-large');
});

it('recovers and exports on retry after a failed catalog download with a connection error message', async () => {
  let attempts = 0;
  setExportLoadersForTest({
    loadCatalog: async () => {
      attempts += 1;
      if (attempts === 1) throw new Error('Network offline');
      return new JsonReferenceCatalog([]);
    },
    loadWoff2: async () => async () => new Uint8Array([0x77, 0x4f, 0x46, 0x32]),
  });

  const doc = make('Orilla Red');
  const st = createMemoryStorage([doc]);
  let downloaded = false;

  render(
    <App
      storage={st}
      initialDocument={doc}
      locale="es"
      autosaveDebounceMs={5}
      onDownloadFile={() => {
        downloaded = true;
      }}
    />
  );

  fireEvent.click(screen.getByRole('button', { name: 'Exportar' }));
  await screen.findByRole('dialog');
  fireEvent.click(screen.getByLabelText(/Uso privado/i));

  // First attempt fails with a clear download/connection message
  fireEvent.click(screen.getByRole('button', { name: 'Exportar ZIP' }));
  await waitFor(() => {
    const alert = screen.getByRole('alert');
    expect(alert.textContent).toMatch(/descargar.*conexión/i);
  });
  expect(downloaded).toBe(false);

  // Second attempt retries cleanly instead of reusing the rejected cache
  fireEvent.click(screen.getByRole('button', { name: 'Exportar ZIP' }));
  await waitFor(() => {
    expect(downloaded).toBe(true);
  });
  expect(attempts).toBe(2);

  // Direct pipeline test confirms download-failed code as well
  setExportLoadersForTest({
    loadCatalog: async () => {
      throw new Error('offline');
    },
  });
  const direct = await exportFamily({
    family: doc.family,
    author: 'Test Author',
    license: 'private',
    regular: doc.weights[400],
  });
  expect(direct.ok).toBe(false);
  if (!direct.ok) expect(direct.code).toBe('download-failed');
});
