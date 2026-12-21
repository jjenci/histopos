import type { StateCreator } from "zustand";
import type { AppState, EleccionSlice } from "./types";
import {
  jurisdiccionDe,
  sanearTier,
  sanearVuelta,
  vistaParaEleccion,
} from "@/lib/core/eleccion";
import type { Comparison } from "@/lib/core/compare";
import type { Eleccion } from "@/lib/types";
import { dominioDeMedida } from "@/lib/core/dominioActivo";
import { manifiestoElectoral } from "@/lib/dominios/electoral/manifiesto";
import { comoSeMiraEleccion, nivelesDeEleccion } from "@/lib/dominios/electoral/catalogo";
import {
  conCoordenadas,
  MEDIDA_RESULTADO,
  medidaResultado,
  parcheResultado,
  tierDeResultado,
  vueltaDeResultado,
} from "@/lib/dominios/electoral/resultado";
import { alCambiarDeNivel } from "./viewSlice";

/**
 * Los códigos del país de una elección que se mira en su cartografía (la de sus circunscripciones,
 * dentro de su país: lo declara su catálogo, `comoSeMiraEleccion`): su ISO-3 primero (el que leen el topo
 * y quien lo muestra), su ISO-2 y su clave (`id:N`), con la que lo nombran el mapa y el grafo (fase 3,
 * C3). De ellos cuelga el nivel de sus circunscripciones en la jerarquía (el menú de niveles).
 */
export function codigosPaisEleccion(e: Eleccion | null | undefined): string[] | null {
  if (!e || !comoSeMiraEleccion(e.id)?.enSuCartografia) return null;
  const cods = [e.pais_iso3, e.pais, e.pais_clave].filter((c): c is string => !!c);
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

/**
 * El parche que lleva la vista a una elección (`vistaParaEleccion`), con su vuelta y su tier escritos en
 * la medida del resultado (y sus derivados), nunca sueltos.
 */
function conResultado(s: AppState, patch: ReturnType<typeof vistaParaEleccion>) {
  if (!patch) return null;
  const { vuelta, tier, ...resto } = patch;
  if (vuelta === undefined && tier === undefined) return resto;
  return { ...resto, ...parcheResultado(conCoordenadas(s.resultado ?? MEDIDA_RESULTADO, { vuelta, tier })) };
}

export const createEleccionSlice: StateCreator<AppState, [], [], EleccionSlice> = (set, get) => ({
  // El resultado de hoy: la elección que se ve, 1.ª vuelta, tier 1 (y sus derivados).
  ...parcheResultado(MEDIDA_RESULTADO),
  paisEleccion: null,
  eleccionActiva: null,
  setVuelta: (v) =>
    set((s) => parcheResultado(conCoordenadas(s.resultado ?? MEDIDA_RESULTADO, { vuelta: sanearVuelta(v) }))),
  setTier: (t) =>
    set((s) => parcheResultado(conCoordenadas(s.resultado ?? MEDIDA_RESULTADO, { tier: sanearTier(t) }))),
  elegirEleccion: (e) => {
    // El país de antes dice si se cambia de jurisdicción (`null` = España).
    const paisAntes = get().paisEleccion ?? null;
    // Elegir una elección es mirarla: sin dato o con un indicador, el mapa pasa al resultado
    // electoral. Una medida electoral (el % de un partido) se queda y pasa a leer esta.
    const metrica = get().dato?.metrica ?? null;
    if (get().setDato && (metrica === null || dominioDeMedida(metrica) !== manifiestoElectoral.id)) {
      get().setDato({ metrica: MEDIDA_RESULTADO });
    }
    // La elección y el tiempo los pone el slice del tiempo, su único escritor.
    get().setTiempo({ tipo: "elegida", id: e.id });
    const antes = get();
    // Una jurisdicción que la medida dijera y no sea la de la elegida deja de valer: sin ella, la medida
    // es la de la elegida (en este build nada la escribe; puede venir de lo guardado).
    const jur = antes.resultado?.jurisdiccion;
    if (jur && jur !== jurisdiccionDe(e)) {
      set(parcheResultado(medidaResultado({ vuelta: vueltaDeResultado(antes.resultado), tier: tierDeResultado(antes.resultado) })));
    }
    const s = get();
    const patch = conResultado(
      s,
      vistaParaEleccion(
        { nivel: s.nivel, drillPath: s.drillPath, vuelta: vueltaDeResultado(s.resultado), tier: tierDeResultado(s.resultado) },
        e,
        nivelesDeEleccion(e.id, s.hierarchy),
        { forzar: true },
      ),
    );
    const pais = codigosPaisEleccion(e);
    const cambiaJurisdiccion = !mismosCodigos(paisAntes, pais);
    set({
      ...(patch ?? {}),
      ...(patch?.nivel && patch.nivel !== s.nivel ? alCambiarDeNivel(s, patch.nivel) : {}),
      paisEleccion: pais,
      eleccionActiva: e,
      comparacion: comparacionTrasCambiarJurisdiccion(s.comparacion, cambiaJurisdiccion),
    });
  },
  sincronizarEleccion: (e) => {
    const s = get();
    const pais = codigosPaisEleccion(e);
    const patch = e
      ? conResultado(
          s,
          vistaParaEleccion(
            { nivel: s.nivel, drillPath: s.drillPath, vuelta: vueltaDeResultado(s.resultado), tier: tierDeResultado(s.resultado) },
            e,
            nivelesDeEleccion(e.id, s.hierarchy),
          ),
        )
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
