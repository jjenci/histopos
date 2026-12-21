// @vitest-environment node
/**
 * postgres.js contra Postgres de verdad: una consulta que falla a mitad de sus filas no deja rota la
 * siguiente de su conexión. Sin el parche (`patches/postgres@3.4.9.patch`) el contador de filas se
 * quedaba en N y la consulta siguiente llegaba con N huecos delante: `[r]` era `undefined` y su fila,
 * la N-ésima. Así salían los 500 de `/api/ubicaciones` y `/api/geom` con la BD cargada (fase 3, C9e):
 * un `statement_timeout` mientras llegaba un resultado grande de otra ruta, y la siguiente lectura en
 * esa conexión (el contexto, `[ctx].elegida_ok`) caía en un TypeError.
 *
 * Con el controlador real y una sola conexión (`max: 1`), para que la consulta siguiente vaya por la
 * misma. Solo SELECT: `generate_series`, una división por cero provocada y `pg_sleep`.
 *
 * OPT-IN: `DATABASE_URL_POSTGRES_TEST=postgres://app_web:…@host/<bd>`; sin la variable (la suite
 * normal, el CI) se salta.
 */
import postgres from "postgres";
import { describe, expect, it } from "vitest";

const url = process.env.DATABASE_URL_POSTGRES_TEST;

/** Lo que importa de un resultado: su longitud, dónde está la primera fila y cuál es. */
const forma = (filas: readonly unknown[]) => ({ n: filas.length, primera: filas.findIndex((f) => f !== undefined), fila: filas[0] });

describe.skipIf(!url)("postgres.js tras un error a mitad de resultado (BD real)", { timeout: 60_000 }, () => {
  it("un error tras 5000 filas: la consulta siguiente llega entera, con su fila en el índice 0", async () => {
    const sql = postgres(url!, { max: 1, onnotice: () => {} });
    try {
      // La división por cero salta en la fila 5001, con 5000 ya enviadas.
      await expect(sql`SELECT i, 1 / (i - 5001) AS x FROM generate_series(1, 10000) i`).rejects.toMatchObject({ code: "22012" });
      expect(forma(await sql`SELECT 42 AS k`)).toEqual({ n: 1, primera: 0, fila: { k: 42 } });
      expect(forma(await sql`SELECT k FROM generate_series(1, 3) k`)).toEqual({ n: 3, primera: 0, fila: { k: 1 } });
    } finally {
      await sql.end({ timeout: 5 });
    }
  });

  it("un statement_timeout mientras llegan las filas: igual", async () => {
    const sql = postgres(url!, { max: 1, onnotice: () => {}, connection: { statement_timeout: 300 } });
    try {
      // 50 ms cada 1000 filas: el tope salta con unas 6000 ya enviadas.
      await expect(
        sql`SELECT i, pg_sleep(CASE WHEN i % 1000 = 0 THEN 0.05 ELSE 0 END) AS s FROM generate_series(1, 20000) i`,
      ).rejects.toMatchObject({ code: "57014" });
      expect(forma(await sql`SELECT 42 AS k`)).toEqual({ n: 1, primera: 0, fila: { k: 42 } });
    } finally {
      await sql.end({ timeout: 5 });
    }
  });
});
