/**
 * @license
 * Copyright (c) 2026 Xue Studios LLC
 * SPDX-License-Identifier: Apache-2.0
 */
import { afterEach, expect, it, vi } from "vitest";
import { buildSlot } from "./build-queue.js";

const frames: FrameRequestCallback[] = [];
const tick = async () => { frames.shift()?.(0); await Promise.resolve(); await Promise.resolve(); };
vi.stubGlobal("requestAnimationFrame", (cb: FrameRequestCallback) => (frames.push(cb), frames.length));
afterEach(() => { frames.length = 0; });

it("gives one build per frame, visible works first", async () => {
  const order: string[] = [];
  buildSlot(false).then(() => order.push("far1"));
  buildSlot(false).then(() => order.push("far2"));
  buildSlot(true).then(() => order.push("seen"));
  await tick();
  expect(order).toEqual(["seen"]);
  await tick();
  expect(order).toEqual(["seen", "far1"]);
  await tick();
  expect(order).toEqual(["seen", "far1", "far2"]);
  await tick();
  expect(frames).toHaveLength(0); // no frame loop left running
});
