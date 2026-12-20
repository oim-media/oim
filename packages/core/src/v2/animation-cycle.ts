/**
 * @license
 * Copyright (c) 2026 Xue Studios LLC
 * SPDX-License-Identifier: Apache-2.0
 */
import type { Animation } from "./schema.js";

// "enter" is the transition a layer plays when an action shows it, not a load.
export type Trigger = "load" | "enter" | "hover" | "press" | "action";
export type Repeat = "once" | "forever";

/** What starts an animation and how many times it plays. "loop" is the older spelling of a load that repeats forever. */
export function animationCycle(a: Pick<Animation, "on" | "repeat">): { trigger: Trigger; repeat: Repeat } {
  const trigger = a.on === "loop" ? "load" : a.on;
  return { trigger, repeat: a.repeat ?? (a.on === "loop" ? "forever" : "once") };
}
