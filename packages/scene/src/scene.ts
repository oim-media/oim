/**
 * @license
 * Copyright (c) 2026 Xue Studios LLC
 * SPDX-License-Identifier: Apache-2.0
 */

import { DYNAMIC_COLOR_ROLES, filterClipPath, GRAIN_LAYER_TYPES, resolvePalette } from "@oim-media/core";
import { animationCycle, geometryOutline, hasBaseLayer, paintColors, palettesOf, type Animation as LayerAnimation, type Box, type Layer, type OimDocument, type Outline, type PaintColors } from "@oim-media/core/v2";
import { applyBox, type Frame } from "./box.js";
import { applyCorners } from "./blocks/corners.js";
import { effectsToStyle } from "./blocks/effects.js";
import { applyFills, pictureNode } from "./blocks/fills.js";
import { applyGeometry, strokeInset } from "./blocks/geometry.js";
import { liftShadow } from "./blocks/shadow-lift.js";
import { defineGrade, defineGrain, defsOf } from "./blocks/grain.js";
import { lottieData, playLottie, type LottieRun } from "./blocks/lottie.js";
import { duotoneFilter } from "./blocks/duotone.js";
import { applyCutoutMask, applyWindowMask } from "./blocks/mask.js";
import { applyArtistic } from "./blocks/artistic.js";
import { readEmbeddedFonts, registerEmbeddedFonts } from "./blocks/fonts.js";
import { pictureOf } from "./blocks/image.js";
import { applyStrokes } from "./blocks/strokes.js";
import { applyCompositing } from "./blocks/compositing.js";
import { applyText } from "./blocks/text.js";
import { applyTextureEffect, textureMaskOf } from "./blocks/texture.js";
import { resolveLineHeight } from "../../core/src/typography.js";
import { animationFrames, animationTiming, canAnimate, isEntrance, isTimedText, trimFrames } from "./blocks/animations.js";
import { applyGlitchText, applyTypewriterText, applyWaveText, type TimedTextAnimation } from "./blocks/text-timed.js";
import { buildWaveKeyframesCss } from "./blocks/waveText.js";
import { applyEntrance, ENTRANCE_MS, entranceFrames } from "./blocks/presets.js";
import type { EntranceEffect } from "../../core/src/text-effects.js";
import { bindInteractions, onHover, resolveActions, type StateAction } from "./blocks/interactions.js";
import { applyLoop } from "./blocks/motion.js";
import { prefersReducedMotion } from "./runtime/device-tier.js";
import { TRACK_CLASS } from "../../core/src/parallaxCss.js";
import { REVEAL_DEFAULT, revealFrames } from "../../core/src/reveal.js";
import { unsupportedUse } from "./coverage.js";
import { resolveLengthBindings } from "../../core/src/v2/length-bindings.js";
import { readStates, type StateProps } from "../../core/src/v2/states.js";
import type { StatesRun } from "./blocks/states.js";

export type SceneOptions = {
  language?: string;
  palette?: string;
  /** Until 2.0 files carry a poster, the 1.x base image the layers compose on. */
  base?: { src: string } | null;
  paused?: boolean;
  /** Lottie runs third-party JSON: off unless the host allows it, as the player's allow-lottie. */
  allowLottie?: boolean;
  /** The host's disable-actions: layers take no press or hover. */
  disableActions?: boolean;
  /** The host's disable-animations (or the reader's reduced motion): every animation rests and play does not start it. */
  disableAnimations?: boolean;
  /** Off when the host registers the file's fonts itself. */
  registerFonts?: boolean;
  /** Each press or hover before its actions run, with the layer that fired it; false vetoes them (the player's cancelable oim:action). */
  onAction?: (fired: { source: string; trigger: string; actions: StateAction[] }) => boolean;
  /** Each state the experimental oim:states enters (the player's oim:state). */
  onState?: (state: string) => void;
  /** The states are bound: the layers they wait a press on carry `data-oim-press`. */
  onStatesReady?: () => void;
};

export type Scene = {
  update(id: string, changes: Partial<Layer>): void;
  setTransform(id: string, box: Box): void;
  elementOf(id: string): HTMLElement | null;
  setMode(mode: { language?: string; palette?: string }): void;
  play(): void;
  pause(): void;
  /** Puts the load and loop animations at `t` ms from the start, playing or paused as the scene is. */
  seek(t: number): void;
  /** How far, in ms, the scene's load and loop animations have played. */
  time(): number;
  /** The words a text layer shows now, by language: its own, or what an action or a state put there. */
  wordsOf(id: string): Record<string, string> | undefined;
  /** Fires a named event of the experimental oim:states; nothing until they load, or without them. */
  fire(event: string): void;
  destroy(): void;
};

/** The frame is the parent's, so a child can be placed again from canvas units. */
type Entry = { el: HTMLElement; layer: Layer; frame: Frame };


/** The file's language that the reader's own matches (exactly, then by its main tag), else the file's first. */
const main = (tag: string) => tag.toLowerCase().split("-")[0];
/** The one rule for matching two language tags: the same tag, or the same primary subtag (en-US ~ en). */
const sameLanguage = (a: string, b: string) => a.toLowerCase() === b.toLowerCase() || main(a) === main(b);
function languageOf(languages: string[], reader: string | undefined): string {
  return languages.find((l) => reader !== undefined && l.toLowerCase() === reader.toLowerCase())
    ?? languages.find((l) => reader !== undefined && main(l) === main(reader))
    ?? languages[0];
}

/**
 * Where in its run (0..1) a keyframe list is first at full opacity, or nearest to it; 0 without opacity.
 * Nearest and not highest: an elastic entrance passes 1 while its size overshoots too, and settles at exactly 1.
 */
const mostVisibleOffset = (frames: Keyframe[]): number => {
  const away = frames.map((f) => Math.abs(1 - +(f.opacity ?? 9)));
  const i = away.indexOf(Math.min(...away));
  return frames[i].offset ?? (i && i / (frames.length - 1));
};

export function mount(container: HTMLElement, input: OimDocument, _options: SceneOptions = {}): Scene {
  const document = resolveLengthBindings(input);
  const { width, height } = document.canvas;
  // The canvas keeps its ratio inside its container and sits in the middle of it, as the player letterboxes it.
  const letterbox = container.ownerDocument.createElement("div");
  Object.assign(letterbox.style, { position: "relative", width: "100%", height: "100%", display: "flex", flexDirection: "column", justifyContent: "center" });
  const root = container.ownerDocument.createElement("div");
  root.className = "oim-scene";
  Object.assign(root.style, { position: "relative", width: "100%", maxHeight: "100%", aspectRatio: `${width} / ${height}`, containerType: "inline-size", isolation: "isolate" });
  letterbox.appendChild(root);

  // Inside the root (a size container), a canvas length is a share of its width.
  const canvasLen = (px: number) => `${+((px / width) * 100).toFixed(4)}cqw`;
  const tileSize = (px: number) => { const v = `${+((px / width) * 100).toFixed(4)}cqw`; return `${v} ${v}`; };
  const entries = new Map<string, Entry>();
  let statesRun: StatesRun | null = null;
  const canvas: Frame = { x: 0, y: 0, width, height };
  // With both light and dark palettes, the reader's colour scheme decides, as the player does.
  const prefersDark = typeof matchMedia === "function" && matchMedia("(prefers-color-scheme: dark)").matches;
  const { colors, active } = sceneColors(document.variables, _options.palette, prefersDark);
  // The file's own fonts, under their own names; a face that fails to load falls back to the family.
  const embedded = readEmbeddedFonts(document);
  if (_options.registerFonts !== false) void registerEmbeddedFonts(embedded);
  const fonts = new Map(embedded.map((e) => [e.family, e.name]));
  // The active palette's roles become custom properties, so a colour bound to a role is a var() and a mode change needs no repaint.
  for (const role of DYNAMIC_COLOR_ROLES) {
    const value = active?.colors[role];
    if (value) root.style.setProperty(`--oim-palette-${role}`, value);
  }
  // A block scene does not paint yet is ignored, and said once per block type, not per layer.
  for (const block of unsupportedUse(document)) console.warn(`[oim scene] "${block}" is not painted yet; it is ignored`);

  // The root is the canvas: a tile is a share of its width and height.
  // The canvas paints on its own node inside the root, so its lengths (a texture's lines and dots) can be cqw of the root.
  // When the document carries an `oim:base` layer, the file's PNG already holds
  // the canvas background and every baked (`fixedInImage`) layer behind the scene;
  // painting `document.canvas.fills` on top of it would cover the baked artwork.
  const backdrop = container.ownerDocument.createElement("div");
  backdrop.className = "oim-canvas";
  Object.assign(backdrop.style, { position: "absolute", inset: "0", pointerEvents: "none" });
  root.appendChild(backdrop);
  if (!hasBaseLayer(document)) {
    applyFills(backdrop, document.canvas, { colors, isText: false, width, height, size: (px) => `${+((px / width) * 100).toFixed(4)}% ${+((px / height) * 100).toFixed(4)}%`, len: canvasLen });
  }
  let lang = languageOf(document.languages, _options.language ?? (typeof navigator === "undefined" ? undefined : navigator.language));

  /** A layer with its own `languages` shows only in those; absent means every language. */
  const inLanguage = (layer: Layer) => !layer.languages || layer.languages.some((l) => sameLanguage(l, lang));

  /** The effects the scene paints (blur, shadow, glow, backdrop); grain, texture and duotone wait for their own painter (see coverage). */
  // The layer's own filter, kept apart: liftShadow may move it to a wrapper.
  const effectFilter = new WeakMap<HTMLElement, string>();
  /** A looping layer keeps its picture and its texture in every copy of its track (applyLoop), not on itself. */
  const pictureHolders = (el: HTMLElement): HTMLElement[] => {
    const track = el.querySelector<HTMLElement>(`:scope > .${TRACK_CLASS}`);
    return track ? (Array.from(track.children) as HTMLElement[]) : [el];
  };
  /** A texture goes over its own layer by order, not by z-index: with one, the texture of a covered layer came out over the layers on top of it. */
  const raiseTextures = (el: HTMLElement) => {
    for (const holder of pictureHolders(el)) holder.append(...holder.querySelectorAll(":scope > .oim-effect-texture"));
  };
  const applyEffects = (el: HTMLElement, layer: Layer) => {
    const style = effectsToStyle(layer.effects, {
      isText: layer.type === "text",
      grainable: (GRAIN_LAYER_TYPES as readonly string[]).includes(layer.type),
      layerId: layer.id,
      colorCss: (color) => colors.css(color),
      len: canvasLen,
    });
    el.style.filter = style.filter;
    effectFilter.set(el, style.filter);
    el.style.textShadow = style.textShadow;
    el.style.backdropFilter = style.backdropFilter ?? "";
    if (style.defs.some((def) => def.kind === "duotone")) {
      // One filter per layer, as the player names it; a layer with a duotone backdrop sees the layers under it through it.
      const id = `duotone-filter-${layer.id.replace(/[^\w-]/g, "_")}`;
      const defs = defsOf(root);
      if (!defs.querySelector(`#${id}`)) defs.appendChild(duotoneFilter(root.ownerDocument, id));
      el.style.backdropFilter = `url(#${id})`;
    }
    const holders = pictureHolders(el);
    for (const holder of holders) holder.querySelectorAll(":scope > .oim-effect-texture").forEach((node) => node.remove());
    for (const def of style.defs) {
      if (def.kind === "grain") defineGrain(root, def.id, def.effect);
      else if (def.kind === "color-grade") defineGrade(root, def.id, def.values);
      else if (def.kind === "texture") {
        const color = def.effect.color === undefined ? undefined : colors.literal(def.effect.color);
        for (const holder of holders) applyTextureEffect(holder, { ...def.effect, color }, {
          text: layer.type === "text",
          under: layer.fills?.[0],
          colors,
          lineHeight: resolveLineHeight({ lineHeight: layer.text?.lineHeight }),
          // A shape's grain stays inside its figure (core layerTextureMask), as in the editor.
          mask: textureMaskOf(layer, pictureOf(layer.image, lang)),
          crop: layer.image?.crop,
          len,
        });
      }
    }
  };

  /** A filter (a shape with a backdrop) shows its backdrop only inside its figure: the core's clip over the layer's own box. A rectangle keeps its border radius instead. */
  const filterClip = (layer: Layer, outline: Outline): string => {
    if (!outline.preset || !layer.effects?.some((fx) => fx.kind === "backdrop")) return "";
    const d = filterClipPath({ geoShape: outline.preset }, { x: 0, y: 0, width: layer.box.width ?? 0, height: layer.box.height ?? 0 });
    return d === null ? "" : `path("${d}")`;
  };

  /**
   * Paints the blocks of a layer. `only` limits the pass to the blocks that changed
   * (their field names); without it every block is painted. A figure depends on
   * its fills, geometry and strokes together, so any of them repaints the figure.
   */
  const lotties = new Map<string, LottieRun>();
  // A block may set its own display (a text is a flex box): hiding keeps it, showing gives it back.
  const shownDisplay = new WeakMap<HTMLElement, string>();
  const hide = (el: HTMLElement) => {
    if (el.style.display !== "none") shownDisplay.set(el, el.style.display);
    el.style.display = "none";
  };
  const show = (el: HTMLElement) => { if (el.style.display === "none") el.style.display = shownDisplay.get(el) ?? ""; };
  // The words a page state puts on a text, over its own: leaving the state shows the own ones, as an action may have left them.
  const stateTexts = new Map<string, NonNullable<StateProps["text"]>>();
  const worded = (layer: Layer): Layer => {
    const words = stateTexts.get(layer.id);
    if (words === undefined || !layer.text) return layer;
    return { ...layer, text: { ...layer.text, content: typeof words === "string" ? { [lang]: words } : words } } as Layer;
  };
  const paintBlocks = (el: HTMLElement, layer: Layer, only?: ReadonlySet<string>) => {
    const has = (...keys: string[]) => !only || keys.some((k) => only.has(k));
    const isText = layer.type === "text";
    if (has("fills", "box")) applyFills(el, layer, { colors, isText, size: tileSize, len: canvasLen, width: layer.box.width, height: layer.box.height });
    if (has("opacity", "blend")) applyCompositing(el, layer);
    // A photo's texture is cut to its pixels, and another language can bring another photo.
    if (has("effects") || (layer.type === "image" && has("image") && layer.effects?.some((fx) => fx.kind === "texture"))) applyEffects(el, layer);
    if (layer.type === "text" && has("text")) {
      const shown = worded(layer);
      if (layer.text?.artistic) applyArtistic(el, shown, { lang, literal: colors.literal, fonts });
      else applyText(el, shown, { lang, canvasWidth: width, fonts });
    }
    if (has("visible", "text", "languages")) {
      const hidden = layer.visible === false || !inLanguage(layer);
      el.toggleAttribute("data-oim-hidden", hidden);
      if (hidden) hide(el);
      else show(el);
    }
    const figure = has("fills", "geometry", "strokes");
    const outline = layer.type === "shape" ? (figure || has("effects", "box") ? applyGeometry(el, layer, { colors }) : geometryOutline(layer.geometry, layer.box, strokeInset(layer, colors))) : geometryOutline(undefined);
    if (has("effects", "geometry")) el.style.clipPath = filterClip(layer, outline);
    if (layer.type === "shape" && (figure || has("effects"))) liftShadow(el, effectFilter.get(el) ?? "");
    if (has("corners", "geometry")) applyCorners(el, layer, !!outline.round);
    if (layer.type === "image" && has("image")) {
      const holders = pictureHolders(el);
      const picture = pictureOf(layer.image, lang);
      for (const holder of holders) {
        holder.querySelectorAll(":scope > img[data-oim-fill]").forEach((node) => node.remove());
        if (picture !== undefined) holder.appendChild(pictureNode(holder, { src: picture, fit: layer.image?.fit, crop: layer.image?.crop, filters: layer.image?.filters }));
      }
    }
    // After the pictures: the stroke goes above them.
    if (has("strokes", "geometry", "fills", "image", "box")) applyStrokes(el, layer, { colors, isText, vector: !!outline.silhouette || !!el.querySelector(":scope > svg[data-oim-figure]"), rounded: !!outline.round || [layer.corners ?? 0].flat().some((c) => c > 0) });
    // A window mask paints a frame around its outline instead of its own box; a cutout is not painted yet.
    if (layer.mask && layer.mask.mode !== "cutout" && has("mask", "fills", "strokes", "geometry", "box")) applyWindowMask(el, layer, { canvas: { width, height }, colors });
    if (layer.type === "lottie" && has("lottie")) {
      lotties.get(layer.id)?.destroy();
      lotties.delete(layer.id);
      const data = _options.allowLottie ? lottieData(layer.lottie?.src) : undefined;
      if (data) lotties.set(layer.id, playLottie(el, data, { loop: layer.lottie?.loop ?? true, paused: () => paused }));
    }
    raiseTextures(el);
  };

  // --- time: every animation is WAAPI or CSS, so play/pause reach them all and no frame loop is left running.
  const still = !!_options.disableAnimations;
  let paused = still || !!_options.paused;
  // The host's own pause: a still scene never plays, but a timed state in it still leaves.
  let held = !!_options.paused;
  // A CSS animation (a moving pattern, an infinite layer) starts once its element is shown, so there is
  // nothing to pause yet: the player's style sheet leaves a still scene without any.
  if (still) root.className += " oim-still";
  const timers: TimedTextAnimation[] = [];
  // The text timers of each element, so a repaint of that text (a language change) can replace them.
  const timersOf = new Map<HTMLElement, TimedTextAnimation[]>();
  // The scene's own clock in ms: how far its load and loop animations have played. It stops while paused.
  const nowMs = () => (typeof performance !== "undefined" ? performance.now() : Date.now());
  let clockBase = 0;
  let clockSince: number | null = paused ? null : nowMs();
  const time = () => clockBase + (clockSince === null ? 0 : nowMs() - clockSince);
  // A scene that has never played shows every animation at rest (its end, a loop's start), not at its clock's 0.
  let started = !paused;
  const len = (px: number) => `${+((px / width) * 100).toFixed(4)}cqw`;
  const animate = (el: HTMLElement, frames: Keyframe[], timing: KeyframeAnimationOptions): Animation | undefined => {
    if (typeof el.animate !== "function") return undefined;
    const run = el.animate(frames, timing);
    // At rest a loop is its first frame (an endless run cannot finish); anything else, its last.
    // The loop is paused, not cancelled: a cancelled run leaves getAnimations(), so play() would never start it.
    run.finished?.catch(() => {});
    if (paused) timing.iterations === Infinity ? run.pause() : run.finish?.();
    // A still scene never plays, so a loop that fades in would stay invisible: it rests at its most opaque frame.
    if (still && timing.iterations === Infinity && typeof timing.duration === "number") run.currentTime = mostVisibleOffset(frames) * timing.duration;
    return run;
  };
  /** Runs an animation on a layer's box, and its trim tracks on the figure's own outline. */
  const animateLayer = (el: HTMLElement, layer: Layer, a: LayerAnimation, timing: KeyframeAnimationOptions): Animation[] => {
    const runs: Animation[] = [];
    const frames = animationFrames(a, len);
    const box = frames.length ? animate(el, frames, timing) : undefined;
    if (box) runs.push(box);
    const trim = a.tracks ? trimFrames(a.tracks, layer.geometry?.trim) : [];
    // Every outline of the figure: one path, a trimmed rectangle's, or each path of a drawing.
    const outlines = trim.length ? el.querySelectorAll<SVGElement>(':scope > svg[data-oim-figure] path[pathLength="1"]') : [];
    for (const outline of outlines) {
      const own = animate(outline as never, trim, timing);
      if (own) runs.push(own);
    }
    return runs;
  };
  // "load" also reads the older "loop" (load + forever).
  const animationsOf = (layer: Layer, on: string) => (layer.animations ?? []).filter((a) => animationCycle(a).trigger === on && canAnimate(a));
  /** A loop stopped by the user goes back to its rest frame along its own path, in at most 300 ms. */
  const easeToRest = (el: HTMLElement, layer: Layer, a: LayerAnimation, loops: Animation[]) => {
    const duration = Number(animationTiming(a).duration) || 0;
    const at = duration > 0 ? (Number(loops[0]?.currentTime) || 0) % duration : 0;
    for (const run of loops) run.cancel();
    if (at <= 0) return;
    for (const run of animateLayer(el, layer, a, { ...animationTiming(a), delay: 0, iterations: 1, fill: "none" })) {
      run.currentTime = at;
      run.playbackRate = -at / Math.min(300, duration);
    }
  };
  /**
   * A press or play action on an animation that says its repeat: once plays forward and holds the end,
   * the next press plays back from wherever it is; forever starts, the next press stops it to rest.
   */
  const actionToggles = new WeakMap<LayerAnimation, () => void>();
  const toggleOf = (el: HTMLElement, layer: Layer, a: LayerAnimation) => {
    let runs: Animation[] = [];
    let on = false;
    return () => {
      if (paused) return;
      if (animationCycle(a).repeat === "forever") {
        if (on) easeToRest(el, layer, a, runs);
        else runs = animateLayer(el, layer, a, { ...animationTiming(a), delay: 0 });
      } else if (runs.length) for (const run of runs) run.reverse();
      else runs = animateLayer(el, layer, a, { ...animationTiming(a), fill: "both" });
      on = !on;
    };
  };
  /**
   * The animations that rebuild a text's content in units (timed text, entrances).
   * They run again whenever the text is repainted, which drops those units. A still text has none:
   * units drop the marks of the words, and typed letters start with no words at all.
   */
  const textAnimationsOf = (layer: Layer) =>
    still ? [] : animationsOf(layer, "load").filter((a) => isTimedText(a) || isEntrance(a));
  /** `again`: new words on a text already on screen, which do not wait the delay of the load. */
  const bindTextAnimations = (el: HTMLElement, layer: Layer, again = false) => {
    for (const run of timersOf.get(el) ?? []) {
      run.stop();
      timers.splice(timers.indexOf(run), 1);
    }
    timersOf.delete(el);
    for (const a of textAnimationsOf(layer)) {
      if (isTimedText(a)) {
        // Same as an entrance: the text's marks give way to plain units in one block.
        const body = el.ownerDocument.createElement("div");
        body.style.alignSelf = "stretch";
        const words = el.textContent ?? "";
        el.replaceChildren(body);
        const p = a.params ?? {};
        const num = (k: string) => (typeof p[k] === "number" ? (p[k] as number) : undefined);
        const delay = again ? 0 : (a.delay ?? 0) / 1000;
        if (a.preset === "wave-chars") {
          if (!root.querySelector("style#oim-wave-keyframes")) {
            const style = el.ownerDocument.createElement("style");
            style.id = "oim-wave-keyframes";
            style.textContent = buildWaveKeyframesCss();
            root.prepend(style);
          }
          applyWaveText(body, words, num("speed") ?? 0.05, delay);
          continue;
        }
        // shortcut: the glitch's offsets are px of the 1.x player, not scaled with the canvas; move to cqw when a file needs it.
        const run = a.preset === "typewriter"
          ? applyTypewriterText(body, words, num("speed"), delay, typeof p.cursor === "boolean" ? p.cursor : undefined)
          : applyGlitchText(body, words, a.preset as "glitch-cyberpunk" | "glitch-slice", num("speed"), delay, num("intensity"));
        if (paused) run.pause();
        timers.push(run);
        timersOf.set(el, [...(timersOf.get(el) ?? []), run]);
        continue;
      }
      if (isEntrance(a)) {
        // shortcut: an entrance replaces the text's marks with plain units; split the marked runs when a file has both.
        // One block holds the units, so they flow as one paragraph inside the text's flex column.
        const body = el.ownerDocument.createElement("div");
        body.style.alignSelf = "stretch";
        const words = el.textContent ?? "";
        el.replaceChildren(body);
        const frames = entranceFrames(a.preset as EntranceEffect);
        // `stagger` is milliseconds and wins; `params.speed` is the same gap in seconds.
        const stagger = typeof a.stagger === "number" ? a.stagger / 1000 : typeof a.params?.speed === "number" ? a.params.speed : undefined;
        applyEntrance(body, words, a.preset as EntranceEffect, stagger, again ? 0 : (a.delay ?? 0) / 1000, (span, start) =>
          void animate(span, frames, { duration: ENTRANCE_MS, delay: start * 1000, easing: "linear", fill: "both" }));
      }
    }
  };
  const bindAnimations = (el: HTMLElement, layer: Layer) => {
    bindTextAnimations(el, layer);
    animationsOf(layer, "load").filter((a) => !isTimedText(a) && !isEntrance(a)).forEach((a, i) => {
      const timing = animationTiming(a);
      // A loop waiting behind an entrance must not hold its first frame: it would hide the entrance.
      if (i && timing.iterations === Infinity) timing.fill = "forwards";
      animateLayer(el, layer, a, timing);
    });
    // A press without a repeat plays once, from the pointer's first touch, and leaves no end state behind.
    for (const a of animationsOf(layer, "press")) {
      if (a.repeat !== undefined) {
        el.addEventListener("pointerdown", toggleOf(el, layer, a));
        continue;
      }
      let last: Animation[] = [];
      el.addEventListener("pointerdown", () => {
        if (paused) return;
        for (const run of last) run.cancel();
        last = animateLayer(el, layer, a, { ...animationTiming(a), fill: "none" });
      });
    }
    let hover = animationsOf(layer, "hover");
    if (!hover.length) return;
    const runs: Animation[] = [];
    // A hover that repeats forever loops while the pointer is over the layer and goes to rest when it leaves.
    const loops = hover.filter((a) => animationCycle(a).repeat === "forever");
    const looping = new Map<LayerAnimation, Animation[]>();
    if (loops.length) {
      onHover(el, () => {
        if (!paused) for (const a of loops) looping.set(a, animateLayer(el, layer, a, { ...animationTiming(a), delay: 0 }));
      }, () => {
        for (const [a, live] of looping) easeToRest(el, layer, a, live);
        looping.clear();
      });
    }
    hover = hover.filter((a) => !loops.includes(a));
    if (!hover.length) return;
    onHover(el, () => {
      if (paused) return;
      if (runs.length) for (const r of runs) { r.playbackRate = 1; r.play(); }
      else for (const a of hover) runs.push(...animateLayer(el, layer, a, { ...animationTiming(a), duration: a.duration || 200 }));
    }, () => { for (const r of runs) r.reverse(); });
  };

  /** Shows or hides a layer with its `enter` animation (the 1.x fade when it has none); paused, at once. */
  const setVisible = (id: string, visible: boolean) => {
    const entry = entries.get(id);
    if (!entry || (entry.layer.visible !== false) === visible) return;
    entry.layer = { ...entry.layer, visible } as Layer;
    const { el } = entry;
    // Hidden from the moment the action runs; the exit animation is only how it leaves.
    el.toggleAttribute("data-oim-hidden", !visible || !inLanguage(entry.layer));
    const enter = animationsOf(entry.layer, "enter")[0];
    const frames = enter ? animationFrames(enter, len) : revealFrames(REVEAL_DEFAULT.effect, true);
    const timing: KeyframeAnimationOptions = enter
      ? { ...animationTiming(enter), fill: "none" }
      : { duration: visible ? REVEAL_DEFAULT.durationIn : REVEAL_DEFAULT.durationOut, easing: REVEAL_DEFAULT.easing };
    if (visible) {
      // Shown by an action, but a layer out of the document's language stays out until the language changes.
      if (inLanguage(entry.layer)) {
        show(el);
        if (!paused) animate(el, frames, timing);
      }
      return;
    }
    const run = paused ? undefined : animate(el, [...frames].reverse(), timing);
    const done = () => { if (entry.layer.visible === false) hide(el); };
    if (run) run.onfinish = done; else done();
  };

  /** Runs a chain of actions in order; a hover's leave reverts its show/hide/toggle. */
  const warnedTargets = new Set<string>();
  const runActions = (source: string) => (actions: StateAction[], revert: boolean, trigger = "press") => {
    if (!revert && _options.onAction && _options.onAction({ source, trigger, actions }) === false) return;
    const flip: Record<string, string> = { show: "hide", hide: "show" };
    const list = revert ? actions.filter((a) => a.type !== "setText" && a.type !== "play" && a.type !== "fire").map((a) => ({ ...a, type: flip[a.type] ?? a.type })).reverse() : actions;
    for (const action of list) {
      // fire: a named event for the experimental oim:states; its target is the firing layer.
      if (action.type === "fire") {
        if (typeof action.value === "string") statesRun?.fire(action.value);
        continue;
      }
      const entry = entries.get(action.target);
      if (!entry) {
        if (!warnedTargets.has(action.target)) console.warn(`[oim scene] an action of "${source}" targets "${action.target}", which does not exist`);
        warnedTargets.add(action.target);
        continue;
      }
      if (action.type === "play") {
        for (const a of animationsOf(entry.layer, "action")) {
          if (a.repeat !== undefined) {
            let toggle = actionToggles.get(a);
            if (!toggle) actionToggles.set(a, (toggle = toggleOf(entry.el, entry.layer, a)));
            toggle();
          } else if (!paused) animateLayer(entry.el, entry.layer, a, { ...animationTiming(a), fill: "none" });
        }
        continue;
      }
      const { visibility, texts } = resolveActions([action], { [action.target]: entry.layer.visible !== false });
      for (const [id, v] of Object.entries(visibility)) setVisible(id, v);
      for (const [id, value] of Object.entries(texts)) {
        const t = entries.get(id)?.layer.text;
        if (t) api.update(id, { text: { ...t, content: { ...t.content, ...(typeof value === "string" ? { [lang]: value } : value) } } } as Partial<Layer>);
      }
    }
  };

  const paint = (layer: Layer, parent: HTMLElement, frame: Frame) => {
    // An image layer with no picture of its own is not painted: the file's base picture is the page's, behind the layers.
    if (layer.type === "image" && pictureOf(layer.image, lang) === undefined) return;
    const el = container.ownerDocument.createElement("div");
    el.dataset.oimId = layer.id;
    el.style.position = "absolute";
    applyBox(el, layer.box, frame);
    paintBlocks(el, layer);
    // Only a layer that answers the pointer takes it: a label or icon drawn over a button's
    // background lets the click through to it, instead of swallowing it.
    const answers = layer.interactions?.length || layer.animations?.some((a) => a.on === "press" || a.on === "hover");
    el.style.pointerEvents = answers && !_options.disableActions ? "auto" : "none";
    entries.set(layer.id, { el, layer, frame });
    applyLoop(el, layer, width, height, len);
    if (!_options.disableActions) bindInteractions(el, layer.interactions, runActions(layer.id));
    bindAnimations(el, layer);
    // only groups have children, and a group is always sized
    for (const child of layer.children ?? []) place(child, el, layer.box as Frame);
    if (layer.children?.length) raiseTextures(el);
    parent.appendChild(el.parentElement?.hasAttribute("data-oim-shadow-lift") ? el.parentElement : el);
  };
  // A cutout clips the layers before it in its parent (the canvas or its group), in that parent's own units.
  const place = (layer: Layer, parent: HTMLElement, frame: Frame) => {
    // Boxes are canvas units, so the cutout's moves into its parent's own units.
    if (layer.mask?.mode === "cutout") applyCutoutMask(parent, { ...layer, box: { ...layer.box, x: (layer.box.x ?? 0) - frame.x, y: (layer.box.y ?? 0) - frame.y } }, frame);
    else paint(layer, parent, frame);
  };
  for (const layer of document.layers) place(layer, root, canvas);
  container.appendChild(letterbox);

  // A move is written once when it starts a frame; the moves that follow in the same frame are kept and written once more, at the next frame.
  let frame: number | undefined;
  const pendingMoves = new Map<string, Box>();
  const flushMoves = () => {
    frame = undefined;
    for (const [id, box] of pendingMoves) {
      const entry = entries.get(id);
      if (entry) applyBox(entry.el, box, entry.frame);
    }
    pendingMoves.clear();
  };

  const animations = () => root.getAnimations?.({ subtree: true }) ?? [];
  // A paused scene also stills its CSS loops, which started with the element.
  if (paused) for (const a of animations()) a.pause();
  /** Puts these animations and timers at `ms` of the scene's clock, keeping them paused if the scene is. */
  const moveTo = (runs: Iterable<Animation>, timed: Iterable<TimedTextAnimation>, ms: number) => {
    for (const run of runs) {
      run.currentTime = ms;
      if (paused) run.pause();
    }
    for (const t of timed) t.seek(ms);
  };
  /** The repaint of a text drops the units its animation runs on: they run on the new words, from `at` when given. */
  const reanimateText = (el: HTMLElement, layer: Layer, at?: number) => {
    if (layer.type !== "text" || !textAnimationsOf(layer).length) return;
    bindTextAnimations(el, layer, at === undefined);
    const ms = at ?? (paused ? time() : undefined);
    if (!started || ms === undefined) return;
    const units = (el.getAnimations?.({ subtree: true }) ?? []).filter((run) => (run.effect as KeyframeEffect | null)?.target !== el);
    moveTo(units, timersOf.get(el) ?? [], ms);
  };
  const setStateText = (id: string, words: StateProps["text"]) => {
    const entry = entries.get(id);
    if (!entry?.layer.text || JSON.stringify(stateTexts.get(id)) === JSON.stringify(words)) return;
    if (words === undefined) stateTexts.delete(id);
    else stateTexts.set(id, words);
    paintBlocks(entry.el, entry.layer, new Set(["text"]));
    reanimateText(entry.el, entry.layer);
  };
  // Experimental oim:states: its code loads only when the document has states and actions are allowed.
  let destroyed = false;
  const statesDoc = readStates(document);
  if (statesDoc && !_options.disableActions) {
    void import("./blocks/states.js").then(({ bindStates }) => {
      if (destroyed) return;
      statesRun = bindStates(statesDoc, {
        elementOf: (id) => entries.get(id)?.el ?? null,
        len: canvasLen,
        kindOf: (id) => entries.get(id)?.layer.type,
        still: still || prefersReducedMotion(),
        setText: setStateText,
        onState: _options.onState,
      });
      if (held) statesRun.pause();
      _options.onStatesReady?.();
    });
  }

  const api: Scene = {
    fire(event) {
      statesRun?.fire(event);
    },
    elementOf: (id) => entries.get(id)?.el ?? null,
    update(id, changes) {
      const entry = entries.get(id);
      if (!entry) return;
      entry.layer = { ...entry.layer, ...changes } as Layer;
      if (changes.box) applyBox(entry.el, entry.layer.box, entry.frame);
      paintBlocks(entry.el, entry.layer, new Set(Object.keys(changes)));
      if (changes.text) reanimateText(entry.el, entry.layer);
    },
    wordsOf(id) {
      const entry = entries.get(id);
      return entry && worded(entry.layer).text?.content;
    },
    setTransform(id, box) {
      const entry = entries.get(id);
      if (!entry) return;
      entry.layer = { ...entry.layer, box } as Layer;
      if (frame === undefined) {
        applyBox(entry.el, box, entry.frame);
        frame = requestAnimationFrame(flushMoves);
      } else pendingMoves.set(id, box);
    },
    setMode({ language }) {
      // shortcut: only the language; a palette change still needs a new mount (baked colours), until a host asks for it live.
      if (language === undefined) return;
      lang = languageOf(document.languages, language);
      const at = time();
      for (const { el, layer } of entries.values()) {
        const keys = [...(layer.type === "text" || layer.type === "image" ? ["text", "image"] : []), ...(layer.languages ? ["languages"] : [])];
        if (keys.length) paintBlocks(el, layer, new Set(keys));
        // From where the scene is, instead of starting over.
        reanimateText(el, layer, at);
      }
    },
    play() {
      held = false;
      statesRun?.play();
      if (still) return;
      if (clockSince === null) clockSince = nowMs();
      paused = false;
      started = true;
      for (const a of animations()) a.play();
      lotties.forEach((l) => l.play());
      for (const t of timers) t.play();
    },
    pause() {
      held = true;
      statesRun?.pause();
      clockBase = time();
      clockSince = null;
      paused = true;
      for (const a of animations()) a.pause();
      lotties.forEach((l) => l.pause());
      for (const t of timers) t.pause();
    },
    // Load and loop animations only: a Lottie keeps its own clock.
    seek(ms) {
      if (still) return;
      clockBase = Math.max(0, ms);
      clockSince = paused ? null : nowMs();
      started = true;
      moveTo(animations(), timers, clockBase);
    },
    time,
    destroy() {
      destroyed = true;
      statesRun?.destroy();
      if (frame !== undefined) cancelAnimationFrame(frame);
      frame = undefined;
      pendingMoves.clear();
      lotties.forEach((l) => l.destroy());
      lotties.clear();
      for (const t of timers.splice(0)) t.stop();
      timersOf.clear();
      letterbox.remove();
      entries.clear();
    },
  };
  return api;
}

/**
 * The palette a scene paints with. A role is a var() of the active palette; a colour
 * baked into an image (a pattern tile, a drawing) is that same palette's literal, so
 * both follow the reader's colour scheme when the document has light and dark.
 */
export function sceneColors(variables: OimDocument["variables"], palette: string | undefined, prefersDark: boolean): { colors: PaintColors; active: ReturnType<typeof resolvePalette> } {
  const palettes = palettesOf(variables);
  const defaultPalette = palette ?? variables?.defaults?.palette;
  const active = resolvePalette({ palettes, defaultPalette }, { requested: palette ?? null, prefersDark });
  return { colors: paintColors({ palettes, defaultPalette: active?.name ?? defaultPalette }), active };
}

