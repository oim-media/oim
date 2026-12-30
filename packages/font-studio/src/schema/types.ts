/**
 * @license
 * Copyright (c) 2026 Xue Studios LLC
 * SPDX-License-Identifier: Apache-2.0
 */

export const SCHEMA_VERSION = 1 as const;
export const UNITS_PER_EM = 1000 as const;

export const FAMILY_NAME_PATTERN = /^[A-Za-z0-9 ]{1,64}$/;

export type CharsetName = 'basic' | 'spanish' | 'latin';
export type FontWeight = 400 | 700;
export type LicenseChoice = 'private' | 'OFL-1.1' | 'CC0-1.0';

export interface Point {
  x: number;
  y: number;
}

export type ContourCommand =
  | { type: 'M'; x: number; y: number }
  | { type: 'L'; x: number; y: number }
  | {
      type: 'C';
      cp1x: number;
      cp1y: number;
      cp2x: number;
      cp2y: number;
      x: number;
      y: number;
    }
  | { type: 'Z' };

export interface Contour {
  commands: ContourCommand[];
}

export interface Anchor {
  name: string;
  x: number;
  y: number;
}

export interface ComponentAnchorRef {
  /** Anchor name on the base glyph (e.g. "top"). */
  base: string;
  /** Anchor name on the attached mark glyph (e.g. "_top"). */
  mark: string;
}

export interface GlyphComponent {
  glyph: string;
  dx?: number;
  dy?: number;
  scaleX?: number;
  scaleY?: number;
  /** Optional anchor attachment relative to the first component in the glyph. */
  anchor?: ComponentAnchorRef;
}

export interface GlyphData {
  name: string;
  codepoints: number[];
  contours: Contour[];
  components?: GlyphComponent[];
  anchors?: Anchor[];
  advanceWidth: number;
  leftSideBearing: number;
  rightSideBearing: number;
  handEdited: boolean;
}

export interface FontMetrics {
  unitsPerEm: 1000;
  ascender: number;
  descender: number;
  capHeight: number;
  xHeight: number;
  lineGap: number;
}

export interface DesignParams {
  /** Primary vertical stem thickness in font units. */
  verticalStem: number;
  /** Primary horizontal bar/curve thickness in font units. */
  horizontalStem: number;
  /** Optical contrast factor (0 = monoline, 0.85 = high contrast). */
  contrast: number;
  /** Serif / terminal flare amount (0 = sans, up to 100 = prominent flared/bracketed serifs). */
  serif: number;
  /** Corner rounding radius in font units (0 = sharp). */
  cornerRadius: number;
  /** Oblique/italic slant angle in degrees (-15 to 25). */
  slant: number;
  /** Optical overshoot for round extremes above cap/x-height and below baseline. */
  overshoot: number;
}

export interface KerningPair {
  left: string;
  right: string;
  value: number;
  manual?: boolean;
}

export interface KerningClass {
  name: string;
  members: string[];
}

export interface KerningClassPair {
  leftClass: string;
  rightClass: string;
  value: number;
}

export interface KerningData {
  pairs: KerningPair[];
  leftClasses: KerningClass[];
  rightClasses: KerningClass[];
  classPairs: KerningClassPair[];
}

export interface LicenseInfo {
  type?: LicenseChoice;
  reservedFontName?: string;
}

export interface HistoryEntry {
  op: string;
  target?: string;
  detail?: string;
}

export interface FontProject {
  schemaVersion: 1;
  familyName: string;
  styleName: string;
  weight: FontWeight;
  italic: boolean;
  charset: CharsetName;
  metrics: FontMetrics;
  params: DesignParams;
  glyphs: Record<string, GlyphData>;
  kerning: KerningData;
  /**
   * Glyphs that connect to their neighbours, as in a joined script. Between two of
   * them there is no kerning and no minimum gap: their margins alone place them.
   */
  joined?: string[];
  author: string;
  license?: LicenseInfo;
  history: HistoryEntry[];
}
