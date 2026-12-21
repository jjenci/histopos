// @vitest-environment node
//
// La regla de reparto de una elección (156) viaja con `getEleccion` en una consulta aparte.
// Una BD sin la 156 (`42P01`: no existe la tabla) tiene que seguir sirviendo la elección,
// con `regla: null`, igual que sin la tarea 11. La SQL se sustituye: el doble de `sql`
// responde según el texto de la consulta. (La LISTA, `/api/elections`, sale desde la fase 5
// de `elections.v_eleccion_periodo`, que ya trae la regla: `eleccionesAdaptador.test.ts`.)

import { beforeEach, describe, expect, it, vi } from "vitest";

const FILAS = [
  { id: "senado-2019-11-10", tipo: "senado", fecha: "2019-11-10", denominacion: "Senado 10N 2019",
    jurisdiccion_id: "ES-SE", pais: "ES", vueltas: 1, escanos_totales: 208, tiers: [1], pais_iso3: "ESP",
    sistema: "voto_limitado", camara: "Senado (eleccion directa)" },
  { id: "generales-2019-11-10", tipo: "generales", fecha: "2019-11-10", denominacion: "Generales 10N 2019",
    jurisdiccion_id: "ES-CD", pais: "ES", vueltas: 1, escanos_totales: 350, tiers: [1], pais_iso3: "ESP",
    sistema: "lista_pr", camara: "Congreso de los Diputados" },
];

const ESTADO: { reglas: "falta_tabla" | "otro_error" | unknown[] } = { reglas: "falta_tabla" };

function responder(texto: string): Promise<unknown> {
  if (texto.includes("regla_reparto")) {
    if (ESTADO.reglas === "falta_tabla") {
      return Promise.reject(Object.assign(new Error('relation "elections.regla_reparto" does not exist'), { code: "42P01" }));
    }
    if (ESTADO.reglas === "otro_error") return Promise.reject(Object.assign(new Error("boom"), { code: "57P01" }));
    return Promise.resolve(ESTADO.reglas);
  }
  if (texto.includes("FROM elections.eleccion e")) return Promise.resolve(FILAS.map((f) => ({ ...f })));
  return Promise.resolve([]);
}

// Un `sql` perezoso: cada plantilla es un fragmento que solo «consulta» si se espera. Así
// los fragmentos de módulo (`COLUMNAS_ELECCION`…) no disparan nada al importar.
type Frag = { texto: string; then: Promise<unknown>["then"] };
function textoDe(strings: TemplateStringsArray, vals: unknown[]): string {
  return strings.reduce((t, s, i) => {
    const v = vals[i - 1] as Partial<Frag> | undefined;
    return t + (i > 0 && v && typeof v === "object" && "texto" in v ? v.texto : i > 0 ? "?" : "") + s;
  }, "");
}
vi.mock("@/lib/db", () => {
  const sql = (strings: TemplateStringsArray, ...vals: unknown[]): Frag => {
    const texto = textoDe(strings, vals);
    return { texto, then: (ok, ko) => responder(texto).then(ok, ko) };
  };
  return { sql: Object.assign(sql, { json: (x: unknown) => x, begin: vi.fn() }) };
});

beforeEach(() => {
  ESTADO.reglas = "falta_tabla";
});

describe("regla de reparto de una elección", () => {
  it("sin la 156 (42P01) la elección sale, con regla null, y no falla", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const { getEleccion } = await import("@/lib/queries");
    const e = await getEleccion("senado-2019-11-10");
    expect(e?.id).toBe("senado-2019-11-10");
    expect(e?.regla).toBeNull();
    expect(warn).toHaveBeenCalled();
    warn.mockRestore();
  });

  it("con la 156, la elección lleva la suya fusionada por id", async () => {
    ESTADO.reglas = [
      { eleccion_id: "senado-2019-11-10", metodo: "voto_limitado", umbral_pct: null, umbral_ambito: null, magnitud_origen: "fija" },
      { eleccion_id: "generales-2019-11-10", metodo: "dhondt", umbral_pct: 0.03, umbral_ambito: "circunscripcion", magnitud_origen: "fija" },
    ];
    const { getEleccion } = await import("@/lib/queries");
    const se = await getEleccion("senado-2019-11-10");
    expect(se!.regla).toEqual({ metodo: "voto_limitado", umbral_pct: null, umbral_ambito: null, magnitud_origen: "fija" });
  });

  it("otro error de la BD no se traga", async () => {
    ESTADO.reglas = "otro_error";
    const { getEleccion } = await import("@/lib/queries");
    await expect(getEleccion("senado-2019-11-10")).rejects.toThrow("boom");
  });
});
