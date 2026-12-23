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
import { createMemoryStorage } from './storage';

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

const dragSlider = (label: string, value: string) => {
  const slider = screen.getByLabelText(label);
  fireEvent.pointerDown(slider);
  fireEvent.change(slider, { target: { value } });
  fireEvent.pointerUp(slider);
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
});
