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
  roundContoursToIntegers,
  scaleContours,
  translateContours,
  type BBox,
} from './contours.js';
import { finalizeContours, unionAllContours } from './boolean.js';
import { fitDrawnN } from './drawn-n.js';
import { COMPONENT_HELPER_GLYPHS, buildParametricGlyph, type BuiltGlyph } from './alphabet-glyphs.js';
import { autoSpaceProject, isAccentedComposite, type GlyphMargins } from '../spacing/metrics.js';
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
  /**
   * Letters drawn by hand, by glyph name. They take their place before the rest is
   * built, so their generator never has to succeed, and are spaced like the others.
   */
  drawnGlyphs?: Record<string, Contour[]>;
  /** Side bearings that replace the computed ones, by glyph name. Accented letters follow their base. */
  margins?: Record<string, GlyphMargins>;
  /** Glyphs that connect to their neighbours (`FontProject.joined`). Their accented letters connect too. */
  joined?: readonly string[];
  /** The font has no small letters: typing one gives its capital. */
  capitalsOnly?: boolean;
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

function toGlyphData(name: string, codepoints: number[], built: BuiltGlyph): GlyphData {
  return {
    name,
    codepoints,
    contours: built.contours,
    ...(built.components ? { components: built.components } : {}),
    ...(built.anchors ? { anchors: built.anchors } : {}),
    advanceWidth: built.emptyAdvance ?? 500,
    leftSideBearing: 0,
    rightSideBearing: 0,
    handEdited: false,
  };
}

/** `drawn` names the glyphs that a hand drawing replaces: one whose generator fails is left empty. */
function buildAllBaseGlyphs(
  charset: CharsetName,
  metrics: FontMetrics,
  params: DesignParams,
  drawn: ReadonlySet<string> = new Set()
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
    let built: BuiltGlyph | null;
    try {
      built = buildParametricGlyph(name, metrics, params);
    } catch (err) {
      if (!drawn.has(name)) throw err;
      built = { contours: [] };
    }
    if (!built) continue;
    glyphs[name] = toGlyphData(name, codepointsByName.get(name) ?? [], built);
  }

  return glyphs;
}

/** Everything of a new project but its kerning. */
function buildSpacedProject(options: CreateProjectOptions, optional: ReadonlySet<string>): FontProject {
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

  const drawnGlyphs = Object.entries(options.drawnGlyphs ?? {});
  const glyphs = buildAllBaseGlyphs(charset, metrics, params, optional);
  if (options.capitalsOnly) giveSmallLettersToCapitals(glyphs);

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

  for (const [name, contours] of drawnGlyphs) {
    if (!Object.hasOwn(glyphs, name)) throw new Error(`Glyph "${name}" is not in the "${charset}" charset`);
    setCustomGlyph(project, name, contours);
  }

  if (options.joined && options.joined.length > 0) {
    const joined = new Set(options.joined);
    for (const g of Object.values(glyphs)) if (isAccentedComposite(g) && joined.has(g.components![0].glyph)) joined.add(g.name);
    project.joined = [...joined].sort();
  }

  autoSpaceProject(project, { respectHandEdited: false, margins: options.margins });
  return project;
}

/**
 * Create a complete, editable, auto-spaced and auto-kerned FontProject
 * from global design parameters and a target charset.
 */
export function createFontProject(options: CreateProjectOptions): FontProject {
  const project = buildSpacedProject(options, new Set(Object.keys(options.drawnGlyphs ?? {})));
  autoKernProject(project);
  assertValidProject(project);
  return project;
}

/**
 * The outlines that a set of parameters gives to some glyphs, so that a letter can come from
 * other parameters than the rest of its font. Only the glyphs asked for have to succeed.
 */
export function generateOutlines(
  names: readonly string[],
  options: Pick<CreateProjectOptions, 'charset' | 'weight' | 'metrics' | 'params'>
): Record<string, Contour[]> {
  const charset = options.charset ?? 'basic';
  const all = [...COMPONENT_HELPER_GLYPHS, ...getCharsetEntries(charset).map((e) => e.glyphName)];
  const project = buildSpacedProject({ ...options, familyName: 'Outlines', author: 'Outlines' }, new Set(['.notdef', ...all]));
  assertValidProject(project);
  return Object.fromEntries(
    names.map((name) => {
      const contours = resolveGlyphContours(project, name);
      if (contours.length === 0) throw new Error(`Glyph "${name}" cannot be generated with these parameters`);
      return [name, contours];
    })
  );
}

/** `a` types `A`. A small letter without a capital in the charset, such as `ß`, stays. */
function giveSmallLettersToCapitals(glyphs: Record<string, GlyphData>): void {
  const owner = new Map(Object.values(glyphs).flatMap((g) => g.codepoints.map((cp) => [cp, g] as const)));
  for (const [cp, small] of owner) {
    const char = String.fromCodePoint(cp);
    const upper = char.toUpperCase();
    if (upper === char || [...upper].length !== 1) continue;
    const capital = owner.get(upper.codePointAt(0)!);
    if (!capital) continue;
    capital.codepoints = [...capital.codepoints, cp];
    small.codepoints = small.codepoints.filter((c) => c !== cp);
  }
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
  const handEdited = Object.values(project.glyphs).filter((g) => g.handEdited).map((g) => g.name);
  const rebuilt = buildAllBaseGlyphs(project.charset, project.metrics, nextParams, new Set(handEdited));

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

  if (next.glyphs.n?.handEdited) refreshLettersFromN(next);
  autoSpaceProject(next, { respectHandEdited: true });
  autoKernProject(next);
  assertValidProject(next);
  return next;
}

/** Letters generated from the outline of `n`. */
export const LETTERS_FROM_N: readonly string[] = ['h', 'm', 'u'];

/**
 * Rebuild `h`, `m` and `u` after `n` changes, unless they are hand-edited themselves.
 * From a hand-drawn `n`, `h` takes a stem as wide as the drawn one and `m` repeats the
 * drawn arch. A letter that the drawing cannot give keeps its generated shape, and
 * `validateFont` warns of it.
 */
export function refreshLettersFromN(project: FontProject): void {
  const n = project.glyphs.n;
  if (!n) return;
  const { metrics, params } = project;
  const fresh = (name: string) =>
    toGlyphData(name, [...(project.glyphs[name]?.codepoints ?? [])], buildParametricGlyph(name, metrics, params)!);

  const parts = n.handEdited ? fitDrawnN(n.contours, metrics, params) : null;
  const hstem = fresh('hstem');
  const nArch = fresh('nArch');
  if (parts) {
    // Both parts are in the coordinates of `n`, so they join it at one shared point.
    const fit = (part: Contour | null, helper: GlyphData, anchor: string, mark: string) => {
      if (!part) return;
      helper.contours = roundContoursToIntegers([part]);
      helper.anchors = [{ name: mark, x: 0, y: 0 }];
      n.anchors = [...(n.anchors ?? []).filter((a) => a.name !== anchor), { name: anchor, x: 0, y: 0 }];
    };
    fit(parts.ascender, hstem, 'stemTop', '_stemTop');
    fit(parts.secondArch, nArch, 'rightStem', '_mJoin');
  }
  project.glyphs.hstem = hstem;
  project.glyphs.nArch = nArch;

  const spaced = (glyphs: GlyphData[]): FontProject => {
    const scope = { ...project, glyphs: Object.fromEntries(glyphs.map((g) => [g.name, g])) };
    autoSpaceProject(scope, { respectHandEdited: true });
    return scope;
  };
  const joins: Record<string, boolean> = {
    h: Boolean(parts?.ascender),
    m: Boolean(parts?.secondArch),
    u: Boolean(parts),
  };
  for (const name of LETTERS_FROM_N) {
    const existing = project.glyphs[name];
    if (!existing || existing.handEdited) continue;
    if (!n.handEdited || joins[name]) {
      try {
        const scope = spaced([n, hstem, nArch, fresh(name)]);
        // One outline means that every part met the drawing.
        if (resolveGlyphContours(scope, name).length === 1) {
          project.glyphs[name] = scope.glyphs[name];
          continue;
        }
      } catch {
        // The outlines cannot be merged cleanly.
      }
    }
    const scope = spaced([fresh('n'), fresh('hstem'), fresh('nArch'), fresh(name)]);
    const { components: _, ...own } = scope.glyphs[name];
    project.glyphs[name] = { ...own, contours: resolveGlyphContours(scope, name) };
  }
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

  const nextGlyphs: Record<string, GlyphData> = {
    ...project.glyphs,
    [name]: toGlyphData(name, [...existing.codepoints], built),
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

  if (name === 'n' || (LETTERS_FROM_N.includes(name) && next.glyphs.n?.handEdited)) refreshLettersFromN(next);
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
  const oldBox = existing && computeContoursBBox(resolveGlyphContours(project, glyphName));
  const lsb = options?.leftSideBearing ?? (box ? Math.round(box.minX) : 0);
  const adv =
    options?.advanceWidth ??
    (box ? Math.round(box.maxX + Math.max(20, lsb)) : existing?.advanceWidth ?? 500);
  const rsb = options?.rightSideBearing ?? (box ? Math.round(adv - box.maxX) : 0);

  project.glyphs[glyphName] = {
    name: glyphName,
    codepoints: options?.codepoints ?? existing?.codepoints ?? [],
    contours: clean,
    anchors: options?.anchors ?? anchorsForDrawing(existing?.anchors, oldBox ?? null, box),
    advanceWidth: adv,
    leftSideBearing: lsb,
    rightSideBearing: rsb,
    handEdited: true,
  };
  project.history.push({ op: 'edit-glyph', target: glyphName });
  if (glyphName === 'n') refreshLettersFromN(project);
}

/** Accents keep their height and their place across the letter, whatever its width and wherever it was drawn. */
function anchorsForDrawing(anchors: Anchor[] | undefined, from: BBox | null, to: BBox | null): Anchor[] | undefined {
  if (!to) return anchors;
  if (!from) {
    const x = Math.round((to.minX + to.maxX) / 2);
    return [
      { name: 'top', x, y: Math.round(to.maxY + 40) },
      { name: 'bottom', x, y: Math.round(to.minY) },
    ];
  }
  if (from.width <= 0) return anchors;
  return anchors?.map((a) => ({ ...a, x: Math.round(to.minX + ((a.x - from.minX) * to.width) / from.width) }));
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
