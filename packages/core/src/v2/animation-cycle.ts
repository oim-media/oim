/**
 * @license
 * Copyright (c) 2026 Xue Studios LLC
 * SPDX-License-Identifier: Apache-2.0
 */
import type { Animation } from "./schema.js";

export type Trigger = "load" | "hover" | "press" | "action";
export type Repeat = "once" | "forever";

/** What starts an animation and how many times it plays. "loop" and "enter" are the older spellings of a load trigger. */
export function animationCycle(a: Pick<Animation, "on" | "repeat">): { trigger: Trigger; repeat: Repeat } {
  const trigger = a.on === "loop" || a.on === "enter" ? "load" : a.on;
  return { trigger, repeat: a.repeat ?? (a.on === "loop" ? "forever" : "once") };
}
