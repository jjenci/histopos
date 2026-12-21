"use client";

// ─────────────────────────────────────────────────────────────────────────────
// Mecánica de la ficha de hover, al estilo Victoria 3 (lo que pidió el encargo):
//
//   1. Pasar por encima de una ubicación abre una ficha COMPACTA que sigue al
//      cursor y no intercepta el ratón.
//   2. Mantenerse quieto sobre la MISMA ubicación `RETARDO_FIJADO_MS` la FIJA:
//      deja de seguir al cursor, pasa a ser interactiva y despliega el detalle.
//   3. Una ficha fijada NO se cierra al salir de la ubicación: hay un margen de
//      gracia para llegar hasta ella con el ratón. Se cierra al salir de la
//      propia ficha, con Esc, o al entrar en otra ubicación.
//
// Solo mecánica: qué se cuenta en la ficha es `lib/core/tooltip.ts`, y de dónde
// salen los eventos es `ElectionMap`. Aquí no se sabe nada de mapas.
// ─────────────────────────────────────────────────────────────────────────────

import { useCallback, useEffect, useRef, useState } from "react";
import { GRACIA_CIERRE_MS, RETARDO_FIJADO_MS, type Punto } from "@/lib/core/tooltip";

export interface EstadoFicha {
  codigo: string;
  /** Posición del cursor (coordenadas del contenedor). Congelada al fijarse. */
  punto: Punto;
  fijada: boolean;
}

export interface TooltipFijable {
  estado: EstadoFicha | null;
  /** Hover sobre una ubicación (`null` = el cursor salió de todas). */
  alHover: (codigo: string | null, punto?: Punto) => void;
  /** El ratón entró en la ficha fijada: cancela el cierre en curso. */
  alEntrarEnFicha: () => void;
  /** El ratón salió de la ficha fijada: se cierra. */
  alSalirDeFicha: () => void;
  cerrar: () => void;
}

export interface OpcionesTooltipFijable {
  /** Interruptor: apagado, el hook nunca abre ficha (y cierra la que hubiera). */
  activo?: boolean;
  retardoFijado?: number;
  graciaCierre?: number;
}

export function useTooltipFijable(opts: OpcionesTooltipFijable = {}): TooltipFijable {
  const {
    activo = true,
    retardoFijado = RETARDO_FIJADO_MS,
    graciaCierre = GRACIA_CIERRE_MS,
  } = opts;

  const [estado, setEstado] = useState<EstadoFicha | null>(null);
  // Espejo del estado: las decisiones ocurren en handlers de eventos y en
  // temporizadores, fuera del render, y necesitan el valor ya comprometido sin
  // meter efectos en un updater de `setState`.
  const estadoRef = useRef<EstadoFicha | null>(null);
  const timerFijar = useRef<ReturnType<typeof setTimeout> | null>(null);
  const timerCierre = useRef<ReturnType<typeof setTimeout> | null>(null);

  const aplicar = useCallback((next: EstadoFicha | null) => {
    estadoRef.current = next;
    setEstado(next);
  }, []);

  const pararTimers = useCallback(() => {
    if (timerFijar.current) clearTimeout(timerFijar.current);
    if (timerCierre.current) clearTimeout(timerCierre.current);
    timerFijar.current = null;
    timerCierre.current = null;
  }, []);

  const cerrar = useCallback(() => {
    pararTimers();
    aplicar(null);
  }, [pararTimers, aplicar]);

  const alHover = useCallback(
    (codigo: string | null, punto?: Punto) => {
      // Con el interruptor apagado no hay ficha: además de no abrir ninguna, se
      // recoge la que hubiera quedado abierta al apagarlo (ya invisible, ver
      // `visible` abajo) para que reencender no la resucite.
      if (!activo) {
        if (estadoRef.current) cerrar();
        return;
      }
      const prev = estadoRef.current;

      // Salida del mapa: la ficha compacta se va con el cursor; la fijada espera
      // un momento por si el usuario va hacia ella.
      if (codigo === null) {
        if (!prev) return;
        if (!prev.fijada) {
          cerrar();
          return;
        }
        if (!timerCierre.current) {
          timerCierre.current = setTimeout(() => {
            timerCierre.current = null;
            aplicar(null);
          }, graciaCierre);
        }
        return;
      }

      const p = punto ?? prev?.punto ?? { x: 0, y: 0 };

      // Misma ubicación: si ya está fijada se queda quieta (y cualquier cierre en
      // curso se cancela); si no, la ficha sigue al cursor.
      if (prev && prev.codigo === codigo) {
        if (timerCierre.current) {
          clearTimeout(timerCierre.current);
          timerCierre.current = null;
        }
        if (prev.fijada) return;
        aplicar({ ...prev, punto: p });
        return;
      }

      // Ubicación nueva: reinicia la cuenta atrás del fijado.
      pararTimers();
      timerFijar.current = setTimeout(() => {
        timerFijar.current = null;
        const actual = estadoRef.current;
        if (actual && actual.codigo === codigo) aplicar({ ...actual, fijada: true });
      }, retardoFijado);
      aplicar({ codigo, punto: p, fijada: false });
    },
    [activo, graciaCierre, retardoFijado, pararTimers, cerrar, aplicar],
  );

  const alEntrarEnFicha = useCallback(() => {
    if (timerCierre.current) {
      clearTimeout(timerCierre.current);
      timerCierre.current = null;
    }
  }, []);

  const alSalirDeFicha = useCallback(() => cerrar(), [cerrar]);

  // El interruptor se aplica DERIVANDO, no con un efecto que cierre: apagarlo no
  // es un evento que haya que procesar, es que no hay ficha que enseñar.
  const visible = activo ? estado : null;

  // Esc cierra la ficha fijada (es la salida de un modal, y el usuario ya la usa
  // en el resto de la aplicación).
  useEffect(() => {
    if (!visible?.fijada) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") cerrar();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [visible?.fijada, cerrar]);

  // Al desmontar, ningún temporizador debe sobrevivir para tocar estado muerto.
  useEffect(() => pararTimers, [pararTimers]);

  return { estado: visible, alHover, alEntrarEnFicha, alSalirDeFicha, cerrar };
}
