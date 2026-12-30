/**
 * @license
 * Copyright (c) 2026 Xue Studios LLC
 * SPDX-License-Identifier: Apache-2.0
 */

import type { Contour, FontProject, GlyphData } from '../schema/types.js';
import { computeContoursBBox, flattenContour, slantContours, translateContours } from '../geometry/contours.js';
import { resolveGlyphContours } from '../geometry/alphabet.js';

export interface EdgeProfile {
  minX: number;
  maxX: number;
  /** Leftmost x in each vertical band (Infinity if empty). */
  leftBands: number[];
  /** Rightmost x in each vertical band (-Infinity if empty). */
  rightBands: number[];
  /** 0 = completely open/diagonal, 1 = solid straight vertical edge. */
  leftDensity: number;
  /** 0 = completely open/diagonal, 1 = solid straight vertical edge. */
  rightDensity: number;
}

const DEFAULT_BAND_COUNT = 24;

/**
 * Sample a glyph's horizontal silhouette across vertical bands from yMin..yMax
 * to classify straight, round, and diagonal/open edges for automatic spacing and kerning.
 */
export function computeEdgeProfile(
  contours: readonly Contour[],
  yMin: number,
  yMax: number,
  bandCount = DEFAULT_BAND_COUNT
): EdgeProfile | null {
  const box = computeContoursBBox(contours);
  if (!box) return null;

  const leftBands = new Array<number>(bandCount).fill(Infinity);
  const rightBands = new Array<number>(bandCount).fill(-Infinity);
  const bandH = Math.max(1, (yMax - yMin) / bandCount);

  const polys = contours.map((c) => flattenContour(c, 16));
  for (let b = 0; b < bandCount; b++) {
    const y = yMin + (b + 0.5) * bandH;
    for (const poly of polys) {
      for (let i = 0; i < poly.length; i++) {
        const p0 = poly[i];
        const p1 = poly[(i + 1) % poly.length];
        if ((p0.y <= y && p1.y > y) || (p1.y <= y && p0.y > y)) {
          const t = (y - p0.y) / (p1.y - p0.y);
          const x = p0.x + t * (p1.x - p0.x);
          if (x < leftBands[b]) leftBands[b] = x;
          if (x > rightBands[b]) rightBands[b] = x;
        }
      }
    }
  }

  // Density = average closeness of the contour edge to the bounding box edge across bands.
  const span = Math.max(60, box.width * 0.45);
  let leftSum = 0;
  let rightSum = 0;
  let active = 0;
  for (let b = 0; b < bandCount; b++) {
    if (!Number.isFinite(leftBands[b])) continue;
    active++;
    leftSum += Math.max(0, 1 - (leftBands[b] - box.minX) / span);
    rightSum += Math.max(0, 1 - (box.maxX - rightBands[b]) / span);
  }
  const denom = Math.max(1, active);
  return {
    minX: box.minX,
    maxX: box.maxX,
    leftBands,
    rightBands,
    leftDensity: leftSum / denom,
    rightDensity: rightSum / denom,
  };
}

/** `á`, `ñ`… drawn as their base letter plus one mark. */
export function isAccentedComposite(glyph: GlyphData): boolean {
  const anchorBase = glyph.components?.[1]?.anchor?.base;
  return (
    glyph.contours.length === 0 &&
    Array.isArray(glyph.components) &&
    glyph.components.length === 2 &&
    (anchorBase === 'top' || anchorBase === 'bottom')
  );
}

/** Side bearings chosen by the designer, in font units. A negative one overlaps the neighbour. */
export interface GlyphMargins {
  left?: number;
  right?: number;
}

export interface AutoSpaceOptions {
  respectHandEdited?: boolean;
  /** By glyph name: these win over the computed side bearings, and letters built on the glyph follow. */
  margins?: Readonly<Record<string, GlyphMargins>>;
}

/**
 * Automatically compute optical left/right sidebearings for every glyph in the project
 * from its actual contour silhouette. Accented composite glyphs inherit their base glyph's
 * sidebearings and advance width so diacritics never disrupt letter rhythm.
 */
export function autoSpaceProject(
  project: FontProject,
  options: AutoSpaceOptions = { respectHandEdited: true }
): void {
  const { metrics, params } = project;
  const joined = new Set(project.joined);
  const baseCapSB = Math.round(Math.max(36, params.verticalStem * 0.62));
  const baseLowSB = Math.round(Math.max(30, params.verticalStem * 0.54));

  // Topological order:
  // Pass 1: non-component base glyphs (n, dotlessi, a, o, A, N, ...)
  // Pass 2: structural component glyphs (h, m, u, i) after their base glyphs settle
  // Pass 3: accented composites inherit base glyph metrics
  const baseGlyphs: GlyphData[] = [];
  const structuralComposites: GlyphData[] = [];
  const accentedComposites: GlyphData[] = [];

  for (const glyph of Object.values(project.glyphs)) {
    if (options.respectHandEdited && glyph.handEdited) continue;
    if (isAccentedComposite(glyph)) {
      accentedComposites.push(glyph);
    } else if (glyph.components && glyph.components.length > 0) {
      structuralComposites.push(glyph);
    } else {
      baseGlyphs.push(glyph);
    }
  }

  for (const glyph of [...baseGlyphs, ...structuralComposites]) {

    if (glyph.name === 'space' || glyph.name === 'nbspace') {
      glyph.advanceWidth = Math.round(Math.max(220, metrics.unitsPerEm * 0.26));
      glyph.leftSideBearing = 0;
      glyph.rightSideBearing = 0;
      continue;
    }

    const resolved = resolveGlyphContours(project, glyph.name);
    const box = computeContoursBBox(resolved);
    if (!box) {
      glyph.advanceWidth = Math.round(metrics.unitsPerEm * 0.26);
      glyph.leftSideBearing = 0;
      glyph.rightSideBearing = 0;
      continue;
    }

    const isUpper = /^[A-Z]$/.test(glyph.name) || box.maxY > metrics.xHeight + 110;
    const baseSB = isUpper ? baseCapSB : baseLowSB;
    const refTop = isUpper ? metrics.capHeight : metrics.xHeight;
    const profile = computeEdgeProfile(resolved, 0, refTop);

    // Straight edges (density ~0.95) -> full baseSB; round (~0.75) -> ~0.72*baseSB; open/diagonal (~0.4) -> ~0.38*baseSB.
    const lFactor = profile ? 0.25 + 0.78 * profile.leftDensity : 0.75;
    const rFactor = profile ? 0.25 + 0.78 * profile.rightDensity : 0.75;

    let lsb = Math.round(baseSB * lFactor);
    let rsb = Math.round(baseSB * rFactor);

    // Narrow punctuation / stems need balanced breathing room; overhanging `f` needs tight right sidebearing.
    if (glyph.name === 'period' || glyph.name === 'comma' || glyph.name === 'colon' || glyph.name === 'semicolon') {
      lsb = Math.round(baseLowSB * 0.85);
      rsb = Math.round(baseLowSB * 0.85);
    } else if (glyph.name === 'hyphen') {
      lsb = Math.round(baseLowSB * 0.9);
      rsb = Math.round(baseLowSB * 0.9);
    } else if (glyph.name === 'f') {
      // `f` overhangs at the top-right hook; negative rsb keeps `fo`/`fa`/`fe` tight while
      // kerning compensates before digits, uppercase, ascenders, and tall punctuation.
      lsb = Math.round(baseLowSB * 0.42);
      rsb = -Math.round(baseLowSB * 0.28);
    } else if (glyph.name === 'r') {
      rsb = Math.round(baseLowSB * 0.25);
    }

    const own = options.margins && Object.hasOwn(options.margins, glyph.name) ? options.margins[glyph.name] : undefined;
    if (own?.left !== undefined) lsb = Math.round(own.left);
    if (own?.right !== undefined) rsb = Math.round(own.right);

    const shiftX = lsb - Math.round(box.minX);
    if (shiftX !== 0) {
      if (glyph.contours.length > 0) {
        glyph.contours = translateContours(glyph.contours, shiftX, 0);
      }
      if (glyph.components && glyph.components.length > 0) {
        // Anchored components inherit baseDx from component[0], so only shift unanchored components.
        glyph.components = glyph.components.map((c) =>
          c.anchor ? c : { ...c, dx: (c.dx ?? 0) + shiftX }
        );
      }
      if (glyph.anchors) {
        glyph.anchors = glyph.anchors.map((a) => ({ ...a, x: Math.round(a.x + shiftX) }));
      }
    }

    // `u` is `n` turned around, so every move of `n` moves it the other way and leaves its anchors behind:
    // its accents go over the middle of the letter as it is now, along the slant.
    if (glyph.anchors && (glyph.components?.[0].scaleX ?? 1) < 0) {
      const upright = computeContoursBBox(slantContours(resolveGlyphContours(project, glyph.name), -params.slant))!;
      const middle = (upright.minX + upright.maxX) / 2;
      const tan = Math.tan((params.slant * Math.PI) / 180);
      glyph.anchors = glyph.anchors.map((a) => ({ ...a, x: Math.round(middle + a.y * tan) }));
    }

    const width = Math.round(box.maxX - box.minX);
    glyph.leftSideBearing = lsb;
    glyph.rightSideBearing = rsb;
    glyph.advanceWidth = Math.max(own ? 1 : 120, lsb + width + rsb);
  }

  // Pass 3: accented composites inherit base glyph metrics unless a wide diacritic
  // overhangs a narrow base glyph (such as Ì, Î, Ï, ì, î, ï), in which case we expand
  // horizontal breathing room so consecutive accented letters never crowd or touch.
  // Margins that the designer chose, and joined letters, are kept exact: room for the accent
  // would break a join, and the kerning still keeps separate letters from touching.
  const minMarkSB = Math.round(Math.max(30, params.verticalStem * 0.38));
  for (const glyph of accentedComposites) {
    const baseName = glyph.components![0].glyph;
    const base = project.glyphs[baseName];
    if (!base) continue;

    // Reset base component offset before checking overhang
    glyph.components![0] = { ...glyph.components![0], dx: 0 };
    const fullBox = computeContoursBBox(resolveGlyphContours(project, glyph.name));
    const exact = joined.has(glyph.name) || Object.hasOwn(options.margins ?? {}, baseName);
    if (!exact && fullBox && (fullBox.minX < minMarkSB || fullBox.maxX > base.advanceWidth - minMarkSB)) {
      const extraLeft = Math.max(0, Math.round(minMarkSB - fullBox.minX));
      if (extraLeft > 0) {
        glyph.components![0] = { ...glyph.components![0], dx: extraLeft };
      }
      const newMaxX = fullBox.maxX + extraLeft;
      const newAdv = Math.max(base.advanceWidth + extraLeft, Math.round(newMaxX + minMarkSB));
      glyph.leftSideBearing = Math.round(fullBox.minX + extraLeft);
      glyph.rightSideBearing = Math.round(newAdv - newMaxX);
      glyph.advanceWidth = newAdv;
    } else {
      glyph.leftSideBearing = base.leftSideBearing;
      glyph.rightSideBearing = base.rightSideBearing;
      glyph.advanceWidth = base.advanceWidth;
    }
  }
}

/**
 * Manually adjust a glyph's sidebearings or advance width and mark it handEdited.
 */
export function setGlyphSidebearings(
  project: FontProject,
  glyphName: string,
  adjust: { leftSideBearing?: number; rightSideBearing?: number; advanceWidth?: number }
): void {
  const glyph = project.glyphs[glyphName];
  if (!glyph) {
    throw new Error(`Unknown glyph "${glyphName}"`);
  }

  const resolved = resolveGlyphContours(project, glyphName);
  const box = computeContoursBBox(resolved);

  if (adjust.leftSideBearing !== undefined && box) {
    const targetLsb = Math.round(adjust.leftSideBearing);
    const shiftX = targetLsb - Math.round(box.minX);
    if (shiftX !== 0) {
      if (glyph.contours.length > 0) {
        glyph.contours = translateContours(glyph.contours, shiftX, 0);
      }
      if (glyph.components && glyph.components.length > 0) {
        // Anchored components inherit baseDx from component[0], so only shift unanchored components.
        glyph.components = glyph.components.map((c) =>
          c.anchor ? c : { ...c, dx: (c.dx ?? 0) + shiftX }
        );
      }
      if (glyph.anchors) {
        glyph.anchors = glyph.anchors.map((a) => ({ ...a, x: Math.round(a.x + shiftX) }));
      }
    }
    glyph.leftSideBearing = targetLsb;
    const w = Math.round(box.maxX - box.minX);
    const rsb = adjust.rightSideBearing !== undefined ? Math.round(adjust.rightSideBearing) : glyph.rightSideBearing;
    glyph.rightSideBearing = rsb;
    glyph.advanceWidth = adjust.advanceWidth !== undefined ? Math.round(adjust.advanceWidth) : targetLsb + w + rsb;
  } else if (adjust.rightSideBearing !== undefined && box) {
    const rsb = Math.round(adjust.rightSideBearing);
    glyph.rightSideBearing = rsb;
    glyph.advanceWidth = Math.round(box.maxX) + rsb;
  } else if (adjust.advanceWidth !== undefined) {
    glyph.advanceWidth = Math.round(adjust.advanceWidth);
    if (box) {
      glyph.rightSideBearing = glyph.advanceWidth - Math.round(box.maxX);
    }
  }

  glyph.handEdited = true;
  project.history.push({ op: 'set-sidebearings', target: glyphName });
}
