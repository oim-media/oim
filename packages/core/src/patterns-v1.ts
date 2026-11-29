/**
 * @license
 * Copyright (c) 2026 Xue Studios LLC
 * SPDX-License-Identifier: Apache-2.0
 */

// Value patterns of the 1.x contract, kept out of schema.ts so they load without Zod.

// Palette names in `palettes` (1.20.0): a letter, then up to 23 of [a-z0-9-].
export const PALETTE_NAME_PATTERN = /^[a-z][a-z0-9-]{0,23}$/;

const P_COLOR_FN = String.raw`(?:rgba?|hsla?)\([0-9A-Za-z.,%/\s+-]*\)`;
const P_VAR = String.raw`var\(\s*--[A-Za-z0-9_-]+\s*(?:,(?:[0-9A-Za-z#.,%/\s+-]|${P_COLOR_FN})*)?\)`;
export const CSS_GRADIENT_PATTERN =
  String.raw`^(?:repeating-)?(?:linear|radial|conic)-gradient\((?:[0-9A-Za-z#.,%/\s+-]|${P_COLOR_FN}|${P_VAR})*\)$`;
