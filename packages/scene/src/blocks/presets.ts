/**
 * @license
 * Copyright (c) 2026 Xue Studios LLC
 * SPDX-License-Identifier: Apache-2.0
 */

import { entranceClips, entranceStart, entranceUnits, type EntranceEffect } from "../../../core/src/text-effects.js";

export { ENTRANCE_MS, entranceFrames, presetEasing, presetFrames, presetSeconds } from "../../../core/src/v2/animation-frames.js";

/**
 * Puts each unit of `text` in its own span and hands it to `each` with its place in the text. The spans are inline-block,
 * and a line may break beside any of those: a word's letters share a box that does not wrap. Thai, Chinese, Japanese and Korean
 * keep breaking between letters.
 * shortcut: a hyphen does not break the line here; split at it when a work needs it.
 */
export function splitWords(el: HTMLElement, text: string, units: (word: string) => string[], each: (span: HTMLElement, index: number) => void): void {
  el.textContent = "";
  let i = 0;
  for (const word of text.split(/(\s+)/)) {
    const parts = units(word);
    const box = parts[1] && !/[\s\u0e00-\u0eff\u2e80-\ud7ff]/.test(word) ? el.appendChild(document.createElement("nobr")) : el;
    for (const part of parts) {
      if (part.trim()) {
        const span = box.appendChild(document.createElement("span"));
        span.textContent = part;
        span.style.display = "inline-block";
        each(span, i);
      } else box.append(part);
      i++;
    }
  }
}

/** A text entrance (core text-effects): one span per unit, handed to `start` with its start in seconds. */
export function applyEntrance(
  el: HTMLElement,
  text: string,
  effect: EntranceEffect,
  stagger: number | undefined,
  delay: number | undefined,
  start: (span: HTMLElement, seconds: number) => void,
): void {
  splitWords(el, text, (word) => entranceUnits(word, effect), (span, i) => {
    if (entranceClips(effect)) {
      // A rectangular clip of the word's own box: the word rises into view.
      const holder = document.createElement("span");
      holder.style.cssText = "display:inline-block;overflow:hidden;vertical-align:top";
      span.replaceWith(holder);
      holder.append(span);
    }
    start(span, entranceStart(i, stagger, delay));
  });
}

