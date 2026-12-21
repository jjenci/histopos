/* eslint-disable @typescript-eslint/ban-ts-comment -- copia tal cual del código de hoy, sin tipos de su época: ver la línea siguiente */
// @ts-nocheck -- copia TAL CUAL del reductor de hoy (`origin/main` 2c452a46, antes de D8) para la prueba diferencial del tiempo único (`lib/__tests__/tiempoDiferencial.test.ts`); solo cambian las rutas de importación. No se edita.
import type { StateCreator } from "zustand";
import type { AppState, EleccionSlice } from "@/lib/store/types";
import { sanearTier, sanearVuelta } from "@/lib/core/eleccion";
import { esEleccionExtranjera, vistaParaEleccion } from "../nivelesHoy/eleccion";
import type { Comparison } from "./compareHoy";
import type { Eleccion } from "@/lib/types";
import { dominioDeMedida } from "@/lib/core/dominioActivo";
import { manifiestoElectoral } from "@/lib/dominios/electoral/manifiesto";
import { MEDIDA_RESULTADO } from "@/lib/dominios/electoral/resultado";
import { alCambiarDeNivel } from "./viewSlice";

/**
 * Los códigos del país de una elección de fuera: su ISO-3 primero (el que leen el topo y quien lo
 * muestra), su ISO-2 y su clave (`id:N`), con la que lo nombran el mapa y el grafo (fase 3, C3).
 */
export function codigosPaisEleccion(e: Eleccion | null | undefined): string[] | null {
  if (!esEleccionExtranjera(e)) return null;
  const cods = [e!.pais_iso3, e!.pais, e!.pais_clave].filter((c): c is string => !!c);
  return cods.length > 0 ? cods : null;
}

const mismosCodigos = (a: string[] | null, b: string[] | null) =>
  a === b || (!!a && !!b && a.length === b.length && a.every((c, i) => c === b[i]));

/**
 * La comparación tras cambiar de JURISDICCIÓN: una B de otra elección o de otro ámbito
 * era de otro país, y compararía dos mapas que no casan. Las de periodo o fuente (de un
 * indicador) no se ven en el electoral y se dejan a `comparacionTrasCambiarDato`.
 */
function comparacionTrasCambiarJurisdiccion(cmp: Comparison | null, cambia: boolean): Comparison | null {
  if (!cmp || !cambia) return cmp;
  if ("eleccionId" in cmp.b || "ambito" in cmp.b || "versionId" in cmp.b) return null;
  return cmp;
}

export const createEleccionSlice: StateCreator<AppState, [], [], EleccionSlice> = (set, get) => ({
  vuelta: 1,
  tier: 1,
  paisEleccion: null,
  eleccionActiva: null,
  setVuelta: (v) => set({ vuelta: sanearVuelta(v) }),
  setTier: (t) => set({ tier: sanearTier(t) }),
  elegirEleccion: (e) => {
    // El país de antes dice si se cambia de jurisdicción (`null` = España).
    const paisAntes = get().paisEleccion ?? null;
    // Elegir una elección es mirarla: sin dato o con un indicador, el mapa pasa al resultado
    // electoral. Una medida electoral (el % de un partido) se queda y pasa a leer esta.
    const metrica = get().dato?.metrica ?? null;
    if (get().setDato && (metrica === null || dominioDeMedida(metrica) !== manifiestoElectoral.id)) {
      get().setDato({ metrica: MEDIDA_RESULTADO });
    }
    get().setEleccionId(e.id);
    const s = get();
    const patch = vistaParaEleccion(
      { nivel: s.nivel, drillPath: s.drillPath, vuelta: s.vuelta ?? 1, tier: s.tier ?? 1 },
      e,
      { forzar: true },
    );
    const pais = codigosPaisEleccion(e);
    const cambiaJurisdiccion = !mismosCodigos(paisAntes, pais);
    set({
      ...(patch ?? {}),
      ...(patch?.nivel && patch.nivel !== s.nivel ? alCambiarDeNivel(s, patch.nivel) : {}),
      paisEleccion: pais,
      eleccionActiva: e,
      comparacion: comparacionTrasCambiarJurisdiccion(s.comparacion, cambiaJurisdiccion),
      // Se ha elegido ESTA elección: la línea temporal no la cambia por la del año que miraba.
      anioPendiente: null,
    });
  },
  sincronizarEleccion: (e) => {
    const s = get();
    const pais = codigosPaisEleccion(e);
    const patch = e
      ? vistaParaEleccion({ nivel: s.nivel, drillPath: s.drillPath, vuelta: s.vuelta ?? 1, tier: s.tier ?? 1 }, e)
      : null;
    const mismoPais = mismosCodigos(pais, s.paisEleccion ?? null);
    const mismaFila = (s.eleccionActiva ?? null) === e;
    if (!patch && mismoPais && mismaFila) return;
    set({
      ...(patch ?? {}),
      ...(patch?.nivel && patch.nivel !== s.nivel ? alCambiarDeNivel(s, patch.nivel) : {}),
      ...(mismoPais ? {} : { paisEleccion: pais }),
      ...(mismaFila ? {} : { eleccionActiva: e }),
    });
  },
});
