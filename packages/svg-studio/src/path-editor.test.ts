/**
 * @license
 * Copyright (c) 2026 Xue Studios LLC
 * SPDX-License-Identifier: Apache-2.0
 */
import { test } from 'vitest';
import assert from 'node:assert/strict';
import {
  parsePathToCommands,
  serializeCommandsToPath,
  moveCommandAnchor,
  moveControlHandle,
  setNodeHandleMode,
  insertNodeOnSegment,
  deletePathNode,
  convertSegmentType,
  toggleSubpathClosed,
  primitiveShapeToPathCommands,
  computeCommandsBBox,
} from './path-editor';
import { exportCleanSvg, hydrateDocumentFromSvg } from './document';

test('parsePathToCommands parses M/L/H/V/C/S/Q/T/A/Z and serializes compactly', () => {
  const cmds = parsePathToCommands('M 10 20 h 30 v 40 C 50 70 70 70 80 60 Q 90 40 100 20 Z');
  assert.equal(cmds[0].type, 'M');
  assert.equal(cmds[1].type, 'L');
  assert.equal(cmds[1].x, 40);
  assert.equal(cmds[2].y, 60);
  assert.equal(cmds[3].type, 'C');
  assert.equal(cmds[4].type, 'Q');
  assert.equal(cmds[5].type, 'Z');

  const d = serializeCommandsToPath(cmds, 1);
  assert.ok(d.startsWith('M10 20L40 20L40 60C50 70 70 70 80 60Q90 40 100 20Z'));
});

test('moveCommandAnchor moves node and keeps attached Bezier handles synchronized', () => {
  const cmds = parsePathToCommands('M 0 0 C 10 0 40 0 50 50 C 60 100 90 100 100 50');
  const moved = moveCommandAnchor(cmds, 1, 60, 65);
  assert.equal(moved[1].x, 60);
  assert.equal(moved[1].y, 65);
  // Incoming cp2 shifted by (+10, +15)
  assert.equal(moved[1].cp2x, 50);
  assert.equal(moved[1].cp2y, 15);
  // Outgoing next cp1 shifted by (+10, +15)
  assert.equal(moved[2].cp1x, 70);
  assert.equal(moved[2].cp1y, 115);
});

test('moveControlHandle respects smooth (symmetric) and asymmetric constraints', () => {
  let cmds = parsePathToCommands('M 0 50 C 10 20 40 20 50 50 C 60 80 90 80 100 50');
  cmds = setNodeHandleMode(cmds, 1, 'smooth');
  const afterSmooth = moveControlHandle(cmds, 1, 'cp2', 30, 50);
  // Mirror across anchor (50, 50): cp1 of next segment must become (70, 50)
  assert.equal(afterSmooth[2].cp1x, 70);
  assert.equal(afterSmooth[2].cp1y, 50);

  // Asymmetric preserves length of opposite handle while keeping collinearity
  let asym = setNodeHandleMode(afterSmooth, 1, 'asymmetric');
  asym = moveControlHandle(asym, 1, 'cp2', 50, 10); // pointing up (dx=0, dy=-40)
  // Opposite handle length was 20, so next cp1 should point down at (50, 70)
  assert.ok(Math.abs((asym[2].cp1x ?? 0) - 50) < 0.01);
  assert.ok(Math.abs((asym[2].cp1y ?? 0) - 70) < 0.01);
});

test('insertNodeOnSegment performs exact de Casteljau subdivision on cubic Bezier and line', () => {
  const line = parsePathToCommands('M 0 0 L 100 0');
  const splitLine = insertNodeOnSegment(line, 1, 0.5);
  assert.equal(splitLine.commands.length, 3);
  assert.equal(splitLine.commands[1].x, 50);
  assert.equal(splitLine.commands[1].y, 0);

  const cubic = parsePathToCommands('M 0 0 C 0 100 100 100 100 0');
  const splitCubic = insertNodeOnSegment(cubic, 1, 0.5);
  assert.equal(splitCubic.commands.length, 3);
  // Midpoint of cubic (0,0)-(0,100)-(100,100)-(100,0) at t=0.5 is (50, 75)
  assert.equal(splitCubic.commands[1].x, 50);
  assert.equal(splitCubic.commands[1].y, 75);
});

test('convertSegmentType (L <-> Q <-> C), toggleSubpathClosed, deletePathNode, and primitive conversion work', () => {
  const cmds = parsePathToCommands('M 0 0 L 90 0 L 90 90');
  const asQ = convertSegmentType(cmds, 1, 'Q');
  assert.equal(asQ[1].type, 'Q');
  assert.equal(asQ[1].cp1x, 45);

  const asC = convertSegmentType(asQ, 1, 'C');
  assert.equal(asC[1].type, 'C');

  const closed = toggleSubpathClosed(asC, 1);
  assert.equal(closed[closed.length - 1].type, 'Z');
  const reopened = toggleSubpathClosed(closed, 1);
  assert.notEqual(reopened[reopened.length - 1].type, 'Z');

  const deleted = deletePathNode(reopened, 1);
  assert.equal(deleted.length, 2);

  const circleCmds = primitiveShapeToPathCommands({ type: 'circle', cx: 50, cy: 50, r: 25 });
  const box = computeCommandsBBox(circleCmds);
  assert.ok(Math.abs(box.width - 50) < 0.2);
  assert.ok(Math.abs(box.height - 50) < 0.2);
});

test('round-trips relative commands and arcs through the core', async () => {
  const { normalizeSvg } = await import('@oim-media/core/v2');
  const input = 'm0 0 l10 0 a5 5 0 0 1 10 0 z';
  const out = serializeCommandsToPath(parsePathToCommands(input), 2);
  const box = (d: string) => {
    const r = normalizeSvg(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 30 30"><path d="${d}"/></svg>`);
    assert.ok(r.ok);
    return computeCommandsBBox(parsePathToCommands(r.ok ? r.value.paths[0].d : ''));
  };
  const a = box(input);
  const b = box(out);
  for (const k of ['minX', 'minY', 'maxX', 'maxY'] as const) assert.ok(Math.abs(a[k] - b[k]) <= 0.5, k);
});

test('never drops a drawing command', () => {
  const input = 'M0 0 L1 1 H5 V5 C1 1 2 2 3 3 S4 4 5 5 Q6 6 7 7 T8 8 A1 1 0 0 1 9 9 Z';
  const drawing = input.match(/[MLHVCSQTAZ]/g)!.length;
  assert.ok(parsePathToCommands(input).length >= drawing);
});

test('arc flags written without separators draw the same arc', () => {
  const read = (d: string) => serializeCommandsToPath(parsePathToCommands(d), 2);
  const same: [string, string][] = [
    ['M10 50a40 40 0 0180 0z', 'M10 50a40 40 0 0 1 80 0z'],
    ['M10 50a40 40 0 01 80 0z', 'M10 50a40 40 0 0 1 80 0z'],
    ['M90 50a40 40 0 01-80 0z', 'M90 50a40 40 0 0 1 -80 0z'],
    ['M0 0A5 5 0 11.5.5', 'M0 0A5 5 0 1 1 .5 .5'],
    ['M0 0A5 5 0 000.5 8', 'M0 0A5 5 0 0 0 0.5 8'],
    ['M10 50a40 40 0 0140-40 40 40 0 0140 40z', 'M10 50a40 40 0 0 1 40 -40a40 40 0 0 1 40 40z'],
  ];
  for (const [compact, spaced] of same) assert.equal(read(compact), read(spaced));
  assert.equal(read('M10 50a40 40 0 0180 0z'), 'M10 50C10 27.91 27.91 10 50 10C72.09 10 90 27.91 90 50Z');
});

test('an SVG with compact arcs keeps its shape when opened and exported', () => {
  const svg = (d: string) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><path fill="#000000" d="${d}"/></svg>`;
  const exported = (d: string) => exportCleanSvg(hydrateDocumentFromSvg(svg(d))).replace(/id="[^"]*"/g, '');
  assert.equal(exported('M10 50a40 40 0 0180 0z'), exported('M10 50a40 40 0 0 1 80 0z'));
});
