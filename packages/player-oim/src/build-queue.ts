/**
 * @license
 * Copyright (c) 2026 Xue Studios LLC
 * SPDX-License-Identifier: Apache-2.0
 */
// Building a scene is the one long synchronous step of a player. Measured on a
// 30-card page with the CPU slowed x4, several works entering in the same frame
// made 7 long tasks while scrolling. Every player on the page waits its turn
// here: one build per frame, works on screen first. No frame is requested while
// nothing waits.

const seen: Array<() => void> = [];
const near: Array<() => void> = [];
let frame = 0;

const next = () => {
  frame = 0;
  (seen.shift() ?? near.shift())?.();
  if (seen.length || near.length) frame = requestAnimationFrame(next);
};

/** Resolves in a frame of its own; `visible` jumps the works that are only near. */
export function buildSlot(visible: boolean): Promise<void> {
  return new Promise((resolve) => {
    (visible ? seen : near).push(resolve);
    if (!frame) frame = requestAnimationFrame(next);
  });
}
