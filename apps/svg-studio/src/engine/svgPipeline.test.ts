// @vitest-environment node
/**
 * @license
 * Copyright (c) 2026 Xue Studios LLC
 * SPDX-License-Identifier: Apache-2.0
 */
import { test } from 'vitest';
import assert from 'node:assert/strict';
import {
  validateXmlSecurity,
  prefixSvgIds,
  roundSvgPathData,
  translateSvgPathData,
  translateSvgCoordinates,
  countSvgPathNodes,
  optimizeSvgAst,
  runSvgSecurityPipeline,
  validateOimAccessibility,
  buildOimExportPayload,
  buildOimBatchDesignPayload,
  hardenSvgFiltersForSafari,
  sanitizeDefsInnerWithAllowlist,
  detectOimPlayerUnsupported,
  sanitizeSvgForOimPlayer,
} from './svgPipeline';

test('XML Anti-DoS guard blocks DOCTYPE, ENTITY, xml-stylesheet, unknown namespaces, and oversized payloads', () => {
  assert.equal(
    validateXmlSecurity('<!DOCTYPE svg><svg xmlns="http://www.w3.org/2000/svg"></svg>').ok,
    false
  );
  assert.equal(
    validateXmlSecurity('<!ENTITY lol "lol"><svg xmlns="http://www.w3.org/2000/svg"></svg>').ok,
    false
  );
  assert.equal(
    validateXmlSecurity('<?xml-stylesheet href="x.css"?><svg xmlns="http://www.w3.org/2000/svg"></svg>').ok,
    false
  );
  assert.equal(
    validateXmlSecurity('<svg xmlns="http://evil.example/ns"></svg>').ok,
    false
  );
  const big = `<svg xmlns="http://www.w3.org/2000/svg">${'a'.repeat(2048)}</svg>`;
  assert.equal(validateXmlSecurity(big, 1024).ok, false);
  assert.equal(
    validateXmlSecurity('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"></svg>').ok,
    true
  );
});

test('prefixSvgIds rewrites id, url(#id), href="#id", and xlink:href="#id" deterministically', () => {
  const input =
    '<svg xmlns="http://www.w3.org/2000/svg"><defs><linearGradient id="grad1"></linearGradient></defs><rect id="box" fill="url(#grad1)"/><use href="#box" xlink:href="#box"/></svg>';
  const res = prefixSvgIds(input, 'oim-a7f3-');
  assert.equal(res.renamedCount, 2);
  assert.ok(res.xml.includes('id="oim-a7f3-grad1"'));
  assert.ok(res.xml.includes('id="oim-a7f3-box"'));
  assert.ok(res.xml.includes('url(#oim-a7f3-grad1)'));
  assert.ok(res.xml.includes('href="#oim-a7f3-box"'));
  assert.ok(res.xml.includes('xlink:href="#oim-a7f3-box"'));
});

test('roundSvgPathData compacts spaces and rounds path coordinates to 1-2 decimal precision', () => {
  const rounded2 = roundSvgPathData('M 10.12345 20.9876 L 30.0001 -5.4321 Z', 2);
  assert.equal(rounded2, 'M10.12 20.99L30-5.43Z');
  const rounded1 = roundSvgPathData('M 10.16 20.94 Q 15.55 25.44 30.01 -0.001 Z', 1);
  assert.equal(rounded1, 'M10.2 20.9Q15.6 25.4 30 0Z');
});

test('translateSvgPathData and translateSvgCoordinates normalize negative viewBox origin to 0 0', () => {
  const shiftedD = translateSvgPathData('M-10 20Q0 10 15 25L20 30Z', 10, -10, 1);
  assert.equal(shiftedD, 'M0 10Q10 0 25 15L30 20Z');

  const negSvg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="-12 -8 100 50"><path d="M-10 -5 L40 20 Z"/></svg>`;
  const normalized = translateSvgCoordinates(negSvg, 12, 8, 100, 50, 1);
  assert.ok(normalized.includes('viewBox="0 0 100 50"'));
  assert.ok(normalized.includes('d="M2 3L52 28Z"'));
});

test('countSvgPathNodes counts real SVG path command nodes and Bezier curves (not DOM element tags)', () => {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100">
    <defs><path id="p1" d="M10 10 L50 10 Q70 10 70 30 C70 50 50 70 30 70 Z"/></defs>
    <use href="#p1" fill="none" stroke="#E8FF00" stroke-width="2"/>
    <use href="#p1" fill="#111"/>
  </svg>`;
  const stats = countSvgPathNodes(svg);
  assert.equal(stats.pathNodeCount, 5);
  assert.equal(stats.bezierCurveCount, 2);
  assert.equal(stats.visibleStrokeCount, 1);
});

test('runSvgSecurityPipeline neutralizes XSS scripts, event handlers, external hrefs, detects <text> and non-zero viewBox origin', async () => {
  const hostile = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="-5 10 200 80" onload="alert(1)"><script>alert(2)</script><a href="https://evil.com"><path d="M0 0 L10.555 20.444"/></a><text x="10" y="30">Forbidden</text></svg>`;
  const res = await runSvgSecurityPipeline(hostile);
  assert.equal(res.ok, true);
  assert.equal(res.optimizedXml.includes('<script'), false);
  assert.equal(res.optimizedXml.includes('onload'), false);
  assert.equal(res.optimizedXml.includes('https://evil.com'), false);
  assert.equal(res.audit.hasTextTags, true);
  assert.equal(res.audit.status, 'red');
  assert.ok(res.audit.issues.some((i) => i.id === 'oim-viewbox-origin'));
  assert.ok(res.neutralized.length >= 2);
});

test('optimizeSvgAst strips comments, metadata, default/editor attrs, deduplicates long repeated paths, and compacts precision', () => {
  const longD = 'M10.123 20.456L30.789 40.123Q50.456 60.789 70.123 80.456L90.789 10.123L110.456 20.789Q130.123 30.456 150.789 40.123Z';
  const messy = `<svg xmlns="http://www.w3.org/2000/svg" version="1.1" width="100" height="100" inkscape:version="1.3"><!-- comment --><metadata>info</metadata><defs><linearGradient id="unused"><stop offset="0%" stop-opacity="1"/></linearGradient></defs><g></g><path data-name="layer1" fill-opacity="1" stroke-miterlimit="4" d="${longD}"/><path fill-opacity="1" stroke-miterlimit="4" d="${longD}"/></svg>`;
  const { optimizedXml } = optimizeSvgAst(messy, {
    decimalPrecision: 1,
    responsiveViewBox: true,
  });
  assert.equal(optimizedXml.includes('comment'), false);
  assert.equal(optimizedXml.includes('<metadata'), false);
  assert.equal(optimizedXml.includes('inkscape:version'), false);
  assert.equal(optimizedXml.includes('version="1.1"'), false);
  assert.equal(optimizedXml.includes('fill-opacity="1"'), false);
  assert.equal(optimizedXml.includes('stroke-miterlimit="4"'), false);
  assert.equal(optimizedXml.includes('unused'), false);
  assert.equal(optimizedXml.includes('<g></g>'), false);
  assert.equal(optimizedXml.includes('width="100"'), false);
  assert.ok(optimizedXml.includes('viewBox="0 0 100 100"'));
  assert.ok(optimizedXml.includes('<use'));
  assert.ok(optimizedXml.length < messy.length * 0.75);
});

test('Safari filter hardening works cleanly', () => {
  const rawFilter = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><defs><filter id="f1"><feTurbulence numOctaves="6"/></filter></defs><rect filter="url(#f1)" fill="url(#g1)"/></svg>`;
  const hardened = hardenSvgFiltersForSafari(rawFilter);
  assert.ok(hardened.includes('color-interpolation-filters="sRGB"'));
  assert.ok(hardened.includes('numOctaves="3"'));
  assert.ok(hardened.includes('width="120%"'));

});

test('OIM accessibility validation and strict Outline vs Own-Style oim_batch_design builder enforce contract', () => {
  const fail = validateOimAccessibility({ es: '' }, ['es', 'en'], false);
  assert.equal(fail.valid, false);
  assert.equal(fail.errors.length, 2);

  // Only active languages are validated (inactive fr/pt/it must NOT fail validation)
  const activeOnlyOk = validateOimAccessibility({ es: 'Título válido' }, ['es'], false);
  assert.equal(activeOnlyOk.valid, true);

  const tooLong = validateOimAccessibility({ es: 'x'.repeat(301) }, ['es'], false);
  assert.equal(tooLong.valid, false);

  const decorativeOk = validateOimAccessibility({}, ['es', 'en'], true);
  assert.equal(decorativeOk.valid, true);

  const baseMeta = {
    id: 'hero-title',
    projectId: 'proj-1234',
    isOutline: false,
    x: 100,
    y: 100,
    width: 600,
    height: 220,
    fillColor: 'transparent',
    strokeColor: '#e8ff00',
    strokeWidth: 2,
    fillColorRole: 'accent' as const,
    strokeColorRole: 'outline' as const,
    trimStart: 0,
    trimEnd: 100,
    trimDuration: 1.2,
    decorative: false,
    alt: { es: 'Título principal', en: 'Main title', fr: 'Unused french' },
  };

  // Own-style (isOutline: false) MUST omit fillColor, strokeColor, strokeWidth, strokeColorRole, trim*
  const ownStyleBatch = buildOimBatchDesignPayload(
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 50"></svg>',
    baseMeta,
    {
      es: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 50"></svg>',
      en: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 110 50"></svg>',
    },
    'es',
    ['es', 'en']
  );
  assert.equal(ownStyleBatch.project_id, 'proj-1234');
  assert.equal(ownStyleBatch.creates.length, 1);
  const ownShape = ownStyleBatch.creates[0];
  assert.equal(ownShape.type, 'svg');
  assert.equal(ownShape.fillColor, undefined);
  assert.equal(ownShape.strokeColor, undefined);
  assert.equal(ownShape.strokeWidth, undefined);
  assert.equal(ownShape.strokeColorRole, undefined);
  assert.equal(ownShape.trimDuration, undefined);
  assert.deepEqual(ownShape.mediaPropioPorIdioma, { en: true });
  assert.deepEqual(ownShape.alt, { es: 'Título principal', en: 'Main title' });

  // Outline icon (isOutline: true) MUST include fillColor: 'transparent', strokeColor, strokeWidth, strokeColorRole, trim*
  const outlinePayload = buildOimExportPayload(
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"></svg>',
    { ...baseMeta, isOutline: true },
    {},
    'es',
    ['es']
  );
  assert.equal(outlinePayload.fillColor, 'transparent');
  assert.equal(outlinePayload.strokeColor, '#e8ff00');
  assert.equal(outlinePayload.strokeWidth, 2);
  assert.equal(outlinePayload.strokeColorRole, 'outline');
  assert.equal(outlinePayload.trimDuration, 1.2);
});

test('Hostile XSS payload (moved from UI) strips script, style, foreignObject, image, on*, style attr, and external URLs while keeping safe vector shapes', async () => {
  const hostile = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 320 120"><style>.x { fill: url(https://evil.example/a.svg); }</style><script>alert("xss")</script><foreignObject width="100" height="50"><div>injected</div></foreignObject><image href="https://evil.example/tracker.png" width="20" height="20"/><rect id="safe-bg" x="16" y="16" width="288" height="88" rx="14" fill="#131722" stroke="#E8FF00" stroke-width="2" style="fill:red" onclick="stealCookies()"/><path id="safe-curve" d="M 48 64 Q 160 18 272 64" fill="none" stroke="#38BDF8" stroke-width="4" filter="url(https://evil.example/f.svg#x)" stroke-linecap="round"/></svg>`;
  const res = await runSvgSecurityPipeline(hostile, { enablePrefixIds: true });
  assert.equal(res.ok, true);
  assert.equal(/<script\b/i.test(res.optimizedXml), false);
  assert.equal(/<style\b/i.test(res.optimizedXml), false);
  assert.equal(/<foreignObject\b/i.test(res.optimizedXml), false);
  assert.equal(/<image\b/i.test(res.optimizedXml), false);
  assert.equal(/\bonclick\s*=/i.test(res.optimizedXml), false);
  assert.equal(/\bstyle\s*=/i.test(res.optimizedXml), false);
  assert.equal(/evil\.example/i.test(res.optimizedXml), false);
  assert.ok(res.optimizedXml.includes('<rect'));
  assert.ok(res.optimizedXml.includes('<path'));
});

test('sanitizeDefsInnerWithAllowlist rebuilds <defs> strictly keeping gradients, <stop>, and simple shapes while blocking untrusted tags and external links', () => {
  const hostileDefs = `
    <linearGradient id="g1" x1="0" y1="0" x2="1" y2="1" style="fill:red" onclick="x()">
      <stop offset="0%" stop-color="#111"/>
      <script>alert(1)</script>
      <stop offset="100%" stop-color="#222" href="https://evil.example/s"/>
    </linearGradient>
    <path id="p1" d="M0 0L10 10Z" fill="url(#g1)" style="stroke:red" xlink:href="javascript:alert(1)"/>
    <filter id="evil-filter"><feTurbulence numOctaves="2"/><feImage href="https://evil.example/x.png"/></filter>
    <style>#p1 { fill: red; }</style>
    <foreignObject><div>nope</div></foreignObject>
    <image href="data:image/png;base64,AAAA"/>
  `;
  const { defsInner, neutralized } = sanitizeDefsInnerWithAllowlist(hostileDefs);
  assert.ok(defsInner.includes('<linearGradient'));
  assert.ok(defsInner.includes('<stop'));
  assert.ok(defsInner.includes('<path'));
  assert.equal(defsInner.includes('<script'), false);
  assert.equal(defsInner.includes('<style'), false);
  assert.equal(defsInner.includes('<foreignObject'), false);
  assert.equal(defsInner.includes('<image'), false);
  assert.equal(defsInner.includes('evil-filter'), false);
  assert.equal(defsInner.includes('feImage'), false);
  assert.equal(defsInner.includes('style='), false);
  assert.equal(defsInner.includes('onclick='), false);
  assert.equal(defsInner.includes('javascript:'), false);
  assert.equal(defsInner.includes('evil.example'), false);
  assert.ok(neutralized.length >= 5);
});

test('Studio procedural textures survive allowlist rebuild and Auditor marks <filter>/<pattern>/<mask>/<clipPath>/stroke-dasharray/mix-blend-mode as unsupported by OIM player', async () => {
  const svgWithEffects = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100">
    <defs>
      <filter id="oim-tex-grain" x="-10%" y="-10%" width="120%" height="120%" color-interpolation-filters="sRGB">
        <feTurbulence type="fractalNoise" baseFrequency="0.6" numOctaves="2" seed="1"/>
        <feImage href="https://evil.example/leak.png"/>
      </filter>
      <pattern id="oim-pat-dots" width="8" height="8" patternUnits="userSpaceOnUse">
        <circle cx="4" cy="4" r="1.5" fill="#111"/>
      </pattern>
    </defs>
    <rect x="0" y="0" width="100" height="100" filter="url(#oim-tex-grain)" fill="url(#oim-pat-dots)" stroke="#111" stroke-dasharray="4 2" mix-blend-mode="multiply" clip-path="url(#c1)" mask="url(#m1)"/>
  </svg>`;
  const res = await runSvgSecurityPipeline(svgWithEffects, { enablePrefixIds: false });
  assert.equal(res.ok, true);
  assert.ok(res.optimizedXml.includes('oim-tex-grain'));
  assert.ok(res.optimizedXml.includes('oim-pat-dots'));
  assert.equal(res.optimizedXml.includes('feImage'), false);
  assert.equal(res.optimizedXml.includes('evil.example'), false);

  const playerIssue = res.audit.issues.find((i) => i.id === 'oim-player-unsupported');
  assert.ok(playerIssue, 'Expected oim-player-unsupported warning in Auditor');
  assert.equal(playerIssue.severity, 'warning');
  assert.ok(playerIssue.detail.includes('<filter>'));
  assert.ok(playerIssue.detail.includes('<pattern>'));
  assert.ok(playerIssue.detail.includes('<mask>'));
  assert.ok(playerIssue.detail.includes('<clipPath>'));
  assert.ok(playerIssue.detail.includes('stroke-dasharray'));
  assert.ok(playerIssue.detail.includes('mix-blend-mode'));
});

test('detectOimPlayerUnsupported catches inline style declarations (e.g. mix-blend-mode from document model) and ignores benign defaults', () => {
  const inlineStyled = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100">
    <rect width="50" height="50" fill="#111" style="mix-blend-mode:multiply;opacity:0.8"/>
    <path d="M0 0L20 20" stroke="#111" style="stroke-dasharray: 4 2; filter: url(#f1); clip-path: url(#c1); mask: url(#m1)"/>
  </svg>`;
  const detected = detectOimPlayerUnsupported(inlineStyled);
  assert.ok(detected.includes('mix-blend-mode'));
  assert.ok(detected.includes('stroke-dasharray'));
  assert.ok(detected.includes('<filter>'));
  assert.ok(detected.includes('<clipPath>'));
  assert.ok(detected.includes('<mask>'));

  const benign = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100" color-interpolation-filters="sRGB">
    <!-- mention <filter> in comment only -->
    <rect width="50" height="50" fill="#111" filter="none" mask="none" clip-path="none" stroke-dasharray="none" style="mix-blend-mode:normal;opacity:0.9"/>
  </svg>`;
  assert.deepEqual(detectOimPlayerUnsupported(benign), []);
});

test('sanitizeSvgForOimPlayer strips unsupported effects and texture overlays while preserving gradients, paths, solid strokes, and safe styles', async () => {
  const source = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100">
    <defs>
      <linearGradient id="keep-grad" x1="0" y1="0" x2="1" y2="1">
        <stop offset="0%" stop-color="#111"/>
        <stop offset="100%" stop-color="#555"/>
      </linearGradient>
      <filter id="oim-tex-grain"><feTurbulence numOctaves="2"/></filter>
      <pattern id="oim-pat-dots" width="8" height="8" patternUnits="userSpaceOnUse"><circle cx="4" cy="4" r="1.5" fill="#111"/></pattern>
      <clipPath id="clip-a"><rect width="40" height="40"/></clipPath>
      <mask id="mask-a"/>
    </defs>
    <g data-oim-filter-wrap="true" filter="url(#oim-tex-grain)">
      <path id="hero" d="M10 10L90 10L90 90Z" fill="url(#keep-grad)" stroke="#222" stroke-width="2" stroke-dasharray="6 3" stroke-dashoffset="2" clip-path="url(#clip-a)" mask="url(#mask-a)" style="mix-blend-mode:multiply;opacity:0.75"/>
      <rect id="pat-rect" x="5" y="5" width="20" height="20" fill="url(#oim-pat-dots)" stroke="#333"/>
    </g>
    <rect data-oim-texture-overlay="true" x="0" y="0" width="100" height="100" fill="url(#oim-pat-dots)" pointer-events="none"/>
  </svg>`;

  const sanitized = sanitizeSvgForOimPlayer(source);
  assert.equal(sanitized.removed.includes('<filter>'), true);
  assert.equal(sanitized.removed.includes('<pattern>'), true);
  assert.equal(sanitized.removed.includes('<clipPath>'), true);
  assert.equal(sanitized.removed.includes('<mask>'), true);
  assert.equal(sanitized.removed.includes('stroke-dasharray'), true);
  assert.equal(sanitized.removed.includes('mix-blend-mode'), true);

  // Must pass detection cleanly after sanitization
  assert.deepEqual(detectOimPlayerUnsupported(sanitized.xml), []);
  assert.equal(sanitized.xml.includes('oim-tex-grain'), false);
  assert.equal(sanitized.xml.includes('oim-pat-dots'), false);
  assert.equal(sanitized.xml.includes('data-oim-texture-overlay'), false);
  assert.equal(sanitized.xml.includes('data-oim-filter-wrap'), false);
  assert.equal(sanitized.xml.includes('stroke-dasharray'), false);
  assert.equal(sanitized.xml.includes('stroke-dashoffset'), false);
  assert.equal(sanitized.xml.includes('mix-blend-mode'), false);
  assert.equal(sanitized.xml.includes('clip-path='), false);
  assert.equal(sanitized.xml.includes('mask='), false);

  // Must preserve gradients, primary shapes, solid strokes, and safe inline style props
  assert.ok(sanitized.xml.includes('<linearGradient id="keep-grad"'));
  assert.ok(sanitized.xml.includes('fill="url(#keep-grad)"'));
  assert.ok(sanitized.xml.includes('id="hero"'));
  assert.ok(sanitized.xml.includes('stroke="#222"'));
  assert.ok(sanitized.xml.includes('opacity:0.75'));
  assert.ok(sanitized.xml.includes('id="pat-rect"'));
  assert.ok(sanitized.xml.includes('fill="none"'));

  // Pipeline audit of sanitized copy must have no oim-player-unsupported warning
  const reAudited = await runSvgSecurityPipeline(sanitized.xml, { enablePrefixIds: false });
  assert.equal(
    reAudited.audit.issues.some((i) => i.id === 'oim-player-unsupported'),
    false
  );
});

test('sanitizeSvgForOimPlayer handles self-closing unsupported defs without dropping following siblings', () => {
  const xml = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><defs><filter id="f"/><clipPath id="c"/></defs><circle id="keep-me" cx="50" cy="50" r="30" fill="#111"/></svg>`;
  const res = sanitizeSvgForOimPlayer(xml);
  assert.deepEqual(detectOimPlayerUnsupported(res.xml), []);
  assert.ok(res.xml.includes('id="keep-me"'));
  assert.equal(res.xml.includes('<defs>'), false);
});

test('compact path data keeps its shape through every step of an import', async () => {
  const compact = 'M10 50a40 40 0 0180 0z';
  const spaced = 'M10 50a40 40 0 0 1 80 0z';
  assert.equal(roundSvgPathData(compact, 1), roundSvgPathData(spaced, 1));
  assert.equal(translateSvgPathData(compact, 5, 5, 1), translateSvgPathData(spaced, 5, 5, 1));
  // Two numbers with no space between them stay two numbers after rounding.
  assert.equal(roundSvgPathData('M1.04.5L9 9', 1), 'M1 0.5L9 9');

  const svg = (d: string) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><path d="${d}"/></svg>`;
  assert.deepEqual(countSvgPathNodes(svg(compact)), countSvgPathNodes(svg(spaced)));
  const imported = await runSvgSecurityPipeline(svg(compact));
  assert.ok(imported.ok);
  assert.match(imported.optimizedXml, /a40 40 0 0 1 80 0/i);
});
