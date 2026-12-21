/**
 * Vuelca los metadatos del dato (`lib/core/metaDato.ts`) de la BD a
 * `lib/__tests__/fixtures/metaDato.json`, que `vitest.setup.ts` registra para toda la suite: los
 * tests y el CI, que no tienen BD, ven lo mismo que serviría `/api/indicadores?meta=1`.
 *
 * Usa el mismo lector que el servidor (`leerMetaDato`), así que el fichero es exactamente el
 * bloque servido. Solo SELECT. Se regenera cuando una migración cambia reglas, alias,
 * expresiones por defecto o destacadas.
 *
 * Uso, desde `web/` y sin leer credenciales (Docker las pasa a `DATABASE_URL`):
 *   docker run --rm --user 1001:1001 -e HOME=/tmp --network datamaps_net \
 *     --env-file <repo>/.env --env-file <repo>/.env.web-prod \
 *     -v <checkout>:/repo -w /repo/web node:22-alpine \
 *     node --experimental-strip-types --import ./scripts/marca/registrar.mjs scripts/volcar-meta-dato.ts
 * Después, `vitest run` y revisar el diff del JSON.
 */
import { writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
// Relativos: Node no resuelve `@/` (el hook de `registrar.mjs` añade el `.ts`).
import { sql } from "../lib/db";
import { leerMetaDato } from "../lib/catalogo/metaDatoServidor";

const RUTA = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../lib/__tests__/fixtures/metaDato.json");

async function main(): Promise<void> {
  try {
    const meta = await leerMetaDato();
    const texto = `${JSON.stringify(meta, null, 2)}\n`;
    writeFileSync(RUTA, texto);
    const conRegla = Object.values(meta.indicadores).filter((m) => m.regla).length;
    console.log(
      `${path.relative(process.cwd(), RUTA)}: ${texto.length} bytes · reglasEnBd=${meta.reglasEnBd} · ` +
        `${Object.keys(meta.indicadores).length} indicadores (${conRegla} con regla) · ` +
        `${meta.ejes.length} valores de eje · ${meta.expresiones.length} reglas por expresión · ` +
        `${Object.keys(meta.alias).length} alias · destacadas ${meta.destacadas === null ? "sin tabla" : meta.destacadas.length} · ` +
        `JSON servido ${JSON.stringify(meta).length} bytes`,
    );
  } finally {
    await sql.end();
  }
}

await main();
