/**
 * @license
 * Copyright (c) 2026 Xue Studios LLC
 * SPDX-License-Identifier: Apache-2.0
 */

// Length bindings (`{ var, fallback? }` on a font size, a text's maxWidth or a
// stroke's width) resolved once, when a document is loaded, into the forms every
// renderer already paints: a number, or `{ value, modes }` when the variable has
// a value per mode (the renderers pick a mode by language, as for any length).
// A stroke width takes the value alone.
// Ported to Flutter and Android; the cases are packages/spec/length-binding-cases.json.

import type { Variables } from "./schema.js";

type Length = number | { value: number; modes: Record<string, number> };

const asNumber = (v: unknown): number | undefined => {
  const n = typeof v === "number" ? v : typeof v === "string" && v.trim() !== "" ? Number(v) : NaN;
  return Number.isFinite(n) ? n : undefined;
};

/** One length binding as a literal, or undefined when neither the variables nor its fallback give one. */
export function resolveLengthBinding(binding: { var: string; fallback?: unknown }, variables: Variables | undefined): Length | undefined {
  const fallback = asNumber(binding.fallback);
  const raw = variables?.values && Object.hasOwn(variables.values, binding.var) ? variables.values[binding.var] : undefined;
  const flat = asNumber(raw);
  if (flat !== undefined) return flat;
  if (!raw || typeof raw !== "object") return fallback;
  const modes: Record<string, number> = {};
  for (const [mode, v] of Object.entries(raw)) {
    const n = asNumber(v);
    if (n !== undefined) modes[mode] = n;
  }
  const names = Object.keys(modes);
  if (names.length === 0) return fallback;
  const byDefault = Object.values(variables?.defaults ?? {}).find((m) => Object.hasOwn(modes, m));
  const value = byDefault !== undefined ? modes[byDefault] : fallback ?? modes[names[0]];
  return { value, modes };
}

const isBinding = (v: unknown): v is { var: string; fallback?: unknown } =>
  !!v && typeof v === "object" && typeof (v as { var?: unknown }).var === "string";

function resolveIn(owner: Record<string, unknown> | undefined, key: string, variables: Variables | undefined, perMode = true): void {
  const v = owner?.[key];
  if (!owner || !isBinding(v)) return;
  const resolved = resolveLengthBinding(v, variables);
  if (resolved === undefined) delete owner[key];
  // A stroke width has no per-language form in any renderer: it takes the value.
  else owner[key] = perMode || typeof resolved === "number" ? resolved : resolved.value;
}

function resolveLayers(layers: unknown, variables: Variables | undefined, depth: number): void {
  if (!Array.isArray(layers) || depth > 32) return;
  for (const layer of layers) {
    if (!layer || typeof layer !== "object") continue;
    const l = layer as { text?: { font?: Record<string, unknown> } & Record<string, unknown>; strokes?: unknown; children?: unknown };
    resolveIn(l.text?.font, "size", variables);
    resolveIn(l.text, "maxWidth", variables);
    if (Array.isArray(l.strokes)) for (const s of l.strokes) if (s && typeof s === "object") resolveIn(s as Record<string, unknown>, "width", variables, false);
    resolveLayers(l.children, variables, depth + 1);
  }
}

/** A copy of a 2.0 document with every length binding resolved; the input is not touched. */
export function resolveLengthBindings<T extends { layers?: unknown; variables?: Variables }>(doc: T): T {
  const copy = structuredClone(doc);
  resolveLayers(copy.layers, copy.variables, 0);
  return copy;
}
