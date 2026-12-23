/**
 * @license
 * Copyright (c) 2026 Xue Studios LLC
 * SPDX-License-Identifier: Apache-2.0
 */
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import {
  getKerningValue,
  rectContour,
  setCustomGlyph,
  setKerningPair,
} from '@oim-media/font-studio';
import App from './App';
import { createStudioDocument, type StudioDocument } from './document';
import { executeEngineRequest, type EngineWorkerRequest, type EngineWorkerResponse } from './engine.worker';
import { createHistory, pushHistory, MAX_HISTORY_STEPS } from './history';
import { createMemoryStorage, type DocumentStorage } from './storage';

afterEach(() => {
  cleanup();
});

describe('Font Studio Hito 1', () => {
  it('changing all six settings does not alter a hand-drawn glyph or a manual kerning pair', async () => {
    const doc = createStudioDocument({ family: 'Orilla Uno', author: 'Test Author' });
    const customContour = [rectContour(40, 0, 260, 700)];
    setCustomGlyph(doc.weights[400], 'R', customContour, { advanceWidth: 340 });
    setKerningPair(doc.weights[400], 'A', 'V', -14);
    setKerningPair(doc.weights[400], 'T', 'o', 0);

    const savedContours = structuredClone(doc.weights[400].glyphs.R.contours);
    const storage = createMemoryStorage([doc]);

    render(<App storage={storage} initialDocument={doc} locale="es" autosaveDebounceMs={10} />);

    // Hand-drawn count note is shown
    expect(screen.getByText(/1 letra dibujada a mano/i)).toBeTruthy();

    // Update all six adjustable settings via their sliders
    const updates: Array<[string, string]> = [
      ['Grosor vertical', '120'],
      ['Grosor horizontal', '78'],
      ['Contraste', '0.55'],
      ['Remates', '40'],
      ['Esquinas', '20'],
      ['Inclinación', '10'],
    ];

    for (const [label, val] of updates) {
      const slider = screen.getByLabelText(label) as HTMLInputElement;
      fireEvent.pointerDown(slider);
      fireEvent.change(slider, { target: { value: val } });
      fireEvent.pointerUp(slider);
      await waitFor(() => {
        expect(Number(slider.value)).toBeCloseTo(Number(val), 2);
      });
    }

    // Wait for debounced autosave to flush the final document
    await waitFor(async () => {
      const persisted = await storage.get(doc.id);
      expect(persisted?.weights[400].params.slant).toBe(10);
    });

    const persisted = (await storage.get(doc.id))!;
    const p = persisted.weights[400];
    expect(p.params.verticalStem).toBe(120);
    expect(p.params.horizontalStem).toBe(78);
    expect(p.params.contrast).toBe(0.55);
    expect(p.params.serif).toBe(40);
    expect(p.params.cornerRadius).toBe(20);
    expect(p.params.slant).toBe(10);

    // Hand-drawn glyph R and both manual kerning pairs (including 0) survived untouched
    expect(p.glyphs.R.handEdited).toBe(true);
    expect(p.glyphs.R.contours).toEqual(savedContours);
    expect(p.glyphs.R.advanceWidth).toBe(340);
    expect(getKerningValue(p, 'A', 'V')).toBe(-14);
    expect(getKerningValue(p, 'T', 'o')).toBe(0);
  });

  it('dragging a slider across 20 values drops intermediates, applies the last value, and records one undo step', async () => {
    const doc = createStudioDocument({ family: 'Orilla Drag', author: 'Test Author' });
    const storage = createMemoryStorage([doc]);

    // Controlled async worker so we can queue 20 drag values while the first is still in flight
    const receivedPatches: number[] = [];
    let releaseFirstJob: (() => void) | null = null;
    const executor = (req: EngineWorkerRequest): Promise<EngineWorkerResponse> => {
      if (req.type === 'update-params' && typeof req.patch.verticalStem === 'number') {
        receivedPatches.push(req.patch.verticalStem);
        if (receivedPatches.length === 1) {
          return new Promise<EngineWorkerResponse>((resolve) => {
            releaseFirstJob = () => resolve(executeEngineRequest(req));
          });
        }
      }
      return Promise.resolve(executeEngineRequest(req));
    };

    render(
      <App
        storage={storage}
        engineExecutor={executor}
        initialDocument={doc}
        locale="es"
        autosaveDebounceMs={10}
      />
    );

    const slider = screen.getByLabelText('Grosor vertical') as HTMLInputElement;
    expect(slider.value).toBe('92');

    // Drag across 20 consecutive values (93..112)
    fireEvent.pointerDown(slider);
    for (let v = 93; v <= 112; v++) {
      fireEvent.change(slider, { target: { value: String(v) } });
    }
    fireEvent.pointerUp(slider);

    // Release the blocked first worker job so the coalesced latest value (112) runs next
    expect(releaseFirstJob).not.toBeNull();
    releaseFirstJob!();

    await waitFor(async () => {
      const persisted = await storage.get(doc.id);
      expect(persisted?.weights[400].params.verticalStem).toBe(112);
    });

    // Intermediate values (94..111) were discarded: only first (93) and final (112) ran in the worker
    expect(receivedPatches).toEqual([93, 112]);

    // Exactly ONE undo step returns straight to 92 and disables Undo
    const undoButtons = screen.getAllByRole('button', { name: 'Deshacer' });
    fireEvent.click(undoButtons[0]);

    await waitFor(() => {
      expect((screen.getByLabelText('Grosor vertical') as HTMLInputElement).value).toBe('92');
    });
    expect((undoButtons[0] as HTMLButtonElement).disabled).toBe(true);
  });

  it('preserves the previous valid font and names the failing glyph when the engine throws', async () => {
    const doc = createStudioDocument({ family: 'Orilla Error', author: 'Test Author' });
    const storage = createMemoryStorage([doc]);

    const failingExecutor = async (req: EngineWorkerRequest): Promise<EngineWorkerResponse> => {
      if (req.type === 'update-params' && req.patch.verticalStem === 148) {
        return {
          id: req.id,
          ok: false,
          error: 'Glyph "M" outline collapsed during boolean cleanup',
          failingGlyph: 'M',
        };
      }
      return executeEngineRequest(req);
    };

    render(
      <App
        storage={storage}
        engineExecutor={failingExecutor}
        initialDocument={doc}
        locale="es"
        autosaveDebounceMs={10}
      />
    );

    const slider = screen.getByLabelText('Grosor vertical') as HTMLInputElement;
    const pathsBefore = document.querySelectorAll('svg path').length;
    expect(pathsBefore).toBeGreaterThan(50);

    fireEvent.pointerDown(slider);
    fireEvent.change(slider, { target: { value: '148' } });
    fireEvent.pointerUp(slider);

    await waitFor(() => {
      const alerts = screen.getAllByRole('alert');
      expect(alerts.some((a) => a.textContent?.includes('M'))).toBe(true);
    });

    // Previous valid font is preserved: slider returns to 92 and glyph SVGs remain rendered
    expect((screen.getByLabelText('Grosor vertical') as HTMLInputElement).value).toBe('92');
    expect(document.querySelectorAll('svg path').length).toBe(pathsBefore);
  });

  it('closing and reopening recovers the exact same document from storage and warns if saving fails', async () => {
    const storage = createMemoryStorage();

    // Session 1: mount, change proof text and serif parameter, switch to Bold, let autosave flush
    const first = render(<App storage={storage} locale="es" autosaveDebounceMs={10} />);

    await waitFor(async () => {
      expect((await storage.list()).length).toBe(1);
    });

    const proofInput = screen.getByRole('textbox', { name: 'Texto de prueba' }) as HTMLInputElement;
    fireEvent.change(proofInput, { target: { value: 'Costa norte' } });

    const serifSlider = screen.getByLabelText('Remates') as HTMLInputElement;
    fireEvent.pointerDown(serifSlider);
    fireEvent.change(serifSlider, { target: { value: '42' } });
    fireEvent.pointerUp(serifSlider);

    await waitFor(async () => {
      const list = await storage.list();
      const loaded = await storage.get(list[0].id);
      expect(loaded?.proofText).toBe('Costa norte');
      expect(loaded?.weights[400].params.serif).toBe(42);
    });

    // Close app completely
    first.unmount();

    // Session 2: reopen against the same storage
    render(<App storage={storage} locale="es" autosaveDebounceMs={10} />);

    await waitFor(() => {
      expect((screen.getByRole('textbox', { name: 'Texto de prueba' }) as HTMLInputElement).value).toBe(
        'Costa norte'
      );
      expect((screen.getByLabelText('Remates') as HTMLInputElement).value).toBe('42');
    });

    cleanup();

    // Verify failing storage shows an explicit alert instead of failing silently
    const failingStorage: DocumentStorage = {
      async list() {
        return [];
      },
      async get() {
        return null;
      },
      async save() {
        throw new Error('QuotaExceededError');
      },
      async remove() {},
    };
    render(<App storage={failingStorage} locale="es" autosaveDebounceMs={10} />);
    await waitFor(() => {
      expect(screen.getByRole('alert').textContent).toContain('QuotaExceededError');
    });
  });

  it('caps undo history at 50 steps and creates Bold weight using boldParams on first switch', async () => {
    // 50-step cap check
    let h = createHistory(0);
    for (let i = 1; i <= 60; i++) {
      h = pushHistory(h, i);
    }
    expect(h.past.length).toBe(MAX_HISTORY_STEPS);
    expect(h.past[0]).toBe(10);
    expect(h.present).toBe(60);

    // Bold weight derivation from Regular
    const doc: StudioDocument = createStudioDocument({
      family: 'Orilla Peso',
      author: 'Test Author',
      params: { verticalStem: 92, horizontalStem: 66 },
    });
    const storage = createMemoryStorage([doc]);
    render(<App storage={storage} initialDocument={doc} locale="es" autosaveDebounceMs={10} />);

    fireEvent.click(screen.getByRole('button', { name: 'Negrita' }));

    await waitFor(() => {
      expect((screen.getByLabelText('Grosor vertical') as HTMLInputElement).value).toBe('143');
      expect((screen.getByLabelText('Grosor horizontal') as HTMLInputElement).value).toBe('93');
    });
  });

  it('uses localized Spanish aria-labels on numeric inputs and shows a retry button when the worker fails', async () => {
    const doc = createStudioDocument({ family: 'Orilla Worker', author: 'Test Author' });
    const storage = createMemoryStorage([doc]);
    let failWorker = true;

    const flakeyExecutor = async (req: EngineWorkerRequest): Promise<EngineWorkerResponse> => {
      if (req.type === 'update-params' && failWorker) {
        return {
          id: req.id,
          ok: false,
          error: 'Failed to load worker script',
          failingGlyph: null,
          workerFailed: true,
        };
      }
      return executeEngineRequest(req);
    };

    render(
      <App
        storage={storage}
        initialDocument={doc}
        engineExecutor={flakeyExecutor}
        locale="es"
        autosaveDebounceMs={10}
      />
    );

    // Numeric input aria-labels must be in Spanish (no leaked English "value")
    expect(screen.getByLabelText('Valor de Grosor vertical')).toBeTruthy();
    const allInputs = [...document.querySelectorAll('input[aria-label]')];
    expect(allInputs.some((el) => /\bvalue\b/i.test(el.getAttribute('aria-label') ?? ''))).toBe(false);

    // Trigger worker failure and verify alert + Reintentar button recover cleanly
    const slider = screen.getByLabelText('Grosor vertical') as HTMLInputElement;
    fireEvent.pointerDown(slider);
    fireEvent.change(slider, { target: { value: '108' } });
    fireEvent.pointerUp(slider);

    await waitFor(() => {
      expect(screen.getByRole('button', { name: 'Reintentar' })).toBeTruthy();
    });

    failWorker = false;
    fireEvent.click(screen.getByRole('button', { name: 'Reintentar' }));

    fireEvent.pointerDown(slider);
    fireEvent.change(slider, { target: { value: '108' } });
    fireEvent.pointerUp(slider);

    await waitFor(() => {
      expect((screen.getByLabelText('Grosor vertical') as HTMLInputElement).value).toBe('108');
      expect(screen.queryByRole('button', { name: 'Reintentar' })).toBeNull();
    });
  });
});
