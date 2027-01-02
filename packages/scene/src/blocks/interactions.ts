/**
 * @license
 * Copyright (c) 2026 Xue Studios LLC
 * SPDX-License-Identifier: Apache-2.0
 */

import type { Interaction } from "@oim-media/core/v2";

export interface StateAction {
  target: string;
  type: string;
  value?: unknown;
}

export interface ResolvedActions {
  visibility: Record<string, boolean>;
  /** A setText's words: one text for the reader's language, or one per language. */
  texts: Record<string, string | Record<string, string>>;
}

/**
 * WCAG 2.5.8: the contact area of something interactive never drops below 24x24 px.
 *
 * It lives here, and not loose in `renderSlots`, for a concrete reason: it was
 * written in both places at once (here and in the engine), and that is the kind of
 * duplication this project has spent a whole day closing. Only the engine applies it,
 * when it builds the slot's box; `bindStates` does not touch the size, which is not
 * its concern.
 *
 * It applies because the slot is interactive, not because it has states: a trigger
 * layer can exist without `states` and still needs a surface to touch.
 */
export const MIN_HIT_AREA_PX = 24;

export function applyMinHitArea(el: HTMLElement): void {
  el.style.minWidth = `${MIN_HIT_AREA_PX}px`;
  el.style.minHeight = `${MIN_HIT_AREA_PX}px`;
}

/**
 * Resolves a list of actions against the current visibility of the slots.
 * Pure function: it does not touch the DOM. Same semantics as the editor's visibility resolver.
 */
export function resolveActions(
  actions: StateAction[] | undefined,
  currentVisibility: Record<string, boolean>
): ResolvedActions {
  const visibility: Record<string, boolean> = {};
  const texts: ResolvedActions["texts"] = {};

  if (!actions || actions.length === 0) {
    return { visibility, texts };
  }

  for (const act of actions) {
    const targetId = act.target;
    if (!targetId) continue;

    const currentVis = currentVisibility[targetId] !== undefined ? currentVisibility[targetId] : true;

    if (act.type === "show") {
      visibility[targetId] = true;
    } else if (act.type === "hide") {
      visibility[targetId] = false;
    } else if (act.type === "toggle") {
      visibility[targetId] = !currentVis;
    } else if (act.type === "setText") {
      const v = act.value;
      texts[targetId] = v && typeof v === "object" ? (v as Record<string, string>) : v !== undefined && v !== null ? String(v) : "";
    }
  }

  return { visibility, texts };
}

/** A finger touches, it does not hover: its enter and leave come with the tap and would do and undo at once. */
export const isTouch = (e: Event): boolean => (e as PointerEvent).pointerType === "touch";

/** The pointer entering and leaving a layer, for a mouse or a stylus. */
export function onHover(el: HTMLElement, enter: () => void, leave: () => void): void {
  el.addEventListener("pointerenter", (e) => { if (!isTouch(e)) enter(); });
  el.addEventListener("pointerleave", (e) => { if (!isTouch(e)) leave(); });
}

/**
 * Hooks a 2.0 layer's interactions to its pointer. A press runs its actions and
 * is never undone (a toggle that reverted by itself would toggle nothing); a hover
 * runs them on entering and reverts them on leaving. The click is not stopped: the
 * page around the file may want it too.
 */
export function bindInteractions(
  el: HTMLElement,
  interactions: readonly Interaction[] | undefined,
  run: (actions: StateAction[], revert: boolean, trigger: string) => void,
): void {
  if (!interactions?.length) return;
  applyMinHitArea(el);
  el.style.cursor = "pointer";
  for (const { on, actions } of interactions) {
    if (on === "press") el.addEventListener("click", () => run(actions, false, on));
    else onHover(el, () => run(actions, false, on), () => run(actions, true, on));
  }
}
