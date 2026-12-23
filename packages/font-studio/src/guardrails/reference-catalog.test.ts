/**
 * @license
 * Copyright (c) 2026 Xue Studios LLC
 * SPDX-License-Identifier: Apache-2.0
 */

import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { createAldabaDisplayProject } from '../samples/aldaba-display.js';
import { createExpressiveDripProject } from '../samples/expressive-drip.js';
import { checkFontSimilarity, checkSignatureAgainstCatalog, JsonReferenceCatalog } from './similarity.js';

describe('the shipped reference catalog', () => {
  const catalog = JsonReferenceCatalog.parseJSON(
    readFileSync(new URL('../../data/reference-catalog.json', import.meta.url), 'utf8')
  );

  it('holds 98 families and lets the sample fonts through', () => {
    expect(catalog.size).toBe(98);
    for (const project of [createAldabaDisplayProject(), createExpressiveDripProject().project]) {
      expect(checkFontSimilarity(project, catalog).report.status).not.toBe('near-identical');
    }
  });

  it('refuses a copy of any family in it', () => {
    const missed = catalog
      .getSignatures()
      .filter((sig) => checkSignatureAgainstCatalog(sig, new JsonReferenceCatalog([sig])).status !== 'near-identical');
    expect(missed.map((s) => s.name)).toEqual([]);
  });
});
