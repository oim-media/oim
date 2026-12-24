/**
 * @license
 * Copyright (c) 2026 Xue Studios LLC
 * SPDX-License-Identifier: Apache-2.0
 */
import type { GridKind } from '@oim-media/font-studio';

export interface EditorGridAndMenuStrings {
  grid: {
    snapToggle: string;
    snapTooltip: string;
    gridLabel: string;
    stepLabel: string;
    kinds: Record<GridKind, string>;
    snapLabels: Record<string, string>;
  };
  contextMenu: {
    ariaLabel: string;
    togglePoint: string;
    deletePoint: string;
    alignToBaseline: string;
    alignToXHeight: string;
    alignToCapHeight: string;
    alignToDescender: string;
    addPointHere: string;
    convertToCurve: string;
    convertToLine: string;
    snapGlyphToGrid: string;
    toggleSnapOn: string;
    toggleSnapOff: string;
    centerView: string;
    autoSpace: string;
    resetLetter: string;
  };
}

export const ES_GRID_STRINGS: EditorGridAndMenuStrings = {
  grid: {
    snapToggle: 'Imán',
    snapTooltip: 'Imantación de precisión (mantén Alt para pausar, Mayús para fijar ángulo)',
    gridLabel: 'Rejilla',
    stepLabel: 'Paso de rejilla',
    kinds: {
      none: 'Sin rejilla',
      rectilinear: 'Rectilínea',
      dots: 'Puntos',
      isometric: 'Isométrica',
      italic: 'Inclinada',
    },
    snapLabels: {
      baseline: 'Base · 0',
      xHeight: 'Minúscula',
      capHeight: 'Mayúscula',
      descender: 'Descendente',
      ascender: 'Ascendente',
      baseOvershoot: 'Sobresalida base',
      xOvershoot: 'Sobresalida min.',
      capOvershoot: 'Sobresalida may.',
      leftBearing: 'Margen izq.',
      rightBearing: 'Margen der.',
      centerX: 'Centro',
      rectilinear: 'Rejilla',
      dots: 'Puntos',
      isometric: 'Isométrica',
      italic: 'Inclinada',
    },
  },
  contextMenu: {
    ariaLabel: 'Acciones de edición de letra',
    togglePoint: 'Cambiar a curva o esquina',
    deletePoint: 'Borrar punto',
    alignToBaseline: 'Alinear a Base (0)',
    alignToXHeight: 'Alinear a Minúscula',
    alignToCapHeight: 'Alinear a Mayúscula',
    alignToDescender: 'Alinear a Descendente',
    addPointHere: 'Añadir punto aquí',
    convertToCurve: 'Convertir tramo en curva',
    convertToLine: 'Convertir tramo en recta',
    snapGlyphToGrid: 'Ajustar toda la letra a la rejilla',
    toggleSnapOn: 'Activar imantación',
    toggleSnapOff: 'Desactivar imantación',
    centerView: 'Centrar vista (100 %)',
    autoSpace: 'Calcular el espacio',
    resetLetter: 'Volver a la letra automática',
  },
};

export const EN_GRID_STRINGS: EditorGridAndMenuStrings = {
  grid: {
    snapToggle: 'Snap',
    snapTooltip: 'Precision snapping (hold Alt to bypass, Shift to lock angle)',
    gridLabel: 'Grid',
    stepLabel: 'Grid step',
    kinds: {
      none: 'No grid',
      rectilinear: 'Square',
      dots: 'Dots',
      isometric: 'Isometric',
      italic: 'Slanted',
    },
    snapLabels: {
      baseline: 'Baseline · 0',
      xHeight: 'x-height',
      capHeight: 'Cap height',
      descender: 'Descender',
      ascender: 'Ascender',
      baseOvershoot: 'Base overshoot',
      xOvershoot: 'x-height overshoot',
      capOvershoot: 'Cap overshoot',
      leftBearing: 'Left bearing',
      rightBearing: 'Right bearing',
      centerX: 'Center',
      rectilinear: 'Grid',
      dots: 'Dot grid',
      isometric: 'Isometric',
      italic: 'Slanted',
    },
  },
  contextMenu: {
    ariaLabel: 'Glyph editor actions',
    togglePoint: 'Toggle curve or corner',
    deletePoint: 'Delete point',
    alignToBaseline: 'Align to Baseline (0)',
    alignToXHeight: 'Align to x-height',
    alignToCapHeight: 'Align to Cap height',
    alignToDescender: 'Align to Descender',
    addPointHere: 'Add point here',
    convertToCurve: 'Convert segment to curve',
    convertToLine: 'Convert segment to line',
    snapGlyphToGrid: 'Snap entire letter to grid',
    toggleSnapOn: 'Enable snapping',
    toggleSnapOff: 'Disable snapping',
    centerView: 'Center view (100 %)',
    autoSpace: 'Calculate spacing',
    resetLetter: 'Reset to automatic letter',
  },
};
