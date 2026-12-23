/**
 * @license
 * Copyright (c) 2026 Xue Studios LLC
 * SPDX-License-Identifier: Apache-2.0
 */

import { existsSync, readFileSync } from 'node:fs';
import { registerHooks } from 'node:module';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import * as fontkit from 'fontkit';

export const pkgRoot = fileURLToPath(new URL('../', import.meta.url));
registerHooks({
  resolve(specifier, context, next) {
    if (specifier === '@oim-media/svg-studio') {
      return {
        shortCircuit: true,
        url: pathToFileURL(path.resolve(pkgRoot, '../svg-studio/src/path-editor.ts')).href,
      };
    }
    if (specifier.endsWith('.js') && (specifier.startsWith('.') || specifier.startsWith('/'))) {
      const parent = context.parentURL ? path.dirname(fileURLToPath(context.parentURL)) : pkgRoot;
      const tsPath = path.resolve(parent, specifier.slice(0, -3) + '.ts');
      if (existsSync(tsPath)) {
        return { shortCircuit: true, url: pathToFileURL(tsPath).href };
      }
    }
    return next(specifier, context);
  },
});

const { COMPARABLE_GLYPHS } = await import('../src/guardrails/similarity.ts');

/** Outlines of the letters the similarity check compares, in 1000 units per em. */
export function loadFontkitOutlines(filePath) {
  const buf = readFileSync(filePath);
  const fk = fontkit.create(buf);
  const scale = 1000 / (fk.unitsPerEm || 1000);
  const glyphs = {};

  for (const ch of COMPARABLE_GLYPHS) {
    const g = fk.glyphForCodePoint(ch.codePointAt(0));
    if (!g || g.id === 0) continue;
    const cmds = g.path?.commands ?? [];
    if (cmds.length === 0) continue;

    const contours = [];
    let cur = null;
    let cx = 0;
    let cy = 0;
    let lineCount = 0;
    let curveCount = 0;

    for (const c of cmds) {
      if (c.command === 'moveTo') {
        if (cur && cur.commands.length >= 3) {
          if (cur.commands[cur.commands.length - 1].type !== 'Z') cur.commands.push({ type: 'Z' });
          contours.push(cur);
        }
        cx = c.args[0] * scale;
        cy = c.args[1] * scale;
        cur = { commands: [{ type: 'M', x: cx, y: cy }] };
      } else if (c.command === 'lineTo' && cur) {
        cx = c.args[0] * scale;
        cy = c.args[1] * scale;
        cur.commands.push({ type: 'L', x: cx, y: cy });
        lineCount++;
      } else if (c.command === 'quadraticCurveTo' && cur) {
        const qx = c.args[0] * scale;
        const qy = c.args[1] * scale;
        const x = c.args[2] * scale;
        const y = c.args[3] * scale;
        // Exact degree elevation quadratic -> cubic
        cur.commands.push({
          type: 'C',
          cp1x: cx + (2 / 3) * (qx - cx),
          cp1y: cy + (2 / 3) * (qy - cy),
          cp2x: x + (2 / 3) * (qx - x),
          cp2y: y + (2 / 3) * (qy - y),
          x,
          y,
        });
        cx = x;
        cy = y;
        curveCount++;
      } else if (c.command === 'bezierCurveTo' && cur) {
        const x = c.args[4] * scale;
        const y = c.args[5] * scale;
        cur.commands.push({
          type: 'C',
          cp1x: c.args[0] * scale,
          cp1y: c.args[1] * scale,
          cp2x: c.args[2] * scale,
          cp2y: c.args[3] * scale,
          x,
          y,
        });
        cx = x;
        cy = y;
        curveCount++;
      } else if (c.command === 'closePath' && cur) {
        cur.commands.push({ type: 'Z' });
        if (cur.commands.length >= 3) contours.push(cur);
        cur = null;
      }
    }
    if (cur && cur.commands.length >= 3) {
      cur.commands.push({ type: 'Z' });
      contours.push(cur);
    }

    if (contours.length > 0) {
      glyphs[ch] = { contours, lineCount, curveCount };
    }
  }
  return glyphs;
}
