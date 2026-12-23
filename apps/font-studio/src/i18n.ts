/**
 * @license
 * Copyright (c) 2026 Xue Studios LLC
 * SPDX-License-Identifier: Apache-2.0
 */
import type { AdjustableParamKey } from './document';

export type Locale = 'es' | 'en';

export interface StudioStrings {
  appName: string;
  weightGroupLabel: string;
  regular: string;
  bold: string;
  undo: string;
  redo: string;
  exportButton: string;
  exportSoonTooltip: string;
  savedInBrowser: string;
  saving: string;
  saveErrorPrefix: string;
  noWarnings: string;
  warningsCount: (n: number) => string;
  sizeLabel: string;
  proofInputLabel: string;
  settingsTitle: string;
  resetParams: string;
  handEditedNote: (n: number) => string;
  viewLetter: string;
  engineErrorTitle: (glyph: string | null) => string;
  engineErrorKept: string;
  workerFailedTitle: string;
  retryButton: string;
  loadingFont: string;
  paramValueLabel: (label: string) => string;
  editor: {
    allLetters: string;
    toolMove: string;
    toolAdd: string;
    toolToggle: string;
    toolDelete: string;
    letterTitle: (ch: string) => string;
    leftBearing: string;
    rightBearing: string;
    pointTitle: string;
    autoSpace: string;
    pasteSvg: string;
    pasteSvgPlaceholder: string;
    applySvg: string;
    cancel: string;
    resetLetter: string;
    handDrawnNote: string;
    followsBase: (baseCh: string) => string;
    editBase: (baseCh: string) => string;
    detachFromBase: (baseCh: string) => string;
    metricCap: string;
    metricXHeight: string;
    metricBaseline: string;
    metricDescender: string;
    desktopOnlyNotice: string;
    zoomLabel: string;
  };
  kerning: {
    pairLabel: (left: string, right: string) => string;
    valueLabel: string;
    autoButton: string;
    manualBadge: string;
  };
  sections: {
    uppercase: string;
    lowercase: string;
    figures: string;
    symbols: string;
  };
  params: Record<AdjustableParamKey, string>;
  savedFontsTitle: string;
  newFont: string;
  renameFont: string;
  deleteFont: string;
  familyNameLabel: string;
  close: string;
  warningMessages: Record<string, string>;
}

const ES: StudioStrings = {
  appName: 'Font Studio',
  weightGroupLabel: 'Peso',
  regular: 'Normal',
  bold: 'Negrita',
  undo: 'Deshacer',
  redo: 'Rehacer',
  exportButton: 'Exportar',
  exportSoonTooltip: 'Disponible en el hito 3',
  savedInBrowser: 'Guardado en este navegador',
  saving: 'Guardando…',
  saveErrorPrefix: 'No se pudo guardar:',
  noWarnings: 'Sin avisos',
  warningsCount: (n) => (n === 1 ? '1 aviso' : `${n} avisos`),
  sizeLabel: 'Tamaño',
  proofInputLabel: 'Texto de prueba',
  settingsTitle: 'Ajustes',
  resetParams: 'Volver a los valores iniciales',
  handEditedNote: (n) =>
    n === 1
      ? '1 letra dibujada a mano. Los ajustes no la cambian.'
      : `${n} letras dibujadas a mano. Los ajustes no las cambian.`,
  viewLetter: 'Ver la letra',
  engineErrorTitle: (glyph) =>
    glyph
      ? `No se pudo calcular la letra «${glyph}».`
      : 'No se pudo calcular esta combinación de ajustes.',
  engineErrorKept: 'Se conserva la última fuente válida.',
  workerFailedTitle: 'No se pudo iniciar el motor de fuentes en segundo plano.',
  retryButton: 'Reintentar',
  loadingFont: 'Preparando fuente…',
  paramValueLabel: (label) => `Valor de ${label}`,
  editor: {
    allLetters: 'Todas las letras',
    toolMove: 'Mover',
    toolAdd: 'Añadir punto',
    toolToggle: 'Curva o esquina',
    toolDelete: 'Borrar punto',
    letterTitle: (ch) => `Letra ${ch}`,
    leftBearing: 'Espacio izquierdo',
    rightBearing: 'Espacio derecho',
    pointTitle: 'Punto',
    autoSpace: 'Calcular el espacio',
    pasteSvg: 'Pegar un trazado SVG',
    pasteSvgPlaceholder: 'Pega un atributo d de SVG (ej. M40 0 L40 700 L200 700 Z)',
    applySvg: 'Aplicar trazado',
    cancel: 'Cancelar',
    resetLetter: 'Volver a la letra automática',
    handDrawnNote: 'Dibujada a mano. Los ajustes generales ya no la cambian.',
    followsBase: (baseCh) => `Sigue a la letra «${baseCh}».`,
    editBase: (baseCh) => `Editar «${baseCh}»`,
    detachFromBase: (baseCh) => `Separar de «${baseCh}»`,
    metricCap: 'Mayúscula',
    metricXHeight: 'Minúscula',
    metricBaseline: 'Base',
    metricDescender: 'Descendente',
    desktopOnlyNotice: 'El editor de puntos requiere una pantalla de al menos 768 px.',
    zoomLabel: 'Ampliación',
  },
  kerning: {
    pairLabel: (left, right) => `Espacio entre ${left} y ${right}`,
    valueLabel: 'Ajuste del par',
    autoButton: 'Automático',
    manualBadge: 'Manual',
  },
  sections: {
    uppercase: 'Mayúsculas',
    lowercase: 'Minúsculas',
    figures: 'Números',
    symbols: 'Signos',
  },
  params: {
    verticalStem: 'Grosor vertical',
    horizontalStem: 'Grosor horizontal',
    contrast: 'Contraste',
    serif: 'Remates',
    cornerRadius: 'Esquinas',
    slant: 'Inclinación',
  },
  savedFontsTitle: 'Fuentes guardadas',
  newFont: 'Nueva fuente',
  renameFont: 'Renombrar',
  deleteFont: 'Borrar',
  familyNameLabel: 'Nombre de la fuente',
  close: 'Cerrar',
  warningMessages: {
    'thin-stroke': 'un trazo queda más fino que el resto.',
    'join-step': 'hay un escalón brusco en una unión.',
    'curve-kink': 'una curva hace un quiebro inesperado.',
    'tiny-fragment': 'queda un fragmento diminuto en el contorno.',
    'stroke-inconsistency': 'el grosor difiere demasiado del resto.',
    'metrics-clipping': 'la letra sobresale de las métricas.',
    'mark-position': 'el acento o signo está fuera de altura.',
    'broken-stem': 'el asta aparece cortada.',
  },
};

const EN: StudioStrings = {
  appName: 'Font Studio',
  weightGroupLabel: 'Weight',
  regular: 'Regular',
  bold: 'Bold',
  undo: 'Undo',
  redo: 'Redo',
  exportButton: 'Export',
  exportSoonTooltip: 'Available in milestone 3',
  savedInBrowser: 'Saved in this browser',
  saving: 'Saving…',
  saveErrorPrefix: 'Could not save:',
  noWarnings: 'No warnings',
  warningsCount: (n) => (n === 1 ? '1 warning' : `${n} warnings`),
  sizeLabel: 'Size',
  proofInputLabel: 'Proof text',
  settingsTitle: 'Settings',
  resetParams: 'Reset to defaults',
  handEditedNote: (n) =>
    n === 1
      ? '1 hand-drawn letter. Global settings will not change it.'
      : `${n} hand-drawn letters. Global settings will not change them.`,
  viewLetter: 'View letter',
  engineErrorTitle: (glyph) =>
    glyph
      ? `Could not compute letter "${glyph}".`
      : 'Could not compute this parameter combination.',
  engineErrorKept: 'The last valid font was kept.',
  workerFailedTitle: 'The background font engine could not be started.',
  retryButton: 'Retry',
  loadingFont: 'Preparing font…',
  paramValueLabel: (label) => `${label} value`,
  editor: {
    allLetters: 'All letters',
    toolMove: 'Move',
    toolAdd: 'Add point',
    toolToggle: 'Curve or corner',
    toolDelete: 'Delete point',
    letterTitle: (ch) => `Letter ${ch}`,
    leftBearing: 'Left sidebearing',
    rightBearing: 'Right sidebearing',
    pointTitle: 'Point',
    autoSpace: 'Calculate spacing',
    pasteSvg: 'Paste an SVG path',
    pasteSvgPlaceholder: 'Paste an SVG d path (e.g. M40 0 L40 700 L200 700 Z)',
    applySvg: 'Apply path',
    cancel: 'Cancel',
    resetLetter: 'Reset to automatic letter',
    handDrawnNote: 'Hand-drawn. Global settings no longer change it.',
    followsBase: (baseCh) => `Follows letter "${baseCh}".`,
    editBase: (baseCh) => `Edit "${baseCh}"`,
    detachFromBase: (baseCh) => `Detach from "${baseCh}"`,
    metricCap: 'Cap height',
    metricXHeight: 'x-height',
    metricBaseline: 'Baseline',
    metricDescender: 'Descender',
    desktopOnlyNotice: 'The point editor requires a screen at least 768 px wide.',
    zoomLabel: 'Zoom',
  },
  kerning: {
    pairLabel: (left, right) => `Kerning between ${left} and ${right}`,
    valueLabel: 'Pair adjustment',
    autoButton: 'Auto',
    manualBadge: 'Manual',
  },
  sections: {
    uppercase: 'Uppercase',
    lowercase: 'Lowercase',
    figures: 'Figures',
    symbols: 'Symbols',
  },
  params: {
    verticalStem: 'Vertical stem',
    horizontalStem: 'Horizontal stem',
    contrast: 'Contrast',
    serif: 'Serifs',
    cornerRadius: 'Corners',
    slant: 'Slant',
  },
  savedFontsTitle: 'Saved fonts',
  newFont: 'New font',
  renameFont: 'Rename',
  deleteFont: 'Delete',
  familyNameLabel: 'Font name',
  close: 'Close',
  warningMessages: {
    'thin-stroke': 'a stroke is thinner than the rest.',
    'join-step': 'there is a sharp notch at a join.',
    'curve-kink': 'a curve has an unexpected kink.',
    'tiny-fragment': 'a tiny fragment remains in the outline.',
    'stroke-inconsistency': 'stroke weight differs from the rest.',
    'metrics-clipping': 'glyph extends outside vertical metrics.',
    'mark-position': 'mark sits outside expected height.',
    'broken-stem': 'vertical stem is broken.',
  },
};

export function detectLocale(): Locale {
  if (typeof window !== 'undefined') {
    const param = new URLSearchParams(window.location.search).get('lang');
    if (param === 'en' || param === 'es') return param;
  }
  if (typeof navigator !== 'undefined' && typeof navigator.language === 'string') {
    return navigator.language.toLowerCase().startsWith('en') ? 'en' : 'es';
  }
  return 'es';
}

export function getStrings(locale: Locale): StudioStrings {
  return locale === 'en' ? EN : ES;
}

export function formatParamValue(value: number, decimals: number, locale: Locale, unit?: string): string {
  const fixed = decimals > 0 ? value.toFixed(decimals) : String(Math.round(value));
  const localized = locale === 'es' ? fixed.replace('.', ',') : fixed;
  return unit ? `${localized}${unit}` : localized;
}

export function parseLocalizedNumber(raw: string): number {
  const cleaned = raw.replace(/[°\s]/g, '').replace(',', '.');
  return Number(cleaned);
}
