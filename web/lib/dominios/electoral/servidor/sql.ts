/**
 * LO QUE LEE DE LA BD EL PROVEEDOR ELECTORAL de `/api/datos` (fase 5, P2): el catálogo de sus medidas
 * (migración 180), las elecciones con sus niveles, su fuente y su licencia (179, `v_eleccion_niveles`) y
 * las cifras en lote (179: `resultado_de` y `participacion_de`, una llamada por elección y nivel con la
 * lista de entidades como parámetro; la 178: la magnitud de cada circunscripción).
 *
 * Nada de ids de jurisdicción, siglas, países ni niveles: todo eso es dato. Las columnas que se leen sí
 * son de aquí (las tablas del módulo). Solo lo importan el proveedor (`proveedor.ts`) y los colores de
 * partido (`colores.ts`): arrastra SQL.
 */
import { sql } from "@/lib/db";
import type { ClasificacionLicencia } from "@/lib/core/licencias";
import type { ModoAgregacion } from "@/lib/core/metaDato";

type Textos = Record<string, string>;

// ─── El catálogo ─────────────────────────────────────────────────────────────

/** Una regla de agregación del catálogo, tal como la guarda la BD. */
export interface ReglaBd {
  agregacion: ModoAgregacion;
  peso_indicador: string | null;
  peso_dimensiones: Textos | null;
  peso_hereda: string[] | null;
}

/** Una medida de un dominio en `indicadores.indicador` (180). */
export interface MedidaBd extends ReglaBd {
  codigo: string;
  unidad: string | null;
  ejes: string[] | null;
}

/** Una regla por expresión (`regla_agregacion_expresion`), en su orden. */
export interface ReglaExpresionBd extends ReglaBd {
  indicador: string;
  cuando: Textos;
}

export interface CatalogoBd {
  medidas: MedidaBd[];
  reglas: ReglaExpresionBd[];
  /** Los ejes abiertos del dominio (`dimension.abierta`): los que se abren con `desglose`. */
  abiertos: string[];
}

/**
 * Las medidas, sus reglas por expresión y los ejes abiertos de un dominio. Con `to_jsonb(…) ->> …`, para
 * que valga antes de la 180 (sin las columnas: nada, y el proveedor no reclama ninguna medida).
 */
export async function leerCatalogo(dominio: string): Promise<CatalogoBd> {
  const [medidas, reglas, abiertos] = await Promise.all([
    sql<MedidaBd[]>`
      SELECT i.codigo, i.unidad_defecto AS unidad, i.agregacion, i.peso_indicador,
             i.peso_dimensiones, i.peso_hereda,
             (SELECT array_agg(e ORDER BY o) FROM jsonb_array_elements_text(to_jsonb(i) -> 'ejes') WITH ORDINALITY x(e, o)) AS ejes
        FROM indicadores.indicador i
       WHERE to_jsonb(i) ->> 'dominio' = ${dominio}
       ORDER BY i.codigo`,
    sql<ReglaExpresionBd[]>`
      SELECT r.indicador, r.cuando, r.agregacion, r.peso_indicador, r.peso_dimensiones, r.peso_hereda
        FROM indicadores.regla_agregacion_expresion r
        JOIN indicadores.indicador i ON i.codigo = r.indicador
       WHERE to_jsonb(i) ->> 'dominio' = ${dominio}
       ORDER BY r.indicador, r.orden`,
    sql<{ clave: string }[]>`
      SELECT d.clave FROM indicadores.dimension d
       WHERE to_jsonb(d) ->> 'dominio' = ${dominio} AND (to_jsonb(d) ->> 'abierta')::boolean
       ORDER BY d.clave`,
  ]);
  return { medidas: [...medidas], reglas: [...reglas], abiertos: abiertos.map((a) => a.clave) };
}

// ─── Las elecciones ──────────────────────────────────────────────────────────

/** Un nivel con resultado de una elección en un tier (`v_eleccion_niveles`). */
export interface NivelEleccionBd {
  nivel: string;
  tier: number;
  /** ¿Es el nivel de sus circunscripciones (donde hay escaños)? */
  esCircunscripcion: boolean;
}

/** Una elección: su fecha, su jurisdicción, sus vueltas, su fuente con su licencia y sus niveles. */
export interface EleccionBd {
  id: string;
  fecha: string;
  jurisdiccion: string;
  vueltas: number;
  sourceId: string | null;
  fuenteNombre: string | null;
  /** Quien publica la fuente (`raw_sources.provider`): con su nombre, la atribución de lo servido. */
  fuenteProveedor: string | null;
  redistribuible: boolean | null;
  derivable: boolean | null;
  comercial: boolean | null;
  copyleft: boolean | null;
  clasificacion: ClasificacionLicencia | null;
  niveles: NivelEleccionBd[];
  /** Como mucho, cuántos partidos (y candidaturas) tiene una de sus circunscripciones (para el tope). */
  maxPartidos: number;
  maxCandidaturas: number;
}

/**
 * Todas las elecciones (sin las borradas), por fecha y id. La vista de niveles se lee una vez y aparte
 * (recorre las tablas por nivel: ~2 s en el PC; por elección, en una subconsulta, eran 7).
 */
export async function leerElecciones(): Promise<EleccionBd[]> {
  const [filas, niveles] = await Promise.all([
    sql<Omit<EleccionBd, "niveles">[]>`
      SELECT e.id, e.fecha::text AS fecha, e.jurisdiccion_id AS jurisdiccion, e.vueltas::int AS vueltas,
             e.source_id AS "sourceId", rs.name AS "fuenteNombre", rs.provider AS "fuenteProveedor",
             rs.redistribuible, rs.derivable, rs.comercial, rs.copyleft, rs.licencia_clasificacion AS clasificacion,
             coalesce((SELECT max(k.n) FROM (
                         SELECT count(DISTINCT coalesce(p.canonico_id, p.id))::int AS n
                           FROM elections.resultado r
                           JOIN elections.candidatura c ON c.id = r.candidatura_id
                           JOIN elections.partido p ON p.id = c.partido_id
                          WHERE r.eleccion_id = e.id GROUP BY r.entidad_id, r.vuelta, r.tier) k),
                      (SELECT count(DISTINCT coalesce(p.canonico_id, p.id))::int
                         FROM elections.candidatura c JOIN elections.partido p ON p.id = c.partido_id
                        WHERE c.eleccion_id = e.id AND c.deleted_at IS NULL), 1) AS "maxPartidos",
             coalesce((SELECT max(k.n) FROM (
                         SELECT count(DISTINCT r.candidatura_id)::int AS n FROM elections.resultado r
                          WHERE r.eleccion_id = e.id GROUP BY r.entidad_id, r.vuelta, r.tier) k),
                      (SELECT count(*)::int FROM elections.candidatura c
                        WHERE c.eleccion_id = e.id AND c.deleted_at IS NULL), 1) AS "maxCandidaturas"
        FROM elections.eleccion e
        LEFT JOIN raw.raw_sources rs ON rs.source_id = e.source_id
       WHERE e.deleted_at IS NULL
       ORDER BY e.fecha, e.id`,
    sql<(NivelEleccionBd & { eleccion: string })[]>`
      SELECT n.eleccion_id AS eleccion, n.nivel, n.tier::int AS tier, n.circunscripcion AS "esCircunscripcion"
        FROM elections.v_eleccion_niveles n
       ORDER BY n.eleccion_id, n.tier, n.prioridad, n.nivel`,
  ]);
  const porEleccion = new Map<string, NivelEleccionBd[]>();
  for (const n of niveles) {
    const lista = porEleccion.get(n.eleccion) ?? [];
    lista.push({ nivel: n.nivel, tier: n.tier, esCircunscripcion: n.esCircunscripcion });
    porEleccion.set(n.eleccion, lista);
  }
  return filas.map((f) => ({ ...f, niveles: porEleccion.get(f.id) ?? [] }));
}

/**
 * De unas entidades, las que son del nivel (con algún código de un esquema suyo): las funciones de
 * resultado no saben de niveles, y el núcleo pide también el propio ámbito y las entidades sueltas
 * (`FiltroUbicaciones.entidades`), que en la lectura de una serie filtra su nivel.
 */
export async function entidadesDelNivel(entidades: readonly number[], nivel: string): Promise<Set<number>> {
  const filas = await sql<{ entidad: number }[]>`
    SELECT DISTINCT k.entidad_id::float8 AS entidad
      FROM geo.entidad_codigo k
      JOIN indicadores.nivel_esquema ne ON ne.esquema = k.esquema AND ne.nivel = ${nivel}
     WHERE k.entidad_id = ANY(${entidades as number[]}::bigint[])`;
  return new Set(filas.map((f) => Number(f.entidad)));
}

/** Los ids de las jurisdicciones (los valores que puede tomar su eje). */
export async function leerJurisdicciones(): Promise<string[]> {
  const filas = await sql<{ id: string }[]>`SELECT j.id FROM elections.jurisdiccion j ORDER BY j.id`;
  return filas.map((f) => f.id);
}

// ─── Las cifras, en lote ─────────────────────────────────────────────────────

/** Qué elección, vuelta y tier, de qué entidades. */
export interface Lote {
  eleccion: string;
  vuelta: number;
  tier: number;
  entidades: readonly number[];
}

/** Una fila de resultado ya agrupada por los ejes abiertos pedidos. */
export interface FilaResultado {
  entidad: number;
  partido: number | null;
  candidatura: number | null;
  votos: number | null;
  escanos: number | null;
}

/**
 * Los votos y escaños de unas entidades (`resultado_de`, UNA llamada con la lista como parámetro: nunca
 * como columna de un LATERAL, que degrada el plan), sumados por entidad y por los ejes abiertos que se
 * piden (`porPartido`, `porCandidatura`), y solo los del partido o la candidatura fijados. Sin ORDER
 * BY: el núcleo ordena las filas (`filasDeProveedor`).
 */
export async function leerResultado(
  l: Lote,
  o: { porPartido: boolean; porCandidatura: boolean; partido: number | null; candidatura: number | null },
): Promise<FilaResultado[]> {
  if (l.entidades.length === 0) return [];
  const partido = o.porPartido ? sql`r.partido_id` : sql`NULL::int`;
  const candidatura = o.porCandidatura ? sql`r.candidatura_id` : sql`NULL::int`;
  const filtro = sql`${o.partido !== null ? sql`AND r.partido_id = ${o.partido}` : sql``}
    ${o.candidatura !== null ? sql`AND r.candidatura_id = ${o.candidatura}` : sql``}`;
  const filas = await sql<FilaResultado[]>`
    SELECT r.entidad_id::float8 AS entidad, ${partido} AS partido, ${candidatura} AS candidatura,
           sum(r.votos)::float8 AS votos, sum(r.escanos)::float8 AS escanos
      FROM elections.resultado_de(${l.eleccion}, ${l.entidades as number[]}::bigint[], ${l.vuelta}::int, ${l.tier}::int) r
     WHERE true ${filtro}
     GROUP BY 1, 2, 3`;
  return [...filas];
}

/** La participación de una entidad (`participacion_de`). */
export interface FilaParticipacion {
  entidad: number;
  censo: number | null;
  votantes: number | null;
  votos_validos: number | null;
  votos_blancos: number | null;
  votos_nulos: number | null;
}

export async function leerParticipacion(l: Lote): Promise<FilaParticipacion[]> {
  if (l.entidades.length === 0) return [];
  const filas = await sql<FilaParticipacion[]>`
    SELECT p.entidad_id::float8 AS entidad, p.censo::float8 AS censo, p.votantes::float8 AS votantes,
           p.votos_validos::float8 AS votos_validos, p.votos_blancos::float8 AS votos_blancos,
           p.votos_nulos::float8 AS votos_nulos
      FROM elections.participacion_de(${l.eleccion}, ${l.entidades as number[]}::bigint[], ${l.vuelta}::int, ${l.tier}::int) p`;
  return [...filas];
}

/** Los escaños en juego (la magnitud) de las circunscripciones de una elección en un tier (178). */
export async function leerMagnitud(l: Lote): Promise<{ entidad: number; escanos: number | null }[]> {
  if (l.entidades.length === 0) return [];
  const filas = await sql<{ entidad: number; escanos: number | null }[]>`
    SELECT c.entidad_id::float8 AS entidad, sum(c.escanos)::float8 AS escanos
      FROM elections.circunscripcion c
     WHERE c.eleccion_id = ${l.eleccion} AND c.tier = ${l.tier}::int
       AND c.entidad_id = ANY(${l.entidades as number[]}::bigint[])
     GROUP BY 1 ORDER BY 1`;
  return [...filas];
}

/**
 * Las mesas de una sección: las unidades de votación que el módulo guarda bajo una entidad y que no
 * están en ninguna cartografía (`geo.mesa_electoral`, la misma relación que `v_resultado_entidad`),
 * solo las que tienen código vigente en el esquema del nivel pedido. Vacío si la entidad no tiene ninguna.
 */
export async function leerMesasDe(ambito: number, nivel: string): Promise<number[]> {
  const filas = await sql<{ entidad: number }[]>`
    SELECT DISTINCT em.id::float8 AS entidad
      FROM geo.entidad es
      JOIN geo.seccion_censal s ON s.entity_id = es.entity_id AND s.deleted_at IS NULL
      JOIN geo.mesa_electoral me ON me.seccion_id = s.id AND me.deleted_at IS NULL
      JOIN geo.entidad em ON em.entity_id = me.entity_id
     WHERE es.id = ${ambito}
       AND EXISTS (SELECT 1 FROM geo.entidad_codigo k
                     JOIN indicadores.nivel_esquema ne ON ne.esquema = k.esquema AND ne.nivel = ${nivel}
                    WHERE k.entidad_id = em.id AND k.vigencia @> current_date)
     ORDER BY 1`;
  return filas.map((f) => Number(f.entidad));
}

/** Una circunscripción de una elección: su entidad, su código en el esquema de la elección y su nombre. */
export interface CircunscripcionBd {
  entidad: number;
  codigo: string;
  nombre: string;
}

/**
 * LAS CIRCUNSCRIPCIONES de unas elecciones en un tier y una vuelta (fase 5, P9), las de su país
 * (`ambito`, la entidad de su jurisdicción), como las servía `/api/results?nivel=circunscripcion`
 * (`getResultadosCircunscripcion`): las que tienen resultado en esa vuelta y ese tier, sin las que
 * CONTIENEN a otra del mismo tier (`geo.entidad_jerarquia`, `contiene`: los Länder del tier 2 alemán
 * sobre sus Wahlkreise; son la frontera superior de la vista, no unidades suyas, ELL-61). Cada una por
 * su código en el esquema con que se cargó la elección (sin él, su entidad, como texto) y con el nombre
 * de su entidad. En el orden de su código.
 */
export async function leerCircunscripciones(
  elecciones: readonly string[],
  tier: number,
  vuelta: number,
  ambito: number,
): Promise<CircunscripcionBd[]> {
  if (elecciones.length === 0) return [];
  const filas = await sql<CircunscripcionBd[]>`
    SELECT DISTINCT ON (k.codigo, k.entidad) k.entidad, k.codigo, k.nombre
      FROM (
        SELECT ci.entidad_id::float8 AS entidad, en.nombre,
               COALESCE((SELECT c.codigo FROM geo.entidad_codigo c
                          WHERE c.entidad_id = ci.entidad_id AND c.esquema = ci.esquema
                          ORDER BY c.primario DESC, upper_inf(c.vigencia) DESC LIMIT 1), ci.entidad_id::text) AS codigo
          FROM elections.circunscripcion ci
          JOIN elections.eleccion e ON e.id = ci.eleccion_id AND e.deleted_at IS NULL
          JOIN elections.jurisdiccion j ON j.id = e.jurisdiccion_id AND j.entidad_id = ${ambito}
          JOIN geo.entidad en ON en.id = ci.entidad_id
         WHERE ci.eleccion_id = ANY(${elecciones as string[]}::text[]) AND ci.tier = ${tier}::int
           AND EXISTS (SELECT 1 FROM elections.resultado r
                        WHERE r.eleccion_id = ci.eleccion_id AND r.entidad_id = ci.entidad_id
                          AND r.vuelta = ${vuelta}::int AND r.tier = ci.tier)
           AND NOT EXISTS (SELECT 1 FROM geo.entidad_jerarquia h
                             JOIN elections.circunscripcion o
                               ON o.entidad_id = h.hijo_id AND o.eleccion_id = ci.eleccion_id AND o.tier = ci.tier
                            WHERE h.padre_id = ci.entidad_id AND h.tipo = 'contiene')
      ) k
     ORDER BY k.codigo, k.entidad`;
  return filas.map((f) => ({ entidad: Number(f.entidad), codigo: f.codigo, nombre: f.nombre }));
}

/**
 * Los partidos: su sigla, su nombre y su color tal como los guarda el módulo (el valor del eje
 * `partido` es el id del canónico, y es lo que se lee de aquí; `RespuestaDatos.valoresEje`, P6a1). El
 * color que se sirve sale de `leerColoresPartido` (`servidor/colores.ts`); este, solo si el partido no
 * está en ninguna jurisdicción.
 */
export async function leerPartidos(): Promise<{ id: number; sigla: string; nombre: string | null; color: string | null }[]> {
  const filas = await sql<{ id: number; sigla: string; nombre: string | null; color: string | null }[]>`
    SELECT p.id::int AS id, p.sigla, p.nombre, p.color_hex AS color FROM elections.partido p ORDER BY p.id`;
  return [...filas];
}

/** El color de un partido canónico en una jurisdicción, tal como lo da `elections.v_partido` (181). */
export interface ColorPartidoBd {
  jurisdiccion: string;
  partido: number;
  sigla: string;
  /** El `color_hex` del partido tal cual (con el que llega en las filas de resultado). */
  color_bd: string | null;
  /** El que se pinta según la regla de la jurisdicción; `null` = el determinista (`colorServido`). */
  color: string | null;
}

/**
 * Los colores de los partidos (`elections.v_partido`), de una jurisdicción o de todas: por partido y,
 * dentro de cada uno, sus jurisdicciones en su orden del selector (`elections.jurisdiccion.orden`;
 * sin orden, detrás, por id).
 */
export async function leerColoresPartido(jurisdiccion?: string): Promise<ColorPartidoBd[]> {
  const filas = await sql<ColorPartidoBd[]>`
    SELECT v.jurisdiccion_id AS jurisdiccion, v.partido_id::int AS partido, v.sigla, v.color_bd, v.color
      FROM elections.v_partido v
      JOIN elections.jurisdiccion j ON j.id = v.jurisdiccion_id
     ${jurisdiccion ? sql`WHERE v.jurisdiccion_id = ${jurisdiccion}` : sql``}
     ORDER BY v.partido_id, j.orden NULLS LAST, v.jurisdiccion_id`;
  return [...filas];
}
