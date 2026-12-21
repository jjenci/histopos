// Las vistas de detalle guardadas (`analysis.saved_view`, tipo `frontera`): forma nueva con la clave
// de cada ubicación, ida y vuelta, y lectura de la forma vieja sin cambiar lo que recibe el store
// (generalización, fase 7, NIV-70).
import { describe, expect, it } from "vitest";
import {
  fronteraParaAplicar,
  fronteraParaGuardar,
  leerFronteraGuardada,
} from "@/lib/core/fronteraGuardada";
import { leerClave } from "@/lib/core/clave";

// Las DOS filas reales de tipo `frontera` de la BD del PC, copiadas el 2026-12-08 de
//   SELECT id, label, payload FROM analysis.saved_view WHERE kind = 'frontera';
// (pruebas de humo de junio de 2026, las dos con `deleted_at`).
const FILAS_REALES = [
  { id: "f256e6c4-9aae-49ba-92b6-8007021cc632", label: "_smoke_test_", payload: { colapsadas: ["09"], expandidas: ["03"] } },
  { id: "91f8e669-a75f-479e-bea4-12e0ca04beff", label: "_cont_check_", payload: { colapsadas: ["09"], expandidas: ["03"] } },
];

describe("fronteras guardadas con la forma vieja", () => {
  it.each(FILAS_REALES)("la fila $label llega al store igual que antes, en cualquier vista", ({ payload }) => {
    const g = leerFronteraGuardada(payload);
    expect(g.v).toBeUndefined();
    // Antes: `setFrontera(payload.expandidas, payload.colapsadas)` tal cual.
    for (const [nivel, padre] of [["provincia", "ccaa"], ["ccaa", "nacion"], ["municipio", "provincia"], ["2", "1"]] as const) {
      expect(fronteraParaAplicar(g, nivel, padre)).toEqual({ expandidas: ["03"], colapsadas: ["09"] });
    }
  });

  it("lee defensivamente lo que no son listas de textos", () => {
    expect(leerFronteraGuardada(null)).toEqual({ expandidas: [], colapsadas: [] });
    expect(leerFronteraGuardada({ expandidas: ["03", 4, null], colapsadas: "09" })).toEqual({ expandidas: ["03"], colapsadas: [] });
    // Un `v: 2` sin nivel no es la forma nueva: se lee como vieja (tal cual).
    expect(leerFronteraGuardada({ v: 2, expandidas: ["provincia:03"] }).v).toBeUndefined();
  });
});

describe("fronteras guardadas con la forma nueva", () => {
  const store = {
    expandidas: ["03", "id:566721", "municipio:28079", "VIR:abc"],
    colapsadas: ["09", "id:12"],
  };

  it("cada miembro se guarda con la clave de su ubicación y el nivel de la vista", () => {
    const g = fronteraParaGuardar(store, "provincia", "ccaa");
    expect(g).toEqual({
      v: 2,
      nivel: "provincia",
      nivelPadre: "ccaa",
      expandidas: ["provincia:03", "id:566721", "municipio:28079", "VIR:abc"],
      colapsadas: ["ccaa:09", "id:12"],
    });
    // Todo lo que era un código suelto es ahora una clave con la forma de `clave.ts`.
    expect(leerClave(g.expandidas[0])).toEqual({ clave: "provincia:03", prefijo: "provincia", codigo: "03" });
    expect(leerClave(g.colapsadas[0])).toEqual({ clave: "ccaa:09", prefijo: "ccaa", codigo: "09" });
  });

  it("ida y vuelta por la BD (JSON) en la misma vista devuelve lo mismo al store", () => {
    const enBd = JSON.parse(JSON.stringify(fronteraParaGuardar(store, "provincia", "ccaa")));
    expect(fronteraParaAplicar(leerFronteraGuardada(enBd), "provincia", "ccaa")).toEqual(store);
  });

  it("aplicada en otra vista no confunde los códigos de un nivel con los de otro", () => {
    const g = fronteraParaGuardar({ expandidas: ["09"], colapsadas: ["09"] }, "provincia", "ccaa");
    // Burgos (provincia 09) y Cataluña (comunidad 09): en la vista de comunidades, ninguno es «09».
    const enCcaa = fronteraParaAplicar(g, "ccaa", "nacion");
    expect(enCcaa.expandidas).toEqual(["provincia:09"]);
    expect(enCcaa.colapsadas).toEqual(["ccaa:09"]);
  });

  it("un nivel sin forma de prefijo (servido, por profundidad) o sin padre deja el código tal cual", () => {
    const g = fronteraParaGuardar({ expandidas: ["id:5", "07"], colapsadas: ["09"] }, "2", null);
    expect(g.expandidas).toEqual(["id:5", "07"]);
    expect(g.colapsadas).toEqual(["09"]);
    expect(fronteraParaAplicar(g, "2", null)).toEqual({ expandidas: ["id:5", "07"], colapsadas: ["09"] });
  });
});
