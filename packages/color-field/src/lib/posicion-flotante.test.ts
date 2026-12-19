/**
 * @license
 * Copyright (c) 2026 Xue Studios LLC
 * SPDX-License-Identifier: Apache-2.0
 */
import { describe, it, expect } from "vitest";
import { posicionFlotante } from "./posicion-flotante";

const VENTANA = { ancho: 1440, alto: 900 };
const PANEL = { ancho: 256, alto: 340 };

/** Un ancla de 200px de ancho a la altura que se pida. */
function ancla(top: number, derecha = 1400) {
  return { top, bottom: top + 24, left: derecha - 200, right: derecha };
}

describe("posicionFlotante", () => {
  it("cae debajo cuando hay sitio", () => {
    const p = posicionFlotante(ancla(100), PANEL, VENTANA);
    expect(p.lado).toBe("abajo");
    expect(p.top).toBe(132); // 100 + 24 + 8
  });

  // Alineado por la derecha, como estaba con `right-0`: el selector vive en un
  // panel pegado al borde derecho y alinearlo por la izquierda lo sacaria.
  it("se alinea por la derecha con el ancla", () => {
    const p = posicionFlotante(ancla(100), PANEL, VENTANA);
    expect(p.left).toBe(1400 - 256);
  });

  it("se da la vuelta cuando abajo no cabe y arriba si", () => {
    // Ancla a 700: quedan 176px abajo, no caben 340. Arriba quedan 700.
    const p = posicionFlotante(ancla(700), PANEL, VENTANA);
    expect(p.lado).toBe("arriba");
    expect(p.top).toBe(700 - 340 - 8);
  });

  // Darle la vuelta cuando tampoco cabe arriba mueve el panel sin ganar nada.
  it("NO se da la vuelta si arriba tampoco cabe", () => {
    const bajita = { ancho: 1440, alto: 420 };
    const p = posicionFlotante(ancla(200), PANEL, bajita);
    expect(p.lado).toBe("abajo");
  });

  // EL SINTOMA QUE VENIMOS A ARREGLAR, ahora contra la ventana: sin acotar,
  // un panel abierto cerca del borde se sale y se ve cortado igual.
  it("nunca se sale de la ventana", () => {
    for (const top of [0, 300, 600, 860]) {
      const p = posicionFlotante(ancla(top), PANEL, VENTANA);
      expect(p.top).toBeGreaterThanOrEqual(8);
      expect(p.top + PANEL.alto).toBeLessThanOrEqual(VENTANA.alto - 8);
    }
  })

  it("tampoco se sale por los lados", () => {
    const pegadoIzquierda = posicionFlotante(
      { top: 100, bottom: 124, left: 0, right: 60 }, PANEL, VENTANA);
    expect(pegadoIzquierda.left).toBeGreaterThanOrEqual(8);

    const pegadoDerecha = posicionFlotante(ancla(100, 1440), PANEL, VENTANA);
    expect(pegadoDerecha.left + PANEL.ancho).toBeLessThanOrEqual(VENTANA.ancho - 8);
  });

  // Pasa de verdad con una ventana muy baja. Con un Math.min(Math.max(...)) a
  // secas el maximo cae por debajo del minimo y el panel se va hacia arriba
  // fuera de la pantalla; asi al menos se ve su principio.
  it("si el panel no cabe en la ventana, se pega al margen superior", () => {
    const minuscula = { ancho: 1440, alto: 200 };
    const p = posicionFlotante(ancla(50), PANEL, minuscula);
    expect(p.top).toBe(8);
  });

  // The panel grew (12 colour roles) past its estimated height and its bottom
  // was cut off with no way to reach it. The cap makes the rest scroll.
  it("caps its height to what is left of the window below its top", () => {
    const p = posicionFlotante(ancla(100), { ancho: 256, alto: 2000 }, VENTANA);
    expect(p.altoMaximo).toBe(VENTANA.alto - p.top - 8);
  });
});
