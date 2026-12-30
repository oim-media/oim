/**
 * @license
 * Copyright (c) 2026 Xue Studios LLC
 * SPDX-License-Identifier: Apache-2.0
 */
import type { AdjustableParamKey } from './document';
import {
  EN_GRID_STRINGS,
  ES_GRID_STRINGS,
  type EditorGridAndMenuStrings,
} from './i18n-editor-grid';
import {
  EN_EXPORT_STRINGS,
  ES_EXPORT_STRINGS,
  translateExportFailure,
  type ExportAndFileStrings,
} from './i18n-export';

import { EN_AGENT_STRINGS, ES_AGENT_STRINGS, type AgentStrings } from './i18n-agent';

export { translateExportFailure };

export type Locale = 'es' | 'en';

export interface StudioStrings extends ExportAndFileStrings, EditorGridAndMenuStrings, AgentStrings {
  appName: string;
  weightGroupLabel: string;
  regular: string;
  bold: string;
  undo: string;
  redo: string;
  exportButton: string;
  about: {
    title: string;
    intro: string;
    yourFonts: string;
    comparedWith: (n: number) => string;
    source: string;
    licenses: string;
    terms: string;
    privacy: string;
  };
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
    toolsLabel: string;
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
    svgErrors: {
      empty: string;
      noContours: string;
      openContour: string;
      mustStartWithM: string;
      unexpectedChar: string;
      incomplete: string;
      limits: string;
      fontPayload: string;
      invalid: string;
    };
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
  switchToDark: string;
  switchToLight: string;
  warningMessages: Record<string, string>;
}

const ES: StudioStrings = {
  ...ES_EXPORT_STRINGS,
  ...ES_GRID_STRINGS,
  ...ES_AGENT_STRINGS,
  appName: 'Font Studio',
  weightGroupLabel: 'Peso',
  regular: 'Normal',
  bold: 'Negrita',
  undo: 'Deshacer',
  redo: 'Rehacer',
  exportButton: 'Exportar',
  about: {
    title: 'Acerca de y licencias',
    intro: 'Editor de fuentes gratuito de Xue Studios LLC, de código abierto con licencia Apache-2.0.',
    yourFonts:
      'Las fuentes que diseñas son tuyas y se guardan en este navegador. Eliges su licencia al exportarlas.',
    comparedWith: (n) => `Fuentes libres con las que se compara cada fuente antes de exportarla (${n})`,
    source: 'Código en GitHub',
    licenses: 'Licencias de terceros',
    terms: 'Términos',
    privacy: 'Privacidad',
  },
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
    toolsLabel: 'Herramientas de punto',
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
    svgErrors: {
      empty: 'El trazado SVG está vacío.',
      noContours: 'El trazado SVG no contiene contornos.',
      openContour: 'Todos los contornos deben estar cerrados con Z.',
      mustStartWithM: 'El trazado SVG debe empezar por M o m.',
      unexpectedChar: 'El trazado SVG contiene un carácter no válido.',
      incomplete: 'El trazado SVG tiene un comando incompleto o faltan coordenadas.',
      limits: 'El trazado SVG supera los límites admitidos.',
      fontPayload: 'No se permite pegar archivos de fuentes.',
      invalid: 'No se pudo leer el trazado SVG.',
    },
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
  switchToDark: 'Cambiar a modo oscuro',
  switchToLight: 'Cambiar a modo claro',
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
  ...EN_EXPORT_STRINGS,
  ...EN_GRID_STRINGS,
  ...EN_AGENT_STRINGS,
  appName: 'Font Studio',
  weightGroupLabel: 'Weight',
  regular: 'Regular',
  bold: 'Bold',
  undo: 'Undo',
  redo: 'Redo',
  exportButton: 'Export',
  about: {
    title: 'About and licences',
    intro: 'Free font editor by Xue Studios LLC, open source under the Apache-2.0 licence.',
    yourFonts:
      'The fonts you design are yours and stay in this browser. You choose their licence when you export them.',
    comparedWith: (n) => `Open fonts each font is compared with before export (${n})`,
    source: 'Source on GitHub',
    licenses: 'Third-party licences',
    terms: 'Terms',
    privacy: 'Privacy',
  },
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
    toolsLabel: 'Point tools',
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
    svgErrors: {
      empty: 'The SVG path is empty.',
      noContours: 'The SVG path contains no contours.',
      openContour: 'Every contour must be closed with Z.',
      mustStartWithM: 'The SVG path must start with M or m.',
      unexpectedChar: 'The SVG path contains an invalid character.',
      incomplete: 'The SVG path has an incomplete command or missing numbers.',
      limits: 'The SVG path exceeds the supported limits.',
      fontPayload: 'Pasting font files is not allowed.',
      invalid: 'Could not read the SVG path.',
    },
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
  switchToDark: 'Switch to dark mode',
  switchToLight: 'Switch to light mode',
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

/**
 * Translate raw engine SVG path parse / font-sniff errors by error category.
 */
export function translateSvgPathError(err: unknown, strings: StudioStrings): string {
  const msg = err instanceof Error ? err.message : String(err ?? '');
  const e = strings.editor.svgErrors;
  if (/font-face|font file|imported font|binary font|font payload/i.test(msg)) return e.fontPayload;
  if (/Path data is empty/i.test(msg)) return e.empty;
  if (/must start with 'M'/i.test(msg)) return e.mustStartWithM;
  if (/Unexpected (?:character|token)/i.test(msg)) return e.unexpectedChar;
  if (/missing parameters|Expected number|Trailing comma|Expected arc flag/i.test(msg)) {
    return e.incomplete;
  }
  if (/Non-finite|exceeds limit|Point count exceeds|Path length/i.test(msg)) return e.limits;
  if (/closed with Z|not closed/i.test(msg)) return e.openContour;
  return e.invalid;
}
