/**
 * @license
 * Copyright (c) 2026 Xue Studios LLC
 * SPDX-License-Identifier: Apache-2.0
 */
// The frames and timing a player hands to WAAPI for each animation. Shared so an
// exporter that paints a moment of the animation samples exactly what the player plays.
import { trimDash, type Trim } from "./trim.js";
import type { Animation } from "./schema.js";
import { animationCycle } from "./animation-cycle.js";
import { seamlessTrack } from "./seamless-track.js";
import { easingToCss, revealFrames } from "../reveal.js";
import type { RevealEffect } from "../schema.js";
import { entranceKeyframes, ENTRANCE_SECONDS, isEntranceEffect, type EntranceEffect } from "../text-effects.js";

// Written as CSS declarations: the 1.x stylesheet joins them as they are; scene parses them for WAAPI.
const AMBER = "rgba(245, 158, 11, ";
const SCALE_1 = "transform:scale(1);opacity:1";
const STILL = "transform:translateY(0)";

/** The named loops: [seconds, easing, frames evenly spaced]. The 1.x stylesheet and the scene both read this table. */
const LOOPS: Record<string, [number, string, string[]]> = {
  pulse: [2, "ease-in-out", [SCALE_1, "transform:scale(0.95);opacity:0.8", SCALE_1]],
  float: [3, "ease-in-out", [STILL, "transform:translateY(-6px)", STILL]],
  bounce: [1.2, "ease-in-out", [STILL, "transform:translateY(-8px)", STILL]],
  spin: [4, "linear", ["transform:rotate(0deg)", "transform:rotate(360deg)"]],
  glow: [2, "ease-in-out", [`text-shadow:0 0 4px ${AMBER}0.2)`, `text-shadow:0 0 16px ${AMBER}0.8)`, `text-shadow:0 0 4px ${AMBER}0.2)`]],
};

/** The named hovers: the look a pointer over the layer reaches. */
const HOVERS: Record<string, string> = {
  grow: "transform:scale(1.08)",
  shrink: "transform:scale(0.92)",
  lift: "transform:translateY(-6px)",
  glow: `text-shadow:0 0 12px ${AMBER}0.8)`,
};

const own = <T>(table: Record<string, T>, name: string | undefined): T | undefined => (name && Object.hasOwn(table, name) ? table[name] : undefined);

const keyframe = (css: string): Keyframe =>
  Object.fromEntries(css.split(";").map((d) => [d.slice(0, d.indexOf(":")).replace(/-[a-z]/g, (c) => c[1].toUpperCase()), d.slice(d.indexOf(":") + 1)]));

/** A named loop's or hover's WAAPI frames; a hover runs from the layer's own look to the preset's. */
export function presetFrames(on: "loop" | "hover", name: string | undefined): Keyframe[] | undefined {
  if (on === "loop") return own(LOOPS, name)?.[2].map(keyframe);
  const look = own(HOVERS, name);
  return look === undefined ? undefined : [{}, keyframe(look)];
}

export const presetSeconds = (name: string): number | undefined => own(LOOPS, name)?.[0];
export const presetEasing = (name: string): string | undefined => own(LOOPS, name)?.[1];

const REVEAL_EFFECTS: readonly string[] = ["fade", "slide-up", "slide-down", "slide-left", "slide-right", "scale"];

/** The presets scene runs today: the reveals an action shows and hides with. The rest wait for their painter (see coverage). */
export const isRevealPreset = (preset: string | undefined): preset is RevealEffect => preset !== undefined && REVEAL_EFFECTS.includes(preset);

/** A text entrance: a named effect run over the characters, words or lines of a text. */
export const isEntrance = (a: Animation): boolean => a.target !== undefined && a.target !== "layer" && isEntranceEffect(a.preset);
// A named loop is a load that repeats forever, whether written as "loop" or as load + repeat.
const isNamedLoop = (a: Animation) => {
  const { trigger, repeat } = animationCycle(a);
  return trigger === "load" && repeat === "forever";
};
const namedFrames = (a: Animation) => (isNamedLoop(a) ? presetFrames("loop", a.preset) : a.on === "hover" ? presetFrames("hover", a.preset) : undefined);

/** Text presets drawn on a timer or a per-char CSS loop (the 1.x player's helpers). */
export const isTimedText = (a: Animation): boolean =>
  a.target !== undefined && a.target !== "layer" && (a.preset === "typewriter" || a.preset === "wave-chars" || a.preset === "glitch-cyberpunk" || a.preset === "glitch-slice");

export const canAnimate = (a: Animation): boolean =>
  a.tracks !== undefined || isEntrance(a) || isTimedText(a) || namedFrames(a) !== undefined || (isRevealPreset(a.preset) && !a.target);

type Track = NonNullable<Animation["tracks"]>[number];

/** A track's value at `t`, straight between its keyframes (each keyframe's easing shapes the frame it starts). */
const valueAt = (track: Track, t: number): number => {
  const k = track.keyframes;
  if (t <= k[0].t) return k[0].v;
  for (let i = 1; i < k.length; i++) {
    if (t <= k[i].t) return k[i - 1].v + ((k[i].v - k[i - 1].v) * (t - k[i - 1].t)) / (k[i].t - k[i - 1].t || 1);
  }
  return k[k.length - 1].v;
};

/**
 * The WAAPI frames of a set of tracks: one frame per keyframe time of any track,
 * only independent properties (`translate`, `scale`, `rotate`), so the box keeps
 * its own `transform`. `len` turns canvas pixels into the scene's length.
 */
export function trackFrames(allTracks: readonly Track[], len: (px: number) => string): Keyframe[] {
  // trimStart/trimEnd draw a stroke along its outline, not on the layer's box: see trimFrames.
  const tracks = allTracks.filter((tr) => !isTrim(tr));
  const times = [...new Set(tracks.flatMap((tr) => tr.keyframes.map((k) => k.t)))].sort((a, b) => a - b);
  return times.map((t) => {
    const frame: Keyframe = { offset: t };
    let x: number | undefined;
    let y: number | undefined;
    for (const tr of tracks) {
      const v = valueAt(tr, t);
      if (tr.property === "opacity") frame.opacity = v;
      else if (tr.property === "scale") frame.scale = String(v);
      else if (tr.property === "rotation") frame.rotate = `${v}deg`;
      else if (tr.property === "blur") frame.filter = `blur(${len(v)})`;
      else if (tr.property === "x") x = v;
      else if (tr.property === "y") y = v;
      const own = tr.keyframes.find((k) => k.t === t)?.e;
      if (own !== undefined) frame.easing = easingToCss(own, "linear");
    }
    if (x !== undefined || y !== undefined) frame.translate = `${len(x ?? 0)} ${len(y ?? 0)}`;
    return frame;
  });
}

const isTrim = (tr: Track) => tr.property === "trimStart" || tr.property === "trimEnd";

/**
 * The frames of the `trimStart` and `trimEnd` tracks, for the outline's own path: the dash of
 * the trim at each keyframe time (a track the animation lacks keeps the rest value). Empty when
 * there is no trim track.
 */
export function trimFrames(tracks: readonly Track[], rest: Trim | undefined): Keyframe[] {
  const own = tracks.filter(isTrim);
  const times = [...new Set(own.flatMap((tr) => tr.keyframes.map((k) => k.t)))].sort((a, b) => a - b);
  const of = (property: string, t: number) => { const tr = own.find((x) => x.property === property); return tr ? valueAt(tr, t) : undefined; };
  return times.map((t) => {
    const dash = trimDash({ start: of("trimStart", t) ?? rest?.start, end: of("trimEnd", t) ?? rest?.end }) ?? { dasharray: "1 2", dashoffset: 0 };
    const frame: Keyframe = { offset: t, strokeDasharray: dash.dasharray, strokeDashoffset: String(dash.dashoffset) };
    const e = own.flatMap((tr) => tr.keyframes.filter((k) => k.t === t)).find((k) => k.e !== undefined)?.e;
    if (e !== undefined) frame.easing = easingToCss(e, "linear");
    return frame;
  });
}

/** An animation's frames: its tracks, or the reveal its preset names. */
export function animationFrames(a: Animation, len: (px: number) => string): Keyframe[] {
  if (a.tracks) {
    const { repeat } = animationCycle(a);
    return trackFrames(a.tracks.map((t) => seamlessTrack(t, repeat)), len);
  }
  return namedFrames(a) ?? revealFrames(a.preset as RevealEffect, true);
}

export function animationTiming(a: Animation): KeyframeAnimationOptions {
  const loop = isNamedLoop(a) && !a.tracks ? a.preset : undefined;
  // A named loop without a length of its own keeps the 1.x default.
  const duration = loop && !a.duration ? (presetSeconds(loop) ?? 0) * 1000 : a.duration;
  return {
    duration,
    delay: a.delay ?? 0,
    easing: easingToCss(a.easing, a.tracks ? "linear" : (loop && presetEasing(loop)) || "ease-out"),
    fill: "both",
    iterations: animationCycle(a).repeat === "forever" ? Infinity : 1,
  };
}

/** An entrance's WAAPI frames, sampled from the core like the 1.x keyframes. */
export function entranceFrames(effect: EntranceEffect): Keyframe[] {
  const frames = entranceKeyframes(effect);
  const rotates = frames.some((f) => f.rotateDeg !== 0);
  return frames.map((f) => ({ opacity: f.opacity, transform: `translateY(${f.translateYEm}em) scale(${f.scale})${rotates ? ` rotate(${f.rotateDeg}deg)` : ""}` }));
}

export const ENTRANCE_MS = ENTRANCE_SECONDS * 1000;
