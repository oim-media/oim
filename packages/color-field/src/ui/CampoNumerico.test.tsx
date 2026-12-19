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
import { render, screen, fireEvent, cleanup } from "@testing-library/react";
import { CampoNumerico } from "./CampoNumerico";

afterEach(cleanup);

function pintar(props: Partial<React.ComponentProps<typeof CampoNumerico>> = {}) {
  const onChange = vi.fn();
  render(<CampoNumerico value={50} onChange={onChange} aria-label="Opacidad" {...props} />);
  return { onChange, campo: screen.getByLabelText("Opacidad") as HTMLInputElement };
}

/**
 * Con un padre que SI actualiza el valor, que es como se usa de verdad.
 * Con un espia a secas, `value` se queda clavado y el componente ignora el
 * segundo ajuste por no haber cambio: la prueba mediria el arnes, no el campo.
 */
function pintarControlado(inicial = 50, props: Record<string, unknown> = {}) {
  const vistos: number[] = [];
  const Padre = () => {
    const [v, setV] = React.useState(inicial);
    return (
      <CampoNumerico
        value={v}
        onChange={(n) => { vistos.push(n); setV(n); }}
        aria-label="Opacidad"
        {...props}
      />
    );
  };
  render(<Padre />);
  return { vistos, campo: screen.getByLabelText("Opacidad") as HTMLInputElement };
}

describe("la rueda del raton ajusta el valor", () => {
  it("hacia arriba sube, hacia abajo baja", () => {
    // Es lo que hacen los demas campos del editor y este no: habia que
    // borrar el valor y escribirlo.
    const { vistos, campo } = pintarControlado();
    campo.focus();
    fireEvent.wheel(campo, { deltaY: -1 });
    fireEvent.wheel(campo, { deltaY: -1 });
    fireEvent.wheel(campo, { deltaY: 1 });
    expect(vistos).toEqual([51, 52, 51]);
  });

  it("SIN el foco no hace nada: si no, secuestraria el scroll del panel", () => {
    const { onChange, campo } = pintar();
    fireEvent.wheel(campo, { deltaY: -1 });
    expect(onChange).not.toHaveBeenCalled();
  });

  it("no se pasa del maximo ni baja del minimo", () => {
    const { onChange, campo } = pintar({ value: 100 });
    campo.focus();
    fireEvent.wheel(campo, { deltaY: -1 });
    expect(onChange).not.toHaveBeenCalled();
  });
});

describe("no se puede escribir cualquier cosa", () => {
  it("las letras no entran", () => {
    const { campo } = pintar();
    fireEvent.change(campo, { target: { value: "12abc" } });
    expect(campo.value).toBe("12");
  });

  it("hay tope de longitud: un porcentaje no admite cien digitos", () => {
    const { campo } = pintar();
    fireEvent.change(campo, { target: { value: "999999999" } });
    expect(campo.value).toHaveLength(3);
  });

  it("un valor fuera de rango se acota al confirmar", () => {
    const { onChange, campo } = pintar();
    fireEvent.change(campo, { target: { value: "500" } });
    fireEvent.blur(campo);
    expect(onChange).toHaveBeenCalledWith(100);
  });

  it("con minimo negativo si se acepta el signo", () => {
    const { campo } = pintar({ min: -50, max: 50, value: 0 });
    fireEvent.change(campo, { target: { value: "-25" } });
    expect(campo.value).toBe("-25");
  });
});

describe("escribir no obliga a borrar antes", () => {
  it("al enfocar se selecciona todo", () => {
    const { campo } = pintar();
    campo.focus();
    fireEvent.focus(campo);
    expect(campo.selectionStart).toBe(0);
    expect(campo.selectionEnd).toBe(campo.value.length);
  });
});

describe("teclado", () => {
  it("las flechas ajustan igual que la rueda", () => {
    const { vistos, campo } = pintarControlado();
    fireEvent.keyDown(campo, { key: "ArrowUp" });
    fireEvent.keyDown(campo, { key: "ArrowDown" });
    expect(vistos).toEqual([51, 50]);
  });

  it("Escape descarta lo escrito y deja el valor de antes", () => {
    const { onChange, campo } = pintar();
    fireEvent.change(campo, { target: { value: "77" } });
    fireEvent.keyDown(campo, { key: "Escape" });
    expect(campo.value).toBe("50");
    expect(onChange).not.toHaveBeenCalled();
  });

  it("Enter on a focused field commits once, not again on the blur it causes", () => {
    const { onChange, campo } = pintar();
    campo.focus();
    fireEvent.change(campo, { target: { value: "42" } });
    fireEvent.keyDown(campo, { key: "Enter" });
    expect(onChange.mock.calls).toEqual([[42]]);
    expect(document.activeElement).not.toBe(campo);
  });

  it("Escape on a focused field discards: the blur it causes commits nothing", () => {
    const { onChange, campo } = pintar();
    campo.focus();
    fireEvent.change(campo, { target: { value: "77" } });
    fireEvent.keyDown(campo, { key: "Escape" });
    expect(onChange).not.toHaveBeenCalled();
    expect(campo.value).toBe("50");
    expect(document.activeElement).not.toBe(campo);
  });

  it("after Enter, a later edit still commits on blur", () => {
    const { onChange, campo } = pintar();
    campo.focus();
    fireEvent.change(campo, { target: { value: "42" } });
    fireEvent.keyDown(campo, { key: "Enter" });
    campo.focus();
    fireEvent.change(campo, { target: { value: "43" } });
    campo.blur();
    expect(onChange.mock.calls).toEqual([[42], [43]]);
  });

  it("un campo vacio vuelve al valor anterior, no a cero", () => {
    // Borrar y salir sin escribir no deberia poner 0 sin avisar.
    const { onChange, campo } = pintar();
    fireEvent.change(campo, { target: { value: "" } });
    fireEvent.blur(campo);
    expect(campo.value).toBe("50");
    expect(onChange).not.toHaveBeenCalled();
  });
});

describe("decimals follow the step", () => {
  it("a 0.1 step accepts and commits a decimal, with comma or dot", () => {
    const { onChange, campo } = pintar({ value: 1.5, min: 0, max: 10, paso: 0.1 });
    fireEvent.change(campo, { target: { value: "2,35" } });
    fireEvent.blur(campo);
    expect(onChange).toHaveBeenLastCalledWith(2.4);
    expect(campo.value).toBe("2.4");
  });

  it("arrows add the step without float noise", () => {
    const { onChange, campo } = pintar({ value: 0.2, min: 0, max: 10, paso: 0.1 });
    fireEvent.keyDown(campo, { key: "ArrowUp" });
    expect(onChange).toHaveBeenLastCalledWith(0.3);
  });

  it("an integer step still rejects the decimal point", () => {
    const { campo } = pintar();
    fireEvent.change(campo, { target: { value: "4.5" } });
    expect(campo.value).toBe("45");
  });
});

describe("display", () => {
  it("shows a float value rounded to the step", () => {
    const { campo } = pintar({ value: 80.3333, min: 0, max: 1000 });
    expect(campo.value).toBe("80");
  });
});
