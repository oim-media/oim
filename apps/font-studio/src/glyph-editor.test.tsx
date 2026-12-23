/**
 * @license
 * Copyright (c) 2026 Xue Studios LLC
 * SPDX-License-Identifier: Apache-2.0
 */
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import {
  getKerningValue,
  resolveGlyphContours,
  type Contour,
} from '@oim-media/font-studio';
import App from './App';
import { createStudioDocument } from './document';
import {
  contoursToEditable,
  editableToContours,
  moveGlyphAnchor,
} from './glyph-editor-model';
import { createMemoryStorage } from './storage';

afterEach(cleanup);

function maxContourDiff(a: readonly Contour[], b: readonly Contour[]): number {
  expect(a.length).toBe(b.length);
  let maxDiff = 0;
  for (let ci = 0; ci < a.length; ci++) {
    const ca = a[ci].commands;
    const cb = b[ci].commands;
    expect(ca.length).toBe(cb.length);
    for (let i = 0; i < ca.length; i++) {
      const x = ca[i];
      const y = cb[i];
      expect(x.type).toBe(y.type);
      if (x.type === 'M' || x.type === 'L') {
        if (y.type === 'M' || y.type === 'L') {
          maxDiff = Math.max(maxDiff, Math.abs(x.x - y.x), Math.abs(x.y - y.y));
        }
      } else if (x.type === 'C' && y.type === 'C') {
        maxDiff = Math.max(
          maxDiff,
          Math.abs(x.cp1x - y.cp1x),
          Math.abs(x.cp1y - y.cp1y),
          Math.abs(x.cp2x - y.cp2x),
          Math.abs(x.cp2y - y.cp2y),
          Math.abs(x.x - y.x),
          Math.abs(x.y - y.y)
        );
      }
    }
  }
  return maxDiff;
}

describe('Hito 2 — Glyph editor (Screen 2) and kerning pair editor (Screen 3)', () => {
  it('opening and saving without edits preserves all 116 Spanish glyphs within 0.1 tolerance', () => {
    const doc = createStudioDocument({ family: 'Orilla Roundtrip', charset: 'spanish' });
    const project = doc.weights[400];
    const encodedGlyphs = Object.values(project.glyphs).filter((g) => g.codepoints.length > 0);
    expect(encodedGlyphs.length).toBeGreaterThanOrEqual(116);

    for (const g of encodedGlyphs) {
      const before = resolveGlyphContours(project, g.name);
      const editable = contoursToEditable(before);
      const after = editableToContours(editable);
      const diff = maxContourDiff(before, after);
      expect(diff, `glyph ${g.name} max contour diff`).toBeLessThanOrEqual(0.1);
    }
  });

  it('moving one point translates only that anchor and its attached handles, and supports keyboard 1u/10u/Delete/Esc', async () => {
    const doc = createStudioDocument({ family: 'Orilla Node', charset: 'spanish' });
    const project = doc.weights[400];
    const cmds = contoursToEditable(resolveGlyphContours(project, 'R'));
    const targetIdx = cmds.findIndex((c, idx) => idx > 1 && c.type === 'C');
    expect(targetIdx).toBeGreaterThan(1);

    const before = structuredClone(cmds);
    const dx = 15;
    const dy = -10;
    const moved = moveGlyphAnchor(cmds, targetIdx, (before[targetIdx].x ?? 0) + dx, (before[targetIdx].y ?? 0) + dy);

    // Moved anchor and its incoming cp2 + next segment's outgoing cp1 translated by (dx, dy)
    expect(moved[targetIdx].x).toBe((before[targetIdx].x ?? 0) + dx);
    expect(moved[targetIdx].y).toBe((before[targetIdx].y ?? 0) + dy);
    if (before[targetIdx].cp2x !== undefined) {
      expect(moved[targetIdx].cp2x).toBe(before[targetIdx].cp2x + dx);
      expect(moved[targetIdx].cp2y).toBe(before[targetIdx].cp2y! + dy);
    }
    if (moved[targetIdx + 1]?.type === 'C' && before[targetIdx + 1]?.cp1x !== undefined) {
      expect(moved[targetIdx + 1].cp1x).toBe(before[targetIdx + 1].cp1x! + dx);
      expect(moved[targetIdx + 1].cp1y).toBe(before[targetIdx + 1].cp1y! + dy);
    }

    // Every unrelated command is untouched
    for (let i = 0; i < before.length; i++) {
      if (i === targetIdx || i === targetIdx + 1) continue;
      expect(moved[i]).toEqual(before[i]);
    }

    // UI keyboard check: ArrowRight (+1), Shift+ArrowUp (+10), Delete, Esc -> back to grid
    const storage = createMemoryStorage([doc]);
    render(<App storage={storage} initialDocument={doc} locale="es" autosaveDebounceMs={5} />);

    fireEvent.click(document.querySelector('button[data-glyph="R"]')!);
    await waitFor(() => {
      expect(screen.getByText('Letra R')).toBeTruthy();
    });

    const xInput = screen.getByLabelText('Punto X') as HTMLInputElement;
    const yInput = screen.getByLabelText('Punto Y') as HTMLInputElement;
    const x0 = Number(xInput.value);
    const y0 = Number(yInput.value);

    fireEvent.keyDown(window, { key: 'ArrowRight' });
    await waitFor(() => expect(Number((screen.getByLabelText('Punto X') as HTMLInputElement).value)).toBe(x0 + 1));

    fireEvent.keyDown(window, { key: 'ArrowUp', shiftKey: true });
    await waitFor(() => expect(Number((screen.getByLabelText('Punto Y') as HTMLInputElement).value)).toBe(y0 + 10));

    const nodesBeforeDelete = document.querySelectorAll('rect[data-node-index]').length;
    fireEvent.keyDown(window, { key: 'Delete' });
    await waitFor(() => {
      expect(document.querySelectorAll('rect[data-node-index]').length).toBe(nodesBeforeDelete - 1);
    });

    fireEvent.keyDown(window, { key: 'Escape' });
    await waitFor(() => {
      expect(screen.queryByText('Letra R')).toBeNull();
      expect(screen.getByText('Ajustes')).toBeTruthy();
    });
  });

  it('editing "n" also updates "ñ", and detaching "ñ" makes it independent from further edits to "n"', async () => {
    const doc = createStudioDocument({ family: 'Orilla Ntilde', charset: 'spanish' });
    const storage = createMemoryStorage([doc]);
    const initialNtilde = structuredClone(resolveGlyphContours(doc.weights[400], 'ntilde'));

    render(<App storage={storage} initialDocument={doc} locale="es" autosaveDebounceMs={5} />);

    // Open ñ -> shows component prompt -> click Editar «n»
    fireEvent.click(document.querySelector('button[data-glyph="ntilde"]')!);
    await waitFor(() => {
      expect(screen.getByRole('button', { name: 'Editar «n»' })).toBeTruthy();
    });
    fireEvent.click(screen.getByRole('button', { name: 'Editar «n»' }));
    await waitFor(() => expect(screen.getByText('Letra n')).toBeTruthy());

    // Edit "n" with a distinct custom closed path via Paste SVG
    fireEvent.click(screen.getByRole('button', { name: 'Pegar un trazado SVG' }));
    fireEvent.change(screen.getByRole('textbox', { name: 'Pegar un trazado SVG' }), {
      target: { value: 'M50 0 L50 520 L380 520 L380 0 Z' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Aplicar trazado' }));

    await waitFor(async () => {
      const saved = (await storage.get(doc.id))!;
      expect(saved.weights[400].glyphs.n.handEdited).toBe(true);
    });

    const afterFirstEdit = (await storage.get(doc.id))!;
    const ntildeAfterN = resolveGlyphContours(afterFirstEdit.weights[400], 'ntilde');
    expect(ntildeAfterN).not.toEqual(initialNtilde);

    // Now switch back to ñ and detach it from n
    fireEvent.click(screen.getByRole('button', { name: 'ñ' }));
    await waitFor(() => expect(screen.getByRole('button', { name: 'Separar de «n»' })).toBeTruthy());
    fireEvent.click(screen.getByRole('button', { name: 'Separar de «n»' }));

    await waitFor(async () => {
      const saved = (await storage.get(doc.id))!;
      expect(saved.weights[400].glyphs.ntilde.components).toBeUndefined();
      expect(saved.weights[400].glyphs.ntilde.handEdited).toBe(true);
    });
    const detachedNtilde = structuredClone(
      resolveGlyphContours((await storage.get(doc.id))!.weights[400], 'ntilde')
    );

    // Edit "n" a second time -> detached "ñ" must NOT change
    fireEvent.click(screen.getByRole('button', { name: 'n' }));
    await waitFor(() => expect(screen.getByText('Letra n')).toBeTruthy());
    fireEvent.click(screen.getByRole('button', { name: 'Pegar un trazado SVG' }));
    fireEvent.change(screen.getByRole('textbox', { name: 'Pegar un trazado SVG' }), {
      target: { value: 'M80 0 L80 480 L240 480 L240 0 Z' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Aplicar trazado' }));

    const nBeforeSecondEdit = structuredClone(afterFirstEdit.weights[400].glyphs.n.contours);
    await waitFor(async () => {
      const saved = (await storage.get(doc.id))!;
      expect(saved.weights[400].glyphs.n.contours).not.toEqual(nBeforeSecondEdit);
    });

    const finalProject = (await storage.get(doc.id))!.weights[400];
    expect(resolveGlyphContours(finalProject, 'ntilde')).toEqual(detachedNtilde);
  });

  it('rejects an invalid pasted SVG path with a clear reason and preserves the previous letter', async () => {
    const doc = createStudioDocument({ family: 'Orilla Paste', charset: 'spanish' });
    const storage = createMemoryStorage([doc]);
    const originalR = structuredClone(doc.weights[400].glyphs.R.contours);

    render(<App storage={storage} initialDocument={doc} locale="es" autosaveDebounceMs={5} />);

    fireEvent.click(document.querySelector('button[data-glyph="R"]')!);
    await waitFor(() => expect(screen.getByText('Letra R')).toBeTruthy());

    fireEvent.click(screen.getByRole('button', { name: 'Pegar un trazado SVG' }));
    fireEvent.change(screen.getByRole('textbox', { name: 'Pegar un trazado SVG' }), {
      target: { value: 'M0 0 <script> L100 100' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Aplicar trazado' }));

    await waitFor(() => {
      const alert = screen.getByRole('alert');
      expect(alert.textContent).toMatch(/carácter no válido|invalid character/i);
    });

    // Previous R contours remain completely intact
    const saved = (await storage.get(doc.id))!;
    expect(saved.weights[400].glyphs.R.contours).toEqual(originalR);
    expect(saved.weights[400].glyphs.R.handEdited).toBe(false);
  });

  it('keeps a kerning pair set to 0 in the proof line at 0 even after changing a global setting', async () => {
    const doc = createStudioDocument({
      family: 'Orilla Kern',
      charset: 'spanish',
      proofText: 'To',
    });
    expect(getKerningValue(doc.weights[400], 'T', 'o')).toBeLessThan(0);

    const storage = createMemoryStorage([doc]);
    render(<App storage={storage} initialDocument={doc} locale="es" autosaveDebounceMs={5} />);

    // Click between T and o in the proof SVG
    const pairHit = document.querySelector('rect[data-kern-pair="T:o"]')!;
    expect(pairHit).toBeTruthy();
    fireEvent.click(pairHit);

    const kernInput = screen.getByLabelText('Ajuste del par') as HTMLInputElement;
    fireEvent.change(kernInput, { target: { value: '0' } });
    fireEvent.keyDown(kernInput, { key: 'Enter' });

    await waitFor(async () => {
      const saved = (await storage.get(doc.id))!;
      expect(getKerningValue(saved.weights[400], 'T', 'o')).toBe(0);
    });

    // Now change a global parameter (Remates -> 40)
    const serifSlider = screen.getByLabelText('Remates') as HTMLInputElement;
    fireEvent.pointerDown(serifSlider);
    fireEvent.change(serifSlider, { target: { value: '40' } });
    fireEvent.pointerUp(serifSlider);

    await waitFor(async () => {
      const saved = (await storage.get(doc.id))!;
      expect(saved.weights[400].params.serif).toBe(40);
      expect(getKerningValue(saved.weights[400], 'T', 'o')).toBe(0);
    });
  });
});
