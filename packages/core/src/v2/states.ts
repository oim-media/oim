/**
 * @license
 * Copyright (c) 2026 Xue Studios LLC
 * SPDX-License-Identifier: Apache-2.0
 */

// Experimental `extensions["oim:states"]`: named states, events and one tween between two
// states. Checked by hand, not with Zod, so a player can read it without the schema bundle.

export const STATES_EXTENSION = "oim:states";
export const STATES_LIMITS = { states: 8, events: 16, layers: 32, maxDuration: 2, minAfter: 1, maxAfter: 60, text: 2000 } as const;
/** How long a state with `after` stays when it does not say. */
export const DEFAULT_AFTER = 4;

export interface StateProps {
  x?: number;
  y?: number;
  scale?: number;
  rotation?: number;
  opacity?: number;
  fill?: string;
  visible?: boolean;
  /** A text layer's words while in this state: one text, or one per language. */
  text?: string | Record<string, string>;
}
export type StateTarget = string | { to: string; duration?: number; easing?: string };
export interface OimState {
  layers?: Record<string, StateProps>;
  on?: Record<string, StateTarget>;
  /** A layer whose forever track runs only while in this state. */
  loop?: string;
  /** Leaves by itself after `seconds` (1-60, default 4); any event that changes the state cancels it. */
  after?: { to: string; seconds?: number };
}
export interface OimStates {
  initial: string;
  transition?: { duration?: number; easing?: string };
  list: Record<string, OimState>;
}
export interface Resolved {
  to: string;
  duration: number;
  easing: string;
}

const NUM_PROPS = new Set(["x", "y", "scale", "rotation", "opacity"]);
const EVENT = /^(?:(?:press|hover|leave)(?:@[\w-]{1,128})?|[a-z0-9-]{1,32})$/;
const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object" && !Array.isArray(v);
const okDuration = (d: unknown) => d === undefined || (typeof d === "number" && d >= 0 && d <= STATES_LIMITS.maxDuration);
// Only easings WAAPI accepts: a rejected one would throw mid-transition.
const N = String.raw`\s*-?\d*\.?\d+\s*`;
const EASING = new RegExp(String.raw`^(?:linear|ease|ease-in|ease-out|ease-in-out|step-start|step-end|cubic-bezier\((?:${N},){3}${N}\)|steps\(\s*\d+\s*(?:,\s*(?:start|end|jump-start|jump-end|jump-none|jump-both)\s*)?\))$`);
/** What the grammar alone lets through: a bezier's x values stay in 0..1, and steps() needs at least one jump. */
function okArgs(e: string): boolean {
  const args = e.slice(e.indexOf("(") + 1, -1).split(",").map((a) => a.trim());
  if (e.startsWith("cubic")) return [args[0], args[2]].every((x) => Number(x) >= 0 && Number(x) <= 1);
  if (e.startsWith("steps")) return Number(args[0]) >= (args[1] === "jump-none" ? 2 : 1) && Number(args[0]) <= 1000;
  return true;
}
const okEasing = (e: unknown) => e === undefined || (typeof e === "string" && e.length <= 64 && EASING.test(e) && okArgs(e));

const okText = (t: unknown): boolean => typeof t === "string" && t.length <= STATES_LIMITS.text;

// A key this reader does not know is ignored, so a newer file still works; a known key with a bad value is not.
function okProps(p: unknown): boolean {
  if (!isObj(p)) return false;
  return Object.entries(p).every(([k, v]) =>
    NUM_PROPS.has(k) ? typeof v === "number" && Number.isFinite(v)
      : k === "fill" ? typeof v === "string" && v.length <= 64
        : k === "visible" ? typeof v === "boolean"
          : k === "text" ? okText(v) || (isObj(v) && Object.values(v).every(okText)) : true);
}

function okState(s: unknown, names: Set<string>): boolean {
  if (!isObj(s)) return false;
  if (s.loop !== undefined && typeof s.loop !== "string") return false;
  if (s.after !== undefined) {
    const { to, seconds = DEFAULT_AFTER } = isObj(s.after) ? s.after : {};
    if (typeof to !== "string" || !names.has(to) || typeof seconds !== "number") return false;
    if (!(seconds >= STATES_LIMITS.minAfter && seconds <= STATES_LIMITS.maxAfter)) return false;
  }
  if (s.layers !== undefined) {
    if (!isObj(s.layers) || Object.keys(s.layers).length > STATES_LIMITS.layers) return false;
    if (!Object.values(s.layers).every(okProps)) return false;
  }
  if (s.on !== undefined) {
    if (!isObj(s.on) || Object.keys(s.on).length > STATES_LIMITS.events) return false;
    for (const [event, target] of Object.entries(s.on)) {
      if (!EVENT.test(event)) return false;
      const t = typeof target === "string" ? { to: target } : target;
      if (!isObj(t) || typeof t.to !== "string" || !names.has(t.to) || !okDuration(t.duration) || !okEasing(t.easing)) return false;
    }
  }
  return true;
}

/** Timed states end in one that stays: the work never changes on its own forever, nor before anyone touches it. */
function settles(list: Record<string, OimState>, initial: string): boolean {
  if (list[initial].after) return false;
  return Object.keys(list).every((name) => {
    const seen = new Set<string>();
    for (let at: string | undefined = name; at !== undefined; at = list[at].after?.to) {
      if (seen.has(at)) return false;
      seen.add(at);
    }
    return true;
  });
}

/** The document's states, or null when absent or invalid: a bad block never stops the work painting. */
export function readStates(doc: { extensions?: Record<string, unknown> }): OimStates | null {
  const s = doc.extensions?.[STATES_EXTENSION];
  if (!isObj(s) || typeof s.initial !== "string" || !isObj(s.list)) return null;
  const names = new Set(Object.keys(s.list));
  if (names.size === 0 || names.size > STATES_LIMITS.states || !names.has(s.initial)) return null;
  if (s.transition !== undefined && !(isObj(s.transition) && okDuration(s.transition.duration) && okEasing(s.transition.easing))) return null;
  if (!Object.values(s.list).every((st) => okState(st, names))) return null;
  if (!settles(s.list as Record<string, OimState>, s.initial)) return null;
  return s as unknown as OimStates;
}

/** Where an event leads from `current`; `press@layer` wins over `press` for that layer. */
export function resolveEvent(states: OimStates, current: string, event: string, layerId?: string): Resolved | null {
  const on = states.list[current]?.on;
  const target = (layerId && on?.[`${event}@${layerId}`]) || on?.[event];
  if (!target) return null;
  return resolveTarget(states, target);
}

/** A target with the tween it says, else the states' own, else the default. */
export function resolveTarget(states: OimStates, target: StateTarget): Resolved {
  const t = typeof target === "string" ? { to: target } : target;
  return {
    to: t.to,
    duration: t.duration ?? states.transition?.duration ?? 0.3,
    easing: t.easing ?? states.transition?.easing ?? "ease-out",
  };
}

export function stateProps(states: OimStates, name: string): Record<string, StateProps> {
  return states.list[name]?.layers ?? {};
}
