// ─────────────────────────────────────────────────────────────────────────────
// Índice en memoria para buscar en un ámbito pequeño (generalización, fase 3, S8): la búsqueda de
// `/api/ubicaciones?q=` cuando el ámbito tiene hasta `TOPE_UBICACIONES` unidades (la del buscador desde
// C12c), y el autocompletado de las relaciones (`lib/ingesta/queries/relaciones.ts`).
//
// Por qué en memoria: buscar «contiene lo escrito» sin acentos obliga a plegar el nombre de cada
// unidad (los 8.205 de España con el IGN), y eso es lo que cuesta, en la BD, unos 15-20 ms por
// pulsación de tecla, igual que con las tablas de antes. El índice se construye UNA vez con una
// consulta y se guarda `VIGENCIA_INDICE_MS`; buscar en él es recorrer un array.
//
// Todo lo que decide qué casa y en qué orden lo calcula Postgres al construirlo, para que sea
// idéntico a hacerlo en SQL: el nombre plegado (`geo.plegar` o el plegado que se pida), el código
// de la regla y en minúsculas, y el orden de las unidades por (profundidad, nombre, código, id) con
// la intercalación de la BD. Lo escrito se pliega también en la BD (quien llama trae `qPlegado`).
// Así, «casa» es `plegado.includes(q)` o `codigoMin.startsWith(q)`, y el orden, (código exacto,
// nombre que empieza por lo escrito, `orden`): lo mismo que `LIKE '%q%'`, `LIKE 'q%'` y el ORDER BY.
// Por el código solo se busca si es primario (`codigoMin`). Cada unidad lleva su unidad en la
// cartografía (`id`, con la que se recorre su camino) y su entidad canónica (`canonica`, migración
// 171), la de su padre y la de cada antepasado: lo que se sirve va por la canónica (fase 3, S2b y
// C12c), como el listado y la geometría.
//
// Lo que tarda en reflejar un cambio de la BD: `VIGENCIA_INDICE_MS`, como el catálogo traducido.
// Pasado ese rato se sigue sirviendo el índice viejo mientras se construye el nuevo: solo la primera
// búsqueda en un ámbito después de arrancar espera a que se construya.
// ─────────────────────────────────────────────────────────────────────────────

import { sql } from "@/lib/db";
import { ESQUEMA_PAIS } from "@/lib/agentes/etiquetas";
import { canonicaDeFila, codigoDe, reservaEsquemas, type Plegado, type TraduccionBusqueda } from "./ubicaciones";

/** Lo que se guarda un índice. */
export const VIGENCIA_INDICE_MS = 10 * 60 * 1000;
/** Índices guardados a la vez como mucho (el de España con el IGN, ~8.000 unidades, ocupa ~2 MB). */
const MAX_INDICES = 8;

/** Qué unidades entran en el índice y cómo se pliegan y nombran. */
export interface PeticionIndice {
  cartografia: string;
  /** La base (el ámbito o el padre; `null` = toda la cartografía), que entra si su profundidad entra. */
  base: number | null;
  /** La base es un país: sus unidades se leen por `pais_id`, no por `camino`. */
  basePais: boolean;
  desde: number | null;
  hasta: number | null;
  /** El esquema del paso 1 de la regla del código, por profundidad. */
  esquemas: ReadonlyArray<{ profundidad: number; esquema: string | null }>;
  fecha: string | null;
  plegado?: Plegado | null;
  traduccion?: TraduccionBusqueda | null;
  /** Contar las hijas de cada unidad (`nHijos`; sin esto, 0): quien no las enseña se ahorra la cuenta. */
  hijos?: boolean;
}

/** Una unidad del índice. */
export interface UnidadIndice {
  /** Su unidad en la cartografía (la de `geo.ubicacion_nivel`, con la que se recorre el camino). */
  id: number;
  /** Su entidad canónica (migración 171; sin ella, `id`): la que se sirve. */
  canonica: number;
  /** El `entity_id` de la entidad (el de `public.entities` y las relaciones). */
  uuid: string;
  nombre: string;
  /** El nombre que se enseña (en otro idioma, el traducido) y el mismo plegado. */
  mostrado: string;
  plegado: string;
  codigo: string | null;
  esquema: string | null;
  /**
   * `lower(codigo)`, de la BD, si el código es PRIMARIO (el de su fuente: el INE, el ISO-3, el M49);
   * si no, `null` y no se busca por él: el id de `world.admin_area` de una división del mundo es un id
   * interno, y buscar «28» encontraba las divisiones cuyo id empieza por 28.
   */
  codigoMin: string | null;
  profundidad: number;
  padre: number | null;
  /** La entidad canónica de su padre. */
  padreCanonica: number | null;
  /** Su país en la cartografía (`ubicacion_nivel.pais_id`; `null` por encima de los países). */
  paisId: number | null;
  nHijos: number;
  /** Sus antepasados de la base (incluida) a su padre. */
  camino: number[];
  /** Su puesto por (profundidad, nombre que se enseña, código, id) con la intercalación de la BD. */
  orden: number;
  /** Su puesto por (nombre, id), con la intercalación de la BD. */
  ordenNombre: number;
}

/** Un antepasado: lo que se enseña de él en el camino (`id`, su entidad canónica). */
export interface AntepasadoIndice {
  id: number;
  nombre: string;
  codigo: string | null;
  esquema: string | null;
  profundidad: number;
}

export interface IndiceBusqueda {
  unidades: UnidadIndice[];
  antepasados: ReadonlyMap<number, AntepasadoIndice>;
}

/** Una unidad hallada, con sus marcas de orden y su camino resuelto. */
export interface Hallada extends UnidadIndice {
  exacto: boolean;
  prefijo: boolean;
  antepasados: AntepasadoIndice[];
}

/** Hoy, si no se pidió fecha. */
const fechaSql = (fecha: string | null) => sql`coalesce(${fecha}::date, current_date)`;

async function construir(p: PeticionIndice): Promise<IndiceBusqueda> {
  const c = p.cartografia;
  const f = fechaSql(p.fecha);
  const plegar = (x: ReturnType<typeof sql>) =>
    p.plegado ? sql`translate(lower(${x}), ${p.plegado.de}::text, ${p.plegado.a}::text)` : sql`geo.plegar(${x})`;
  const rango = sql`
    ${p.desde === null ? sql`` : sql`AND u.profundidad >= ${p.desde}::int`}
    ${p.hasta === null ? sql`` : sql`AND u.profundidad <= ${p.hasta}::int`}`;
  const enCartografia = sql`u.cartografia_id = ${c} AND u.vigencia @> ${f} ${rango}`;
  const columnas = sql`u.entidad_id, u.padre_id, u.profundidad, u.camino, u.pais_id`;
  const ambito =
    p.base === null
      ? sql`SELECT ${columnas} FROM geo.ubicacion_nivel u WHERE ${enCartografia}`
      : sql`
        SELECT ${columnas} FROM geo.ubicacion_nivel u
         WHERE ${enCartografia} AND u.entidad_id = ${p.base}::bigint
        UNION ALL
        SELECT ${columnas} FROM geo.ubicacion_nivel u
         WHERE ${enCartografia}
           AND ${p.basePais ? sql`u.pais_id = ${p.base}::bigint AND u.profundidad > 0` : sql`u.camino @> ARRAY[${p.base}::bigint]`}`;
  const t = p.traduccion ?? null;
  const esq = sql`
    esq AS (
      SELECT * FROM unnest(${p.esquemas.map((x) => x.profundidad)}::int[],
                           ${p.esquemas.map((x) => x.esquema)}::text[]) AS x(profundidad, esquema)
    )`;

  const filas = await sql<
    {
      id: number;
      canonica: number;
      uuid: string;
      nombre: string;
      mostrado: string;
      plegado: string;
      codigo: string | null;
      esquema: string | null;
      codigo_min: string | null;
      profundidad: number;
      padre: number | null;
      padre_canonica: number | null;
      pais_id: number | null;
      n_hijos: number;
      camino: number[];
      orden: number;
      orden_nombre: number;
    }[]
  >`
    WITH ${reservaEsquemas(c)}, ${esq},
    ${
      t
        ? sql`pais_en AS (
      SELECT * FROM unnest(${Object.keys(t.paises)}::text[], ${Object.values(t.paises)}::text[]) AS x(codigo, nombre)
    ), zona_en AS (
      SELECT * FROM unnest(${Object.keys(t.zonas)}::text[], ${Object.values(t.zonas)}::text[]) AS x(nombre_es, nombre)
    ),`
        : sql``
    }
    ambito AS MATERIALIZED (${ambito}),
    fila AS (
      SELECT a.entidad_id, e.entity_id, a.padre_id, a.profundidad, a.camino, a.pais_id, e.nombre, k.esquema, k.codigo,
             coalesce(k.primario, false) AS primario, ${canonicaDeFila(sql`e`)} AS canonica,
             CASE WHEN ep.id IS NOT NULL THEN ${canonicaDeFila(sql`ep`)} END AS padre_canonica,
             ${
               t
                 ? sql`CASE WHEN k.esquema = ${ESQUEMA_PAIS} AND k.codigo IS NOT NULL THEN coalesce(pe.nombre, e.nombre)
                            ELSE coalesce(ze.nombre, e.nombre) END`
                 : sql`e.nombre`
             } AS mostrado
        FROM ambito a
        JOIN geo.entidad e ON e.id = a.entidad_id
        LEFT JOIN geo.entidad ep ON ep.id = a.padre_id
        CROSS JOIN reserva
        LEFT JOIN esq ON esq.profundidad = a.profundidad
        ${codigoDe(sql`a.entidad_id`, sql`esq.esquema`, p.fecha)}
        ${
          t
            ? sql`LEFT JOIN pais_en pe ON k.esquema = ${ESQUEMA_PAIS} AND pe.codigo = k.codigo
        LEFT JOIN zona_en ze ON ze.nombre_es = e.nombre`
            : sql``
        }
    ),
    hijos AS (
      SELECT u.padre_id, count(*)::int AS n
        FROM geo.ubicacion_nivel u
       WHERE ${p.hijos === false ? sql`false` : sql`true`}
         AND u.cartografia_id = ${c} AND u.vigencia @> ${f}
         AND u.padre_id IN (SELECT a.entidad_id FROM ambito a)
       GROUP BY u.padre_id
    )
    SELECT x.entidad_id AS id, x.canonica, x.entity_id::text AS uuid, x.nombre, x.mostrado, ${plegar(sql`x.mostrado`)} AS plegado,
           x.codigo, x.esquema, CASE WHEN x.primario THEN lower(x.codigo) END AS codigo_min, x.profundidad,
           x.padre_id AS padre, x.padre_canonica, x.pais_id, coalesce(h.n, 0) AS n_hijos,
           ${
             p.base === null
               ? sql`x.camino`
               : sql`coalesce(x.camino[array_position(x.camino, ${p.base}::bigint):], '{}')`
           } AS camino,
           row_number() OVER (ORDER BY x.profundidad, x.mostrado, x.codigo, x.entidad_id)::int AS orden,
           row_number() OVER (ORDER BY x.nombre, x.entidad_id)::int AS orden_nombre
      FROM fila x
      LEFT JOIN hijos h ON h.padre_id = x.entidad_id`;

  // Los antepasados, con su código según la regla (también los que quedan fuera de las profundidades).
  const ids = [...new Set(filas.flatMap((u) => u.camino))];
  const antepasados =
    ids.length === 0
      ? []
      : await sql<(AntepasadoIndice & { canonica: number })[]>`
    WITH ${reservaEsquemas(c)}, ${esq}
    SELECT x.id, ${canonicaDeFila(sql`e`)} AS canonica, e.nombre, k.codigo, k.esquema, u.profundidad
      FROM unnest(${ids}::bigint[]) AS x(id)
      JOIN geo.ubicacion_nivel u ON u.cartografia_id = ${c} AND u.entidad_id = x.id AND u.vigencia @> ${f}
      JOIN geo.entidad e ON e.id = x.id
      CROSS JOIN reserva
      LEFT JOIN esq ON esq.profundidad = u.profundidad
      ${codigoDe(sql`x.id`, sql`esq.esquema`, p.fecha)}`;

  return {
    unidades: filas.map((u) => ({
      id: u.id,
      canonica: Number(u.canonica),
      uuid: u.uuid,
      nombre: u.nombre,
      mostrado: u.mostrado,
      plegado: u.plegado,
      codigo: u.codigo,
      esquema: u.esquema,
      codigoMin: u.codigo_min,
      profundidad: u.profundidad,
      padre: u.padre,
      padreCanonica: u.padre_canonica === null ? null : Number(u.padre_canonica),
      paisId: u.pais_id === null ? null : Number(u.pais_id),
      nHijos: u.n_hijos,
      camino: u.camino.map(Number),
      orden: u.orden,
      ordenNombre: u.orden_nombre,
    })),
    // Por su unidad en la cartografía (la del camino), con la entidad canónica como `id`.
    antepasados: new Map(
      antepasados.map(({ canonica, ...a }) => [Number(a.id), { ...a, id: Number(canonica) }]),
    ),
  };
}

/** Un valor guardado un rato: su promesa, hasta cuándo vale y si ya se está renovando. */
export interface Guardado<T> {
  hasta: number;
  valor: Promise<T>;
  renovando: boolean;
}

/**
 * `crear()` guardado `vigencia` ms bajo `clave` en `mapa` (los `max` más recientes). Pasado ese rato
 * se sigue dando el valor viejo mientras se crea el nuevo, que lo sustituye al llegar. Un fallo no se
 * guarda: la siguiente vez se vuelve a intentar.
 */
export function guardadoUnRato<T>(
  mapa: Map<string, Guardado<T>>,
  clave: string,
  vigencia: number,
  max: number,
  crear: () => Promise<T>,
): Promise<T> {
  const ahora = Date.now();
  const ya = mapa.get(clave);
  if (ya && (ya.hasta > ahora || ya.renovando)) return ya.valor;
  const valor = crear();
  if (ya) {
    // Caducado: el viejo sigue sirviendo hasta que llegue el nuevo.
    ya.renovando = true;
    valor.then(
      () => {
        if (mapa.get(clave) === ya) mapa.set(clave, { hasta: Date.now() + vigencia, valor, renovando: false });
      },
      () => {
        ya.renovando = false;
      },
    );
    return ya.valor;
  }
  const nuevo: Guardado<T> = { hasta: ahora + vigencia, valor, renovando: false };
  mapa.set(clave, nuevo);
  while (mapa.size > max) mapa.delete(mapa.keys().next().value as string);
  valor.catch(() => {
    if (mapa.get(clave) === nuevo) mapa.delete(clave);
  });
  return valor;
}

const guardados = new Map<string, Guardado<IndiceBusqueda>>();

/** El índice de `p`, guardado `VIGENCIA_INDICE_MS` (los `MAX_INDICES` más recientes). */
export function indiceDe(p: PeticionIndice): Promise<IndiceBusqueda> {
  return guardadoUnRato(guardados, JSON.stringify(p), VIGENCIA_INDICE_MS, MAX_INDICES, () => construir(p));
}

/** Olvida los índices guardados (tests). */
export function olvidarIndices(): void {
  guardados.clear();
}

/**
 * Lo que casa con lo escrito (`qPlegado`, plegado por la BD con el plegado del índice), en su orden
 * y como mucho `limite` (ver la cabecera). Sin lo que cuelga de una unidad de `fuera` (por su unidad
 * en la cartografía): lo que la búsqueda general ya busca en la cartografía propia de su ámbito
 * (`./ubicaciones`), quitado antes del tope para que no le quite sitio a lo demás.
 */
export function buscarEnIndice(
  ix: IndiceBusqueda,
  qPlegado: string,
  limite: number,
  fuera: ReadonlySet<number> = new Set(),
): Hallada[] {
  const halladas: Hallada[] = [];
  for (const u of ix.unidades) {
    if (fuera.size > 0 && u.camino.some((id) => fuera.has(id))) continue;
    const porCodigo = u.codigoMin !== null && u.codigoMin.startsWith(qPlegado);
    if (!porCodigo && !u.plegado.includes(qPlegado)) continue;
    halladas.push({ ...u, exacto: u.codigoMin === qPlegado, prefijo: u.plegado.startsWith(qPlegado), antepasados: [] });
  }
  halladas.sort((a, b) => Number(b.exacto) - Number(a.exacto) || Number(b.prefijo) - Number(a.prefijo) || a.orden - b.orden);
  const primeras = halladas.slice(0, limite);
  for (const h of primeras) {
    h.antepasados = h.camino.flatMap((id) => {
      const a = ix.antepasados.get(id);
      return a ? [a] : [];
    });
  }
  return primeras;
}
