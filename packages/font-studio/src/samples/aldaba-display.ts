/**
 * @license
 * Copyright (c) 2026 Xue Studios LLC
 * SPDX-License-Identifier: Apache-2.0
 */

import type { FontProject } from '../schema/types.js';
import { createFontProject, setCustomGlyph } from '../geometry/alphabet.js';
import { buildContinuousAmpersand, buildContinuousR } from '../geometry/alphabet-glyphs.js';
import { PathBuilder, makeOvalRing } from '../geometry/glyph-helpers.js';
import { unionAllContours } from '../geometry/boolean.js';
import { autoKernProject } from '../spacing/kerning.js';
import { autoSpaceProject } from '../spacing/metrics.js';

/**
 * Create the original Spanish display typeface "Aldaba Display":
 * a contemporary flared/incised high-contrast display face inspired by
 * architectural signage, combining continuous parametric contours with
 * bespoke hand-edited hero glyphs (Q, R, &).
 */
export function createAldabaDisplayProject(): FontProject {
  const project = createFontProject({
    familyName: 'Aldaba Display',
    styleName: 'Regular',
    weight: 400,
    italic: false,
    charset: 'spanish',
    author: 'Xue Studios LLC',
    license: { type: 'OFL-1.1' },
    metrics: {
      ascender: 880,
      descender: -220,
      capHeight: 710,
      xHeight: 515,
      lineGap: 100,
    },
    params: {
      verticalStem: 96,
      horizontalStem: 56,
      contrast: 0.42,
      serif: 28,
      cornerRadius: 0,
      slant: 0,
      overshoot: 15,
    },
  });

  const { params, metrics } = project;
  const V = params.verticalStem;
  const H = params.horizontalStem;
  const v = V * 0.9;
  const h = H * 0.9;
  const c = params.contrast;
  const cap = metrics.capHeight;
  const ov = params.overshoot;
  const env = {
    m: metrics,
    p: params,
    V,
    H,
    v,
    h,
    ov,
    cap,
    xH: metrics.xHeight,
    asc: Math.min(metrics.ascender - 30, cap + 36),
    desc: Math.max(metrics.descender + 20, -205),
    diagThick: V * 0.97,
    diagThin: V * 0.94 * (1 - c) + Math.max(H * 1.06, V * 0.44) * c,
    lowDiagThick: v * 0.96,
    lowDiagThin: v * 0.93 * (1 - c) + Math.max(h * 1.06, v * 0.44) * c,
  };

  // Custom hero Q: sculpted sweeping calligraphic tail with smooth G1 curves and crisp angled tip.
  {
    const rx = 304;
    const ry = cap / 2 + ov;
    const ring = makeOvalRing(rx, cap / 2, rx, ry, V * 1.04, H * 0.96, 0.59);
    const tail = new PathBuilder()
      .M(rx + 26, 126)
      .C(rx + 122, 126, rx + 204, 54, rx + 266, -54)
      .C(rx + 294, -104, rx + 328, -118, rx + 368, -106)
      .L(rx + 354, -158)
      .C(rx + 292, -176, rx + 234, -142, rx + 190, -68)
      .C(rx + 140, 18, rx + 82, 68, rx + 10, 68)
      .close('ccw');
    const merged = unionAllContours([ring, [tail]]);
    setCustomGlyph(project, 'Q', merged, { codepoints: [0x51] });
  }

  // Custom hero R: continuous sweeping curved display leg with integrated flared foot (ZERO booleans).
  {
    const builtR = buildContinuousR(env, true);
    setCustomGlyph(project, 'R', builtR.contours, { codepoints: [0x52] });
  }

  // Custom hero ampersand: continuous calligraphic contour with crisp counters (ZERO booleans).
  {
    const builtAmp = buildContinuousAmpersand(env);
    setCustomGlyph(project, 'ampersand', builtAmp.contours, { codepoints: [0x26] });
  }

  // Re-space custom glyphs cleanly and recompute optical kerning.
  project.glyphs.Q.handEdited = false;
  project.glyphs.R.handEdited = false;
  project.glyphs.ampersand.handEdited = false;
  autoSpaceProject(project, { respectHandEdited: true });
  project.glyphs.Q.handEdited = true;
  project.glyphs.R.handEdited = true;
  project.glyphs.ampersand.handEdited = true;
  autoKernProject(project);

  return project;
}
