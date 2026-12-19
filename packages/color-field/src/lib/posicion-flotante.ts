/**
 * @license
 * Copyright (c) 2026 Xue Studios LLC
 * SPDX-License-Identifier: Apache-2.0
 */

/**
 * Donde colocar un panel flotante respecto a lo que lo abre.
 *
 * Existe porque el selector de color se cortaba. Estaba posicionado
 * `absolute` DENTRO del inspector, y el inspector tiene `overflow-y: auto`
 * -- y el panel que lo contiene, `overflow-hidden`-. Un contenedor con
 * `overflow` recorta a sus descendientes posicionados por muy alto que sea su
 * `z-index`: el recorte ocurre al pintar el ancestro, antes de que el
 * apilamiento importe. Subir el z-index, que es lo primero que uno intenta, no
 * hace nada.
 *
 * La salida es sacar el panel a un portal en la raiz y colocarlo con
 * coordenadas de ventana. Eso traslada el problema: ya no lo coloca CSS, hay
 * que calcularlo. Esas cuentas viven aqui, sueltas del componente, porque son
 * la parte con decisiones -- si cabe debajo, si hay que darle la vuelta, como
 * no salirse por un lado- y conviene poder probarlas sin montar un navegador.
 */

export interface Recuadro {
  top: number;
  bottom: number;
  left: number;
  right: number;
}

export interface Medidas {
  ancho: number;
  alto: number;
}

export interface Ventana {
  ancho: number;
  alto: number;
}

export interface Posicion {
  top: number;
  left: number;
  /** Hacia donde acabo abriendose. Util para la animacion de entrada. */
  lado: "arriba" | "abajo";
  /** Room left below `top`; the panel scrolls past it instead of being cut off. */
  altoMaximo: number;
}

/**
 * Coordenadas de ventana (`position: fixed`) para el panel.
 *
 * Prefiere abajo, que es donde el usuario espera que caiga algo que acaba de
 * abrir. Solo le da la vuelta si abajo NO cabe y arriba si: darle la vuelta
 * cuando tampoco cabe arriba mueve el panel sin ganar nada.
 *
 * Y en cualquier caso se acota a la ventana. Sin esto, un panel abierto cerca
 * del borde inferior se sale por abajo, que es exactamente el sintoma que
 * veniamos a arreglar -- solo que contra la ventana en vez de contra el
 * inspector-.
 */
export function posicionFlotante(
  ancla: Recuadro,
  flotante: Medidas,
  ventana: Ventana,
  margen = 8
): Posicion {
  const huecoAbajo = ventana.alto - ancla.bottom - margen;
  const huecoArriba = ancla.top - margen;

  const cabeAbajo = huecoAbajo >= flotante.alto;
  const cabeArriba = huecoArriba >= flotante.alto;

  const lado: "arriba" | "abajo" = !cabeAbajo && cabeArriba ? "arriba" : "abajo";

  const topDeseado =
    lado === "abajo" ? ancla.bottom + margen : ancla.top - flotante.alto - margen;

  // Alineado por la DERECHA con el ancla, como estaba antes con `right-0`: el
  // selector vive en un panel pegado al borde derecho, y alinearlo por la
  // izquierda lo sacaria de la pantalla.
  const izquierdaDeseada = ancla.right - flotante.ancho;

  const top = acotar(topDeseado, margen, ventana.alto - flotante.alto - margen);
  return {
    top,
    left: acotar(izquierdaDeseada, margen, ventana.ancho - flotante.ancho - margen),
    lado,
    altoMaximo: ventana.alto - top - margen,
  };
}

/**
 * Acota un valor al rango, tolerando que el rango este invertido.
 *
 * Pasa de verdad: si el panel es mas alto que la ventana -- movil en
 * horizontal, o una ventana muy baja-- el maximo sale por debajo del minimo.
 * Con un `Math.min(Math.max(...))` a secas el panel se iria hacia arriba fuera
 * de la pantalla; asi se queda pegado al margen superior y al menos se ve su
 * principio.
 */
function acotar(valor: number, minimo: number, maximo: number): number {
  if (maximo < minimo) return minimo;
  return Math.min(Math.max(valor, minimo), maximo);
}
