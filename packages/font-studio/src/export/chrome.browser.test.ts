/**
 * @license
 * Copyright (c) 2026 Xue Studios LLC
 * SPDX-License-Identifier: Apache-2.0
 */

import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';
import { describe, expect, it } from 'vitest';
import { createAldabaDisplayProject } from '../samples/aldaba-display.js';
import { createExpressiveDripProject } from '../samples/expressive-drip.js';
import { exportFontBundle } from './bundle.js';
import { exportOtf } from './otf.js';
import { encodeWoff2 } from '../woff2.js';
import {
  SPECIMEN_HAMBURGEFONSTIV,
  SPECIMEN_KERNING_PAIRS,
  SPECIMEN_PANGRAM_ES,
  renderSpecimenSheet,
} from '../preview/render.js';
import { validateFont } from '../validate/validator.js';

const UPDATE_SAMPLES = process.env.FONT_STUDIO_UPDATE_SAMPLES === '1';

function getOutputDir(): string {
  const rel = UPDATE_SAMPLES ? '../../samples' : '../../.out/browser';
  const dir = fileURLToPath(new URL(rel, import.meta.url));
  mkdirSync(dir, { recursive: true });
  return dir;
}

describe('Chromium @font-face rendering and kerning verification', () => {
  it('loads exported OTF, WOFF, and WOFF2 in Chrome without decode errors, applies GPOS kerning, and captures large + 24px specimens', async () => {
    const project = createAldabaDisplayProject();
    const validation = validateFont(project);
    expect(validation.errors).toEqual([]);
    expect(validation.warnings).toEqual([]);

    const bundle = await exportFontBundle(project, {
      woff2Encoder: encodeWoff2,
      similarity: {
        status: 'no-match',
        catalogSize: 24,
        summary: 'No match in checked catalog (24 fonts).',
        topMatch: {
          fontName: 'Libre Franklin',
          comparableGlyphs: 30,
          uniformIoU: 0.762,
          anisotropicIoU: 0.7363,
          skeletonScore: 0.4449,
          structuralScore: 0.7794,
        },
      },
    });
    const { otf, woff, woff2 } = bundle;
    const specimenSvg = renderSpecimenSheet(project);

    const outDir = getOutputDir();
    writeFileSync(
      join(outDir, 'aldaba-display.project.json'),
      JSON.stringify(project, null, 2) + '\n',
      'utf8'
    );
    writeFileSync(join(outDir, 'aldaba-display.otf'), otf);
    writeFileSync(join(outDir, 'aldaba-display.woff'), woff);
    writeFileSync(join(outDir, 'aldaba-display.woff2'), woff2!);
    writeFileSync(join(outDir, 'OFL.txt'), bundle.oflText!, 'utf8');
    writeFileSync(join(outDir, 'provenance.json'), bundle.provenanceJson, 'utf8');
    writeFileSync(join(outDir, 'aldaba-display-specimen.svg'), specimenSvg, 'utf8');

    const base64Otf = Buffer.from(otf).toString('base64');
    const base64Woff = Buffer.from(woff).toString('base64');
    const base64Woff2 = Buffer.from(woff2!).toString('base64');
    const html = `<!doctype html>
<html lang="es">
<head>
  <meta charset="utf-8" />
  <style>
    @font-face {
      font-family: "Aldaba Display";
      src: url("data:font/otf;base64,${base64Otf}") format("opentype");
      font-weight: 400;
      font-style: normal;
    }
    @font-face {
      font-family: "Aldaba WOFF";
      src: url("data:font/woff;base64,${base64Woff}") format("woff");
      font-weight: 400;
      font-style: normal;
    }
    @font-face {
      font-family: "Aldaba WOFF2";
      src: url("data:font/woff2;base64,${base64Woff2}") format("woff2");
      font-weight: 400;
      font-style: normal;
    }
    * { box-sizing: border-box; }
    body {
      margin: 0;
      padding: 36px 44px;
      background: #faf9f5;
      color: #141413;
      font-family: "Aldaba Display", serif;
      -webkit-font-smoothing: antialiased;
    }
    .meta {
      font-family: ui-monospace, Consolas, monospace;
      font-size: 12px;
      color: #6b6a64;
      margin: 0 0 8px 0;
      letter-spacing: 0.04em;
      text-transform: uppercase;
    }
    section { margin-bottom: 28px; }
    .hero { font-size: 92px; line-height: 1.08; margin: 0 0 8px 0; }
    .hamb { font-size: 84px; line-height: 1.12; margin: 0 0 12px 0; }
    .inspect { font-size: 76px; line-height: 1.18; margin: 0 0 10px 0; }
    .alpha { font-size: 46px; line-height: 1.25; margin: 0 0 8px 0; }
    .kern-row { font-size: 56px; line-height: 1.22; margin: 0 0 6px 0; }
    .kern-on { font-kerning: normal; font-feature-settings: "kern" 1; }
    .kern-off { font-kerning: none; font-feature-settings: "kern" 0; }
    .measure { display: inline-block; white-space: pre; font-size: 80px; }
    .small24 {
      background: #ffffff;
      border: 1px solid #e4e1d8;
      padding: 24px 28px;
      border-radius: 6px;
    }
    .size24 { font-size: 24px; line-height: 1.48; margin: 0 0 10px 0; }
  </style>
</head>
<body>
  <div id="large-specimen">
    <section>
      <div class="meta">Aldaba Display — OTF CFF + GPOS Kerning (Chromium @font-face)</div>
      <div class="hero">Aldaba Display</div>
      <div class="hamb kern-on">${SPECIMEN_HAMBURGEFONSTIV}</div>
    </section>

    <section>
      <div class="meta">Joins, crossings, S/2/5 diagonals, and Spanish diacritics</div>
      <div class="inspect kern-on">n h m r a e g s &nbsp; x k &nbsp; S s 2 5</div>
      <div class="inspect kern-on">áéíóúüñ ÁÉÍÓÚÜÑ ¿¡«»€ºª</div>
    </section>

    <section>
      <div class="meta">Full Spanish alphabet &amp; figures</div>
      <div class="alpha kern-on">ABCDEFGHIJKLMNOPQRSTUVWXYZ ÁÉÍÓÚÜÑ</div>
      <div class="alpha kern-on">abcdefghijklmnopqrstuvwxyz áéíóúüñ</div>
      <div class="alpha kern-on">0123456789 ¿¡«»€ºª .,;:!?-&amp;%()[]</div>
    </section>

    <section>
      <div class="meta">Kerning comparison — Top: font-kerning: normal / Bottom: font-kerning: none</div>
      <div class="kern-row kern-on">${SPECIMEN_KERNING_PAIRS}</div>
      <div class="kern-row kern-off">${SPECIMEN_KERNING_PAIRS}</div>
    </section>

    <div style="margin-top:8px;">
      <span id="probe-on" class="measure kern-on">AVAVAV ToTy LT P. ÁV Tó</span><br/>
      <span id="probe-off" class="measure kern-off">AVAVAV ToTy LT P. ÁV Tó</span>
    </div>
  </div>

  <div id="small-24px" class="small24">
    <div class="meta">24 px Specimen — Chromium @font-face</div>
    <div class="size24 kern-on">${SPECIMEN_PANGRAM_ES}.</div>
    <div class="size24 kern-on">${SPECIMEN_HAMBURGEFONSTIV} - QR &amp; 0123456789 ¿¡«»€ºª</div>
    <div class="size24 kern-on">n h m r a e g s x k S s 2 5 - áéíóúüñ ÁÉÍÓÚÜÑ</div>
    <div class="size24 kern-on">ABCDEFGHIJKLMNOPQRSTUVWXYZ ÁÉÍÓÚÜÑ</div>
    <div class="size24 kern-on">abcdefghijklmnopqrstuvwxyz áéíóúüñ</div>
    <div class="size24 kern-on">Kern normal: ${SPECIMEN_KERNING_PAIRS}</div>
    <div class="size24 kern-off">Kern none: ${SPECIMEN_KERNING_PAIRS}</div>
  </div>
</body>
</html>`;

    const browser = await chromium.launch({ channel: 'chrome', headless: true });
    try {
      const page = await browser.newPage({ viewport: { width: 1320, height: 1400 }, deviceScaleFactor: 2 });
      const consoleErrors: string[] = [];
      const pageErrors: string[] = [];
      page.on('console', (msg) => {
        if (msg.type() === 'error' || msg.type() === 'warning') {
          consoleErrors.push(`${msg.type()}: ${msg.text()}`);
        }
      });
      page.on('pageerror', (err) => pageErrors.push(String(err)));

      await page.setContent(html, { waitUntil: 'load' });
      const loaded = await page.evaluate(async () => {
        const otfFaces = await document.fonts.load('72px "Aldaba Display"');
        const woffFaces = await document.fonts.load('72px "Aldaba WOFF"');
        const woff2Faces = await document.fonts.load('72px "Aldaba WOFF2"');
        await document.fonts.ready;
        return [...otfFaces, ...woffFaces, ...woff2Faces].map((f) => ({
          family: f.family,
          status: f.status,
        }));
      });

      expect(loaded.length).toBeGreaterThanOrEqual(3);
      expect(loaded.every((f) => f.status === 'loaded')).toBe(true);
      expect(consoleErrors).toEqual([]);
      expect(pageErrors).toEqual([]);

      const widths = await page.evaluate(() => {
        const on = document.getElementById('probe-on')!.getBoundingClientRect().width;
        const off = document.getElementById('probe-off')!.getBoundingClientRect().width;
        return { on, off };
      });
      expect(widths.on).toBeLessThan(widths.off - 20);

      // Capture large and 24px specimens for direct visual inspection
      await page.locator('#large-specimen').screenshot({
        path: join(outDir, 'aldaba-display-large.png'),
      });
      await page.locator('#small-24px').screenshot({
        path: join(outDir, 'aldaba-display-24px.png'),
      });
    } finally {
      await browser.close();
    }
  }, 30000);

  it('loads Gotera Display (8 expressive hand-drawn SVG d glyphs) in Chrome without decode errors and captures specimen', async () => {
    const { project } = createExpressiveDripProject();
    const validation = validateFont(project);
    expect(validation.errors).toEqual([]);

    const { otf } = exportOtf(project);
    const specimenSvg = renderSpecimenSheet(project);

    const outDir = getOutputDir();
    writeFileSync(
      join(outDir, 'gotera-display.project.json'),
      JSON.stringify(project, null, 2) + '\n',
      'utf8'
    );
    writeFileSync(join(outDir, 'gotera-display.otf'), otf);
    writeFileSync(join(outDir, 'gotera-display-specimen.svg'), specimenSvg, 'utf8');

    const base64Otf = Buffer.from(otf).toString('base64');
    const html = `<!doctype html>
<html lang="es">
<head>
  <meta charset="utf-8" />
  <style>
    @font-face {
      font-family: "Gotera Display";
      src: url("data:font/otf;base64,${base64Otf}") format("opentype");
      font-weight: 700;
      font-style: normal;
    }
    * { box-sizing: border-box; }
    body {
      margin: 0;
      padding: 36px 44px;
      background: #faf9f5;
      color: #141413;
      font-family: "Gotera Display", serif;
      font-weight: 700;
      -webkit-font-smoothing: antialiased;
    }
    .meta {
      font-family: ui-monospace, Consolas, monospace;
      font-size: 12px;
      font-weight: 400;
      color: #6b6a64;
      margin: 0 0 10px 0;
      letter-spacing: 0.04em;
      text-transform: uppercase;
    }
    section { margin-bottom: 30px; }
    .hero-glyphs { font-size: 118px; line-height: 1.22; letter-spacing: 0.06em; margin: 0; }
    .words { font-size: 74px; line-height: 1.2; margin: 0 0 8px 0; }
    .mixed { font-size: 46px; line-height: 1.28; margin: 0 0 6px 0; }
    .size24 { font-size: 24px; line-height: 1.5; margin: 0; }
  </style>
</head>
<body>
  <div id="expressive-specimen">
    <section>
      <div class="meta">Gotera Display — 8 Expressive Hand-Drawn SVG d Glyphs (Chromium @font-face)</div>
      <div class="hero-glyphs">A B R S a e g ñ</div>
    </section>
    <section>
      <div class="meta">In Spanish display words mixed with parametric alphabet</div>
      <div class="words">SABER agua ñandú</div>
      <div class="words">Bragas Árbol España</div>
    </section>
    <section>
      <div class="meta">24 px legibility check with expressive glyphs</div>
      <div class="size24">SABER elegir agua fresca en España: el ñandú bebe bajo árboles grandes.</div>
    </section>
  </div>
</body>
</html>`;

    const browser = await chromium.launch({ channel: 'chrome', headless: true });
    try {
      const page = await browser.newPage({ viewport: { width: 1320, height: 1000 }, deviceScaleFactor: 2 });
      const consoleErrors: string[] = [];
      page.on('console', (msg) => {
        if (msg.type() === 'error' || msg.type() === 'warning') {
          consoleErrors.push(`${msg.type()}: ${msg.text()}`);
        }
      });
      await page.setContent(html, { waitUntil: 'load' });
      const loaded = await page.evaluate(async () => {
        const faces = await document.fonts.load('700 72px "Gotera Display"');
        await document.fonts.ready;
        return faces.map((f) => ({ family: f.family, status: f.status }));
      });
      expect(loaded.length).toBeGreaterThan(0);
      expect(loaded.every((f) => f.status === 'loaded')).toBe(true);
      expect(consoleErrors).toEqual([]);

      await page.locator('#expressive-specimen').screenshot({
        path: join(outDir, 'gotera-display-expressive.png'),
      });
    } finally {
      await browser.close();
    }
  }, 30000);

  it('renders every Spanish letter of Aldaba Display and all 8 Gotera glyphs at 600px in Chrome', async () => {
    const aldaba = createAldabaDisplayProject();
    const { project: gotera } = createExpressiveDripProject();
    const aldabaOtf = exportOtf(aldaba).otf;
    const goteraOtf = exportOtf(gotera).otf;

    const glyphsDir = join(getOutputDir(), 'glyphs-600px');
    mkdirSync(glyphsDir, { recursive: true });

    const aldabaB64 = Buffer.from(aldabaOtf).toString('base64');
    const goteraB64 = Buffer.from(goteraOtf).toString('base64');

    const html = `<!doctype html>
<html lang="es">
<head>
  <meta charset="utf-8" />
  <style>
    @font-face {
      font-family: "Aldaba Display";
      src: url("data:font/otf;base64,${aldabaB64}") format("opentype");
      font-weight: 400;
      font-style: normal;
    }
    @font-face {
      font-family: "Gotera Display";
      src: url("data:font/otf;base64,${goteraB64}") format("opentype");
      font-weight: 700;
      font-style: normal;
    }
    body { margin: 0; background: #faf9f5; color: #141413; -webkit-font-smoothing: antialiased; }
    #stage {
      width: 760px;
      height: 760px;
      display: flex;
      align-items: center;
      justify-content: center;
      position: relative;
      background: #faf9f5;
      border: 1px solid #e4e1d8;
    }
    #glyph {
      font-size: 600px;
      line-height: 1;
      white-space: pre;
    }
    #label {
      position: absolute;
      top: 12px;
      left: 16px;
      font-family: ui-monospace, Consolas, monospace;
      font-size: 16px;
      color: #6b6a64;
    }
    .grid {
      display: grid;
      grid-template-columns: repeat(4, 620px);
      gap: 12px;
      padding: 16px;
      background: #faf9f5;
      width: fit-content;
    }
    .tile {
      width: 620px;
      height: 680px;
      display: flex;
      align-items: center;
      justify-content: center;
      position: relative;
      background: #ffffff;
      border: 1px solid #e4e1d8;
    }
    .tile .g {
      font-size: 600px;
      line-height: 1;
      white-space: pre;
    }
    .tile .l {
      position: absolute;
      top: 8px;
      left: 12px;
      font-family: ui-monospace, Consolas, monospace;
      font-size: 16px;
      color: #6b6a64;
    }
  </style>
</head>
<body>
  <div id="stage"><span id="label"></span><span id="glyph"></span></div>
  <div id="grid-host"></div>
</body>
</html>`;

    const allAldabaChars: Array<[string, string]> = [
      ...'ABCDEFGHIJKLMNOPQRSTUVWXYZ'.split('').map((c): [string, string] => [`upper-${c}`, c]),
      ...'ÁÉÍÓÚÜÑ'.split('').map((c): [string, string] => [`upper-es-${c.codePointAt(0)!.toString(16)}`, c]),
      ...'abcdefghijklmnopqrstuvwxyz'.split('').map((c): [string, string] => [`lower-${c}`, c]),
      ...'áéíóúüñ'.split('').map((c): [string, string] => [`lower-es-${c.codePointAt(0)!.toString(16)}`, c]),
      ...'0123456789'.split('').map((c): [string, string] => [`digit-${c}`, c]),
      ['punct-ampersand', '&'],
      ['punct-questiondown', '¿'],
      ['punct-exclamdown', '¡'],
      ['punct-guillemotleft', '«'],
      ['punct-guillemotright', '»'],
      ['punct-Euro', '€'],
      ['punct-ordmasculine', 'º'],
      ['punct-ordfeminine', 'ª'],
    ];

    const goteraChars: Array<[string, string]> = [
      ['gotera-upper-A', 'A'],
      ['gotera-upper-B', 'B'],
      ['gotera-upper-R', 'R'],
      ['gotera-upper-S', 'S'],
      ['gotera-lower-a', 'a'],
      ['gotera-lower-e', 'e'],
      ['gotera-lower-g', 'g'],
      ['gotera-lower-ntilde', 'ñ'],
    ];

    const browser = await chromium.launch({ channel: 'chrome', headless: true });
    try {
      const page = await browser.newPage({ viewport: { width: 2600, height: 1500 }, deviceScaleFactor: 1 });
      await page.setContent(html, { waitUntil: 'load' });
      await page.evaluate(async () => {
        await document.fonts.load('400 600px "Aldaba Display"');
        await document.fonts.load('700 600px "Gotera Display"');
        await document.fonts.ready;
      });

      const stage = page.locator('#stage');
      // Capture individual 600px PNGs for every letter of Aldaba + all 8 Gotera glyphs
      for (const [slug, ch] of allAldabaChars) {
        await page.evaluate(([s, c]) => {
          const g = document.getElementById('glyph')!;
          g.style.fontFamily = '"Aldaba Display", serif';
          g.style.fontWeight = '400';
          g.textContent = c;
          document.getElementById('label')!.textContent = `Aldaba 600px — ${c} (${s})`;
        }, [slug, ch]);
        await stage.screenshot({ path: join(glyphsDir, `${slug}.png`) });
      }

      for (const [slug, ch] of goteraChars) {
        await page.evaluate(([s, c]) => {
          const g = document.getElementById('glyph')!;
          g.style.fontFamily = '"Gotera Display", serif';
          g.style.fontWeight = '700';
          g.textContent = c;
          document.getElementById('label')!.textContent = `Gotera 600px — ${c} (${s})`;
        }, [slug, ch]);
        await stage.screenshot({ path: join(glyphsDir, `${slug}.png`) });
      }

      // Also build 600px-per-glyph tiled contact sheets (8 glyphs per sheet at full 600px) for fast visual QA
      const sheetGroups: Array<[string, string, number, Array<[string, string]>]> = [
        ['sheet-01-upper-A-H.png', '"Aldaba Display", serif', 400, allAldabaChars.slice(0, 8)],
        ['sheet-02-upper-I-P.png', '"Aldaba Display", serif', 400, allAldabaChars.slice(8, 16)],
        ['sheet-03-upper-Q-X.png', '"Aldaba Display", serif', 400, allAldabaChars.slice(16, 24)],
        ['sheet-04-upper-YZ-es.png', '"Aldaba Display", serif', 400, allAldabaChars.slice(24, 33)],
        ['sheet-05-lower-a-h.png', '"Aldaba Display", serif', 400, allAldabaChars.slice(33, 41)],
        ['sheet-06-lower-i-p.png', '"Aldaba Display", serif', 400, allAldabaChars.slice(41, 49)],
        ['sheet-07-lower-q-x.png', '"Aldaba Display", serif', 400, allAldabaChars.slice(49, 57)],
        ['sheet-08-lower-yz-es.png', '"Aldaba Display", serif', 400, allAldabaChars.slice(57, 66)],
        ['sheet-09-digits-0-7.png', '"Aldaba Display", serif', 400, allAldabaChars.slice(66, 74)],
        ['sheet-10-digits-89-punct.png', '"Aldaba Display", serif', 400, allAldabaChars.slice(74)],
        ['sheet-11-gotera-8.png', '"Gotera Display", serif', 700, goteraChars],
      ];

      await page.evaluate(() => {
        document.getElementById('stage')!.style.display = 'none';
      });
      const host = page.locator('#grid-host');
      for (const [fileName, family, weight, items] of sheetGroups) {
        await page.evaluate(([fam, w, list]) => {
          const el = document.getElementById('grid-host')!;
          el.className = 'grid';
          el.innerHTML = '';
          for (const [slug, ch] of list as Array<[string, string]>) {
            const tile = document.createElement('div');
            tile.className = 'tile';
            const lbl = document.createElement('span');
            lbl.className = 'l';
            lbl.textContent = `${ch} (${slug})`;
            const g = document.createElement('span');
            g.className = 'g';
            g.style.fontFamily = fam as string;
            g.style.fontWeight = String(w);
            g.textContent = ch;
            tile.appendChild(lbl);
            tile.appendChild(g);
            el.appendChild(tile);
          }
        }, [family, weight, items]);
        await host.screenshot({ path: join(glyphsDir, fileName) });
      }
    } finally {
      await browser.close();
    }
  }, 60000);
});
