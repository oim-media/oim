/**
 * @license
 * Copyright (c) 2026 Xue Studios LLC
 * SPDX-License-Identifier: Apache-2.0
 */

import {
  SCHEMA_VERSION,
  UNITS_PER_EM,
  type Anchor,
  type CharsetName,
  type Contour,
  type DesignParams,
  type FontMetrics,
  type FontProject,
  type FontWeight,
  type GlyphData,
  type LicenseInfo,
} from '../schema/types.js';
import { getCharsetEntries } from '../schema/charsets.js';
import { assertValidProject } from '../schema/validate.js';
import {
  computeContoursBBox,
  flattenContour,
  scaleContours,
  translateContours,
} from './contours.js';
import { finalizeContours, unionAllContours } from './boolean.js';
import { COMPONENT_HELPER_GLYPHS, buildParametricGlyph } from './alphabet-glyphs.js';
import { autoSpaceProject } from '../spacing/metrics.js';
import { autoKernProject } from '../spacing/kerning.js';

export interface CreateProjectOptions {
  familyName: string;
  styleName?: string;
  weight?: FontWeight;
  italic?: boolean;
  charset?: CharsetName;
  author: string;
  license?: LicenseInfo;
  metrics?: Partial<Omit<FontMetrics, 'unitsPerEm'>>;
  params?: Partial<DesignParams>;
}

export const DEFAULT_METRICS: FontMetrics = {
  unitsPerEm: UNITS_PER_EM,
  ascender: 880,
  descender: -220,
  capHeight: 700,
  xHeight: 510,
  lineGap: 100,
};

export const DEFAULT_PARAMS: DesignParams = {
  verticalStem: 92,
  horizontalStem: 66,
  contrast: 0.28,
  serif: 0,
  cornerRadius: 0,
  slant: 0,
  overshoot: 14,
};

function findAnchor(anchors: readonly Anchor[] | undefined, name: string): Anchor | undefined {
  return anchors?.find((a) => a.name === name);
}

/**
 * Resolve a glyph's final contours by expanding any reusable components
 * (with scale, translation, and named anchor alignment) and merging them
 * with the glyph's own contours.
 */
export function resolveGlyphContours(
  project: FontProject,
  glyphName: string,
  visiting: Set<string> = new Set()
): Contour[] {
  const glyph = project.glyphs[glyphName];
  if (!glyph) {
    throw new Error(`Unknown glyph "${glyphName}"`);
  }
  if (visiting.has(glyphName)) {
    throw new Error(`Circular component reference involving glyph "${glyphName}"`);
  }

  const comps = glyph.components;
  if (!comps || comps.length === 0) {
    return glyph.contours;
  }

  visiting.add(glyphName);
  try {
    const groups: Contour[][] = [];
    if (glyph.contours.length > 0) {
      groups.push(glyph.contours);
    }

    let baseGlyphData: GlyphData | undefined;
    let baseDx = 0;
    let baseDy = 0;
    let baseSx = 1;
    let baseSy = 1;

    for (let i = 0; i < comps.length; i++) {
      const comp = comps[i];
      const target = project.glyphs[comp.glyph];
      if (!target) {
        throw new Error(`Glyph "${glyphName}" references missing component "${comp.glyph}"`);
      }

      let resolved = resolveGlyphContours(project, comp.glyph, visiting);
      const sx = comp.scaleX ?? 1;
      const sy = comp.scaleY ?? 1;
      if (sx !== 1 || sy !== 1) {
        resolved = scaleContours(resolved, sx, sy);
      }

      let dx = comp.dx ?? 0;
      let dy = comp.dy ?? 0;

      if (comp.anchor && baseGlyphData) {
        const bAnchor = findAnchor(baseGlyphData.anchors, comp.anchor.base);
        const mAnchor = findAnchor(target.anchors, comp.anchor.mark);
        if (bAnchor && mAnchor) {
          dx += baseDx + bAnchor.x * baseSx - mAnchor.x * sx;
          dy += baseDy + bAnchor.y * baseSy - mAnchor.y * sy;
        }
      }

      if (dx !== 0 || dy !== 0) {
        resolved = translateContours(resolved, dx, dy);
      }

      if (i === 0) {
        baseGlyphData = target;
        baseDx = dx;
        baseDy = dy;
        baseSx = sx;
        baseSy = sy;
      }

      if (resolved.length > 0) {
        groups.push(resolved);
      }
    }

    if (groups.length === 0) return [];
    if (groups.length === 1) {
      return finalizeContours(groups[0], { glyphName, mergeOverlaps: false });
    }
    const merged = unionAllContours(groups);
    return finalizeContours(merged, { glyphName, mergeOverlaps: true });
  } finally {
    visiting.delete(glyphName);
  }
}

function buildAllBaseGlyphs(
  charset: CharsetName,
  metrics: FontMetrics,
  params: DesignParams
): Record<string, GlyphData> {
  const glyphs: Record<string, GlyphData> = {};
  const charsetEntries = getCharsetEntries(charset);

  const codepointsByName = new Map<string, number[]>();
  for (const entry of charsetEntries) {
    const existing = codepointsByName.get(entry.glyphName);
    if (existing) existing.push(entry.codepoint);
    else codepointsByName.set(entry.glyphName, [entry.codepoint]);
  }

  const orderedNames: string[] = ['.notdef'];
  const added = new Set<string>(['.notdef']);

  // Ensure helper component glyphs exist first (even if unencoded in `basic`).
  for (const helper of COMPONENT_HELPER_GLYPHS) {
    if (!added.has(helper)) {
      orderedNames.push(helper);
      added.add(helper);
    }
  }
  for (const entry of charsetEntries) {
    if (!added.has(entry.glyphName)) {
      orderedNames.push(entry.glyphName);
      added.add(entry.glyphName);
    }
  }

  for (const name of orderedNames) {
    const built = buildParametricGlyph(name, metrics, params);
    if (!built) continue;
    glyphs[name] = {
      name,
      codepoints: codepointsByName.get(name) ?? [],
      contours: built.contours,
      ...(built.components ? { components: built.components } : {}),
      ...(built.anchors ? { anchors: built.anchors } : {}),
      advanceWidth: built.emptyAdvance ?? 500,
      leftSideBearing: 0,
      rightSideBearing: 0,
      handEdited: false,
    };
  }

  return glyphs;
}

/**
 * Create a complete, editable, auto-spaced and auto-kerned FontProject
 * from global design parameters and a target charset.
 */
export function createFontProject(options: CreateProjectOptions): FontProject {
  const charset = options.charset ?? 'basic';
  const weight = options.weight ?? 400;
  const italic = options.italic ?? false;
  const metrics: FontMetrics = {
    ...DEFAULT_METRICS,
    ...options.metrics,
    unitsPerEm: UNITS_PER_EM,
  };
  const params: DesignParams = {
    ...DEFAULT_PARAMS,
    ...(weight === 700 ? { verticalStem: 112, horizontalStem: 82 } : {}),
    ...(italic ? { slant: 9 } : {}),
    ...options.params,
  };

  const glyphs = buildAllBaseGlyphs(charset, metrics, params);

  const project: FontProject = {
    schemaVersion: SCHEMA_VERSION,
    familyName: options.familyName,
    styleName: options.styleName ?? (weight === 700 ? (italic ? 'Bold Italic' : 'Bold') : italic ? 'Italic' : 'Regular'),
    weight,
    italic,
    charset,
    metrics,
    params,
    glyphs,
    kerning: { pairs: [], leftClasses: [], rightClasses: [], classPairs: [] },
    author: options.author,
    ...(options.license ? { license: options.license } : {}),
    history: [{ op: 'create', detail: `charset=${charset}` }],
  };

  autoSpaceProject(project, { respectHandEdited: false });
  autoKernProject(project);
  assertValidProject(project);
  return project;
}

/**
 * Update global design parameters and regenerate all non-hand-edited glyphs,
 * preserving hand-edited glyphs untouched.
 */
export function updateDesignParams(
  project: FontProject,
  patch: Partial<DesignParams>
): FontProject {
  const nextParams: DesignParams = { ...project.params, ...patch };
  const rebuilt = buildAllBaseGlyphs(project.charset, project.metrics, nextParams);

  const nextGlyphs: Record<string, GlyphData> = {};
  for (const [name, existing] of Object.entries(project.glyphs)) {
    if (existing.handEdited) {
      nextGlyphs[name] = existing;
    } else if (rebuilt[name]) {
      nextGlyphs[name] = {
        ...rebuilt[name],
        codepoints: existing.codepoints,
      };
    } else {
      nextGlyphs[name] = existing;
    }
  }
  for (const [name, fresh] of Object.entries(rebuilt)) {
    if (!nextGlyphs[name]) nextGlyphs[name] = fresh;
  }

  const next: FontProject = {
    ...project,
    params: nextParams,
    glyphs: nextGlyphs,
    history: [
      ...project.history,
      { op: 'update-params', detail: Object.keys(patch).sort().join(',') },
    ],
  };

  autoSpaceProject(next, { respectHandEdited: true });
  autoKernProject(next);
  assertValidProject(next);
  return next;
}

/**
 * Derive initial Bold design parameters from a Regular weight's parameters:
 * verticalStem * 1.55 (clamped to 150) and horizontalStem * 1.41 (clamped to 95).
 */
export function boldParams(params: DesignParams): DesignParams {
  return {
    ...params,
    verticalStem: Math.min(150, Math.round(params.verticalStem * 1.55)),
    horizontalStem: Math.min(95, Math.round(params.horizontalStem * 1.41)),
  };
}

/**
 * Reset a single glyph back to the parametric outline generated from the project's
 * current design parameters, preserving all other hand-edited glyphs and manual kerning pairs.
 */
export function resetGlyph(project: FontProject, name: string): FontProject {
  const existing = project.glyphs[name];
  if (!existing) {
    throw new Error(`Glyph "${name}" not found in project`);
  }
  const built = buildParametricGlyph(name, project.metrics, project.params);
  if (!built) {
    throw new Error(`Glyph "${name}" has no parametric generator`);
  }

  const resetEntry: GlyphData = {
    name,
    codepoints: [...existing.codepoints],
    contours: built.contours,
    ...(built.components ? { components: built.components } : {}),
    ...(built.anchors ? { anchors: built.anchors } : {}),
    advanceWidth: built.emptyAdvance ?? 500,
    leftSideBearing: 0,
    rightSideBearing: 0,
    handEdited: false,
  };

  const nextGlyphs: Record<string, GlyphData> = {
    ...project.glyphs,
    [name]: resetEntry,
  };

  const next: FontProject = {
    ...project,
    glyphs: nextGlyphs,
    kerning: {
      pairs: project.kerning.pairs.map((p) => ({ ...p })),
      leftClasses: project.kerning.leftClasses.map((c) => ({ name: c.name, members: [...c.members] })),
      rightClasses: project.kerning.rightClasses.map((c) => ({ name: c.name, members: [...c.members] })),
      classPairs: project.kerning.classPairs.map((cp) => ({ ...cp })),
    },
    history: [...project.history, { op: 'reset-glyph', target: name }],
  };

  autoSpaceProject(next, { respectHandEdited: true });
  autoKernProject(next);
  assertValidProject(next);
  return next;
}

/**
 * Replace a glyph's contours directly (e.g. custom hero letter design) and mark it `handEdited: true`
 * so subsequent global parameter changes preserve it.
 */
export function setCustomGlyph(
  project: FontProject,
  glyphName: string,
  contours: Contour[],
  options?: {
    codepoints?: number[];
    anchors?: Anchor[];
    advanceWidth?: number;
    leftSideBearing?: number;
    rightSideBearing?: number;
  }
): void {
  const existing = project.glyphs[glyphName];
  const clean = finalizeContours(contours, { glyphName, mergeOverlaps: true });
  const box = computeContoursBBox(clean);
  const lsb = options?.leftSideBearing ?? (box ? Math.round(box.minX) : 0);
  const adv =
    options?.advanceWidth ??
    (box ? Math.round(box.maxX + Math.max(20, lsb)) : existing?.advanceWidth ?? 500);
  const rsb = options?.rightSideBearing ?? (box ? Math.round(adv - box.maxX) : 0);

  project.glyphs[glyphName] = {
    name: glyphName,
    codepoints: options?.codepoints ?? existing?.codepoints ?? [],
    contours: clean,
    anchors: options?.anchors ?? existing?.anchors,
    advanceWidth: adv,
    leftSideBearing: lsb,
    rightSideBearing: rsb,
    handEdited: true,
  };
  project.history.push({ op: 'edit-glyph', target: glyphName });
}

export interface StrokeMeasurement {
  /** Measured horizontal span across a vertical stem/flank at mid-height (or null if none). */
  horizontalCutWidth: number | null;
  /** Measured vertical span across a horizontal bar/crown at mid-width (or null if none). */
  verticalCutWidth: number | null;
}

/**
 * Ray-cast horizontal and vertical slices through a glyph's resolved contours
 * to measure actual rendered stroke widths (useful for QA of stem vs curve vs diagonal balance).
 */
export function measureGlyphStroke(
  project: FontProject,
  glyphName: string,
  options?: { yRatio?: number; xRatio?: number }
): StrokeMeasurement {
  const contours = resolveGlyphContours(project, glyphName);
  const box = computeContoursBBox(contours);
  if (!box) return { horizontalCutWidth: null, verticalCutWidth: null };

  const polys = contours.map((c) => flattenContour(c, 24));
  const ySample = box.minY + box.height * (options?.yRatio ?? 0.5);
  const xSample = box.minX + box.width * (options?.xRatio ?? 0.5);

  const hXs: number[] = [];
  const vYs: number[] = [];

  for (const poly of polys) {
    for (let i = 0; i < poly.length; i++) {
      const a = poly[i];
      const b = poly[(i + 1) % poly.length];
      if ((a.y <= ySample && b.y > ySample) || (b.y <= ySample && a.y > ySample)) {
        const t = (ySample - a.y) / (b.y - a.y);
        hXs.push(a.x + t * (b.x - a.x));
      }
      if ((a.x <= xSample && b.x > xSample) || (b.x <= xSample && a.x > xSample)) {
        const t = (xSample - a.x) / (b.x - a.x);
        vYs.push(a.y + t * (b.y - a.y));
      }
    }
  }

  hXs.sort((a, b) => a - b);
  vYs.sort((a, b) => a - b);

  const hSpans: number[] = [];
  for (let i = 0; i + 1 < hXs.length; i += 2) {
    const w = hXs[i + 1] - hXs[i];
    if (w > 2) hSpans.push(w);
  }
  const vSpans: number[] = [];
  for (let i = 0; i + 1 < vYs.length; i += 2) {
    const h = vYs[i + 1] - vYs[i];
    if (h > 2) vSpans.push(h);
  }

  return {
    horizontalCutWidth: hSpans.length > 0 ? Math.round(hSpans[0] * 10) / 10 : null,
    verticalCutWidth: vSpans.length > 0 ? Math.round(vSpans[0] * 10) / 10 : null,
  };
}
