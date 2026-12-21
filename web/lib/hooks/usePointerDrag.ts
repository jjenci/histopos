"use client";

import { useRef, useCallback, useEffect } from "react";

interface UsePointerDragOptions {
  /** Al empezar el arrastre — para fotografiar el estado inicial (ancho, posición…). */
  onStart?: (e: React.PointerEvent) => void;
  /** En cada movimiento, con el delta acumulado desde el origen. */
  onMove: (dx: number, dy: number) => void;
  onEnd?: () => void;
  /**
   * Píxeles que el puntero tiene que moverse antes de CAPTURARLO. Para quien tiene
   * botones dentro (la cinta del tiempo): con la captura puesta ya en `pointerdown`,
   * el navegador entrega el `pointerup` —y el `click` que sale de él— al elemento
   * que captura, no al botón que se pulsó, y el clic sobre un año no llegaba nunca a
   * su `onClick`. Sin umbral (0) se captura al pulsar, como siempre.
   */
  umbral?: number;
}

/**
 * Arrastre genérico sobre POINTER EVENTS: ratón, dedo y lápiz con una sola API.
 *
 * Iba por eventos de ratón, así que la cinta del tiempo —que es la forma de
 * cambiar de periodo desde que la fase 1.3 la sacó a un overlay— sencillamente no
 * se podía arrastrar en una pantalla táctil. En un móvil no hay `mousemove`.
 *
 * `setPointerCapture` es lo que hace que el arrastre no se pierda al salirse del
 * elemento (con el ratón lo resolvía escuchar en `window`; en táctil, el navegador
 * se quedaría el gesto para hacer scroll). Va acompañado de `touch-action: none`
 * en quien lo use, o el navegador interpreta el gesto como desplazamiento antes de
 * que lleguen los eventos.
 *
 * Los callbacks viven en refs para que el `onPointerDown` devuelto sea estable.
 */
export function usePointerDrag({ onStart, onMove, onEnd, umbral = 0 }: UsePointerDragOptions) {
  const originRef = useRef<{ x: number; y: number } | null>(null);
  const onStartRef = useRef(onStart);
  const onMoveRef = useRef(onMove);
  const onEndRef = useRef(onEnd);
  // Mantener los refs con los últimos callbacks tras cada commit; las lecturas
  // ocurren en handlers de eventos (siempre posteriores al commit).
  useEffect(() => {
    onStartRef.current = onStart;
    onMoveRef.current = onMove;
    onEndRef.current = onEnd;
  });

  const onPointerDown = useCallback((e: React.PointerEvent) => {
    // Solo el botón principal (o cualquier contacto táctil/lápiz): con el botón
    // derecho el mapa tiene sus propios gestos.
    if (e.button !== 0) return;
    e.preventDefault();

    const destino = e.currentTarget as HTMLElement;
    let capturado = false;
    const capturar = () => {
      if (capturado) return;
      capturado = true;
      destino.removeEventListener("pointerleave", capturar);
      destino.setPointerCapture(e.pointerId);
    };
    if (umbral <= 0) capturar();
    // Mientras no se captura, los eventos solo llegan si el puntero sigue encima: si
    // se sale antes de cruzar el umbral ya no es un clic sobre un hijo, se captura.
    else destino.addEventListener("pointerleave", capturar);
    originRef.current = { x: e.clientX, y: e.clientY };
    onStartRef.current?.(e);

    const mover = (ev: PointerEvent) => {
      if (!originRef.current || ev.pointerId !== e.pointerId) return;
      const dx = ev.clientX - originRef.current.x;
      const dy = ev.clientY - originRef.current.y;
      if (!capturado && Math.hypot(dx, dy) >= umbral) capturar();
      onMoveRef.current(dx, dy);
    };

    const soltar = (ev: PointerEvent) => {
      if (ev.pointerId !== e.pointerId) return;
      originRef.current = null;
      destino.removeEventListener("pointermove", mover);
      destino.removeEventListener("pointerup", soltar);
      destino.removeEventListener("pointercancel", soltar);
      destino.removeEventListener("pointerleave", capturar);
      onEndRef.current?.();
    };

    // Los eventos llegan al propio elemento aunque el puntero se salga (captura) o
    // burbujeando desde sus hijos (antes de capturar): no hace falta `window`.
    destino.addEventListener("pointermove", mover);
    destino.addEventListener("pointerup", soltar);
    // `pointercancel` importa en táctil: el sistema puede quitarnos el gesto.
    destino.addEventListener("pointercancel", soltar);
  }, [umbral]);

  return { onPointerDown };
}
