import postgres from "postgres";

const url = process.env.DATABASE_URL;
// Vitest fija NODE_ENV=test si no está ya puesta. Código que cuelga de este módulo
// sin ejecutar ninguna consulta de verdad (p.ej. los tests de `lib/ingesta/sqlBuilder.ts`,
// que solo comprueban que el constructor SE NIEGA antes de tocar la red) tiene que
// poder importarlo sin una base de datos viva: postgres.js no conecta hasta la
// primera consulta, así que un valor de relleno basta. Fuera de test, la variable
// sigue siendo obligatoria.
if (!url && process.env.NODE_ENV !== "test") throw new Error("DATABASE_URL no está definida");

/** Tope por defecto de cada sentencia de la web, en milisegundos. */
export const STATEMENT_TIMEOUT_DEFECTO_MS = 60_000;

/**
 * `statement_timeout` de las conexiones de la web: `DATAMAPS_DB_STATEMENT_TIMEOUT_MS`, o
 * 60 s. `0` lo quita (el defecto de Postgres); un valor que no sea un entero ≥ 0 cae al
 * defecto en vez de dejar la web sin tope por una errata en el `.env`.
 *
 * Sin tope, una petición anónima cara (las secciones de toda España sin simplificar)
 * retenía un backend de Postgres el tiempo que hiciera falta: con el contenedor de la BD
 * en 2,5 GB, un par de ellas a la vez lo tumbaban. Lo que necesite más tiempo lo pide en
 * su transacción con `SET LOCAL statement_timeout` (`conStatementTimeout`, abajo).
 */
export function statementTimeoutMs(valor: string | undefined): number {
  if (valor === undefined || valor.trim() === "") return STATEMENT_TIMEOUT_DEFECTO_MS;
  const n = Number(valor);
  return Number.isInteger(n) && n >= 0 ? n : STATEMENT_TIMEOUT_DEFECTO_MS;
}

/**
 * Cómo viaja a Postgres un parámetro que la base tipa como `date` (`${x}::date`). postgres.js, por
 * defecto, lo pasa por `new Date(x).toISOString()`, que revienta (`RangeError: Invalid time value`)
 * con una fecha antes de Cristo: la que `fechaPostgres` da a un `asOf` negativo (`0500-07-01 BC`).
 * Así, `/api/geom` por el camino general, `/api/ubicaciones` y el explorador con un año a. C. daban
 * 500 (la ruta vieja del histórico no, porque pasaba la fecha como texto: `${asOf}::text::date`).
 * Un texto va tal cual y lo lee Postgres, que entiende `YYYY-MM-DD` y `YYYY-MM-DD BC`; un `Date`,
 * como antes, por su ISO. Solo el serializador: lo que se LEE de una columna `date` no cambia.
 */
export function serializarFecha(x: unknown): string {
  return x instanceof Date ? x.toISOString() : String(x);
}

declare global {
  var _sql: ReturnType<typeof postgres> | undefined;
}

export const sql =
  globalThis._sql ??
  postgres(url ?? "postgres://test:test@localhost:5432/test", {
    // Cada conexión puede retener a la vez un resultado de decenas de MB (secciones de toda
    // España): el tope de conexiones es también el tope de memoria simultánea. Reciclarlas
    // cada media hora suelta la caché de planes y lo que haya crecido el backend.
    max: 8,
    idle_timeout: 30,
    max_lifetime: 60 * 30,
    connect_timeout: 10,
    // Parámetro de arranque de la sesión: vale para TODA sentencia de la conexión, también
    // las de `sql.begin`, y `RESET statement_timeout` vuelve a él.
    connection: { statement_timeout: statementTimeoutMs(process.env.DATAMAPS_DB_STATEMENT_TIMEOUT_MS) },
    types: {
      // Devolvemos bigint como number (asumimos que no superamos 2^53 en este dominio).
      bigint: { to: 20, from: [20], serialize: (x: bigint) => x.toString(), parse: (x: string) => Number(x) },
      // El parámetro `date` (OID 1082), ver `serializarFecha`. `from` vacío: no toca cómo se lee
      // una columna `date` (el `parse` no se usa).
      fecha: { to: 1082, from: [], serialize: serializarFecha, parse: (x: string) => x },
    },
  });

if (process.env.NODE_ENV !== "production") {
  globalThis._sql = sql;
}

/** Tope para las operaciones de mantenimiento que el operador lanza a mano. */
export const STATEMENT_TIMEOUT_MANTENIMIENTO = "5min";

/**
 * Ejecuta `fn` en una conexión reservada con otro `statement_timeout` y lo devuelve a su
 * valor al acabar. Para lo que NO puede ir en una transacción con `SET LOCAL` (un
 * `REFRESH MATERIALIZED VIEW CONCURRENTLY` que no debe retener el cerrojo de la
 * transacción que lo provoca). `RESET` vuelve al parámetro de arranque, no a «sin tope».
 */
export async function conStatementTimeout<T>(
  timeout: string,
  fn: (c: Awaited<ReturnType<typeof sql.reserve>>) => Promise<T>,
): Promise<T> {
  const c = await sql.reserve();
  try {
    await c`SELECT set_config('statement_timeout', ${timeout}, false)`;
    return await fn(c);
  } finally {
    try {
      await c`RESET statement_timeout`;
    } finally {
      c.release();
    }
  }
}
