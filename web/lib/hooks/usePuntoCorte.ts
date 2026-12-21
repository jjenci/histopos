"use client";

/**
 * Los puntos de corte del responsive (diseño §8) vistos desde JavaScript, para lo que el CSS
 * no puede decidir solo: abrir una sección del rail por debajo de `lg` pliega el panel, el
 * sidebar no se monta por debajo de `md`, y el ⋯ de la cabecera recoge en móvil los
 * controles que no caben en su fila.
 *
 * Son las mismas cifras que `sm:`, `md:` y `lg:` de Tailwind v4 (40, 48 y 64 rem), escritas
 * con `min-width` para que «desde» sea exactamente lo que activa la variante del CSS.
 *
 * Lo que se ve al cargar lo sigue decidiendo el CSS: el servidor no sabe el ancho, y lo que
 * dependiera de este hook en el primer pintado saldría con el del escritorio y saltaría al
 * hidratar. Por eso aquí solo se decide lo que no se ve hasta que alguien actúa (un clic, un
 * menú que se abre) o lo que el CSS ya oculta mientras tanto.
 */

import { useSyncExternalStore } from "react";

export const PUNTOS_CORTE = {
  sm: "(min-width: 40rem)",
  md: "(min-width: 48rem)",
  lg: "(min-width: 64rem)",
} as const;

export type PuntoCorte = keyof typeof PUNTOS_CORTE;

const conMatchMedia = () => typeof window !== "undefined" && typeof window.matchMedia === "function";

/**
 * ¿La ventana llega a `punto`? Sin `matchMedia` (el servidor, jsdom) se toma el escritorio:
 * es el caso por defecto de la app y el que dan por hecho las pruebas que no simulan ancho.
 */
export function desde(punto: PuntoCorte): boolean {
  return conMatchMedia() ? window.matchMedia(PUNTOS_CORTE[punto]).matches : true;
}

/** `desde` como estado de React: vuelve a pintar al cruzar el punto (girar el móvil, redimensionar). */
export function useDesde(punto: PuntoCorte): boolean {
  return useSyncExternalStore(
    (avisar) => {
      if (!conMatchMedia()) return () => {};
      const consulta = window.matchMedia(PUNTOS_CORTE[punto]);
      consulta.addEventListener("change", avisar);
      return () => consulta.removeEventListener("change", avisar);
    },
    () => desde(punto),
    () => true,
  );
}

/**
 * ¿El dispositivo tiene hover de verdad (`(hover: hover)`: ratón, trackpad)? En táctil no lo
 * hay, y lo que vive del hover —la ficha al pasar el cursor— no debe abrirse con un toque,
 * que en los navegadores llega disfrazado de `mousemove`. Snapshot del servidor: sí (el caso
 * de escritorio, como `useDesde`); sin `matchMedia` (jsdom), también.
 */
export function useHoverDisponible(): boolean {
  return useSyncExternalStore(
    (avisar) => {
      if (!conMatchMedia()) return () => {};
      const consulta = window.matchMedia(CONSULTA_HOVER);
      consulta.addEventListener("change", avisar);
      return () => consulta.removeEventListener("change", avisar);
    },
    () => (conMatchMedia() ? window.matchMedia(CONSULTA_HOVER).matches : true),
    () => true,
  );
}

const CONSULTA_HOVER = "(hover: hover)";
