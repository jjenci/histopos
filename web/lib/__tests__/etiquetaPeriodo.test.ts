// La gramática de las etiquetas de periodo (fase 4, D11b): `lib/core/etiquetaPeriodo.ts`, el único sitio
// que lee su texto; el año de cada periodo de las listas del catálogo, en tramos (`aniosDelCatalogo.ts`);
// las listas del catálogo ordenadas con ese año (`lib/core/serie.ts`); y que el cliente lee del catálogo
// los niveles territoriales (fleco de D11a).
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  anioDeEtiqueta,
  anioDeEtiquetaAnual,
  anioParaOrdenar,
  esEtiquetaDeAnio,
  esEtiquetaDeDia,
  etiquetaSubanual,
  ordenarConAnio,
  partesParaRotulo,
} from "@/lib/core/etiquetaPeriodo";
import { aniosDeTramos, tramosDeAnios } from "@/lib/core/aniosDelCatalogo";
import { periodosDe, periodosDeLaSerie, periodosDeNivel, periodosElegibles } from "@/lib/core/serie";
import { consultaCatalogo, consultaFicha } from "@/lib/query/consultaCatalogo";
import type { IndicadorDisponible, IndicadorNivel } from "@/lib/types";

describe("anioDeEtiqueta (antes anioDePeriodo, de resolucionFuente)", () => {
  it("saca el año de todas las etiquetas de la ingesta", () => {
    expect(anioDeEtiqueta("2024")).toBe(2024);
    expect(anioDeEtiqueta("2024-M06")).toBe(2024);
    expect(anioDeEtiqueta("2024-T2")).toBe(2024);
    expect(anioDeEtiqueta("2024-S1")).toBe(2024);
    expect(anioDeEtiqueta("2024-06-30")).toBe(2024);
    expect(anioDeEtiqueta("730")).toBe(730);
    expect(anioDeEtiqueta("1")).toBe(1);
  });
  it("lee los años antes de Cristo, con o sin subperiodo", () => {
    expect(anioDeEtiqueta("-500")).toBe(-500);
    expect(anioDeEtiqueta("-44-M03")).toBe(-44);
    expect(esEtiquetaDeAnio("-500")).toBe(true);
  });
  it("los subperiodos de siempre no cambian", () => {
    expect(anioDeEtiqueta("2021-03")).toBe(2021);
    // Sin guion no son etiquetas de la ingesta: siguen sin año, como antes.
    expect(anioDeEtiqueta("2021Q1")).toBeNull();
    expect(anioDeEtiqueta("2021M03")).toBeNull();
    expect(anioDeEtiqueta("-")).toBeNull();
    expect(anioDeEtiqueta("--5")).toBeNull();
  });
  it("devuelve null para lo que no es un periodo", () => {
    expect(anioDeEtiqueta("")).toBeNull();
    expect(anioDeEtiqueta(null)).toBeNull();
    expect(anioDeEtiqueta("ultimo")).toBeNull();
    expect(anioDeEtiqueta("20245")).toBeNull();
  });
  it("esEtiquetaDeAnio separa el año de sus subperiodos", () => {
    expect(esEtiquetaDeAnio("2024")).toBe(true);
    expect(esEtiquetaDeAnio("730")).toBe(true);
    expect(esEtiquetaDeAnio("2024-M06")).toBe(false);
    expect(esEtiquetaDeAnio(null)).toBe(false);
  });
});

describe("las formas de la gramática", () => {
  it("año a secas, semestre/trimestre/mes con sus cifras, día", () => {
    expect(anioDeEtiquetaAnual("-500")).toBe(-500);
    expect(anioDeEtiquetaAnual("0730")).toBe(730);
    expect(anioDeEtiquetaAnual("2024-M01")).toBeNull();
    expect(etiquetaSubanual("2024-M06")).toEqual({ anio: 2024, frecuencia: "mensual", n: 6, cifras: 2 });
    expect(etiquetaSubanual("-44-T2")).toEqual({ anio: -44, frecuencia: "trimestral", n: 2, cifras: 1 });
    expect(etiquetaSubanual("2024-S1")).toEqual({ anio: 2024, frecuencia: "semestral", n: 1, cifras: 1 });
    expect(etiquetaSubanual("2024-Q1")).toBeNull();
    expect(esEtiquetaDeDia("2024-06-03")).toBe(true);
    expect(esEtiquetaDeDia("-0044-03-15")).toBe(true);
    expect(esEtiquetaDeDia("730-06-03")).toBe(false);
    expect(anioParaOrdenar("999")).toBe(999);
    expect(anioParaOrdenar("x")).toBeNull();
  });
  it("las partes del rótulo corto: solo con el año de cuatro cifras y sin signo", () => {
    expect(partesParaRotulo("2024-M12")).toEqual({ tipo: "mes", anio: "2024", mes: "12" });
    expect(partesParaRotulo("2026-09-28")).toEqual({ tipo: "dia", anio: "2026", mes: "09", dia: "28" });
    expect(partesParaRotulo("730-M01")).toBeNull();
    expect(partesParaRotulo("2024")).toBeNull();
  });
  it("ordenarConAnio: el año manda, a igual año (o sin año) la etiqueta; sin repetidos", () => {
    const con = (ps: [string, number | null][]) => ps.map(([periodo, anio]) => ({ periodo, anio }));
    expect(ordenarConAnio(con([["2024-M02", 2024], ["999", 999], ["2024", 2024], ["2024-M02", 2024], ["1", 1]]))).toEqual(["1", "999", "2024", "2024-M02"]);
    expect(ordenarConAnio(con([["b", null], ["a", 5]]))).toEqual(["a", "b"]);
  });
});

describe("los años del catálogo en tramos", () => {
  it("ida y vuelta: anual seguido, mensual incompleto, huecos, a. C. (sin año 0), sin año", () => {
    const casos: (number | null)[][] = [
      [],
      [1990, 1991, 1992],
      [...Array.from({ length: 24 }, () => 2000), ...Array.from({ length: 9 }, () => 2002)],
      [-3, -2, -1, 1, 2],
      [1, 10, 20, 2020],
      [null, null, 2000, 2000, null],
      [2001, 2000],
    ];
    for (const anios of casos) expect(aniosDeTramos(tramosDeAnios(anios), anios.length)).toEqual(anios);
    expect(tramosDeAnios([1990, 1991, 1992])).toEqual([[1990, 1992, 1]]);
    expect(tramosDeAnios([2000, 2000, 2001, 2001, 2002])).toEqual([[2000, 2001, 2], [2002, 2002, 1]]);
    expect(tramosDeAnios([-1, 1])).toEqual([[-1, -1, 1], [1, 1, 1]]);
  });
  it("lo que no cuadra con la lista (u otro formato) no se usa", () => {
    expect(aniosDeTramos(undefined, 1)).toBeNull();
    expect(aniosDeTramos([[2000, 2001, 1]], 3)).toBeNull();
    expect(aniosDeTramos([[2000, 2001, 1]], 1)).toBeNull();
    expect(aniosDeTramos([[2001, 2000, 1]], 0)).toBeNull();
    expect(aniosDeTramos([["2000", 2000, 1]], 1)).toBeNull();
    expect(aniosDeTramos([[2000, 2000, 0]], 0)).toBeNull();
  });
});

describe("las listas del catálogo se ordenan con el año que da el servidor", () => {
  const nivel = (n: string, periodos: string[], anios?: IndicadorNivel["anios"]): IndicadorNivel => ({ nivel: n, periodos, ...(anios ? { anios } : {}) });
  const ficha = (niveles: IndicadorNivel[]): IndicadorDisponible => ({
    codigo: "x", nombre: "x", unidad: null, fuentes: [], expresiones: [],
    variantes: [{ clave: "{}", label: "", metadata: {}, niveles }],
  });

  it("con `anios`, el orden sale de ellos (no del texto); sin ellos, de la reserva", () => {
    // El servidor dice que `b` es de 1990 y `a`, de 2000: manda eso.
    const f = ficha([nivel("pais", ["a", "b"], [[2000, 2000, 1], [1990, 1990, 1]]), nivel("mundo", ["c"], [[1995, 1995, 1]])]);
    expect(periodosDe(f, null, "pais")).toEqual(["b", "a"]);
    expect(periodosDe(f, null, "provincia")).toEqual(["b", "a"]);
    expect(periodosDeNivel(f, null, "mundo")).toEqual(["c"]);
    expect(periodosElegibles(f, null, "pais", "mundo")).toEqual(["b", "a"]);
    expect(periodosDeLaSerie(f, null, "pais", "mundo")).toEqual(["b", "c", "a"]);
    expect(periodosDeLaSerie(f, null, "pais", null)).toEqual(["b", "a"]);
    // Un catálogo sin `anios` (o con unos que no cuadran): la reserva, el número con que empieza la etiqueta.
    const vieja = ficha([nivel("pais", ["2000", "999", "2000-M01"]), nivel("mundo", ["1500"], [[1, 2, 1]])]);
    expect(periodosDe(vieja, null, "pais")).toEqual(["999", "2000", "2000-M01"]);
    expect(periodosDeLaSerie(vieja, null, "pais", "mundo")).toEqual(["999", "1500", "2000", "2000-M01"]);
  });
});

describe("el cliente lee del catálogo los niveles territoriales (fleco de D11a)", () => {
  afterEach(() => vi.unstubAllGlobals());
  const responder = (cuerpo: unknown) =>
    vi.stubGlobal("fetch", vi.fn(async () => ({ ok: true, status: 200, json: async () => cuerpo })));

  it("el catálogo entero y la ficha traen `nivelesTerritoriales`; sin el campo (o mal formado), `null`", async () => {
    responder({ indicadores: [], vocabulario: [], nivelesTerritoriales: ["ccaa", "pais"] });
    expect((await consultaCatalogo.queryFn()).nivelesTerritoriales).toEqual(["ccaa", "pais"]);
    expect((await consultaFicha("x").queryFn()).nivelesTerritoriales).toEqual(["ccaa", "pais"]);
    responder({ indicadores: [], vocabulario: [] });
    expect((await consultaCatalogo.queryFn()).nivelesTerritoriales).toBeNull();
    responder({ indicadores: [], vocabulario: [], nivelesTerritoriales: [1] });
    expect((await consultaCatalogo.queryFn()).nivelesTerritoriales).toBeNull();
  });
});
