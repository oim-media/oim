/**
 * @license
 * Copyright (c) 2026 Xue Studios LLC
 * SPDX-License-Identifier: Apache-2.0
 */

// The named gradients a gradient paint may give as `preset` instead of `gradient`.
// They are the artistic text's three gradients, so a preset paints the same on any fill.
// Copied to packages/spec/gradient-presets.json, which the Android and Flutter tests compare with.

import type { Gradient } from "./upgrade/gradient.js";

export const GRADIENT_PRESETS: Readonly<Record<string, Gradient>> = {
  "sunset-gold": {
    type: "linear",
    angle: 180,
    stops: [
      { color: "#FDE047", at: 0 },
      { color: "#F97316", at: 0.5 },
      { color: "#BE185D", at: 1 },
    ],
  },
  "metallic-chrome": {
    type: "linear",
    angle: 180,
    stops: [
      { color: "#FFFFFF", at: 0 },
      { color: "#E2E8F0", at: 0.35 },
      { color: "#64748B", at: 0.5 },
      { color: "#0F172A", at: 0.51 },
      { color: "#94A3B8", at: 0.75 },
      { color: "#FFFFFF", at: 1 },
    ],
  },
  "neon-glow": {
    type: "linear",
    angle: 90,
    stops: [
      { color: "#67E8F9", at: 0 },
      { color: "#A5F3FC", at: 1 },
    ],
  },
};

/** The gradient a gradient paint draws: its own, or its preset's; an unknown preset draws nothing. */
export function paintGradient(paint: { gradient?: Gradient; preset?: string }): Gradient | undefined {
  return paint.gradient ?? (paint.preset !== undefined && Object.hasOwn(GRADIENT_PRESETS, paint.preset) ? GRADIENT_PRESETS[paint.preset] : undefined);
}
