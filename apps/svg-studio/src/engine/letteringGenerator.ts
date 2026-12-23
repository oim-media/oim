/**
 * @license
 * Copyright (c) 2026 Xue Studios LLC
 * SPDX-License-Identifier: Apache-2.0
 */
import opentype from 'opentype.js';
import type { LangCode, LetteringConfig, TextureConfig } from '../types/oim';
import { buildFallbackGlyphPath } from './fontCatalog';
import { injectTextureIntoSvg } from './textureGenerator';

export const DEFAULT_LETTERING_CONFIG: LetteringConfig = {
  activeLang: 'es',
  textsByLang: { es: '', en: '', fr: '', de: '', pt: '', it: '', ja: '' },
  enabledLangs: ['es'],
  fontId: 'asap-bold',
  fontSize: 82,
  kerning: true,
  letterSpacing: 4,
  lineHeight: 1.18,
  align: 'center',
  curveMode: 'none',
  curveIntensity: 24,
  fillMode: 'linear',
  fillColor: '#E8FF00',
  fillColor2: '#38BDF8',
  gradientAngle: 20,
  strokeWidth: 2,
  strokeColor: '#0B0D12',
  doubleStroke: false,
  innerStrokeWidth: 1.5,
  innerStrokeColor: '#FFFFFF',
  extrudeDepth: 4,
  extrudeAngle: 135,
  extrudeColor: '#1E293B',
  padding: 18,
};

/** The text drawn for a language: its own, else the Spanish one; empty when nothing was written. */
export function letteringText(config: LetteringConfig, lang: LangCode): string {
  return [config.textsByLang[lang], config.textsByLang.es].find((t) => t?.trim()) ?? '';
}

interface GlyphPlacement {
  path: opentype.Path;
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
}

function rotatePoint(px: number, py: number, cx: number, cy: number, rad: number) {
  const cos = Math.cos(rad);
  const sin = Math.sin(rad);
  const dx = px - cx;
  const dy = py - cy;
  return {
    x: cx + dx * cos - dy * sin,
    y: cy + dx * sin + dy * cos,
  };
}

function transformOpenTypePath(
  otPath: opentype.Path,
  tx: number,
  ty: number,
  pivotX: number,
  pivotY: number,
  rotRad: number
): { path: opentype.Path; bbox: { x1: number; y1: number; x2: number; y2: number } } {
  const out = new opentype.Path();
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;

  const track = (x: number, y: number) => {
    minX = Math.min(minX, x);
    minY = Math.min(minY, y);
    maxX = Math.max(maxX, x);
    maxY = Math.max(maxY, y);
  };

  const mapPt = (x: number, y: number) => {
    const sx = x + tx;
    const sy = y + ty;
    const pt = rotRad !== 0 ? rotatePoint(sx, sy, pivotX, pivotY, rotRad) : { x: sx, y: sy };
    track(pt.x, pt.y);
    return pt;
  };

  for (const cmd of otPath.commands) {
    if (cmd.type === 'M') {
      const p = mapPt(cmd.x, cmd.y);
      out.moveTo(p.x, p.y);
    } else if (cmd.type === 'L') {
      const p = mapPt(cmd.x, cmd.y);
      out.lineTo(p.x, p.y);
    } else if (cmd.type === 'Q') {
      const p1 = mapPt(cmd.x1, cmd.y1);
      const p = mapPt(cmd.x, cmd.y);
      out.quadraticCurveTo(p1.x, p1.y, p.x, p.y);
    } else if (cmd.type === 'C') {
      const p1 = mapPt(cmd.x1, cmd.y1);
      const p2 = mapPt(cmd.x2, cmd.y2);
      const p = mapPt(cmd.x, cmd.y);
      out.curveTo(p1.x, p1.y, p2.x, p2.y, p.x, p.y);
    } else if (cmd.type === 'Z') {
      out.close();
    }
  }

  return {
    path: out,
    bbox: Number.isFinite(minX)
      ? { x1: minX, y1: minY, x2: maxX, y2: maxY }
      : { x1: 0, y1: 0, x2: 0, y2: 0 },
  };
}

function shiftOpenTypePath(otPath: opentype.Path, dx: number, dy: number): opentype.Path {
  const out = new opentype.Path();
  for (const cmd of otPath.commands) {
    if (cmd.type === 'M') {
      out.moveTo(cmd.x + dx, cmd.y + dy);
    } else if (cmd.type === 'L') {
      out.lineTo(cmd.x + dx, cmd.y + dy);
    } else if (cmd.type === 'Q') {
      out.quadraticCurveTo(cmd.x1 + dx, cmd.y1 + dy, cmd.x + dx, cmd.y + dy);
    } else if (cmd.type === 'C') {
      out.curveTo(cmd.x1 + dx, cmd.y1 + dy, cmd.x2 + dx, cmd.y2 + dy, cmd.x + dx, cmd.y + dy);
    } else if (cmd.type === 'Z') {
      out.close();
    }
  }
  return out;
}

/**
 * Vectorize a string into pure Bezier <path> SVG using opentype.js (ZERO <text> or <tspan>)
 * - Always normalizes viewBox to start at 0 0 by translating path coordinates
 * - Defines the glyph outline ONCE in <defs> and reuses via <use href="#glyph-path"/> to avoid path duplication
 */
export function generateVectorLetteringSvg(
  text: string,
  font: opentype.Font,
  config: LetteringConfig,
  texture?: TextureConfig
): string {
  const safeText = (text || 'OIM').trim() || 'OIM';
  const lines = safeText.split(/\r?\n/).filter((l) => l.trim().length > 0);
  const scale = config.fontSize / (font.unitsPerEm || 1000);
  const lineStep = config.fontSize * config.lineHeight;

  const lineInfos = lines.map((line) => {
    const chars = Array.from(line);
    let cursor = 0;
    const advances: { char: string; glyph: opentype.Glyph; adv: number; fallback: boolean }[] = [];

    for (let i = 0; i < chars.length; i++) {
      const ch = chars[i];
      const glyph = font.charToGlyph(ch);
      const isMissing = ch !== ' ' && (!glyph || glyph.index === 0);
      let adv = isMissing
        ? config.fontSize * 0.62
        : (glyph.advanceWidth || 500) * scale;

      if (config.kerning && i > 0 && !isMissing) {
        const prevGlyph = font.charToGlyph(chars[i - 1]);
        if (prevGlyph && prevGlyph.index !== 0) {
          adv += font.getKerningValue(prevGlyph, glyph) * scale;
        }
      }

      advances.push({ char: ch, glyph, adv, fallback: isMissing });
      cursor += adv + (i < chars.length - 1 ? config.letterSpacing : 0);
    }
    return { line, width: cursor, advances };
  });

  const maxLineWidth = Math.max(80, ...lineInfos.map((l) => l.width));
  const placements: GlyphPlacement[] = [];
  const fallbackDs: { d: string; x: number; y: number }[] = [];

  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;

  lineInfos.forEach((lineInfo, lineIdx) => {
    const baseY = (lineIdx + 1) * lineStep;
    const startX =
      config.align === 'center'
        ? (maxLineWidth - lineInfo.width) / 2
        : config.align === 'right'
          ? maxLineWidth - lineInfo.width
          : 0;

    let cursorX = startX;
    const halfLine = Math.max(1, lineInfo.width / 2);
    const lineCenterX = startX + halfLine;

    lineInfo.advances.forEach((item, idx) => {
      const charMidX = cursorX + item.adv / 2;
      const tNorm = (charMidX - lineCenterX) / halfLine;

      let dy = 0;
      let rotRad = 0;
      if (config.curveMode === 'arc' && config.curveIntensity !== 0) {
        const amp = config.curveIntensity * 1.4;
        dy = (tNorm * tNorm - 1) * -amp;
        rotRad = (tNorm * config.curveIntensity * 0.65 * Math.PI) / 180;
      } else if (config.curveMode === 'wave' && config.curveIntensity !== 0) {
        const phase = tNorm * Math.PI * 1.25;
        const amp = config.curveIntensity * 0.9;
        dy = Math.sin(phase) * amp;
        rotRad =
          Math.atan((Math.cos(phase) * amp * Math.PI * 1.25) / Math.max(60, halfLine)) * 0.55;
      }

      if (item.char !== ' ') {
        if (item.fallback) {
          const fb = buildFallbackGlyphPath(item.char, cursorX, baseY + dy, config.fontSize);
          if (fb.pathData) {
            const pad = config.fontSize;
            minX = Math.min(minX, cursorX);
            minY = Math.min(minY, baseY + dy - pad * 0.8);
            maxX = Math.max(maxX, cursorX + fb.advance);
            maxY = Math.max(maxY, baseY + dy + pad * 0.15);
            fallbackDs.push({ d: fb.pathData, x: cursorX, y: baseY + dy });
          }
        } else {
          const rawPath = item.glyph.getPath(cursorX, baseY, config.fontSize);
          const mapped = transformOpenTypePath(
            rawPath,
            0,
            dy,
            charMidX,
            baseY + dy - config.fontSize * 0.35,
            rotRad
          );
          if (mapped.path.commands.length > 0) {
            minX = Math.min(minX, mapped.bbox.x1);
            minY = Math.min(minY, mapped.bbox.y1);
            maxX = Math.max(maxX, mapped.bbox.x2);
            maxY = Math.max(maxY, mapped.bbox.y2);
            placements.push({
              path: mapped.path,
              minX: mapped.bbox.x1,
              minY: mapped.bbox.y1,
              maxX: mapped.bbox.x2,
              maxY: mapped.bbox.y2,
            });
          }
        }
      }

      cursorX += item.adv + (idx < lineInfo.advances.length - 1 ? config.letterSpacing : 0);
    });
  });

  if (!Number.isFinite(minX)) {
    minX = 0;
    minY = 0;
    maxX = 400;
    maxY = 120;
  }

  // Compute extrusion offsets so viewBox never clips 3D depth or strokes
  const extRad = (config.extrudeAngle * Math.PI) / 180;
  const extStep = 2.2;
  const maxExtDx = Math.cos(extRad) * config.extrudeDepth * extStep;
  const maxExtDy = Math.sin(extRad) * config.extrudeDepth * extStep;

  const extraLeft = Math.max(0, -maxExtDx);
  const extraRight = Math.max(0, maxExtDx);
  const extraTop = Math.max(0, -maxExtDy);
  const extraBottom = Math.max(0, maxExtDy);

  const strokePad =
    config.strokeWidth + (config.doubleStroke ? config.innerStrokeWidth + 4 : 0);
  const pad = Math.max(8, config.padding) + strokePad;

  // Translate ALL coordinates so viewBox ALWAYS starts at 0 0
  const shiftX = -(minX - extraLeft - pad);
  const shiftY = -(minY - extraTop - pad);
  const vbW = Math.max(16, Math.ceil(maxX - minX + extraLeft + extraRight + pad * 2));
  const vbH = Math.max(16, Math.ceil(maxY - minY + extraTop + extraBottom + pad * 2));

  // Serialize raw unoptimized path with 3 decimals (AST pipeline compacts to configured 1-2 decimals)
  const shiftedDs = placements.map((pl) => shiftOpenTypePath(pl.path, shiftX, shiftY).toPathData(3));
  for (const fb of fallbackDs) {
    // Shift fallback path coordinates via translate wrapper only if needed, or shift raw numbers
    const shiftedFb = fb.d.replace(/([ML])\s*(-?\d*\.?\d+)\s+(-?\d*\.?\d+)/g, (_m, cmd: string, x: string, y: string) => {
      return `${cmd}${Math.round((Number(x) + shiftX) * 100) / 100} ${Math.round((Number(y) + shiftY) * 100) / 100}`;
    });
    shiftedDs.push(shiftedFb);
  }
  const combinedD = shiftedDs.join(' ');

  // Build <defs>: define gradient + SINGLE reusable glyph path (zero path duplication!)
  let defsContent = '';
  let fillAttr = config.fillColor;
  if (config.fillMode === 'linear') {
    const rad = (config.gradientAngle * Math.PI) / 180;
    const x1 = Math.round((50 - Math.cos(rad) * 50) * 10) / 10;
    const y1 = Math.round((50 - Math.sin(rad) * 50) * 10) / 10;
    const x2 = Math.round((50 + Math.cos(rad) * 50) * 10) / 10;
    const y2 = Math.round((50 + Math.sin(rad) * 50) * 10) / 10;
    defsContent += `\n    <linearGradient id="letter-grad" x1="${x1}%" y1="${y1}%" x2="${x2}%" y2="${y2}%">\n      <stop offset="0%" stop-color="${config.fillColor}" stop-opacity="1"/>\n      <stop offset="100%" stop-color="${config.fillColor2}" stop-opacity="1"/>\n    </linearGradient>`;
    fillAttr = 'url(#letter-grad)';
  } else if (config.fillMode === 'radial') {
    defsContent += `\n    <radialGradient id="letter-grad" cx="50%" cy="45%" r="65%">\n      <stop offset="0%" stop-color="${config.fillColor}" stop-opacity="1"/>\n      <stop offset="100%" stop-color="${config.fillColor2}" stop-opacity="1"/>\n    </radialGradient>`;
    fillAttr = 'url(#letter-grad)';
  }

  const needsReuse =
    config.extrudeDepth > 0 || config.strokeWidth > 0 || config.doubleStroke;

  let bodyMarkup = '';
  if (needsReuse) {
    defsContent += `\n    <path id="glyph-path" d="${combinedD}"/>`;

    // Stepped 3D extrusion layers using lightweight <use> references (0 bytes path duplication!)
    let extrudeLayers = '';
    if (config.extrudeDepth > 0) {
      const steps = Math.min(18, Math.round(config.extrudeDepth));
      const parts: string[] = [];
      for (let i = steps; i >= 1; i--) {
        const dx = Math.round(Math.cos(extRad) * i * extStep * 100) / 100;
        const dy = Math.round(Math.sin(extRad) * i * extStep * 100) / 100;
        const opacity = Math.round((0.55 + (1 - i / (steps + 1)) * 0.45) * 100) / 100;
        parts.push(
          `      <use href="#glyph-path" x="${dx}" y="${dy}" fill="${config.extrudeColor}" fill-opacity="${opacity}"/>`
        );
      }
      extrudeLayers = `\n    <g data-oim-extrusion="true">\n${parts.join('\n')}\n    </g>`;
    }

    // Outer stroke behind fill via lightweight <use>
    const outerStrokeLayer =
      config.strokeWidth > 0
        ? `\n    <use href="#glyph-path" fill="none" stroke="${config.strokeColor}" stroke-width="${
            config.doubleStroke ? config.strokeWidth * 2.4 : config.strokeWidth * 2
          }" stroke-linejoin="round" stroke-linecap="round" stroke-miterlimit="4"/>`
        : '';

    const mainLayer = `\n    <use href="#glyph-path" fill="${fillAttr}" fill-opacity="1" fill-rule="nonzero"/>`;

    const innerStrokeLayer =
      config.doubleStroke && config.innerStrokeWidth > 0
        ? `\n    <use href="#glyph-path" fill="none" stroke="${config.innerStrokeColor}" stroke-width="${config.innerStrokeWidth}" stroke-linejoin="round" stroke-linecap="round" stroke-miterlimit="4"/>`
        : '';

    bodyMarkup = `${extrudeLayers}${outerStrokeLayer}${mainLayer}${innerStrokeLayer}`;
  } else {
    bodyMarkup = `\n    <path d="${combinedD}" fill="${fillAttr}" fill-opacity="1" fill-rule="nonzero"/>`;
  }

  const defsBlock = defsContent ? `\n  <defs>${defsContent}\n  </defs>` : '';

  let svg = `<svg xmlns="http://www.w3.org/2000/svg" version="1.1" viewBox="0 0 ${vbW} ${vbH}">${defsBlock}\n  <g>${bodyMarkup}\n  </g>\n</svg>`;

  if (texture && texture.preset !== 'none') {
    svg = injectTextureIntoSvg(svg, texture);
  }

  return svg;
}

/**
 * Expand vectorized lettering into individual editable <path data-oim-glyph="X" data-oim-pivot="cx cy"> layers
 * so each letter can be selected, transformed, or Bezier-node-edited independently.
 */
export function generateExpandedGlyphLetteringSvg(
  text: string,
  font: opentype.Font,
  config: LetteringConfig,
  texture?: TextureConfig
): string {
  const safeText = (text || 'OIM').trim() || 'OIM';
  const lines = safeText.split(/\r?\n/).filter((l) => l.trim().length > 0);
  const scale = config.fontSize / (font.unitsPerEm || 1000);
  const lineStep = config.fontSize * config.lineHeight;

  const lineInfos = lines.map((line) => {
    const chars = Array.from(line);
    let cursor = 0;
    const advances: { char: string; glyph: opentype.Glyph; adv: number; fallback: boolean }[] = [];
    for (let i = 0; i < chars.length; i++) {
      const ch = chars[i];
      const glyph = font.charToGlyph(ch);
      const isMissing = ch !== ' ' && (!glyph || glyph.index === 0);
      let adv = isMissing ? config.fontSize * 0.62 : (glyph.advanceWidth || 500) * scale;
      if (config.kerning && i > 0 && !isMissing) {
        const prevGlyph = font.charToGlyph(chars[i - 1]);
        if (prevGlyph && prevGlyph.index !== 0) {
          adv += font.getKerningValue(prevGlyph, glyph) * scale;
        }
      }
      advances.push({ char: ch, glyph, adv, fallback: isMissing });
      cursor += adv + (i < chars.length - 1 ? config.letterSpacing : 0);
    }
    return { line, width: cursor, advances };
  });

  const maxLineWidth = Math.max(80, ...lineInfos.map((l) => l.width));
  const glyphItems: Array<{
    char: string;
    path?: opentype.Path;
    fallbackD?: string;
    minX: number;
    minY: number;
    maxX: number;
    maxY: number;
  }> = [];

  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;

  lineInfos.forEach((lineInfo, lineIdx) => {
    const baseY = (lineIdx + 1) * lineStep;
    const startX =
      config.align === 'center'
        ? (maxLineWidth - lineInfo.width) / 2
        : config.align === 'right'
          ? maxLineWidth - lineInfo.width
          : 0;

    let cursorX = startX;
    const halfLine = Math.max(1, lineInfo.width / 2);
    const lineCenterX = startX + halfLine;

    lineInfo.advances.forEach((item, idx) => {
      const charMidX = cursorX + item.adv / 2;
      const tNorm = (charMidX - lineCenterX) / halfLine;

      let dy = 0;
      let rotRad = 0;
      if (config.curveMode === 'arc' && config.curveIntensity !== 0) {
        const amp = config.curveIntensity * 1.4;
        dy = (tNorm * tNorm - 1) * -amp;
        rotRad = (tNorm * config.curveIntensity * 0.65 * Math.PI) / 180;
      } else if (config.curveMode === 'wave' && config.curveIntensity !== 0) {
        const phase = tNorm * Math.PI * 1.25;
        const amp = config.curveIntensity * 0.9;
        dy = Math.sin(phase) * amp;
        rotRad =
          Math.atan((Math.cos(phase) * amp * Math.PI * 1.25) / Math.max(60, halfLine)) * 0.55;
      }

      if (item.char !== ' ') {
        if (item.fallback) {
          const fb = buildFallbackGlyphPath(item.char, cursorX, baseY + dy, config.fontSize);
          if (fb.pathData) {
            const pad = config.fontSize;
            const gx1 = cursorX;
            const gy1 = baseY + dy - pad * 0.8;
            const gx2 = cursorX + fb.advance;
            const gy2 = baseY + dy + pad * 0.15;
            minX = Math.min(minX, gx1);
            minY = Math.min(minY, gy1);
            maxX = Math.max(maxX, gx2);
            maxY = Math.max(maxY, gy2);
            glyphItems.push({ char: item.char, fallbackD: fb.pathData, minX: gx1, minY: gy1, maxX: gx2, maxY: gy2 });
          }
        } else {
          const rawPath = item.glyph.getPath(cursorX, baseY, config.fontSize);
          const mapped = transformOpenTypePath(
            rawPath,
            0,
            dy,
            charMidX,
            baseY + dy - config.fontSize * 0.35,
            rotRad
          );
          if (mapped.path.commands.length > 0) {
            minX = Math.min(minX, mapped.bbox.x1);
            minY = Math.min(minY, mapped.bbox.y1);
            maxX = Math.max(maxX, mapped.bbox.x2);
            maxY = Math.max(maxY, mapped.bbox.y2);
            glyphItems.push({
              char: item.char,
              path: mapped.path,
              minX: mapped.bbox.x1,
              minY: mapped.bbox.y1,
              maxX: mapped.bbox.x2,
              maxY: mapped.bbox.y2,
            });
          }
        }
      }

      cursorX += item.adv + (idx < lineInfo.advances.length - 1 ? config.letterSpacing : 0);
    });
  });

  if (!Number.isFinite(minX)) {
    minX = 0;
    minY = 0;
    maxX = 400;
    maxY = 120;
  }

  const strokePad = config.strokeWidth + (config.doubleStroke ? config.innerStrokeWidth + 4 : 0);
  const pad = Math.max(8, config.padding) + strokePad;
  const shiftX = -(minX - pad);
  const shiftY = -(minY - pad);
  const vbW = Math.ceil(maxX - minX + pad * 2);
  const vbH = Math.ceil(maxY - minY + pad * 2);

  let defsContent = '';
  let fillAttr = config.fillColor;
  if (config.fillMode === 'linear') {
    const rad = (config.gradientAngle * Math.PI) / 180;
    const x1 = Math.round((50 - Math.cos(rad) * 50) * 10) / 10;
    const y1 = Math.round((50 - Math.sin(rad) * 50) * 10) / 10;
    const x2 = Math.round((50 + Math.cos(rad) * 50) * 10) / 10;
    const y2 = Math.round((50 + Math.sin(rad) * 50) * 10) / 10;
    defsContent = `<linearGradient id="letter-grad" gradientUnits="userSpaceOnUse" x1="${Math.round((x1 / 100) * vbW)}" y1="${Math.round((y1 / 100) * vbH)}" x2="${Math.round((x2 / 100) * vbW)}" y2="${Math.round((y2 / 100) * vbH)}"><stop offset="0%" stop-color="${config.fillColor}"/><stop offset="100%" stop-color="${config.fillColor2}"/></linearGradient>`;
    fillAttr = 'url(#letter-grad)';
  } else if (config.fillMode === 'radial') {
    defsContent = `<radialGradient id="letter-grad" cx="50%" cy="45%" r="65%"><stop offset="0%" stop-color="${config.fillColor}"/><stop offset="100%" stop-color="${config.fillColor2}"/></radialGradient>`;
    fillAttr = 'url(#letter-grad)';
  }

  const strokeAttrs =
    config.strokeWidth > 0
      ? ` stroke="${config.strokeColor}" stroke-width="${config.strokeWidth}" stroke-linejoin="round" stroke-linecap="round" paint-order="stroke fill"`
      : '';

  const pathNodes = glyphItems.map((item, idx) => {
    const safeChar = item.char.replace(/["&<>]/g, '');
    const slug = safeChar.replace(/[^a-zA-Z0-9]/g, 'g') || 'g';
    const cx = Math.round(((item.minX + item.maxX) / 2 + shiftX) * 10) / 10;
    const cy = Math.round(((item.minY + item.maxY) / 2 + shiftY) * 10) / 10;
    const dStr = item.path
      ? shiftOpenTypePath(item.path, shiftX, shiftY).toPathData(2)
      : (item.fallbackD ?? '').replace(
          /([ML])\s*(-?\d*\.?\d+)\s+(-?\d*\.?\d+)/g,
          (_m, cmd: string, x: string, y: string) =>
            `${cmd}${Math.round((Number(x) + shiftX) * 10) / 10} ${Math.round((Number(y) + shiftY) * 10) / 10}`
        );
    return `    <path id="glyph-${idx}-${slug}" data-oim-glyph="${safeChar}" data-oim-pivot="${cx} ${cy}" d="${dStr}" fill="${fillAttr}"${strokeAttrs}/>`;
  });

  const groupCx = Math.round((vbW / 2) * 10) / 10;
  const groupCy = Math.round((vbH / 2) * 10) / 10;
  const defsBlock = defsContent ? `<defs>${defsContent}</defs>` : '';
  let svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${vbW} ${vbH}" color-interpolation-filters="sRGB">${defsBlock}<g id="lettering-glyphs" data-oim-pivot="${groupCx} ${groupCy}">\n${pathNodes.join('\n')}\n</g></svg>`;

  if (texture && texture.preset !== 'none') {
    svg = injectTextureIntoSvg(svg, texture);
  }
  return svg;
}

/**
 * Generate vectorized SVGs for all enabled languages using identical styling & individual 0 0 viewBoxes
 */
export function generateAllLanguagesLettering(
  font: opentype.Font,
  config: LetteringConfig,
  texture?: TextureConfig
): Partial<Record<LangCode, string>> {
  const result: Partial<Record<LangCode, string>> = {};
  const langs = config.enabledLangs.length > 0 ? config.enabledLangs : [config.activeLang];
  for (const lang of langs) {
    const text = letteringText(config, lang);
    if (text) result[lang] = generateVectorLetteringSvg(text, font, config, texture);
  }
  return result;
}
