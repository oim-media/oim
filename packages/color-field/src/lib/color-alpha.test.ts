/**
 * @license
 * Copyright (c) 2026 Xue Studios LLC
 * SPDX-License-Identifier: Apache-2.0
 */

import { describe, it, expect } from "vitest";
import { splitAlpha, joinAlpha } from "./color-alpha";

describe("splitAlpha: la transparencia propia de un color", () => {
  it("el azul con el que nacen los rectangulos es un 15%, no un 100%", () => {
    expect(splitAlpha("rgba(37, 99, 235, 0.15)")).toEqual({ hex: "#2563EB", alpha: 0.15 });
  });

  it("un hex de 6 o de 3 digitos es opaco", () => {
    expect(splitAlpha("#2563eb")).toEqual({ hex: "#2563EB", alpha: 1 });
    expect(splitAlpha("#fff")).toEqual({ hex: "#FFFFFF", alpha: 1 });
  });

  it("un hex de 8 digitos lleva su transparencia en los dos ultimos", () => {
    expect(splitAlpha("#2563EB80")).toEqual({ hex: "#2563EB", alpha: 0.5 });
  });

  it("rgb sin alfa es opaco", () => {
    expect(splitAlpha("rgb(0, 0, 0)")).toEqual({ hex: "#000000", alpha: 1 });
  });

  it("lo que no es un color plano no se toca", () => {
    expect(splitAlpha("transparent")).toBeNull();
    expect(splitAlpha("var(--oim-color-primary)")).toBeNull();
    expect(splitAlpha("")).toBeNull();
    expect(splitAlpha(undefined)).toBeNull();
  });
});

describe("joinAlpha: vuelve a juntar hex y transparencia", () => {
  it("opaco se queda en hex, sin rgba", () => {
    expect(joinAlpha("#2563EB", 1)).toBe("#2563EB");
  });

  it("con transparencia escribe rgba, que el player acepta", () => {
    expect(joinAlpha("#2563EB", 0.4)).toBe("rgba(37, 99, 235, 0.4)");
  });

  it("fuera de rango se recorta a 0..1", () => {
    expect(joinAlpha("#000000", -1)).toBe("rgba(0, 0, 0, 0)");
    expect(joinAlpha("#000000", 7)).toBe("#000000");
  });

  it("ida y vuelta conserva el color", () => {
    const c = splitAlpha(joinAlpha("#F59E0B", 0.25))!;
    expect(c).toEqual({ hex: "#F59E0B", alpha: 0.25 });
  });
});
