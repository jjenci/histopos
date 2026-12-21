// Copia TAL CUAL de la regla de HOY (`lib/core/eleccion.ts` y `lib/store/eleccionSlice.ts` en `e9afa65e`,
// antes de P9b): la vista que corresponde a una elección, escrita por jurisdicción (ELL-37) con la
// escalera española copiada (NIV-37). La usan la prueba de «antes = después» de los niveles
// (`lib/dominios/electoral/__tests__/nivelesComoHoy.test.ts`) y la copia del reductor de hoy de la prueba
// diferencial del tiempo (`../tiempoHoy/eleccionSlice.ts`). No se edita.
import type { DrillStep, Nivel } from "@/lib/store/types";
import type { Eleccion } from "@/lib/types";
import { ambitoDeEleccion, esEleccionExtranjera, tiersDe, vueltasDe, type VistaEleccion } from "@/lib/core/eleccion";

export { esEleccionExtranjera };

const NIVEL_CIRCUNSCRIPCION = "circunscripcion" satisfies Nivel;

/** Los niveles de la escalera española: con una elección de fuera no pintan nada. */
const ESCALERA_ESPANOLA: ReadonlySet<string> = new Set(["nacion", "ccaa", "provincia", "municipio", "seccion"]);

const mismoCamino = (a: DrillStep[], b: DrillStep[]) =>
  a.length === b.length && a.every((d, i) => d.nivel === b[i]!.nivel && d.codigo === b[i]!.codigo);

export function vistaParaEleccion(
  v: VistaEleccion,
  e: Eleccion | null | undefined,
  opts: { forzar?: boolean } = {},
): Partial<VistaEleccion> | null {
  if (!e) return null;
  const patch: Partial<VistaEleccion> = {};
  if (esEleccionExtranjera(e)) {
    const ambito = ambitoDeEleccion(e);
    const fuera = ESCALERA_ESPANOLA.has(v.nivel) || (v.nivel === NIVEL_CIRCUNSCRIPCION && !mismoCamino(v.drillPath, ambito));
    if ((opts.forzar && (v.nivel !== NIVEL_CIRCUNSCRIPCION || !mismoCamino(v.drillPath, ambito))) || fuera) {
      patch.nivel = NIVEL_CIRCUNSCRIPCION;
      patch.drillPath = ambito;
    }
    const vueltas = vueltasDe(e);
    const tiers = tiersDe(e);
    if (!vueltas.includes(v.vuelta)) patch.vuelta = vueltas[0]!;
    if (!tiers.includes(v.tier)) patch.tier = tiers[0]!;
  } else {
    if (v.nivel === NIVEL_CIRCUNSCRIPCION) {
      patch.nivel = "provincia";
      patch.drillPath = [];
    }
    if (v.vuelta !== 1) patch.vuelta = 1;
    if (v.tier !== 1) patch.tier = 1;
  }
  return Object.keys(patch).length > 0 ? patch : null;
}

/** `codigosPaisEleccion` de hoy (`lib/store/eleccionSlice.ts`). */
export function codigosPaisEleccion(e: Eleccion | null | undefined): string[] | null {
  if (!esEleccionExtranjera(e)) return null;
  const cods = [e!.pais_iso3, e!.pais, e!.pais_clave].filter((c): c is string => !!c);
  return cods.length > 0 ? cods : null;
}
