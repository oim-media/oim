/**
 * @license
 * Copyright (c) 2026 Xue Studios LLC
 * SPDX-License-Identifier: Apache-2.0
 */
// One reading of a looping track for the editor, the player and the exporter, so they cannot disagree.
import type { Animation } from "./schema.js";
import type { Repeat } from "./animation-cycle.js";

export type Track = NonNullable<Animation["tracks"]>[number];

/**
 * A rotation that repeats forever, unwrapped so each step takes the short way round:
 * a spin whose last frame says 0 instead of 360 keeps turning instead of spinning back.
 * Only a track that ends where it starts is touched. Returns the same track when nothing changes.
 */
export function seamlessTrack(track: Track, repeat: Repeat): Track {
  if (repeat !== "forever" || track.property !== "rotation") return track;
  // Only a loop that comes back to where it started: a written 0 -> 360 already turns on its own.
  if (Math.abs(track.keyframes[track.keyframes.length - 1].v - track.keyframes[0].v) > 1e-6) return track;
  let changed = false;
  let offset = 0;
  const keyframes = track.keyframes.map((k, i) => {
    if (i > 0) {
      const step = k.v - track.keyframes[i - 1].v;
      if (Math.abs(step) > 180) {
        offset -= Math.sign(step) * 360;
        changed = true;
      }
    }
    return offset === 0 ? k : { ...k, v: k.v + offset };
  });
  return changed ? { ...track, keyframes } : track;
}

/** True when a looping track ends somewhere else than it starts, so each restart would jump. Rotation counts whole turns as the same place. */
export function loopJumps(track: Track): boolean {
  const first = track.keyframes[0].v;
  const last = track.keyframes[track.keyframes.length - 1].v;
  const gap = track.property === "rotation" ? (((last - first) % 360) + 360) % 360 : Math.abs(last - first);
  return gap > 1e-6 && (track.property !== "rotation" || gap < 360 - 1e-6);
}
