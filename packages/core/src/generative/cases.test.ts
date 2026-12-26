/**
 * @license
 * Copyright (c) 2026 Xue Studios LLC
 * SPDX-License-Identifier: Apache-2.0
 */

/**
 * What every non layer-stack generator draws, as data, for the Android and Flutter SDKs:
 * they port the primitives and check themselves against packages/spec/generative-cases.json.
 * After an intended change: `OIM_UPDATE_CASES=1 vitest run generative/cases`.
 */
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { expect, it } from "vitest";
import { GENERATOR_CATALOG } from "./catalog.js";
import { renderGenerativeSVG } from "./index.js";
import type { GenerativeConfig } from "./types.js";

const FILE = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "..", "spec", "generative-cases.json");
const WIDTH = 200;
const HEIGHT = 300;

const PALETTE = ["#05060F", "#102486", "#B387E8", "#FF4E68"];
const config = (generatorId: string, seed: number, params: Record<string, unknown> = {}, direction = "forward", mode = "palette"): GenerativeConfig =>
  ({ generatorId, seed, params, colors: { mode, stops: PALETTE, direction } }) as GenerativeConfig;

const CONFIGS: GenerativeConfig[] = [
  ...GENERATOR_CATALOG.filter((g) => g.layers.every((l) => l.primitive !== "layer-stack")).map((g, i) => config(g.id, 7 + i)),
  config("bullseye-gradient", 88, { count: 9 }, "radial"),
  config("bullseye-gradient", 88, { count: 9 }, "reverse"),
  // The fewest rings reach furthest below the first colour.
  config("bullseye-gradient", 88, { count: 3 }, "reverse"),
  { ...config("bullseye-gradient", 88), colors: { mode: "palette", stops: ["#FF4E68"], direction: "forward" } } as GenerativeConfig,
  config("wintery-sunburst", 4, { count: 7 }, "reverse", "monochrome"),
  config("low-poly-grid", 5, { resolution: 5, distortion: 0.3, borderWidth: 0 }),
  config("blob-scene", 0, { count: 4, points: 6, anchor: "center", irregularity: 0.9 }),
  config("polvo", 3, { count: 80, sizeMin: 12, sizeMax: 14 }),
  config("reticula", 3, { cols: 24, angle: 30 }),
  config("field-waves", 42, { bands: 6, blur: 48, frequency: 3, amplitude: 0.8, spread: 0.7, anchor: "left" }),
  config("field-waves", 42, { bands: 4, blur: 0, anchor: "top" }),
  config("field-fan", 1, { count: 4, anchor: "right" }),
  config("field-portal", 1, { radius: 1, inset: 0.3 }),
  config("prism-bars", 42, { count: 15, envelope: "crest", softness: 8, spread: 0.78 }),
  config("prism-bars", 42, { envelope: "pulse", anchor: "center", orientation: "horizontal", gap: 0.2, spread: 0.9 }),
  config("prism-bars", 42, { envelope: "wave", anchor: "start", flip: true }),
  config("prism-bars", 42, { envelope: "flat", orientation: "horizontal", spread: -1 }),
  config("prism-bars", 42, { envelope: "valley", spread: -0.5, orientation: "horizontal", anchor: "start" }),
];

const round = (n: number) => Math.round(n * 100) / 100;
const attrs = (s: string) => Object.fromEntries([...s.matchAll(/([\w-]+)="([^"]*)"/g)].map((m) => [m[1], m[2]]));

/** The box of an element's points and control points, moved by its group. */
function boxOf(tag: string, a: Record<string, string>, [dx, dy]: number[]): number[] {
  const n = (k: string) => Number(a[k] ?? 0);
  let pts: number[];
  if (tag === "circle") pts = [n("cx") - n("r"), n("cy") - n("r"), n("cx") + n("r"), n("cy") + n("r")];
  else if (tag === "rect") pts = [n("x"), n("y"), n("x") + n("width"), n("y") + n("height")];
  else if (tag === "polygon") pts = a.points.split(/[\s,]+/).map(Number);
  else {
    pts = [];
    let x = 0;
    let y = 0;
    for (const [, cmd, rest] of a.d.matchAll(/([MLHVCQAZ])([^MLHVCQAZ]*)/g)) {
      const v = (rest.match(/-?[\d.]+(?:e-?\d+)?/g) ?? []).map(Number);
      if (cmd === "H") pts.push((x = v[0]), y);
      else if (cmd === "V") pts.push(x, (y = v[0]));
      else if (cmd === "A") {
        // A half turn (a ring) reaches its radius above and below; a corner stays inside its ends.
        if (v[3] === 1) pts.push(x, y - v[0], x, y + v[0]);
        pts.push((x = v[5]), (y = v[6]));
      } else if (cmd !== "Z") {
        pts.push(...v);
        [x, y] = v.slice(-2);
      }
    }
  }
  const xs = pts.filter((_, i) => i % 2 === 0);
  const ys = pts.filter((_, i) => i % 2 === 1);
  return [Math.min(...xs) + dx, Math.min(...ys) + dy, Math.max(...xs) + dx, Math.max(...ys) + dy].map(round);
}

function drawn(cfg: GenerativeConfig) {
  const svg = decodeURIComponent(renderGenerativeSVG(cfg, { width: WIDTH, height: HEIGHT }).replace(/^[^,]*,/, ""));
  const [, defs, body] = /^<svg[^>]*>(?:<defs>(.*)<\/defs>)?(.*)<\/svg>$/.exec(svg)!;
  const gradients = new Map<string, unknown>();
  for (const [, kind, head, inner] of (defs ?? "").matchAll(/<(linear|radial)Gradient([^>]*)>(.*?)<\/\1Gradient>/g)) {
    const g = attrs(head);
    const axis = (kind === "linear" ? ["x1", "y1", "x2", "y2"] : ["cx", "cy", "r"]).map((k) => parseFloat(g[k]));
    const stops = [...inner.matchAll(/<stop([^>]*)>/g)].map((m) => attrs(m[1]));
    gradients.set(g.id, { kind, axis, stops: stops.map((s) => [parseFloat(s.offset), s["stop-color"].toLowerCase(), Number(s["stop-opacity"] ?? 1)]) });
  }
  const blurs = new Map([...(defs ?? "").matchAll(/<filter id="([^"]*)"><feGaussianBlur stdDeviation="([^"]*)"/g)].map((m) => [m[1], Number(m[2])]));

  type Layer = { blend?: string; opacity?: number; blur?: number; count: number; marks: unknown[] };
  const layers: Layer[] = [];
  const moves: number[][] = [];
  let grain: number | undefined;
  const open = (head: Omit<Layer, "count" | "marks"> = {}) => layers.push({ ...head, count: 0, marks: [] });
  for (const [, close, tag, rest] of body.matchAll(/<(\/?)(\w+)([^>]*?)\/?>/g)) {
    if (close) {
      moves.pop();
      continue;
    }
    const a = attrs(rest);
    if (tag === "g") {
      const blend = /mix-blend-mode:([\w-]+)/.exec(a.style ?? "")?.[1];
      const opacity = /opacity:([\d.]+)/.exec(a.style ?? "")?.[1];
      const blur = blurs.get(/#([\w-]+)/.exec(a.filter ?? "")?.[1] ?? "");
      if (blend || opacity || blur) open({ ...(blend && { blend }), ...(opacity && { opacity: Number(opacity) }), ...(blur && { blur }) });
      moves.push((/translate\(([^)]*)\)/.exec(a.transform ?? "")?.[1] ?? "0,0").split(",").map(Number));
      continue;
    }
    if (a.fill?.startsWith("url(#def-grain")) {
      grain = Number(a.opacity);
      continue;
    }
    if (!layers.length) open();
    const layer = layers[layers.length - 1];
    const fill = a.fill?.startsWith("url(") ? gradients.get(a.fill.slice(5, -1)) : a.fill === "none" ? null : a.fill;
    layer.count++;
    layer.marks.push({
      box: boxOf(tag, a, moves[moves.length - 1] ?? [0, 0]),
      fill,
      ...(a.opacity && { alpha: Number(a.opacity) }),
      ...(a.stroke && { stroke: a.stroke, strokeWidth: Number(a["stroke-width"] ?? 1) }),
    });
  }
  // The first and last marks: every number drawn before them moves the last ones.
  for (const l of layers) if (l.marks.length > 10) l.marks = [...l.marks.slice(0, 5), ...l.marks.slice(-5)];
  return { config: cfg, layers, ...(grain !== undefined && { grain }) };
}

it("caps the cells of a very tall, very thin box", () => {
  for (const id of ["low-poly-grid", "hollowed-boxes"]) {
    const svg = decodeURIComponent(renderGenerativeSVG(config(id, 1), { width: 1, height: 100_000 }));
    expect(svg.match(/<(polygon|rect x)/g)).toHaveLength(8 * 400 * 2);
  }
});

it("draws what the SDKs' shared cases say", () => {
  const cases = { width: WIDTH, height: HEIGHT, cases: CONFIGS.map(drawn) };
  if (process.env.OIM_UPDATE_CASES) {
    const lines = cases.cases.map((c) => `    ${JSON.stringify(c)}`).join(",\n");
    writeFileSync(FILE, `{\n  "width": ${WIDTH},\n  "height": ${HEIGHT},\n  "cases": [\n${lines}\n  ]\n}\n`);
  }
  expect(JSON.parse(JSON.stringify(cases))).toEqual(JSON.parse(readFileSync(FILE, "utf8")));
});
