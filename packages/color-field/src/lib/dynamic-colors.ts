/**
 * @license
 * Copyright (c) 2026 Xue Studios LLC
 * SPDX-License-Identifier: Apache-2.0
 */

import { DYNAMIC_COLOR_ROLES as CORE_DYNAMIC_COLOR_ROLES } from "@oim-media/core";
import type { DynamicColorRole } from "@oim-media/core";

export type { DynamicColorRole };

export const DYNAMIC_COLOR_ROLES: readonly DynamicColorRole[] = [
  "primary",
  "on-primary",
  "secondary",
  "on-secondary",
  "surface",
  "on-surface",
  "outline",
  "accent",
] as const;

// Validation takes the core's twelve roles. The list above is the editor's
// original eight, still pinned by its test; the menu reads the core list too.
const ROLE_SET = new Set<string>(CORE_DYNAMIC_COLOR_ROLES);

/**
 * Valida si un valor pertenece a la lista blanca de roles semanticos.
 */
export function isValidDynamicColorRole(role: unknown): role is DynamicColorRole {
  return typeof role === "string" && ROLE_SET.has(role);
}

/**
 * Expresion regular segura para validar colores CSS.
 * Acepta: #RGB, #RRGGBB, #RRGGBBAA, rgb(...), rgba(...), hsl(...), hsla(...) y transparent.
 * Rechaza cadenas con caracteres peligrosos (; { } url script expression etc.).
 */
const SAFE_COLOR_REGEX = /^(?:#[0-9a-fA-F]{3,8}|rgb\(\s*\d+\s*,\s*\d+\s*,\s*\d+\s*\)|rgba\(\s*\d+\s*,\s*\d+\s*,\s*\d+\s*,\s*[\d.]+\s*\)|hsl\(\s*\d+\s*,\s*[\d.]+%?\s*,\s*[\d.]+%?\s*\)|hsla\(\s*\d+\s*,\s*[\d.]+%?\s*,\s*[\d.]+%?\s*,\s*[\d.]+\s*\)|transparent)$/i;

/**
 * Sanitiza un valor de color asegurando que no contenga inyecciones CSS o scripts.
 */
export function sanitizeDynamicColor(color: unknown): string | undefined {
  if (typeof color !== "string") return undefined;
  const trimmed = color.trim();
  if (!trimmed || trimmed.length > 64) return undefined;
  if (SAFE_COLOR_REGEX.test(trimmed)) {
    return trimmed;
  }
  return undefined;
}

/**
 * Mapeo canónico de variables CSS comunes del editor a colores hex concretos.
 * Previene que cadenas como `var(--primary)` o `var(--text)` rompan selectores de color,
 * lienzos 2D o serializadores que esperan un hex o rgba válido.
 */
const KNOWN_CSS_VARS: Record<string, string> = {
  "--primary": "#18181B",
  "--primary-fill": "#18181B",
  "--primary-hover": "#27272A",
  "--primary-light": "#52525B",
  "--text": "#18181B",
  "--text-secondary": "#3F3F46",
  "--text-muted": "#71717A",
  "--text-dim": "#A1A1AA",
  "--bg": "#FFFFFF",
  "--bg-card": "#FFFFFF",
  "--bg-elevated": "#F4F4F5",
  "--bone-dark": "#E4E4E7",
  "--secondary": "#0EA5E9",
  "--border": "rgba(0, 0, 0, 0.08)",
  "--oim-blue": "#2563EB",
  "--oim-cyan": "#06B6D4",
};

/**
 * Resuelve cualquier cadena que comience con `var(--...)` a un color hex/rgba concreto.
 * Si se ejecuta en un navegador, intenta leer `getComputedStyle`, y si falla o se está en test/node,
 * usa la tabla canónica conocida o el fallback.
 */
export function resolveCssVariableColor(colorStr: string, fallback: string = "#18181B"): string {
  if (!colorStr || typeof colorStr !== "string") return fallback;
  const trimmed = colorStr.trim();
  const match = trimmed.match(/^var\(\s*(--[a-zA-Z0-9_-]+)\s*(?:,\s*([^)]+))?\)$/);
  if (!match) return colorStr;

  const varName = match[1];
  const varFallback = match[2]?.trim();

  // 1. Si estamos en navegador, probar con getComputedStyle
  if (typeof window !== "undefined" && typeof document !== "undefined" && document.documentElement) {
    try {
      const computed = getComputedStyle(document.documentElement).getPropertyValue(varName).trim();
      if (computed) {
        // Si el valor computado no es otra variable, devolverlo
        if (!computed.startsWith("var(")) {
          return computed;
        }
      }
    } catch {
      // Ignorar errores en entornos con DOM parcial
    }
  }

  // 2. Tabla canónica conocida del sistema de diseño
  if (KNOWN_CSS_VARS[varName]) {
    return KNOWN_CSS_VARS[varName];
  }

  // 3. Fallback en la propia sintaxis var(--name, fallback)
  if (varFallback) {
    return resolveCssVariableColor(varFallback, fallback);
  }

  return fallback;
}
