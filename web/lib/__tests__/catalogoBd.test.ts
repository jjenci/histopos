/**
 * La foto comiteada del catálogo (`fixtures/catalogo-indicadores.json`, la que usa
 * `agregacionDorada.test.ts`) dice lo mismo que la BD, salvo la cabecera.
 *
 * OPT-IN: necesita la BD, así que solo corre con `CHECK_CATALOGO_DB=1` y un
 * `DATABASE_URL` real (mismo patrón que `metaDatoBd.test.ts`). Si falla, regenerar la
 * foto con `scripts/nucleo/foto-catalogo.mjs` y luego el dorado de agregación, y
 * revisar los dos diffs.
 */
import fs from "node:fs";
import path from "node:path";
import { describe, it, expect } from "vitest";
import { leerCatalogo, ordenarClaves } from "../../scripts/nucleo/foto-catalogo.mjs";

const conBd = process.env.CHECK_CATALOGO_DB === "1";

describe.skipIf(!conBd)("foto del catálogo frente a la BD", () => {
  it("fixtures/catalogo-indicadores.json es la BD de hoy", async () => {
    const { sql } = await import("@/lib/db");
    const foto = JSON.parse(
      fs.readFileSync(path.join(__dirname, "fixtures/catalogo-indicadores.json"), "utf8"),
    );
    delete foto.cabecera;
    expect(await leerCatalogo(sql)).toEqual(ordenarClaves(foto));
    await sql.end();
  });
});
