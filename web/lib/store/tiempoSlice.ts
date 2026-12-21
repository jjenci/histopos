// El slice del TIEMPO DE LA VISTA (generalización, fase 4, D8): su estado y su único escritor,
// `setTiempo`. Qué es cada campo y por qué, en `lib/store/tiempo.ts` (lo puro) y en `types.ts`
// (`TiempoSlice`).

import type { StateCreator } from "zustand";
import type { AppState, CambioTiempo, TiempoSlice } from "./types";
import { TIEMPO_ULTIMO } from "@/lib/core/tiempo";
import { aplicarAnio } from "@/lib/core/ejeTiempo";
import { asOfDeAnio } from "@/lib/core/asOf";
import { metricaCoropleta } from "@/lib/core/datoActivo";
import { contextoTrasCambiarDeEleccion } from "./viewSlice";
import { alCambiarEleccionPorDefecto, cursorEnAnio, eleccionPorDefecto, sanearAsOf } from "./tiempo";

export const createTiempoSlice: StateCreator<AppState, [], [], TiempoSlice> = (set, get) => {
  /**
   * La elección de partida: la por defecto, que se resuelve por regla con el catálogo (fase 5, P8a1).
   * El store se crea antes de tenerlo: hasta entonces la caché queda sin resolver (`""`) y se rellena
   * al llegar, si nadie la ha fijado antes. El lienzo no arranca sin el catálogo (`EsperarCartografias`),
   * así que la URL y la vista ya la encuentran resuelta; sin catálogo, lo hace la lista de elecciones.
   */
  const inicial = eleccionPorDefecto();
  if (inicial === "") {
    const dejar = alCambiarEleccionPorDefecto(() => {
      const id = eleccionPorDefecto();
      if (id === "") return;
      dejar();
      if (get().eleccionId === "") set({ eleccionId: id });
    });
  }
  /**
   * Cambia de elección con todo lo que eso arrastra (la antigua `setEleccionId`): la elección, el
   * cursor, que se recoloca en ella (sin año propio: lo deriva la elección; quien llega DESDE la
   * cinta lo vuelve a fijar justo después, así que un cursor con año significa siempre «el usuario
   * lo dejó ahí»), y lo que era de la elección que se deja (`contextoTrasCambiarDeEleccion`).
   */
  const cambiarEleccion = (id: string) =>
    set((s) => ({ eleccionId: id, ...cursorEnAnio(null), ...contextoTrasCambiarDeEleccion(s, id) }));

  return {
    tiempo: TIEMPO_ULTIMO,
    eleccionId: inicial,
    // Año del mapa: `null` = hoy. Solo lo mira la fuente histórica; con CGAZ o Natural
    // Earth no cambia nada, y por eso puede sobrevivir a un cambio de cartografía.
    asOf: null,
    anioEje: null,
    anioVisto: null,
    anioPendiente: null,

    setTiempo: (c: CambioTiempo) => {
      switch (c.tipo) {
        case "cinta": {
          // Lleva el cursor a un año: lo que cambia lo dice `aplicarAnio` con el contexto del eje.
          const cambio = aplicarAnio(c.anio, c.ctx);
          if (cambio.asOf !== undefined) set({ asOf: sanearAsOf(cambio.asOf) });
          // Sin coropleta (sin dato, o el resultado) no hay periodo que escribir: acabaría en la URL.
          if (cambio.periodo !== undefined && metricaCoropleta(get().dato.metrica) !== null) {
            get().setDato({ periodo: cambio.periodo });
          }
          if (cambio.eleccionId !== undefined) cambiarEleccion(cambio.eleccionId);
          // El último: cambiar de elección suelta el cursor.
          set(cursorEnAnio(cambio.anioEje));
          return;
        }
        case "eleccion": {
          // Una elección concreta. Desde la cinta (un año puede tener dos) lleva su año: el mapa con
          // año se pone en él y el cursor se queda ahí. Desde fuera de la cinta (el selector de la
          // ficha, un punto de una Serie), el cursor lo deriva la elección.
          if (c.anio !== undefined && c.mapaConTiempo) set({ asOf: sanearAsOf(asOfDeAnio(c.anio)) });
          cambiarEleccion(c.id);
          if (c.anio !== undefined) set(cursorEnAnio(c.anio));
          return;
        }
        case "hermana": {
          // Otra jurisdicción del mismo país: es cambiar de elección de verdad (`elegirEleccion`:
          // la vista pasa a sus circunscripciones o vuelve a las provincias), y la cinta pasa a ser
          // la de su jurisdicción, en su año.
          if (c.mapaConTiempo) set({ asOf: sanearAsOf(asOfDeAnio(c.anio)) });
          get().elegirEleccion(c.eleccion);
          set(cursorEnAnio(c.anio));
          return;
        }
        case "elegida":
          // La parte del tiempo de `elegirEleccion`: la elección y, como se ha elegido ESTA, la línea
          // temporal no la cambia después por la del año que se miraba.
          cambiarEleccion(c.id);
          set({ anioPendiente: null });
          return;
        case "periodo":
          // El periodo del dato, elegido a mano (Gestor, ficha «Tiempo», un punto de una Serie).
          get().setDato({ periodo: c.periodo });
          return;
        case "visto":
          // Igualdad antes de escribir: zustand avisa a todos los suscriptores en cada `set`.
          if (get().anioVisto !== c.anio) set({ anioVisto: c.anio });
          return;
        case "pendienteResuelto":
          set({ anioPendiente: null });
          return;
      }
    },
  };
};
