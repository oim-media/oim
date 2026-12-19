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
import { ColorField } from "./ColorField";

afterEach(cleanup);

describe("la opacidad del selector es la del propio color", () => {
  // New rectangles are born as rgba(37, 99, 235, 0.15). The bar used to edit
  // the layer's opacity and said 100% over that 15% (reported 12 Sept).
  it("un color al 15% muestra 15, no 100", () => {
    render(<ColorField value="rgba(37, 99, 235, 0.15)" onChange={vi.fn()} alphaInColor compact />);
    expect((screen.getByLabelText("Opacidad") as HTMLInputElement).value).toBe("15");
  });

  it("cambiar la opacidad escribe el color con esa transparencia", () => {
    const onChange = vi.fn();
    render(<ColorField value="#2563EB" onChange={onChange} alphaInColor compact />);
    const campo = screen.getByLabelText("Opacidad");
    fireEvent.change(campo, { target: { value: "40" } });
    fireEvent.blur(campo);
    expect(onChange).toHaveBeenLastCalledWith("rgba(37, 99, 235, 0.4)");
  });

  it("elegir otro color conserva la transparencia que ya tenia", () => {
    const onChange = vi.fn();
    render(<ColorField value="rgba(37, 99, 235, 0.15)" onChange={onChange} alphaInColor compact />);
    const hex = screen.getByDisplayValue("#2563EB");
    fireEvent.change(hex, { target: { value: "#F59E0B" } });
    fireEvent.blur(hex);
    expect(onChange).toHaveBeenLastCalledWith("rgba(245, 158, 11, 0.15)");
  });

  it("«transparente» sigue siendo transparente", () => {
    const onChange = vi.fn();
    render(<ColorField value="#2563EB" onChange={onChange} alphaInColor allowTransparent compact />);
    fireEvent.click(screen.getByTitle("Hacer transparente"));
    expect(onChange).toHaveBeenLastCalledWith("transparent");
  });
});

describe("each role shows the colour the default palette gives it", () => {
  it("paints the role's colour and leaves undefined roles empty", () => {
    const { container } = render(
      <ColorField value="#2563EB" onChange={vi.fn()} colorRole="primary" onColorRoleChange={vi.fn()} roleColors={{ primary: "#112233" }} />,
    );
    fireEvent.click(container.querySelector("button")!);
    expect(screen.getByTestId("role-swatch-primary").style.backgroundColor).toBe("#112233");
    expect(screen.getByTestId("role-swatch-accent").style.backgroundColor).toBe("");
  });
});

describe("without a default palette the role grid says where colours live", () => {
  it("points to the Palettes panel when no role has a colour", () => {
    const { container } = render(<ColorField value="#2563EB" onChange={vi.fn()} colorRole="primary" onColorRoleChange={vi.fn()} />);
    fireEvent.click(container.querySelector("button")!);
    expect(screen.getByText(/Paletas/)).toBeTruthy();
  });

  it("hides the hint once the default palette gives colours", () => {
    const { container } = render(
      <ColorField value="#2563EB" onChange={vi.fn()} colorRole="primary" onColorRoleChange={vi.fn()} roleColors={{ primary: "#112233" }} />,
    );
    fireEvent.click(container.querySelector("button")!);
    expect(screen.queryByText(/Paletas/)).toBeNull();
  });
});

describe("un color elegido a mano termina el rol dinámico", () => {
  // The role repaints the layer over whatever colour was typed: while it stayed on,
  // a picked colour was saved and then painted over, so nothing changed.
  it("escribir un hex con el rol activo quita el rol y pasa el color", () => {
    const onChange = vi.fn();
    const onColorRoleChange = vi.fn();
    render(
      <ColorField
        value="#10B981"
        onChange={onChange}
        colorRole="primary"
        onColorRoleChange={onColorRoleChange}
        roleColors={{ primary: "#10B981" }}
        compact
      />
    );
    const hex = screen.getByDisplayValue("#10B981");
    fireEvent.change(hex, { target: { value: "#EF4444" } });
    fireEvent.blur(hex);
    expect(onColorRoleChange).toHaveBeenCalledWith(undefined);
    expect(onChange).toHaveBeenLastCalledWith("#EF4444");
  });
});

describe("armonías con rol dinámico activo", () => {
  it("usa el color resuelto del rol dinámico como base en Armonías", () => {
    const { container } = render(
      <ColorField
        value="#000000"
        onChange={vi.fn()}
        colorRole="primary"
        onColorRoleChange={vi.fn()}
        roleColors={{ primary: "#2563EB" }}
        appLanguage="es"
      />
    );
    fireEvent.click(container.querySelector("button")!);
    fireEvent.click(screen.getByText("Armonías"));
    const baseSwatch = screen.getAllByTitle("Base")[0] as HTMLElement;
    expect(baseSwatch.style.backgroundColor.toLowerCase()).toMatch(/rgb\(37,\s*99,\s*235\)|#2563eb/);
  });
});
