/**
 * @license
 * Copyright (c) 2026 Xue Studios LLC
 * SPDX-License-Identifier: Apache-2.0
 */
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import App from './App';
import { createBoldProjectFromRegular, createStudioDocument } from './document';
import {
  executeEngineRequest,
  type EngineWorkerRequest,
  type EngineWorkerResponse,
} from './engine.worker';
import { createMemoryStorage, type DocumentStorage } from './storage';

afterEach(cleanup);

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

function createGatedExecutor() {
  const queue: Array<() => void> = [];
  const run = (req: EngineWorkerRequest) =>
    new Promise<EngineWorkerResponse>((res) => {
      queue.push(() => res(executeEngineRequest(req)));
    });
  return {
    run,
    async flush() {
      while (queue.length) {
        queue.shift()!();
        await wait(5);
      }
    },
  };
}

const verticalStemValue = () =>
  Number((screen.getByLabelText('Grosor vertical') as HTMLInputElement).value);

const dragSlider = (label: string, ...values: string[]) => {
  const slider = screen.getByLabelText(label);
  fireEvent.pointerDown(slider);
  for (const value of values) {
    fireEvent.change(slider, { target: { value } });
  }
  fireEvent.pointerUp(slider);
};

const clickNewFont = (family: string) => {
  fireEvent.click(screen.getAllByRole('button').find((b) => b.textContent?.includes(family))!);
  fireEvent.click(
    [...document.querySelectorAll('button')].find((b) => /nueva/i.test(b.textContent ?? ''))!
  );
};

describe('Font Studio concurrency, persistence flush, and history invariants', () => {
  it('switching weight while a drag is computing applies the result to the originating weight', async () => {
    const doc = createStudioDocument({ family: 'Uno' });
    doc.weights[700] = createBoldProjectFromRegular(doc.weights[400]);
    const st = createMemoryStorage([doc]);
    const g = createGatedExecutor();

    render(
      <App
        storage={st}
        initialDocument={doc}
        engineExecutor={g.run}
        locale="es"
        autosaveDebounceMs={5}
      />
    );

    dragSlider('Grosor vertical', '100');
    fireEvent.click(screen.getByRole('button', { name: 'Negrita' }));
    await g.flush();
    await wait(60);

    const saved = (await st.get(doc.id))!;
    expect({
      regular: saved.weights[400].params.verticalStem,
      bold: saved.weights[700]!.params.verticalStem,
      boldStyle: saved.weights[700]!.styleName,
    }).toEqual({ regular: 100, bold: 143, boldStyle: 'Bold' });
  });

  it('creating another font while a drag is computing keeps the new font clean', async () => {
    const doc = createStudioDocument({ family: 'Uno' });
    const st = createMemoryStorage([doc]);
    const g = createGatedExecutor();

    render(
      <App
        storage={st}
        initialDocument={doc}
        engineExecutor={g.run}
        locale="es"
        autosaveDebounceMs={5}
      />
    );

    dragSlider('Grosor vertical', '100');
    fireEvent.click(screen.getAllByRole('button').find((b) => b.textContent?.includes('Uno'))!);
    const createBtn = [...document.querySelectorAll('button')].find((b) =>
      /nueva/i.test(b.textContent ?? '')
    )!;
    fireEvent.click(createBtn);
    await g.flush();
    await wait(60);

    const all = await Promise.all((await st.list()).map((x) => st.get(x.id)));
    expect(
      all.map((d) => [d!.family, d!.weights[400].familyName, d!.weights[400].params.verticalStem])
    ).toContainEqual(['Orilla 2', 'Orilla 2', 92]);
  });

  it('flushes a pending edit before creating or switching to another font', async () => {
    const doc = createStudioDocument({ family: 'Uno' });
    const st = createMemoryStorage([doc]);

    render(<App storage={st} initialDocument={doc} locale="es" autosaveDebounceMs={200} />);

    fireEvent.change(screen.getByRole('textbox', { name: 'Texto de prueba' }), {
      target: { value: 'Costa norte' },
    });
    fireEvent.click(screen.getAllByRole('button').find((b) => b.textContent?.includes('Uno'))!);
    fireEvent.click(
      [...document.querySelectorAll('button')].find((b) => /nueva/i.test(b.textContent ?? ''))!
    );
    await wait(400);

    expect((await st.get(doc.id))!.proofText).toBe('Costa norte');
  });

  it('flushes a pending edit immediately on pagehide when closing the app', async () => {
    const doc = createStudioDocument({ family: 'Uno' });
    const st = createMemoryStorage([doc]);

    render(<App storage={st} initialDocument={doc} locale="es" autosaveDebounceMs={200} />);

    fireEvent.change(screen.getByRole('textbox', { name: 'Texto de prueba' }), {
      target: { value: 'Costa norte' },
    });
    window.dispatchEvent(new Event('pagehide'));
    await wait(50);

    expect((await st.get(doc.id))!.proofText).toBe('Costa norte');
  });

  it('Home key on a slider commits an undo step', async () => {
    const doc = createStudioDocument({ family: 'Uno' });
    const st = createMemoryStorage([doc]);

    render(<App storage={st} initialDocument={doc} locale="es" autosaveDebounceMs={5} />);

    const slider = screen.getByLabelText('Grosor vertical');
    fireEvent.keyDown(slider, { key: 'Home' });
    fireEvent.change(slider, { target: { value: '40' } });
    fireEvent.keyUp(slider, { key: 'Home' });
    await wait(300);

    expect(verticalStemValue()).toBe(40);
    expect((screen.getAllByRole('button', { name: 'Deshacer' })[0] as HTMLButtonElement).disabled).toBe(
      false
    );
  });

  it('a touch drag cancelled by the browser (pointercancel) commits an undo step', async () => {
    const doc = createStudioDocument({ family: 'Uno' });
    const st = createMemoryStorage([doc]);

    render(<App storage={st} initialDocument={doc} locale="es" autosaveDebounceMs={5} />);

    const slider = screen.getByLabelText('Grosor vertical');
    fireEvent.pointerDown(slider);
    fireEvent.change(slider, { target: { value: '60' } });
    fireEvent.pointerCancel(slider);
    await wait(300);

    expect((screen.getAllByRole('button', { name: 'Deshacer' })[0] as HTMLButtonElement).disabled).toBe(
      false
    );
  });

  it('undoing a parameter edit preserves proof text typed afterward', async () => {
    const doc = createStudioDocument({ family: 'Uno' });
    const st = createMemoryStorage([doc]);

    render(<App storage={st} initialDocument={doc} locale="es" autosaveDebounceMs={5} />);

    dragSlider('Grosor vertical', '100');
    await wait(300);

    const proofInput = screen.getByRole('textbox', { name: 'Texto de prueba' }) as HTMLInputElement;
    fireEvent.change(proofInput, { target: { value: 'Costa norte' } });
    fireEvent.click(screen.getAllByRole('button', { name: 'Deshacer' })[0]);
    await wait(50);

    expect([verticalStemValue(), proofInput.value]).toEqual([92, 'Costa norte']);
  });

  it('undoing while a new drag is computing preserves every confirmed history step', async () => {
    const doc = createStudioDocument({ family: 'Uno' });
    const st = createMemoryStorage([doc]);
    const g = createGatedExecutor();

    render(
      <App
        storage={st}
        initialDocument={doc}
        engineExecutor={g.run}
        locale="es"
        autosaveDebounceMs={5}
      />
    );

    dragSlider('Grosor vertical', '100');
    await g.flush();
    await wait(30);

    dragSlider('Grosor vertical', '120');
    fireEvent.click(screen.getAllByRole('button', { name: 'Deshacer' })[0]);
    await g.flush();
    await wait(60);

    const undoBtn = screen.getAllByRole('button', { name: 'Deshacer' })[0] as HTMLButtonElement;
    const seen = [verticalStemValue()];
    while (!undoBtn.disabled) {
      fireEvent.click(undoBtn);
      await wait(20);
      seen.push(verticalStemValue());
    }
    expect(seen).toEqual([120, 100, 92]);
  });

  it('keeps both edits when two different settings are dragged back to back', async () => {
    const doc = createStudioDocument({ family: 'Uno' });
    const st = createMemoryStorage([doc]);
    const g = createGatedExecutor();

    render(
      <App
        storage={st}
        initialDocument={doc}
        engineExecutor={g.run}
        locale="es"
        autosaveDebounceMs={5}
      />
    );
    await g.flush();

    dragSlider('Grosor vertical', '100');
    dragSlider('Remates', '40');
    await g.flush();
    await wait(60);

    const p = (await st.get(doc.id))!.weights[400].params;
    expect([p.verticalStem, p.serif]).toEqual([100, 40]);
  });

  it('keeps the last value of a drag even when another weight is dragged immediately after', async () => {
    const doc = createStudioDocument({ family: 'Uno' });
    doc.weights[700] = createBoldProjectFromRegular(doc.weights[400]);
    const st = createMemoryStorage([doc]);
    const g = createGatedExecutor();

    render(
      <App
        storage={st}
        initialDocument={doc}
        engineExecutor={g.run}
        locale="es"
        autosaveDebounceMs={5}
      />
    );
    await g.flush();

    dragSlider('Grosor vertical', '95', '110');
    fireEvent.click(screen.getByRole('button', { name: 'Negrita' }));
    dragSlider('Grosor vertical', '130');
    await g.flush();
    await wait(60);

    const w = (await st.get(doc.id))!.weights;
    expect([w[400].params.verticalStem, w[700]!.params.verticalStem]).toEqual([110, 130]);
  });

  it('keeps the open font editable and savable when creating a new font fails', async () => {
    const doc = createStudioDocument({ family: 'Uno' });
    const st = createMemoryStorage([doc]);
    const run = async (req: EngineWorkerRequest): Promise<EngineWorkerResponse> =>
      req.type === 'create-document'
        ? { id: req.id, ok: false, error: 'boom', failingGlyph: null }
        : executeEngineRequest(req);

    render(
      <App
        storage={st}
        initialDocument={doc}
        engineExecutor={run}
        locale="es"
        autosaveDebounceMs={5}
      />
    );
    await wait(200);

    clickNewFont('Uno');
    await wait(50);
    dragSlider('Grosor vertical', '100');
    await wait(300);

    expect((await st.get(doc.id))!.weights[400].params.verticalStem).toBe(100);
  });

  it('reports an error and keeps the open font editable when a saved font cannot be opened', async () => {
    const doc = createStudioDocument({ family: 'Uno' });
    const other = createStudioDocument({ family: 'Dos' });
    const mem = createMemoryStorage([doc, other]);
    const st: DocumentStorage = {
      ...mem,
      get: async (id) => (id === other.id ? null : mem.get(id)),
    };

    render(<App storage={st} initialDocument={doc} locale="es" autosaveDebounceMs={5} />);
    await wait(200);

    fireEvent.click(screen.getAllByRole('button').find((b) => b.textContent?.includes('Uno'))!);
    fireEvent.click([...document.querySelectorAll('button')].find((b) => b.textContent?.includes('Dos'))!);
    await wait(50);

    const alerted = document.querySelectorAll('[role="alert"]').length > 0;
    dragSlider('Grosor vertical', '100');
    await wait(300);

    expect([alerted, (await mem.get(doc.id))!.weights[400].params.verticalStem]).toEqual([true, 100]);
  });

  it('updates updatedAt on undo so the most recently edited font still opens first', async () => {
    const doc = createStudioDocument({ family: 'Uno' });
    const st = createMemoryStorage([doc]);

    render(<App storage={st} initialDocument={doc} locale="es" autosaveDebounceMs={5} />);
    await wait(200);

    await st.save({ ...createStudioDocument({ family: 'Dos' }), updatedAt: Date.now() });
    await wait(5);
    dragSlider('Grosor vertical', '100');
    await wait(300);
    fireEvent.click(screen.getAllByRole('button', { name: 'Deshacer' })[0]);
    await wait(100);

    expect((await st.list())[0].family).toBe('Uno');
  });

  it('prevents a queued drag value from leaking into a newly created font', async () => {
    const doc = createStudioDocument({ family: 'Uno' });
    const st = createMemoryStorage([doc]);
    const g = createGatedExecutor();

    render(
      <App
        storage={st}
        initialDocument={doc}
        engineExecutor={g.run}
        locale="es"
        autosaveDebounceMs={5}
      />
    );
    await g.flush();

    dragSlider('Grosor vertical', '95', '110');
    clickNewFont('Uno');
    await g.flush();
    await wait(60);

    const all = await Promise.all((await st.list()).map((x) => st.get(x.id)));
    const fresh = all.find((d) => d!.id !== doc.id)!;
    expect([
      fresh.weights[400].familyName === fresh.family,
      fresh.weights[400].params.verticalStem,
    ]).toEqual([true, 92]);
  });
});
