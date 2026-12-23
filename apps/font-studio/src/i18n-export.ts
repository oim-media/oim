/**
 * @license
 * Copyright (c) 2026 Xue Studios LLC
 * SPDX-License-Identifier: Apache-2.0
 */
import type { ExportFamilyFailure } from './export-pipeline';
import type { ProjectFileErrorCode } from './project-file';

export interface ExportAndFileStrings {
  saveCopy: string;
  openProject: string;
  projectFileErrors: Record<ProjectFileErrorCode, string>;
  exportDialog: {
    title: string;
    nameLabel: string;
    authorLabel: string;
    authorPlaceholder: string;
    authorRequiredForOfl: string;
    licenseLabel: string;
    licensePrivateTitle: string;
    licensePrivateDesc: string;
    licenseOflTitle: string;
    licenseOflDesc: string;
    licenseCc0Title: string;
    licenseCc0Desc: string;
    similarityDisclaimer: string;
    submitButton: string;
    submittingButton: string;
    weightsIncluded: (hasBold: boolean) => string;
    successTitle: (fileName: string) => string;
    reviewWarning: (matchedFont: string) => string;
    errors: {
      missingLicense: string;
      missingAuthor: string;
      invalidName: string;
      protectedName: (matched?: string) => string;
      validationError: (glyph: string | null) => string;
      similarityBlocked: (matched?: string) => string;
      downloadFailed: string;
      exportFailed: string;
    };
  };
}

export const ES_EXPORT_STRINGS: ExportAndFileStrings = {
  saveCopy: 'Guardar una copia',
  openProject: 'Abrir…',
  projectFileErrors: {
    'too-large': 'El archivo supera el límite de 5 MB.',
    'font-file': 'No se pueden importar archivos de fuentes; abre solo proyectos de Font Studio.',
    malformed: 'El archivo no es un proyecto JSON válido de Font Studio.',
    'unsupported-version': 'Este archivo pertenece a otra versión de Font Studio y no se puede abrir.',
    'extra-fields': 'El archivo contiene campos desconocidos y fue rechazado por seguridad.',
    'invalid-schema': 'El archivo está dañado o incompleto y fue rechazado.',
  },
  exportDialog: {
    title: 'Exportar fuente',
    nameLabel: 'Nombre de la fuente',
    authorLabel: 'Autor',
    authorPlaceholder: 'Tu nombre o estudio',
    authorRequiredForOfl: 'Obligatorio con SIL OFL 1.1',
    licenseLabel: 'Licencia',
    licensePrivateTitle: 'Uso privado',
    licensePrivateDesc: 'Todos los derechos reservados por el autor.',
    licenseOflTitle: 'SIL OFL 1.1',
    licenseOflDesc: 'Licencia libre para fuentes. Incluye OFL.txt y requiere autor.',
    licenseCc0Title: 'CC0 1.0',
    licenseCc0Desc: 'Dominio público universal.',
    similarityDisclaimer:
      'Al exportar se compara con 98 fuentes libres. Esta comprobación no incluye fuentes comerciales ni es una garantía legal.',
    submitButton: 'Exportar ZIP',
    submittingButton: 'Comprobando y exportando…',
    weightsIncluded: (hasBold) =>
      hasBold
        ? 'Incluye Normal y Negrita en OTF, WOFF, WOFF2 y provenance por peso.'
        : 'Incluye Normal en OTF, WOFF, WOFF2 y provenance.',
    successTitle: (fileName) => `Paquete descargado: ${fileName}`,
    reviewWarning: (matchedFont) =>
      `Aviso de parecido: esta fuente se parece bastante a «${matchedFont}». Revísala antes de publicarla.`,
    errors: {
      missingLicense: 'Elige una licencia antes de exportar.',
      missingAuthor: 'Con SIL OFL 1.1 hace falta escribir el nombre del autor.',
      invalidName: 'El nombre debe tener entre 1 y 64 letras, números o espacios.',
      protectedName: (matched) =>
        matched
          ? `El nombre está protegido porque coincide o se confunde con «${matched}». Elige otro nombre.`
          : 'Este nombre de fuente está protegido. Elige otro nombre.',
      validationError: (glyph) =>
        glyph
          ? `La letra «${glyph}» tiene un contorno mal cerrado o un error que impide exportar.`
          : 'Hay un error en los contornos que impide exportar.',
      similarityBlocked: (matched) =>
        matched
          ? `Exportación bloqueada: la fuente es casi igual a «${matched}» del catálogo de referencia.`
          : 'Exportación bloqueada: la fuente es casi igual a una fuente del catálogo de referencia.',
      downloadFailed:
        'No se pudieron descargar los datos de exportación. Comprueba tu conexión e inténtalo de nuevo.',
      exportFailed: 'No se pudo completar la exportación.',
    },
  },
};

export const EN_EXPORT_STRINGS: ExportAndFileStrings = {
  saveCopy: 'Save a copy',
  openProject: 'Open…',
  projectFileErrors: {
    'too-large': 'The file exceeds the 5 MB limit.',
    'font-file': 'Font files cannot be imported; open only Font Studio project files.',
    malformed: 'The file is not a valid Font Studio JSON project.',
    'unsupported-version': 'This file uses an unsupported Font Studio schema version.',
    'extra-fields': 'The file contains unexpected fields and was rejected.',
    'invalid-schema': 'The project file is damaged or incomplete and was rejected.',
  },
  exportDialog: {
    title: 'Export font',
    nameLabel: 'Font name',
    authorLabel: 'Author',
    authorPlaceholder: 'Your name or studio',
    authorRequiredForOfl: 'Required for SIL OFL 1.1',
    licenseLabel: 'License',
    licensePrivateTitle: 'Private use',
    licensePrivateDesc: 'All rights reserved by the author.',
    licenseOflTitle: 'SIL OFL 1.1',
    licenseOflDesc: 'Open-source font license. Includes OFL.txt and requires an author.',
    licenseCc0Title: 'CC0 1.0',
    licenseCc0Desc: 'Universal public domain dedication.',
    similarityDisclaimer:
      'Export checks against 98 free open-source fonts. It does not cover commercial fonts and is not a legal guarantee.',
    submitButton: 'Export ZIP',
    submittingButton: 'Checking and exporting…',
    weightsIncluded: (hasBold) =>
      hasBold
        ? 'Includes Regular and Bold as OTF, WOFF, WOFF2, and provenance per weight.'
        : 'Includes Regular as OTF, WOFF, WOFF2, and provenance.',
    successTitle: (fileName) => `Package downloaded: ${fileName}`,
    reviewWarning: (matchedFont) =>
      `Similarity notice: this font closely resembles "${matchedFont}". Review it before publishing.`,
    errors: {
      missingLicense: 'Choose a license before exporting.',
      missingAuthor: 'SIL OFL 1.1 requires an author name.',
      invalidName: 'Name must be 1–64 ASCII letters, numbers, or spaces.',
      protectedName: (matched) =>
        matched
          ? `That name is protected because it matches "${matched}". Choose another name.`
          : 'That font name is protected. Choose another name.',
      validationError: (glyph) =>
        glyph
          ? `Letter "${glyph}" has an unclosed contour or error preventing export.`
          : 'An outline error prevents exporting this font.',
      similarityBlocked: (matched) =>
        matched
          ? `Export blocked: this font is near-identical to "${matched}" in the reference catalog.`
          : 'Export blocked: this font is near-identical to a catalog font.',
      downloadFailed:
        'Could not download the export resources. Check your connection and try again.',
      exportFailed: 'Could not complete the export.',
    },
  },
};

export function translateExportFailure(
  failure: ExportFamilyFailure,
  strings: ExportAndFileStrings
): string {
  const e = strings.exportDialog.errors;
  switch (failure.code) {
    case 'missing-license':
      return e.missingLicense;
    case 'missing-author':
      return e.missingAuthor;
    case 'invalid-name':
      return e.invalidName;
    case 'protected-name':
      return e.protectedName(failure.matchedName);
    case 'validation-error':
      return e.validationError(failure.failingGlyph ?? null);
    case 'similarity-blocked':
      return e.similarityBlocked(failure.matchedName);
    case 'download-failed':
      return e.downloadFailed;
    default:
      return e.exportFailed;
  }
}
