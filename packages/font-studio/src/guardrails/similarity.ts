/**
 * @license
 * Copyright (c) 2026 Xue Studios LLC
 * SPDX-License-Identifier: Apache-2.0
 */

import type { Contour, FontProject, Point } from '../schema/types.js';
import type { SimilarityProvenanceSummary } from '../export/provenance.js';
import { assertNotFontPayload } from './font-sniff.js';
import { resolveGlyphContours } from '../geometry/alphabet.js';
import { computeContoursBBox, contourSignedArea, flattenContour } from '../geometry/contours.js';
import {
  COARSE_SIZE,
  COARSE_WORDS,
  RASTER_SIZE,
  RASTER_WORDS,
  base64ToBytes,
  bytesToBase64,
  compressToBase64,
  decompressFromBase64,
  deslantContours,
  dilateMask,
  downsampleCoarse16,
  estimateFontSlantDeg,
  packMaskBits,
  packedMaskIoU,
  packedSkeletonF1,
  rasterizeContours,
  strokeEqualizedIoU,
  unpackMaskBits,
  zhangSuenThin,
} from './raster.js';

/**
 * Rich Latin glyphs used for similarity scoring.
 * Simple geometric sticks/marks (I, l, i, 1, ., -, :, ;) are explicitly excluded.
 */
export const COMPARABLE_GLYPHS: readonly string[] = [
  'A',
  'B',
  'C',
  'D',
  'E',
  'F',
  'G',
  'H',
  'K',
  'M',
  'N',
  'O',
  'P',
  'Q',
  'R',
  'S',
  'a',
  'b',
  'c',
  'd',
  'e',
  'g',
  'h',
  'k',
  'm',
  'n',
  'p',
  'q',
  'r',
  's',
];

/** 8 high-entropy anchor glyphs used for rapid catalog pre-filtering. */
const PREFILTER_ANCHORS: readonly string[] = ['A', 'B', 'G', 'R', 'S', 'a', 'e', 'g'];

export const MIN_COMPARABLE_GLYPHS = 12;
const OUTER_RESAMPLE_POINTS = 32;
const SKELETON_DILATE_RADIUS = 1; // Strict +/-1px tolerance so distinct geometric sans do not saturate at 1.0

export interface GlyphOutlineInput {
  contours: readonly Contour[];
  lineCount?: number;
  curveCount?: number;
}

export interface CompactGlyphMeta {
  /** Width / height ratio (quantized to 3 decimals). */
  aspect: number;
  /** Filled pixel ratio inside anisotropic 128x128 mask (quantized to 3 decimals). */
  fill: number;
  contourCount: number;
  lineCount: number;
  curveCount: number;
  /**
   * 32 arc-length-resampled outer-contour points centered at bbox midpoint,
   * scaled by 1000 / fontRefHeight (flat `[x0, y0, ...]`), quantized to integer.
   */
  outerPts: number[];
}

/**
 * Compact JSON-serializable signature for one reference font (~10–14 KB/font).
 * All 128x128 bitmasks (anisotropic, uniform, and Zhang-Suen skeleton) are packed
 * 1-bit-per-pixel and compressed together into a single deterministic zlib blob (`maskBlob`).
 * Raw font binaries are NEVER stored in the catalog.
 */
export interface FontSignature {
  schemaVersion: 2;
  id: string;
  name: string;
  genre?: string;
  slantDeg: number;
  refHeight: number;
  /** Ordered list of glyph names stored in `maskBlob`. */
  glyphNames: string[];
  /** Compact pre-filter summary (~400 bytes) for ultra-fast catalog pruning. */
  preFilter: {
    anchorNames: string[];
    /** Raw 32-byte-per-anchor packed 16x16 bitmasks in base64 (zero decompression needed). */
    anchorBitsB64: string;
    aspects: number[];
    fills: number[];
  };
  /** Per-glyph structural metadata & outer contour points. */
  glyphs: Record<string, CompactGlyphMeta>;
  /**
   * Single zlib-compressed binary blob containing, for each glyph in `glyphNames`:
   * `[anisoBits (2048 B), unifBits (2048 B), skelBits (2048 B)]`.
   */
  maskBlob: string;
}

export interface ReferenceCatalogJson {
  schemaVersion: 2;
  signatures: FontSignature[];
}

export interface ReferenceCatalog {
  readonly size: number;
  getSignatures(): readonly FontSignature[];
  toJSON(): ReferenceCatalogJson;
}

/**
 * In-memory JSON-backed implementation of `ReferenceCatalog`.
 * Stores ONLY compact precomputed signatures (never raw font binaries).
 */
export class JsonReferenceCatalog implements ReferenceCatalog {
  private readonly signatures: FontSignature[];

  constructor(signatures: readonly FontSignature[] = []) {
    this.signatures = [...signatures];
  }

  get size(): number {
    return this.signatures.length;
  }

  getSignatures(): readonly FontSignature[] {
    return this.signatures;
  }

  add(signature: FontSignature): void {
    this.signatures.push(signature);
  }

  toJSON(): ReferenceCatalogJson {
    return {
      schemaVersion: 2,
      signatures: this.signatures,
    };
  }

  static fromJSON(json: ReferenceCatalogJson): JsonReferenceCatalog {
    if (json.schemaVersion !== 2 || !Array.isArray(json.signatures)) {
      throw new Error('Invalid ReferenceCatalog JSON');
    }
    return new JsonReferenceCatalog(json.signatures);
  }

  /**
   * Parse an external catalog JSON payload safely after rejecting raw/embedded font binaries.
   */
  static parseJSON(raw: string | Uint8Array): JsonReferenceCatalog {
    assertNotFontPayload(raw, 'reference catalog JSON');
    const text = typeof raw === 'string' ? raw : new TextDecoder('utf-8', { fatal: true }).decode(raw);
    return JsonReferenceCatalog.fromJSON(JSON.parse(text) as ReferenceCatalogJson);
  }
}

export type SimilarityStatus = 'not-enough-glyphs' | 'no-match' | 'review' | 'near-identical';

export interface GlyphSimilarityBreakdown {
  glyph: string;
  uniformIoU: number;
  anisotropicIoU: number;
  equalizedIoU: number;
  skeletonScore: number;
  affineResidual: number;
  segmentAgreement: number;
}

export interface SimilarityCandidateScore {
  fontId: string;
  fontName: string;
  genre?: string;
  comparableGlyphs: number;
  preFilterScore: number;
  uniformIoU: number;
  anisotropicIoU: number;
  /** Stroke-weight-equalized anisotropic IoU (dilate/erode up to 5 px to match fill). */
  equalizedIoU: number;
  /** Supporting signal only (Zhang-Suen skeleton F1, +/-1 px); NEVER triggers near-identical alone. */
  skeletonScore: number;
  /** Median normalized Chamfer residual after fitting ONE shared 2x2 affine transform across all glyphs via ICP. */
  globalAffineResidual: number;
  /** 0..1 structural alignment score derived from globalAffineResidual. */
  globalAffineScore: number;
  /** 0..1 contour/segment count agreement across comparable glyphs. */
  segmentMatchScore: number;
  /** Combined structural copy signal (globalAffineScore + segmentMatchScore). */
  structuralScore: number;
  /** Estimated shared 2x2 affine matrix `[a, b, c, d]` mapping candidate -> reference. */
  affineMatrix: [number, number, number, number];
  glyphs: GlyphSimilarityBreakdown[];
}

export interface SimilarityThresholds {
  /** Minimum coarse 16x16 + aspect pre-filter score before decompressing full 128x128 masks. */
  preFilterMin: number;
  /** Review thresholds (visual/structural resemblance warranting human review). */
  reviewAnisotropicIoU: number;
  reviewUniformIoU: number;
  reviewEqualizedIoU: number;
  reviewAffineResidualMax: number;
  /** Near-identical thresholds (require genuine copy signals; skeleton NEVER blocks alone). */
  blockAnisotropicIoU: number;
  blockAffineResidualMax: number;
  blockStrongAffineResidualMax: number;
  blockWeightShiftEqualizedIoU: number;
  blockWeightShiftAffineResidualMax: number;
}

/**
 * Thresholds frozen strictly from the 12-font OFL calibration set
 * (where geometric copies have point-to-edge ICP residual <= 0.004 and the
 * closest distinct calibration pair DM Sans vs Karla sits at 0.0158).
 */
export const DEFAULT_SIMILARITY_THRESHOLDS: SimilarityThresholds = {
  preFilterMin: 0.72,
  reviewAnisotropicIoU: 0.86,
  reviewUniformIoU: 0.85,
  reviewEqualizedIoU: 0.88,
  reviewAffineResidualMax: 0.022,
  blockAnisotropicIoU: 0.93,
  blockAffineResidualMax: 0.010,
  blockStrongAffineResidualMax: 0.009,
  blockWeightShiftEqualizedIoU: 0.91,
  blockWeightShiftAffineResidualMax: 0.011,
};

export interface SimilarityReport {
  status: SimilarityStatus;
  catalogSize: number;
  preFilterPassed: number;
  /** Strictly neutral summary ("No match in checked catalog (N fonts)"). Never claims original/legal. */
  summary: string;
  topMatch?: SimilarityCandidateScore;
  matches: SimilarityCandidateScore[];
  elapsedMs: number;
}

function median(values: readonly number[]): number {
  if (values.length === 0) return 0;
  const s = [...values].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 === 1 ? s[m] : (s[m - 1] + s[m]) * 0.5;
}

function countContourSegments(contours: readonly Contour[]): { lineCount: number; curveCount: number } {
  let lineCount = 0;
  let curveCount = 0;
  for (const c of contours) {
    for (const cmd of c.commands) {
      if (cmd.type === 'L') lineCount++;
      else if (cmd.type === 'C') curveCount++;
    }
  }
  return { lineCount, curveCount };
}

function resampleOuterContour(
  contours: readonly Contour[],
  refHeight: number,
  count = OUTER_RESAMPLE_POINTS
): number[] {
  const box = computeContoursBBox(contours);
  if (!box || refHeight < 1) return [];
  const cx = (box.minX + box.maxX) * 0.5;
  const cy = (box.minY + box.maxY) * 0.5;
  const scale = 1000 / refHeight;

  let bestIdx = 0;
  let bestArea = -1;
  for (let i = 0; i < contours.length; i++) {
    const a = Math.abs(contourSignedArea(contours[i]));
    if (a > bestArea) {
      bestArea = a;
      bestIdx = i;
    }
  }

  let poly = flattenContour(contours[bestIdx], 16);
  if (poly.length < 3) return [];

  let area2 = 0;
  for (let i = 0; i < poly.length; i++) {
    const p0 = poly[i];
    const p1 = poly[(i + 1) % poly.length];
    area2 += p0.x * p1.y - p1.x * p0.y;
  }
  if (area2 < 0) poly = [...poly].reverse();

  const n = poly.length;
  const cumLen = new Float64Array(n + 1);
  for (let i = 0; i < n; i++) {
    const p0 = poly[i];
    const p1 = poly[(i + 1) % n];
    cumLen[i + 1] = cumLen[i] + Math.hypot(p1.x - p0.x, p1.y - p0.y);
  }
  const totalLen = cumLen[n];
  if (totalLen < 1e-3) return [];

  const out: number[] = [];
  let seg = 0;
  for (let k = 0; k < count; k++) {
    const target = (k * totalLen) / count;
    while (seg + 1 < n && cumLen[seg + 1] < target) seg++;
    const segLen = cumLen[seg + 1] - cumLen[seg];
    const t = segLen > 1e-6 ? (target - cumLen[seg]) / segLen : 0;
    const p0 = poly[seg];
    const p1 = poly[(seg + 1) % n];
    const x = p0.x + (p1.x - p0.x) * t;
    const y = p0.y + (p1.y - p0.y) * t;
    out.push(Math.round((x - cx) * scale), Math.round((y - cy) * scale));
  }
  return out;
}

/**
 * Extract a compact JSON-serializable `FontSignature` from raw glyph outlines.
 * Automatically removes oblique slant before building masks and skeletons.
 */
export function buildFontSignatureFromOutlines(input: {
  id: string;
  name: string;
  genre?: string;
  glyphs: Readonly<Record<string, GlyphOutlineInput>>;
}): FontSignature {
  const rawContoursMap: Record<string, readonly Contour[]> = {};
  for (const g of COMPARABLE_GLYPHS) {
    const entry = input.glyphs[g];
    if (entry && entry.contours.length > 0) {
      rawContoursMap[g] = entry.contours;
    }
  }

  const slantDeg = estimateFontSlantDeg(rawContoursMap);

  const uprightMap: Record<string, Contour[]> = {};
  const capHeights: number[] = [];
  for (const [name, cs] of Object.entries(rawContoursMap)) {
    const up = deslantContours(cs, slantDeg);
    uprightMap[name] = up;
    if (/^[A-Z]$/.test(name)) {
      const b = computeContoursBBox(up);
      if (b && b.height > 10) capHeights.push(b.height);
    }
  }
  const refHeight = capHeights.length > 0 ? Math.round(median(capHeights)) : 700;

  const glyphNames: string[] = [];
  const glyphsMeta: Record<string, CompactGlyphMeta> = {};
  const perGlyphBytes: Uint8Array[] = [];

  const anchorNames: string[] = [];
  const anchorWordsList: Uint32Array[] = [];
  const anchorAspects: number[] = [];
  const anchorFills: number[] = [];

  for (const name of COMPARABLE_GLYPHS) {
    const up = uprightMap[name];
    if (!up || up.length === 0) continue;
    const box = computeContoursBBox(up);
    if (!box || box.width < 1 || box.height < 1) continue;

    const anisoMask = rasterizeContours(up, 'anisotropic', RASTER_SIZE);
    const unifMask = rasterizeContours(up, 'uniform', RASTER_SIZE);
    const skelMask = zhangSuenThin(anisoMask, RASTER_SIZE);

    let filled = 0;
    for (let i = 0; i < anisoMask.length; i++) filled += anisoMask[i];
    const fill = Number((filled / anisoMask.length).toFixed(3));
    const aspect = Number((box.width / box.height).toFixed(3));

    const anisoPacked = packMaskBits(anisoMask);
    const unifPacked = packMaskBits(unifMask);
    const skelPacked = packMaskBits(skelMask);

    const chunk = new Uint8Array(RASTER_WORDS * 4 * 3);
    chunk.set(new Uint8Array(anisoPacked.buffer), 0);
    chunk.set(new Uint8Array(unifPacked.buffer), RASTER_WORDS * 4);
    chunk.set(new Uint8Array(skelPacked.buffer), RASTER_WORDS * 4 * 2);
    perGlyphBytes.push(chunk);
    glyphNames.push(name);

    const src = input.glyphs[name];
    const segCounts = countContourSegments(up);
    glyphsMeta[name] = {
      aspect,
      fill,
      contourCount: up.length,
      lineCount: src.lineCount ?? segCounts.lineCount,
      curveCount: src.curveCount ?? segCounts.curveCount,
      outerPts: resampleOuterContour(up, refHeight, OUTER_RESAMPLE_POINTS),
    };

    if (PREFILTER_ANCHORS.includes(name)) {
      const coarse = downsampleCoarse16(anisoMask, RASTER_SIZE);
      anchorNames.push(name);
      anchorWordsList.push(packMaskBits(coarse));
      anchorAspects.push(aspect);
      anchorFills.push(fill);
    }
  }

  const allMasks = new Uint8Array(perGlyphBytes.length * RASTER_WORDS * 4 * 3);
  for (let i = 0; i < perGlyphBytes.length; i++) {
    allMasks.set(perGlyphBytes[i], i * RASTER_WORDS * 4 * 3);
  }

  const anchorBuf = new Uint8Array(anchorWordsList.length * COARSE_WORDS * 4);
  for (let i = 0; i < anchorWordsList.length; i++) {
    anchorBuf.set(new Uint8Array(anchorWordsList[i].buffer), i * COARSE_WORDS * 4);
  }

  return {
    schemaVersion: 2,
    id: input.id,
    name: input.name,
    ...(input.genre ? { genre: input.genre } : {}),
    slantDeg,
    refHeight,
    glyphNames,
    preFilter: {
      anchorNames,
      anchorBitsB64: bytesToBase64(anchorBuf),
      aspects: anchorAspects,
      fills: anchorFills,
    },
    glyphs: glyphsMeta,
    maskBlob: compressToBase64(allMasks),
  };
}

/**
 * Extract a compact `FontSignature` directly from a `FontProject`.
 */
export function extractProjectSignature(project: FontProject, id?: string): FontSignature {
  const glyphs: Record<string, GlyphOutlineInput> = {};
  for (const name of COMPARABLE_GLYPHS) {
    if (!project.glyphs[name]) continue;
    const contours = resolveGlyphContours(project, name);
    if (contours.length > 0) {
      glyphs[name] = { contours };
    }
  }
  return buildFontSignatureFromOutlines({
    id: id ?? project.familyName.toLowerCase().replace(/[^a-z0-9]+/g, '-'),
    name: project.familyName,
    glyphs,
  });
}

interface DecodedAnchorSet {
  masks: Map<string, Uint32Array>;
  aspects: Map<string, number>;
}

const preFilterCache = new WeakMap<FontSignature, DecodedAnchorSet>();

function getDecodedPreFilter(sig: FontSignature): DecodedAnchorSet {
  const cached = preFilterCache.get(sig);
  if (cached) return cached;
  const raw = base64ToBytes(sig.preFilter.anchorBitsB64);
  const masks = new Map<string, Uint32Array>();
  const aspects = new Map<string, number>();
  for (let i = 0; i < sig.preFilter.anchorNames.length; i++) {
    const name = sig.preFilter.anchorNames[i];
    const slice = raw.slice(i * COARSE_WORDS * 4, (i + 1) * COARSE_WORDS * 4);
    masks.set(name, new Uint32Array(slice.buffer, slice.byteOffset, COARSE_WORDS));
    aspects.set(name, sig.preFilter.aspects[i] ?? 1);
  }
  const result = { masks, aspects };
  preFilterCache.set(sig, result);
  return result;
}

/**
 * Ultra-fast pre-filter score (`0..1`) comparing packed `16x16` anchor masks.
 * Takes < 0.005 ms per reference font (8 Uint32 bitwise ops per anchor).
 */
function scorePreFilter(cand: DecodedAnchorSet, ref: DecodedAnchorSet): number {
  const ious: number[] = [];
  for (const [name, cMask] of cand.masks) {
    const rMask = ref.masks.get(name);
    if (!rMask) continue;
    ious.push(packedMaskIoU(cMask, rMask));
  }
  if (ious.length === 0) return 0;
  return median(ious);
}

interface DecodedFontMasks {
  aniso: Map<string, Uint32Array>;
  unif: Map<string, Uint32Array>;
  skel: Map<string, Uint32Array>;
  skelDil: Map<string, Uint32Array>;
}

const maskBlobCache = new WeakMap<FontSignature, DecodedFontMasks>();

function getDecodedMasks(sig: FontSignature): DecodedFontMasks {
  const cached = maskBlobCache.get(sig);
  if (cached) return cached;
  const raw = decompressFromBase64(sig.maskBlob);
  const stride = RASTER_WORDS * 4 * 3;
  const aniso = new Map<string, Uint32Array>();
  const unif = new Map<string, Uint32Array>();
  const skel = new Map<string, Uint32Array>();
  const skelDil = new Map<string, Uint32Array>();

  for (let i = 0; i < sig.glyphNames.length; i++) {
    const name = sig.glyphNames[i];
    const base = i * stride;
    const aBytes = raw.slice(base, base + RASTER_WORDS * 4);
    const uBytes = raw.slice(base + RASTER_WORDS * 4, base + RASTER_WORDS * 8);
    const sBytes = raw.slice(base + RASTER_WORDS * 8, base + stride);

    const aWords = new Uint32Array(aBytes.buffer, aBytes.byteOffset, RASTER_WORDS);
    const uWords = new Uint32Array(uBytes.buffer, uBytes.byteOffset, RASTER_WORDS);
    const sWords = new Uint32Array(sBytes.buffer, sBytes.byteOffset, RASTER_WORDS);

    aniso.set(name, aWords);
    unif.set(name, uWords);
    skel.set(name, sWords);

    const sUnpacked = unpackMaskBits(sWords, RASTER_SIZE * RASTER_SIZE);
    skelDil.set(name, packMaskBits(dilateMask(sUnpacked, SKELETON_DILATE_RADIUS, RASTER_SIZE)));
  }

  const decoded = { aniso, unif, skel, skelDil };
  maskBlobCache.set(sig, decoded);
  return decoded;
}

function pointToPolyEdgeDistSq(px: number, py: number, polyFlat: readonly number[]): number {
  const n = polyFlat.length / 2;
  let bestSq = Infinity;
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n;
    const ax = polyFlat[i * 2];
    const ay = polyFlat[i * 2 + 1];
    const bx = polyFlat[j * 2];
    const by = polyFlat[j * 2 + 1];
    const dx = bx - ax;
    const dy = by - ay;
    const lenSq = dx * dx + dy * dy;
    let sq: number;
    if (lenSq < 1e-9) {
      sq = (px - ax) * (px - ax) + (py - ay) * (py - ay);
    } else {
      const t = Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / lenSq));
      const cx = ax + t * dx;
      const cy = ay + t * dy;
      sq = (px - cx) * (px - cx) + (py - cy) * (py - cy);
    }
    if (sq < bestSq) bestSq = sq;
  }
  return bestSq;
}

function closestPointOnPoly(px: number, py: number, polyFlat: readonly number[]): [number, number] {
  const n = polyFlat.length / 2;
  let bestSq = Infinity;
  let bestX = polyFlat[0];
  let bestY = polyFlat[1];
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n;
    const ax = polyFlat[i * 2];
    const ay = polyFlat[i * 2 + 1];
    const bx = polyFlat[j * 2];
    const by = polyFlat[j * 2 + 1];
    const dx = bx - ax;
    const dy = by - ay;
    const lenSq = dx * dx + dy * dy;
    let cx = ax;
    let cy = ay;
    if (lenSq >= 1e-9) {
      const t = Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / lenSq));
      cx = ax + t * dx;
      cy = ay + t * dy;
    }
    const sq = (px - cx) * (px - cx) + (py - cy) * (py - cy);
    if (sq < bestSq) {
      bestSq = sq;
      bestX = cx;
      bestY = cy;
    }
  }
  return [bestX, bestY];
}

/**
 * Fit ONE shared 2x2 linear matrix `A = [[a, b], [c, d]]` mapping candidate centered contour
 * points -> reference centered contour curves across ALL comparable glyphs simultaneously
 * using 4 iterations of point-to-edge Iterative Closest Point (ICP).
 *
 * Point-to-edge correspondence removes discretization artifacts when arc-length samples shift
 * under 20% stretch, point jitter, or added points.
 */
function fitGlobalAffineAndResiduals(
  candSig: FontSignature,
  refSig: FontSignature,
  commonGlyphs: readonly string[]
): { matrix: [number, number, number, number]; perGlyphResidual: Map<string, number> } {
  const glyphPairs: Array<{ name: string; cPts: number[]; rPts: number[] }> = [];
  const aspectRatios: number[] = [];

  for (const name of commonGlyphs) {
    const cg = candSig.glyphs[name];
    const rg = refSig.glyphs[name];
    if (cg.outerPts.length < 8 || rg.outerPts.length < 8) continue;
    glyphPairs.push({ name, cPts: cg.outerPts, rPts: rg.outerPts });
    if (cg.aspect > 0.05 && rg.aspect > 0.05) {
      aspectRatios.push(rg.aspect / cg.aspect);
    }
  }

  let a = aspectRatios.length > 0 ? Math.max(0.5, Math.min(2.0, median(aspectRatios))) : 1;
  let b = 0;
  let c = 0;
  let d = 1;

  for (let iter = 0; iter < 4; iter++) {
    let sxx = 0;
    let sxy = 0;
    let syy = 0;
    let sxQx = 0;
    let syQx = 0;
    let sxQy = 0;
    let syQy = 0;

    for (const { cPts, rPts } of glyphPairs) {
      const m = cPts.length / 2;
      for (let i = 0; i < m; i++) {
        const px = cPts[i * 2];
        const py = cPts[i * 2 + 1];
        const tx = a * px + b * py;
        const ty = c * px + d * py;
        const [qx, qy] = closestPointOnPoly(tx, ty, rPts);
        sxx += px * px;
        sxy += px * py;
        syy += py * py;
        sxQx += px * qx;
        syQx += py * qx;
        sxQy += px * qy;
        syQy += py * qy;
      }
    }

    const det = sxx * syy - sxy * sxy;
    if (Math.abs(det) < 1e-3) break;
    const na = (syy * sxQx - sxy * syQx) / det;
    const nb = (-sxy * sxQx + sxx * syQx) / det;
    const nc = (syy * sxQy - sxy * syQy) / det;
    const nd = (-sxy * sxQy + sxx * syQy) / det;
    const detA = na * nd - nb * nc;
    if (!Number.isFinite(detA) || detA < 0.35 || detA > 3.0) break;
    a = na;
    b = nb;
    c = nc;
    d = nd;
  }

  // Symmetric point-to-edge Chamfer residual per glyph normalized by 1000 (= capHeight)
  const perGlyphResidual = new Map<string, number>();
  for (const { name, cPts, rPts } of glyphPairs) {
    const m = cPts.length / 2;
    const rn = rPts.length / 2;
    const tFlat = new Array<number>(m * 2);
    for (let i = 0; i < m; i++) {
      const px = cPts[i * 2];
      const py = cPts[i * 2 + 1];
      tFlat[i * 2] = a * px + b * py;
      tFlat[i * 2 + 1] = c * px + d * py;
    }

    let sumCR = 0;
    for (let i = 0; i < m; i++) {
      sumCR += Math.sqrt(pointToPolyEdgeDistSq(tFlat[i * 2], tFlat[i * 2 + 1], rPts));
    }

    let sumRC = 0;
    for (let j = 0; j < rn; j++) {
      sumRC += Math.sqrt(pointToPolyEdgeDistSq(rPts[j * 2], rPts[j * 2 + 1], tFlat));
    }

    const chamfer = (sumCR / m + sumRC / rn) / (2 * 1000);
    perGlyphResidual.set(name, Number(chamfer.toFixed(4)));
  }

  return {
    matrix: [Number(a.toFixed(4)), Number(b.toFixed(4)), Number(c.toFixed(4)), Number(d.toFixed(4))],
    perGlyphResidual,
  };
}

/**
 * Full multi-signal comparison between two precomputed `FontSignature`s.
 */
export function compareFontSignatures(
  cand: FontSignature,
  ref: FontSignature,
  preFilterScore = 1
): SimilarityCandidateScore | null {
  const common = COMPARABLE_GLYPHS.filter((g) => Boolean(cand.glyphs[g]) && Boolean(ref.glyphs[g]));
  if (common.length < MIN_COMPARABLE_GLYPHS) {
    return null;
  }

  const cMasks = getDecodedMasks(cand);
  const rMasks = getDecodedMasks(ref);

  // Fast 128x128 bitwise IoU pass first (~0.15 ms total) before running morphological equalization or ICP.
  const uniformIoUs: number[] = [];
  const anisoIoUs: number[] = [];
  const skelScores: number[] = [];
  for (const name of common) {
    const cAniso = cMasks.aniso.get(name)!;
    const rAniso = rMasks.aniso.get(name)!;
    anisoIoUs.push(packedMaskIoU(cAniso, rAniso));
    uniformIoUs.push(packedMaskIoU(cMasks.unif.get(name)!, rMasks.unif.get(name)!));
    skelScores.push(
      packedSkeletonF1(
        cMasks.skel.get(name)!,
        cMasks.skelDil.get(name)!,
        rMasks.skel.get(name)!,
        rMasks.skelDil.get(name)!
      )
    );
  }

  const medUnif = Number(median(uniformIoUs).toFixed(4));
  const medAniso = Number(median(anisoIoUs).toFixed(4));
  const medSkel = Number(median(skelScores).toFixed(4));

  // Only run morphological stroke equalization when aniso IoU is in the plausible weight-shift band
  // (0.60..0.93); exact copies (>= 0.93) and distant fonts (< 0.60) skip the morphological loop.
  const runEqualization = medAniso >= 0.6 && medAniso < 0.93;
  const eqIoUs: number[] = [];
  for (let i = 0; i < common.length; i++) {
    const name = common[i];
    eqIoUs.push(
      runEqualization
        ? strokeEqualizedIoU(cMasks.aniso.get(name)!, rMasks.aniso.get(name)!, RASTER_SIZE, 6)
        : anisoIoUs[i]
    );
  }
  const medEq = Number(median(eqIoUs).toFixed(4));

  // Only run 4-iteration point-to-edge ICP affine fit when silhouette/equalized match is plausible.
  const runIcp = medAniso >= 0.72 || medEq >= 0.8;
  const { matrix, perGlyphResidual } = runIcp
    ? fitGlobalAffineAndResiduals(cand, ref, common)
    : { matrix: [1, 0, 0, 1] as [number, number, number, number], perGlyphResidual: new Map<string, number>() };

  const residuals: number[] = [];
  const segAgreements: number[] = [];
  const breakdowns: GlyphSimilarityBreakdown[] = [];

  for (let i = 0; i < common.length; i++) {
    const name = common[i];
    const cg = cand.glyphs[name];
    const rg = ref.glyphs[name];
    const residual = runIcp ? (perGlyphResidual.get(name) ?? 0.08) : 0.08;

    let segAgree = 0;
    if (cg.contourCount === rg.contourCount) {
      const cTot = Math.max(1, cg.lineCount + cg.curveCount);
      const rTot = Math.max(1, rg.lineCount + rg.curveCount);
      const totSim = 1 - Math.abs(cTot - rTot) / Math.max(cTot, rTot);
      const curveRatioSim = 1 - Math.abs(cg.curveCount / cTot - rg.curveCount / rTot);
      segAgree = 0.5 * totSim + 0.5 * curveRatioSim;
    }

    residuals.push(residual);
    segAgreements.push(segAgree);

    breakdowns.push({
      glyph: name,
      uniformIoU: Number(uniformIoUs[i].toFixed(4)),
      anisotropicIoU: Number(anisoIoUs[i].toFixed(4)),
      equalizedIoU: Number(eqIoUs[i].toFixed(4)),
      skeletonScore: Number(skelScores[i].toFixed(4)),
      affineResidual: residual,
      segmentAgreement: Number(segAgree.toFixed(4)),
    });
  }

  const medRes = Number(median(residuals).toFixed(4));
  const medSeg = Number(median(segAgreements).toFixed(4));
  const globalAffineScore = Number(Math.max(0, Math.min(1, 1 - medRes / 0.08)).toFixed(4));
  const structuralScore = Number((0.75 * globalAffineScore + 0.25 * medSeg).toFixed(4));

  return {
    fontId: ref.id,
    fontName: ref.name,
    ...(ref.genre ? { genre: ref.genre } : {}),
    comparableGlyphs: common.length,
    preFilterScore: Number(preFilterScore.toFixed(4)),
    uniformIoU: medUnif,
    anisotropicIoU: medAniso,
    equalizedIoU: medEq,
    skeletonScore: medSkel,
    globalAffineResidual: medRes,
    globalAffineScore,
    segmentMatchScore: medSeg,
    structuralScore,
    affineMatrix: matrix,
    glyphs: breakdowns,
  };
}

/**
 * Classify a candidate vs reference comparison into `no-match`, `review`, or `near-identical`.
 *
 * Rules:
 * - `near-identical` requires BOTH silhouette agreement AND tight shared global affine alignment
 *   across the whole font (not just general stylistic resemblance).
 * - Zhang-Suen skeleton is strictly a supporting signal and NEVER triggers `near-identical` alone.
 */
export function classifySimilarity(
  score: SimilarityCandidateScore,
  thresholds: SimilarityThresholds = DEFAULT_SIMILARITY_THRESHOLDS
): SimilarityStatus {
  if (score.comparableGlyphs < MIN_COMPARABLE_GLYPHS) {
    return 'not-enough-glyphs';
  }

  // Copy Path A: very high anisotropic silhouette match + tight shared global affine ICP fit
  const directOrStretchedCopy =
    score.anisotropicIoU >= thresholds.blockAnisotropicIoU &&
    score.globalAffineResidual <= thresholds.blockAffineResidualMax;

  // Copy Path B: extremely tight shared global affine contour fit (exact, stretched, slanted, jittered, added-point copies)
  const affineOutlineCopy =
    score.globalAffineResidual <= thresholds.blockStrongAffineResidualMax &&
    score.anisotropicIoU >= 0.88;

  // Copy Path C: stroke-weight-shifted copy (equalized silhouette + tight shared global affine fit)
  const weightShiftedCopy =
    score.equalizedIoU >= thresholds.blockWeightShiftEqualizedIoU &&
    score.globalAffineResidual <= thresholds.blockWeightShiftAffineResidualMax;

  if (directOrStretchedCopy || affineOutlineCopy || weightShiftedCopy) {
    return 'near-identical';
  }

  // Review tier: strong visual or weight-normalized resemblance warranting human inspection
  if (
    score.anisotropicIoU >= thresholds.reviewAnisotropicIoU ||
    score.uniformIoU >= thresholds.reviewUniformIoU ||
    (score.equalizedIoU >= thresholds.reviewEqualizedIoU &&
      score.globalAffineResidual <= thresholds.reviewAffineResidualMax)
  ) {
    return 'review';
  }

  return 'no-match';
}

/**
 * Check a candidate `FontSignature` against a `ReferenceCatalog`.
 * Uses ultra-fast 16x16 packed anchor pre-filtering before full 128x128 + ICP affine comparison.
 */
export function checkSignatureAgainstCatalog(
  cand: FontSignature,
  catalog: ReferenceCatalog,
  thresholds: SimilarityThresholds = DEFAULT_SIMILARITY_THRESHOLDS
): SimilarityReport {
  const t0 = typeof performance !== 'undefined' ? performance.now() : Date.now();
  const refs = catalog.getSignatures();

  if (cand.glyphNames.length < MIN_COMPARABLE_GLYPHS) {
    const t1 = typeof performance !== 'undefined' ? performance.now() : Date.now();
    return {
      status: 'not-enough-glyphs',
      catalogSize: refs.length,
      preFilterPassed: 0,
      summary: `Not enough comparable glyphs (${cand.glyphNames.length}/${MIN_COMPARABLE_GLYPHS} minimum required); similarity check could not run against checked catalog (${refs.length} fonts).`,
      matches: [],
      elapsedMs: Number((t1 - t0).toFixed(2)),
    };
  }

  let maxCommonGlyphs = 0;
  for (const ref of refs) {
    let commonCount = 0;
    for (const name of cand.glyphNames) {
      if (name in ref.glyphs) commonCount++;
    }
    if (commonCount > maxCommonGlyphs) maxCommonGlyphs = commonCount;
    if (maxCommonGlyphs >= MIN_COMPARABLE_GLYPHS) break;
  }

  if (refs.length > 0 && maxCommonGlyphs < MIN_COMPARABLE_GLYPHS) {
    const t1 = typeof performance !== 'undefined' ? performance.now() : Date.now();
    return {
      status: 'not-enough-glyphs',
      catalogSize: refs.length,
      preFilterPassed: 0,
      summary: `Not enough shared comparable glyphs (${maxCommonGlyphs}/${MIN_COMPARABLE_GLYPHS} minimum required with any font in checked catalog (${refs.length} fonts)).`,
      matches: [],
      elapsedMs: Number((t1 - t0).toFixed(2)),
    };
  }

  const candPre = getDecodedPreFilter(cand);

  let preFilterPassed = 0;
  const scored: SimilarityCandidateScore[] = [];

  for (const ref of refs) {
    const refPre = getDecodedPreFilter(ref);
    const pf = scorePreFilter(candPre, refPre);
    if (pf < thresholds.preFilterMin) continue;
    preFilterPassed++;

    const res = compareFontSignatures(cand, ref, pf);
    if (res) scored.push(res);
  }

  scored.sort((a, b) => {
    const rankA = a.anisotropicIoU * 0.45 + a.equalizedIoU * 0.2 + a.globalAffineScore * 0.35;
    const rankB = b.anisotropicIoU * 0.45 + b.equalizedIoU * 0.2 + b.globalAffineScore * 0.35;
    return rankB - rankA;
  });

  const topMatch = scored[0];
  const status: SimilarityStatus = topMatch ? classifySimilarity(topMatch, thresholds) : 'no-match';

  let summary: string;
  if (status === 'near-identical' && topMatch) {
    summary = `Near-identical match to "${topMatch.fontName}" in checked catalog (${refs.length} fonts); export blocked.`;
  } else if (status === 'review' && topMatch) {
    summary = `Review recommended: notable resemblance to "${topMatch.fontName}" in checked catalog (${refs.length} fonts).`;
  } else {
    summary = `No match in checked catalog (${refs.length} fonts).`;
  }

  const t1 = typeof performance !== 'undefined' ? performance.now() : Date.now();
  return {
    status,
    catalogSize: refs.length,
    preFilterPassed,
    summary,
    ...(topMatch ? { topMatch } : {}),
    matches: scored.slice(0, 5),
    elapsedMs: Number((t1 - t0).toFixed(2)),
  };
}

/**
 * Check a `FontProject` against a `ReferenceCatalog` and return both the full report
 * and a compact provenance summary suitable for `exportFontBundle`.
 */
export function checkFontSimilarity(
  project: FontProject,
  catalog: ReferenceCatalog,
  thresholds: SimilarityThresholds = DEFAULT_SIMILARITY_THRESHOLDS
): { report: SimilarityReport; provenance: SimilarityProvenanceSummary } {
  const sig = extractProjectSignature(project);
  const report = checkSignatureAgainstCatalog(sig, catalog, thresholds);
  const provenance: SimilarityProvenanceSummary = {
    status: report.status,
    catalogSize: report.catalogSize,
    summary: report.summary,
    ...(report.topMatch
      ? {
          topMatch: {
            fontName: report.topMatch.fontName,
            comparableGlyphs: report.topMatch.comparableGlyphs,
            uniformIoU: report.topMatch.uniformIoU,
            anisotropicIoU: report.topMatch.anisotropicIoU,
            skeletonScore: report.topMatch.skeletonScore,
            structuralScore: report.topMatch.structuralScore,
          },
        }
      : {}),
  };
  return { report, provenance };
}
