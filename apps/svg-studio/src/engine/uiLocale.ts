/**
 * @license
 * Copyright (c) 2026 Xue Studios LLC
 * SPDX-License-Identifier: Apache-2.0
 */
export type UiLocale = 'es' | 'en';

export const SUPPORTED_UI_LOCALES: readonly UiLocale[] = ['es', 'en'];
export const UI_LOCALE_STORAGE_KEY = 'oim-svg-studio-locale';

/** Normalize any input strictly to 'es' or 'en' (no other UI languages). */
export function normalizeUiLocale(value: unknown): UiLocale {
  if (typeof value === 'string') {
    const lower = value.trim().toLowerCase();
    if (lower === 'en' || lower.startsWith('en-')) return 'en';
    if (lower === 'es' || lower.startsWith('es-')) return 'es';
  }
  return 'es';
}

export function toggleUiLocale(locale: UiLocale): UiLocale {
  return locale === 'es' ? 'en' : 'es';
}

interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

function getSafeStorage(storage?: StorageLike): StorageLike | null {
  if (storage) return storage;
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      return window.localStorage;
    }
  } catch {
    // ignore storage access errors
  }
  return null;
}

export function readStoredUiLocale(storage?: StorageLike): UiLocale {
  const store = getSafeStorage(storage);
  if (!store) return 'es';
  try {
    return normalizeUiLocale(store.getItem(UI_LOCALE_STORAGE_KEY));
  } catch {
    return 'es';
  }
}

export function persistUiLocale(locale: UiLocale, storage?: StorageLike): void {
  const store = getSafeStorage(storage);
  if (!store) return;
  try {
    store.setItem(UI_LOCALE_STORAGE_KEY, locale);
  } catch {
    // ignore quota / privacy mode errors
  }
}

export function applyUiLocaleToDocument(locale: UiLocale): void {
  if (typeof document === 'undefined') return;
  document.documentElement.lang = locale;
}

export const UI_COPY = {
  es: {
    // TopBar
    undo: 'Deshacer',
    redo: 'Rehacer',
    newDoc: 'Nuevo',
    importSvg: 'Importar .svg',
    vectorize: 'Vectorizar imagen',
    canonical: 'Canónico v1',
    auditSafe: 'Seguro',
    auditWarn: 'Avisos',
    auditError: 'Error',
    auditTitle: 'Ver auditoría de seguridad y compatibilidad',
    themeToLight: 'Claro',
    themeToDark: 'Oscuro',
    themeToLightAria: 'Cambiar a tema claro',
    themeToDarkAria: 'Cambiar a tema oscuro',
    agentApi: 'API Agentes',
    pluginCommit: 'Cargar en OIM',
    exportSvg: 'Exportar SVG',
    // Left panel tabs
    tabLayers: 'Capas',
    tabCreate: 'Crear',
    tabXml: 'XML / AST',
    subLettering: 'Lettering',
    subIcons: 'Iconos',
    subTextures: 'Texturas',
    group: 'Agrupar',
    ungroup: 'Desagrupar',
    emptyLayers: 'Sin capas todavía. Dibuja en el lienzo, crea lettering/iconos o importa un .svg.',
    doubleClickRename: 'Doble clic en capa para renombrar id',
    rootCount: 'raíz',
    applyXml: 'Sanitizar y aplicar XML al lienzo',
    hardenFilters: 'Endurecer filtros para Safari (sRGB)',
    // Canvas toolbar
    backdropAria: 'Fondo del lienzo',
    backdropChecker: 'Transparencia',
    backdropDark: 'Oscuro',
    backdropLight: 'Claro',
    backdropLightPalette: 'Paleta clara',
    backdropDarkPalette: 'Paleta oscura',
    backdropHighContrast: 'Alto contraste',
    rulers: 'Reglas',
    guides: 'Guías',
    wireframe: 'Wireframe',
    snap: 'Snap',
    pivot: 'Pivote',
    // Right panel tabs
    tabInspector: 'Inspector',
    tabAudit: 'Auditor',
    tabAgent: 'Agente',
    tabOutput: 'Salida',
    scopeGlobal: 'Documento <svg> Global',
    scopeLayerNone: 'Capa (ninguna)',
    combineTitle: 'Combinar formas',
    combineUnite: 'Unir',
    combineSubtract: 'Restar',
    combineIntersect: 'Intersecar',
    combineProblem_few: 'Selecciona dos o más formas.',
    combineProblem_parents: 'Las formas están en grupos distintos. Ponlas en el mismo grupo.',
    combineProblem_locked: 'Hay una capa bloqueada. Desbloquéala para combinarla.',
    combineProblem_hidden: 'Hay una capa oculta. Muéstrala para combinarla.',
    combineProblem_effects: 'Una capa tiene un recorte, una máscara o un filtro. Quítalo para combinarla.',
    combineProblem_open: 'Las líneas y los trazados abiertos sin relleno no tienen superficie que combinar.',
    combineProblem_empty: 'No queda ninguna superficie, así que no se ha cambiado nada.',
    combineProblem_failed: 'No se pudieron combinar estas formas. No se ha cambiado nada.',
    repeatTitle: 'Repetir',
    repeatCopies: 'Copias',
    repeatStepX: 'Paso X',
    repeatStepY: 'Paso Y',
    repeatRotate: 'Giro por copia °',
    repeatScale: 'Tamaño final %',
    repeatOpacity: 'Opacidad final %',
    repeatColor: 'Color de la última copia',
    repeatRing: 'En anillo, alrededor del centro del lienzo',
    repeatAtCenter: 'La capa ya está en el centro, así que las copias girarán en su sitio. Apártala del centro para hacer el anillo.',
    repeatApply: 'Repetir capa',
    viewBoxTitle: 'viewBox y Dimensiones',
    normalizeZero: 'Normalizar a 0 0',
    fitContent: 'Ajustar al contenido',
    responsiveMode: 'Modo responsive (omitir width/height)',
    paintSection: 'Pintura heredada y paleta',
    cssVarHint: 'Aplicar variable CSS a color:',
    layerIdentity: 'Identidad y semántica',
    auditSection: 'Auditoría y peso',
    auditZeroIssues: 'Sin errores ni advertencias.',
    outputTitle: 'SVG limpio',
    copySvg: 'Copiar SVG',
    copied: 'Copiado',
    downloadSvg: 'Descargar .svg',
    openExporter: 'Abrir exportador',
    sendToOim: 'Cargar SVG en OIM (postMessage)',
    // Agent tab
    mcpTitle: 'MCP oficial de OIM',
    mcpDesc: 'Solo se usa el servidor MCP oficial, sin endpoints externos ni SDKs de modelos.',
    mcpCopyConfig: 'Copiar config MCP',
    mcpConfigCopied: 'Config MCP copiada',
    mcpAvailable: 'Herramienta disponible',
    mcpCopyCall: 'Copiar llamada oim_batch_design',
    mcpCallCopied: 'Llamada copiada',
    mcpMissingTitle: 'Herramientas faltantes en el repo del MCP',
    mcpMissingDesc: 'No se inventan ni se simulan en este editor; deben añadirse en el servidor MCP.',
    // Export modal
    exportTitle: 'Exportar SVG',
    exportParams: 'Parámetros de exportación',
    exportTabClean: 'SVG limpio',
    exportTabMcp: 'MCP',
    exportTabMultilang: 'Multilingüe',
    exportTabPlugin: 'Plugin',
    exportReady: 'Listo para exportar.',
    // New doc modal
    newDocTitle: 'Nuevo documento SVG',
    newDocPresets: 'Presets de tamaño',
    newDocResponsive: 'Modo responsive (omite width/height fijos en el <svg>)',
    newDocConfirm: 'Crear documento',
    cancel: 'Cancelar',
  },
  en: {
    // TopBar
    undo: 'Undo',
    redo: 'Redo',
    newDoc: 'New',
    importSvg: 'Import .svg',
    vectorize: 'Vectorize image',
    canonical: 'Canonical v1',
    auditSafe: 'Safe',
    auditWarn: 'Warnings',
    auditError: 'Error',
    auditTitle: 'View security and compatibility audit',
    themeToLight: 'Light',
    themeToDark: 'Dark',
    themeToLightAria: 'Switch to light theme',
    themeToDarkAria: 'Switch to dark theme',
    agentApi: 'Agent API',
    pluginCommit: 'Send to OIM',
    exportSvg: 'Export SVG',
    // Left panel tabs
    tabLayers: 'Layers',
    tabCreate: 'Create',
    tabXml: 'XML / AST',
    subLettering: 'Lettering',
    subIcons: 'Icons',
    subTextures: 'Textures',
    group: 'Group',
    ungroup: 'Ungroup',
    emptyLayers: 'No layers yet. Draw on the canvas, create lettering/icons, or import an .svg.',
    doubleClickRename: 'Double-click layer to rename id',
    rootCount: 'root',
    applyXml: 'Sanitize and apply XML to canvas',
    hardenFilters: 'Harden filters for Safari (sRGB)',
    // Canvas toolbar
    backdropAria: 'Canvas backdrop',
    backdropChecker: 'Transparent',
    backdropDark: 'Dark',
    backdropLight: 'Light',
    backdropLightPalette: 'Light palette',
    backdropDarkPalette: 'Dark palette',
    backdropHighContrast: 'High contrast',
    rulers: 'Rulers',
    guides: 'Guides',
    wireframe: 'Wireframe',
    snap: 'Snap',
    pivot: 'Pivot',
    // Right panel tabs
    tabInspector: 'Inspector',
    tabAudit: 'Auditor',
    tabAgent: 'Agent',
    tabOutput: 'Output',
    scopeGlobal: 'Global <svg> Document',
    scopeLayerNone: 'Layer (none)',
    combineTitle: 'Combine shapes',
    combineUnite: 'Unite',
    combineSubtract: 'Subtract',
    combineIntersect: 'Intersect',
    combineProblem_few: 'Select two or more shapes.',
    combineProblem_parents: 'The shapes are in different groups. Put them in the same group.',
    combineProblem_locked: 'A layer is locked. Unlock it to combine it.',
    combineProblem_hidden: 'A layer is hidden. Show it to combine it.',
    combineProblem_effects: 'A layer has a clip, a mask or a filter. Remove it to combine it.',
    combineProblem_open: 'Lines and open paths with no fill have no area to combine.',
    combineProblem_empty: 'No area would be left, so nothing was changed.',
    combineProblem_failed: 'These shapes could not be combined. Nothing was changed.',
    repeatTitle: 'Repeat',
    repeatCopies: 'Copies',
    repeatStepX: 'Step X',
    repeatStepY: 'Step Y',
    repeatRotate: 'Turn per copy °',
    repeatScale: 'Final size %',
    repeatOpacity: 'Final opacity %',
    repeatColor: 'Colour of the last copy',
    repeatRing: 'In a ring, around the canvas centre',
    repeatAtCenter: 'The layer is already at the centre, so the copies will turn in place. Move it away from the centre to make the ring.',
    repeatApply: 'Repeat layer',
    viewBoxTitle: 'viewBox & Dimensions',
    normalizeZero: 'Normalize to 0 0',
    fitContent: 'Fit to content',
    responsiveMode: 'Responsive mode (omit width/height)',
    paintSection: 'Inherited paint & palette',
    cssVarHint: 'Apply CSS variable to color:',
    layerIdentity: 'Identity & semantics',
    auditSection: 'Audit & size',
    auditZeroIssues: 'No errors or warnings.',
    outputTitle: 'Clean SVG',
    copySvg: 'Copy SVG',
    copied: 'Copied',
    downloadSvg: 'Download .svg',
    openExporter: 'Open exporter',
    sendToOim: 'Send SVG to OIM (postMessage)',
    // Agent tab
    mcpTitle: 'Official OIM MCP',
    mcpDesc: 'Uses only the official MCP server, with no external endpoints or model SDKs.',
    mcpCopyConfig: 'Copy MCP config',
    mcpConfigCopied: 'MCP config copied',
    mcpAvailable: 'Available tool',
    mcpCopyCall: 'Copy oim_batch_design call',
    mcpCallCopied: 'Call copied',
    mcpMissingTitle: 'Missing tools in the MCP repo',
    mcpMissingDesc: 'Not invented or mocked in this editor; they belong in the MCP server.',
    // Export modal
    exportTitle: 'Export SVG',
    exportParams: 'Export settings',
    exportTabClean: 'Clean SVG',
    exportTabMcp: 'MCP',
    exportTabMultilang: 'Multilang',
    exportTabPlugin: 'Plugin',
    exportReady: 'Ready to export.',
    // New doc modal
    newDocTitle: 'New SVG document',
    newDocPresets: 'Size presets',
    newDocResponsive: 'Responsive mode (omit fixed width/height on <svg>)',
    newDocConfirm: 'Create document',
    cancel: 'Cancel',
  },
} as const;

export type UiCopy = (typeof UI_COPY)[UiLocale];
