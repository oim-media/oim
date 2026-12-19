/**
 * @license
 * Copyright (c) 2026 Xue Studios LLC
 * SPDX-License-Identifier: Apache-2.0
 */
// @vitest-environment node
import { readFileSync } from "node:fs";
import { expect, it } from "vitest";

it("the page may only reach itself and Google Fonts", () => {
  const html = readFileSync("index.html", "utf8");
  const csp = /http-equiv="Content-Security-Policy" content="([^"]+)"/.exec(html)?.[1] ?? "";
  expect(csp).toContain("default-src 'self'");
  expect(csp).toContain("connect-src 'self' https://fonts.googleapis.com https://fonts.gstatic.com https://cdn.jsdelivr.net;");
  const tokens = csp.split(/[\s;]+/);
  expect(tokens).not.toContain("'unsafe-eval'");
  expect(tokens.filter((t) => t.includes("*") || t.startsWith("http:"))).toEqual([]);
});
