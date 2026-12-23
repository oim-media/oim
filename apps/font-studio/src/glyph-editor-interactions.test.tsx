/**
 * @license
 * Copyright (c) 2026 Xue Studios LLC
 * SPDX-License-Identifier: Apache-2.0
 */
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { getKerningValue, resolveGlyphContours, type Contour } from '@oim-media/font-studio';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import App from './App';
import {
  createBoldProjectFromRegular,
  createStudioDocument,
  type StudioDocument,
} from './document';
import {
  executeEngineRequest,
  type EngineWorkerRequest,
  type EngineWorkerResponse,
} from './engine.worker';
import {
  contoursToEditable,
  deleteGlyphNode,
  editableToContours,
  moveGlyphAnchor,
} from './glyph-editor-model';
import { createMemoryStorage, type DocumentStorage } from './storage';

/** The canvas is 1136 x 720 px on screen, as at 1440 px. */
beforeEach(() => {
  vi.spyOn(Element.prototype, 'getBoundingClientRect').mockReturnValue({
    x: 0,
    y: 0,
    left: 0,
    top: 0,
    right: 1136,
    bottom: 720,
    width: 1136,
    height: 720,
    toJSON: () => ({}),
  } as DOMRect);
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
const tick = () => new Promise((r) => setImmediate(r));
/** Engine that answers only when flushed, like a busy worker. */
function gated() {
  const queue: Array<() => void> = [];
  return {
    run: (req: EngineWorkerRequest) =>
      new Promise<EngineWorkerResponse>((resolve) => {
        queue.push(() => resolve(executeEngineRequest(req)));
      }),
    async lastFirst() {
      while (queue.length) {
        queue.pop()!();
        await wait(20);
      }
    },
    next() {
      queue.shift()?.();
    },
    async one() {
      queue.shift()?.();
      await wait(5);
    },
    async flush() {
      while (queue.length) {
        queue.shift()!();
        await wait(5);
      }
    },
  };
}
type Engine = ReturnType<typeof gated>;
async function open(glyph?: string): Promise<{ doc: StudioDocument; st: DocumentStorage; g: Engine }> {
  const doc = createStudioDocument({ family: 'Uno', charset: 'spanish' });
  const st = createMemoryStorage([doc]);
  const g = gated();
  render(
    <App storage={st} initialDocument={doc} engineExecutor={g.run} locale="es" autosaveDebounceMs={5} />
  );
  await g.flush();
  if (glyph) {
    fireEvent.click(document.querySelector(`button[data-glyph="${glyph}"]`)!);
    await wait(5);
  }
  return { doc, st, g };
}
const saved = async (st: DocumentStorage, doc: StudioDocument) =>
  (await st.get(doc.id))!.weights[400];
const num = (label: string) => Number((screen.getByLabelText(label) as HTMLInputElement).value);
const canvas = () => document.querySelector('[data-node-index]')!.closest('svg')!;
const node = (i: number) => document.querySelector(`[data-node-index="${i}"]`)!;
/** Screen position of a font point, inverting the viewBox with "xMidYMid meet". */
const toScreen = (x: number, y: number) => {
  const [mx, my, w, h] = canvas().getAttribute('viewBox')!.split(/\s+/).map(Number);
  const s = Math.min(1136 / w, 720 / h);
  return {
    clientX: (1136 - w * s) / 2 + (x - mx) * s,
    clientY: (720 - h * s) / 2 + (-y - my) * s,
    s,
  };
};
const points = (cs: readonly Contour[]) =>
  cs.flatMap((c) => c.commands.filter((k) => k.type !== 'Z').map((k) => k as { x: number; y: number }));
const box = (cs: readonly Contour[]) => {
  const xs = points(cs).map((p) => p.x);
  const ys = points(cs).map((p) => p.y);
  return {
    minX: Math.min(...xs),
    maxX: Math.max(...xs),
    minY: Math.min(...ys),
    maxY: Math.max(...ys),
  };
};

it('counts every arrow press even when the engine is slower than the keyboard', async () => {
  const { g } = await open('R');
  const x0 = num('Punto X');
  for (let i = 0; i < 4; i++) fireEvent.keyDown(window, { key: 'ArrowLeft' });
  await g.one();
  for (let i = 0; i < 4; i++) fireEvent.keyDown(window, { key: 'ArrowLeft' });
  await g.flush();
  await wait(20);
  expect(num('Punto X')).toBe(x0 - 8);
});

it('never goes back to an older outline while a newer save is settling', async () => {
  const { g } = await open('R');
  const shown = new Set<number>();
  // Each gap lets React get a little further between one answer of the engine and the next.
  for (let gap = 0; gap < 12; gap++) {
    const x0 = num('Punto X');
    fireEvent.keyDown(window, { key: 'ArrowLeft' });
    fireEvent.keyDown(window, { key: 'ArrowLeft' });
    g.next();
    await tick();
    fireEvent.keyDown(window, { key: 'ArrowLeft' });
    g.next();
    for (let i = 0; i < gap; i++) await tick();
    g.next();
    for (let i = 0; i < 40; i++) {
      await tick();
      shown.add(num('Punto X') - x0);
    }
    await g.flush();
    await wait(10);
  }
  expect([...shown]).toEqual([-3]);
});

it('keeps both a kerning pair edit and a parameter edit made back to back', async () => {
  const { doc, st, g } = await open();
  fireEvent.click(document.querySelector('[data-kern-pair]')!);
  const [left, right] = document
    .querySelector('[data-kern-pair]')!
    .getAttribute('data-kern-pair')!
    .split(':');
  const before = getKerningValue(doc.weights[400], left, right);
  const slider = screen.getByLabelText('Grosor vertical');
  fireEvent.pointerDown(slider);
  fireEvent.change(slider, { target: { value: '100' } });
  fireEvent.pointerUp(slider);
  fireEvent.click(screen.getByRole('button', { name: '+10' }));
  await g.flush();
  await wait(60);
  const p = await saved(st, doc);
  expect([p.params.verticalStem, getKerningValue(p, left, right)]).toEqual([100, before + 10]);
});

it('adds 6 when clicking +2 three times quickly', async () => {
  const { doc, st, g } = await open();
  const el = document.querySelector('[data-kern-pair]')!;
  const [left, right] = el.getAttribute('data-kern-pair')!.split(':');
  const before = getKerningValue(doc.weights[400], left, right);
  fireEvent.click(el);
  for (let i = 0; i < 3; i++) fireEvent.click(screen.getByRole('button', { name: '+2' }));
  await g.flush();
  await wait(60);
  expect(getKerningValue(await saved(st, doc), left, right)).toBe(before + 6);
});

it('keeps a kerning pair automatic when focusing and blurring its input without changes', async () => {
  const { g } = await open();
  fireEvent.click(document.querySelector('[data-kern-pair]')!);
  const field = screen.getByRole('dialog').querySelector('input')!;
  fireEvent.focus(field);
  fireEvent.blur(field);
  await g.flush();
  await wait(20);
  expect(screen.getByRole('dialog').textContent).not.toMatch(/Manual/);
});

it('selects delete and toggle tools without altering the glyph until a point is clicked', async () => {
  const { g } = await open('R');
  const d = () => canvas().innerHTML.match(/ d="([^"]+)"/g)!.join();
  const before = d();
  for (const name of ['Borrar punto', 'Curva o esquina']) {
    fireEvent.click(screen.getByRole('button', { name }));
    await g.flush();
    expect([name, screen.getByRole('button', { name }).getAttribute('aria-pressed'), d() === before]).toEqual([
      name,
      'true',
      true,
    ]);
  }
});

it('flips a pasted SVG path upright and fits it to the replaced letter height', async () => {
  const { doc, st, g } = await open('R');
  const old = box(resolveGlyphContours(doc.weights[400], 'R'));
  fireEvent.click(screen.getByRole('button', { name: 'Pegar un trazado SVG' }));
  // An «L» in a 24 px icon. In SVG, y grows downwards: the foot is at y = 20..24.
  fireEvent.change(document.querySelector('textarea')!, {
    target: { value: 'M4 0 L8 0 L8 20 L20 20 L20 24 L4 24 Z' },
  });
  fireEvent.click([...document.querySelectorAll('textarea ~ div button')][0]);
  await g.flush();
  await wait(60);
  const cs = resolveGlyphContours(await saved(st, doc), 'R');
  const b = box(cs);
  const widthAt = (y: number) => {
    const xs = points(cs)
      .filter((p) => Math.abs(p.y - y) < 2)
      .map((p) => p.x);
    return Math.max(...xs) - Math.min(...xs);
  };
  expect(widthAt(b.minY)).toBeGreaterThan(widthAt(b.maxY) * 2);
  expect(Math.abs(b.minY - old.minY)).toBeLessThanOrEqual(2);
  expect(Math.abs(b.maxY - old.maxY)).toBeLessThanOrEqual(2);
});

it('deletes any point on closed outlines including the first point without losing others', () => {
  const p = createStudioDocument({ family: 'Uno', charset: 'spanish' }).weights[400];
  const bad: string[] = [];
  for (const name of ['O', 'R', 'S', 'a', 'eight']) {
    const cmds = contoursToEditable(resolveGlyphContours(p, name));
    cmds.forEach((c, i) => {
      if (c.type === 'Z') return;
      const next = deleteGlyphNode(cmds, i);
      if (next === cmds) return;
      const key = (q: { x?: number; y?: number }) => `${q.x},${q.y}`;
      const left = new Set(points(editableToContours(next)).map(key));
      if (left.has(key(c))) bad.push(`${name}#${i} still there`);
      for (const other of cmds) {
        if (other.type !== 'Z' && key(other) !== key(c) && !left.has(key(other))) {
          bad.push(`${name}#${i} lost ${key(other)}`);
        }
      }
    });
  }
  expect(bad).toEqual([]);
});

it('preserves grab offset when dragging a point off-centre', async () => {
  const { g } = await open('R');
  fireEvent.pointerDown(node(3), { button: 0, buttons: 1, clientX: 0, clientY: 0 });
  fireEvent.pointerUp(canvas());
  await g.flush();
  const x = num('Punto X');
  const y = num('Punto Y');
  const at = toScreen(x, y);
  const from = { clientX: at.clientX + 5, clientY: at.clientY + 5 };
  fireEvent.pointerDown(node(3), { button: 0, buttons: 1, ...from });
  fireEvent.pointerMove(canvas(), { buttons: 1, clientX: from.clientX + 40 * at.s, clientY: from.clientY });
  fireEvent.pointerUp(canvas(), { clientX: from.clientX + 40 * at.s, clientY: from.clientY });
  await g.flush();
  await wait(20);
  expect(Math.abs(num('Punto X') - (x + 40))).toBeLessThanOrEqual(1);
  expect(Math.abs(num('Punto Y') - y)).toBeLessThanOrEqual(1);
});

it('stops dragging a point when the pointer is released outside the canvas', async () => {
  const { g } = await open('R');
  fireEvent.pointerDown(node(3), { button: 0, buttons: 1, clientX: 500, clientY: 300 });
  fireEvent.pointerMove(canvas(), { buttons: 1, clientX: 520, clientY: 300 });
  fireEvent.pointerUp(document.body, { buttons: 0, clientX: 1300, clientY: 300 });
  await g.flush();
  await wait(20);
  const at = [num('Punto X'), num('Punto Y')];
  fireEvent.pointerMove(canvas(), { buttons: 0, clientX: 300, clientY: 500 });
  await wait(10);
  expect([num('Punto X'), num('Punto Y')]).toEqual(at);
});

it('moves the sidebearing guide line live while dragging a margin', async () => {
  await open('R');
  const handle = document.querySelector('[data-bearing="right"]')!;
  const line = () => handle.parentElement!.querySelector('line')!.getAttribute('x1');
  const before = line();
  fireEvent.pointerDown(handle, { button: 0, buttons: 1, clientX: 700, clientY: 400 });
  fireEvent.pointerMove(canvas(), { buttons: 1, clientX: 740, clientY: 400 });
  expect(line()).not.toBe(before);
});

it('keeps a kerning edit in Regular when switching to Bold before the engine responds', async () => {
  const doc = createStudioDocument({ family: 'Uno', charset: 'spanish' });
  doc.weights[700] = createBoldProjectFromRegular(doc.weights[400]);
  const bold = doc.weights[700].params.verticalStem;
  const st = createMemoryStorage([doc]);
  const g = gated();
  render(
    <App storage={st} initialDocument={doc} engineExecutor={g.run} locale="es" autosaveDebounceMs={5} />
  );
  await g.flush();
  fireEvent.click(document.querySelector('[data-kern-pair]')!);
  fireEvent.click(screen.getByRole('button', { name: '+10' }));
  fireEvent.click(screen.getByRole('button', { name: 'Negrita' }));
  await g.flush();
  await wait(60);
  const w = (await st.get(doc.id))!.weights;
  expect([w[400].kerning.pairs.some((k) => k.manual), w[700]!.params.verticalStem]).toEqual([
    true,
    bold,
  ]);
});

it('prevents a pending kerning edit from leaking into a newly created font', async () => {
  const { g } = await open();
  fireEvent.click(document.querySelector('[data-kern-pair]')!);
  const slot = () => document.querySelector('[data-kern-pair]')!;
  fireEvent.click(screen.getByRole('button', { name: '+10' }));
  fireEvent.click(screen.getAllByRole('button').find((b) => b.textContent?.includes('Uno'))!);
  fireEvent.click([...document.querySelectorAll('button')].find((b) => /nueva/i.test(b.textContent ?? ''))!);
  // The new font is ready before the pair is.
  await g.lastFirst();
  await g.flush();
  await wait(20);
  expect(screen.getAllByRole('button').some((b) => b.textContent?.trim() === 'Uno')).toBe(false);
  fireEvent.click(slot());
  expect(screen.getByRole('dialog').textContent).not.toMatch(/Manual/);
});

it('keeps a closed outline welded when moving its first point', () => {
  const p = createStudioDocument({ family: 'Uno', charset: 'spanish' }).weights[400];
  const cmds = contoursToEditable(resolveGlyphContours(p, 'O'));
  const next = moveGlyphAnchor(cmds, 0, cmds[0].x! + 20, cmds[0].y!);
  const last = next[next.findIndex((c) => c.type === 'Z') - 1];
  expect([last.x, last.y]).toEqual([next[0].x, next[0].y]);
});
