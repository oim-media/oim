/**
 * @license
 * Copyright (c) 2026 Xue Studios LLC
 * SPDX-License-Identifier: Apache-2.0
 */
import { describe, it } from 'vitest';
import assert from 'node:assert/strict';
import {
  SUPPORTED_UI_LOCALES,
  UI_COPY,
  UI_LOCALE_STORAGE_KEY,
  normalizeUiLocale,
  persistUiLocale,
  readStoredUiLocale,
  toggleUiLocale,
} from './uiLocale';
import { CANVAS_PRESETS } from './canvasPresets';

describe('UI locale (strictly ES / EN)', () => {
  it('supports strictly ES and EN with no other interface languages', () => {
    assert.deepEqual([...SUPPORTED_UI_LOCALES], ['es', 'en']);
    assert.equal(normalizeUiLocale('es'), 'es');
    assert.equal(normalizeUiLocale('es-ES'), 'es');
    assert.equal(normalizeUiLocale('en'), 'en');
    assert.equal(normalizeUiLocale('en-US'), 'en');

    // Other languages must fall back to 'es'
    for (const other of ['fr', 'de', 'pt', 'it', 'ja', 'zh', '', null, undefined, 42]) {
      assert.equal(normalizeUiLocale(other), 'es');
    }

    assert.equal(toggleUiLocale('es'), 'en');
    assert.equal(toggleUiLocale('en'), 'es');
  });

  it('persists and reads locale from storage safely', () => {
    const map = new Map<string, string>();
    const storage = {
      getItem: (k: string) => map.get(k) ?? null,
      setItem: (k: string, v: string) => {
        map.set(k, v);
      },
    };
    assert.equal(readStoredUiLocale(storage), 'es');
    persistUiLocale('en', storage);
    assert.equal(map.get(UI_LOCALE_STORAGE_KEY), 'en');
    assert.equal(readStoredUiLocale(storage), 'en');

    const broken = {
      getItem: () => {
        throw new Error('blocked');
      },
      setItem: () => {
        throw new Error('blocked');
      },
    };
    assert.equal(readStoredUiLocale(broken), 'es');
    assert.doesNotThrow(() => persistUiLocale('en', broken));
  });

  it('keeps ES and EN copy keys symmetric and removes redundant OIM labels from generic UI text', () => {
    assert.deepEqual(Object.keys(UI_COPY.es).sort(), Object.keys(UI_COPY.en).sort());

    const genericKeys: (keyof typeof UI_COPY.es)[] = [
      'auditSafe',
      'auditWarn',
      'auditError',
      'auditTitle',
      'responsiveMode',
      'paintSection',
      'cssVarHint',
      'layerIdentity',
      'auditSection',
      'auditZeroIssues',
      'outputTitle',
      'exportTitle',
      'exportParams',
      'exportTabMcp',
      'exportReady',
      'newDocPresets',
      'newDocResponsive',
      'backdropLightPalette',
      'backdropDarkPalette',
      'backdropHighContrast',
    ];
    for (const locale of SUPPORTED_UI_LOCALES) {
      for (const key of genericKeys) {
        assert.doesNotMatch(
          UI_COPY[locale][key],
          /\bOIM\b/i,
          `Unexpected redundant "OIM" in UI_COPY.${locale}.${key}: "${UI_COPY[locale][key]}"`
        );
      }
    }

    for (const preset of CANVAS_PRESETS) {
      assert.doesNotMatch(
        preset.name,
        /\bOIM\b/i,
        `Unexpected redundant "OIM" in canvas preset name: "${preset.name}"`
      );
    }
  });
});
