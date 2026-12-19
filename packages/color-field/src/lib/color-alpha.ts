/**
 * @license
 * Copyright (c) 2026 Xue Studios LLC
 * SPDX-License-Identifier: Apache-2.0
 */

/**
 * A colour's own transparency, apart from its hue.
 *
 * The colour picker works in 6-digit hex (saturation square, hue, RGB fields),
 * but a fill can carry transparency: new rectangles are born as
 * `rgba(37, 99, 235, 0.15)`. The picker's bar used to edit the LAYER's
 * opacity instead, so it said 100% over a colour at 15% (reported 12 Sept).
 *
 * The player accepts both `rgba()` and 8-digit hex (core `isSafeCssColor`);
 * `rgba()` is what gets written, because it is the form the editor's old
 * fills already use and it reads the same in any tool.
 */

export interface ColorWithAlpha {
  /** `#RRGGBB`, upper case. */
  hex: string;
  /** 0 to 1, two decimals. */
  alpha: number;
}

const HEX_3_OR_6 = /^#?([0-9a-f]{3}|[0-9a-f]{6})$/i;
const HEX_8 = /^#?([0-9a-f]{6})([0-9a-f]{2})$/i;
const RGB_FN = /^rgba?\(\s*(\d{1,3})\s*,\s*(\d{1,3})\s*,\s*(\d{1,3})\s*(?:,\s*([\d.]+)\s*)?\)$/i;

const round2 = (n: number) => Math.round(n * 100) / 100;
const clamp01 = (n: number) => Math.min(1, Math.max(0, n));
const byte = (n: number) => Math.min(255, Math.max(0, Math.round(n)));
const toHex2 = (n: number) => byte(n).toString(16).padStart(2, "0").toUpperCase();

/** Splits a colour into hex and alpha, or `null` if it is not a plain colour (`transparent`, `var()`, ...). */
export function splitAlpha(value: string | null | undefined): ColorWithAlpha | null {
  if (typeof value !== "string") return null;
  const v = value.trim();

  const h8 = HEX_8.exec(v);
  if (h8) return { hex: `#${h8[1].toUpperCase()}`, alpha: round2(parseInt(h8[2], 16) / 255) };

  const h = HEX_3_OR_6.exec(v);
  if (h) {
    const six = h[1].length === 3 ? h[1].split("").map((c) => c + c).join("") : h[1];
    return { hex: `#${six.toUpperCase()}`, alpha: 1 };
  }

  const fn = RGB_FN.exec(v);
  if (fn) {
    const alpha = fn[4] === undefined ? 1 : round2(clamp01(parseFloat(fn[4])));
    return { hex: `#${toHex2(+fn[1])}${toHex2(+fn[2])}${toHex2(+fn[3])}`, alpha };
  }
  return null;
}

/** Joins hex and alpha: the hex itself when opaque, `rgba()` otherwise. */
export function joinAlpha(hex: string, alpha: number): string {
  const a = round2(clamp01(alpha));
  const clean = hex.replace(/^#/, "").toUpperCase();
  if (a >= 1) return `#${clean}`;
  const n = parseInt(clean, 16);
  return `rgba(${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255}, ${a})`;
}
