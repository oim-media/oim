/**
 * @license
 * Copyright (c) 2026 Xue Studios LLC
 * SPDX-License-Identifier: Apache-2.0
 */

/** Something in an SVG that the drawing does not carry exactly. The reason is plain English. */
export type SvgLoss = {
  kind: "refused" | "approximated" | "dropped";
  element: string;
  attribute?: string;
  reason: string;
};

export type NormalizeOptions = { maxBytes?: number; maxPaths?: number; maxUseDepth?: number };

/** What moves to the layer because a path cannot hold it yet. */
export type LayerPaintHint = { dash?: [number, number] };
