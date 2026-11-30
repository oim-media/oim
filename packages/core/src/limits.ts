/**
 * @license
 * Copyright (c) 2026 Xue Studios LLC
 * SPDX-License-Identifier: Apache-2.0
 */

/**
 * The FORMAT's limits. A separate module, for a specific reason.
 *
 * `MAX_SLOTS` used to live in `schema.ts` with a comment saying it was declared there
 * «so the number exists once and reaches both places without being copied». It did not work:
 * the player copied it as the literal `150` in `security.ts`, because importing from
 * `schema.ts` drags zod into its package, and the player does not want zod. The debt
 * was not the copier's; it was the place where the constant lived.
 *
 * Nothing here has dependencies. Anyone can import it without dragging anything in.
 *
 * And the number belongs to the format, not to the deployment: the backend could raise
 * it with an environment variable, which let it sign files that the player
 * rejects as corrupt. A legitimately signed file that no reader
 * displays. Now the backend can only LOWER it.
 */

/**
 * How many layers a `.oim` supports.
 *
 * Three places enforce it, and all three must say the same thing: the schema of
 * `@oim-media/core`, the player's validation before painting, and the backend before
 * signing.
 */
export const MAX_SLOTS = 150;

/** Total layers in a 2.0 document, groups included: an abuse guard, the schema already caps each list at 150. */
export const MAX_TOTAL_LAYERS = 1000;

/** How deeply layers may nest inside groups (`children`). The top level is depth 1. */
export const MAX_LAYER_DEPTH = 32;

/**
 * The lists inside one 2.0 layer, as the schema caps them (v2/schema.ts). The player checks them before
 * painting, so a file the schema would refuse is refused there too; limits.test.ts keeps both in step.
 */
export const LAYER_LIST_LIMITS = {
  fills: 8,
  strokes: 8,
  effects: 16,
  animations: 16,
  interactions: 8,
  tracks: 16,
  keyframes: 240,
  actions: 64,
  stops: 32,
  paths: 2000,
  tilePaths: 64,
} as const;

/** Text marks (contract 1.11.0): tag names and how many styles a text may carry. */
export const MARK_NAME = /^[a-z][a-z0-9-]{0,23}$/;
export const MAX_MARKS = 8;
