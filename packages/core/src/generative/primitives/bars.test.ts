/**
 * @license
 * Copyright (c) 2026 Xue Studios LLC
 * SPDX-License-Identifier: Apache-2.0
 */

import { describe, expect, it } from "vitest";
import { renderGenerativeSVG } from "../index.js";
import { svgToPaths } from "../../v2/upgrade/svg-paths.js";

const decode = (uri: string) => decodeURIComponent(uri.replace("data:image/svg+xml;utf8,", ""));

describe("prism-bars generator", () => {
  const palette = {
    mode: "palette" as const,
    stops: ["#05060F", "#102486", "#4C5BE0", "#B387E8", "#F88AC8", "#FF4E68"],
  };

  it.each(["ramp", "crest", "valley", "wave", "flat", "pulse"] as const)(
    "renders envelope=%s cleanly with per-bar linearGradients",
    (envelope) => {
      const svg = decode(
        renderGenerativeSVG(
          { generatorId: "prism-bars", seed: 42, params: { envelope, count: 10 }, colors: palette },
          { width: 1280, height: 960 },
        ),
      );
      expect(svg).toContain("<linearGradient");
      expect((svg.match(/<rect /g) ?? []).length).toBeGreaterThanOrEqual(10);
    },
  );

  it("supports horizontal orientation and all three anchors (end, start, center)", () => {
    for (const anchor of ["end", "start", "center"] as const) {
      const svg = decode(
        renderGenerativeSVG(
          {
            generatorId: "prism-bars",
            seed: 7,
            params: { envelope: "crest", orientation: "horizontal", anchor, count: 8 },
            colors: palette,
          },
          { width: 1000, height: 600 },
        ),
      );
      expect(svg).toContain("<linearGradient");
      expect(svg).toContain('width="1000"');
    }
  });

  it("reverses slope when spread is negative and adds blur filter when softness > 0", () => {
    const pos = decode(
      renderGenerativeSVG(
        { generatorId: "prism-bars", seed: 1, params: { envelope: "ramp", spread: 0.7, count: 6 }, colors: palette },
        { width: 600, height: 400 },
      ),
    );
    const neg = decode(
      renderGenerativeSVG(
        { generatorId: "prism-bars", seed: 1, params: { envelope: "ramp", spread: -0.7, count: 6 }, colors: palette },
        { width: 600, height: 400 },
      ),
    );
    expect(pos).not.toBe(neg);

    const soft = decode(
      renderGenerativeSVG(
        { generatorId: "prism-bars", seed: 1, params: { envelope: "crest", softness: 12, count: 8 }, colors: palette },
        { width: 1080, height: 1080 },
      ),
    );
    expect(soft).toContain("<feGaussianBlur");
  });

  it("is deterministic for pulse envelope with the same seed", () => {
    const a = renderGenerativeSVG(
      { generatorId: "prism-bars", seed: 99, params: { envelope: "pulse", count: 12, gap: 0.12 }, colors: palette },
      { width: 800, height: 600 },
    );
    const b = renderGenerativeSVG(
      { generatorId: "prism-bars", seed: 99, params: { envelope: "pulse", count: 12, gap: 0.12 }, colors: palette },
      { width: 800, height: 600 },
    );
    expect(a).toBe(b);
  });

  it("produces sharp-mode SVG that parses cleanly into v2 paths with fillGradient", () => {
    const xml = decode(
      renderGenerativeSVG(
        { generatorId: "prism-bars", seed: 42, params: { envelope: "ramp", count: 6, softness: 0 }, colors: palette },
        { width: 1280, height: 960 },
      ),
    );
    const parsed = svgToPaths(xml);
    expect(parsed.ok).toBe(true);
    if (parsed.ok) {
      expect(parsed.value.paths.length).toBe(6);
      expect(parsed.value.paths[0].fillGradient?.type).toBe("linear");
    }
  });

  it("supports flip toggle and keeps the empty base transparent so Background colour shows through", () => {
    const normal = decode(
      renderGenerativeSVG(
        { generatorId: "prism-bars", seed: 1, params: { envelope: "ramp", flip: false, count: 6, spread: 0.7 }, colors: { ...palette, background: "#022C22", backgroundVisible: true } },
        { width: 600, height: 400 },
      ),
    );
    const flipped = decode(
      renderGenerativeSVG(
        { generatorId: "prism-bars", seed: 1, params: { envelope: "ramp", flip: true, count: 6, spread: 0.7 }, colors: { ...palette, background: "#022C22", backgroundVisible: true } },
        { width: 600, height: 400 },
      ),
    );
    expect(normal).not.toBe(flipped);
    expect(normal).toContain('stop-opacity="0"');
    expect(normal).toContain('fill="#022C22"');
  });
});
