/**
 * @license
 * Copyright (c) 2026 Xue Studios LLC
 * SPDX-License-Identifier: Apache-2.0
 */

// Value lists of the 2.0 contract, kept out of schema.ts so they load without Zod.

export const ANIMATABLE = ["opacity", "x", "y", "scale", "rotation", "blur", "trimStart", "trimEnd"] as const;

/** Which point of the box sits at `x, y`. Absent is the top-left corner. */
export const ANCHORS = ["top-left", "top", "top-right", "left", "center", "right", "bottom-left", "bottom", "bottom-right"] as const;
