/**
 * @license
 * Copyright (c) 2026 Xue Studios LLC
 * SPDX-License-Identifier: Apache-2.0
 */

import { expect, it } from "vitest";
import { palettesOf } from "./colors.js";
import type { Variables } from "./schema.js";

it("reads only the palettes the document names, and never writes on a prototype", () => {
  // From text, as a file brings it: `__proto__` is then a key of its own.
  const variables = JSON.parse(
    '{"modes":{"palette":["dark"]},"values":{"primary":{"dark":"#111111","light":"#ffffff","__proto__":"planted","constructor":"planted"}}}',
  ) as Variables;
  try {
    expect(palettesOf(variables)).toEqual({ dark: { primary: "#111111" } });
    expect(({} as Record<string, unknown>).primary).toBeUndefined();
    expect((Object as unknown as Record<string, unknown>).primary).toBeUndefined();
    variables.modes!.palette = ["__proto__"];
    expect(Object.entries(palettesOf(variables)!)).toEqual([["__proto__", { primary: "planted" }]]);
    expect(({} as Record<string, unknown>).primary).toBeUndefined();
  } finally {
    delete (Object.prototype as Record<string, unknown>).primary;
    delete (Object as unknown as Record<string, unknown>).primary;
  }
});
