/**
 * @license
 * Copyright (c) 2026 Xue Studios LLC
 * SPDX-License-Identifier: Apache-2.0
 */

// The runtime of the experimental `oim:states`: the scene imports it only when the document
// has states and the host allows actions. Core decides where an event leads; this file only
// tweens. A transition plays once and holds the end; an event mid-transition starts from
// where things are (commit the running value, cancel, animate on); nothing is queued.

import { DEFAULT_AFTER, resolveEvent, resolveTarget, stateProps, type OimStates, type Resolved, type StateProps } from "../../../core/src/v2/states.js";
import { isTouch } from "./interactions.js";

export interface StatesHost {
  elementOf(id: string): HTMLElement | null;
  /** A canvas length (px) as the CSS length the scene places layers with. */
  len(px: number): string;
  /** "text" paints `fill` as the glyph colour; anything else as the box background. */
  kindOf(id: string): string | undefined;
  /** Reduced motion or disable-animations: states jump, no tween. */
  still: boolean;
  /** The words a text layer shows while in a state; undefined gives back its own. */
  setText?(id: string, text: StateProps["text"]): void;
  onState?(name: string): void;
}
export interface StatesRun {
  fire(event: string, layerId?: string): void;
  current(): string;
  /** Stops and resumes the clock of a state that leaves by itself. */
  pause(): void;
  play(): void;
  destroy(): void;
}

/** The paths a layer's own colour paints when it is drawn as SVG (a circle, a star, a one-colour drawing). */
const painted = (el: HTMLElement) => [...el.querySelectorAll<SVGElement>(":scope > svg[data-oim-figure] [data-oim-fill]")];

const POINTER: Record<string, string> = { press: "click", hover: "pointerenter", leave: "pointerleave" };

/** The CSS of a state for one layer: every property any state touches, those this state leaves out at the layer's own value. */
function css(p: StateProps, touched: Set<string>, base: Keyframe, kind: string | undefined, len: (px: number) => string): Keyframe {
  const k: Keyframe = {};
  const fillKey = kind === "text" ? "color" : "backgroundColor";
  // The individual transform properties compose with the layer's own transform instead of replacing it.
  if (touched.has("x") || touched.has("y")) k.translate = `${len(p.x ?? 0)} ${len(p.y ?? 0)}`;
  if (touched.has("scale")) k.scale = String(p.scale ?? 1);
  if (touched.has("rotation")) k.rotate = `${p.rotation ?? 0}deg`;
  if (touched.has("opacity")) k.opacity = p.opacity !== undefined ? String(p.opacity) : base.opacity || "1";
  if (touched.has("fill")) k[fillKey] = p.fill ?? base[fillKey] ?? "";
  return k;
}

/** A layer hidden by display:none cannot commit; it then jumps, which is all it can show anyway. */
const commit = (a: Animation) => { try { a.commitStyles(); } catch { /* not rendered */ } a.cancel(); };

export function bindStates(states: OimStates, host: StatesHost): StatesRun {
  let current = states.initial;
  const running = new Map<Element, Animation>();
  const listeners: Array<() => void> = [];
  const handled = new WeakSet<Event>();

  const loops = (name: string, play: boolean) => {
    const id = states.list[name]?.loop;
    const el = id ? host.elementOf(id) : null;
    el?.getAnimations?.().forEach((a) => (play ? a.play() : a.pause()));
  };

  // Each layer any state moves, the properties they touch, and its own values before any state.
  const touched = new Map<string, Set<string>>();
  for (const st of Object.values(states.list))
    for (const [id, p] of Object.entries(st.layers ?? {})) for (const key of Object.keys(p)) (touched.get(id) ?? touched.set(id, new Set()).get(id)!).add(key);
  const bases = new Map<string, Keyframe & { visibility: string }>();
  // A layer drawn as SVG gets the state's colour on its painted paths: on the box it would paint a rectangle behind them.
  const shapes = new Map<string, Array<{ path: SVGElement; fill: string }>>();
  for (const [id, keys] of touched) {
    const el = host.elementOf(id);
    if (!el) continue;
    bases.set(id, { opacity: el.style.opacity, color: el.style.color, backgroundColor: el.style.backgroundColor, visibility: el.style.visibility });
    const paths = keys.has("fill") && host.kindOf(id) !== "text" ? painted(el) : [];
    if (paths.length) shapes.set(id, paths.map((path) => ({ path, fill: path.style.fill || path.getAttribute("fill") || "" })));
  }

  const tween = (el: Element, to: Keyframe, duration: number, easing: string) => {
    if (!Object.keys(to).length) return;
    const prev = running.get(el);
    if (prev) commit(prev);
    if (host.still || duration === 0) { Object.assign((el as HTMLElement).style, to); running.delete(el); return; }
    // From the computed values, so an interrupted tween goes on from where it is.
    const cs = getComputedStyle(el);
    const from: Keyframe = {};
    for (const key of Object.keys(to)) from[key] = cs.getPropertyValue(key.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`)) || ((el as HTMLElement).style as never)[key];
    const a = el.animate([from, to], { duration: duration * 1000, easing, fill: "forwards" });
    running.set(el, a);
    a.finished.then(() => { if (running.get(el) !== a) return; commit(a); running.delete(el); }, () => {});
  };

  const apply = (name: string, duration: number, easing: string) => {
    const layers = stateProps(states, name);
    for (const [id, keys] of touched) {
      const el = host.elementOf(id);
      const base = bases.get(id);
      if (!el || !base) continue;
      const props = layers[id] ?? {};
      if (keys.has("text")) host.setText?.(id, props.text);
      const to = css(props, keys, base, host.kindOf(id), host.len);
      const paths = shapes.get(id);
      if (paths) {
        delete to.backgroundColor;
        for (const { path, fill } of paths) tween(path, { fill: props.fill ?? fill }, duration, easing);
      }
      // For the player's reading: what the state shows or hides, and a layer it leaves fully transparent.
      if (props.visible === undefined) el.removeAttribute("data-oim-seen");
      else el.setAttribute("data-oim-seen", String(props.visible));
      if (keys.has("opacity")) el.toggleAttribute("data-oim-faded", Number(to.opacity) === 0);
      if (keys.has("visible")) el.style.visibility = props.visible === undefined ? base.visibility : props.visible ? "visible" : "hidden";
      tween(el, to, duration, easing);
    }
  };

  // The wait of a timed state: what is left of it, and the timer while it runs.
  let left = 0;
  let since = 0;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let held = false;
  const stop = () => {
    if (timer === undefined) return;
    clearTimeout(timer);
    timer = undefined;
    left = Math.max(1, left - (performance.now() - since));
  };
  const wait = () => {
    if (held || !left || timer !== undefined) return;
    since = performance.now();
    timer = setTimeout(() => { timer = undefined; go(resolveTarget(states, { to: states.list[current].after!.to })); }, left);
  };

  const go = (r: Resolved) => {
    stop();
    loops(current, false);
    current = r.to;
    apply(current, r.duration, r.easing);
    loops(current, true);
    const after = states.list[current].after;
    left = after ? (after.seconds ?? DEFAULT_AFTER) * 1000 : 0;
    wait();
    host.onState?.(current);
  };

  const fire = (event: string, layerId?: string) => {
    const r = resolveEvent(states, current, event, layerId);
    if (r && r.to !== current) go(r);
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
      const h = (e: Event) => { if (handled.has(e) || (ev !== "press" && isTouch(e))) return; handled.add(e); fire(ev, id); };
      el.addEventListener(POINTER[ev], h);
      listeners.push(() => el.removeEventListener(POINTER[ev], h));
    }
    if (events.has("press")) el.setAttribute("data-oim-press", "");
    // Keyboard: a pressable layer is a button that Enter and Space press. Inside a hidden reading (the
    // player's overlay) nothing may take focus: the player offers its own button for the layer.
    if (events.has("press") && !el.closest("[aria-hidden=true]")) {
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
    pause() { held = true; stop(); },
    play() { held = false; wait(); },
    destroy() {
      held = true;
      stop();
      listeners.splice(0).forEach((off) => off());
      running.forEach((a) => a.cancel());
      running.clear();
    },
  };
}
