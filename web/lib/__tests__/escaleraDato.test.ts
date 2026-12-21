// @vitest-environment node
//
// La escalera del autocompletado (`lib/territorios/escaleraDato.ts`, fase 3, S7) sin BD: qué
// peldaño ocupa cada nivel del dato, de qué niveles se reconstruye, cómo se lee de la BD (con la
// BD doblada) y que un segundo país con su cartografía no necesita nada de la app. Los nombres
// de nivel de aquí son datos de prueba, no de la app.

import { beforeEach, describe, expect, it, vi } from "vitest";

const bd = vi.hoisted(() => ({
  filas: [] as unknown[],
  error: null as null | { code: string },
  consultas: [] as string[],
}));

vi.mock("@/lib/db", () => {
  const sql = (strings: TemplateStringsArray) => {
    bd.consultas.push(strings.join("?"));
    return bd.error ? Promise.reject(Object.assign(new Error("caída"), bd.error)) : Promise.resolve(bd.filas);
  };
  return { sql };
});

import {
  EscaleraNoDisponibleError,
  type EscaleraDato,
  leerEscaleras,
  leerEscalerasBd,
  nivelDelPeldano,
  nivelesBajo,
  olvidarEscaleras,
  peldanosDe,
} from "@/lib/territorios/escaleraDato";

const ESPANA: EscaleraDato = {
  ambito: 1, cartografia: "ign", profundidad: 0,
  propios: ["nacional"], niveles: ["ccaa", "provincia", "municipio", "seccion"],
};
// Un segundo país con su cartografía: sus niveles del dato son otros y la app no los conoce.
const OTRO: EscaleraDato = {
  ambito: 2, cartografia: "otra", profundidad: 0,
  propios: ["nacional"], niveles: ["region_x", "comarca_x"],
};

describe("peldaños y niveles de debajo", () => {
  it("cada nivel del dato, en su peldaño; lo que no está en ninguna escalera no se autocompleta", () => {
    expect(peldanosDe([ESPANA], "nacional").map((p) => p.k)).toEqual([0]);
    expect(peldanosDe([ESPANA], "provincia").map((p) => p.k)).toEqual([2]);
    expect(peldanosDe([ESPANA], "seccion").map((p) => p.k)).toEqual([4]);
    expect(peldanosDe([ESPANA], "pais")).toEqual([]);
    expect(nivelDelPeldano(ESPANA, 3)).toBe("municipio");
  });

  it("de dónde se reconstruye: los peldaños de debajo, del más cercano al más hondo", () => {
    expect(nivelesBajo(peldanosDe([ESPANA], "nacional"))).toEqual(["ccaa", "provincia", "municipio", "seccion"]);
    expect(nivelesBajo(peldanosDe([ESPANA], "municipio"))).toEqual(["seccion"]);
    expect(nivelesBajo(peldanosDe([ESPANA], "seccion"))).toEqual([]);
  });

  it("un segundo país con su escalera: su nación y sus niveles salen solos, intercalados por hondura", () => {
    const ambas = [ESPANA, OTRO];
    expect(peldanosDe(ambas, "nacional").map((p) => p.escalera.ambito)).toEqual([1, 2]);
    expect(nivelesBajo(peldanosDe(ambas, "nacional"))).toEqual([
      "ccaa", "region_x", "provincia", "comarca_x", "municipio", "seccion",
    ]);
    expect(peldanosDe(ambas, "comarca_x").map((p) => [p.escalera.ambito, p.k])).toEqual([[2, 2]]);
  });
});

describe("leer las escaleras de la BD", () => {
  beforeEach(() => {
    olvidarEscaleras();
    bd.error = null;
    bd.consultas.length = 0;
  });

  it("de `geo.ambito_cartografia` y `geo.nivel_local`: peldaños contiguos desde el primero", async () => {
    const hay_nivel_dato = true;
    bd.filas = [
      { hay_nivel_dato, ambito: 1, cartografia: "ign", profundidad: 0, rel: [1, 2, 3, 4], niveles: ESPANA.niveles, propios: ["nacional"] },
      // Un hueco corta la escalera: sin nivel del dato en el 2 no hay con qué rellenarlo.
      { hay_nivel_dato, ambito: 2, cartografia: "otra", profundidad: 0, rel: [1, 3], niveles: ["a", "c"], propios: [] },
      // Sin profundidad en su cartografía, o sin ningún peldaño, no hay escalera.
      { hay_nivel_dato, ambito: 3, cartografia: "x", profundidad: null, rel: [1], niveles: ["a"], propios: [] },
      { hay_nivel_dato, ambito: 4, cartografia: "y", profundidad: 0, rel: [], niveles: [], propios: ["nacional"] },
    ];
    expect(await leerEscalerasBd()).toEqual([
      ESPANA,
      { ambito: 2, cartografia: "otra", profundidad: 0, propios: [], niveles: ["a"] },
    ]);
    const [q] = bd.consultas;
    expect(q).toMatch(/FROM geo\.ambito_cartografia a/);
    expect(q).toMatch(/geo\.nivel_local l/);
    expect(q).toMatch(/l\.nivel_dato IS NOT NULL/);
    // Lo propio del ámbito: lo nombran y no es el nivel de ningún `nivel_local` (el `pais` del mundo).
    expect(q).toMatch(/NOT EXISTS \(SELECT 1 FROM geo\.nivel_local l WHERE l\.nivel_dato = ne\.nivel\)/);
  });

  it("niveles del dato declarados y ninguna escalera: configuración rota, lanza (no «nada que autocompletar»)", async () => {
    // Sin la fila (España, ign_es) de geo.ambito_cartografia: la consulta da una fila sin ámbito.
    const sinAmbito = { hay_nivel_dato: true, ambito: null, cartografia: null, profundidad: null, rel: null, niveles: null, propios: null };
    bd.filas = [sinAmbito];
    await expect(leerEscalerasBd()).rejects.toBeInstanceOf(EscaleraNoDisponibleError);
    // Con ámbito pero sin ningún peldaño que valga, igual.
    bd.filas = [{ hay_nivel_dato: true, ambito: 1, cartografia: "ign", profundidad: 0, rel: [2], niveles: ["b"], propios: [] }];
    await expect(leerEscalerasBd()).rejects.toBeInstanceOf(EscaleraNoDisponibleError);
    // Y no se guarda: la siguiente lectura vuelve a la BD.
    await expect(leerEscaleras()).rejects.toBeInstanceOf(EscaleraNoDisponibleError);
    await expect(leerEscaleras()).rejects.toBeInstanceOf(EscaleraNoDisponibleError);
    expect(bd.consultas).toHaveLength(4);
    // Una BD sin niveles del dato (sin niveles-load) no tiene escaleras ni nada que autocompletar.
    bd.filas = [{ ...sinAmbito, hay_nivel_dato: false }];
    expect(await leerEscalerasBd()).toEqual([]);
    expect(bd.consultas.at(-1)).toMatch(/EXISTS \(SELECT 1 FROM geo\.nivel_local l WHERE l\.nivel_dato IS NOT NULL\)/);
  });

  it("con memoria: una lectura vale para muchas peticiones; un fallo sube y no se guarda", async () => {
    bd.filas = [{ hay_nivel_dato: true, ambito: 1, cartografia: "ign", profundidad: 0, rel: [1], niveles: ["ccaa"], propios: [] }];
    bd.error = { code: "57014" };
    await expect(leerEscaleras()).rejects.toMatchObject({ code: "57014" });
    bd.error = null;
    await leerEscaleras();
    await leerEscaleras();
    expect(bd.consultas).toHaveLength(2);
  });
});
