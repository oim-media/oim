/**
 * @license
 * Copyright (c) 2026 Xue Studios LLC
 * SPDX-License-Identifier: Apache-2.0
 */
import { describe, it } from 'vitest';
import assert from 'node:assert/strict';
import {
  buildOimSvgCommitMessage,
  isAllowedPostMessageOrigin,
  parseOimSvgLoadMessage,
  resolveTrustedHostOrigin,
} from './externalBridge';

const DEFAULT_ALLOWED = ['https://studio.oim.media'];
const SAME_ORIGIN = 'https://svg.oim.media';

describe('isAllowedPostMessageOrigin', () => {
  it('rejects wildcard, null, empty, untrusted, and prefix-spoofed origins', () => {
    assert.equal(isAllowedPostMessageOrigin('*', DEFAULT_ALLOWED, SAME_ORIGIN), false);
    assert.equal(isAllowedPostMessageOrigin('null', DEFAULT_ALLOWED, SAME_ORIGIN), false);
    assert.equal(isAllowedPostMessageOrigin('', DEFAULT_ALLOWED, SAME_ORIGIN), false);
    assert.equal(
      isAllowedPostMessageOrigin('https://evil.example', DEFAULT_ALLOWED, SAME_ORIGIN),
      false
    );
    assert.equal(
      isAllowedPostMessageOrigin(
        'https://studio.oim.media.evil.example',
        DEFAULT_ALLOWED,
        SAME_ORIGIN
      ),
      false
    );
    assert.equal(isAllowedPostMessageOrigin('https://studio.oim.media', ['*'], SAME_ORIGIN), false);
  });

  it('accepts exact allowlisted origins and same-origin', () => {
    assert.equal(
      isAllowedPostMessageOrigin('https://studio.oim.media', DEFAULT_ALLOWED, SAME_ORIGIN),
      true
    );
    assert.equal(isAllowedPostMessageOrigin(SAME_ORIGIN, DEFAULT_ALLOWED, SAME_ORIGIN), true);
  });
});

describe('resolveTrustedHostOrigin', () => {
  it('never returns wildcard and rejects prefix-spoofed or malformed referrers', () => {
    assert.equal(
      resolveTrustedHostOrigin({
        referrer: 'https://studio.oim.media.evil.example/editor',
        allowedOrigins: DEFAULT_ALLOWED,
        sameOrigin: SAME_ORIGIN,
      }),
      null
    );
    assert.equal(
      resolveTrustedHostOrigin({
        referrer: 'not-a-valid-url',
        allowedOrigins: DEFAULT_ALLOWED,
        sameOrigin: SAME_ORIGIN,
      }),
      null
    );
    assert.equal(
      resolveTrustedHostOrigin({
        loadedOrigin: null,
        referrer: '',
        allowedOrigins: DEFAULT_ALLOWED,
        sameOrigin: SAME_ORIGIN,
      }),
      null
    );
    assert.equal(
      resolveTrustedHostOrigin({
        loadedOrigin: '*',
        referrer: 'https://unknown.example/',
        allowedOrigins: ['*'],
        sameOrigin: SAME_ORIGIN,
      }),
      null
    );
  });

  it('prefers verified loadedOrigin and falls back to exact referrer origin', () => {
    assert.equal(
      resolveTrustedHostOrigin({
        loadedOrigin: 'https://studio.oim.media',
        referrer: 'https://other.example/',
        allowedOrigins: DEFAULT_ALLOWED,
        sameOrigin: SAME_ORIGIN,
      }),
      'https://studio.oim.media'
    );
    assert.equal(
      resolveTrustedHostOrigin({
        loadedOrigin: 'https://evil.example',
        referrer: 'https://studio.oim.media/project/123',
        allowedOrigins: DEFAULT_ALLOWED,
        sameOrigin: SAME_ORIGIN,
      }),
      'https://studio.oim.media'
    );
  });
});

describe('parseOimSvgLoadMessage', () => {
  it('validates type and non-empty svg, trims layerId, and filters unknown languages', () => {
    assert.equal(parseOimSvgLoadMessage(null), null);
    assert.equal(parseOimSvgLoadMessage({ type: 'OTHER', svg: '<svg/>' }), null);
    assert.equal(parseOimSvgLoadMessage({ type: 'OIM_SVG_LOAD', svg: '   ' }), null);

    const parsed = parseOimSvgLoadMessage({
      type: 'OIM_SVG_LOAD',
      layerId: '  layer-oim-42  ',
      svg: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 50"><rect width="100" height="50"/></svg>',
      svgByLang: {
        es: '<svg><rect/></svg>',
        en: '<svg><circle/></svg>',
        xx: '<svg/>',
      },
      alt: {
        es: 'Insignia',
        invalid: 'Ignorar',
      },
      isOutline: true,
      decorative: false,
    });

    assert.ok(parsed);
    assert.equal(parsed.type, 'OIM_SVG_LOAD');
    assert.equal(parsed.layerId, 'layer-oim-42');
    assert.equal(parsed.isOutline, true);
    assert.equal(parsed.decorative, false);
    assert.deepEqual(Object.keys(parsed.svgByLang ?? {}), ['es', 'en']);
    assert.deepEqual(parsed.alt, { es: 'Insignia' });
  });
});

describe('buildOimSvgCommitMessage', () => {
  const richSvg =
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 80">' +
    '<defs>' +
    '<linearGradient id="g1"><stop offset="0%" stop-color="#111"/><stop offset="100%" stop-color="#555"/></linearGradient>' +
    '<filter id="f1"><feGaussianBlur stdDeviation="2"/></filter>' +
    '<pattern id="p1" width="4" height="4"><circle cx="2" cy="2" r="1"/></pattern>' +
    '<mask id="m1"><rect width="10" height="10" fill="#fff"/></mask>' +
    '<clipPath id="c1"><rect width="20" height="20"/></clipPath>' +
    '</defs>' +
    '<rect x="10" y="10" width="100" height="60" fill="url(#g1)" stroke="#111" stroke-width="2" stroke-dasharray="6 3" filter="url(#f1)" mask="url(#m1)" clip-path="url(#c1)" style="mix-blend-mode:multiply"/>' +
    '</svg>';

  it('round-trips layerId and emits a player-compatible SVG copy by default', () => {
    const commit = buildOimSvgCommitMessage({
      layerId: 'layer-oim-42',
      svg: richSvg,
      svgByLang: {
        es: richSvg,
        en: richSvg,
      },
      viewBox: { width: 120.4, height: 79.8 },
      isOutline: false,
      bytesRaw: 512,
      bytesDeflateB64: 256,
      alt: { es: 'Rectángulo degradado', en: 'Gradient rectangle' },
      decorative: false,
    });

    assert.equal(commit.type, 'OIM_SVG_COMMIT');
    assert.equal(commit.layerId, 'layer-oim-42');
    assert.deepEqual(commit.viewBox, { width: 120, height: 80 });
    assert.equal(commit.meta.hasFilters, false);
    assert.ok(commit.meta.playerUnsupportedRemoved && commit.meta.playerUnsupportedRemoved.length > 0);
    assert.deepEqual(commit.meta.alt, { es: 'Rectángulo degradado', en: 'Gradient rectangle' });

    for (const xml of [commit.svg, commit.svgByLang?.es ?? '', commit.svgByLang?.en ?? '']) {
      assert.doesNotMatch(xml, /<filter\b/i);
      assert.doesNotMatch(xml, /<pattern\b/i);
      assert.doesNotMatch(xml, /<mask\b/i);
      assert.doesNotMatch(xml, /<clipPath\b/i);
      assert.doesNotMatch(xml, /stroke-dasharray\s*=/i);
      assert.doesNotMatch(xml, /mix-blend-mode/i);
      assert.match(xml, /<linearGradient\b/i);
      assert.match(xml, /<rect\b/i);
    }
  });

  it('omits alt when decorative is true and keeps effects only when playerCompatible is explicitly false', () => {
    const commit = buildOimSvgCommitMessage({
      layerId: 'layer-raw',
      svg: richSvg,
      viewBox: { width: 120, height: 80 },
      isOutline: true,
      bytesRaw: 512,
      bytesDeflateB64: 256,
      alt: { es: 'No debería incluirse' },
      decorative: true,
      playerCompatible: false,
    });

    assert.equal(commit.layerId, 'layer-raw');
    assert.equal(commit.meta.alt, undefined);
    assert.equal(commit.meta.hasFilters, true);
    assert.equal(commit.meta.playerUnsupportedRemoved, undefined);
    assert.match(commit.svg, /stroke-dasharray\s*=/i);
  });
});
