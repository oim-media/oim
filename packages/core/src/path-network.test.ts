/**
 * @license
 * Copyright (c) 2026 Xue Studios LLC
 * SPDX-License-Identifier: Apache-2.0
 */

import { describe, it, expect } from "vitest";
import { networkToPathData, pathDataToNetwork, type PathNetwork } from "./path-network";
import { normalizePathData } from "./path-data";
import { styleSchema } from "./schema";

const square = (r?: number): PathNetwork => ({
  vertices: [
    { x: 0, y: 0, cornerRadius: r },
    { x: 100, y: 0, cornerRadius: r },
    { x: 100, y: 100, cornerRadius: r },
    { x: 0, y: 100, cornerRadius: r },
  ],
  segments: [0, 1, 2, 3].map((i) => ({ start: i, end: (i + 1) % 4, tangentStart: [0, 0], tangentEnd: [0, 0] })),
});

describe("networkToPathData", () => {
  it("draws a closed polygon with straight lines", () => {
    expect(networkToPathData(square())).toBe("M0 0L100 0L100 100L0 100Z");
  });

  it("rounds each corner by its own radius", () => {
    const n = square();
    n.vertices[1].cornerRadius = 20;
    expect(networkToPathData(n)).toBe("M0 0L80 0A20 20 0 0 1 100 20L100 100L0 100Z");
  });

  it("rounds the first point of a closed path too", () => {
    const d = networkToPathData(square(10));
    expect(d.startsWith("M10 0")).toBe(true);
    expect(d.match(/A10 10/g)).toHaveLength(4);
    expect(normalizePathData(d)).not.toBeNull();
  });

  it("caps a radius larger than half the shorter side", () => {
    expect(networkToPathData(square(500))).toContain("A50 50");
  });

  it("draws curves from the tangents", () => {
    const n: PathNetwork = {
      vertices: [{ x: 0, y: 0 }, { x: 100, y: 0 }],
      segments: [{ start: 0, end: 1, tangentStart: [0, -50], tangentEnd: [0, -50] }],
    };
    expect(networkToPathData(n)).toBe("M0 0C0 -50 100 -50 100 0");
  });

  it("leaves an open path open and does not round its ends", () => {
    const n: PathNetwork = {
      vertices: [{ x: 0, y: 0, cornerRadius: 9 }, { x: 50, y: 0 }],
      segments: [{ start: 0, end: 1, tangentStart: [0, 0], tangentEnd: [0, 0] }],
    };
    expect(networkToPathData(n)).toBe("M0 0L50 0");
  });

  it("is empty for an empty network", () => {
    expect(networkToPathData({ vertices: [], segments: [] })).toBe("");
  });
});

describe("pathDataToNetwork", () => {
  it("reads a closed polygon back without a duplicate closing point", () => {
    const n = pathDataToNetwork("M0 0L100 0L100 100L0 100Z")!;
    expect(n.vertices).toHaveLength(4);
    expect(n.segments).toHaveLength(4);
    expect(networkToPathData(n)).toBe("M0 0L100 0L100 100L0 100Z");
  });

  it("closes with a segment when Z returns from elsewhere", () => {
    const n = pathDataToNetwork("M0 0L10 0L10 10Z")!;
    expect(n.segments.at(-1)).toMatchObject({ start: 2, end: 0 });
  });

  it("keeps curves as tangents", () => {
    const n = pathDataToNetwork("M0 0C0 -50 100 -50 100 0")!;
    expect(n.segments[0]).toMatchObject({ tangentStart: [0, -50], tangentEnd: [0, -50] });
  });

  it("round-trips several subpaths", () => {
    const d = "M0 0L10 0L10 10Z M20 20L30 20";
    expect(networkToPathData(pathDataToNetwork(d)!)).toBe("M0 0L10 0L10 10Z M20 20L30 20");
  });

  it("is null for malformed data", () => {
    expect(pathDataToNetwork("L10 10")).toBeNull();
  });
});

describe("pathNetwork in the schema", () => {
  it("accepts a network and rejects an index out of range", () => {
    expect(styleSchema.safeParse({ pathNetwork: square(4) }).success).toBe(true);
    const bad = square();
    bad.segments[0].end = 9;
    expect(styleSchema.safeParse({ pathNetwork: bad }).success).toBe(false);
  });

  it("rejects a negative radius", () => {
    expect(styleSchema.safeParse({ pathNetwork: square(-1) }).success).toBe(false);
  });
});
