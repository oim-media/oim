/**
 * @license
 * Copyright (c) 2026 Xue Studios LLC
 * SPDX-License-Identifier: Apache-2.0
 */

import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { generatePatternSVG, PATTERN_PRESET_SVGS, patternLap, patternSpread, recolorPatternSvg } from "./patterns";
import { patternLayerCss } from "./fill";

const svgDe = (uri: string) => decodeURIComponent(uri.replace(/^data:image\/svg\+xml;utf8,/, ""));
const base = { type: "stars", bgColor: "#0F172A", fgColor: "#38BDF8", scale: 1 };

describe("phase B: quantity and dispersion per figure", () => {
  it("without per-figure lists, the tile is IDENTICAL to the earlier one", () => {
    const before = readFileSync(new URL("./__fixtures__/pattern-no-lists.txt", import.meta.url), "utf8");
    expect(generatePatternSVG({ ...base, colors: ["#38BDF8", "#EC4899"], svgs: ["stars", "heart"], sizes: [1, 1.5], count: 15, dispersion: 0.5 })).toBe(before);
  });

  it("with counts, each figure places exactly its quantity, on its grid", () => {
    const svg = svgDe(generatePatternSVG({ ...base, svgs: ["dots"], counts: [4], dispersions: [0] }));
    // 4 figures on a 2x2 grid of an 160px tile, no jitter: centres at 40 and 120.
    expect(svg.match(/translate\(-12, -12\)/g)?.length).toBe(4);
    for (const c of ["translate(40, 40)", "translate(120, 40)", "translate(40, 120)", "translate(120, 120)"]) expect(svg).toContain(c);
  });

  it("two figures with different quantities add up their quantities", () => {
    const svg = svgDe(generatePatternSVG({ ...base, svgs: ["dots", "stars"], counts: [1, 4], dispersions: [0, 0] }));
    expect(svg.match(/translate\(-12, -12\)/g)?.length).toBe(5);
  });
});

describe("phase B: figure safety", () => {
  it("a text figure is escaped", () => {
    const svg = svgDe(generatePatternSVG({ ...base, svgs: ['<b>"x"&'], counts: [1], dispersions: [0] }));
    expect(svg).toContain("&lt;b&gt;&quot;x&quot;&amp;");
    expect(svg).not.toContain("<b>");
  });

  it("a figure longer than 8000 characters falls back to the preset", () => {
    const svg = svgDe(generatePatternSVG({ ...base, svgs: ["x".repeat(9000)], counts: [1], dispersions: [0] }));
    expect(svg).not.toContain("xxxxxxxxxx");
    expect(svg).toContain(PATTERN_PRESET_SVGS.stars.slice(0, 20));
  });
});

describe("custom figures: colour and size", () => {
  const one = (figure: string, extra = {}) =>
    svgDe(generatePatternSVG({ ...base, bgColor: "#0A1228", fgColor: "#FFFFFF", svgs: [figure], colors: ["#FFFFFF"], counts: [1], dispersions: [0], ...extra }));

  it("currentColor is the figure's colour in both layouts, for a drawing and for text", () => {
    const flake = '<svg width="100%" height="100%" viewBox="0 0 24 24"><path fill="currentColor" d="M4 4h16v16H4z"/></svg>';
    for (const svg of [one(flake), one(flake, { counts: undefined, dispersions: undefined, count: 1 }), one('<path stroke="currentColor" d="M4 4h16"/>'), one("★")]) {
      expect(svg).not.toMatch(/currentColor/i);
      expect(svg).toMatch(/(fill|stroke)="#FFFFFF"[^>]*(d=|>★)/);
    }
  });

  it("an outline icon keeps the paint its root states", () => {
    const svg = one('<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M4 4L20 20"/></svg>');
    expect(svg).toContain('<g fill="none" stroke="#FFFFFF" stroke-width="2"><path d="M4 4L20 20"/></g>');
  });

  it("another viewBox is fitted and centred in the 24-unit box", () => {
    expect(one('<svg viewBox="0 0 256 256"><path d="M0 0h256"/></svg>')).toContain('transform="translate(0, 0) scale(0.09375)"');
    expect(one('<svg viewBox="-10 0 20 40"><path d="M0 0h9"/></svg>')).toContain('transform="translate(12, 0) scale(0.6)"');
    expect(one('<svg width="48" height="48px"><path d="M0 0h9"/></svg>')).toContain("scale(0.5)");
    for (const root of ['viewBox="0 0 24 24"', 'viewBox="0 0 0 0"', 'viewBox="a b"', ""]) {
      expect(one(`<svg ${root}><path d="M0 0h9"/></svg>`)).toContain('<g stroke-width="1"><path');
    }
  });
});

describe("phase B: CSS compatibility of the data URI", () => {
  it("escapes parentheses in the URI so CSS parsers do not discard the background", () => {
    const uri = generatePatternSVG({ ...base, counts: [1], dispersions: [0] });
    const withoutPrefix = uri.replace(/^data:image\/svg\+xml;utf8,/, "");
    expect(withoutPrefix).toContain("%28");
    expect(withoutPrefix).toContain("%29");
    expect(withoutPrefix).not.toContain("(");
    expect(withoutPrefix).not.toContain(")");
  });
});

describe("recolorPatternSvg: keeps the geometry and reassigns colors", () => {
  it("replaces the background and figures, keeping the SVG structure intact", () => {
    const originalSvg = '<svg xmlns="http://www.w3.org/2000/svg" width="160" height="160"><rect width="100%" height="100%" fill="#18181b"/><g transform="translate(20, 20)" fill="#a3e635"><circle cx="12" cy="12" r="6"/></g><g transform="translate(60, 20)" fill="#a3e635"><circle cx="12" cy="12" r="6"/></g></svg>';
    const recolored = recolorPatternSvg(
      originalSvg,
      "#18181b",
      "#0f172a",
      "#a3e635",
      "#c084fc"
    );
    expect(recolored).toContain('fill="#0f172a"');
    expect(recolored).toContain('fill="#c084fc"');
    expect(recolored).not.toContain('fill="#18181b"');
    expect(recolored).not.toContain('fill="#a3e635"');
    expect(recolored).toContain('translate(20, 20)');
    expect(recolored).toContain('translate(60, 20)');
  });

  it("replaces colors regardless of letter case", () => {
    const originalSvg = '<svg><rect fill="#18181B"/><circle fill="#A3E635"/></svg>';
    const recolored = recolorPatternSvg(
      originalSvg,
      "#18181b",
      "#222222",
      "#a3e635",
      "#ff00ff"
    );
    expect(recolored).toBe('<svg><rect fill="#222222"/><circle fill="#ff00ff"/></svg>');
  });

  it("supports a list of several colors", () => {
    const originalSvg = '<svg><rect fill="#000"/><path fill="#111"/><path fill="#222"/></svg>';
    const recolored = recolorPatternSvg(
      originalSvg,
      "#000",
      "#fff",
      "#111",
      "#aaa",
      ["#111", "#222"],
      ["#aaa", "#bbb"]
    );
    expect(recolored).toBe('<svg><rect fill="#fff"/><path fill="#aaa"/><path fill="#bbb"/></svg>');
  });

  it("swaps an inverted pair in one pass, without repainting the first change", () => {
    const svg = '<svg><rect fill="#ffffff"/><circle fill="#000000"/></svg>';
    expect(recolorPatternSvg(svg, "#ffffff", "#000000", "#000000", "#ffffff")).toBe(
      '<svg><rect fill="#000000"/><circle fill="#ffffff"/></svg>'
    );
  });

  it("does not match a short hex inside a longer one", () => {
    const svg = '<svg><rect fill="#ffffff"/><circle fill="#fff"/></svg>';
    expect(recolorPatternSvg(svg, "#fff", "#111", "#222", "#333")).toBe(
      '<svg><rect fill="#ffffff"/><circle fill="#111"/></svg>'
    );
  });

  it("returns an empty string if the input SVG is empty", () => {
    expect(recolorPatternSvg("", "#000", "#111", "#222", "#333")).toBe("");
  });
});

describe("spread: the pattern goes over several tiles before it repeats", () => {
  const snow = { fillPatternType: "stars", fillPatternSvgs: ["stars", "heart"], fillPatternCounts: [8, 4], fillPatternDispersions: [1, 1], fillPatternColors: ["#fff", "#f00"] };
  const centres = (uri: string, side: number) =>
    [...svgDe(uri).matchAll(/<use href="#f\d+" transform="translate\(([-\d.]+), ([-\d.]+)\)/g)].map((m) => [+m[1], +m[2]]).filter(([x, y]) => x >= 0 && x < side && y >= 0 && y < side);
  const tile = (spread: number, over = {}) => generatePatternSVG({ ...base, svgs: ["stars", "heart"], counts: [8, 4], dispersions: [1, 1], colors: ["#fff", "#f00"], spread, ...over });

  it("keeps the figures per 160-unit tile, and none sits on another", () => {
    const placed = centres(tile(3), 480);
    expect(placed).toHaveLength(12 * 9);
    const gaps = placed.map(([x, y], i) => Math.min(...placed.filter((_, j) => j !== i).map(([a, b]) => {
      const dx = Math.abs(a - x), dy = Math.abs(b - y);
      return Math.hypot(Math.min(dx, 480 - dx), Math.min(dy, 480 - dy));
    })));
    expect(Math.min(...gaps)).toBeGreaterThan(18);
  });

  it("without dispersion the rows and columns stay straight", () => {
    const placed = centres(tile(2, { svgs: ["dots"], counts: [4], dispersions: [0] }), 320);
    expect(placed.map(([x]) => x)).toEqual([40, 120, 200, 280, 40, 120, 200, 280, 40, 120, 200, 280, 40, 120, 200, 280]);
  });

  it("a figure that crosses an edge is drawn on the other side too", () => {
    const all = [...svgDe(tile(3)).matchAll(/<use /g)].length;
    expect(all).toBeGreaterThan(12 * 9);
  });

  it("a heavy figure is written once, not once per copy", () => {
    const icon = `<svg viewBox="0 0 24 24"><path d="M0 0${"L1 1".repeat(500)}Z"/></svg>`;
    expect(svgDe(tile(4, { svgs: [icon], counts: [10] })).split("L1 1L1 1L1 1").length).toBeLessThan(200);
  });

  it("is 1 when unset, at most 4, and less for a crowd", () => {
    expect(patternSpread(snow)).toBe(1);
    expect(patternSpread({ ...snow, fillPatternSpread: 3 })).toBe(3);
    expect(patternSpread({ ...snow, fillPatternSpread: 99 })).toBe(4);
    expect(patternSpread({ ...snow, fillPatternSpread: Number.NaN })).toBe(1);
    expect(patternSpread({ ...snow, fillPatternSpread: 4, fillPatternCounts: [60, 60] })).toBe(2);
    expect(patternSpread({ ...snow, fillPatternSpread: 4, fillPatternCounts: [1e9] })).toBe(1);
  });

  it("the layer sizes the tile and times the lap so the figures keep their pace", () => {
    const css = patternLayerCss({ ...snow, fillPatternSpread: 3, fillPatternScale: 2, fillPatternSpeed: 10, fillPatternDirection: "down" } as never) as Record<string, string>;
    expect(css.backgroundSize).toBe("960px 960px");
    expect(css["--oim-bg-tile"]).toBe("960px");
    expect(css.animation).toContain("down 30s");
    expect(patternLap(10, "pulse", 3)).toBe(10);
  });
});

describe("bubbles", () => {
  it("the ring takes the figure's colour, in the tile and in a wider one", () => {
    for (const spread of [1, 3]) {
      const svg = decodeURIComponent(generatePatternSVG({ type: "bubbles", bgColor: "transparent", fgColor: "#ff0000", spread }));
      expect(svg).toContain('r="8" fill="none" stroke="#ff0000" stroke-width="2"');
      expect(svg).not.toContain("currentColor");
    }
  });
});
