/**
 * @license
 * Copyright (c) 2026 Xue Studios LLC
 * SPDX-License-Identifier: Apache-2.0
 */
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import App from './App';
import { createStudioDocument } from './document';
import { createMemoryStorage } from './storage';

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

const canvas = () => document.querySelector('[data-node-index]')!.closest('svg')!;
const toScreen = (x: number, y: number) => {
  const [mx, my, w, h] = canvas().getAttribute('viewBox')!.split(/\s+/).map(Number);
  const s = Math.min(1136 / w, 720 / h);
  return {
    clientX: (1136 - w * s) / 2 + (x - mx) * s,
    clientY: (720 - h * s) / 2 + (-y - my) * s,
    s,
  };
};

async function openLetter(glyphName = 'A') {
  const doc = createStudioDocument({ family: 'Orilla Precision', charset: 'spanish' });
  const storage = createMemoryStorage([doc]);
  render(<App storage={storage} initialDocument={doc} locale="es" autosaveDebounceMs={5} />);
  const tile = await waitFor(() => {
    const el = document.querySelector(`button[data-glyph="${glyphName}"]`);
    expect(el).toBeTruthy();
    return el!;
  });
  fireEvent.click(tile);
  await waitFor(() => expect(screen.getByText(`Letra ${glyphName}`)).toBeTruthy());
  return { doc, storage };
}

describe('Glyph editor context menu, metric readouts, and selectable grids', () => {
  it('shows exact numeric metric values on guides and switches between grid modes', async () => {
    await openLetter('A');
    expect(screen.getByText(/Mayúscula · 700/)).toBeTruthy();
    expect(screen.getByText(/Base · 0/)).toBeTruthy();

    const gridSelect = screen.getByLabelText('Rejilla') as HTMLSelectElement;
    for (const kind of ['rectilinear', 'dots', 'isometric', 'italic'] as const) {
      fireEvent.change(gridSelect, { target: { value: kind } });
      expect(document.querySelector(`[data-grid-kind="${kind}"]`)).toBeTruthy();
    }
    expect(screen.getByLabelText('Paso de rejilla')).toBeTruthy();
  });

  it('opens a point context menu on right-click to align to a metric, delete a point, or close on Escape', async () => {
    await openLetter('A');
    const nodesBefore = document.querySelectorAll('[data-node-index]').length;
    const targetNode = document.querySelector('[data-node-index="2"]')!;

    // Right-click a node -> menu opens, Escape closes menu WITHOUT closing the glyph editor
    fireEvent.contextMenu(targetNode, { clientX: 400, clientY: 300 });
    expect(screen.getByRole('menu', { name: 'Acciones de edición de letra' })).toBeTruthy();
    fireEvent.keyDown(window, { key: 'Escape' });
    await waitFor(() => expect(screen.queryByRole('menu')).toBeNull());
    expect(screen.getByText('Letra A')).toBeTruthy();

    // Right-click again -> align point Y to Base (0)
    fireEvent.contextMenu(targetNode, { clientX: 400, clientY: 300 });
    fireEvent.click(screen.getByRole('menuitem', { name: /Alinear a Base/ }));
    await waitFor(() => {
      expect((screen.getByLabelText('Punto Y') as HTMLInputElement).value).toBe('0');
    });

    // Right-click again -> delete point
    fireEvent.contextMenu(document.querySelector('[data-node-index="2"]')!, {
      clientX: 400,
      clientY: 300,
    });
    fireEvent.click(screen.getByRole('menuitem', { name: 'Borrar punto' }));
    await waitFor(() => {
      expect(document.querySelectorAll('[data-node-index]').length).toBe(nodesBefore - 1);
    });
  });

  it('moves through the menu with the keyboard and gives the focus back to the point', async () => {
    await openLetter('A');
    const node = document.querySelector<SVGElement>('[data-node-index="2"]')!;
    node.focus();
    fireEvent.contextMenu(node, { clientX: 400, clientY: 300 });

    const items = screen.getAllByRole('menuitem');
    expect(document.activeElement).toBe(items[0]);
    fireEvent.keyDown(items[0], { key: 'ArrowDown' });
    expect(document.activeElement).toBe(items[1]);
    fireEvent.keyDown(items[1], { key: 'End' });
    expect(document.activeElement).toBe(items.at(-1));
    fireEvent.keyDown(items.at(-1)!, { key: 'ArrowDown' });
    expect(document.activeElement).toBe(items[0]);

    fireEvent.keyDown(items[0], { key: 'Escape' });
    await waitFor(() => expect(screen.queryByRole('menu')).toBeNull());
    expect(document.activeElement).toBe(node);
  });

  it('opens a segment context menu on right-click to insert a point directly on the contour', async () => {
    await openLetter('H');
    const nodesBefore = document.querySelectorAll('[data-node-index]').length;
    const n0 = document.querySelector('[data-node-index="0"]')!;
    const n1 = document.querySelector('[data-node-index="1"]')!;
    const midX =
      (Number(n0.getAttribute('x')) +
        Number(n0.getAttribute('width')) / 2 +
        Number(n1.getAttribute('x')) +
        Number(n1.getAttribute('width')) / 2) /
      2;
    const midY =
      (Number(n0.getAttribute('y')) +
        Number(n0.getAttribute('height')) / 2 +
        Number(n1.getAttribute('y')) +
        Number(n1.getAttribute('height')) / 2) /
      2;
    const pos = toScreen(midX, midY);

    fireEvent.contextMenu(canvas(), { clientX: pos.clientX, clientY: pos.clientY });
    const addBtn = screen.getByRole('menuitem', { name: 'Añadir punto aquí' });
    fireEvent.click(addBtn);

    await waitFor(() => {
      expect(document.querySelectorAll('[data-node-index]').length).toBe(nodesBefore + 1);
    });
  });

  it('snaps dragged points to the active grid and shows the live HUD, while Alt bypasses snapping', async () => {
    await openLetter('R');
    fireEvent.change(screen.getByLabelText('Rejilla'), { target: { value: 'rectilinear' } });
    fireEvent.change(screen.getByLabelText('Paso de rejilla'), { target: { value: '50' } });

    const targetNode = document.querySelector('[data-node-index="3"]')!;
    const startX = Number(targetNode.getAttribute('x')) + Number(targetNode.getAttribute('width')) / 2;
    const startY = Number(targetNode.getAttribute('y')) + Number(targetNode.getAttribute('height')) / 2;
    const at = toScreen(startX, startY);

    // Drag with snapping enabled -> snaps to 50u grid and shows live HUD
    fireEvent.pointerDown(targetNode, { button: 0, buttons: 1, clientX: at.clientX, clientY: at.clientY });
    fireEvent.pointerMove(canvas(), {
      buttons: 1,
      clientX: at.clientX + 41 * at.s,
      clientY: at.clientY - 38 * at.s,
    });
    expect(document.querySelector('[data-drag-hud="true"]')).toBeTruthy();
    const snappedX = Number((screen.getByLabelText('Punto X') as HTMLInputElement).value);
    const snappedY = Number((screen.getByLabelText('Punto Y') as HTMLInputElement).value);
    expect(snappedX % 50).toBe(0);
    expect(snappedY % 50).toBe(0);

    // Hold Alt during drag -> bypasses 50u grid for free 1-unit precision
    fireEvent.pointerMove(canvas(), {
      buttons: 1,
      altKey: true,
      clientX: at.clientX + 41 * at.s,
      clientY: at.clientY - 38 * at.s,
    });
    const freeX = Number((screen.getByLabelText('Punto X') as HTMLInputElement).value);
    expect(freeX % 50).not.toBe(0);
    fireEvent.pointerUp(canvas());
  });
});
