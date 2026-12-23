/**
 * @license
 * Copyright (c) 2026 Xue Studios LLC
 * SPDX-License-Identifier: Apache-2.0
 */

import type { Anchor, Contour, FontProject } from '../schema/types.js';
import { createFontProject, resolveGlyphContours, setCustomGlyph } from '../geometry/alphabet.js';
import { parseSvgPathToContours } from '../geometry/svg-path.js';
import { autoKernProject } from '../spacing/kerning.js';
import { autoSpaceProject } from '../spacing/metrics.js';

export type ExpressiveGlyphName = 'A' | 'B' | 'R' | 'S' | 'a' | 'e' | 'g' | 'ntilde';

export const EXPRESSIVE_GLYPH_NAMES: readonly ExpressiveGlyphName[] = [
  'A',
  'B',
  'R',
  'S',
  'a',
  'e',
  'g',
  'ntilde',
];

export interface ExpressiveSvgSpec {
  d: string;
  anchors?: Anchor[];
}

/**
 * Eight hand-crafted expressive glyphs authored purely as SVG path `d` strings
 * in an organic molten-ink / dripping display style that cannot be produced
 * from the global parametric sliders (hanging stalactite drips, liquid pools,
 * detached tear-drop droplets, and wavy counters).
 *
 * Coordinate system: font Y-up (baseline y=0, xHeight=515, capHeight=710,
 * ascender=880, descender=-220).
 */
export const EXPRESSIVE_DRIP_SVG_PATHS: Record<ExpressiveGlyphName, ExpressiveSvgSpec> = {
  // A: bold flared liquid A with double-dripping crossbar, wavy pooled feet,
  // organic triangular counter, and a detached falling droplet in the portal.
  A: {
    anchors: [{ name: 'top', x: 320, y: 740 }],
    d: [
      // Outer silhouette (CCW in Y-up)
      'M 20 0',
      'C 62 -14 128 -10 170 4',
      'C 184 8 188 32 194 64',
      'L 220 182',
      // Dripping bottom of crossbar: left stalactite + right deeper drip
      'C 238 178 248 164 252 132',
      'C 256 98 286 98 290 132',
      'C 294 166 308 180 330 180',
      'C 350 180 356 150 360 112',
      'C 364 72 400 72 404 114',
      'C 408 152 414 176 426 182',
      'L 454 62',
      'C 462 28 466 8 480 4',
      'C 520 -10 584 -14 624 0',
      'L 626 30',
      'C 618 46 608 54 596 60',
      'C 572 72 560 98 548 148',
      'L 404 686',
      'C 394 716 364 726 322 726',
      'C 280 726 250 716 240 686',
      'L 94 148',
      'C 82 98 68 72 44 60',
      'C 32 54 22 46 16 30',
      'L 20 0 Z',
      // Upper triangular counter (CW in Y-up)
      'M 322 574',
      'C 304 510 278 398 250 286',
      'C 296 298 348 298 394 286',
      'C 366 398 340 510 322 574 Z',
      // Detached falling ink droplet suspended below the crossbar drip (CCW)
      'M 382 44',
      'C 364 20 358 -4 358 -18',
      'A 24 24 0 01406 -18',
      'C 406 -4 400 20 382 44 Z',
    ].join(' '),
  },

  // B: voluptuous liquid double-bowl B with hanging wax drips off both bellies,
  // a pooling serif foot, two organic counters, and a floating ink drop.
  B: {
    d: [
      // Outer silhouette (CCW)
      'M 24 0',
      'L 368 0',
      'C 408 0 434 -4 442 -36',
      'C 448 -64 476 -64 482 -34',
      'C 488 -4 504 14 528 34',
      'C 568 68 588 124 588 192',
      'C 588 268 552 324 484 356',
      // Middle waist pinch + hanging drip off upper belly
      'C 536 382 566 436 566 510',
      'C 566 636 476 712 332 712',
      'L 26 712',
      'C 14 696 14 670 36 654',
      'C 56 640 64 614 64 568',
      'L 64 144',
      'C 64 98 56 72 36 58',
      'C 14 42 14 16 24 0 Z',
      // Lower counter with soft wavy floor (CW)
      'M 176 96',
      'L 176 312',
      'L 336 312',
      'C 424 312 468 272 468 202',
      'C 468 134 422 96 334 96',
      'Q 255 114 176 96 Z',
      // Upper counter with soft drooping ceiling wave (CW)
      'M 176 410',
      'L 176 616',
      'L 322 616',
      'C 406 616 446 578 446 512',
      'C 446 446 404 410 322 410 Z',
      // Detached droplet hanging under the upper-right belly overhang (CCW)
      'M 564 388',
      'C 548 366 542 346 542 334',
      'A 22 22 0 01586 334',
      'C 586 346 580 366 564 388 Z',
    ].join(' '),
  },

  // R: expressive liquid R with a melting puddle foot, hanging stalactite under the bowl,
  // sweeping curved kicking leg with dripping toe, and a detached falling drop.
  R: {
    d: [
      // Outer silhouette (CCW)
      'M 22 0',
      'C 76 -14 148 -14 204 0',
      'L 206 32',
      'C 202 44 196 52 188 60',
      'C 178 70 176 92 176 138',
      'L 176 306',
      // Stalactite drip hanging beneath the inner bowl waist
      'C 198 306 212 292 216 254',
      'C 220 214 256 214 260 256',
      'C 264 294 282 310 310 310',
      'L 322 310',
      // Sweeping curved liquid leg kicking down-right
      'C 356 248 394 152 436 32',
      'C 448 -2 478 -14 522 -12',
      'C 562 -10 584 4 590 28',
      'C 594 46 578 66 558 66',
      'C 536 66 520 82 508 118',
      'C 474 218 438 294 396 344',
      'C 492 368 548 434 548 524',
      'C 548 644 458 712 318 712',
      'L 24 712',
      'C 12 696 14 670 36 654',
      'C 56 640 64 614 64 568',
      'L 64 138',
      'C 64 92 56 70 42 58',
      'C 28 46 20 38 16 26',
      'L 22 0 Z',
      // Bowl counter (CW)
      'M 176 412',
      'L 176 616',
      'L 312 616',
      'C 394 616 434 578 434 514',
      'C 434 450 392 412 312 412 Z',
      // Detached ink droplet falling below the inner waist drip (CCW)
      'M 238 186',
      'C 222 162 216 140 216 128',
      'A 22 22 0 01260 128',
      'C 260 140 254 162 238 186 Z',
    ].join(' '),
  },

  // S: sinuous molten S-curve with bulbous hanging wax tears off the upper-right beak
  // and lower-left curve, plus two floating droplets framing the apertures.
  S: {
    d: [
      // Main ribbon silhouette (CCW)
      'M 498 542',
      // Upper-right dripping beak
      'C 502 586 488 630 448 668',
      'C 402 710 332 728 248 728',
      'C 118 728 24 656 24 542',
      'C 24 444 92 388 214 352',
      'L 286 330',
      'C 368 304 402 270 402 214',
      'C 402 142 346 92 256 92',
      'C 188 92 144 116 120 156',
      'C 104 182 88 194 62 194',
      'C 32 194 14 170 16 138',
      'C 22 60 112 -16 254 -16',
      // Hanging drip off the bottom belly of S
      'C 316 -16 352 -24 360 -62',
      'C 366 -94 398 -94 404 -60',
      'C 410 -24 434 -4 468 24',
      'C 510 58 532 124 532 204',
      'C 532 314 460 374 334 412',
      'L 262 434',
      'C 182 458 148 488 148 540',
      'C 148 598 192 636 258 636',
      'C 324 636 364 606 382 562',
      // Bulge & drip tip on upper-right terminal
      'C 394 532 414 494 446 494',
      'C 476 494 494 514 498 542 Z',
      // Detached droplet falling beneath the upper-right beak (CCW)
      'M 454 466',
      'C 438 444 432 424 432 412',
      'A 22 22 0 01476 412',
      'C 476 424 470 444 454 466 Z',
      // Small droplet suspended above the lower-left curl (CCW)
      'M 64 294',
      'C 52 276 46 260 46 250',
      'A 18 18 0 0182 250',
      'C 82 260 76 276 64 294 Z',
    ].join(' '),
  },

  // a: expressive double-story liquid 'a' with a heavy drooping wax-drop on the hood,
  // a tear-shaped organic counter, and a wavy melting tail.
  a: {
    anchors: [{ name: 'top', x: 256, y: 562 }],
    d: [
      // Outer silhouette (CCW)
      'M 46 392',
      'C 52 478 134 534 258 534',
      'C 394 534 472 464 472 346',
      'L 472 94',
      'C 472 62 486 44 510 38',
      'L 522 10',
      'C 488 -14 426 -14 388 12',
      'C 374 22 368 38 364 56',
      'C 328 12 270 -16 196 -16',
      'C 84 -16 16 54 16 154',
      'C 16 256 90 318 222 328',
      'L 360 338',
      'L 360 356',
      'C 360 416 322 448 256 448',
      'C 208 448 176 430 162 396',
      // Hanging bulbous ink-drop at the end of the upper hood
      'C 148 362 126 334 94 334',
      'C 62 334 44 358 46 392 Z',
      // Teardrop lower counter (CW)
      'M 360 264',
      'L 246 256',
      'C 168 250 130 212 130 156',
      'C 130 100 168 68 228 68',
      'C 298 68 360 116 360 198 Z',
    ].join(' '),
  },

  // e: expressive liquid 'e' with a sagging/dripping crossbar inside the open aperture,
  // organic almond eye counter, and a curled dripping lower terminal.
  e: {
    anchors: [{ name: 'top', x: 254, y: 562 }],
    d: [
      // Outer silhouette (CCW)
      'M 498 256',
      'C 498 424 398 534 256 534',
      'C 108 534 16 420 16 260',
      'C 16 96 112 -16 266 -16',
      'C 372 -16 452 34 484 114',
      'C 492 136 476 164 452 164',
      'C 428 164 412 146 396 122',
      'C 370 84 328 66 272 66',
      'C 188 66 136 124 132 218',
      // Sagging liquid crossbar with a central hanging drip stalactite
      'L 246 218',
      'C 272 218 282 198 286 166',
      'C 290 130 326 130 330 166',
      'C 334 198 346 218 378 218',
      'L 468 218',
      'C 488 218 498 232 498 256 Z',
      // Upper almond eye counter (CW)
      'M 134 294',
      'C 146 392 192 448 258 448',
      'C 326 448 374 392 384 294 Z',
    ].join(' '),
  },

  // g: lush organic liquid 'g' with a curling floral-ink top ear, teardrop counter,
  // and open sweeping molten descender loop with generous counter breathing room + detached drop.
  g: {
    d: [
      // Outer silhouette (CCW)
      'M 492 514',
      // Curling organic top-right liquid ear
      'C 526 516 544 494 544 466',
      'C 544 438 520 422 490 434',
      'L 474 440',
      'L 474 -18',
      'C 474 -144 388 -212 248 -212',
      'C 150 -212 72 -176 42 -118',
      'C 30 -94 46 -64 76 -64',
      'C 102 -64 118 -78 134 -102',
      'C 158 -130 194 -144 246 -144',
      'C 324 -144 364 -96 364 -14',
      'L 364 46',
      'C 328 4 276 -16 214 -16',
      'C 92 -16 16 86 16 258',
      'C 16 430 94 534 218 534',
      'C 292 534 344 504 374 456',
      'L 394 516',
      'C 424 524 460 512 492 514 Z',
      // Organic bowl counter (CW)
      'M 364 256',
      'C 364 134 316 68 242 68',
      'C 168 68 128 138 128 258',
      'C 128 378 168 446 242 446',
      'C 316 446 364 380 364 256 Z',
      // Detached ink droplet suspended cleanly in the open descender bay (CCW)
      'M 232 -36',
      'C 218 -56 212 -72 212 -82',
      'A 20 20 0 01252 -82',
      'C 252 -72 246 -56 232 -36 Z',
    ].join(' '),
  },

  // ñ (ntilde): expressive dripping 'n' with a central stalactite hanging inside the arch,
  // pooling feet, and a bespoke molten wave tilde overhead with two tiny hanging drops.
  ntilde: {
    d: [
      // Outer silhouette of dripping 'n' (CCW)
      'M 22 0',
      'C 68 -14 142 -14 188 0',
      'L 192 32',
      'C 188 46 180 54 172 62',
      'C 164 70 162 92 162 132',
      'L 162 346',
      // Inner arch ceiling with central hanging stalactite drip
      'C 162 414 206 448 256 448',
      'C 278 448 286 426 290 388',
      'C 294 348 330 348 334 390',
      'C 338 426 350 444 374 434',
      'C 396 424 410 390 410 342',
      'L 410 132',
      'C 410 92 406 70 396 60',
      'C 386 50 378 42 378 28',
      'L 384 0',
      'C 430 -14 504 -14 550 0',
      'L 554 30',
      'C 548 44 540 52 532 60',
      'C 520 70 518 92 518 134',
      'L 518 358',
      'C 518 476 446 534 334 534',
      'C 256 534 198 502 164 452',
      'L 158 516',
      'L 52 516',
      'L 52 134',
      'C 52 92 48 70 36 60',
      'C 28 52 20 44 16 30',
      'L 22 0 Z',
      // Bespoke liquid wave tilde overhead with hanging center tear (CCW)
      'M 116 642',
      'C 146 720 202 746 254 718',
      'C 288 700 318 672 354 672',
      'C 386 672 406 694 420 726',
      'C 432 752 464 748 468 720',
      'C 476 660 426 600 356 600',
      'C 332 600 322 574 316 554',
      'C 310 534 282 534 276 556',
      'C 270 580 256 602 224 620',
      'C 192 638 168 624 156 600',
      'C 144 576 106 592 116 642 Z',
    ].join(' '),
  },
};

export interface GlyphPointStats {
  glyph: ExpressiveGlyphName;
  svgLength: number;
  rawContours: number;
  rawCommands: number;
  rawTotalPoints: number;
  finalContours: number;
  finalCommands: number;
  finalOnCurvePoints: number;
  finalOffCurvePoints: number;
  finalTotalPoints: number;
}

export function countContourPoints(contours: readonly Contour[]): {
  contours: number;
  commands: number;
  onCurvePoints: number;
  offCurvePoints: number;
  totalPoints: number;
} {
  let commands = 0;
  let onCurvePoints = 0;
  let offCurvePoints = 0;
  for (const c of contours) {
    for (const cmd of c.commands) {
      commands++;
      if (cmd.type === 'M' || cmd.type === 'L') {
        onCurvePoints++;
      } else if (cmd.type === 'C') {
        onCurvePoints++;
        offCurvePoints += 2;
      }
    }
  }
  return {
    contours: contours.length,
    commands,
    onCurvePoints,
    offCurvePoints,
    totalPoints: onCurvePoints + offCurvePoints,
  };
}

export interface ExpressiveBuildResult {
  project: FontProject;
  stats: GlyphPointStats[];
}

/**
 * Create "Gotera Display": a Spanish-charset display font combining the parametric
 * base alphabet with 8 hand-drawn molten-drip SVG `d` glyphs (A, B, R, S, a, e, g, ñ).
 */
export function createExpressiveDripProject(): ExpressiveBuildResult {
  const project = createFontProject({
    familyName: 'Gotera Display',
    styleName: 'Bold',
    weight: 700,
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
      // Matched to the ~112u lowercase / ~124u uppercase stem weight of the 8 hand-drawn SVG glyphs.
      verticalStem: 124,
      horizontalStem: 94,
      contrast: 0.22,
      serif: 18,
      cornerRadius: 4,
      slant: 0,
      overshoot: 15,
    },
  });

  const rawByGlyph = new Map<ExpressiveGlyphName, { len: number; raw: ReturnType<typeof countContourPoints> }>();

  for (const name of EXPRESSIVE_GLYPH_NAMES) {
    const spec = EXPRESSIVE_DRIP_SVG_PATHS[name];
    const parsed = parseSvgPathToContours(spec.d);
    rawByGlyph.set(name, { len: spec.d.length, raw: countContourPoints(parsed) });
    setCustomGlyph(project, name, parsed, {
      ...(spec.anchors ? { anchors: spec.anchors } : {}),
    });
  }

  // Temporarily allow autoSpaceProject to normalize sidebearings of our 8 custom glyphs
  // so they sit naturally in words alongside the rest of the alphabet, then lock handEdited=true.
  for (const name of EXPRESSIVE_GLYPH_NAMES) {
    project.glyphs[name].handEdited = false;
  }
  autoSpaceProject(project, { respectHandEdited: true });
  for (const name of EXPRESSIVE_GLYPH_NAMES) {
    project.glyphs[name].handEdited = true;
  }
  autoKernProject(project);

  const stats: GlyphPointStats[] = EXPRESSIVE_GLYPH_NAMES.map((name) => {
    const rawInfo = rawByGlyph.get(name)!;
    const finalContours = resolveGlyphContours(project, name);
    const fin = countContourPoints(finalContours);
    return {
      glyph: name,
      svgLength: rawInfo.len,
      rawContours: rawInfo.raw.contours,
      rawCommands: rawInfo.raw.commands,
      rawTotalPoints: rawInfo.raw.totalPoints,
      finalContours: fin.contours,
      finalCommands: fin.commands,
      finalOnCurvePoints: fin.onCurvePoints,
      finalOffCurvePoints: fin.offCurvePoints,
      finalTotalPoints: fin.totalPoints,
    };
  });

  return { project, stats };
}
