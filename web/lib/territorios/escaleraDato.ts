// ─────────────────────────────────────────────────────────────────────────────
// La escalera del autocompletado (generalización, fase 3, S7): por qué niveles sube
// `getObservacionesRollup` (`lib/queries.ts`) para dar a una ubicación sin dato propio el de sus
// ubicaciones inferiores. Sale de la BD; aquí no hay ningún nombre de nivel:
//
//   - UNA ESCALERA por ámbito que declara su cartografía (`geo.ambito_cartografia`, la de
//     defecto del ámbito). Sus peldaños son los niveles de esa cartografía con nivel del dato
//     (`geo.nivel_local.nivel_dato`), contiguos desde el primero bajo el ámbito: el peldaño k es
//     la profundidad declarada del ámbito + k en `geo.ubicacion_nivel`, y sus observaciones son
//     las de ese nivel del dato. Hoy, (España, IGN): comunidad, provincia, municipio y sección.
//     Las aristas son las de `geo.ubicacion_nivel` (migración 169), no las claves ajenas de las
//     tablas por nivel (`geo.seccion_censal`… `geo.comunidad_autonoma`, API-81).
//   - EL ÁMBITO MISMO es el peldaño 0. Sus niveles del dato (`propios`) son los de
//     `indicadores.nivel_esquema` que lo nombran (su `entidad_fija_id`, o un código suyo vigente
//     en el esquema del nivel) y que no son el nivel de ningún `geo.nivel_local`: el de las
//     series nacionales de España (ISO-2), no el de los países del mundo (`un_m49`, ISO-3), que
//     es el nivel de otra cartografía, la del esqueleto. Así se llega a la raíz por su entidad, y
//     no por la ausencia de código (`ES` sintético, API-82).
//   - LAS CARTOGRAFÍAS DEL MUNDO (CGAZ, Natural Earth, M49) no tienen escalera: ningún ámbito las
//     declara como suyas, sus divisiones se sirven con el código del mapa pintado (`ADM:`) y los
//     países y subregiones se agregan en el cliente. Darle escalera a otro país es una fila de
//     `geo.ambito_cartografia` y sus `nivel_dato`: la app no cambia.
//
// Es catálogo: se lee una vez y vale `VIGENCIA_ESCALERAS_MS` (la misma vigencia que los metadatos
// del dato). Un fallo de la BD sube a quien llama, que no debe autocompletar sin escalera; y una BD
// que declara niveles del dato sin que salga ninguna escalera también (`EscaleraNoDisponibleError`):
// es configuración rota, no un ámbito sin nada que autocompletar.
// ─────────────────────────────────────────────────────────────────────────────

import { sql } from "../db";

/** La escalera de un ámbito, de su nivel propio (peldaño 0) hacia abajo. */
export interface EscaleraDato {
  /** La entidad del ámbito. */
  ambito: number;
  /** Su cartografía (`geo.cartografia.id`). */
  cartografia: string;
  /** La profundidad declarada del ámbito en esa cartografía. */
  profundidad: number;
  /** Los niveles del dato del ámbito mismo (peldaño 0). */
  propios: readonly string[];
  /** `niveles[k - 1]` = el nivel del dato del peldaño k (k ≥ 1). */
  niveles: readonly string[];
}

/** Dónde está un nivel del dato en una escalera: en el peldaño `k`. */
export interface Peldano {
  escalera: EscaleraDato;
  k: number;
}

/** Cuánto vale lo leído antes de volver a la BD. */
export const VIGENCIA_ESCALERAS_MS = 5 * 60 * 1000;

/**
 * La BD declara niveles del dato (`geo.nivel_local.nivel_dato`) pero ningún ámbito tiene escalera:
 * falta la fila de su cartografía (`geo.ambito_cartografia`, que en una BD levantada desde el
 * baseline pone un script) o sus peldaños. Es configuración rota, no «nada que autocompletar»: sin
 * esto, `completar=1` saldría como un 200 sin reconstruir nada, cacheado un día.
 */
export class EscaleraNoDisponibleError extends Error {
  constructor() {
    super("[escalera] hay niveles del dato en geo.nivel_local, pero ningún ámbito con escalera (geo.ambito_cartografia)");
    this.name = "EscaleraNoDisponibleError";
  }
}

interface FilaEscalera {
  /** ¿Declara la BD algún nivel del dato? Va en todas las filas (y en la única, sin ámbitos). */
  hay_nivel_dato: boolean;
  ambito: number | null;
  cartografia: string;
  profundidad: number | null;
  rel: number[];
  niveles: string[];
  propios: string[];
}

/**
 * Las escaleras desde la BD, sin memoria. Lanza si la BD falla, y `EscaleraNoDisponibleError` si
 * declara niveles del dato y no sale ninguna escalera. Sin niveles del dato (una BD sin
 * `niveles-load`) no hay escaleras ni nada que autocompletar.
 */
export async function leerEscalerasBd(): Promise<EscaleraDato[]> {
  const filas = await sql<FilaEscalera[]>`
    WITH declarado AS (
      SELECT EXISTS (SELECT 1 FROM geo.nivel_local l WHERE l.nivel_dato IS NOT NULL) AS hay
    )
    SELECT d.hay AS hay_nivel_dato, e.*
      FROM declarado d
      LEFT JOIN LATERAL (
        SELECT a.ambito_id AS ambito, a.cartografia_id AS cartografia,
               geo.profundidad_de(a.ambito_id, a.cartografia_id) AS profundidad,
               COALESCE(n.rel, '{}') AS rel, COALESCE(n.niveles, '{}') AS niveles,
               COALESCE(p.propios, '{}') AS propios
          FROM geo.ambito_cartografia a
          LEFT JOIN LATERAL (
            SELECT array_agg(l.profundidad_rel::int ORDER BY l.profundidad_rel) AS rel,
                   array_agg(l.nivel_dato ORDER BY l.profundidad_rel) AS niveles
              FROM geo.nivel_local l
             WHERE l.ambito_id = a.ambito_id AND l.cartografia_id = a.cartografia_id
               AND l.profundidad_rel > 0 AND l.nivel_dato IS NOT NULL) n ON true
          LEFT JOIN LATERAL (
            SELECT array_agg(ne.nivel ORDER BY ne.nivel) AS propios
              FROM indicadores.nivel_esquema ne
             WHERE (ne.entidad_fija_id = a.ambito_id
                    OR EXISTS (SELECT 1 FROM geo.entidad_codigo k
                                WHERE k.entidad_id = a.ambito_id AND k.esquema = ne.esquema
                                  AND k.vigencia @> current_date))
               AND NOT EXISTS (SELECT 1 FROM geo.nivel_local l WHERE l.nivel_dato = ne.nivel)) p ON true
         WHERE a.defecto) e ON true
     ORDER BY e.ambito`;
  const out: EscaleraDato[] = [];
  for (const f of filas) {
    if (f.ambito === null || f.profundidad === null) continue;
    // Peldaños contiguos desde el primero: un hueco corta la escalera (sin nivel del dato no
    // hay observaciones con las que rellenar ese peldaño ni los de debajo).
    const niveles: string[] = [];
    for (let i = 0; i < f.rel.length && f.rel[i] === i + 1; i++) niveles.push(f.niveles[i]);
    if (niveles.length === 0) continue;
    out.push({ ambito: f.ambito, cartografia: f.cartografia, profundidad: f.profundidad, propios: f.propios, niveles });
  }
  if (out.length === 0 && filas.some((f) => f.hay_nivel_dato)) throw new EscaleraNoDisponibleError();
  return out;
}

let leidas: EscaleraDato[] | null = null;
let leidasEn = 0;
let enCurso: Promise<EscaleraDato[]> | null = null;

/** Las escaleras, con memoria (`VIGENCIA_ESCALERAS_MS`). Lanza si la BD falla y no hay nada vigente. */
export function leerEscaleras(): Promise<EscaleraDato[]> {
  if (leidas && Date.now() - leidasEn < VIGENCIA_ESCALERAS_MS) return Promise.resolve(leidas);
  enCurso ??= leerEscalerasBd()
    .then((e) => {
      leidas = e;
      leidasEn = Date.now();
      return e;
    })
    .finally(() => {
      enCurso = null;
    });
  return enCurso;
}

/** Olvida lo leído. Solo para tests. */
export function olvidarEscaleras(): void {
  leidas = null;
  leidasEn = 0;
  enCurso = null;
}

/** Los peldaños de un nivel del dato: dónde está en cada escalera (ninguno = no se autocompleta). */
export function peldanosDe(escaleras: readonly EscaleraDato[], nivel: string): Peldano[] {
  const out: Peldano[] = [];
  for (const escalera of escaleras) {
    if (escalera.propios.includes(nivel)) out.push({ escalera, k: 0 });
    const i = escalera.niveles.indexOf(nivel);
    if (i >= 0) out.push({ escalera, k: i + 1 });
  }
  return out;
}

/** Lo que `unidadDeLaRaiz` necesita saber de un nivel del dato (`indicadores.nivel_esquema`). */
export interface NivelDeclarado {
  esquema: string | null;
  /** De qué nivel es otro nombre (172), o `null`. */
  aliasDe: string | null;
  prioridad: number;
}

/** La raíz de una escalera vista como UNA sola unidad: el nombre de su vista y el nivel de su dato. */
export interface UnidadDeLaRaiz {
  /** Con qué nivel se nombra la vista (la clave de nivel del cliente y del enlace, `n=`). */
  nivel: string;
  /** Con qué nivel del dato se piden sus valores. */
  nivelDato: string;
}

/**
 * LA RAÍZ COMO UNA SOLA UNIDAD (generalización, fase 4, D14): el peldaño 0 de una escalera, de lo que
 * declara la BD y sin nombrar ningún nivel. Su vista se nombra por su nivel PROPIO que no es otro nombre
 * de nada (el primero por prioridad: el nivel raíz del mapa de la escalera); sus valores se piden con
 * el propio del MISMO esquema que sí es otro nombre de un nivel (172: el de las series del país entero,
 * que no es el de los países del mundo) y, si no lo hay, con el mismo. Esta es LA regla que mantiene
 * las dos cifras de un país con escalera propia (su vista, con las series del propio país; el mundo,
 * con las de los países): la quitaría una decisión del dueño de servir al país con una sola fuente en
 * todas las vistas (decisión 1 del § 6 de la revisión de la fase 4, IND-39). `null` sin niveles propios. Pura.
 */
export function unidadDeLaRaiz(
  propios: readonly string[],
  niveles: ReadonlyMap<string, NivelDeclarado>,
): UnidadDeLaRaiz | null {
  const declarados = propios
    .map((nivel) => ({ nivel, d: niveles.get(nivel) }))
    .filter((x): x is { nivel: string; d: NivelDeclarado } => x.d !== undefined)
    .sort((a, b) => a.d.prioridad - b.d.prioridad || (a.nivel < b.nivel ? -1 : a.nivel > b.nivel ? 1 : 0));
  const propio = declarados.find((x) => x.d.aliasDe === null) ?? declarados[0];
  if (!propio) return null;
  const delDato = declarados.find((x) => x !== propio && x.d.aliasDe !== null && x.d.esquema === propio.d.esquema);
  return { nivel: propio.nivel, nivelDato: delDato?.nivel ?? propio.nivel };
}

/** El nivel del dato del peldaño `k` de una escalera (`k ≥ 1`). */
export const nivelDelPeldano = (e: EscaleraDato, k: number): string => e.niveles[k - 1];

/**
 * Los niveles del dato por debajo de unos peldaños, del más cercano al más hondo y sin repetir:
 * de dónde se puede reconstruir el nivel de esos peldaños.
 */
export function nivelesBajo(peldanos: readonly Peldano[]): string[] {
  const out: string[] = [];
  const hondo = Math.max(0, ...peldanos.map((p) => p.escalera.niveles.length - p.k));
  for (let d = 1; d <= hondo; d++) {
    for (const p of peldanos) {
      const nivel = p.escalera.niveles[p.k + d - 1];
      if (nivel !== undefined && !out.includes(nivel)) out.push(nivel);
    }
  }
  return out;
}

/**
 * Las aristas `(hijo, padre)` del peldaño `k` (k ≥ 1) de una escalera: cada unidad de ese peldaño
 * del ámbito, en su cartografía y hoy, con su padre si su padre está en el peldaño de encima (como
 * las claves ajenas de las tablas por nivel a las que sustituye). Es una subconsulta, no un CTE: así
 * el planificador cruza cada fila con `geo.ubicacion_nivel` por sus índices (por entidad o por
 * padre) en vez de recorrer un CTE por cada fila del otro, que con las estimaciones de un CTE (una
 * fila) le costaba segundos.
 *
 * Del ámbito cuelgan las unidades de su primer peldaño que tienen miembros del segundo, como en el
 * `/api/ccaa` de antes (S5; se fue en C5b): una del primero sin ninguno (los «territorios no
 * asociados» del IGN, una comunidad sin provincias) no es una hija que le falte al ámbito, y
 * contarla dejaba «19 de 20» comunidades en un total completo.
 */
export function aristaDe(e: EscaleraDato, k: number) {
  return sql`
    SELECT h.entidad_id AS hijo, h.padre_id AS padre
      FROM geo.ubicacion_nivel h
      JOIN geo.ubicacion_nivel q
        ON q.cartografia_id = h.cartografia_id AND q.entidad_id = h.padre_id
       AND q.profundidad = ${e.profundidad + k - 1}::int AND q.vigencia @> current_date
     WHERE ${unidadDelPeldano(e, k)}`;
}

/**
 * Cuántas aristas del peldaño `k` llegan a `padre`, una unidad del peldaño de encima: sus hijas
 * de `aristaDe`, contadas por el índice de padre.
 */
export function nHijasDe(e: EscaleraDato, k: number, padre: ReturnType<typeof sql>) {
  return sql`(SELECT count(*)::int FROM geo.ubicacion_nivel h
     WHERE h.padre_id = ${padre} AND ${unidadDelPeldano(e, k)})`;
}

/** Que `h` (una fila de `geo.ubicacion_nivel`) sea una unidad del peldaño `k` de la escalera, hoy. */
function unidadDelPeldano(e: EscaleraDato, k: number) {
  // Bajo un país, por su `pais_id` (lo materializa la 169); bajo otra cosa, por el camino.
  const dentro =
    e.profundidad === 0
      ? sql`h.pais_id = ${e.ambito}`
      : sql`h.camino @> ARRAY[${e.ambito}]::bigint[]`;
  const conMiembros =
    k === 1 && e.niveles.length >= 2
      ? sql`AND EXISTS (
          SELECT 1 FROM geo.ubicacion_nivel m
           WHERE m.cartografia_id = ${e.cartografia} AND m.padre_id = h.entidad_id
             AND m.vigencia @> current_date)`
      : sql``;
  return sql`h.cartografia_id = ${e.cartografia} AND h.profundidad = ${e.profundidad + k}::int
       AND h.vigencia @> current_date AND ${dentro} ${conMiembros}`;
}
