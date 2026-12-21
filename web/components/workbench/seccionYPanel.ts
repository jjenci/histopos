import { useAppStore } from "@/lib/store";
import { desde } from "@/lib/hooks/usePuntoCorte";
import type { WbSeccion, WbVista } from "@/lib/store/types";

/**
 * Abrir una sección del rail por debajo de `lg` PLIEGA el panel de datos (diseño §8, tablet).
 * Ahí el panel va apilado bajo el mapa, y con el rail y una sección de 340 px al lado el mapa
 * se quedaría en una franja: la sección empuja el lienzo y el lienzo se queda en «solo mapa».
 * Al cerrar la sección vuelve la vista que había, salvo que el usuario la haya cambiado
 * entretanto (entonces manda lo que eligió).
 *
 * Es una consecuencia del GESTO de abrir, no un estado derivado del ancho: así el selector de
 * vista de la cabecera dice siempre la verdad, y pedir el panel con la sección abierta («ver
 * ficha», «Mapa y datos») lo enseña sin más. En `lg` y por encima no se pliega nada: caben
 * rail, sección, mapa y panel.
 *
 * Lo pasan por aquí el rail y su ⟨, y el «sin escenario» de la cabecera, que abre Escenarios.
 */

/** La vista que tenía el lienzo cuando abrir una sección plegó el panel; `null` si no lo plegó. */
let vistaAntesDePlegar: WbVista | null = null;

/** Abre la sección `id`, o cierra la abierta con `null`, plegando o devolviendo el panel. */
export function abrirSeccion(id: WbSeccion | null): void {
  const st = useAppStore.getState();
  if (id !== null) {
    if (id !== st.wbSeccion && !desde("lg") && st.wbVista !== "mapa") {
      vistaAntesDePlegar = st.wbVista;
      st.setWbVista("mapa");
    }
  } else if (vistaAntesDePlegar !== null) {
    if (st.wbVista === "mapa") st.setWbVista(vistaAntesDePlegar);
    vistaAntesDePlegar = null;
  }
  st.setWbSeccion(id);
}

/** Lo que hace un botón del rail: abre su sección, o la cierra si ya era la abierta. */
export function alternarSeccion(id: WbSeccion): void {
  abrirSeccion(useAppStore.getState().wbSeccion === id ? null : id);
}
