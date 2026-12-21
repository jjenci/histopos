/**
 * LAS ELECCIONES COMO PERIODOS del proveedor electoral de `/api/datos` (fase 5, P2). Puro: recibe las
 * elecciones ya leídas (`sql.ts`) y la expresión pedida, y dice qué tiene cada medida.
 *
 *   · Un PERIODO es la fecha de una elección (`AAAA-MM-DD`, frecuencia diaria): «la elección vista» la
 *     elige el núcleo con sus reglas (`t=` y `regla=vigente`), como el año de cualquier serie.
 *   · La JURISDICCIÓN, la VUELTA y el TIER son ejes de la expresión pedida. Sin jurisdicción, valen
 *     las de todas; pero una fecha con elecciones de dos jurisdicciones (Congreso y Senado el mismo día)
 *     solo se sirve con la jurisdicción fijada: sin ella serían dos cifras en la misma celda.
 *   · Una EDICIÓN es la fuente de las elecciones (`eleccion.source_id`, con su licencia de
 *     `raw.raw_sources`; el 451 lo decide el núcleo). Sin fuente, la elección es su propia edición, con
 *     la licencia sin clasificar.
 *   · Los NIVELES de cada elección, los de `v_eleccion_niveles` en su tier; los de las medidas que
 *     solo existen por circunscripción (escaños), solo los de sus circunscripciones.
 */
import { FLAGS_DESCONOCIDOS, type FlagsLicencia } from "@/lib/core/licencias";
import type { Disponible, EdicionDisponible, PeriodoDisponible } from "@/lib/datos/proveedores";
import { CARTOGRAFIA_ELECTORAL } from "../cartografia";
import type { EleccionBd } from "./sql";

/**
 * Los ejes del dominio (los de la 180, `indicadores.dimension` con `dominio`): qué argumento de las
 * funciones de la BD es cada uno. Sus VALORES son dato (jurisdicciones, partidos, candidaturas).
 */
export const EJE = {
  jurisdiccion: "jurisdiccion",
  vuelta: "vuelta",
  tier: "tier",
  partido: "partido",
  candidatura: "candidatura",
} as const;

/** La expresión electoral de una medida pedida: sus ejes fijados, ya leídos. */
export interface ExpresionElectoral {
  jurisdiccion: string | null;
  vuelta: number;
  tier: number;
  partido: number | null;
  candidatura: number | null;
}

/** La edición de una elección: su fuente o, sin ella, la propia elección. */
export const edicionDe = (e: Pick<EleccionBd, "id" | "sourceId">): string => e.sourceId ?? e.id;

/** La licencia de una elección (la de su fuente). */
export function flagsDe(e: EleccionBd): FlagsLicencia {
  if (!e.sourceId) return FLAGS_DESCONOCIDOS;
  return { redistribuible: e.redistribuible, derivable: e.derivable, comercial: e.comercial, copyleft: e.copyleft, clasificacion: e.clasificacion };
}

/**
 * La atribución de lo que sirve una elección (`SerieServida.atribucion`): la fuente no guarda un texto
 * propio (lo electoral no tiene `fuente_serie`), así que se compone de quien la publica y el nombre del
 * dataset, como la componía `/api/procedencia?kind=electoral` (`getFuenteEleccion`) y el pipeline de
 * ingesta. `null` sin fuente o sin ninguno de los dos.
 */
export function atribucionDe(e: Pick<EleccionBd, "sourceId" | "fuenteProveedor" | "fuenteNombre">): string | null {
  if (!e.sourceId) return null;
  return [e.fuenteProveedor, e.fuenteNombre].filter(Boolean).join(" · ") || null;
}

/**
 * EL NIVEL DE LAS CIRCUNSCRIPCIONES de cualquier elección (fase 5, P9): el de la cartografía del módulo
 * (`../cartografia.ts`), sea cual sea el nivel del árbol de su esquema (la provincia en el Congreso, el
 * Wahlkreis sin nivel propio en el Bundestag). Sus unidades no las da la cartografía del ámbito sino el
 * proveedor (`entidadesFueraDeCartografia`): las de la elección en su tier.
 */
export const NIVEL_CIRCUNSCRIPCIONES = CARTOGRAFIA_ELECTORAL.nivel;

/**
 * Los niveles con dato de una elección en un tier (solo los de sus circunscripciones, si se pide); y, si
 * tiene circunscripciones en ese tier, el de las circunscripciones (`NIVEL_CIRCUNSCRIPCIONES`).
 */
export function nivelesDe(e: EleccionBd, tier: number, soloCircunscripcion: boolean): string[] {
  const del = e.niveles.filter((n) => n.tier === tier && (!soloCircunscripcion || n.esCircunscripcion));
  const out = del.map((n) => n.nivel);
  if (del.some((n) => n.esCircunscripcion) && !out.includes(NIVEL_CIRCUNSCRIPCIONES)) out.push(NIVEL_CIRCUNSCRIPCIONES);
  return out;
}

/**
 * Las elecciones que sirven una expresión: de su jurisdicción (o de todas), con esa vuelta y con dato
 * en su tier; sin jurisdicción fijada, fuera las fechas que comparten varias jurisdicciones.
 */
export function eleccionesDe(elecciones: readonly EleccionBd[], x: ExpresionElectoral): EleccionBd[] {
  const validas = elecciones.filter((e) =>
    (x.jurisdiccion === null || e.jurisdiccion === x.jurisdiccion)
    && e.vueltas >= x.vuelta
    && e.niveles.some((n) => n.tier === x.tier));
  if (x.jurisdiccion !== null) return validas;
  const jurisPorFecha = new Map<string, Set<string>>();
  for (const e of validas) jurisPorFecha.set(e.fecha, (jurisPorFecha.get(e.fecha) ?? new Set()).add(e.jurisdiccion));
  return validas.filter((e) => jurisPorFecha.get(e.fecha)!.size === 1);
}

/**
 * Lo que tiene una medida en unos niveles: una edición por fuente (en el orden de su primera elección),
 * cada una con un periodo por elección y nivel. `valoresPorCelda`, con desglose: como mucho, los
 * partidos (o candidaturas) de una circunscripción de esas elecciones.
 */
export function disponibleDe(
  elecciones: readonly EleccionBd[],
  x: ExpresionElectoral,
  niveles: readonly string[],
  o: { soloCircunscripcion: boolean; desglose: readonly string[] },
): Disponible {
  const porEdicion = new Map<string, { primera: EleccionBd; periodos: PeriodoDisponible[] }>();
  let valores = 1;
  for (const e of eleccionesDe(elecciones, x)) {
    const suyos = nivelesDe(e, x.tier, o.soloCircunscripcion).filter((n) => niveles.includes(n));
    if (suyos.length === 0) continue;
    const k = edicionDe(e);
    const ed = porEdicion.get(k) ?? { primera: e, periodos: [] };
    for (const nivel of suyos) ed.periodos.push({ nivel, periodo: e.fecha, fecha: e.fecha });
    porEdicion.set(k, ed);
    const n = o.desglose.includes(EJE.candidatura) ? e.maxCandidaturas : o.desglose.includes(EJE.partido) ? e.maxPartidos : 1;
    valores = Math.max(valores, n);
  }
  const ediciones: EdicionDisponible[] = [...porEdicion.entries()].map(([sourceId, { primera, periodos }]) => ({
    sourceId,
    dataset: sourceId,
    nombre: primera.sourceId ? primera.fuenteNombre : null,
    flags: flagsDe(primera),
    atribucion: atribucionDe(primera),
    periodos,
  }));
  return { frecuencia: "diaria", ediciones, ...(o.desglose.length > 0 ? { valoresPorCelda: valores } : {}) };
}

/** Las elecciones de un periodo en una edición (una, salvo datos repetidos). */
export function eleccionesDelPeriodo(
  elecciones: readonly EleccionBd[],
  x: ExpresionElectoral,
  sourceId: string,
  periodo: string,
): EleccionBd[] {
  return eleccionesDe(elecciones, x).filter((e) => edicionDe(e) === sourceId && e.fecha === periodo);
}
