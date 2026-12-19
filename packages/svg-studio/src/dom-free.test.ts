/**
 * @license
 * Copyright (c) 2026 Xue Studios LLC
 * SPDX-License-Identifier: Apache-2.0
 */
import { readdirSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { expect, it } from "vitest";

// The MCP Worker imports this engine, and a Worker has no DOM.
it("the engine uses no DOM", () => {
  const dir = fileURLToPath(new URL("./", import.meta.url));
  const sources = readdirSync(dir).filter((f) => f.endsWith(".ts") && !f.endsWith(".test.ts"));
  expect(sources.length).toBeGreaterThan(3);
  const offenders = sources.filter((f) => /\b(document\.|window\.|DOMParser|XMLSerializer)/.test(readFileSync(dir + f, "utf8")));
  expect(offenders).toEqual([]);
});
