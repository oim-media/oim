/**
 * @license
 * Copyright (c) 2026 Xue Studios LLC
 * SPDX-License-Identifier: Apache-2.0
 */
/** Ported from the SVG Studio prototype (src/engine/canvasPresets.ts). */

export type CanvasBackdrop = 'checkerboard' | 'dark' | 'light' | 'oim_light' | 'oim_dark' | 'oim_high_contrast';

export type CanvasPresetId =
  | 'ui-icon-24'
  | 'icon-64'
  | 'sticker-512'
  | 'lettering-800x240'
  | 'oim-square-1080'
  | 'oim-poster-4x5'
  | 'oim-wide-16x9';

export interface CanvasPreset {
  id: CanvasPresetId;
  name: string;
  shortLabel: string;
  width: number;
  height: number;
  category: 'icon' | 'graphic' | 'oim';
  recommendedSnap?: boolean;
  recommendedGridStep?: number;
  recommendedOutline?: boolean;
}

export const CANVAS_PRESETS: CanvasPreset[] = [
  {
    id: 'ui-icon-24',
    name: 'Icono UI estándar',
    shortLabel: '24 × 24',
    width: 24,
    height: 24,
    category: 'icon',
    recommendedSnap: true,
    recommendedGridStep: 1,
    recommendedOutline: true,
  },
  {
    id: 'icon-64',
    name: 'Icono detallado',
    shortLabel: '64 × 64',
    width: 64,
    height: 64,
    category: 'icon',
    recommendedSnap: true,
    recommendedGridStep: 2,
    recommendedOutline: true,
  },
  {
    id: 'sticker-512',
    name: 'Sticker / Insignia',
    shortLabel: '512 × 512',
    width: 512,
    height: 512,
    category: 'graphic',
  },
  {
    id: 'lettering-800x240',
    name: 'Titular / Lettering',
    shortLabel: '800 × 240',
    width: 800,
    height: 240,
    category: 'graphic',
  },
  {
    id: 'oim-square-1080',
    name: 'Cuadrado OIM (1:1)',
    shortLabel: '1080 × 1080',
    width: 1080,
    height: 1080,
    category: 'oim',
  },
  {
    id: 'oim-poster-4x5',
    name: 'Póster OIM (4:5)',
    shortLabel: '1080 × 1350',
    width: 1080,
    height: 1350,
    category: 'oim',
  },
  {
    id: 'oim-wide-16x9',
    name: 'Panorámico OIM (16:9)',
    shortLabel: '1920 × 1080',
    width: 1920,
    height: 1080,
    category: 'oim',
  },
];

export type CanvasResizeMode = 'crop' | 'scale';

export type CanvasAnchor9 =
  | 'nw'
  | 'n'
  | 'ne'
  | 'w'
  | 'c'
  | 'e'
  | 'sw'
  | 's'
  | 'se';

export type NewDocumentStartMode =
  | 'empty'
  | 'outline_template'
  | 'sample_lettering'
  | 'sample_icon';

export interface NewDocumentOptions {
  width?: number;
  height?: number;
  preset?: CanvasPresetId;
  startMode?: NewDocumentStartMode;
  backdrop?: CanvasBackdrop;
  id?: string;
  responsiveMode?: boolean;
}

export interface ResizeCanvasOptions {
  width: number;
  height: number;
  mode?: CanvasResizeMode;
  anchor?: CanvasAnchor9;
  decimalPrecision?: number;
}

export function findCanvasPreset(id?: string): CanvasPreset | undefined {
  if (!id) return undefined;
  return CANVAS_PRESETS.find((p) => p.id === id);
}
