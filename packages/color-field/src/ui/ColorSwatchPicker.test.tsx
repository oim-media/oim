/**
 * @vitest-environment happy-dom
 */
/**
 * @license
 * Copyright (c) 2026 Xue Studios LLC
 * SPDX-License-Identifier: Apache-2.0
 */

import React from "react";
import { describe, it, expect, vi, afterEach } from "vitest";
import { render, screen, cleanup, fireEvent } from "@testing-library/react";
import { ColorSwatchPicker, PALETTE } from "./ColorSwatchPicker";

afterEach(cleanup);

const KIT = { id: "kit", nombreEs: "Kit", nombreEn: "Kit", colors: ["#1D4ED8", "#F59E0B"] };

const pintar = (props: Record<string, any> = {}) => {
  const onChange = vi.fn();
  render(<ColorSwatchPicker value="#000000" onChange={onChange} appLanguage="es" {...props} />);
  return onChange;
};

describe("ColorSwatchPicker: solo dos pestañas", () => {
  // Five tabs was too many (12 Sept): «Temas» listed 16 kits nobody used, and
  // «Lienzo» and «Recientes» hid one row each behind their own tab.
  it("Paleta y Armonías, y ninguna mas", () => {
    localStorage.clear();
    pintar({ canvasColors: ["#123456"] });
    expect(screen.getByText("Paleta")).toBeTruthy();
    expect(screen.getByText("Armonías")).toBeTruthy();
    expect(screen.queryByText("Temas")).toBeNull();
    expect(screen.queryByText("Lienzo")).toBeNull();
    expect(screen.queryByText("Recientes")).toBeNull();
  });
});

describe("ColorSwatchPicker: la paleta", () => {
  it("son 50 colores: diez tonos por cuatro y una fila de grises", () => {
    expect(PALETTE).toHaveLength(50);
    expect(new Set(PALETTE.map((c) => c.toUpperCase())).size).toBe(50);
  });

  it("conserva los doce colores de la paleta de siempre", () => {
    for (const c of ["#F59E0B", "#06B6D4", "#2563EB", "#10B981", "#8B5CF6", "#EC4899", "#EF4444", "#F97316", "#FFFFFF", "#A1A1AA", "#3F3F46", "#000000"]) {
      expect(PALETTE).toContain(c);
    }
  });

  it("cada color de la paleta se ofrece y se puede elegir", () => {
    localStorage.clear();
    const onChange = pintar();
    for (const c of PALETTE) expect(screen.getAllByTitle(c).length).toBeGreaterThan(0);
    fireEvent.click(screen.getAllByTitle("#FEF3C7")[0]);
    expect(onChange).toHaveBeenCalledWith("#FEF3C7");
  });
});

describe("ColorSwatchPicker: la fila del proyecto", () => {
  it("con kit, sale «Del proyecto» y sus colores se eligen", () => {
    localStorage.clear();
    const onChange = pintar({ kitPalette: KIT });
    expect(screen.getByText("Del proyecto")).toBeTruthy();
    fireEvent.click(screen.getAllByTitle("#1D4ED8")[0]);
    expect(onChange).toHaveBeenCalledWith("#1D4ED8");
  });

  it("sin kit no hay fila del proyecto", () => {
    localStorage.clear();
    pintar();
    expect(screen.queryByText("Del proyecto")).toBeNull();
  });
});

describe("ColorSwatchPicker: lienzo y recientes, en una fila", () => {
  it("sin colores del lienzo ni historial no hay fila", () => {
    localStorage.clear();
    pintar();
    expect(screen.queryByText("Lienzo y recientes")).toBeNull();
  });

  // The old bug: the history was saved but the state was not refreshed, so
  // the section only appeared after reloading the page.
  it("aparece en cuanto eliges un color, sin recargar", () => {
    localStorage.clear();
    pintar();
    fireEvent.click(screen.getAllByTitle("#F59E0B")[0]);
    expect(screen.getByText("Lienzo y recientes")).toBeTruthy();
  });

  it("el color elegido queda el primero del historial", () => {
    localStorage.clear();
    pintar();
    fireEvent.click(screen.getAllByTitle("#F59E0B")[0]);
    fireEvent.click(screen.getAllByTitle("#06B6D4")[0]);
    expect(JSON.parse(localStorage.getItem("oim_recent_colors")!)).toEqual(["#06B6D4", "#F59E0B"]);
  });

  it("ofrece los colores del lienzo sin abrir ninguna pestaña", () => {
    localStorage.clear();
    pintar({ canvasColors: ["#123456", "#654321"] });
    expect(screen.getByText("Lienzo y recientes")).toBeTruthy();
    expect(screen.getAllByTitle("#123456")).toHaveLength(1);
  });

  it("un color que esta en el lienzo y en el historial sale una sola vez", () => {
    localStorage.setItem("oim_recent_colors", JSON.stringify(["#123456", "#ABCDEF"]));
    pintar({ canvasColors: ["#123456"] });
    expect(screen.getAllByTitle("#123456")).toHaveLength(1);
    expect(screen.getAllByTitle("#ABCDEF")).toHaveLength(1);
  });
});

describe("ColorSwatchPicker: pestaña Armonías", () => {
  it("renderiza las 5 armonías, incluido Complementario dividido", () => {
    localStorage.clear();
    pintar({ value: "#2563EB" });
    fireEvent.click(screen.getByText("Armonías"));
    expect(screen.getByText("Complementario")).toBeTruthy();
    expect(screen.getByText("Análogos")).toBeTruthy();
    expect(screen.getByText("Triádica")).toBeTruthy();
    expect(screen.getByText("Complementario dividido")).toBeTruthy();
    expect(screen.getByText("Monocromática")).toBeTruthy();
  });

  it("ancla la semilla al pulsar una armonía y la actualiza si el color cambia desde fuera", () => {
    localStorage.clear();
    const onChange = vi.fn();
    function Controlled() {
      const [val, setVal] = React.useState("#2563EB");
      return (
        <ColorSwatchPicker
          value={val}
          onChange={(c) => {
            onChange(c);
            setVal(c);
          }}
          appLanguage="es"
        />
      );
    }
    render(<Controlled />);
    fireEvent.click(screen.getByText("Armonías"));
    const compBtn = screen.getByTitle("Complementario (+180°)");
    const compColor = compBtn.getAttribute("data-color");
    fireEvent.click(compBtn);
    expect(onChange).toHaveBeenCalledWith(compColor);
    // La semilla sigue en #2563EB, así que el botón complementario original sigue ahí con el mismo color
    expect(screen.getByTitle("Complementario (+180°)").getAttribute("data-color")).toBe(compColor);
    expect(screen.getByText("Usar color actual")).toBeTruthy();

    // Si el usuario cambia de color en la pestaña Paleta, la semilla se actualiza
    fireEvent.click(screen.getByText("Paleta"));
    fireEvent.click(screen.getAllByTitle("#EF4444")[0]);
    fireEvent.click(screen.getByText("Armonías"));
    expect(screen.queryByText("Usar color actual")).toBeNull();
  });

  it("conmutador Contraste seguro visible cuando hay backgroundColor", () => {
    localStorage.clear();
    pintar({ value: "#06B6D4", backgroundColor: "#FFFFFF" });
    fireEvent.click(screen.getByText("Armonías"));
    const toggle = screen.getByRole("checkbox", { name: /Contraste seguro/i }) as HTMLInputElement;
    expect(toggle.checked).toBe(true);
    fireEvent.click(toggle);
    expect(toggle.checked).toBe(false);
  });

  it("un color claro fuera de los 5 fijos (p.ej. #FACC15) usa marca oscura", () => {
    localStorage.clear();
    pintar({ value: "#FACC15", canvasColors: ["#FACC15"] });
    const btn = screen.getAllByTitle("#FACC15")[0];
    const svg = btn.querySelector("svg");
    expect(svg?.getAttribute("class") || "").toContain("text-[#000000]");
  });
});
