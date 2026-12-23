// @vitest-environment node
/**
 * @license
 * Copyright (c) 2026 Xue Studios LLC
 * SPDX-License-Identifier: Apache-2.0
 */
import { test } from 'vitest';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import opentype from 'opentype.js';
import { getBuiltinFont, registerUploadedFont } from './fontCatalog';
import {
  DEFAULT_LETTERING_CONFIG,
  letteringText,
  generateVectorLetteringSvg,
  generateAllLanguagesLettering,
} from './letteringGenerator';
import { DEFAULT_ICON_CONFIG, generateParametricIconSvg } from './iconGenerator';
import { DEFAULT_TEXTURE_CONFIG, injectTextureIntoSvg } from './textureGenerator';
import { parseViewBox, runSvgSecurityPipeline } from './svgPipeline';

function loadBundledAsapFont(): opentype.Font {
  const fontPath = path.resolve(
    process.cwd(),
    'node_modules/@fontsource/asap/files/asap-latin-700-normal.woff'
  );
  const buf = fs.readFileSync(fontPath);
  const ab = buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength);
  return opentype.parse(ab);
}

test('Real bundled WOFF font via opentype.js produces Bezier curves (Q), normalized 0 0 viewBox, deduplicated <use> layers, and compact XML with real AST savings', async () => {
  const asapFont = loadBundledAsapFont();
  const rawSvg = generateVectorLetteringSvg('FORJA OIM', asapFont, {
    ...DEFAULT_LETTERING_CONFIG,
    extrudeDepth: 4,
    strokeWidth: 2,
  });

  // Zero <text> / <tspan>
  assert.equal(/<text\b/i.test(rawSvg), false);
  assert.equal(/<tspan\b/i.test(rawSvg), false);

  // Path is defined ONCE in <defs> and reused via <use> (not pasted 6 times)
  const pathTagMatches = rawSvg.match(/<path\b/gi) ?? [];
  const useTagMatches = rawSvg.match(/<use\b/gi) ?? [];
  assert.equal(pathTagMatches.length, 1);
  assert.ok(useTagMatches.length >= 6);

  // ViewBox starts strictly at 0 0
  const vb = parseViewBox(rawSvg);
  assert.ok(vb);
  assert.equal(vb.x, 0);
  assert.equal(vb.y, 0);
  assert.ok(vb.width > 100 && vb.height > 40);

  // Run 4-stage pipeline with default precision (1 decimal)
  const pipe = await runSvgSecurityPipeline(rawSvg);
  assert.equal(pipe.ok, true);
  assert.equal(pipe.audit.status, 'green');
  assert.equal(pipe.audit.hasTextTags, false);

  // Real Bezier curves (Q/C) and real path command nodes (not DOM tag count ~13)
  assert.ok(pipe.audit.bezierCurveCount > 50, `Expected >50 Bezier curves, got ${pipe.audit.bezierCurveCount}`);
  assert.ok(pipe.audit.nodeCount > 100, `Expected >100 path command nodes, got ${pipe.audit.nodeCount}`);

  // Compact XML well below 8 KB (was ~12.6 KB before fix) and positive AST byte savings (>10%)
  assert.ok(
    pipe.audit.metrics.optimizedBytes < 7000,
    `Expected optimizedBytes < 7000 B, got ${pipe.audit.metrics.optimizedBytes}`
  );
  assert.ok(
    pipe.audit.metrics.savedPercent >= 10,
    `Expected savedPercent >= 10%, got ${pipe.audit.metrics.savedPercent}%`
  );
});

test('registerUploadedFont parses real .woff buffer with Bezier curves and rejects .woff2 clearly', () => {
  const fontPath = path.resolve(
    process.cwd(),
    'node_modules/@fontsource/syne/files/syne-latin-800-normal.woff'
  );
  const buf = fs.readFileSync(fontPath);
  const ab = buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength);
  const uploaded = registerUploadedFont('syne-latin-800-normal.woff', ab);
  assert.equal(uploaded.hasBezierCurves, true);
  assert.equal(uploaded.entry.source, 'uploaded');

  assert.throws(() => registerUploadedFont('font.woff2', new ArrayBuffer(16)), /WOFF2/i);
});

test('Vector lettering generates pure <path> SVG with ZERO <text> tags and 0 0 viewBoxes across languages', async () => {
  const font = loadBundledAsapFont();
  const all = generateAllLanguagesLettering(font, {
    ...DEFAULT_LETTERING_CONFIG,
    enabledLangs: ['es', 'en', 'de'],
    textsByLang: { ...DEFAULT_LETTERING_CONFIG.textsByLang, es: 'TALLER', en: 'WORKSHOP', de: 'SCHMIEDEWERK' },
    curveMode: 'arc',
    extrudeDepth: 3,
  });

  assert.ok(all.es && all.en && all.de);
  for (const lang of ['es', 'en', 'de'] as const) {
    const svg = all[lang]!;
    assert.equal(/<text\b/i.test(svg), false);
    assert.equal(/<tspan\b/i.test(svg), false);
    assert.ok(svg.includes('<path'));
    const vb = parseViewBox(svg);
    assert.ok(vb && vb.x === 0 && vb.y === 0);
    const pipe = await runSvgSecurityPipeline(svg);
    assert.equal(pipe.ok, true);
    assert.equal(pipe.audit.hasTextTags, false);
    assert.equal(pipe.audit.status, 'green');
  }

  // German text is longer than Spanish, so its viewBox width should differ individually
  const vbEs = parseViewBox(all.es!);
  const vbDe = parseViewBox(all.de!);
  assert.ok(vbEs && vbDe && vbDe.width > vbEs.width);
});

test('Icon Forge strictly enforces fill="none" in Outline mode and permits fills in Solid mode', () => {
  const outlineSvg = generateParametricIconSvg({
    ...DEFAULT_ICON_CONFIG,
    presetId: 'oim-prism',
    renderMode: 'outline',
    strokeWidth: 4, // should be clamped to 2.5 in outline mode
  });
  assert.ok(outlineSvg.includes('fill="none"'));
  assert.ok(outlineSvg.includes('stroke-width="2.5"'));
  assert.ok(outlineSvg.includes('stroke-linecap="round"'));
  assert.ok(outlineSvg.includes('stroke-linejoin="round"'));

  const solidSvg = generateParametricIconSvg({
    ...DEFAULT_ICON_CONFIG,
    presetId: 'oim-prism',
    renderMode: 'solid',
    fillColor: '#1E293B',
  });
  assert.ok(solidSvg.includes('fill="#1E293B"'));
});

test('Procedural textures inject Safari-safe sRGB filters with clamped octaves and explicit bounds', async () => {
  const font = getBuiltinFont('oim-display-sans');
  const base = generateVectorLetteringSvg('OIM', font, DEFAULT_LETTERING_CONFIG);
  const textured = injectTextureIntoSvg(base, {
    ...DEFAULT_TEXTURE_CONFIG,
    preset: 'watercolor_ink',
    octaves: 9, // must clamp to 3
    intensity: 0.6,
  });

  assert.ok(textured.includes('color-interpolation-filters="sRGB"'));
  assert.ok(textured.includes('numOctaves="3"'));
  assert.ok(textured.includes('x="-10%" y="-10%" width="120%" height="120%"'));

  const pipe = await runSvgSecurityPipeline(textured);
  assert.equal(pipe.ok, true);
  assert.equal(pipe.audit.gpuCost.maxOctaves, 3);
  assert.equal(pipe.audit.issues.some((i) => i.severity === 'error'), false);
});

test('lettering starts with no text and never invents one', () => {
  const font = loadBundledAsapFont();
  assert.equal(letteringText(DEFAULT_LETTERING_CONFIG, 'es'), '');
  assert.deepEqual(generateAllLanguagesLettering(font, DEFAULT_LETTERING_CONFIG), {});

  const config = {
    ...DEFAULT_LETTERING_CONFIG,
    enabledLangs: ['es' as const, 'en' as const],
    textsByLang: { ...DEFAULT_LETTERING_CONFIG.textsByLang, es: 'Hola', en: '  ' },
  };
  assert.equal(letteringText(config, 'en'), 'Hola');
  assert.deepEqual(Object.keys(generateAllLanguagesLettering(font, config)), ['es', 'en']);
});
