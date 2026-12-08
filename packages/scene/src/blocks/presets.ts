/**
 * @license
 * Copyright (c) 2026 Xue Studios LLC
 * SPDX-License-Identifier: Apache-2.0
 */

import { entranceClips, entranceStart, entranceUnits, type EntranceEffect } from "../../../core/src/text-effects.js";

export { ENTRANCE_MS, entranceFrames, presetEasing, presetFrames, presetSeconds } from "../../../core/src/v2/animation-frames.js";

/**
 * A text entrance (core text-effects): one span per unit, handed to `start` with
 * its start in seconds. Spaces stay as text so the line breaks as before.
 */
export function applyEntrance(
  el: HTMLElement,
  text: string,
  effect: EntranceEffect,
  stagger: number | undefined,
  delay: number | undefined,
  start: (span: HTMLElement, seconds: number) => void,
): void {
  const doc = el.ownerDocument;
  el.textContent = "";
  entranceUnits(text, effect).forEach((unit, i) => {
    if (/^\s+$/.test(unit)) return void el.appendChild(doc.createTextNode(unit));
    const span = doc.createElement("span");
    span.textContent = unit;
    span.style.display = "inline-block";
    let holder: HTMLElement = span;
    if (entranceClips(effect)) {
      // A rectangular clip of the word's own box: the word rises into view.
      holder = doc.createElement("span");
      holder.className = "oim-entrance-clip";
      Object.assign(holder.style, { display: "inline-block", overflow: "hidden", verticalAlign: "top" });
      holder.appendChild(span);
    }
    el.appendChild(holder);
    start(span, entranceStart(i, stagger, delay));
  });
}

