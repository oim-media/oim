/**
 * @license
 * Copyright (c) 2026 Xue Studios LLC
 * SPDX-License-Identifier: Apache-2.0
 */

import { CampoNumerico } from "./ui/CampoNumerico";
import React, { useState, useEffect, useRef, useCallback } from "react";
import { createPortal } from "react-dom";
import { posicionFlotante, type Posicion } from "./lib/posicion-flotante";
import { Pipette, Check, ChevronDown, DropletOff } from "lucide-react";
import { ColorSwatchPicker } from "./ui/ColorSwatchPicker";
import { Button } from "./ui/Button";
import { DYNAMIC_COLOR_ROLES } from "@oim-media/core";
import { resolveCssVariableColor, type DynamicColorRole } from "./lib/dynamic-colors";
import { isValidHex, normalizeHex, hexToRgb, rgbToHex, type PalettePreset } from "./lib/color-harmonies";
import { splitAlpha, joinAlpha } from "./lib/color-alpha";

/**
 * Medidas del panel, que el calculo necesita ANTES de pintarlo.
 *
 * `ANCHO_PANEL` debe seguir a la clase `w-64` de abajo; `ALTO_PANEL` es su
 * alto real aproximado. Si dejan de coincidir, el panel no se saldra -- el
 * calculo lo acota igual- pero se dara la vuelta cuando no tocaba.
 */
const ANCHO_PANEL = 320;
const ALTO_PANEL = 460;

export interface ColorFieldProps {
  /** Color actual. Acepta hex ("#RRGGBB"), "transparent" y "none". */
  value: string;
  onChange: (value: string) => void;
  /** Etiqueta visible. Opcional. */
  label?: string;
  /** Muestra el botón de "sin color". */
  allowTransparent?: boolean;
  /**
   * The opacity bar and field edit the colour's OWN transparency (written as
   * `rgba()`), instead of `opacityValue`/`onOpacityChange`, which it ignores.
   */
  alphaInColor?: boolean;
  /** Tamaño del swatch. */
  size?: "sm" | "md";
  /** Modo compacto en fila horizontal de 28-32px de altura. */
  compact?: boolean;
  /** Valor de opacidad opcional (0 a 100). */
  opacityValue?: number;
  /** Callback al cambiar la opacidad. */
  onOpacityChange?: (opacity: number) => void;
  /** Deshabilita el campo y el selector. */
  disabled?: boolean;
  /** Rol semántico dinámico opcional (ej: "primary", "secondary", "surface", etc.) */
  colorRole?: DynamicColorRole;
  /** Callback al cambiar el rol dinámico. */
  onColorRoleChange?: (role: DynamicColorRole | undefined) => void;
  /** Colour each role takes in the default palette, shown next to it as a reference. */
  roleColors?: Partial<Record<DynamicColorRole, string>>;
  /** Color de fondo contextual detrás del elemento (para armonías con contraste garantizado) */
  backgroundColor?: string;
  /** La paleta del preset confirmado en el proyecto, si hay alguno. */
  kitPalette?: PalettePreset;
  /** Los colores que el lienzo ya usa, para la pestaña «Lienzo». */
  canvasColors?: string[];
  /** Idioma de la interfaz ("es" | "en") */
  appLanguage?: string;
}

function rgbToHsv(r: number, g: number, b: number): { h: number; s: number; v: number } {
  r /= 255;
  g /= 255;
  b /= 255;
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
  return { h: h * 360, s, v };
}

function hsvToRgb(h: number, s: number, v: number): { r: number; g: number; b: number } {
  h = ((h % 360) + 360) % 360;
  const c = v * s;
  const x = c * (1 - Math.abs(((h / 60) % 2) - 1));
  const m = v - c;
  let r = 0,
    g = 0,
    b = 0;
  if (h < 60) {
    r = c;
    g = x;
    b = 0;
  } else if (h < 120) {
    r = x;
    g = c;
    b = 0;
  } else if (h < 180) {
    r = 0;
    g = c;
    b = x;
  } else if (h < 240) {
    r = 0;
    g = x;
    b = c;
  } else if (h < 300) {
    r = x;
    g = 0;
    b = c;
  } else {
    r = c;
    g = 0;
    b = x;
  }
  return {
    r: Math.round((r + m) * 255),
    g: Math.round((g + m) * 255),
    b: Math.round((b + m) * 255)
  };
}


export const ColorField: React.FC<ColorFieldProps> = ({
  value: rawValue,
  onChange: rawOnChange,
  label,
  allowTransparent = false,
  alphaInColor = false,
  compact = false,
  opacityValue: rawOpacityValue,
  onOpacityChange: rawOnOpacityChange,
  disabled = false,
  colorRole,
  onColorRoleChange,
  roleColors,
  backgroundColor,
  kitPalette,
  canvasColors,
  appLanguage = "es"
}) => {
  // With `alphaInColor` the colour's own transparency is split off HERE, at
  // the edge: the rest of the picker keeps working in 6-digit hex, and every
  // colour it emits gets that transparency back. Picking an opaque swatch
  // keeps the alpha the colour had; `transparent` and `var()` pass untouched.
  const withAlpha = alphaInColor ? splitAlpha(rawValue) : null;
  const value = withAlpha ? withAlpha.hex : rawValue;
  const emitColor = (next: string) => {
    const parts = withAlpha ? splitAlpha(next) : null;
    rawOnChange(withAlpha && parts && parts.alpha === 1 ? joinAlpha(parts.hex, withAlpha.alpha) : next);
  };
  // A colour picked by hand ends a dynamic role: the role repaints over it.
  // The role buttons and the toggle use emitColor, since they set the role.
  const onChange = (next: string) => {
    if (colorRole) onColorRoleChange?.(undefined);
    emitColor(next);
  };
  const opacityValue = withAlpha ? Math.round(withAlpha.alpha * 100) : alphaInColor ? undefined : rawOpacityValue;
  const onOpacityChange = withAlpha
    ? (pct: number) => rawOnChange(joinAlpha(withAlpha.hex, pct / 100))
    : alphaInColor ? undefined : rawOnOpacityChange;
  const isCssVar = typeof value === "string" && value.trim().startsWith("var(");
  const resolvedValue = isCssVar ? resolveCssVariableColor(value) : value;
  const currentValue = resolvedValue || "";
  const roleColor = colorRole && roleColors?.[colorRole] ? roleColors[colorRole] : undefined;
  const effectiveDisplayColor = roleColor || currentValue;
  const isTransparent = !roleColor && (currentValue === "transparent" || currentValue === "none" || !currentValue);
  // `validHex` es el respaldo que necesitan el area de saturacion, el tono y el
  // conversor RGB: son operaciones que exigen SI O SI un hex, y con un valor
  // como `rgba(37, 99, 235, 0.15)` no hay nada que convertir.
  const validHex = !isTransparent && isValidHex(effectiveDisplayColor) ? normalizeHex(effectiveDisplayColor) : "#000000";
  // Pero ese respaldo NO puede presentarse como si fuera el color aplicado. La
  // rejilla de muestras marcaba el negro con su anillo de seleccion mientras el
  // lienzo pintaba azul palido, y quien lo veia concluia, con razon, que pulsar
  // negro no hacia nada -si ya dice que esta puesto-. Cuando el valor no es un
  // hex legible, ninguna muestra va marcada: la interfaz calla en vez de mentir.
  const hexReconocido = !isTransparent && isValidHex(effectiveDisplayColor);

  const [isOpen, setIsOpen] = useState(false);
  // Posicion en coordenadas de VENTANA. El panel ya no se coloca con CSS
  // relativo al campo: vive en un portal, fuera del inspector, porque dentro
  // lo recortaban dos ancestros con `overflow`.
  const [posicion, setPosicion] = useState<Posicion | null>(null);
  const [colorMode, setColorMode] = useState<"HEX" | "RGB">("HEX");
  const [inputText, setInputText] = useState(isCssVar ? validHex : currentValue);

  const containerRef = useRef<HTMLDivElement>(null);
  const popoverRef = useRef<HTMLDivElement>(null);
  const satAreaRef = useRef<HTMLDivElement>(null);
  const isDraggingSat = useRef(false);
  const activePointerIdRef = useRef<number | null>(null);

  const recalcularPosicion = useCallback(() => {
    if (!containerRef.current) return;
    const r = containerRef.current.getBoundingClientRect();
    setPosicion(
      posicionFlotante(
        { top: r.top, bottom: r.bottom, left: r.left, right: r.right },
        { ancho: ANCHO_PANEL, alto: ALTO_PANEL },
        { ancho: window.innerWidth, alto: window.innerHeight }
      )
    );
  }, []);

  const togglePopover = () => {
    if (disabled) return;
    if (!isOpen) recalcularPosicion();
    setIsOpen(!isOpen);
  };

  // HSV state for the interactive 2D canvas
  const rgbInit = hexToRgb(validHex);
  const hsvInit = rgbToHsv(rgbInit.r, rgbInit.g, rgbInit.b);
  const [hue, setHue] = useState(hsvInit.h);
  const [sat, setSat] = useState(hsvInit.s);
  const [val, setVal] = useState(hsvInit.v);

  useEffect(() => {
    const displayVal = (colorRole && roleColors?.[colorRole]) ? roleColors[colorRole] : currentValue;
    setInputText(isCssVar ? validHex : displayVal);
    if (!isTransparent && isValidHex(currentValue)) {
      const norm = normalizeHex(currentValue);
      const rgb = hexToRgb(norm);
      const hsv = rgbToHsv(rgb.r, rgb.g, rgb.b);
      setHue(hsv.h);
      setSat(hsv.s);
      setVal(hsv.v);
    }
  }, [currentValue, isTransparent, isCssVar, validHex]);

  useEffect(() => {
  }, [opacityValue]);

  // Al vivir en un portal con `position: fixed`, el panel NO acompana al
  // inspector cuando este se desplaza: se quedaria flotando sobre el campo
  // equivocado. Hay que recolocarlo a mano.
  //
  // El listener de scroll va en captura porque el que se desplaza es el
  // inspector, no la ventana, y los eventos de scroll NO burbujean.
  useEffect(() => {
    if (!isOpen) return;
    const alMover = () => recalcularPosicion();
    window.addEventListener("resize", alMover);
    window.addEventListener("scroll", alMover, true);
    return () => {
      window.removeEventListener("resize", alMover);
      window.removeEventListener("scroll", alMover, true);
    };
  }, [isOpen, recalcularPosicion]);

  // Click outside listener
  useEffect(() => {
    if (!isOpen) return;
    const handleClickOutside = (e: Event) => {
      // El panel ya NO esta dentro de `containerRef`: se pinta en un portal
      // colgado de <body>. Sin comprobarlo aparte, cualquier click DENTRO del
      // selector -- arrastrar el tono, escribir un hex- contaria como click
      // fuera y lo cerraria. Se cambio el recorte por un panel inusable.
      const dentroDelCampo = containerRef.current?.contains(e.target as Node);
      const dentroDelPanel = popoverRef.current?.contains(e.target as Node);
      if (!dentroDelCampo && !dentroDelPanel) {
        setIsOpen(false);
      }
    };
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setIsOpen(false);
    };
    document.addEventListener("pointerdown", handleClickOutside);
    document.addEventListener("mousedown", handleClickOutside);
    document.addEventListener("keydown", handleKey);
    return () => {
      document.removeEventListener("pointerdown", handleClickOutside);
      document.removeEventListener("mousedown", handleClickOutside);
      document.removeEventListener("keydown", handleKey);
    };
  }, [isOpen]);

  const updateColorFromHsv = useCallback(
    (newH: number, newS: number, newV: number) => {
      const rgb = hsvToRgb(newH, newS, newV);
      const hex = rgbToHex(rgb.r, rgb.g, rgb.b);
      setInputText(hex);
      onChange(hex);
    },
    [onChange]
  );

  // 2D Saturation/Value drag handler (Pointer + Mouse fallback)
  const handleSatAreaMove = useCallback(
    (e: { clientX: number; clientY: number }) => {
      if (!satAreaRef.current) return;
      const rect = satAreaRef.current.getBoundingClientRect();
      if (!rect.width || !rect.height) return;
      const x = Math.max(0, Math.min(rect.width, e.clientX - rect.left));
      const y = Math.max(0, Math.min(rect.height, e.clientY - rect.top));
      const newSat = x / rect.width;
      const newVal = 1 - y / rect.height;
      setSat(newSat);
      setVal(newVal);
      updateColorFromHsv(hue, newSat, newVal);
    },
    [hue, updateColorFromHsv]
  );

  const handleSatPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0 && e.pointerType === "mouse") return;
    activePointerIdRef.current = e.pointerId;
    isDraggingSat.current = true;
    e.currentTarget.setPointerCapture?.(e.pointerId);
    handleSatAreaMove(e);
  };

  const handleSatPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!isDraggingSat.current || activePointerIdRef.current !== e.pointerId) return;
    handleSatAreaMove(e);
  };

  const handleSatPointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (activePointerIdRef.current !== e.pointerId) return;
    isDraggingSat.current = false;
    activePointerIdRef.current = null;
    e.currentTarget.releasePointerCapture?.(e.pointerId);
  };

  const handleSatMouseDown = (e: React.MouseEvent) => {
    if (activePointerIdRef.current !== null) return;
    isDraggingSat.current = true;
    handleSatAreaMove(e);

    const onMouseMove = (ev: MouseEvent) => {
      if (isDraggingSat.current) {
        handleSatAreaMove(ev);
      }
    };
    const onMouseUp = () => {
      isDraggingSat.current = false;
      window.removeEventListener("mousemove", onMouseMove);
      window.removeEventListener("mouseup", onMouseUp);
    };
    window.addEventListener("mousemove", onMouseMove);
    window.addEventListener("mouseup", onMouseUp);
  };

  const handleHueChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const newHue = parseFloat(e.target.value);
    setHue(newHue);
    updateColorFromHsv(newHue, sat, val);
  };

  const handleHexBlur = () => {
    const trimmed = inputText.trim();
    if (isTransparent && (!trimmed || trimmed === "none" || trimmed === "transparent")) {
      return;
    }
    if (isValidHex(trimmed)) {
      const normalized = normalizeHex(trimmed);
      setInputText(normalized);
      if (normalized !== currentValue) {
        onChange(normalized);
      }
    } else {
      setInputText(currentValue);
    }
  };

  const handleRgbChange = (channel: "r" | "g" | "b", valStr: string) => {
    const rgb = hexToRgb(validHex);
    let num = parseInt(valStr, 10);
    if (isNaN(num)) num = 0;
    num = Math.max(0, Math.min(255, num));
    rgb[channel] = num;
    const hex = rgbToHex(rgb.r, rgb.g, rgb.b);
    setInputText(hex);
    onChange(hex);
  };

  const handleEyeDropper = async () => {
    if (typeof window !== "undefined" && "EyeDropper" in window) {
      try {
        const eyeDropper = new (window as any).EyeDropper();
        const result = await eyeDropper.open();
        if (result?.sRGBHex) {
          const hex = result.sRGBHex.toUpperCase();
          setInputText(hex);
          onChange(hex);
        }
      } catch {
        // User cancelled EyeDropper
      }
    }
  };

  const hasEyeDropper = typeof window !== "undefined" && "EyeDropper" in window;
  const pureHueRgb = hsvToRgb(hue, 1, 1);
  const pureHueHex = rgbToHex(pureHueRgb.r, pureHueRgb.g, pureHueRgb.b);
  const currentRgb = hexToRgb(validHex);

  return (
    <div className={`relative ${compact ? "" : "space-y-1"}`} ref={containerRef}>
      {label && !compact && (
        <span className="text-label font-semibold text-zinc-500 uppercase tracking-wider block">
          {label}
        </span>
      )}

      {/* Main Bar / Pill */}
      <div className={`inspector-input-pill !p-1.5 ${compact ? "!py-1" : ""} ${disabled ? "opacity-50 pointer-events-none" : ""}`}>
        {/* Swatch circular (min 24x24) */}
        <button
          type="button"
          disabled={disabled}
          onClick={togglePopover}
          className={`relative w-6 h-6 rounded-full ring-1 ring-black/10 overflow-hidden flex-shrink-0 ${disabled ? "cursor-not-allowed" : "cursor-pointer shadow-3xs hover:scale-105 btn-spring"} transition-transform`}
          style={
            isTransparent
              ? {
                  backgroundImage:
                    "linear-gradient(45deg, #e5e5e5 25%, transparent 25%), linear-gradient(-45deg, #e5e5e5 25%, transparent 25%), linear-gradient(45deg, transparent 75%, #e5e5e5 75%), linear-gradient(-45deg, transparent 75%, #e5e5e5 75%)",
                  backgroundSize: "6px 6px",
                  backgroundPosition: "0 0, 0 3px, 3px -3px, -3px 0px"
                }
              : { backgroundColor: effectiveDisplayColor }
          }
          title={disabled ? undefined : (appLanguage === "es" ? "Abrir selector de color interactivo" : "Open interactive color picker")}
        />

        {/* Campo de texto hex editable */}
        <input
          type="text"
          disabled={disabled}
          value={inputText}
          // Un color hex no pasa de «#rrggbbaa». Sin tope se podian escribir
          // cientos de caracteres en un campo de nueve.
          maxLength={9}
          onChange={(e) => setInputText(e.target.value)}
          onBlur={handleHexBlur}
          onKeyDown={(e) => e.key === "Enter" && e.currentTarget.blur()}
          className="flex-1 text-micro bg-transparent border-0 font-mono focus:outline-none min-w-0 uppercase font-bold text-zinc-800 pl-1 disabled:cursor-not-allowed"
        />

        {/* Badge del rol dinámico activo */}
        {colorRole && (
          <span
            className="px-1 py-0.5 rounded text-micro font-mono font-bold bg-black/[0.04] dark:bg-[rgba(255,255,255,0.06)] border border-black/[0.08] dark:border-[rgba(255,255,255,0.08)] text-[var(--primary)] shrink-0 truncate max-w-[80px]"
            title={appLanguage === "es" ? `Rol dinámico: ${colorRole}` : `Dynamic role: ${colorRole}`}
          >
            {colorRole}
          </span>
        )}

        {/* Input de opacidad en línea (si aplica) */}
        {opacityValue !== undefined && onOpacityChange && (
          <div className="flex items-center gap-0.5 border-l border-zinc-200 pl-1.5 flex-shrink-0">
            {/* Era un `type="text"` sin `maxLength` ni filtro: admitia cualquier
                cosa de cualquier longitud, no respondia a la rueda como los demas
                campos, y habia que borrar el valor antes de escribir. */}
            <CampoNumerico
              value={opacityValue}
              onChange={onOpacityChange}
              min={0}
              max={100}
              disabled={disabled}
              aria-label={appLanguage === "es" ? "Opacidad" : "Opacity"}
              className="w-7 text-micro font-mono text-right bg-transparent focus:outline-none text-zinc-800 font-bold disabled:cursor-not-allowed"
            />
            <span className="text-micro text-zinc-400 font-medium select-none">%</span>
          </div>
        )}

        {/* Botón Pipeta (min 24x24 accesible) */}
        {hasEyeDropper && (
          <Button
            variant="icon"
            size="sm"
            disabled={disabled}
            onClick={handleEyeDropper}
            className="!w-6 !h-6 !min-w-[24px] !min-h-[24px]"
            title={appLanguage === "es" ? "Pipeta: Seleccionar color de la pantalla" : "Eyedropper: Pick color from screen"}
            icon={<Pipette size={14} />}
          />
        )}

        {/* Botón Transparente (min 24x24 accesible) */}
        {allowTransparent && (
          <Button
            variant="icon"
            size="sm"
            disabled={disabled}
            isActive={isTransparent}
            onClick={() => {
              const target = currentValue === "none" ? "none" : "transparent";
              onChange(target);
            }}
            className="!w-6 !h-6 !min-w-[24px] !min-h-[24px]"
            title={appLanguage === "es" ? "Hacer transparente" : "Make transparent"}
            icon={<DropletOff size={14} />}
          />
        )}
      </div>

      {/* El panel se pinta en un PORTAL colgado de <body>, no aqui dentro.
          Estaba `absolute` dentro del inspector, que tiene `overflow-y: auto`
          -y el panel que lo contiene, `overflow-hidden`-, asi que se cortaba.
          Un contenedor con `overflow` recorta a sus descendientes posicionados
          por muy alto que sea su z-index: el recorte ocurre al pintar el
          ancestro, antes de que el apilamiento importe. */}
      {isOpen && posicion && createPortal(
        <div
          ref={popoverRef}
          className="fixed w-80 bg-white dark:bg-[#1c1d21] border border-zinc-200/80 rounded-xl shadow-2xl p-3 z-[100] animate-fade-in space-y-3"
          style={{ top: posicion.top, left: posicion.left, maxHeight: posicion.altoMaximo, overflowY: "auto", backdropFilter: "blur(16px)" }}
        >
          {/* 1. 2D Saturation / Value Canvas */}
          <div
            ref={satAreaRef}
            onPointerDown={handleSatPointerDown}
            onPointerMove={handleSatPointerMove}
            onPointerUp={handleSatPointerUp}
            onPointerCancel={handleSatPointerUp}
            onMouseDown={handleSatMouseDown}
            className="relative w-full h-32 rounded-lg cursor-crosshair overflow-hidden border border-black/10 shadow-inner select-none touch-none"
            style={{
              backgroundColor: pureHueHex,
              backgroundImage:
                "linear-gradient(to right, #fff, transparent), linear-gradient(to top, #000, transparent)"
            }}
          >
            {/* Cursor */}
            <div
              className="absolute w-3.5 h-3.5 rounded-full border-2 border-white shadow-md pointer-events-none -translate-x-1/2 -translate-y-1/2"
              style={{
                left: `${sat * 100}%`,
                top: `${(1 - val) * 100}%`,
                backgroundColor: validHex
              }}
            />
          </div>

          {/* 2. Sliders (Hue + Opacity) */}
          <div className="space-y-2">
            {/* Hue Slider (Rainbow) */}
            <div className="relative flex items-center">
              <input
                type="range"
                min="0"
                max="360"
                step="1"
                value={hue}
                onChange={handleHueChange}
                className="range-color w-full h-3 rounded-full appearance-none cursor-pointer focus:outline-none"
                style={{
                  background:
                    "linear-gradient(to right, #ff0000 0%, #ffff00 17%, #00ff00 33%, #00ffff 50%, #0000ff 67%, #ff00ff 83%, #ff0000 100%)",
                  // El tirador se rellena con el tono puro en curso, como el
                  // cursor del cuadro de saturacion.
                  ["--thumb-color" as string]: pureHueHex
                }}
              />
            </div>

            {/* Opacity Slider (si aplica) */}
            {onOpacityChange && opacityValue !== undefined && (
              <div
                className="relative flex items-center rounded-full overflow-hidden"
                style={{
                  backgroundImage:
                    "linear-gradient(45deg, #e5e5e5 25%, transparent 25%), linear-gradient(-45deg, #e5e5e5 25%, transparent 25%), linear-gradient(45deg, transparent 75%, #e5e5e5 75%), linear-gradient(-45deg, transparent 75%, #e5e5e5 75%)",
                  backgroundSize: "6px 6px",
                  backgroundPosition: "0 0, 0 3px, 3px -3px, -3px 0px"
                }}
              >
                <input
                  type="range"
                  min="0"
                  max="100"
                  step="1"
                  value={opacityValue}
                  onChange={(e) => onOpacityChange(parseInt(e.target.value, 10) || 0)}
                  className="range-color w-full h-3 rounded-full appearance-none cursor-pointer focus:outline-none"
                  style={{
                    background: `linear-gradient(to right, transparent, ${validHex})`,
                    ["--thumb-color" as string]: validHex
                  }}
                />
              </div>
            )}
          </div>

          {/* 3. Modo Switcher (HEX / RGB) + Inputs */}
          <div className="space-y-1.5 pt-1 border-t border-zinc-100">
            <div className="flex items-center justify-between text-micro font-bold text-zinc-500">
              <Button
                variant="ghost"
                size="sm"
                onClick={() => setColorMode(colorMode === "HEX" ? "RGB" : "HEX")}
                className="!h-5 !px-1.5 !text-micro text-zinc-500 hover:text-zinc-900"
              >
                <span>{colorMode}</span>
                <ChevronDown size={12} />
              </Button>

              {opacityValue !== undefined && (
                <span className="text-zinc-400 font-mono">{opacityValue}%</span>
              )}
            </div>

            {colorMode === "HEX" ? (
              <div className="flex items-center gap-1.5 bg-zinc-50 border border-zinc-200 rounded-lg px-2 py-1">
                <span className="text-micro font-bold text-zinc-400 font-mono">#</span>
                <input
                  type="text"
                  value={inputText.replace(/^#/, "")}
                  onChange={(e) => {
                    const clean = e.target.value.toUpperCase();
                    setInputText(`#${clean}`);
                    if (isValidHex(clean)) {
                      onChange(normalizeHex(clean));
                    }
                  }}
                  onBlur={handleHexBlur}
                  className="w-full text-body-sm font-mono font-bold bg-transparent text-zinc-800 focus:outline-none uppercase"
                />
              </div>
            ) : (
              <div className="grid grid-cols-3 gap-1">
                {(["r", "g", "b"] as const).map((ch) => (
                  <div
                    key={ch}
                    className="flex flex-col items-center bg-zinc-50 border border-zinc-200 rounded-lg p-1"
                  >
                    <input
                      type="number"
                      min="0"
                      max="255"
                      value={currentRgb[ch]}
                      onChange={(e) => handleRgbChange(ch, e.target.value)}
                      className="w-full text-center text-body-sm font-mono font-bold bg-transparent text-zinc-800 focus:outline-none"
                    />
                    <span className="text-micro uppercase font-bold text-zinc-400 font-mono">
                      {ch}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* 4. Color Swatches (Paleta / Lienzo / Recientes) */}
          <div className="pt-2 border-t border-zinc-100">
            <ColorSwatchPicker
              value={hexReconocido ? validHex : ""}
              onChange={(hex) => {
                setInputText(hex);
                onChange(hex);
              }}
              backgroundColor={backgroundColor}
              kitPalette={kitPalette}
              canvasColors={canvasColors}
              size="md"
              shape="rounded"
              appLanguage={appLanguage}
            />
          </div>

          {/* 5. Color Dinámico y Rol Semántico (opcional) */}
          {onColorRoleChange && (
            <div className="pt-2 border-t border-zinc-100 dark:border-[var(--border)] space-y-2">
              <div className="flex items-center justify-between">
                <div className="flex flex-col">
                  <span className="text-micro font-bold text-zinc-700">
                    {appLanguage === "es" ? "Color Dinámico" : "Dynamic Color"}
                  </span>
                  <span className="text-micro text-zinc-400 font-mono">
                    {colorRole
                      ? appLanguage === "es" ? "Hereda del tema / entorno" : "Inherits from host / theme"
                      : appLanguage === "es" ? "Color fijo estático" : "Static fixed color"}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    if (colorRole) {
                      onColorRoleChange(undefined);
                    } else {
                      onColorRoleChange("primary");
                      if (roleColors?.primary) {
                        emitColor(roleColors.primary);
                      }
                    }
                  }}
                  className={`w-9 h-5 rounded-full transition-colors relative cursor-pointer ${
                    colorRole ? "bg-[var(--primary)]" : "bg-zinc-300"
                  }`}
                  title={
                    colorRole
                      ? appLanguage === "es" ? "Desactivar color dinámico" : "Disable dynamic color"
                      : appLanguage === "es" ? "Activar color dinámico" : "Enable dynamic color"
                  }
                >
                  <div
                    className={`w-3.5 h-3.5 rounded-full bg-white transition-transform shadow-xs absolute top-0.75 left-0.75 ${
                      colorRole ? "translate-x-4" : ""
                    }`}
                  />
                </button>
              </div>

              {colorRole && !Object.keys(roleColors ?? {}).length && (
                // A role alone keeps the layer's fixed colour; the colours live in the palette.
                <p className="text-micro leading-snug text-zinc-500 pt-1">
                  {appLanguage === "es"
                    ? "Sin colores aún: defínelos en Paletas (inspector del lienzo, sin capa seleccionada) y márcala por defecto."
                    : "No colors yet: set them in Palettes (canvas inspector, nothing selected) and mark it as default."}
                </p>
              )}
              {colorRole && (
                <div className="grid grid-cols-2 gap-1 pt-1">
                  {DYNAMIC_COLOR_ROLES.map((r) => {
                    const isSelected = colorRole === r;
                    return (
                      <button
                        key={r}
                        type="button"
                        onClick={() => {
                          onColorRoleChange(r);
                          if (roleColors?.[r]) {
                            emitColor(roleColors[r]);
                          }
                        }}
                        className={`px-2 py-1 rounded text-micro font-mono flex items-center justify-between border transition-all cursor-pointer ${
                          isSelected
                            ? "bg-[var(--primary-soft)] border-[var(--primary)] text-[var(--primary)] font-bold"
                            : "bg-zinc-50 dark:bg-[var(--bg-elevated)] border-zinc-200 dark:border-[var(--border)] text-zinc-600 hover:border-zinc-300"
                        }`}
                      >
                        <span className="flex items-center gap-1.5 min-w-0">
                          {/* Empty when the default palette does not define this role. */}
                          <span
                            data-testid={`role-swatch-${r}`}
                            className="w-2.5 h-2.5 rounded-sm shrink-0 ring-1 ring-black/15"
                            style={{ backgroundColor: roleColors?.[r] }}
                            title={roleColors?.[r]}
                          />
                          <span className="truncate">{r}</span>
                        </span>
                        {isSelected && <Check size={10} className="text-[var(--primary)] shrink-0 ml-1" />}
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          )}
        </div>,
        document.body
      )}
    </div>
  );
};
