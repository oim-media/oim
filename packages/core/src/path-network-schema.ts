/**
 * @license
 * Copyright (c) 2026 Xue Studios LLC
 * SPDX-License-Identifier: Apache-2.0
 */

import { z } from "zod";

const finite = z.number().finite();

/**
 * The editable points of a free path (path-network.ts), shared by 1.x `style.pathNetwork`
 * and 2.0 `geometry.network`. Only an editor reads it: renderers draw the path data.
 */
export const pathNetworkSchema = z.object({
  vertices: z.array(z.object({
    x: finite, y: finite,
    cornerRadius: finite.min(0).optional(),
    mirror: z.enum(["angle-length", "angle", "none"]).optional(),
  })).max(2000),
  segments: z.array(z.object({
    start: z.number().int().min(0), end: z.number().int().min(0),
    tangentStart: z.tuple([finite, finite]), tangentEnd: z.tuple([finite, finite]),
  })).max(2000),
}).refine((n) => n.segments.every((s) => s.start < n.vertices.length && s.end < n.vertices.length), {
  message: "pathNetwork: a segment points at a vertex that does not exist",
});
