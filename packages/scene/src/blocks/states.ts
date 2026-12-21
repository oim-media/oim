/**
 * @license
 * Copyright (c) 2026 Xue Studios LLC
 * SPDX-License-Identifier: Apache-2.0
 */

// The runtime of the experimental `oim:states`: the scene imports it only when the document
// has states and the host allows actions. Core decides where an event leads; this file only
// tweens. A transition plays once and holds the end; an event mid-transition starts from
// where things are (commit the running value, cancel, animate on); nothing is queued.

import { resolveEvent, stateProps, type OimStates, type StateProps } from "../../../core/src/v2/states.js";

export interface StatesHost {
  elementOf(id: string): HTMLElement | null;
  /** A canvas length (px) as the CSS length the scene places layers with. */
  len(px: number): string;
  /** "text" paints `fill` as the glyph colour; anything else as the box background. */
  kindOf(id: string): string | undefined;
  /** Reduced motion or disable-animations: states jump, no tween. */
  still: boolean;
  onState?(name: string): void;
}
export interface StatesRun {
  fire(event: string, layerId?: string): void;
  current(): string;
  destroy(): void;
}

const POINTER: Record<string, string> = { press: "click", hover: "pointerenter", leave: "pointerleave" };

function css(p: StateProps, kind: string | undefined, len: (px: number) => string): Keyframe {
  const k: Keyframe = {};
  // The individual transform properties compose with the layer's own transform instead of replacing it.
  if (p.x !== undefined || p.y !== undefined) k.translate = `${len(p.x ?? 0)} ${len(p.y ?? 0)}`;
  if (p.scale !== undefined) k.scale = String(p.scale);
  if (p.rotation !== undefined) k.rotate = `${p.rotation}deg`;
  if (p.opacity !== undefined) k.opacity = String(p.opacity);
  if (p.fill !== undefined) k[kind === "text" ? "color" : "backgroundColor"] = p.fill;
  return k;
}

export function bindStates(states: OimStates, host: StatesHost): StatesRun {
  let current = states.initial;
  const running = new Map<HTMLElement, Animation>();
  const listeners: Array<() => void> = [];

  const loops = (name: string, play: boolean) => {
    const id = states.list[name]?.loop;
    const el = id ? host.elementOf(id) : null;
    el?.getAnimations?.().forEach((a) => (play ? a.play() : a.pause()));
  };

  const apply = (name: string, duration: number, easing: string) => {
    for (const [id, props] of Object.entries(stateProps(states, name))) {
      const el = host.elementOf(id);
      if (!el) continue;
      const to = css(props, host.kindOf(id), host.len);
      const prev = running.get(el);
      if (prev) { prev.commitStyles(); prev.cancel(); }
      if (props.visible !== undefined) el.style.visibility = props.visible ? "visible" : "hidden";
      if (host.still || duration === 0) { Object.assign(el.style, to); running.delete(el); continue; }
      // From the computed values, so an interrupted tween goes on from where it is.
      const cs = getComputedStyle(el);
      const from: Keyframe = {};
      for (const key of Object.keys(to)) from[key] = cs.getPropertyValue(key.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`)) || (el.style as never)[key];
      const a = el.animate([from, to], { duration: duration * 1000, easing, fill: "forwards" });
      running.set(el, a);
      a.finished.then(() => { if (running.get(el) !== a) return; a.commitStyles(); a.cancel(); running.delete(el); }, () => {});
    }
  };

  const fire = (event: string, layerId?: string) => {
    const r = resolveEvent(states, current, event, layerId);
    if (!r || r.to === current) return;
    loops(current, false);
    current = r.to;
    apply(current, r.duration, r.easing);
    loops(current, true);
    host.onState?.(current);
  };

  // The layers named in events (`press@id`), or every layer the states move for a bare `press`.
  const targets = new Map<string, Set<string>>();
  for (const st of Object.values(states.list)) {
    for (const key of Object.keys(st.on ?? {})) {
      const [ev, id] = key.split("@");
      if (!POINTER[ev]) continue;
      const ids = id ? [id] : Object.values(states.list).flatMap((s) => Object.keys(s.layers ?? {}));
      for (const i of ids) (targets.get(i) ?? targets.set(i, new Set()).get(i)!).add(ev);
    }
  }
  for (const [id, events] of targets) {
    const el = host.elementOf(id);
    if (!el) continue;
    el.style.pointerEvents = "auto";
    for (const ev of events) {
      const h = () => fire(ev, id);
      el.addEventListener(POINTER[ev], h);
      listeners.push(() => el.removeEventListener(POINTER[ev], h));
    }
    if (events.has("press")) {
      // Keyboard: a pressable layer is a button that Enter and Space press.
      el.tabIndex = 0;
      el.setAttribute("role", "button");
      const k = (e: KeyboardEvent) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); fire("press", id); } };
      el.addEventListener("keydown", k);
      listeners.push(() => el.removeEventListener("keydown", k));
    }
  }

  for (const name of Object.keys(states.list)) if (name !== current) loops(name, false);
  apply(current, 0, "linear");

  return {
    fire,
    current: () => current,
    destroy() {
      listeners.splice(0).forEach((off) => off());
      running.forEach((a) => a.cancel());
      running.clear();
    },
  };
}
