/**
 * @license
 * Copyright (c) 2026 Xue Studios LLC
 * SPDX-License-Identifier: Apache-2.0
 */
import { expect, it } from "vitest";
import { animationCycle } from "./animation-cycle.js";

it.each([
  [{ on: "loop" }, { trigger: "load", repeat: "forever" }],
  [{ on: "enter" }, { trigger: "enter", repeat: "once" }],
  [{ on: "load" }, { trigger: "load", repeat: "once" }],
  [{ on: "press", repeat: "forever" }, { trigger: "press", repeat: "forever" }],
  [{ on: "loop", repeat: "once" }, { trigger: "load", repeat: "once" }],
] as const)("animationCycle(%j)", (a, expected) => {
  expect(animationCycle(a)).toEqual(expected);
});
