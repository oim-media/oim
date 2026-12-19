/**
 * @license
 * Copyright (c) 2026 Xue Studios LLC
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useEffect, useMemo, useRef, useState } from "react";
import { Check } from "lucide-react";
import { CRUCE_LUMINANCIA, generateHarmonies, getLuminance, isValidHex, type PalettePreset } from "../lib/color-harmonies";

export interface ColorSwatchItemProps {
  color: string;
  isSelected?: boolean;
  onClick: (color: string) => void;
  shape?: "circle" | "rounded" | "square";
  size?: "sm" | "md" | "lg";
  title?: string;
}

export const ColorSwatchItem: React.FC<ColorSwatchItemProps> = ({
  color,
  isSelected = false,
  onClick,
  shape = "rounded",
  size = "md",
  title
}) => {
  const isTransparent = color === "transparent" || color === "none" || !color;

  const sizeClasses = {
    sm: "w-6 h-6 min-w-[24px] min-h-[24px]",
    md: "w-7 h-7 min-w-[28px] min-h-[28px]",
    lg: "w-8 h-8 min-w-[32px] min-h-[32px]"
  }[size];

  const shapeClasses = {
    circle: "rounded-full",
    rounded: "rounded-lg",
    square: "rounded-none"
  }[shape];

  const isLight = !isTransparent && isValidHex(color) && getLuminance(color) > CRUCE_LUMINANCIA;

  return (
    <button
      type="button"
      onClick={() => onClick(color)}
      title={title || color}
      data-color={color}
      className={`relative ${sizeClasses} ${shapeClasses} ring-1 ring-black/10 flex items-center justify-center cursor-pointer transition-all hover:scale-110 active:scale-95 shadow-3xs btn-spring ${
        isSelected ? "ring-2 ring-[var(--primary)] ring-offset-2 ring-offset-white dark:ring-offset-[#1c1d21]" : ""
      }`}
      style={
        isTransparent
          ? {
              backgroundImage:
                "linear-gradient(45deg, #e5e5e5 25%, transparent 25%), linear-gradient(-45deg, #e5e5e5 25%, transparent 25%), linear-gradient(45deg, transparent 75%, #e5e5e5 75%), linear-gradient(-45deg, transparent 75%, #e5e5e5 75%)",
              backgroundSize: "6px 6px",
              backgroundPosition: "0 0, 0 3px, 3px -3px, -3px 0px"
            }
          : { backgroundColor: color }
      }
    >
      {isSelected && (
        <Check
          size={size === "sm" ? 10 : 13}
          className={`${isLight ? "text-[#000000]" : "text-[#FFFFFF]"} stroke-[3px]`}
        />
      )}
    </button>
  );
};

export interface ColorSwatchPickerProps {
  value: string;
  onChange: (color: string) => void;
  canvasColors?: string[];
  backgroundColor?: string;
  shape?: "circle" | "rounded" | "square";
  size?: "sm" | "md" | "lg";
  className?: string;
  appLanguage?: string;
  /**
   * La paleta del preset confirmado en el proyecto, si hay alguno.
   *
   * Se antepone a las paletas coordinadas en vez de abrir una sexta pestaña: la
   * fila ya esta apretada, y el sitio donde el autor busca «un color que pegue»
   * es justo ese.
   */
  kitPalette?: PalettePreset;
}

/**
 * The palette: ten hues in four tones, light to dark, plus a row of greys.
 * Laid out row by row, so the 10-column grid shows each hue as a column.
 *
 * Twelve swatches on a six-column grid left wide gaps (12 Sept); these fifty
 * fill the same width. The twelve old colours are all still here, in the
 * third row and among the greys.
 */
const HUE_TONES: string[][] = [
  // amber     orange     red        pink       purple     blue       cyan       emerald    lime       slate
  ["#FEF3C7", "#FFEDD5", "#FEE2E2", "#FCE7F3", "#EDE9FE", "#DBEAFE", "#CFFAFE", "#D1FAE5", "#ECFCCB", "#F1F5F9"],
  ["#FCD34D", "#FDBA74", "#FCA5A5", "#F9A8D4", "#C4B5FD", "#93C5FD", "#67E8F9", "#6EE7B7", "#BEF264", "#CBD5E1"],
  ["#F59E0B", "#F97316", "#EF4444", "#EC4899", "#8B5CF6", "#2563EB", "#06B6D4", "#10B981", "#84CC16", "#64748B"],
  ["#B45309", "#C2410C", "#B91C1C", "#BE185D", "#6D28D9", "#1E40AF", "#0E7490", "#047857", "#4D7C0F", "#334155"],
];
const GREYS = ["#FFFFFF", "#F4F4F5", "#E4E4E7", "#D4D4D8", "#A1A1AA", "#71717A", "#52525B", "#3F3F46", "#18181B", "#000000"];

export const PALETTE: string[] = [...HUE_TONES.flat(), ...GREYS];

const RECENT_COLORS_KEY = "oim_recent_colors";

/**
 * Guarda un color en el historial y DEVUELVE la lista resultante.
 *
 * Devolverla es lo que arregla el fallo: antes solo escribia en
 * `localStorage`, y como el estado se carga una unica vez al montar, elegir un
 * color con el historial vacio lo guardaba sin que la pestaña «Recientes»
 * apareciera hasta recargar la pagina.
 *
 * Ante un color que no se puede guardar -vacio, `transparent`, `none` o
 * cualquier cosa que no empiece por `#`- devuelve el historial SIN tocar, no
 * una lista vacia: quien llama no debe confundir «no habia nada que anadir» con
 * «el historial esta vacio».
 */
export function saveRecentColor(color: string): string[] {
  let actual: string[] = [];
  try {
    const raw = localStorage.getItem(RECENT_COLORS_KEY);
    actual = raw ? JSON.parse(raw) : [];
  } catch {
    return [];
  }
  if (!color || color === "transparent" || color === "none" || !color.startsWith("#")) {
    return actual;
  }
  try {
    const filtered = actual.filter((c) => c.toLowerCase() !== color.toLowerCase());
    filtered.unshift(color.toUpperCase());
    const recortada = filtered.slice(0, 12);
    localStorage.setItem(RECENT_COLORS_KEY, JSON.stringify(recortada));
    return recortada;
  } catch {
    return actual;
  }
}

export const ColorSwatchPicker: React.FC<ColorSwatchPickerProps> = ({
  value,
  onChange,
  canvasColors = [],
  backgroundColor,
  shape = "rounded",
  size = "md",
  className = "",
  appLanguage = "es",
  kitPalette
}) => {
  const [recentColors, setRecentColors] = useState<string[]>([]);
  const [activeTab, setActiveTab] = useState<"preset" | "harmonies">("preset");
  const [seedColor, setSeedColor] = useState<string>(value || "#18181B");
  const [safeContrast, setSafeContrast] = useState(true);
  const lastPickedHarmonyRef = useRef<string | null>(null);

  useEffect(() => {
    try {
      const raw = localStorage.getItem(RECENT_COLORS_KEY);
      if (raw) setRecentColors(JSON.parse(raw));
    } catch {}
  }, []);

  useEffect(() => {
    if (!value) return;
    if (lastPickedHarmonyRef.current && value.toUpperCase() === lastPickedHarmonyRef.current.toUpperCase()) {
      lastPickedHarmonyRef.current = null;
      return;
    }
    lastPickedHarmonyRef.current = null;
    setSeedColor(value);
  }, [value]);

  const handleSelect = (color: string) => {
    // El estado se refresca aqui: el efecto de montaje corre una sola vez, asi
    // que sin esto la pestaña no aparecia hasta recargar.
    setRecentColors(saveRecentColor(color));
    onChange(color);
  };

  const handleHarmonySelect = (color: string) => {
    lastPickedHarmonyRef.current = color;
    handleSelect(color);
  };

  // Canvas colours first, then the recent ones, each once: they share a row
  // now that neither has its own tab. Two rows at most.
  const canvasAndRecent: string[] = [];
  const seen = new Set<string>();
  for (const c of [...canvasColors, ...recentColors]) {
    if (!c || c === "transparent" || c === "none") continue;
    const key = c.toUpperCase();
    if (seen.has(key)) continue;
    seen.add(key);
    canvasAndRecent.push(c);
    if (canvasAndRecent.length === 20) break;
  }

  // Armonías ancladas a `seedColor` para poder comparar y elegir muestras sin que
  // salten bajo el cursor al hacer clic.
  const harmonies = useMemo(() => {
    return generateHarmonies(seedColor || "#18181B", safeContrast ? backgroundColor : undefined);
  }, [seedColor, backgroundColor, safeContrast]);

  const uniqueSwatches = (list: string[], baseIndex?: number) => {
    const seenHex = new Set<string>();
    const out: { hex: string; isBase: boolean; index: number }[] = [];
    list.forEach((hex, index) => {
      const k = hex.toUpperCase();
      if (seenHex.has(k)) return;
      seenHex.add(k);
      out.push({ hex, isBase: baseIndex === index, index });
    });
    return out;
  };

  const es = appLanguage === "es";

  return (
    <div className={`space-y-2 select-none ${className}`}>
      {/* Category Tabs */}
      <div className="flex items-center justify-between gap-1 bg-black/[0.04] dark:bg-[rgba(255,255,255,0.06)] p-1 rounded-lg text-label font-semibold text-zinc-500 overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
        <button
          type="button"
          onClick={() => setActiveTab("preset")}
          className={`flex-1 text-center py-1 px-1.5 min-h-[24px] rounded-md transition-all cursor-pointer truncate ${
            activeTab === "preset"
              ? "bg-white dark:bg-[#26282e] text-zinc-900 shadow-3xs font-bold"
              : "hover:text-zinc-900"
          }`}
        >
          {es ? "Paleta" : "Palette"}
        </button>

        <button
          type="button"
          onClick={() => setActiveTab("harmonies")}
          className={`flex-1 text-center py-1 px-1.5 min-h-[24px] rounded-md transition-all cursor-pointer truncate ${
            activeTab === "harmonies"
              ? "bg-white dark:bg-[#26282e] text-[var(--primary)] shadow-3xs font-bold"
              : "hover:text-zinc-900"
          }`}
        >
          {es ? "Armonías" : "Harmonies"}
        </button>

      </div>

      {/* 1. Tab: Paleta. The palette, then the project's kit and the canvas
          and recent colours, each only when it has something to show. */}
      {activeTab === "preset" && (
        <div className="space-y-2.5 pt-1">
          <div className="grid grid-cols-10 gap-1.5 place-items-center">
            {PALETTE.map((hex) => (
              <ColorSwatchItem
                key={hex}
                color={hex}
                shape={shape}
                size="sm"
                isSelected={value?.toUpperCase() === hex.toUpperCase()}
                onClick={handleSelect}
              />
            ))}
          </div>

          {kitPalette && (
            <div className="space-y-1 pt-1.5 border-t border-zinc-100">
              <div className="flex items-baseline justify-between gap-2">
                <span className="text-micro uppercase font-bold text-zinc-600 font-mono tracking-wider">
                  {es ? "Del proyecto" : "From project"}
                </span>
                <span className="text-micro text-zinc-400 truncate">
                  {es ? kitPalette.nombreEs : kitPalette.nombreEn}
                </span>
              </div>
              <div className="flex flex-wrap items-center gap-1.5">
                {kitPalette.colors.map((hex) => (
                  <ColorSwatchItem
                    key={`kit-${hex}`}
                    color={hex}
                    shape={shape}
                    size="sm"
                    title={hex}
                    isSelected={value?.toUpperCase() === hex.toUpperCase()}
                    onClick={handleSelect}
                  />
                ))}
              </div>
            </div>
          )}

          {canvasAndRecent.length > 0 && (
            <div className="space-y-1 pt-1.5 border-t border-zinc-100">
              <span className="text-micro uppercase font-bold text-zinc-600 font-mono tracking-wider block">
                {es ? "Lienzo y recientes" : "Canvas and recent"}
              </span>
              <div className="grid grid-cols-10 gap-1.5 place-items-center">
                {canvasAndRecent.map((hex) => (
                  <ColorSwatchItem
                    key={`cr-${hex}`}
                    color={hex}
                    shape={shape}
                    size="sm"
                    isSelected={value?.toUpperCase() === hex.toUpperCase()}
                    onClick={handleSelect}
                  />
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {/* 2. Tab: Armonías Matemáticas del Color Activo */}
      {activeTab === "harmonies" && (
        <div className="space-y-2.5 pt-1 px-1 max-h-[240px] overflow-y-auto no-scrollbar">
          <div className="flex items-center justify-between gap-2 pb-1 border-b border-zinc-100">
            <div className="flex items-center gap-1.5 min-w-0">
              <span
                className="w-3.5 h-3.5 rounded-sm ring-1 ring-black/15 shrink-0"
                style={{ backgroundColor: seedColor }}
              />
              <span className="text-micro font-mono text-zinc-500 truncate">{seedColor.toUpperCase()}</span>
              {value && isValidHex(value) && value.toUpperCase() !== seedColor.toUpperCase() && (
                <button
                  type="button"
                  onClick={() => setSeedColor(value)}
                  className="text-micro font-semibold text-[var(--primary)] hover:underline cursor-pointer shrink-0"
                >
                  {es ? "Usar color actual" : "Use current"}
                </button>
              )}
            </div>
            {backgroundColor && (
              <label className="flex items-center gap-1 text-micro text-zinc-600 cursor-pointer shrink-0">
                <input
                  type="checkbox"
                  checked={safeContrast}
                  onChange={(e) => setSafeContrast(e.target.checked)}
                  className="accent-[var(--primary)] cursor-pointer"
                />
                <span>{es ? "Contraste seguro" : "Safe contrast"}</span>
              </label>
            )}
          </div>

          {/* Complementario */}
          <div className="space-y-1">
            <span className="text-micro uppercase font-bold text-zinc-600 font-mono tracking-wider">
              {es ? "Complementario" : "Complementary"}
            </span>
            <div className="flex items-center gap-2">
              {uniqueSwatches(harmonies.complementary, 0).map(({ hex, isBase, index }) => (
                <ColorSwatchItem
                  key={`comp-${index}-${hex}`}
                  color={hex}
                  shape={shape}
                  size={size}
                  title={isBase ? "Base" : (es ? "Complementario (+180°)" : "Complementary (+180°)")}
                  isSelected={value?.toUpperCase() === hex.toUpperCase()}
                  onClick={handleHarmonySelect}
                />
              ))}
            </div>
          </div>

          {/* Análogos */}
          <div className="space-y-1 pt-1.5 border-t border-zinc-100">
            <span className="text-micro uppercase font-bold text-zinc-600 font-mono tracking-wider">
              {es ? "Análogos" : "Analogous"}
            </span>
            <div className="flex items-center gap-2">
              {uniqueSwatches(harmonies.analogous, 1).map(({ hex, isBase, index }) => (
                <ColorSwatchItem
                  key={`ana-${index}-${hex}`}
                  color={hex}
                  shape={shape}
                  size={size}
                  title={isBase ? "Base" : (es ? "Análogo (±30°)" : "Analogous (±30°)")}
                  isSelected={value?.toUpperCase() === hex.toUpperCase()}
                  onClick={handleHarmonySelect}
                />
              ))}
            </div>
          </div>

          {/* Triádica */}
          <div className="space-y-1 pt-1.5 border-t border-zinc-100">
            <span className="text-micro uppercase font-bold text-zinc-600 font-mono tracking-wider">
              {es ? "Triádica" : "Triadic"}
            </span>
            <div className="flex items-center gap-2">
              {uniqueSwatches(harmonies.triadic, 0).map(({ hex, isBase, index }) => (
                <ColorSwatchItem
                  key={`tri-${index}-${hex}`}
                  color={hex}
                  shape={shape}
                  size={size}
                  title={isBase ? "Base" : (es ? "Tríada (+120° / +240°)" : "Triad (+120° / +240°)")}
                  isSelected={value?.toUpperCase() === hex.toUpperCase()}
                  onClick={handleHarmonySelect}
                />
              ))}
            </div>
          </div>

          {/* Complementario dividido */}
          <div className="space-y-1 pt-1.5 border-t border-zinc-100">
            <span className="text-micro uppercase font-bold text-zinc-600 font-mono tracking-wider">
              {es ? "Complementario dividido" : "Split-complementary"}
            </span>
            <div className="flex items-center gap-2">
              {uniqueSwatches(harmonies.split, 0).map(({ hex, isBase, index }) => (
                <ColorSwatchItem
                  key={`split-${index}-${hex}`}
                  color={hex}
                  shape={shape}
                  size={size}
                  title={isBase ? "Base" : (es ? "Complementario dividido (±150°)" : "Split-complementary (±150°)")}
                  isSelected={value?.toUpperCase() === hex.toUpperCase()}
                  onClick={handleHarmonySelect}
                />
              ))}
            </div>
          </div>

          {/* Monocromática */}
          <div className="space-y-1 pt-1.5 border-t border-zinc-100">
            <span className="text-micro uppercase font-bold text-zinc-600 font-mono tracking-wider">
              {es ? "Monocromática" : "Monochromatic"}
            </span>
            <div className="flex items-center gap-2">
              {uniqueSwatches(harmonies.monochromatic).map(({ hex, index }) => (
                <ColorSwatchItem
                  key={`mono-${index}-${hex}`}
                  color={hex}
                  shape={shape}
                  size={size}
                  title={es ? `Tonalidad ${index + 1}` : `Shade ${index + 1}`}
                  isSelected={value?.toUpperCase() === hex.toUpperCase()}
                  onClick={handleHarmonySelect}
                />
              ))}
            </div>
          </div>
        </div>
      )}

    </div>
  );
};
