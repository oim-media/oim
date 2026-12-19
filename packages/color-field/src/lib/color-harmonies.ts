/**
 * @license
 * Copyright (c) 2026 Xue Studios LLC
 * SPDX-License-Identifier: Apache-2.0
 */

export type HarmonyType = "complementary" | "analogous" | "triadic" | "split" | "monochromatic";

export interface ColorHarmonies {
  complementary: string[];
  analogous: string[];
  triadic: string[];
  split: string[];
  monochromatic: string[];
}

export interface PalettePreset {
  id: string;
  nombreEs: string;
  nombreEn: string;
  colors: string[];
}

export interface HsvColor {
  h: number; // 0 - 360
  s: number; // 0 - 1
  v: number; // 0 - 1
}

export function isValidHex(str: string): boolean {
  if (!str) return false;
  const clean = str.startsWith("#") ? str.slice(1) : str;
  return /^[0-9A-Fa-f]{3}$/.test(clean) || /^[0-9A-Fa-f]{6}$/.test(clean);
}

export function normalizeHex(str: string): string {
  const clean = str.startsWith("#") ? str.slice(1) : str;
  if (clean.length === 3) {
    const r = clean[0];
    const g = clean[1];
    const b = clean[2];
    return `#${r}${r}${g}${g}${b}${b}`.toUpperCase();
  }
  return `#${clean.padStart(6, "0").slice(0, 6)}`.toUpperCase();
}

export function hexToRgb(hex: string): { r: number; g: number; b: number } {
  const clean = hex.replace(/^#/, "");
  const normalized = clean.length === 3
    ? clean.split("").map((c) => c + c).join("")
    : clean;
  const num = parseInt(normalized, 16);
  if (isNaN(num) || normalized.length < 6) return { r: 24, g: 24, b: 27 };
  return {
    r: (num >> 16) & 255,
    g: (num >> 8) & 255,
    b: num & 255,
  };
}

export function rgbToHex(r: number, g: number, b: number): string {
  const clamp = (n: number) => Math.max(0, Math.min(255, Math.round(n)));
  const toHex = (n: number) => clamp(n).toString(16).padStart(2, "0").toUpperCase();
  return `#${toHex(r)}${toHex(g)}${toHex(b)}`;
}

export function hexToHsv(hex: string): HsvColor {
  const { r: r255, g: g255, b: b255 } = hexToRgb(hex);
  const r = r255 / 255;
  const g = g255 / 255;
  const b = b255 / 255;

  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const d = max - min;
  let h = 0;
  const s = max === 0 ? 0 : d / max;
  const v = max;

  if (max !== min) {
    switch (max) {
      case r:
        h = (g - b) / d + (g < b ? 6 : 0);
        break;
      case g:
        h = (b - r) / d + 2;
        break;
      case b:
        h = (r - g) / d + 4;
        break;
    }
    h /= 6;
  }
  return { h: Math.round(h * 360), s, v };
}

export function hsvToHex(h: number, s: number, v: number): string {
  const normH = ((h % 360) + 360) % 360;
  const clampedS = Math.max(0, Math.min(1, s));
  const clampedV = Math.max(0, Math.min(1, v));

  const c = clampedV * clampedS;
  const x = c * (1 - Math.abs(((normH / 60) % 2) - 1));
  const m = clampedV - c;
  let r = 0, g = 0, b = 0;

  if (normH < 60) {
    r = c; g = x; b = 0;
  } else if (normH < 120) {
    r = x; g = c; b = 0;
  } else if (normH < 180) {
    r = 0; g = c; b = x;
  } else if (normH < 240) {
    r = 0; g = x; b = c;
  } else if (normH < 300) {
    r = x; g = 0; b = c;
  } else {
    r = c; g = 0; b = x;
  }

  return rgbToHex((r + m) * 255, (g + m) * 255, (b + m) * 255);
}

/**
 * Calcula la luminancia relativa según especificación WCAG 2.1.
 */
export function getLuminance(hex: string): number {
  const { r, g, b } = hexToRgb(hex);
  const toLinear = (c: number) => {
    const s = c / 255;
    return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  };
  return 0.2126 * toLinear(r) + 0.7152 * toLinear(g) + 0.0722 * toLinear(b);
}

/**
 * Calcula el ratio de contraste WCAG entre dos colores (1 a 21).
 */
export function getContrastRatio(color1: string, color2: string): number {
  const l1 = getLuminance(color1);
  const l2 = getLuminance(color2);
  const lighter = Math.max(l1, l2);
  const darker = Math.min(l1, l2);
  return (lighter + 0.05) / (darker + 0.05);
}

/**
 * Luminancia a la que el blanco y el negro contrastan IGUAL contra un fondo.
 *
 * Sale de igualar los dos ratios de WCAG:
 *
 *   1.05 / (L + 0.05) = (L + 0.05) / 0.05   ->   L = sqrt(0.0525) - 0.05
 *
 * Por debajo conviene aclarar; por encima, oscurecer. Antes aqui habia un 0.35
 * puesto a ojo, y en la franja 0.179-0.35 elegia la direccion que NO puede
 * funcionar: sobre un gris #9F9F9F ningun color mas claro llega a 3.5 -ni el
 * blanco puro, que da 2.65-, mientras que oscureciendo se llega a 7.93. Medido
 * sobre 64.512 combinaciones: el 10.8% de las muestras incumplia el minimo que
 * esta funcion promete.
 */
export const CRUCE_LUMINANCIA = Math.sqrt(0.0525) - 0.05;

/** Si conviene aclarar el color -fondo oscuro- o oscurecerlo -fondo claro-. */
export function convieneAclararSobre(bgHex: string): boolean {
  return getLuminance(bgHex) < CRUCE_LUMINANCIA;
}

/**
 * Ajusta un color para que se lea sobre un fondo dado.
 *
 * El bucle conserva el matiz mientras puede. Si aun asi no llega al minimo,
 * suelta el matiz y remata en blanco o negro puro: contra CUALQUIER fondo uno
 * de los dos alcanza al menos 4.58 -el peor caso es un fondo justo en el cruce
 * de luminancia-, asi que a partir de aqui la promesa se cumple siempre.
 *
 * Antes el bucle daba sus seis vueltas y devolvia el candidato aunque no
 * hubiera llegado, sin decirlo.
 */
export function ensureReadableColor(fgHex: string, bgHex: string, minRatio: number = 3.5): string {
  if (getContrastRatio(fgHex, bgHex) >= minRatio) return fgHex;

  const aclarar = convieneAclararSobre(bgHex);
  const hsv = hexToHsv(fgHex);
  let candidate: string;

  if (aclarar) {
    // Fondo oscuro: subimos el valor y bajamos la saturacion, que es lo que
    // frena la luminancia.
    let v = Math.max(0.85, hsv.v);
    let s = Math.min(0.7, hsv.s);
    candidate = hsvToHex(hsv.h, s, v);
    for (let i = 0; i < 6 && getContrastRatio(candidate, bgHex) < minRatio; i++) {
      v = Math.min(1, v + 0.05);
      s = Math.max(0.15, s - 0.1);
      candidate = hsvToHex(hsv.h, s, v);
    }
  } else {
    // Fondo claro: bajamos el valor.
    let v = Math.min(0.4, hsv.v);
    const s = Math.min(0.9, Math.max(0.4, hsv.s));
    candidate = hsvToHex(hsv.h, s, v);
    for (let i = 0; i < 6 && getContrastRatio(candidate, bgHex) < minRatio; i++) {
      v = Math.max(0.05, v - 0.08);
      candidate = hsvToHex(hsv.h, s, v);
    }
  }

  if (getContrastRatio(candidate, bgHex) >= minRatio) return candidate;
  return aclarar ? "#FFFFFF" : "#000000";
}

/**
 * Genera armonías cromáticas a partir de un color base y, opcionalmente,
 * calibradas contra el color del fondo contextual para garantizar legibilidad.
 */
export function generateHarmonies(baseColorHex: string, backgroundHex?: string): ColorHarmonies {
  const safeHex = isValidHex(baseColorHex) ? normalizeHex(baseColorHex) : "#18181B";
  const bgSafe = backgroundHex && isValidHex(backgroundHex) ? normalizeHex(backgroundHex) : undefined;

  let { h, s, v } = hexToHsv(safeHex);
  const isAchromatic = s < 0.08;

  // Solo si el color base es acromático y hay fondo, derivamos un matiz armónico
  // a partir del fondo. Si el usuario eligió un matiz cromático, lo conservamos
  // incluso cuando el contraste inicial sea bajo: ensureReadableColor ajusta la
  // luminosidad sin perder el matiz elegido.
  let seedHex = safeHex;
  if (bgSafe && isAchromatic) {
    const bgHsv = hexToHsv(bgSafe);
    const isBgDark = convieneAclararSobre(bgSafe);
    const seedHue = bgHsv.s > 0.1 ? (bgHsv.h + 180) % 360 : 38;
    h = seedHue;
    s = 0.65;
    v = isBgDark ? 0.95 : 0.25;
    seedHex = hsvToHex(h, s, v);
  }

  const achromaticNoBg = isAchromatic && !bgSafe;

  // 1. Complementario (180 deg)
  const compH = (h + 180) % 360;
  const complementary = achromaticNoBg
    ? [safeHex, v > 0.5 ? "#18181B" : "#F4F4F5"]
    : [
        seedHex,
        hsvToHex(compH, Math.max(0.4, s), v),
      ];

  // 2. Análogos (-30 y +30 deg)
  const analogous = achromaticNoBg
    ? [
        hsvToHex(0, 0, Math.max(0, v - 0.2)),
        safeHex,
        hsvToHex(0, 0, Math.min(1, v + 0.2)),
      ]
    : [
        hsvToHex((h - 30 + 360) % 360, s, v),
        seedHex,
        hsvToHex((h + 30) % 360, s, v),
      ];

  // 3. Triádica (0, 120, 240 deg)
  const triadic = achromaticNoBg
    ? [
        safeHex,
        v > 0.5 ? "#71717A" : "#D4D4D8",
        v > 0.5 ? "#18181B" : "#FFFFFF",
      ]
    : [
        seedHex,
        hsvToHex((h + 120) % 360, s, v),
        hsvToHex((h + 240) % 360, s, v),
      ];

  // 4. Split-Complementary (0, 150, 210 deg)
  const split = achromaticNoBg
    ? [
        safeHex,
        v > 0.5 ? "#52525B" : "#E4E4E7",
        v > 0.5 ? "#27272A" : "#FAFAFA",
      ]
    : [
        seedHex,
        hsvToHex((h + 150) % 360, s, v),
        hsvToHex((h + 210) % 360, s, v),
      ];

  // 5. Monocromática (5 variaciones ordenadas de luminosidad / saturación)
  let monochromatic: string[];
  if (achromaticNoBg) {
    const steps = [0.96, 0.78, 0.52, 0.28, 0.09];
    let bestIdx = 0;
    let bestDiff = Infinity;
    for (let i = 0; i < steps.length; i++) {
      const diff = Math.abs(steps[i] - v);
      if (diff < bestDiff) {
        bestDiff = diff;
        bestIdx = i;
      }
    }
    monochromatic = steps.map((sv, i) => (i === bestIdx ? safeHex : hsvToHex(0, 0, sv)));
  } else if (bgSafe) {
    const aclarar = convieneAclararSobre(bgSafe);
    if (aclarar) {
      monochromatic = [
        hsvToHex(h, Math.max(0.18, s * 0.30), 1),
        hsvToHex(h, Math.max(0.35, s * 0.55), 0.96),
        hsvToHex(h, Math.max(0.50, s * 0.78), 0.92),
        hsvToHex(h, Math.max(0.68, s * 0.95), 0.86),
        hsvToHex(h, Math.min(1, Math.max(0.82, s * 1.1)), 0.78),
      ];
    } else {
      monochromatic = [
        hsvToHex(h, Math.max(0.45, s * 0.75), 0.76),
        hsvToHex(h, Math.min(1, Math.max(0.55, s * 0.90)), 0.62),
        hsvToHex(h, Math.min(1, Math.max(0.65, s)), 0.48),
        hsvToHex(h, Math.min(1, Math.max(0.75, s * 1.1)), 0.34),
        hsvToHex(h, Math.min(1, Math.max(0.85, s * 1.2)), 0.20),
      ];
    }
  } else {
    monochromatic = [
      hsvToHex(h, Math.max(0.15, s * 0.35), Math.min(1, Math.max(v + 0.32, 0.92))),
      hsvToHex(h, Math.max(0.25, s * 0.65), Math.min(1, Math.max(v + 0.16, 0.78))),
      seedHex,
      hsvToHex(h, Math.min(1, Math.max(s * 1.1, 0.4)), Math.max(0.25, Math.min(v * 0.75, 0.65))),
      hsvToHex(h, Math.min(1, Math.max(s * 1.2, 0.5)), Math.max(0.12, Math.min(v * 0.45, 0.40))),
    ];
  }

  // Si se proporcionó un color de fondo, aseguramos que todas las opciones ofrecidas
  // cumplan con el ratio de contraste para ser claramente legibles sobre dicho fondo.
  if (bgSafe) {
    const adjustList = (list: string[]) => list.map(c => ensureReadableColor(c, bgSafe));
    return {
      complementary: adjustList(complementary),
      analogous: adjustList(analogous),
      triadic: adjustList(triadic),
      split: adjustList(split),
      monochromatic: adjustList(monochromatic),
    };
  }

  return {
    complementary,
    analogous,
    triadic,
    split,
    monochromatic,
  };
}

/**
 * Paletas temáticas de diseño coordinadas con 5 tonos cada una.
 */
// Aqui vivian PALETAS_COORDINADAS: siete paletas decorativas -Marca OIM,
// Minimalista Slate, Atardecer Calido, Cyberpunk Neon, Bosque Esmeralda,
// Oceano Indigo y Sueno Pastel- que la pestaña «Temas» ofrecia. Se retiraron el
// 6 de septiembre de 2026: no tenian relacion con el proyecto ni con el resto
// del editor, y competian con los 16 kits de estilo, que si son sistemas
// pensados. The 16-kit list that replaced them went too, on 12 Sept 2026: the
// picker now shows only the project's own kit (`kitPalette` in `style-kits.ts`).

