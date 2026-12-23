/**
 * @license
 * Copyright (c) 2026 Xue Studios LLC
 * SPDX-License-Identifier: Apache-2.0
 */

import opentype from 'opentype.js';
import type { Contour, FontProject, LicenseInfo } from '../schema/types.js';
import { assertValidProject } from '../schema/validate.js';
import { computeContoursBBox } from '../geometry/contours.js';
import { resolveGlyphContours } from '../geometry/alphabet.js';
import { buildGposTable } from './gpos.js';
import { assertAllowedFontName } from '../guardrails/protected-names.js';
import { buildLicenseNameRecords, requireExportLicense } from './license.js';
import {
  buildNameTable,
  packSfnt,
  patchHeadTimestamps,
  patchHheaMetrics,
  patchOs2Table,
  unpackSfnt,
} from './sfnt.js';

export const MAX_EXPORT_BYTES = 2 * 1024 * 1024; // 2 MB OIM upload limit

export interface ExportOtfOptions {
  /** Explicit license override (if omitted, `project.license` MUST be set; no default). */
  license?: LicenseInfo;
  /** Optional additional protected font names to enforce during export. */
  extraProtectedNames?: readonly string[];
  /** Optional extra `name` table record overrides. */
  nameRecords?: Record<number, string>;
}

export interface ExportOtfResult {
  otf: Uint8Array;
  glyphOrder: string[];
  gposFormat1Subtables: number;
  gposHasFormat2: boolean;
  gposUsedExtension: boolean;
}

function contoursToOpentypePath(contours: readonly Contour[]): opentype.Path {
  const path = new opentype.Path();
  for (const c of contours) {
    for (const cmd of c.commands) {
      if (cmd.type === 'M') {
        path.moveTo(cmd.x, cmd.y);
      } else if (cmd.type === 'L') {
        path.lineTo(cmd.x, cmd.y);
      } else if (cmd.type === 'C') {
        path.curveTo(cmd.cp1x, cmd.cp1y, cmd.cp2x, cmd.cp2y, cmd.x, cmd.y);
      } else if (cmd.type === 'Z') {
        path.close();
      }
    }
  }
  return path;
}

/**
 * Export a FontProject to a deterministic OpenType CFF (.otf) binary with
 * custom binary GPOS kerning (PairPos Format 1 & 2), accurate OS/2 (`fsType = 0`),
 * deterministic `head` timestamps, enforced license choice, and full `name` records.
 */
export function exportOtf(project: FontProject, options: ExportOtfOptions = {}): ExportOtfResult {
  assertValidProject(project);
  assertAllowedFontName(project.familyName, options.extraProtectedNames);
  assertAllowedFontName(`${project.familyName} ${project.styleName}`, options.extraProtectedNames);
  const license = requireExportLicense(project, options.license);
  if (license.reservedFontName) {
    assertAllowedFontName(license.reservedFontName, options.extraProtectedNames);
  }

  if (!project.glyphs['.notdef']) {
    throw new Error('Cannot export OTF: required ".notdef" glyph is missing');
  }

  // Deterministic glyph order: .notdef MUST be glyph 0, followed by remaining glyphs sorted by name.
  const otherNames = Object.keys(project.glyphs)
    .filter((n) => n !== '.notdef')
    .sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
  const glyphOrder = ['.notdef', ...otherNames];

  const otGlyphs: opentype.Glyph[] = [];
  const glyphIdMap = new Map<string, number>();

  let fontMinY = project.metrics.descender;
  let fontMaxY = project.metrics.ascender;

  for (let gid = 0; gid < glyphOrder.length; gid++) {
    const name = glyphOrder[gid];
    const gData = project.glyphs[name];
    glyphIdMap.set(name, gid);

    const resolved = resolveGlyphContours(project, name);
    const box = computeContoursBBox(resolved);
    if (box) {
      if (box.minY < fontMinY) fontMinY = box.minY;
      if (box.maxY > fontMaxY) fontMaxY = box.maxY;
    }

    const path = contoursToOpentypePath(resolved);
    const glyphInit: {
      name: string;
      unicode?: number;
      unicodes?: number[];
      advanceWidth: number;
      path: opentype.Path;
    } = {
      name,
      advanceWidth: Math.max(0, Math.round(gData.advanceWidth)),
      path,
    };

    if (gData.codepoints.length === 1) {
      glyphInit.unicode = gData.codepoints[0];
    } else if (gData.codepoints.length > 1) {
      glyphInit.unicode = gData.codepoints[0];
      glyphInit.unicodes = [...gData.codepoints];
    }

    otGlyphs.push(new opentype.Glyph(glyphInit));
  }

  const otFont = new opentype.Font({
    familyName: project.familyName,
    styleName: project.styleName,
    unitsPerEm: project.metrics.unitsPerEm,
    ascender: project.metrics.ascender,
    descender: project.metrics.descender,
    glyphs: otGlyphs,
  });

  const rawBuf = otFont.toArrayBuffer();
  const sfnt = unpackSfnt(new Uint8Array(rawBuf));

  // Never emit a `meta` table (reserved for language tags).
  sfnt.tables.delete('meta');

  // Fix head timestamps for cross-process / cross-timezone determinism.
  const head = sfnt.tables.get('head');
  if (head) {
    sfnt.tables.set('head', patchHeadTimestamps(head));
  }

  // Patch OS/2 (fsType = 0, weight, italic, and exact typographic/win metrics).
  const os2 = sfnt.tables.get('OS/2');
  if (os2) {
    sfnt.tables.set(
      'OS/2',
      patchOs2Table(os2, {
        weightClass: project.weight,
        italic: project.italic,
        ascender: project.metrics.ascender,
        descender: project.metrics.descender,
        lineGap: project.metrics.lineGap,
        winAscent: Math.max(project.metrics.ascender, Math.ceil(fontMaxY)),
        winDescent: Math.max(-project.metrics.descender, Math.ceil(-fontMinY)),
        xHeight: project.metrics.xHeight,
        capHeight: project.metrics.capHeight,
      })
    );
  }

  // Patch hhea metrics to agree with OS/2.
  const hhea = sfnt.tables.get('hhea');
  if (hhea) {
    sfnt.tables.set(
      'hhea',
      patchHheaMetrics(hhea, project.metrics.ascender, project.metrics.descender, project.metrics.lineGap)
    );
  }

  // Build deterministic name table with enforced license metadata.
  const nameRecords = {
    ...buildLicenseNameRecords(project, license),
    ...options.nameRecords,
  };
  sfnt.tables.set('name', buildNameTable(nameRecords));

  // Build and inject binary GPOS table (PairPos Format 1 & 2, DFLT + latn, kern).
  const gposResult = buildGposTable(project.kerning, glyphIdMap);
  if (gposResult) {
    sfnt.tables.set('GPOS', gposResult.bytes);
  }

  const otf = packSfnt(sfnt);
  if (otf.byteLength > MAX_EXPORT_BYTES) {
    throw new Error(
      `Exported OTF size (${otf.byteLength} bytes) exceeds 2 MB limit (${MAX_EXPORT_BYTES} bytes)`
    );
  }

  return {
    otf,
    glyphOrder,
    gposFormat1Subtables: gposResult?.format1SubtableCount ?? 0,
    gposHasFormat2: gposResult?.hasFormat2Subtable ?? false,
    gposUsedExtension: gposResult?.usedExtension ?? false,
  };
}
