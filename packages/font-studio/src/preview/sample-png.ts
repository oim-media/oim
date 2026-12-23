/**
 * @license
 * Copyright (c) 2026 Xue Studios LLC
 * SPDX-License-Identifier: Apache-2.0
 */

import { zlibSync } from 'fflate';
import type { Contour, FontProject } from '../schema/types.js';
import { flattenContour } from '../geometry/contours.js';
import { buildCodepointMap, layoutLine, SPECIMEN_HAMBURGEFONSTIV } from './render.js';

export const SAMPLE_PNG_WIDTH = 1200;
export const MAX_SAMPLE_TEXT = 40;

const PAD = 48;
const TITLE_SIZE = 150;
const ALPHABET_SIZE = 56;
const ALPHABET = ['ABCDEFGHIJKLMNOPQRSTUVWXYZ', 'abcdefghijklmnopqrstuvwxyz', '0123456789  ÁÉÍÓÚÑ áéíóúñ ¿?¡!&'];
/** Horizontal scans per pixel row; coverage along the row is exact. */
const SCANS = 5;

interface Edge {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
  dir: 1 | -1;
}

/** Adds the ink of `contours` (nonzero rule, as fonts are filled) to a 0..1 coverage buffer. */
function addInk(
  ink: Float32Array,
  width: number,
  height: number,
  contours: readonly Contour[],
  originX: number,
  baselineY: number,
  scale: number
): void {
  const edges: Edge[] = [];
  let top = Infinity;
  let bottom = -Infinity;
  for (const contour of contours) {
    const pts = flattenContour(contour, 12).map((p) => ({ x: originX + p.x * scale, y: baselineY - p.y * scale }));
    pts.forEach((a, i) => {
      const b = pts[(i + 1) % pts.length];
      top = Math.min(top, a.y);
      bottom = Math.max(bottom, a.y);
      if (a.y < b.y) edges.push({ x0: a.x, y0: a.y, x1: b.x, y1: b.y, dir: 1 });
      else if (a.y > b.y) edges.push({ x0: b.x, y0: b.y, x1: a.x, y1: a.y, dir: -1 });
    });
  }

  for (let row = Math.max(0, Math.floor(top)); row < Math.min(height, Math.ceil(bottom)); row++) {
    for (let s = 0; s < SCANS; s++) {
      const y = row + (s + 0.5) / SCANS;
      const hits = edges
        .filter((e) => e.y0 <= y && e.y1 > y)
        .map((e) => ({ x: e.x0 + ((y - e.y0) / (e.y1 - e.y0)) * (e.x1 - e.x0), dir: e.dir }))
        .sort((a, b) => a.x - b.x);
      let winding = 0;
      for (let i = 0; i + 1 < hits.length; i++) {
        winding += hits[i].dir;
        if (winding === 0) continue;
        const from = Math.max(0, hits[i].x);
        const to = Math.min(width, hits[i + 1].x);
        for (let x = Math.floor(from); x < to; x++) {
          ink[row * width + x] += (Math.min(to, x + 1) - Math.max(from, x)) / SCANS;
        }
      }
    }
  }
}

function crc32(bytes: Uint8Array): number {
  let crc = ~0;
  for (const byte of bytes) {
    crc ^= byte;
    for (let k = 0; k < 8; k++) crc = (crc >>> 1) ^ (crc & 1 ? 0xedb88320 : 0);
  }
  return ~crc >>> 0;
}

function pngChunk(type: string, data: Uint8Array): Uint8Array {
  const out = new Uint8Array(12 + data.length);
  const view = new DataView(out.buffer);
  view.setUint32(0, data.length);
  for (let i = 0; i < 4; i++) out[4 + i] = type.charCodeAt(i);
  out.set(data, 8);
  view.setUint32(8 + data.length, crc32(out.subarray(4, 8 + data.length)));
  return out;
}

/** 8-bit grayscale PNG, one filterless row after another. */
function encodeGrayPng(gray: Uint8Array, width: number, height: number): Uint8Array {
  const header = new Uint8Array(13);
  const view = new DataView(header.buffer);
  view.setUint32(0, width);
  view.setUint32(4, height);
  header[8] = 8;
  const rows = new Uint8Array(height * (width + 1));
  for (let y = 0; y < height; y++) rows.set(gray.subarray(y * width, (y + 1) * width), y * (width + 1) + 1);
  const parts = [
    Uint8Array.of(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a),
    pngChunk('IHDR', header),
    pngChunk('IDAT', zlibSync(rows, { level: 6 })),
    pngChunk('IEND', new Uint8Array(0)),
  ];
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let at = 0;
  for (const p of parts) {
    out.set(p, at);
    at += p.length;
  }
  return out;
}

/**
 * Black on white PNG with `sampleText` large and the alphabet below, drawn from the project's outlines.
 * No DOM and no browser, so it runs in Cloudflare Workers.
 */
export function renderSamplePng(project: FontProject, sampleText: string = SPECIMEN_HAMBURGEFONSTIV): Uint8Array {
  const text = sampleText.replace(/\s+/g, ' ').trim();
  if (text.length === 0 || [...text].length > MAX_SAMPLE_TEXT) {
    throw new Error(`Sample text needs 1 to ${MAX_SAMPLE_TEXT} characters`);
  }
  const codepoints = buildCodepointMap(project);
  const cache = new Map<string, Contour[]>();
  const usable = SAMPLE_PNG_WIDTH - PAD * 2;
  const { ascender, descender, unitsPerEm } = project.metrics;

  let y = PAD;
  const lines = [text, ...ALPHABET].map((line, i) => {
    const wanted = i === 0 ? TITLE_SIZE : ALPHABET_SIZE;
    const natural = layoutLine(project, codepoints, cache, line, 0, wanted, true).endX;
    const size = natural > usable ? (wanted * usable) / natural : wanted;
    const baseline = y + (ascender / unitsPerEm) * size;
    y = baseline - (descender / unitsPerEm) * size + (i === 0 ? 24 : 8);
    return { size, baseline, glyphs: layoutLine(project, codepoints, cache, line, PAD, size, true).glyphs };
  });

  const height = Math.ceil(y + PAD);
  const ink = new Float32Array(SAMPLE_PNG_WIDTH * height);
  for (const { size, baseline, glyphs } of lines) {
    for (const g of glyphs) addInk(ink, SAMPLE_PNG_WIDTH, height, g.contours, g.x, baseline, size / unitsPerEm);
  }
  return encodeGrayPng(Uint8Array.from(ink, (v) => Math.round(255 * (1 - Math.min(1, v)))), SAMPLE_PNG_WIDTH, height);
}
