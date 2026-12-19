/**
 * @license
 * Copyright (c) 2026 Xue Studios LLC
 * SPDX-License-Identifier: Apache-2.0
 */

import { describe, it, expect } from "vitest";
import {
  generateHarmonies,
  hexToHsv,
  hsvToHex,
  getContrastRatio,
  getLuminance,
  ensureReadableColor,
  CRUCE_LUMINANCIA,
} from "./color-harmonies";

describe("color-harmonies", () => {
  it("convierte hex a HSV y de vuelta de forma consistente", () => {
    const hex = "#FF0000";
    const hsv = hexToHsv(hex);
    expect(hsv.h).toBe(0);
    expect(hsv.s).toBe(1);
    expect(hsv.v).toBe(1);

    const backHex = hsvToHex(hsv.h, hsv.s, hsv.v);
    expect(backHex.toUpperCase()).toBe("#FF0000");
  });

  it("calcula el color complementario exacto a 180 grados", () => {
    // Para rojo puro (#FF0000, 0 deg), el complementario es cian puro (#00FFFF, 180 deg)
    const harmonies = generateHarmonies("#FF0000");
    expect(harmonies.complementary).toHaveLength(2);
    expect(harmonies.complementary[0].toUpperCase()).toBe("#FF0000");
    expect(harmonies.complementary[1].toUpperCase()).toBe("#00FFFF");
  });

  it("calcula armonías análogas a -30 y +30 grados", () => {
    const harmonies = generateHarmonies("#FF0000");
    expect(harmonies.analogous).toHaveLength(3);
    expect(harmonies.analogous[1].toUpperCase()).toBe("#FF0000");
    // -30 deg = 330 deg (rosa/magenta cálido), +30 deg (naranja)
    expect(harmonies.analogous[0]).toMatch(/^#[0-9A-F]{6}$/i);
    expect(harmonies.analogous[2]).toMatch(/^#[0-9A-F]{6}$/i);
  });

  it("calcula armonía triádica a 120 y 240 grados", () => {
    const harmonies = generateHarmonies("#FF0000"); // 0 deg
    expect(harmonies.triadic).toHaveLength(3);
    expect(harmonies.triadic[0].toUpperCase()).toBe("#FF0000");
    // 120 deg = verde puro (#00FF00), 240 deg = azul puro (#0000FF)
    expect(harmonies.triadic[1].toUpperCase()).toBe("#00FF00");
    expect(harmonies.triadic[2].toUpperCase()).toBe("#0000FF");
  });

  it("calcula escala monocromática sin alterar el matiz", () => {
    const harmonies = generateHarmonies("#3B82F6");
    expect(harmonies.monochromatic).toHaveLength(5);
    harmonies.monochromatic.forEach((hex) => {
      const hsv = hexToHsv(hex);
      // El matiz debe mantenerse dentro de tolerancia
      expect(Math.abs(hsv.h - hexToHsv("#3B82F6").h)).toBeLessThanOrEqual(2);
    });
  });

  it("maneja casos acromáticos (blanco, negro, grises) de forma controlada", () => {
    const harmoniesWhite = generateHarmonies("#FFFFFF");
    expect(harmoniesWhite.complementary).toHaveLength(2);
    expect(harmoniesWhite.monochromatic).toHaveLength(5);

    const harmoniesBlack = generateHarmonies("#000000");
    expect(harmoniesBlack.triadic).toHaveLength(3);

    const harmoniesInvalid = generateHarmonies("not-a-color");
    expect(harmoniesInvalid.complementary[0]).toBe("#18181B");
  });

  it("calcula contraste WCAG y asegura colores legibles sobre fondo oscuro o claro", () => {
    const bgDark = "#082F49"; // Azul oscuro del generativo stacked-waves
    const darkColor = "#18181B";

    // Ratio entre negro y azul oscuro es bajísimo (< 1.5)
    expect(getContrastRatio(darkColor, bgDark)).toBeLessThan(2.0);

    // ensureReadableColor debe elevar el color para que contraste >= 3.5:1
    const readableFg = ensureReadableColor(darkColor, bgDark, 3.5);
    expect(getContrastRatio(readableFg, bgDark)).toBeGreaterThanOrEqual(3.5);

    // Al generar armonías sobre un fondo oscuro para un texto negro,
    // todas las armonías deben resultar legibles sobre el fondo
    const harmoniesOnDark = generateHarmonies(darkColor, bgDark);
    Object.values(harmoniesOnDark).flat().forEach((c) => {
      const ratio = getContrastRatio(c, bgDark);
      expect(ratio).toBeGreaterThanOrEqual(3.5);
    });
  });
});

describe("legibilidad garantizada sobre cualquier fondo", () => {
  // El fallo estaba aqui: con el umbral en 0.35, un gris medio se trataba como
  // fondo oscuro y la funcion aclaraba. Sobre #9F9F9F ningun color mas claro
  // llega a 3.5 -ni el blanco, que da 2.65-; oscureciendo se llega a 7.93.
  it("sobre un gris medio elige oscurecer, que es la unica direccion posible", () => {
    const ajustado = ensureReadableColor("#9F9F9F", "#9F9F9F");
    expect(getContrastRatio(ajustado, "#9F9F9F")).toBeGreaterThanOrEqual(3.5);
    expect(getLuminance(ajustado)).toBeLessThan(getLuminance("#9F9F9F"));
  });

  it("el cruce cae donde blanco y negro contrastan igual", () => {
    expect(CRUCE_LUMINANCIA).toBeCloseTo(0.179, 3);
    const enElCruce = "#767676"; // luminancia ~0.181
    const vsBlanco = getContrastRatio(enElCruce, "#FFFFFF");
    const vsNegro = getContrastRatio(enElCruce, "#000000");
    expect(Math.abs(vsBlanco - vsNegro)).toBeLessThan(0.2);
  });

  it("cumple el minimo contra CUALQUIER fondo, sin excepciones", () => {
    let peor = Infinity;
    let culpable = "";
    for (let h = 0; h < 360; h += 15)
      for (const s of [0, 0.3, 0.6, 0.9])
        for (const v of [0.05, 0.2, 0.35, 0.5, 0.65, 0.8, 1]) {
          const fondo = hsvToHex(h, s, v);
          for (const base of ["#18181B", "#FFFFFF", "#F59E0B", "#3B82F6", "#DC2626", "#71717A"])
            for (const lista of Object.values(generateHarmonies(base, fondo)))
              for (const c of lista) {
                const r = getContrastRatio(c, fondo);
                if (r < peor) { peor = r; culpable = `${c} sobre ${fondo}`; }
              }
        }
    expect(peor, `el peor caso fue ${culpable}`).toBeGreaterThanOrEqual(3.5);
  });

  it("cuando el matiz no da mas de si, remata en blanco o negro puro", () => {
    // Un fondo casi negro con un color base casi negro: el bucle no puede
    // conservar el matiz de un acromatico, asi que suelta y remata.
    const ajustado = ensureReadableColor("#050505", "#000000", 12);
    expect(getContrastRatio(ajustado, "#000000")).toBeGreaterThanOrEqual(12);
  });
});

describe("armonías neutras, preservación de matiz y variedad monocromática", () => {
  it("acromáticos sin fondo producen una escala monocromática estrictamente neutra y sin duplicados", () => {
    for (const neutral of ["#000000", "#FFFFFF", "#808080"]) {
      const { monochromatic } = generateHarmonies(neutral);
      expect(monochromatic).toHaveLength(5);
      expect(new Set(monochromatic).size).toBe(5);
      for (const hex of monochromatic) {
        const n = parseInt(hex.slice(1), 16);
        const r = (n >> 16) & 255;
        const g = (n >> 8) & 255;
        const b = n & 255;
        expect(r).toBe(g);
        expect(g).toBe(b);
      }
    }
  });

  it("un color cromático claro sobre fondo blanco conserva su matiz (no salta a ámbar)", () => {
    const cyan = "#06B6D4";
    const { complementary, analogous, triadic, split, monochromatic } = generateHarmonies(cyan, "#FFFFFF");
    const cyanHue = hexToHsv(cyan).h;
    const monoHues = monochromatic.map((c) => hexToHsv(c).h);
    // Ningún tono monocromático debe saltar al ámbar (~38°): todos quedan cerca del cian (~189°)
    for (const h of monoHues) {
      expect(Math.abs(h - cyanHue)).toBeLessThanOrEqual(8);
    }
    for (const c of [...complementary, ...analogous, ...triadic, ...split, ...monochromatic]) {
      expect(getContrastRatio(c, "#FFFFFF")).toBeGreaterThanOrEqual(3.5);
    }
  });

  it("monocromática con fondo conserva variedad (al menos 4 tonos únicos legibles)", () => {
    for (const bg of ["#FFFFFF", "#18181B"]) {
      const { monochromatic } = generateHarmonies("#3B82F6", bg);
      expect(monochromatic).toHaveLength(5);
      expect(new Set(monochromatic).size).toBeGreaterThanOrEqual(4);
      for (const c of monochromatic) {
        expect(getContrastRatio(c, bg)).toBeGreaterThanOrEqual(3.5);
      }
    }
  });
});
