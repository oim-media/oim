/**
 * @license
 * Copyright (c) 2026 Xue Studios LLC
 * SPDX-License-Identifier: Apache-2.0
 */
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import {
  JsonReferenceCatalog,
  extractProjectSignature,
  getCharsetEntries,
  setKerningPair,
  updateDesignParams,
} from '@oim-media/font-studio';
import { strFromU8, unzipSync } from 'fflate';
import opentype from 'opentype.js';
import { afterEach, describe, expect, it, vi } from 'vitest';
import App from './App';
import { createBoldProjectFromRegular, createStudioDocument } from './document';
import { executeEngineRequestAsync } from './engine.worker';
import { exportFamily } from './export-pipeline';
import { serializeStudioDocument } from './project-file';
import { createMemoryStorage } from './storage';

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

function toArrayBuffer(u8: Uint8Array): ArrayBuffer {
  return u8.buffer.slice(u8.byteOffset, u8.byteOffset + u8.byteLength) as ArrayBuffer;
}

describe('Hito 3 — Export, Save a copy, and Open', () => {
  it('exports the starting font, regular and bold, without a resemblance notice', async () => {
    const doc = createStudioDocument();
    const regular = doc.weights[400];
    const bold = createBoldProjectFromRegular(regular);
    const result = await exportFamily({ family: doc.family, author: '', license: 'private', regular, bold });
    expect(result).toMatchObject({ ok: true, reviewMatches: [] });
  });

  it('refuses export without a license choice and requires an author for SIL OFL 1.1', async () => {
    const doc = createStudioDocument({ family: 'Orilla Sin Licencia', author: '' });
    const storage = createMemoryStorage([doc]);
    const downloads: Array<{ name: string; data: Uint8Array | string }> = [];

    render(
      <App
        storage={storage}
        initialDocument={doc}
        locale="es"
        autosaveDebounceMs={5}
        onDownloadFile={(data, name) => downloads.push({ name, data })}
      />
    );

    fireEvent.click(screen.getByRole('button', { name: 'Exportar' }));
    const dialog = await screen.findByRole('dialog');
    const radios = [...dialog.querySelectorAll('input[type="radio"]')] as HTMLInputElement[];
    expect(radios.length).toBe(3);
    expect(radios.every((r) => !r.checked)).toBe(true);

    // 1. No license chosen -> blocked
    fireEvent.click(screen.getByRole('button', { name: 'Exportar ZIP' }));
    await waitFor(() => {
      expect(screen.getByRole('alert').textContent).toMatch(/licencia/i);
    });
    expect(downloads).toHaveLength(0);

    // 2. SIL OFL 1.1 with empty author -> blocked
    fireEvent.click(screen.getByLabelText(/SIL OFL 1\.1/i));
    fireEvent.click(screen.getByRole('button', { name: 'Exportar ZIP' }));
    await waitFor(() => {
      expect(screen.getByRole('alert').textContent).toMatch(/autor/i);
    });
    expect(downloads).toHaveLength(0);
  });

  it('rejects protected name "Helvetica", unclosed contours, and near-identical catalog copies', async () => {
    const doc = createStudioDocument({ family: 'Orilla Prueba', author: 'Test Author' });
    const storage = createMemoryStorage([doc]);
    const downloads: Array<{ name: string }> = [];

    // 1. Protected name "Helvetica" rejected in Export dialog
    const { unmount } = render(
      <App
        storage={storage}
        initialDocument={doc}
        locale="es"
        autosaveDebounceMs={5}
        onDownloadFile={(_data, name) => downloads.push({ name })}
      />
    );

    fireEvent.click(screen.getByRole('button', { name: 'Exportar' }));
    await screen.findByRole('dialog');
    fireEvent.change(screen.getByLabelText('Nombre de la fuente'), {
      target: { value: 'Helvetica' },
    });
    fireEvent.click(screen.getByLabelText(/Uso privado/i));
    fireEvent.click(screen.getByRole('button', { name: 'Exportar ZIP' }));

    await waitFor(() => {
      expect(screen.getByRole('alert').textContent).toMatch(/Helvetica/i);
    });
    expect(downloads).toHaveLength(0);
    unmount();

    // 2. Unclosed contour rejected and names the offending glyph
    const brokenDoc = createStudioDocument({ family: 'Orilla Rota', author: 'Test Author' });
    brokenDoc.weights[400].glyphs.R.contours[0].commands.pop(); // remove closing Z
    const unclosedRes = await exportFamily({
      family: brokenDoc.family,
      author: brokenDoc.author,
      license: 'private',
      regular: brokenDoc.weights[400],
    });
    expect(unclosedRes.ok).toBe(false);
    if (!unclosedRes.ok) {
      expect(unclosedRes.code).toBe('validation-error');
      expect(unclosedRes.failingGlyph).toBe('R');
    }

    // 3. Near-identical copy of a catalog font is blocked in the Export dialog
    const twinDoc = createStudioDocument({ family: 'Orilla Gemela', author: 'Test Author' });
    const twinSig = {
      ...extractProjectSignature(twinDoc.weights[400]),
      id: 'catalog-twin',
      name: 'Catalog Twin',
    };
    const twinCatalog = new JsonReferenceCatalog([twinSig]);
    const twinStorage = createMemoryStorage([twinDoc]);

    render(
      <App
        storage={twinStorage}
        initialDocument={twinDoc}
        locale="es"
        autosaveDebounceMs={5}
        engineExecutor={async (req) => {
          if (req.type === 'export-family') {
            const exportResult = await exportFamily(req.input, { catalog: twinCatalog });
            return {
              id: req.id,
              ok: true,
              project: req.input.regular,
              validation: { ok: true, errors: [], warnings: [] },
              exportResult,
            };
          }
          return executeEngineRequestAsync(req);
        }}
        onDownloadFile={(_data, name) => downloads.push({ name })}
      />
    );

    fireEvent.click(screen.getByRole('button', { name: 'Exportar' }));
    await screen.findByRole('dialog');
    fireEvent.click(screen.getByLabelText(/Uso privado/i));
    fireEvent.click(screen.getByRole('button', { name: 'Exportar ZIP' }));

    await waitFor(() => {
      expect(screen.getByRole('alert').textContent).toMatch(/Catalog Twin/i);
    });
    expect(downloads).toHaveLength(0);
  });

  it('exports a ZIP whose OTF opens in opentype.js with all 116 letters and manual kerning pairs', async () => {
    const doc = createStudioDocument({ family: 'Orilla Uno', author: '' });
    setKerningPair(doc.weights[400], 'T', 'o', -120);
    setKerningPair(doc.weights[400], 'A', 'V', 0);
    doc.weights[700] = createBoldProjectFromRegular(doc.weights[400]);
    const storage = createMemoryStorage([doc]);

    let downloadedZip: Uint8Array | null = null;
    let downloadedName = '';

    render(
      <App
        storage={storage}
        initialDocument={doc}
        locale="es"
        autosaveDebounceMs={5}
        onDownloadFile={(data, name) => {
          if (data instanceof Uint8Array) {
            downloadedZip = data;
            downloadedName = name;
          }
        }}
      />
    );

    fireEvent.click(screen.getByRole('button', { name: 'Exportar' }));
    await screen.findByRole('dialog');
    fireEvent.change(screen.getByLabelText('Autor'), { target: { value: 'Test Author' } });
    fireEvent.click(screen.getByLabelText(/SIL OFL 1\.1/i));
    fireEvent.click(screen.getByRole('button', { name: 'Exportar ZIP' }));

    await waitFor(
      () => {
        expect(downloadedZip).not.toBeNull();
      },
      { timeout: 15000 }
    );

    expect(downloadedName).toBe('orilla-uno.zip');
    const files = unzipSync(downloadedZip!);
    expect(Object.keys(files).sort()).toEqual([
      'OFL.txt',
      'orilla-uno-bold.otf',
      'orilla-uno-bold.woff',
      'orilla-uno-bold.woff2',
      'orilla-uno-regular.otf',
      'orilla-uno-regular.woff',
      'orilla-uno-regular.woff2',
      'provenance-bold.json',
      'provenance-regular.json',
    ]);

    expect(strFromU8(files['OFL.txt'])).toContain('Copyright (c) Test Author.');
    const regProv = JSON.parse(strFromU8(files['provenance-regular.json']));
    expect(regProv.license.type).toBe('OFL-1.1');
    expect(regProv.similarity.catalogSize).toBe(98);

    // Open Regular OTF in opentype.js and verify every Spanish codepoint (117, incl. space/nbspace) + manual kerning pairs
    const regFont = opentype.parse(toArrayBuffer(files['orilla-uno-regular.otf']));
    const spanishEntries = getCharsetEntries('spanish');
    expect(spanishEntries.length).toBeGreaterThanOrEqual(116);
    const missing = spanishEntries.filter(
      (entry) => regFont.charToGlyphIndex(String.fromCodePoint(entry.codepoint)) === 0
    );
    expect(missing).toEqual([]);

    const kernTo = regFont.getKerningValue(regFont.charToGlyph('T'), regFont.charToGlyph('o'));
    const kernAV = regFont.getKerningValue(regFont.charToGlyph('A'), regFont.charToGlyph('V'));
    expect(kernTo).toBe(-120);
    expect(kernAV).toBe(0);

    // Verify Bold OTF also parses cleanly in opentype.js
    const boldFont = opentype.parse(toArrayBuffer(files['orilla-uno-bold.otf']));
    expect(boldFont.getEnglishName('fontFamily')).toBe('Orilla Uno');
    expect(boldFont.getEnglishName('fontSubfamily')).toBe('Bold');
  }, 20000);

  it('rejects broken, oversized, wrong-version, extra-field, and font files without losing the open work', async () => {
    const doc = createStudioDocument({ family: 'Orilla Viva', author: 'Test Author' });
    doc.weights[400] = updateDesignParams(doc.weights[400], { verticalStem: 112 });
    const storage = createMemoryStorage([doc]);

    render(<App storage={storage} initialDocument={doc} locale="es" autosaveDebounceMs={5} />);
    await waitFor(() => {
      expect((screen.getByLabelText('Grosor vertical') as HTMLInputElement).value).toBe('112');
    });

    const fileInput = document.querySelector('input[type="file"]') as HTMLInputElement;
    const validObj = JSON.parse(serializeStudioDocument(doc));

    const badFiles: Array<{ label: string; file: File }> = [
      {
        label: 'broken JSON',
        file: new File(['{not valid json'], 'broken.fontstudio.json', { type: 'application/json' }),
      },
      {
        label: 'oversized (> 5 MB)',
        file: new File([new Uint8Array(5 * 1024 * 1024 + 32)], 'huge.fontstudio.json', {
          type: 'application/json',
        }),
      },
      {
        label: 'unsupported version',
        file: new File([JSON.stringify({ ...validObj, schemaVersion: 2 })], 'v2.fontstudio.json', {
          type: 'application/json',
        }),
      },
      {
        label: 'extra top-level field',
        file: new File([JSON.stringify({ ...validObj, unexpected: 42 })], 'extra.fontstudio.json', {
          type: 'application/json',
        }),
      },
      {
        label: 'extra nested project field',
        file: new File(
          [
            JSON.stringify({
              ...validObj,
              weights: { 400: { ...validObj.weights['400'], extraProp: true } },
            }),
          ],
          'extra-nested.fontstudio.json',
          { type: 'application/json' }
        ),
      },
      {
        label: 'imported OTF binary',
        file: new File([new Uint8Array([0x4f, 0x54, 0x54, 0x4f, 0, 12, 0, 0])], 'thirdparty.otf', {
          type: 'font/otf',
        }),
      },
    ];

    for (const { file } of badFiles) {
      fireEvent.change(fileInput, { target: { files: [file] } });
      await waitFor(() => {
        expect(screen.getByRole('alert')).toBeTruthy();
      });
      // Open document remains completely intact
      expect(screen.getByRole('button', { name: /Orilla Viva/ })).toBeTruthy();
      expect((screen.getByLabelText('Grosor vertical') as HTMLInputElement).value).toBe('112');
    }
  });

  it('saves a project copy and reopens it to recover the exact document', async () => {
    const doc = createStudioDocument({
      family: 'Orilla Copia',
      author: 'Test Author',
      proofText: 'Hola copia',
    });
    doc.weights[400] = updateDesignParams(doc.weights[400], { verticalStem: 118 });
    const otherDoc = createStudioDocument({ family: 'Orilla Otra' });
    const storage = createMemoryStorage([doc, otherDoc]);
    let savedJson = '';
    let savedFileName = '';

    render(
      <App
        storage={storage}
        initialDocument={doc}
        locale="es"
        autosaveDebounceMs={5}
        onDownloadFile={(data, name) => {
          if (typeof data === 'string') {
            savedJson = data;
            savedFileName = name;
          }
        }}
      />
    );

    // Open family menu and click "Guardar una copia"
    fireEvent.click(screen.getByRole('button', { name: /Orilla Copia/ }));
    fireEvent.click(screen.getByRole('menuitem', { name: 'Guardar una copia' }));
    expect(savedFileName).toBe('orilla-copia.fontstudio.json');
    expect(savedJson.length).toBeGreaterThan(1000);

    // Switch to "Orilla Otra"
    fireEvent.click(screen.getByRole('button', { name: /Orilla Copia/ }));
    const otherItem = await screen.findByRole('menuitem', { name: 'Orilla Otra' });
    fireEvent.click(otherItem);
    await waitFor(() => {
      expect(screen.getByRole('button', { name: /Orilla Otra/ })).toBeTruthy();
    });

    // Reopen saved copy via file input
    const fileInput = document.querySelector('input[type="file"]') as HTMLInputElement;
    const copyFile = new File([savedJson], savedFileName, { type: 'application/json' });
    fireEvent.change(fileInput, { target: { files: [copyFile] } });

    await waitFor(() => {
      expect(screen.getByRole('button', { name: /Orilla Copia/ })).toBeTruthy();
      expect((screen.getByLabelText('Grosor vertical') as HTMLInputElement).value).toBe('118');
      expect((screen.getByLabelText('Texto de prueba') as HTMLInputElement).value).toBe('Hola copia');
    });
  });
});
