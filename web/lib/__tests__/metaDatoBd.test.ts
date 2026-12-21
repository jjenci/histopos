/**
 * El fixture de metadatos del dato (`fixtures/metaDato.json`, que `vitest.setup.ts` registra
 * para toda la suite) es lo que dice la BD: el mismo lector del servidor (`leerMetaDato`)
 * sobre la BD real devuelve exactamente ese bloque. Con él quedan vigilados contra la BD los
 * alias (`indicadores.indicador_alias`), las expresiones por defecto
 * (`indicador.expresion_defecto`), las reglas de agregación y las destacadas que la app lee
 * del registro: desde la fase 1 (A6) no tienen copia en código, así que este es el único
 * vínculo entre los tests y la BD.
 *
 * OPT-IN: necesita la BD, así que solo corre con `CHECK_META_DB=1` y un `DATABASE_URL` real
 * (en la verificación de cada despliegue que toque el catálogo). En la suite normal se salta.
 * Si falla, regenerar el fixture con `scripts/volcar-meta-dato.ts` y revisar el diff.
 */
import { describe, it, expect } from "vitest";
import fixture from "./fixtures/metaDato.json";

const conBd = process.env.CHECK_META_DB === "1";

describe.skipIf(!conBd)("el fixture de metadatos es la BD", () => {
  it("leerMetaDato() devuelve el bloque del fixture", async () => {
    const { sql } = await import("@/lib/db");
    const { leerMetaDato } = await import("@/lib/catalogo/metaDatoServidor");
    try {
      expect(await leerMetaDato()).toEqual(fixture);
    } finally {
      await sql.end();
    }
  });
});
