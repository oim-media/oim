/**
 * @license
 * Copyright (c) 2026 Xue Studios LLC
 * SPDX-License-Identifier: Apache-2.0
 */

import { describe, it, expect } from "vitest";
import {
  DYNAMIC_COLOR_ROLES,
  isValidDynamicColorRole,
  resolveCssVariableColor,
  sanitizeDynamicColor,
} from "./dynamic-colors";

describe("dynamic-colors", () => {
  it("valida unicamente roles semanticos permitidos en la lista blanca", () => {
    expect(isValidDynamicColorRole("primary")).toBe(true);
    expect(isValidDynamicColorRole("on-primary")).toBe(true);
    expect(isValidDynamicColorRole("secondary")).toBe(true);
    expect(isValidDynamicColorRole("on-secondary")).toBe(true);
    expect(isValidDynamicColorRole("surface")).toBe(true);
    expect(isValidDynamicColorRole("on-surface")).toBe(true);
    expect(isValidDynamicColorRole("outline")).toBe(true);
    expect(isValidDynamicColorRole("accent")).toBe(true);

    expect(isValidDynamicColorRole("invalid-role")).toBe(false);
    expect(isValidDynamicColorRole("")).toBe(false);
    expect(isValidDynamicColorRole(undefined)).toBe(false);
    expect(isValidDynamicColorRole(null)).toBe(false);
  });

  it("sanitiza colores de entrada aceptando solo hex, rgb, rgba, hsl, hsla o transparent", () => {
    expect(sanitizeDynamicColor("#FFF")).toBe("#FFF");
    expect(sanitizeDynamicColor("#18181B")).toBe("#18181B");
    expect(sanitizeDynamicColor("rgb(255, 0, 0)")).toBe("rgb(255, 0, 0)");
    expect(sanitizeDynamicColor("rgba(0, 0, 0, 0.5)")).toBe("rgba(0, 0, 0, 0.5)");
    expect(sanitizeDynamicColor("hsl(120, 100%, 50%)")).toBe("hsl(120, 100%, 50%)");
    expect(sanitizeDynamicColor("hsla(120, 100%, 50%, 0.3)")).toBe("hsla(120, 100%, 50%, 0.3)");
    expect(sanitizeDynamicColor("transparent")).toBe("transparent");

    expect(sanitizeDynamicColor("bad_color_injection")).toBe(undefined);
    expect(sanitizeDynamicColor("")).toBe(undefined);
    expect(sanitizeDynamicColor(undefined)).toBe(undefined);
  });

  it("contiene los 8 roles semanticos en DYNAMIC_COLOR_ROLES", () => {
    expect(DYNAMIC_COLOR_ROLES).toEqual([
      "primary",
      "on-primary",
      "secondary",
      "on-secondary",
      "surface",
      "on-surface",
      "outline",
      "accent",
    ]);
  });
  it("resuelve cadenas var(--...) a colores concretos", () => {
    expect(resolveCssVariableColor("var(--primary)")).toBe("#18181B");
    expect(resolveCssVariableColor("var(--text)")).toBe("#18181B");
    expect(resolveCssVariableColor("var(--oim-blue)")).toBe("#2563EB");
    expect(resolveCssVariableColor("var(--custom-unknown, #123456)")).toBe("#123456");
    expect(resolveCssVariableColor("#FF0000")).toBe("#FF0000");
    expect(resolveCssVariableColor("rgba(0,0,0,0.5)")).toBe("rgba(0,0,0,0.5)");
  });
});
