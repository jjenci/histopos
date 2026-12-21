/**
 * Los metadatos del dato (`lib/core/metaDato.ts`), desde la BD. Solo servidor (arrastra `lib/db`).
 *
 * Siete consultas pequeñas, tolerantes a una BD anterior a las migraciones 161–163:
 *   · las columnas nuevas se leen por `to_jsonb(fila) ->> 'columna'`, que da `NULL` si la
 *     columna no existe, en vez de nombrarlas (que fallaría);
 *   · una tabla nueva ausente devuelve «sin filas» (o `null`, las destacadas), pero SOLO si el
 *     error es «no existe» (42P01). Cualquier otro error —permisos, red, tiempo— sube: un
 *     fallo de verdad no debe parecer una BD sin migrar.
 *
 * Los imports son relativos para que `scripts/volcar-meta-dato.ts` lo ejecute con Node a secas.
 */
import { sql } from "../db";
import { metaDatoDe, registrarMetaDato, type MetaDato } from "../core/metaDato";
import { cartografiasRegistradas } from "../core/cartografias";
import type { EntradaCartografia } from "../core/cartografia";
import { leerCatalogoCartografias } from "./cartografias";
import { REINTENTAR_TRAS_S } from "../errorBd";

type Sql = typeof sql;

/** `undefined_table` de Postgres: la relación no existe (BD sin la migración que la crea). */
const NO_EXISTE = "42P01";

/** Las filas, o `null` si la tabla no existe. Cualquier otro error sube. */
function siExiste<T>(consulta: PromiseLike<readonly T[]>): Promise<T[] | null> {
  return Promise.resolve(consulta).then(
    (filas) => [...filas],
    (e: unknown) => {
      if ((e as { code?: unknown } | null)?.code === NO_EXISTE) return null;
      throw e;
    },
  );
}

/** Una fila entera de una tabla nueva, por `to_jsonb`: no depende de sus columnas exactas. */
type Fila = Record<string, unknown>;

/** Las filas de una tabla nueva, o `null` si la tabla no existe. */
function filasCompletas(consulta: PromiseLike<readonly { fila: Fila }[]>): Promise<Fila[] | null> {
  return siExiste(consulta).then((filas) => filas && filas.map((f) => f.fila));
}

/** Orden estable por varias columnas (el bloque y su ETag no cambian entre lecturas). */
function ordenar(filas: Fila[], columnas: readonly string[]): Fila[] {
  const clave = (v: unknown) => (typeof v === "number" ? v : JSON.stringify(v ?? null));
  return [...filas].sort((a, b) => {
    for (const c of columnas) {
      const x = clave(a[c]);
      const y = clave(b[c]);
      if (x < y) return -1;
      if (x > y) return 1;
    }
    return 0;
  });
}

type FilaIndicador = {
  codigo: string;
  expresion_defecto: unknown;
  con_regla: boolean;
  magnitud: string | null;
  agregacion: string | null;
  peso_indicador: string | null;
  peso_dimensiones: unknown;
  peso_hereda: unknown;
  orden_destacado: number | null;
};

type FilaValorEje = {
  eje: string;
  valor: string;
  orden_eje: number;
  magnitud: string | null;
  agregacion: string | null;
  peso_indicador: string | null;
  peso_dimensiones: unknown;
  peso_hereda: unknown;
};

type FilaCartografia = { id: string; interpretacion: string | null; esquemas: string[] | null };

/**
 * Las cartografías con fecha y con lindes, con su interpretación y el esquema de sus códigos
 * (`lib/core/cartografias.ts`, fase 4, D9). Lo que cada columna significa está en la cabecera de ese
 * módulo; aquí, de dónde sale:
 *   · con fecha: `geo.cartografia.con_fecha`;
 *   · su interpretación propia: la de `hist.interpretation` con su misma clave (no la de por defecto);
 *   · con lindes: alguna `hist.territory_shape` de esa interpretación o, sin interpretación propia,
 *     su ficha en `world.source` (la que acredita las lindes de la interpretación por defecto). Es lo
 *     que pedía el catálogo de fronteras antes de D9 a cada una;
 *   · los esquemas: los de los códigos primarios de sus entidades (`hist.entity_code.is_primary`).
 * Unos 60 ms con la caché caliente. `null` si la BD no tiene `geo.cartografia` o `hist.*`.
 */
export function leerCartografiasConFecha(db: Sql = sql): Promise<FilaCartografia[] | null> {
  return siExiste(db<FilaCartografia[]>`
    SELECT c.id, i.key AS interpretacion, e.esquemas
      FROM geo.cartografia c
      LEFT JOIN hist.interpretation i ON i.key = c.id AND NOT i.is_default
      LEFT JOIN LATERAL (
        SELECT array_agg(DISTINCT ec.scheme ORDER BY ec.scheme) AS esquemas
          FROM hist.interpretation_assertion ia
          JOIN hist.entity_code ec ON ec.assertion_id = ia.assertion_id AND ec.is_primary
         WHERE ia.interpretation_id = i.id
      ) e ON true
     WHERE c.con_fecha
       AND CASE WHEN i.id IS NULL
                THEN EXISTS (SELECT 1 FROM world.source s WHERE s.source_id = c.id)
                ELSE EXISTS (SELECT 1 FROM hist.territory_shape sh
                               JOIN hist.interpretation_assertion ia ON ia.assertion_id = sh.assertion_id
                              WHERE ia.interpretation_id = i.id)
           END
     ORDER BY c.orden, c.id
  `);
}

/**
 * Las cartografías del bloque de arranque (el registro del navegador, `lib/core/cartografia.ts`):
 * con la 187, el catálogo entero por capacidades (`lib/catalogo/cartografias.ts`: con y sin fecha,
 * con `ofrecida`); antes de ella, las con fecha de la fase 4, tal cual (el bloque no cambia).
 */
export async function leerCartografiasDelBloque(db: Sql = sql): Promise<EntradaCartografia[] | null> {
  const catalogo = await leerCatalogoCartografias(db);
  if (catalogo !== null) return catalogo;
  const filas = await leerCartografiasConFecha(db);
  return filas && filas.map((c) => ({ id: c.id, interpretacion: c.interpretacion, esquemas: c.esquemas ?? [] }));
}

/** Lee el bloque `meta` de la BD. Lanza si la BD falla (no si le faltan migraciones). */
export async function leerMetaDato(db: Sql = sql): Promise<MetaDato> {
  // Lo de un dominio (fase 5: las medidas y los ejes electorales de la migración 180, con `dominio`)
  // no viaja en los metadatos del núcleo: ni sus medidas, ni sus ejes, ni las reglas, alias y
  // destacadas que cuelgan de ellas. `to_jsonb(…) ->> 'dominio'` es `NULL` sin la columna: las mismas
  // consultas valen antes y después de la 180, y hoy no quitan nada.
  const [indicadores, ejes, expresiones, filasAlias, destacadas, ordenDims, cartografias] = await Promise.all([
    // Todas las filas del núcleo: de ellas sale también `reglasEnBd` (la columna existe aunque sea NULL).
    db<FilaIndicador[]>`
      SELECT i.codigo,
             i.expresion_defecto,
             x.j ? 'agregacion' AS con_regla,
             x.j ->> 'magnitud' AS magnitud,
             x.j ->> 'agregacion' AS agregacion,
             x.j ->> 'peso_indicador' AS peso_indicador,
             x.j -> 'peso_dimensiones' AS peso_dimensiones,
             x.j -> 'peso_hereda' AS peso_hereda,
             (x.j ->> 'orden_destacado')::int AS orden_destacado
        FROM indicadores.indicador i
       CROSS JOIN LATERAL (SELECT to_jsonb(i) AS j) x
       WHERE x.j ->> 'dominio' IS NULL
       ORDER BY i.codigo
    `,
    siExiste(db<FilaValorEje[]>`
      SELECT v.dimension AS eje,
             v.valor,
             d.orden::int AS orden_eje,
             x.j ->> 'magnitud' AS magnitud,
             x.j ->> 'agregacion' AS agregacion,
             x.j ->> 'peso_indicador' AS peso_indicador,
             x.j -> 'peso_dimensiones' AS peso_dimensiones,
             x.j -> 'peso_hereda' AS peso_hereda
        FROM indicadores.dimension_valor v
        JOIN indicadores.dimension d ON d.clave = v.dimension
       CROSS JOIN LATERAL (SELECT to_jsonb(v) AS j) x
       WHERE (x.j ->> 'agregacion' IS NOT NULL OR x.j ->> 'magnitud' IS NOT NULL)
         AND to_jsonb(d) ->> 'dominio' IS NULL
       ORDER BY d.orden, v.dimension, v.valor
    `),
    // Tablas nuevas: la fila entera por `to_jsonb`, que no depende de sus columnas exactas.
    filasCompletas(db<{ fila: Fila }[]>`
      SELECT to_jsonb(r) AS fila FROM indicadores.regla_agregacion_expresion r
       WHERE NOT EXISTS (SELECT 1 FROM indicadores.indicador i
                          WHERE i.codigo = r.indicador AND to_jsonb(i) ->> 'dominio' IS NOT NULL)
    `),
    siExiste(db<{ codigo_viejo: string; codigo: string; dimensiones: unknown }[]>`
      SELECT a.codigo_viejo, a.codigo, a.dimensiones FROM indicadores.indicador_alias a
       WHERE NOT EXISTS (SELECT 1 FROM indicadores.indicador i
                          WHERE i.codigo = a.codigo AND to_jsonb(i) ->> 'dominio' IS NOT NULL)
       ORDER BY a.codigo_viejo
    `),
    filasCompletas(db<{ fila: Fila }[]>`
      SELECT to_jsonb(e) AS fila FROM indicadores.expresion_destacada e
       WHERE NOT EXISTS (SELECT 1 FROM indicadores.indicador i
                          WHERE i.codigo = e.indicador AND to_jsonb(i) ->> 'dominio' IS NOT NULL)
    `),
    siExiste(db<{ clave: string; orden: number }[]>`
      SELECT d.clave, d.orden::int AS orden FROM indicadores.dimension d WHERE to_jsonb(d) ->> 'dominio' IS NULL
    `),
    leerCartografiasDelBloque(db),
  ]);

  // Se arma en crudo y se valida con `metaDatoDe`, la misma validación que el cliente: lo que
  // no tenga forma (una regla incompleta, un eje sin valor) se cae aquí y no viaja.
  // `reglaDe` lee una fila con las columnas de la regla (`agregacion`, `peso_indicador`…).
  // Las expresiones salen de un `jsonb`, que reordena las claves: se devuelven en el orden de
  // los ejes (`dimension.orden`), el de las expresiones escritas a mano, para que la petición
  // del peso (`dim={…}` en la URL) sea la misma que antes de leerla de la BD.
  const ordenEje = new Map((ordenDims ?? []).map((d) => [d.clave, d.orden]));
  const enOrden = (x: unknown): unknown => {
    if (typeof x !== "object" || x === null || Array.isArray(x)) return x;
    const pos = (k: string) => ordenEje.get(k) ?? Number.MAX_SAFE_INTEGER;
    const claves = Object.keys(x).sort((a, b) => pos(a) - pos(b) || (a < b ? -1 : a > b ? 1 : 0));
    return Object.fromEntries(claves.map((k) => [k, (x as Record<string, unknown>)[k]]));
  };
  const regla = (f: { agregacion?: unknown; peso_dimensiones?: unknown }) =>
    f.agregacion ? { ...f, peso_dimensiones: enOrden(f.peso_dimensiones) } : null;
  const porCodigo: Record<string, unknown> = {};
  for (const f of indicadores) {
    porCodigo[f.codigo] = {
      magnitud: f.magnitud,
      regla: regla(f),
      expresionDefecto: f.expresion_defecto,
      ordenDestacado: f.orden_destacado,
    };
  }
  const alias: Record<string, unknown> = {};
  for (const a of filasAlias ?? []) alias[a.codigo_viejo] = { codigo: a.codigo, dimensiones: a.dimensiones };
  const meta = metaDatoDe({
    reglasEnBd: indicadores.some((f) => f.con_regla),
    indicadores: porCodigo,
    ejes: (ejes ?? []).map((f) => ({
      eje: f.eje, valor: f.valor, ordenEje: f.orden_eje, magnitud: f.magnitud, regla: regla(f),
    })),
    expresiones: ordenar(expresiones ?? [], ["indicador", "orden", "cuando"]).map((f) => ({
      indicador: f.indicador, cuando: enOrden(f.cuando), orden: Number(f.orden ?? 0), regla: regla(f),
    })),
    alias,
    // Sus expresiones también en el orden de los ejes: son las que el atajo pone en la URL.
    destacadas: destacadas
      ? ordenar(destacadas, ["indicador", "orden", "id"]).map((f) => ({ ...f, dimensiones: enOrden(f.dimensiones) }))
      : null,
    // Sin `geo.cartografia` o `hist.*`, ninguna: ninguna cartografía tiene fecha.
    cartografias: cartografias ?? [],
  });
  if (!meta) throw new Error("[meta] el bloque leído de la BD no tiene forma");
  return meta;
}

/** Cuánto vale el bloque leído antes de volver a la BD. */
export const VIGENCIA_MS = 5 * 60 * 1000;
/**
 * Tras un fallo, cuánto se espera antes de reintentar (la BD caída no se martillea). Sin bloque
 * leído, `/api/indicadores` contesta los valores con un 503 y `Retry-After` de lo mismo
 * (`lib/errorBd.ts`): el reintento del cliente encuentra ya otra lectura.
 */
const REINTENTO_MS = REINTENTAR_TRAS_S * 1000;

let leido: MetaDato | null = null;
let leidoEn = 0;
let intentadoEn = 0;
let enCurso: Promise<void> | null = null;

function refrescar(): Promise<void> {
  enCurso ??= (async () => {
    intentadoEn = Date.now();
    try {
      const meta = await leerMetaDato();
      registrarMetaDato(meta);
      leido = meta;
      leidoEn = Date.now();
    } catch (e) {
      console.error("[meta] no se pudieron leer los metadatos del dato", e);
    } finally {
      enCurso = null;
    }
  })();
  return enCurso;
}

/**
 * Deja registrado el bloque `meta` en el servidor y lo devuelve, o `null` si nunca se ha podido
 * leer. Nunca lanza.
 *
 * Con un bloque ya leído no espera nunca: si ha vencido (5 min) lo refresca por detrás y
 * devuelve el que tiene. Sin ninguno, espera la lectura, como mucho `esperaMaxMs`: el script
 * de arranque retiene la hidratación de la app y no puede colgarse de una BD lenta.
 */
export async function asegurarMetaDato(esperaMaxMs = Infinity): Promise<MetaDato | null> {
  const ahora = Date.now();
  const vigente = leido !== null && ahora - leidoEn < VIGENCIA_MS;
  if (!vigente && (enCurso || ahora - intentadoEn >= REINTENTO_MS)) {
    const lectura = refrescar();
    if (leido === null) await esperar(lectura, esperaMaxMs);
  }
  return leido;
}

async function esperar(p: Promise<void>, maxMs: number): Promise<void> {
  if (maxMs === Infinity) return p;
  let reloj: ReturnType<typeof setTimeout> | undefined;
  const tope = new Promise<void>((r) => {
    reloj = setTimeout(r, maxMs);
  });
  try {
    await Promise.race([p, tope]);
  } finally {
    clearTimeout(reloj);
  }
}

/**
 * Da por vencido lo leído y lo vuelve a leer ya, por detrás: tras guardar la regla de un
 * indicador en `/admin`, para que se sirva sin esperar a que venza (5 min). Mientras tanto
 * se sigue sirviendo lo anterior. Si había una lectura en curso, la nueva va después (la que
 * estaba en marcha pudo empezar antes de la escritura). Nunca lanza.
 *
 * Vale para este proceso: otra instancia de la web lo verá al vencer su vigencia.
 */
export function invalidarMetaDato(): Promise<void> {
  leidoEn = 0;
  intentadoEn = 0;
  const previa = enCurso ?? Promise.resolve();
  return previa.then(() => refrescar());
}

/**
 * Deja registradas las cartografías con fecha en el servidor (`lib/core/cartografias.ts`) antes de
 * preguntar por ellas. Con el registro ya lleno no espera (lo refresca quien lea los metadatos: el
 * script de arranque de cada página, el catálogo); si no, espera a leer los metadatos. Nunca lanza:
 * con la BD caída el registro sigue vacío y ninguna cartografía tiene fecha.
 */
export async function asegurarCartografias(): Promise<void> {
  if (!cartografiasRegistradas()) await asegurarMetaDato();
}

/** Olvida lo leído. Solo para tests. */
export function olvidarMetaDatoServidor(): void {
  leido = null;
  leidoEn = 0;
  intentadoEn = 0;
  enCurso = null;
}
