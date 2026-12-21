// @vitest-environment node
//
// El autocompletado por la escalera de la BD (fase 3, S7; desde la fase 4, D3, el de la ruta general) contra una BD
// real, OPT-IN: `DATABASE_URL_ROLLUP_TEST=postgres://…` (sin ella, se salta). Solo lee:
//   - la escalera que da la BD (España con el IGN: comunidad, provincia, municipio y sección; la
//     nación por su entidad; ni países ni divisiones del mapa mundial);
//   - sus aristas son, código a código, los pares hijo→padre de las tablas por nivel que usaba la
//     versión vieja (`geo.seccion_censal` … `geo.comunidad_autonoma`, copiados aquí tal cual), con
//     la comunidad sin provincias fuera, como antes;
//   - los valores: cada petición `completar=1` de la red de paridad (`peticiones.tsv`), servida
//     aquí por la ruta en proceso, da lo mismo que la build desplegada EN VIVO, en el mismo momento
//     (como `paridad.mjs cruzar`), con las reglas de `aprobadas.tsv`: mismos códigos, valores,
//     procedencia y entidad. Desde D3 (ronda 1) ya no contra `fixtures/paridad/viejo/`: un resumen
//     congelado se queda atrás con cada carga de datos (fallaba igual en `main`). Opt-in aparte:
//     `DM_ROLLUP_HOY=<base de la build desplegada>` (en el PC, `http://datamaps-web-prod:3000`, solo
//     GET y en serie); sin ella, ese caso se salta;
//   - con un `statement_timeout` de 1 ms el autocompletado falla entero (57014) y la ruta da 503
//     con `Retry-After`, sin filas.
//
// Receta en el PC (rol app_web, como prod):
//   docker run --rm --user 1001:1001 --network datamaps_net --env-file <repo>/.env \
//     --env-file <repo>/.env.web-prod -e HOME=/tmp -e CI=1 -e DM_ROLLUP_HOY=http://datamaps-web-prod:3000 \
//     -v <checkout>:/repo -w /repo/web node:22-alpine sh -c 'DATABASE_URL_ROLLUP_TEST="$DATABASE_URL" \
//     node_modules/.bin/vitest run lib/__tests__/rollupEscaleraBd.test.ts'

import { afterAll, describe, expect, it, vi } from "vitest";
import {
  aplicarAprobadas,
  cruzarRespuestas,
  leerAprobadas,
  leerPeticiones,
  pedirConReintentos,
  textoDiferencia,
  urlDe,
} from "../../scripts/nucleo/paridad.mjs";

const urlBd = process.env.DATABASE_URL_ROLLUP_TEST;
/** La build desplegada con la que se compara en vivo (opt-in aparte). */
const hoy = process.env.DM_ROLLUP_HOY;

vi.mock("@/lib/db", async (importOriginal) => {
  if (process.env.DATABASE_URL_ROLLUP_TEST) process.env.DATABASE_URL = process.env.DATABASE_URL_ROLLUP_TEST;
  return importOriginal();
});

/** Los pares de la versión vieja (la `ESCALERA` de `lib/queries.ts` hasta S7), tal cual. */
const paresViejos = (sql: typeof import("@/lib/db").sql) => sql`
  SELECT trim(s.codigo_ine) AS hijo, 'seccion'::text AS hijo_nivel, trim(m.codigo_ine) AS padre
    FROM geo.seccion_censal s
    JOIN geo.municipio m ON m.id = s.municipio_id AND m.deleted_at IS NULL
   WHERE s.deleted_at IS NULL
  UNION ALL
  SELECT trim(m.codigo_ine), 'municipio', trim(p.codigo_ine)
    FROM geo.municipio m
    JOIN geo.provincia p ON p.id = m.provincia_id AND p.deleted_at IS NULL
   WHERE m.deleted_at IS NULL
  UNION ALL
  SELECT trim(p.codigo_ine), 'provincia', trim(ca.codigo)
    FROM geo.provincia p
    JOIN geo.comunidad_autonoma ca ON ca.id = p.ca_id AND ca.deleted_at IS NULL
   WHERE p.deleted_at IS NULL
  UNION ALL
  SELECT trim(ca.codigo), 'ccaa', 'ES'
    FROM geo.comunidad_autonoma ca
   WHERE ca.deleted_at IS NULL
     AND EXISTS (SELECT 1 FROM geo.provincia p WHERE p.ca_id = ca.id AND p.deleted_at IS NULL)`;

// Las consultas de verdad, en frío, tardan segundos (el autocompletado de la renta, ~5 s).
describe.skipIf(!urlBd)("autocompletado por la escalera · BD real", { timeout: 300_000 }, () => {
  afterAll(async () => {
    const { sql } = await import("@/lib/db");
    await sql.end();
  });

  it("la escalera: España con el IGN, cuatro peldaños y la nación por su entidad; ni países ni divisiones", async () => {
    const { leerEscalerasBd, peldanosDe, nivelesBajo } = await import("@/lib/territorios/escaleraDato");
    const { sql } = await import("@/lib/db");
    const escaleras = await leerEscalerasBd();
    const [espana] = await sql<{ id: number }[]>`SELECT geo.ubicacion_de('iso_3166_1_alpha3:ESP') AS id`;
    expect(escaleras.map((e) => [e.ambito, e.cartografia, e.profundidad, e.niveles])).toEqual([
      [espana.id, "ign_es", 0, ["ccaa", "provincia", "municipio", "seccion"]],
    ]);
    expect(escaleras[0].propios).toContain("nacional");
    expect(escaleras[0].propios).not.toContain("pais");
    for (const nivel of ["pais", "adm1", "adm2", "subregion", "circunscripcion", "mesa"]) {
      expect(peldanosDe(escaleras, nivel), nivel).toEqual([]);
    }
    expect(peldanosDe(escaleras, "nacional").map((p) => p.k)).toEqual([0]);
    expect(nivelesBajo(peldanosDe(escaleras, "provincia"))).toEqual(["municipio", "seccion"]);
  });

  it("sus aristas son, código a código, los pares de las tablas por nivel (sin la comunidad sin provincias)", async () => {
    const { leerEscalerasBd, aristaDe } = await import("@/lib/territorios/escaleraDato");
    const { sql } = await import("@/lib/db");
    const [e] = await leerEscalerasBd();
    // Las aristas de todos los peldaños, con el suyo (`k`), como las sube el autocompletado.
    let aristas = sql`SELECT NULL::bigint AS hijo, NULL::int AS k, NULL::bigint AS padre WHERE false`;
    for (let k = 1; k <= e.niveles.length; k++) {
      aristas = sql`${aristas} UNION ALL SELECT a.hijo, ${k}::int, a.padre FROM (${aristaDe(e, k)}) a`;
    }
    // El código de cada entidad en el esquema del nivel de su peldaño (k = 0: el de la nación).
    const filas = await sql<{ lado: string; hijo_nivel: string; n: number }[]>`
      WITH peldano AS (
        SELECT * FROM unnest(${["nacional", ...e.niveles]}::text[]) WITH ORDINALITY AS x(nivel, orden)
      ), nuevo AS (
        SELECT kh.codigo AS hijo, ph.nivel AS hijo_nivel, kp.codigo AS padre
          FROM (${aristas}) a
          JOIN peldano ph ON ph.orden = a.k + 1
          JOIN peldano pp ON pp.orden = a.k
          JOIN indicadores.nivel_esquema eh ON eh.nivel = ph.nivel
          JOIN indicadores.nivel_esquema ep ON ep.nivel = pp.nivel
          JOIN geo.entidad_codigo kh ON kh.entidad_id = a.hijo AND kh.esquema = eh.esquema
                                    AND kh.vigencia @> current_date
          JOIN geo.entidad_codigo kp ON kp.entidad_id = a.padre AND kp.esquema = ep.esquema
                                    AND kp.vigencia @> current_date
      ), viejo AS (${paresViejos(sql)})
      SELECT 'solo_viejo' AS lado, hijo_nivel, count(*)::int AS n
        FROM (SELECT * FROM viejo EXCEPT ALL SELECT * FROM nuevo) x GROUP BY 1, 2
      UNION ALL
      SELECT 'solo_nuevo', hijo_nivel, count(*)::int
        FROM (SELECT * FROM nuevo EXCEPT ALL SELECT * FROM viejo) x GROUP BY 1, 2
      UNION ALL
      SELECT 'nuevo', hijo_nivel, count(*)::int FROM nuevo GROUP BY 1, 2
      ORDER BY 1, 2`;
    expect(filas.filter((f) => f.lado !== "nuevo")).toEqual([]);
    expect(Object.fromEntries(filas.map((f) => [f.hijo_nivel, f.n]))).toEqual({
      ccaa: 19, provincia: 52, municipio: 8132, seccion: 36446,
    });
  });

  // Dos lados por petición, en serie (la desplegada, de una en una): más que los 300 s del resto.
  it.skipIf(!hoy)("cada petición completar=1 de la red de paridad da lo mismo que la build desplegada, en vivo", { timeout: 2_400_000 }, async () => {
    const { NextRequest } = await import("next/server");
    const { GET } = await import("@/app/api/indicadores/route");
    const peticiones = leerPeticiones().filter((p) => p.ruta.startsWith("/api/indicadores?") && /[?&]completar=1(&|$)/.test(p.ruta));
    expect(peticiones.length).toBeGreaterThanOrEqual(20);
    const todas = [];
    for (const p of peticiones) {
      // Las dos a la vez (la de la build desplegada, en serie, y la de aquí, en proceso): los mismos datos.
      const desplegada = await pedirConReintentos(hoy!, p);
      expect(desplegada.estado, `${p.id}: ${desplegada.error ?? ""}`).toBeGreaterThan(0);
      const r = await GET(new NextRequest(urlDe(p.ruta, "http://x")));
      // Como `paridad.mjs cruzar`: los dos lados con el mismo resumen (el del dato) y la misma comparación.
      const aqui = { estado: r.status, cabeceras: r.headers, cuerpo: await r.json() };
      todas.push(...cruzarRespuestas(p, desplegada, aqui).difs);
    }
    const { pendientes } = aplicarAprobadas(todas, leerAprobadas());
    expect(pendientes.map(textoDiferencia)).toEqual([]);
  });

  it("la misma petición da el mismo cuerpo (y la misma ETag), hasta el último dígito de las sumas", async () => {
    const { NextRequest } = await import("next/server");
    const { GET } = await import("@/app/api/indicadores/route");
    // Sumas de importes con céntimos a dos y tres saltos: el orden de la suma cambia el último dígito.
    for (const ruta of [
      "/api/indicadores?completar=1&indicador=deuda_viva_municipal&nivel=ccaa",
      "/api/indicadores?completar=1&indicador=presupuesto&nivel=nacion",
      '/api/indicadores?completar=1&dim={"normalizacion":"per_capita"}&indicador=renta&nivel=ccaa',
    ]) {
      const [a, b] = await Promise.all([1, 2].map(() => GET(new NextRequest(urlDe(ruta, "http://x")))));
      expect(a.headers.get("etag"), ruta).toBe(b.headers.get("etag"));
      const cuerpo = await a.text();
      expect(cuerpo, ruta).toBe(await b.text());
      // Lo observado y luego lo reconstruido, cada parte por código.
      const items = (JSON.parse(cuerpo) as { items: { clave: string; procedencia?: unknown }[] }).items;
      const clave = (i: { clave: string; procedencia?: unknown }) => `${i.procedencia ? 1 : 0}${i.clave}`;
      expect(items.map(clave), ruta).toEqual(items.map(clave).sort());
    }
  });

  it("con un statement_timeout de 1 ms: el autocompletado falla entero y la ruta da 503 con Retry-After, sin filas", async () => {
    // Otro cliente con el tope de la sesión a 1 ms (el `statement_timeout` de `lib/db.ts`), y los
    // módulos que lo usan cargados de nuevo con él.
    const postgres = (await import("postgres")).default;
    // Sin `fetch_types`: la lectura de los tipos de array al conectar también caería por el tope.
    const corto = postgres(urlBd!, { max: 2, fetch_types: false, connection: { statement_timeout: 1 } });
    vi.resetModules();
    vi.doMock("@/lib/db", async () => ({ ...(await vi.importActual<object>("@/lib/db")), sql: corto }));
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    try {
      // La reconstrucción de la ruta general (fase 4, D3: antes `getObservacionesRollup`, fuera).
      const { servirIndicadores } = await import("@/lib/datos/adaptadorIndicadores");
      const dims = { normalizacion: "per_capita" };
      await expect(servirIndicadores({ indicador: "renta", nivel: "provincia", dimensiones: dims, completar: true, procedencia: false, entidad: false }))
        .rejects.toMatchObject({ code: "57014" });
      const { NextRequest } = await import("next/server");
      const { GET } = await import("@/app/api/indicadores/route");
      const r = await GET(new NextRequest(urlDe(
        `/api/indicadores?completar=1&dim=${JSON.stringify(dims)}&indicador=renta&nivel=provincia`, "http://x")));
      expect(r.status).toBe(503);
      expect(r.headers.get("retry-after")).toBe("5");
      expect(r.headers.get("cache-control")).toBe("no-store");
      expect(await r.json()).not.toHaveProperty("items");
    } finally {
      error.mockRestore();
      vi.doUnmock("@/lib/db");
      await corto.end();
    }
  });
});
