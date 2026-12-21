// @vitest-environment node
/**
 * El catálogo electoral (`servidor/catalogo.ts`, fase 5, P3a) contra una BD real, OPT-IN. Lo que se
 * llama es la función de la app, no SQL copiado.
 *
 *  - `DATABASE_URL_CATALOGO_TEST` (el rol de la web, `app_web`; solo lee; la BD en la 181 o después):
 *    la lista de elecciones rehecha de la parte `periodos` de `/api/catalogo` (`eleccionesDeCatalogo`:
 *    desde P11, lo que leen `useElecciones` y la cinta) da, byte a byte, la respuesta de `/api/elections`
 *    grabada de producción (`fixtures/catalogo/elections-hoy.json`, `datamaps-web-prod` prod-f047939,
 *    2026-12-06; la ruta se borró en P11). Y las tres lecturas contestan con permisos de `app_web`.
 *  - Con `GRABAR_CATALOGO=1` además regraba las filas tal como las devuelve la BD
 *    (`fixtures/catalogo/filas-*.json`), las que usan sin BD `catalogoElectoral.test.ts` y
 *    `eleccionesAdaptador.test.ts`.
 *
 * Receta en el PC: `docker run --rm --cpus 4 --user 1001:1001 --network datamaps_net --env-file
 * <repo>/.env --env-file <repo>/.env.web-prod -e HOME=/tmp [-e GRABAR_CATALOGO=1]
 * -v <checkout>:/repo -w /repo/web node:22-alpine sh -c 'DATABASE_URL_CATALOGO_TEST="$DATABASE_URL"
 * node_modules/.bin/vitest run lib/dominios/electoral/__tests__/catalogoElectoralBd.test.ts'`.
 */
import { readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { afterAll, describe, expect, it } from "vitest";

const url = process.env.DATABASE_URL_CATALOGO_TEST;
const DIR = path.join(__dirname, "../../../__tests__/fixtures/catalogo");

if (url) process.env.DATABASE_URL = url;

describe.skipIf(!url)("catálogo electoral contra la BD (opt-in)", { timeout: 60_000 }, () => {
  afterAll(async () => {
    const { sql } = await import("@/lib/db");
    await sql.end({ timeout: 5 });
  });

  it("la lista de elecciones desde el catálogo = la respuesta de /api/elections de producción, byte a byte", async () => {
    const { GET } = await import("@/app/api/catalogo/route");
    const { NextRequest } = await import("next/server");
    const { eleccionesDeCatalogo } = await import("../catalogo");
    const r = await GET(new NextRequest("http://x/api/catalogo?dominio=electoral&partes=periodos,vocabulario,familias"));
    const catalogo = ((await r.json()) as { dominios: { electoral: Parameters<typeof eleccionesDeCatalogo>[0] } }).dominios.electoral;
    const hoy = readFileSync(path.join(DIR, "elections-hoy.json"), "utf8");
    expect(JSON.stringify(eleccionesDeCatalogo(catalogo))).toBe(hoy);
  });

  it("las lecturas contestan (y se graban con GRABAR_CATALOGO=1)", async () => {
    const { leerPeriodos, leerPartidos } = await import("../servidor/catalogo");
    const { sql } = await import("@/lib/db");
    const [periodos, vocabulario, partidos] = await Promise.all([
      leerPeriodos({ niveles: true }),
      sql`SELECT v.tipo, v.clave, v.rotulo, v.motor FROM elections.vocabulario v ORDER BY v.tipo, v.orden`,
      leerPartidos(),
    ]);
    expect(periodos.length).toBeGreaterThan(0);
    expect(vocabulario.length).toBeGreaterThan(0);
    expect(partidos.length).toBeGreaterThan(0);
    if (process.env.GRABAR_CATALOGO === "1") {
      const escribir = (n: string, x: unknown) => writeFileSync(path.join(DIR, n), JSON.stringify(x, null, 1) + "\n");
      escribir("filas-periodo.json", periodos);
      escribir("filas-vocabulario.json", [...vocabulario]);
      // Los partidos de una jurisdicción bastan para los tests sin BD.
      escribir("filas-partido.json", partidos.slice(0, 12));
    }
  });
});
