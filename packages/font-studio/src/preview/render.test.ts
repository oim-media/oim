/**
 * @license
 * Copyright (c) 2026 Xue Studios LLC
 * SPDX-License-Identifier: Apache-2.0
 */

import { describe, expect, it } from 'vitest';
import { createFontProject } from '../geometry/alphabet.js';
import { renderPreview, renderSpecimenSheet } from './render.js';

describe('SVG preview and specimen sheet', () => {
  it('renders vector SVG without external fonts, network URLs, or <text> elements', () => {
    const project = createFontProject({
      familyName: 'Preview Test',
      charset: 'spanish',
      author: 'Xue Studios LLC',
    });

    const svg = renderPreview(project, 'Hamburgefonstiv\n¿Pingüino?', 64, { showMetrics: true });
    expect(svg).toContain('<svg ');
    expect(svg).toContain('<path ');
    expect(svg).not.toContain('<text');
    expect(svg).not.toContain('@font-face');
    expect(svg).not.toContain('url(');
    expect(svg).not.toContain('href=');
  });

  it('applies kerning in renderPreview so AV is narrower with kerning enabled than disabled', () => {
    const project = createFontProject({
      familyName: 'Kern Preview',
      charset: 'basic',
      author: 'Xue Studios LLC',
    });

    const svgKernOn = renderPreview(project, 'AVAVAV', 100, { kerning: true });
    const svgKernOff = renderPreview(project, 'AVAVAV', 100, { kerning: false });

    const wOn = Number(/width="(\d+)"/.exec(svgKernOn)![1]);
    const wOff = Number(/width="(\d+)"/.exec(svgKernOff)![1]);
    expect(wOn).toBeLessThan(wOff);
  });

  it('generates a complete Spanish specimen sheet SVG', () => {
    const project = createFontProject({
      familyName: 'Specimen Test',
      charset: 'spanish',
      author: 'Xue Studios LLC',
    });

    const sheet = renderSpecimenSheet(project);
    expect(sheet).toContain('<svg ');
    expect(sheet).toContain('viewBox="0 0 1280 ');
    expect(sheet).not.toContain('<text');
    expect((sheet.match(/<path /g) ?? []).length).toBeGreaterThanOrEqual(8);
  });
});
