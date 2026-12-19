/**
 * @license
 * Copyright (c) 2026 Xue Studios LLC
 * SPDX-License-Identifier: Apache-2.0
 */
import { exportCleanSvg, hydrateDocumentFromSvg } from '@oim-media/svg-studio';

export type CleanExport = { ok: true; xml: string } | { ok: false; reason: string };

/** The only SVG that leaves the app: flat paths through the core, or the reason it cannot be. */
export function toCleanSvg(xml: string): CleanExport {
  try {
    return { ok: true, xml: exportCleanSvg(hydrateDocumentFromSvg(xml)) };
  } catch (err) {
    return { ok: false, reason: err instanceof Error ? err.message : String(err) };
  }
}
