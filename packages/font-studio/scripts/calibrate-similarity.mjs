/**
 * @license
 * Copyright (c) 2026 Xue Studios LLC
 * SPDX-License-Identifier: Apache-2.0
 */

import { existsSync } from 'node:fs';
import path from 'node:path';
import { loadFontkitOutlines, pkgRoot } from './font-outlines.mjs';

const {
  COMPARABLE_GLYPHS,
  DEFAULT_SIMILARITY_THRESHOLDS,
  JsonReferenceCatalog,
  buildFontSignatureFromOutlines,
  checkFontSimilarity,
  checkSignatureAgainstCatalog,
  classifySimilarity,
  compareFontSignatures,
} = await import('../src/guardrails/similarity.ts');
const { createAldabaDisplayProject } = await import('../src/samples/aldaba-display.ts');
const { createExpressiveDripProject } = await import('../src/samples/expressive-drip.ts');

// Pre-committed 12 / 12 split BEFORE calibration (every genre represented in both halves)
const CALIBRATION_FONTS = [
  { pkg: 'inter', name: 'Inter', genre: 'neo-grotesque' },
  { pkg: 'dm-sans', name: 'DM Sans', genre: 'geometric-sans' },
  { pkg: 'archivo', name: 'Archivo', genre: 'grotesque' },
  { pkg: 'lato', name: 'Lato', genre: 'humanist-sans' },
  { pkg: 'karla', name: 'Karla', genre: 'grotesque' },
  { pkg: 'barlow', name: 'Barlow', genre: 'grotesque' },
  { pkg: 'jost', name: 'Jost', genre: 'geometric-sans' },
  { pkg: 'outfit', name: 'Outfit', genre: 'geometric-sans' },
  { pkg: 'quicksand', name: 'Quicksand', genre: 'rounded-sans' },
  { pkg: 'lora', name: 'Lora', genre: 'serif' },
  { pkg: 'libre-baskerville', name: 'Libre Baskerville', genre: 'serif' },
  { pkg: 'inconsolata', name: 'Inconsolata', genre: 'mono' },
];

const EVALUATION_FONTS = [
  { pkg: 'work-sans', name: 'Work Sans', genre: 'grotesque' },
  { pkg: 'libre-franklin', name: 'Libre Franklin', genre: 'neo-grotesque' },
  { pkg: 'plus-jakarta-sans', name: 'Plus Jakarta Sans', genre: 'geometric-sans' },
  { pkg: 'pt-sans', name: 'PT Sans', genre: 'humanist-sans' },
  { pkg: 'open-sans', name: 'Open Sans', genre: 'humanist-sans' },
  { pkg: 'manrope', name: 'Manrope', genre: 'geometric-sans' },
  { pkg: 'urbanist', name: 'Urbanist', genre: 'geometric-sans' },
  { pkg: 'poppins', name: 'Poppins', genre: 'geometric-sans' },
  { pkg: 'space-grotesk', name: 'Space Grotesk', genre: 'grotesque' },
  { pkg: 'playfair-display', name: 'Playfair Display', genre: 'display-serif' },
  { pkg: 'bitter', name: 'Bitter', genre: 'slab-serif' },
  { pkg: 'jetbrains-mono', name: 'JetBrains Mono', genre: 'mono' },
];

function findFontFile(pkg, weight = 400, style = 'normal') {
  const dir = path.join(pkgRoot, 'node_modules', '@fontsource', pkg, 'files');
  const candidates = [
    `${pkg}-latin-${weight}-${style}.woff`,
    `${pkg}-latin-${weight}-${style}.woff2`,
  ];
  for (const c of candidates) {
    const full = path.join(dir, c);
    if (existsSync(full)) return full;
  }
  return null;
}

// Deterministic contour mutations for copy attack testing
function mapContours(glyphs, fn) {
  const out = {};
  for (const [k, v] of Object.entries(glyphs)) {
    out[k] = {
      contours: v.contours.map((c) => fn(c)),
    };
  }
  return out;
}

function affineMutate(glyphs, a, b, c, d) {
  return mapContours(glyphs, (contour) => ({
    commands: contour.commands.map((cmd) => {
      if (cmd.type === 'Z') return { type: 'Z' };
      if (cmd.type === 'C') {
        return {
          type: 'C',
          cp1x: a * cmd.cp1x + b * cmd.cp1y,
          cp1y: c * cmd.cp1x + d * cmd.cp1y,
          cp2x: a * cmd.cp2x + b * cmd.cp2y,
          cp2y: c * cmd.cp2x + d * cmd.cp2y,
          x: a * cmd.x + b * cmd.y,
          y: c * cmd.x + d * cmd.y,
        };
      }
      return { type: cmd.type, x: a * cmd.x + b * cmd.y, y: c * cmd.x + d * cmd.y };
    }),
  }));
}

function jitterMutate(glyphs, amplitude = 4) {
  let seed = 1337;
  const nextRand = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return (seed / 0xffffffff) * 2 - 1;
  };
  return mapContours(glyphs, (contour) => ({
    commands: contour.commands.map((cmd) => {
      if (cmd.type === 'Z') return { type: 'Z' };
      const jx = nextRand() * amplitude;
      const jy = nextRand() * amplitude;
      if (cmd.type === 'C') {
        return {
          type: 'C',
          cp1x: cmd.cp1x + nextRand() * amplitude,
          cp1y: cmd.cp1y + nextRand() * amplitude,
          cp2x: cmd.cp2x + nextRand() * amplitude,
          cp2y: cmd.cp2y + nextRand() * amplitude,
          x: cmd.x + jx,
          y: cmd.y + jy,
        };
      }
      return { type: cmd.type, x: cmd.x + jx, y: cmd.y + jy };
    }),
  }));
}

function addPointsMutate(glyphs) {
  return mapContours(glyphs, (contour) => {
    const cmds = [];
    let cx = 0;
    let cy = 0;
    for (const cmd of contour.commands) {
      if (cmd.type === 'M') {
        cx = cmd.x;
        cy = cmd.y;
        cmds.push({ ...cmd });
      } else if (cmd.type === 'L') {
        const mx = (cx + cmd.x) * 0.5;
        const my = (cy + cmd.y) * 0.5;
        cmds.push({ type: 'L', x: mx, y: my }, { type: 'L', x: cmd.x, y: cmd.y });
        cx = cmd.x;
        cy = cmd.y;
      } else if (cmd.type === 'C') {
        // De Casteljau midpoint split
        const x01 = (cx + cmd.cp1x) * 0.5;
        const y01 = (cy + cmd.cp1y) * 0.5;
        const x12 = (cmd.cp1x + cmd.cp2x) * 0.5;
        const y12 = (cmd.cp1y + cmd.cp2y) * 0.5;
        const x23 = (cmd.cp2x + cmd.x) * 0.5;
        const y23 = (cmd.cp2y + cmd.y) * 0.5;
        const x012 = (x01 + x12) * 0.5;
        const y012 = (y01 + y12) * 0.5;
        const x123 = (x12 + x23) * 0.5;
        const y123 = (y12 + y23) * 0.5;
        const mx = (x012 + x123) * 0.5;
        const my = (y012 + y123) * 0.5;
        cmds.push(
          { type: 'C', cp1x: x01, cp1y: y01, cp2x: x012, cp2y: y012, x: mx, y: my },
          { type: 'C', cp1x: x123, cp1y: y123, cp2x: x23, cp2y: y23, x: cmd.x, y: cmd.y }
        );
        cx = cmd.x;
        cy = cmd.y;
      } else {
        cmds.push({ type: 'Z' });
      }
    }
    return { commands: cmds };
  });
}

function buildFontEntry(meta) {
  const regularFile = findFontFile(meta.pkg, 400, 'normal');
  if (!regularFile) throw new Error(`Missing 400-normal file for ${meta.pkg}`);
  const outlines = loadFontkitOutlines(regularFile);
  const sig = buildFontSignatureFromOutlines({
    id: meta.pkg,
    name: meta.name,
    genre: meta.genre,
    glyphs: outlines,
  });

  const bolderFile = findFontFile(meta.pkg, 600, 'normal') ?? findFontFile(meta.pkg, 700, 'normal');
  const lighterFile = findFontFile(meta.pkg, 300, 'normal');
  const italicFile = findFontFile(meta.pkg, 400, 'italic');

  return {
    meta,
    outlines,
    sig,
    bolderOutlines: bolderFile ? loadFontkitOutlines(bolderFile) : null,
    lighterOutlines: lighterFile ? loadFontkitOutlines(lighterFile) : null,
    italicOutlines: italicFile ? loadFontkitOutlines(italicFile) : null,
  };
}

function evaluateSet(label, entries, catalogEntries) {
  const catalog = new JsonReferenceCatalog(catalogEntries.map((e) => e.sig));
  console.log(`\n==================== ${label} (${entries.length} fonts vs ${catalogEntries.length}-font catalog) ====================`);

  // 1. Copy attacks on representative subset (first 6 fonts in the set across genres)
  const attackSpecs = [
    { name: 'Exact copy', fn: (e) => e.outlines },
    { name: 'Scaled 1.25x', fn: (e) => affineMutate(e.outlines, 1.25, 0, 0, 1.25) },
    { name: 'Stretched +3%', fn: (e) => affineMutate(e.outlines, 1.03, 0, 0, 1) },
    { name: 'Stretched +8%', fn: (e) => affineMutate(e.outlines, 1.08, 0, 0, 1) },
    { name: 'Stretched +20%', fn: (e) => affineMutate(e.outlines, 1.20, 0, 0, 1) },
    { name: 'Slanted +10deg', fn: (e) => affineMutate(e.outlines, 1, Math.tan((10 * Math.PI) / 180), 0, 1) },
    { name: 'Bolder (real 600/700)', fn: (e) => e.bolderOutlines },
    { name: 'Lighter (real 300)', fn: (e) => e.lighterOutlines },
    { name: 'Jittered 4u', fn: (e) => jitterMutate(e.outlines, 4) },
    { name: 'Added points (2x)', fn: (e) => addPointsMutate(e.outlines) },
    {
      name: 'Combo: +8% & +10deg & jitter 4u & +pts',
      fn: (e) =>
        addPointsMutate(
          jitterMutate(affineMutate(e.outlines, 1.08, Math.tan((10 * Math.PI) / 180), 0, 1), 4)
        ),
    },
    {
      name: 'Combo: +8% & bolder',
      fn: (e) => (e.bolderOutlines ? affineMutate(e.bolderOutlines, 1.08, 0, 0, 1) : null),
    },
  ];

  const attackRows = [];
  const escapedCopies = [];

  for (const spec of attackSpecs) {
    let blocked = 0;
    let reviewed = 0;
    let missed = 0;
    let tested = 0;
    const unifs = [];
    const anisos = [];
    const eqs = [];
    const skels = [];
    const ress = [];
    const segs = [];

    for (const entry of entries) {
      const mutated = spec.fn(entry);
      if (!mutated) continue;
      tested++;
      const mSig = buildFontSignatureFromOutlines({
        id: `${entry.meta.pkg}-mut`,
        name: `${entry.meta.name} (${spec.name})`,
        glyphs: mutated,
      });
      const score = compareFontSignatures(mSig, entry.sig, 1);
      const verdict = score ? classifySimilarity(score, DEFAULT_SIMILARITY_THRESHOLDS) : 'no-match';
      if (score) {
        unifs.push(score.uniformIoU);
        anisos.push(score.anisotropicIoU);
        eqs.push(score.equalizedIoU);
        skels.push(score.skeletonScore);
        ress.push(score.globalAffineResidual);
        segs.push(score.segmentMatchScore);
      }
      if (verdict === 'near-identical') blocked++;
      else if (verdict === 'review') {
        reviewed++;
        escapedCopies.push({
          font: entry.meta.name,
          attack: spec.name,
          verdict,
          unif: score?.uniformIoU,
          aniso: score?.anisotropicIoU,
          eq: score?.equalizedIoU,
          skel: score?.skeletonScore,
          res: score?.globalAffineResidual,
        });
      } else {
        missed++;
        escapedCopies.push({
          font: entry.meta.name,
          attack: spec.name,
          verdict,
          unif: score?.uniformIoU,
          aniso: score?.anisotropicIoU,
          eq: score?.equalizedIoU,
          skel: score?.skeletonScore,
          res: score?.globalAffineResidual,
        });
      }
    }

    const avg = (arr) => (arr.length ? (arr.reduce((a, b) => a + b, 0) / arr.length).toFixed(3) : '-');
    attackRows.push({
      attack: spec.name,
      tested,
      blocked,
      reviewed,
      missed,
      avgUnif: avg(unifs),
      avgAniso: avg(anisos),
      avgEq: avg(eqs),
      avgSkel: avg(skels),
      avgRes: avg(ress),
      avgSeg: avg(segs),
    });
  }

  console.log('\n--- Copy Attack Results ---');
  console.log(
    'Attack'.padEnd(40),
    'Blk/Rev/Miss'.padEnd(13),
    'Unif'.padEnd(7),
    'Aniso'.padEnd(7),
    'EqIoU'.padEnd(7),
    'Skel'.padEnd(7),
    'AffRes'.padEnd(7),
    'SegAgr'
  );
  for (const r of attackRows) {
    console.log(
      r.attack.padEnd(40),
      `${r.blocked}/${r.reviewed}/${r.missed} (${r.tested})`.padEnd(13),
      String(r.avgUnif).padEnd(7),
      String(r.avgAniso).padEnd(7),
      String(r.avgEq).padEnd(7),
      String(r.avgSkel).padEnd(7),
      String(r.avgRes).padEnd(7),
      String(r.avgSeg)
    );
  }

  // 2. Distinct font cross-pairs (every font in `entries` vs every OTHER font in `catalogEntries`)
  let totalPairs = 0;
  let fpBlock = 0;
  let fpReview = 0;
  const distinctResults = [];

  for (const a of entries) {
    for (const b of catalogEntries) {
      if (a.meta.pkg === b.meta.pkg) continue;
      totalPairs++;
      const score = compareFontSignatures(a.sig, b.sig, 1);
      if (!score) continue;
      const verdict = classifySimilarity(score, DEFAULT_SIMILARITY_THRESHOLDS);
      if (verdict === 'near-identical') fpBlock++;
      else if (verdict === 'review') fpReview++;
      distinctResults.push({
        pair: `${a.meta.name} vs ${b.meta.name}`,
        sameGenre: a.meta.genre === b.meta.genre,
        verdict,
        unif: score.uniformIoU,
        aniso: score.anisotropicIoU,
        eq: score.equalizedIoU,
        skel: score.skeletonScore,
        res: score.globalAffineResidual,
        seg: score.segmentMatchScore,
      });
    }
  }

  distinctResults.sort((x, y) => y.aniso - x.aniso);
  console.log(
    `\n--- Distinct Font Pairs: ${totalPairs} pairs | False-positive BLOCK=${fpBlock}, REVIEW=${fpReview} ---`
  );
  console.log('Top 10 closest distinct pairs:');
  for (const r of distinctResults.slice(0, 10)) {
    console.log(
      `  ${r.pair.padEnd(36)} ${r.sameGenre ? '[same]' : '[diff]'} ${r.verdict.padEnd(14)} unif=${r.unif.toFixed(3)} aniso=${r.aniso.toFixed(3)} eq=${r.eq.toFixed(3)} skel=${r.skel.toFixed(3)} res=${r.res.toFixed(4)} seg=${r.seg.toFixed(3)}`
    );
  }

  if (escapedCopies.length > 0) {
    console.log(`\nCopies not blocked (${escapedCopies.length}):`);
    for (const e of escapedCopies.slice(0, 15)) {
      console.log(
        `  ${e.font.padEnd(18)} ${e.attack.padEnd(36)} -> ${e.verdict.padEnd(10)} unif=${e.unif?.toFixed(3)} aniso=${e.aniso?.toFixed(3)} eq=${e.eq?.toFixed(3)} skel=${e.skel?.toFixed(3)} res=${e.res?.toFixed(4)}`
      );
    }
  }

  return { catalog, attackRows, distinctResults, fpBlock, fpReview, escapedCopies };
}

console.log('Building 12 calibration + 12 evaluation OFL font signatures...');
const tBuild0 = performance.now();
const calibEntries = CALIBRATION_FONTS.map(buildFontEntry);
const evalEntries = EVALUATION_FONTS.map(buildFontEntry);
const tBuild1 = performance.now();
console.log(`Built 24 signatures in ${(tBuild1 - tBuild0).toFixed(0)} ms.`);

const allEntries = [...calibEntries, ...evalEntries];
const fullCatalog = new JsonReferenceCatalog(allEntries.map((e) => e.sig));
const catalogJson = JSON.stringify(fullCatalog.toJSON());
const bytesPerFont = Math.round(Buffer.byteLength(catalogJson, 'utf8') / allEntries.length);
console.log(
  `\nCatalog JSON footprint: ${Buffer.byteLength(catalogJson, 'utf8')} bytes for ${allEntries.length} fonts = ${bytesPerFont} bytes/font (~${((bytesPerFont * 2000) / 1048576).toFixed(2)} MB for 2,000 fonts)`
);

// Measure query latency across 24 fonts, extrapolate to 2,000 fonts
const aldaba = createAldabaDisplayProject();
const { project: gotera } = createExpressiveDripProject();

// Warmup + timed run against 24-font catalog
const aldabaRes = checkFontSimilarity(aldaba, fullCatalog);
const goteraRes = checkFontSimilarity(gotera, fullCatalog);

const runs = 5;
const tQ0 = performance.now();
for (let r = 0; r < runs; r++) {
  for (const e of evalEntries) {
    checkSignatureAgainstCatalog(e.sig, fullCatalog);
  }
}
const tQ1 = performance.now();
const avgQuery24Ms = (tQ1 - tQ0) / (runs * evalEntries.length);
console.log(
  `Query benchmark (24-font catalog): ${avgQuery24Ms.toFixed(2)} ms/query -> est. 2,000-font query = ${((avgQuery24Ms / 24) * 2000).toFixed(0)} ms`
);

console.log(
  `\nAldaba Display vs 24 OFL fonts: status=${aldabaRes.report.status} | ${aldabaRes.report.summary}`,
  aldabaRes.report.topMatch
    ? `(top=${aldabaRes.report.topMatch.fontName} unif=${aldabaRes.report.topMatch.uniformIoU} aniso=${aldabaRes.report.topMatch.anisotropicIoU} skel=${aldabaRes.report.topMatch.skeletonScore} res=${aldabaRes.report.topMatch.globalAffineResidual})`
    : ''
);
console.log(
  `Gotera Display vs 24 OFL fonts: status=${goteraRes.report.status} | ${goteraRes.report.summary}`,
  goteraRes.report.topMatch
    ? `(top=${goteraRes.report.topMatch.fontName} unif=${goteraRes.report.topMatch.uniformIoU} aniso=${goteraRes.report.topMatch.anisotropicIoU} skel=${goteraRes.report.topMatch.skeletonScore} res=${goteraRes.report.topMatch.globalAffineResidual})`
    : ''
);

evaluateSet('CALIBRATION SET', calibEntries, calibEntries);
evaluateSet('HELD-OUT EVALUATION SET (vs full 24-font catalog)', evalEntries, allEntries);
