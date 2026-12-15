/**
 * @license
 * Copyright (c) 2026 Xue Studios LLC
 * SPDX-License-Identifier: Apache-2.0
 */

import { describe, expect, it } from "vitest";
import { lottieData } from "./blocks/lottie.js";
import { generateArtisticTextSvgString } from "./blocks/artisticText.js";
import { neutralizeExternalCssUrls, requestsOutsideByCss } from "./runtime/sanitize.js";

describe("scene security hardening", () => {
  it("strips Lottie fonts and external asset URLs while keeping vector precomps and embedded raster assets", () => {
    const raw = JSON.stringify({
      layers: [],
      fonts: {
        list: [
          { fName: "Evil", fFamily: "Evil", fPath: "https://evil.test/style.css", origin: 1 },
        ],
      },
      assets: [
        { id: "precomp_1", layers: [] },
        { id: "ext_img", u: "https://evil.test/", p: "track.png", e: 0 },
        { id: "svg_data", u: "", p: "data:image/svg+xml,<svg/>", e: 1 },
        { id: "safe_png", u: "https://ignored/", p: "data:image/png;base64,AAAA", e: 1 },
      ],
    });
    const parsed = lottieData(raw) as Record<string, unknown>;
    expect(parsed).toBeDefined();
    expect(parsed.fonts).toBeUndefined();
    const assets = parsed.assets as Array<Record<string, unknown>>;
    expect(assets.map((a) => a.id)).toEqual(["precomp_1", "safe_png"]);
    expect(assets[1].u).toBe("");
  });

  it("ignores non-numeric attribute injection values in generateArtisticTextSvgString", () => {
    const svg = generateArtisticTextSvgString({
      text: "Hi",
      width: '100"><foreignObject/>' as unknown as number,
      height: 120,
      fontFamily: "Inter",
      fontSize: '48" onload="alert(1)' as unknown as number,
      bold: true,
      letterSpacing: 0,
      lineHeight: 1.2,
      fillColor: "#FFFFFF",
      curvePathD: "",
      isCurved: false,
      extrusionLayers: [],
      outerStrokeWidth: 0,
      innerStrokeWidth: 0,
    });
    expect(svg).not.toContain("foreignObject");
    expect(svg).not.toContain("onload");
    expect(svg).toContain('viewBox="0 0 400 120"');
  });

  it("neutralizes external CSS url() even with multiline comments", () => {
    const malicious = 'background-image: url(/*\n*/"https://evil.test/track.png")';
    expect(neutralizeExternalCssUrls(malicious)).toBe("background-image: none");
    expect(requestsOutsideByCss(malicious)).toBe(true);
  });
});
