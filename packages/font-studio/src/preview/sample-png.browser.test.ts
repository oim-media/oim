/**
 * @license
 * Copyright (c) 2026 Xue Studios LLC
 * SPDX-License-Identifier: Apache-2.0
 */

import { chromium } from 'playwright';
import { expect, it } from 'vitest';
import { exportOtf } from '../export/otf.js';
import { createAldabaDisplayProject } from '../samples/aldaba-display.js';
import { renderSamplePng } from './sample-png.js';

it('the PNG sample matches what Chrome paints with the exported font', async () => {
  const project = createAldabaDisplayProject();
  const png = Buffer.from(renderSamplePng(project, 'Ágata & Té 7')).toString('base64');
  const otf = Buffer.from(exportOtf(project).otf).toString('base64');
  const browser = await chromium.launch({ channel: 'chrome', headless: true });
  try {
    const page = await browser.newPage();
    const worst = await page.evaluate(
      async ([pngB64, otfB64]) => {
        const face = new FontFace('Sample', `url(data:font/otf;base64,${otfB64})`);
        document.fonts.add(await face.load());
        const img = new Image();
        img.src = `data:image/png;base64,${pngB64}`;
        await img.decode();
        const pixels = (draw: (c: CanvasRenderingContext2D) => void) => {
          const canvas = document.createElement('canvas');
          canvas.width = img.width;
          canvas.height = 230;
          const c = canvas.getContext('2d')!;
          c.fillStyle = '#fff';
          c.fillRect(0, 0, canvas.width, canvas.height);
          c.fillStyle = '#000';
          draw(c);
          return c.getImageData(0, 0, canvas.width, canvas.height).data;
        };
        const mine = pixels((c) => c.drawImage(img, 0, 0));
        const chrome = pixels((c) => {
          c.font = '150px Sample';
          c.fillText('Ágata & Té 7', 48, 48 + 0.88 * 150);
        });
        let ink = 0;
        let diff = 0;
        for (let i = 0; i < mine.length; i += 4) {
          ink += 255 - chrome[i];
          diff += Math.abs(mine[i] - chrome[i]);
        }
        return { ink, ratio: diff / ink };
      },
      [png, otf] as const
    );
    expect(worst.ink).toBeGreaterThan(1_000_000);
    expect(worst.ratio).toBeLessThan(0.05);
    console.log('difference', worst.ratio);
  } finally {
    await browser.close();
  }
}, 60_000);
