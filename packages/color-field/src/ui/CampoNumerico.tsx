/**
 * @license
 * Copyright (c) 2026 Xue Studios LLC
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useEffect, useRef, useState } from "react";

export interface CampoNumericoProps {
  value: number;
  onChange: (valor: number) => void;
  min?: number;
  max?: number;
  /** Cuanto cambia por muesca de rueda o por flecha. */
  paso?: number;
  disabled?: boolean;
  className?: string;
  "aria-label"?: string;
}

/**
 * Un campo numerico que se comporta como los del resto del editor.
 *
 * **Existe porque no existia.** Habia 36 `<input type="number">` sueltos en el
 * panel derecho, cada uno con su `onChange`, y el de la opacidad era ademas un
 * `type="text"` sin `maxLength` ni filtro: admitia cualquier cosa, de cualquier
 * longitud, y no respondia a la rueda del raton como los demas.
 *
 * Lo que hace, y que era lo que faltaba:
 *
 * - **Rueda del raton**, pero SOLO con el campo enfocado. Ajustar al pasar el
 *   raton por encima secuestraria el desplazamiento del panel, que es peor que
 *   no tenerlo.
 * - **Selecciona todo al enfocar**, para no tener que borrar el valor anterior
 *   antes de escribir el nuevo.
 * - **Acota** entre `min` y `max`, y limita lo que se puede teclear: sin eso se
 *   podian escribir cien caracteres en un campo de porcentaje.
 * - **Confirma al salir o con Enter**, y descarta con Escape.
 */
export const CampoNumerico: React.FC<CampoNumericoProps> = ({
  value,
  onChange,
  min = 0,
  max = 100,
  paso = 1,
  disabled,
  className,
  "aria-label": ariaLabel,
}) => {
  // Decimals follow the step: 0.1 allows one, 0.05 two, 1 none.
  const decimales = (String(paso).split(".")[1] ?? "").length;
  const redondear = (n: number) => Number(n.toFixed(decimales));
  // Some callers pass undefined while a value is unset: show an empty field, not "undefined".
  const mostrar = (n: number) => (Number.isFinite(n) ? String(redondear(n)) : "");
  const [texto, setTexto] = useState(mostrar(value));
  const ref = useRef<HTMLInputElement>(null);
  // Enter and Escape already settle the value before they blur the field, so
  // the blur that follows must not commit again: Enter would call onChange
  // twice, and Escape would commit the text it was meant to discard.
  const saltarBlur = useRef(false);

  useEffect(() => {
    setTexto(mostrar(value));
  }, [value]);

  const acotar = (n: number) => redondear(Math.min(max, Math.max(min, n)));
  const leer = (crudo: string) =>
    decimales ? parseFloat(crudo.replace(",", ".")) : parseInt(crudo, 10);

  /** Cuantos digitos caben como mucho, para no aceptar texto sin fin. */
  const limite = String(Math.trunc(Math.max(Math.abs(min), Math.abs(max)))).length + (min < 0 ? 1 : 0) + (decimales ? decimales + 1 : 0);

  const confirmar = (crudo: string) => {
    const n = leer(crudo);
    if (Number.isNaN(n)) {
      setTexto(mostrar(value));
      return;
    }
    const acotado = acotar(n);
    setTexto(String(acotado));
    if (acotado !== value) onChange(acotado);
  };

  return (
    <input
      ref={ref}
      type="text"
      inputMode={decimales ? "decimal" : "numeric"}
      disabled={disabled}
      aria-label={ariaLabel}
      value={texto}
      className={className}
      onFocus={(e) => e.currentTarget.select()}
      onChange={(e) => {
        // Solo digitos -y el signo si el minimo es negativo-, y con tope de
        // longitud. Se filtra AQUI y no al salir: dejar escribir cualquier cosa
        // y corregirla despues es lo que hacia que el campo pareciera roto.
        const permitido = decimales
          ? (min < 0 ? /[^\d.,-]/g : /[^\d.,]/g)
          : (min < 0 ? /[^\d-]/g : /[^\d]/g);
        const limpio = e.target.value.replace(permitido, "").slice(0, limite);
        setTexto(limpio);
      }}
      onBlur={(e) => {
        if (saltarBlur.current) {
          saltarBlur.current = false;
          return;
        }
        confirmar(e.target.value);
      }}
      onWheel={(e) => {
        // Solo con el campo enfocado: si no, mover la rueda sobre el panel
        // cambiaria valores sin querer en vez de desplazarlo.
        if (document.activeElement !== e.currentTarget) return;
        e.preventDefault();
        const delta = e.deltaY < 0 ? paso : -paso;
        const siguiente = acotar((leer(texto) || 0) + delta);
        setTexto(String(siguiente));
        if (siguiente !== value) onChange(siguiente);
      }}
      onKeyDown={(e) => {
        if (e.key === "Enter") {
          confirmar(e.currentTarget.value);
          saltarBlur.current = true;
          e.currentTarget.blur();
          saltarBlur.current = false;
        } else if (e.key === "Escape") {
          setTexto(mostrar(value));
          saltarBlur.current = true;
          e.currentTarget.blur();
          saltarBlur.current = false;
        } else if (e.key === "ArrowUp" || e.key === "ArrowDown") {
          e.preventDefault();
          const delta = e.key === "ArrowUp" ? paso : -paso;
          const siguiente = acotar((leer(texto) || 0) + delta);
          setTexto(String(siguiente));
          if (siguiente !== value) onChange(siguiente);
        }
      }}
    />
  );
};
