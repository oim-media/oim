/**
 * @license
 * Copyright (c) 2026 Xue Studios LLC
 * SPDX-License-Identifier: Apache-2.0
 */

import { unzlibSync, zlibSync } from 'fflate';
import type { Contour, Point } from '../schema/types.js';
import { computeContoursBBox, flattenContour } from '../geometry/contours.js';

export const RASTER_SIZE = 128;
export const RASTER_PAD = 6;
export const RASTER_WORDS = (RASTER_SIZE * RASTER_SIZE) / 32; // 512 Uint32 words = 2048 bytes
export const COARSE_SIZE = 16;
export const COARSE_WORDS = (COARSE_SIZE * COARSE_SIZE) / 32; // 8 Uint32 words = 32 bytes

const B64_ALPHA = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
const B64_REV = new Int8Array(128).fill(-1);
for (let i = 0; i < B64_ALPHA.length; i++) {
  B64_REV[B64_ALPHA.charCodeAt(i)] = i;
}

export function bytesToBase64(bytes: Uint8Array): string {
  let out = '';
  for (let i = 0; i < bytes.length; i += 3) {
    const b0 = bytes[i];
    const b1 = i + 1 < bytes.length ? bytes[i + 1] : 0;
    const b2 = i + 2 < bytes.length ? bytes[i + 2] : 0;
    const n = (b0 << 16) | (b1 << 8) | b2;
    out += B64_ALPHA[(n >>> 18) & 63];
    out += B64_ALPHA[(n >>> 12) & 63];
    out += i + 1 < bytes.length ? B64_ALPHA[(n >>> 6) & 63] : '=';
    out += i + 2 < bytes.length ? B64_ALPHA[n & 63] : '=';
  }
  return out;
}

export function base64ToBytes(str: string): Uint8Array {
  const out: number[] = [];
  let buf = 0;
  let bits = 0;
  for (let i = 0; i < str.length; i++) {
    const c = str.charCodeAt(i);
    if (c === 61) break;
    if (c >= 128) continue;
    const v = B64_REV[c];
    if (v < 0) continue;
    buf = (buf << 6) | v;
    bits += 6;
    if (bits >= 8) {
      bits -= 8;
      out.push((buf >>> bits) & 0xff);
    }
  }
  return new Uint8Array(out);
}

/** Compress binary payload with deterministic zlib level 9 and encode as base64. */
export function compressToBase64(bytes: Uint8Array): string {
  return bytesToBase64(zlibSync(bytes, { level: 9 }));
}

/** Decode base64 and inflate zlib binary payload. */
export function decompressFromBase64(b64: string): Uint8Array {
  return unzlibSync(base64ToBytes(b64));
}

/** Pack a `0`/`1` Uint8Array mask into 1-bit-per-pixel Uint32Array (32x faster bitwise IoU). */
export function packMaskBits(mask: Uint8Array): Uint32Array {
  const words = new Uint32Array(Math.ceil(mask.length / 32));
  for (let i = 0; i < mask.length; i++) {
    if (mask[i]) {
      words[i >>> 5] |= 1 << (i & 31);
    }
  }
  return words;
}

/** Unpack a 1-bit-per-pixel Uint32Array back into a `0`/`1` Uint8Array mask. */
export function unpackMaskBits(words: Uint32Array, length: number): Uint8Array {
  const out = new Uint8Array(length);
  for (let i = 0; i < length; i++) {
    out[i] = (words[i >>> 5] >>> (i & 31)) & 1;
  }
  return out;
}

function popcount32(x: number): number {
  let n = x - ((x >>> 1) & 0x55555555);
  n = (n & 0x33333333) + ((n >>> 2) & 0x33333333);
  return (((n + (n >>> 4)) & 0x0f0f0f0f) * 0x01010101) >>> 24;
}

/** Ultra-fast bitwise IoU on packed Uint32Array masks (~30x faster than byte loops). */
export function packedMaskIoU(a: Uint32Array, b: Uint32Array): number {
  let inter = 0;
  let union = 0;
  const n = Math.min(a.length, b.length);
  for (let i = 0; i < n; i++) {
    const va = a[i];
    const vb = b[i];
    const iv = va & vb;
    const uv = va | vb;
    if (iv !== 0) inter += popcount32(iv);
    if (uv !== 0) union += popcount32(uv);
  }
  return union === 0 ? 0 : inter / union;
}

export function packedMaskCount(a: Uint32Array): number {
  let c = 0;
  for (let i = 0; i < a.length; i++) {
    if (a[i] !== 0) c += popcount32(a[i]);
  }
  return c;
}

/**
 * Shear contours horizontally by `-tan(angleDeg)` around y=0 to remove oblique slant.
 */
export function deslantContours(contours: readonly Contour[], angleDeg: number): Contour[] {
  if (Math.abs(angleDeg) < 0.25) {
    return contours.map((c) => ({ commands: c.commands.map((cmd) => ({ ...cmd })) }));
  }
  const shear = -Math.tan((angleDeg * Math.PI) / 180);
  return contours.map((c) => ({
    commands: c.commands.map((cmd) => {
      if (cmd.type === 'Z') return { type: 'Z' };
      if (cmd.type === 'C') {
        return {
          type: 'C',
          cp1x: cmd.cp1x + cmd.cp1y * shear,
          cp1y: cmd.cp1y,
          cp2x: cmd.cp2x + cmd.cp2y * shear,
          cp2y: cmd.cp2y,
          x: cmd.x + cmd.y * shear,
          y: cmd.y,
        };
      }
      return { type: cmd.type, x: cmd.x + cmd.y * shear, y: cmd.y };
    }),
  }));
}

/**
 * Estimate dominant italic/oblique slant angle (in degrees) from near-vertical segments
 * across structural upright glyphs (H, E, F, L, B, D, P, R, n, h, m).
 */
export function estimateFontSlantDeg(glyphContours: Readonly<Record<string, readonly Contour[]>>): number {
  const probeNames = ['H', 'E', 'F', 'L', 'B', 'D', 'P', 'R', 'n', 'h', 'm'];
  const weightedAngles: Array<{ angle: number; weight: number }> = [];

  for (const name of probeNames) {
    const cs = glyphContours[name];
    if (!cs || cs.length === 0) continue;
    for (const c of cs) {
      const poly = flattenContour(c, 8);
      for (let i = 0; i < poly.length; i++) {
        const p0 = poly[i];
        const p1 = poly[(i + 1) % poly.length];
        const dx = p1.x - p0.x;
        const dy = p1.y - p0.y;
        const len = Math.hypot(dx, dy);
        if (len < 60) continue;
        const absDy = Math.abs(dy);
        if (absDy < len * 0.9) continue;
        const signedDx = dy >= 0 ? dx : -dx;
        const deg = (Math.atan2(signedDx, absDy) * 180) / Math.PI;
        if (Math.abs(deg) <= 24) {
          weightedAngles.push({ angle: deg, weight: len });
        }
      }
    }
  }

  if (weightedAngles.length === 0) return 0;
  weightedAngles.sort((a, b) => a.angle - b.angle);
  const totalW = weightedAngles.reduce((s, a) => s + a.weight, 0);
  let acc = 0;
  for (const item of weightedAngles) {
    acc += item.weight;
    if (acc >= totalW * 0.5) {
      return Math.abs(item.angle) < 1.2 ? 0 : Number(item.angle.toFixed(2));
    }
  }
  return 0;
}

/**
 * Exact scanline even-odd polygon rasterizer onto a `size x size` binary mask (`0`/`1`).
 */
export function rasterizeContours(
  contours: readonly Contour[],
  mode: 'anisotropic' | 'uniform',
  size = RASTER_SIZE,
  pad = RASTER_PAD
): Uint8Array {
  const mask = new Uint8Array(size * size);
  const box = computeContoursBBox(contours);
  if (!box || box.width < 1e-3 || box.height < 1e-3) return mask;

  const inner = size - pad * 2;
  let sx: number;
  let sy: number;
  let ox: number;
  let oy: number;

  if (mode === 'anisotropic') {
    sx = inner / box.width;
    sy = inner / box.height;
    ox = pad - box.minX * sx;
    oy = pad - box.minY * sy;
  } else {
    const s = Math.min(inner / box.width, inner / box.height);
    sx = s;
    sy = s;
    const drawW = box.width * s;
    const drawH = box.height * s;
    ox = pad + (inner - drawW) * 0.5 - box.minX * s;
    oy = pad + (inner - drawH) * 0.5 - box.minY * s;
  }

  const polys: Point[][] = contours.map((c) =>
    flattenContour(c, 12).map((p) => ({
      x: p.x * sx + ox,
      y: size - 1 - (p.y * sy + oy),
    }))
  );

  const crossings: number[] = [];
  for (let row = 0; row < size; row++) {
    const y = row + 0.5;
    crossings.length = 0;
    for (const poly of polys) {
      const n = poly.length;
      for (let i = 0; i < n; i++) {
        const p0 = poly[i];
        const p1 = poly[(i + 1) % n];
        if ((p0.y <= y && p1.y > y) || (p1.y <= y && p0.y > y)) {
          const t = (y - p0.y) / (p1.y - p0.y);
          crossings.push(p0.x + t * (p1.x - p0.x));
        }
      }
    }
    if (crossings.length < 2) continue;
    crossings.sort((a, b) => a - b);
    const rowOff = row * size;
    for (let k = 0; k + 1 < crossings.length; k += 2) {
      const x0 = Math.max(0, Math.ceil(crossings[k] - 0.5));
      const x1 = Math.min(size - 1, Math.floor(crossings[k + 1] - 0.5));
      for (let x = x0; x <= x1; x++) {
        mask[rowOff + x] = 1;
      }
    }
  }

  return mask;
}

/**
 * Downsample a `128x128` binary mask into a coarse `16x16` binary mask.
 */
export function downsampleCoarse16(mask: Uint8Array, size = RASTER_SIZE): Uint8Array {
  const coarse = new Uint8Array(COARSE_SIZE * COARSE_SIZE);
  const block = size / COARSE_SIZE;
  const threshold = block * block * 0.35;
  for (let cy = 0; cy < COARSE_SIZE; cy++) {
    for (let cx = 0; cx < COARSE_SIZE; cx++) {
      let sum = 0;
      const y0 = cy * block;
      const x0 = cx * block;
      for (let dy = 0; dy < block; dy++) {
        const off = (y0 + dy) * size + x0;
        for (let dx = 0; dx < block; dx++) {
          sum += mask[off + dx];
        }
      }
      coarse[cy * COARSE_SIZE + cx] = sum >= threshold ? 1 : 0;
    }
  }
  return coarse;
}

/**
 * Classic Zhang-Suen iterative thinning producing a 1-pixel topological skeleton.
 * Used ONLY as a supporting weight-invariant signal — never blocks alone.
 */
export function zhangSuenThin(mask: Uint8Array, size = RASTER_SIZE, maxIter = 48): Uint8Array {
  const img = mask.slice();
  const toRemove = new Uint8Array(size * size);

  for (let iter = 0; iter < maxIter; iter++) {
    let changed = false;

    for (let step = 0; step < 2; step++) {
      toRemove.fill(0);
      let stepRemoved = false;

      for (let y = 1; y < size - 1; y++) {
        const row = y * size;
        for (let x = 1; x < size - 1; x++) {
          const idx = row + x;
          if (img[idx] === 0) continue;

          const p2 = img[idx - size];
          const p3 = img[idx - size + 1];
          const p4 = img[idx + 1];
          const p5 = img[idx + size + 1];
          const p6 = img[idx + size];
          const p7 = img[idx + size - 1];
          const p8 = img[idx - 1];
          const p9 = img[idx - size - 1];

          const neighbors = p2 + p3 + p4 + p5 + p6 + p7 + p8 + p9;
          if (neighbors < 2 || neighbors > 6) continue;

          const transitions =
            (p2 === 0 && p3 === 1 ? 1 : 0) +
            (p3 === 0 && p4 === 1 ? 1 : 0) +
            (p4 === 0 && p5 === 1 ? 1 : 0) +
            (p5 === 0 && p6 === 1 ? 1 : 0) +
            (p6 === 0 && p7 === 1 ? 1 : 0) +
            (p7 === 0 && p8 === 1 ? 1 : 0) +
            (p8 === 0 && p9 === 1 ? 1 : 0) +
            (p9 === 0 && p2 === 1 ? 1 : 0);
          if (transitions !== 1) continue;

          if (step === 0) {
            if (p2 * p4 * p6 !== 0 || p4 * p6 * p8 !== 0) continue;
          } else {
            if (p2 * p4 * p8 !== 0 || p2 * p6 * p8 !== 0) continue;
          }

          toRemove[idx] = 1;
          stepRemoved = true;
        }
      }

      if (stepRemoved) {
        changed = true;
        for (let i = 0; i < img.length; i++) {
          if (toRemove[i]) img[i] = 0;
        }
      }
    }

    if (!changed) break;
  }

  return img;
}

/**
 * Separable morphological dilation by Chebyshev radius `r` pixels.
 */
export function dilateMask(mask: Uint8Array, radius: number, size = RASTER_SIZE): Uint8Array {
  if (radius <= 0) return mask.slice();
  const tmp = new Uint8Array(size * size);
  const out = new Uint8Array(size * size);

  for (let y = 0; y < size; y++) {
    const row = y * size;
    for (let x = 0; x < size; x++) {
      if (mask[row + x]) {
        const x0 = Math.max(0, x - radius);
        const x1 = Math.min(size - 1, x + radius);
        for (let k = x0; k <= x1; k++) tmp[row + k] = 1;
      }
    }
  }
  for (let y = 0; y < size; y++) {
    const y0 = Math.max(0, y - radius);
    const y1 = Math.min(size - 1, y + radius);
    const dstRow = y * size;
    for (let x = 0; x < size; x++) {
      if (tmp[dstRow + x]) {
        for (let ky = y0; ky <= y1; ky++) out[ky * size + x] = 1;
      }
    }
  }
  return out;
}

/**
 * Separable morphological erosion by 1 pixel (4-connected cross kernel for smooth thinning).
 */
function erodeOnce(mask: Uint8Array, size = RASTER_SIZE): Uint8Array {
  const out = new Uint8Array(size * size);
  for (let y = 1; y < size - 1; y++) {
    const row = y * size;
    for (let x = 1; x < size - 1; x++) {
      const idx = row + x;
      if (
        mask[idx] &&
        mask[idx - 1] &&
        mask[idx + 1] &&
        mask[idx - size] &&
        mask[idx + size]
      ) {
        out[idx] = 1;
      }
    }
  }
  return out;
}

function dilateOnce(mask: Uint8Array, size = RASTER_SIZE): Uint8Array {
  const out = mask.slice();
  for (let y = 1; y < size - 1; y++) {
    const row = y * size;
    for (let x = 1; x < size - 1; x++) {
      const idx = row + x;
      if (mask[idx]) {
        out[idx - 1] = 1;
        out[idx + 1] = 1;
        out[idx - size] = 1;
        out[idx + size] = 1;
      }
    }
  }
  return out;
}

/**
 * Re-normalize a binary mask so its occupied bounding box fills `[pad, size - pad]`
 * anisotropically. Prevents morphological erosion/dilation from shrinking/growing the
 * outer box out of alignment with the reference mask.
 */
function renormalizeMaskBBox(mask: Uint8Array, size = RASTER_SIZE, pad = RASTER_PAD): Uint8Array {
  let minX = size;
  let maxX = -1;
  let minY = size;
  let maxY = -1;
  for (let y = 0; y < size; y++) {
    const row = y * size;
    for (let x = 0; x < size; x++) {
      if (mask[row + x]) {
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      }
    }
  }
  if (maxX <= minX || maxY <= minY) return mask;
  const srcW = maxX - minX + 1;
  const srcH = maxY - minY + 1;
  const inner = size - pad * 2;
  const out = new Uint8Array(size * size);
  for (let y = pad; y < size - pad; y++) {
    const sy = minY + Math.min(srcH - 1, Math.floor(((y - pad + 0.5) / inner) * srcH));
    const srcRow = sy * size;
    const dstRow = y * size;
    for (let x = pad; x < size - pad; x++) {
      const sx = minX + Math.min(srcW - 1, Math.floor(((x - pad + 0.5) / inner) * srcW));
      out[dstRow + x] = mask[srcRow + sx];
    }
  }
  return out;
}

/**
 * Equalize a glyph's stroke weight via iterative 1-pixel morphological dilation or erosion
 * (with bbox re-normalization so outer edges remain aligned!) until its filled pixel count
 * best matches `refPacked`. Computes weight-normalized IoU between different stroke weights.
 */
export function strokeEqualizedIoU(
  candPacked: Uint32Array,
  refPacked: Uint32Array,
  size = RASTER_SIZE,
  maxSteps = 6
): number {
  const baseIoU = packedMaskIoU(candPacked, refPacked);
  const cCount = packedMaskCount(candPacked);
  const rCount = packedMaskCount(refPacked);
  if (cCount === 0 || rCount === 0) return baseIoU;

  const diffRatio = Math.abs(cCount - rCount) / Math.max(cCount, rCount);
  if (diffRatio < 0.06) return baseIoU;

  let cur = unpackMaskBits(candPacked, size * size);
  let bestIoU = baseIoU;
  let prevDiff = Math.abs(cCount - rCount);
  const grow = cCount < rCount;

  for (let step = 0; step < maxSteps; step++) {
    const next = grow ? dilateOnce(cur, size) : erodeOnce(cur, size);
    const aligned = renormalizeMaskBBox(next, size, RASTER_PAD);
    const alignedPacked = packMaskBits(aligned);
    const alignedCount = packedMaskCount(alignedPacked);
    if (alignedCount < 16) break;
    const nextIoU = packedMaskIoU(alignedPacked, refPacked);
    if (nextIoU > bestIoU) bestIoU = nextIoU;
    const curDiff = Math.abs(alignedCount - rCount);
    if (curDiff > prevDiff + 64) break;
    prevDiff = Math.min(prevDiff, curDiff);
    cur = next;
  }
  return bestIoU;
}

/**
 * Symmetric tolerance-aware skeleton F1 score on packed bitmasks.
 * `skelA` and `skelB` are 1-pixel skeletons; `dilA` and `dilB` are pre-dilated (radius = 2 px).
 */
export function packedSkeletonF1(
  skelA: Uint32Array,
  dilA: Uint32Array,
  skelB: Uint32Array,
  dilB: Uint32Array
): number {
  let countA = 0;
  let hitA = 0;
  let countB = 0;
  let hitB = 0;
  const n = Math.min(skelA.length, skelB.length);
  for (let i = 0; i < n; i++) {
    const sa = skelA[i];
    const sb = skelB[i];
    if (sa !== 0) {
      countA += popcount32(sa);
      const ha = sa & dilB[i];
      if (ha !== 0) hitA += popcount32(ha);
    }
    if (sb !== 0) {
      countB += popcount32(sb);
      const hb = sb & dilA[i];
      if (hb !== 0) hitB += popcount32(hb);
    }
  }
  if (countA === 0 || countB === 0) return 0;
  const p = hitA / countA;
  const r = hitB / countB;
  return p + r > 0 ? (2 * p * r) / (p + r) : 0;
}

/**
 * Convenience byte-mask IoU for tests.
 */
export function maskIoU(a: Uint8Array, b: Uint8Array): number {
  return packedMaskIoU(packMaskBits(a), packMaskBits(b));
}
