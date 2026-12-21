// @vitest-environment node
/**
 * El parche de postgres.js (`patches/postgres@3.4.9.patch`, `patchedDependencies` de
 * pnpm-workspace.yaml) sigue aplicado en lo instalado. Sin él, una consulta que falla a mitad de sus
 * filas (un `statement_timeout` mientras llega un resultado grande) deja el contador de filas de la
 * conexión en N, y la consulta siguiente de esa conexión, de la ruta que sea, llega con N huecos
 * delante: `[r]` es `undefined` (un TypeError, 500) y en el JSON salen `null` (un 200 con datos
 * mal). Lo que se comprueba aquí es barato y no necesita BD: que el código instalado ponga el
 * contador a cero en ReadyForQuery en cada una de sus versiones (ESM, CJS y la de Cloudflare). El
 * comportamiento, contra Postgres de verdad: `postgresFilasBd.test.ts` (opt-in).
 *
 * Si falla tras subir de versión: mira si la nueva ya pone el contador a cero (y entonces quita el
 * parche y esta comprobación) o rehaz el parche para ella, y corre `postgresFilasBd.test.ts`.
 */
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import { describe, expect, it } from "vitest";

const require = createRequire(import.meta.url);
// `exports` no publica `package.json`: la raíz, desde la entrada CJS (`cjs/src/index.js`).
const raiz = path.resolve(path.dirname(require.resolve("postgres")), "../..");

/** El cuerpo de `ReadyForQuery` en `connection.js`, hasta la función siguiente. */
function readyForQuery(variante: string): string {
  const fuente = readFileSync(path.join(raiz, variante, "connection.js"), "utf8");
  const desde = fuente.indexOf("function ReadyForQuery(");
  expect(desde, `${variante}: sin ReadyForQuery`).toBeGreaterThan(-1);
  const hasta = fuente.indexOf("\n  function ", desde + 1);
  return fuente.slice(desde, hasta);
}

describe("el parche de postgres.js (contador de filas tras un error)", () => {
  it("la versión instalada es la del parche", () => {
    const { version } = JSON.parse(readFileSync(path.join(raiz, "package.json"), "utf8")) as { version: string };
    expect(version).toBe("3.4.9");
  });

  it.each(["src", "cjs/src", "cf/src"])("%s/connection.js: ReadyForQuery pone a cero el contador con el resultado", (variante) => {
    expect(readyForQuery(variante)).toMatch(/\n\s+result = new Result\(\)\n\s+rows = 0\n/);
  });
});
