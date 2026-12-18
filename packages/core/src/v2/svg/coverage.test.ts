/**
 * @license
 * Copyright (c) 2026 Xue Studios LLC
 * SPDX-License-Identifier: Apache-2.0
 */
import { describe, expect, it } from "vitest";
import { normalizeSvg } from "./normalize.js";

// No silent losses: every SVG presentation attribute and element either changes the
// drawing or produces a loss that names it. Anything that does neither must be listed
// in NO_PAINT with the reason it cannot change pixels.

const PRESENTATION = [
  "alignment-baseline", "baseline-shift", "clip", "clip-path", "clip-rule", "color", "color-interpolation", "color-interpolation-filters",
  "color-profile", "color-rendering", "cursor", "direction", "display", "dominant-baseline", "enable-background", "fill", "fill-opacity",
  "fill-rule", "filter", "flood-color", "flood-opacity", "font-family", "font-size", "font-size-adjust", "font-stretch", "font-style",
  "font-variant", "font-weight", "glyph-orientation-horizontal", "glyph-orientation-vertical", "image-rendering", "kerning", "letter-spacing",
  "lighting-color", "marker-end", "marker-mid", "marker-start", "mask", "mix-blend-mode", "opacity", "overflow", "paint-order",
  "pointer-events", "shape-rendering", "stop-color", "stop-opacity", "stroke", "stroke-dasharray", "stroke-dashoffset", "stroke-linecap",
  "stroke-linejoin", "stroke-miterlimit", "stroke-opacity", "stroke-width", "text-anchor", "text-decoration", "text-rendering",
  "transform", "unicode-bidi", "vector-effect", "visibility", "word-spacing", "writing-mode", "pathLength", "onclick",
];

const SAMPLE: Record<string, string> = {
  "clip-path": "url(#c)", mask: "url(#m)", filter: "url(#f)", "marker-start": "url(#k)", "marker-mid": "url(#k)", "marker-end": "url(#k)",
  fill: "#f00", stroke: "#00f", color: "#0f0", display: "none", visibility: "hidden", opacity: "0.5", "fill-opacity": "0.5",
  "stroke-opacity": "0.5", "stroke-width": "3", "stroke-dasharray": "2 1", "stroke-dashoffset": "1", "stroke-linecap": "round",
  "stroke-linejoin": "round", "fill-rule": "evenodd", transform: "translate(1 1)", clip: "rect(0 0 1 1)",
};

/** Read and proven to change nothing a 2.0 path can show. */
const NO_PAINT: Record<string, string> = {
  "clip-rule": "only meaningful inside a <clipPath>, and the only clip kept is a full-frame rectangle",
  "enable-background": "deprecated; no renderer uses it",
  overflow: "only affects nested viewports and markers, both reported elsewhere",
  cursor: "interaction, not paint",
  "pointer-events": "interaction, not paint",
};

/** Attributes that only act together with another: both the baseline and the test carry it. */
const WITH: Record<string, string> = { color: `fill="currentColor"`, "stroke-dashoffset": `stroke-dasharray="2 1"` };

const DEFS = `<defs><clipPath id="c"><circle r="2"/></clipPath><mask id="m"><rect width="1" height="1"/></mask><filter id="f"/><marker id="k"/></defs>`;
const doc = (attr: string) =>
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 20 20">${DEFS}<path d="M1 1H9V9Z" stroke="#000" ${attr}/><rect x="12" y="12" width="2" height="2"/></svg>`;

describe("no silent losses", () => {
  it.each(PRESENTATION.filter((a) => !(a in NO_PAINT)))("attribute %s changes the drawing or is named", (attr) => {
    const baseline = JSON.stringify(normalizeSvg(doc(WITH[attr] ?? "")));
    const r = normalizeSvg(doc(`${WITH[attr] ?? ""} ${attr}="${SAMPLE[attr] ?? "1"}"`));
    const named = r.losses.some((l) => l.attribute === attr);
    expect(named || JSON.stringify(r) !== baseline).toBe(true);
  });

  const ELEMENTS = [
    "a", "animate", "animateMotion", "animateTransform", "set", "circle", "clipPath", "defs", "desc", "ellipse", "feBlend", "filter",
    "foreignObject", "g", "image", "line", "linearGradient", "marker", "mask", "metadata", "path", "pattern", "polygon", "polyline",
    "radialGradient", "rect", "script", "style", "svg", "switch", "symbol", "text", "textPath", "title", "tspan", "use", "view", "font", "glyph",
  ];
  /** Elements that only define things; they draw nothing until referenced, and references are checked by attribute. */
  const DEFINITION = new Set(["clipPath", "defs", "desc", "filter", "linearGradient", "marker", "mask", "metadata", "pattern", "radialGradient", "style", "symbol", "title"]);

  it.each(ELEMENTS.filter((e) => !DEFINITION.has(e)))("element <%s> draws or is named", (name) => {
    const r = normalizeSvg(
      `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 20 20"><${name} x="1" y="1" width="5" height="5" r="2" rx="2" ry="2" d="M0 0H5V5Z" points="0 0 5 5 0 5" x2="5" y2="5"/><rect x="12" y="12" width="2" height="2"/></svg>`,
    );
    const drew = r.ok && r.value.paths.length > 1;
    const named = r.losses.some((l) => l.element === name);
    expect(drew || named || name === "g" || name === "svg" || name === "a").toBe(true);
  });
});
