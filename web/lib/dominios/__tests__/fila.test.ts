// @vitest-environment node
/**
 * La fila neutra (`lib/core/fila.ts`) y el resultado electoral como fila con su bloque
 * (`lib/dominios/electoral/tipos.ts`), generalización fase 2, E7.
 *
 * - Tipos (los comprueba `tsc`; en ejecución `expectTypeOf` no hace nada): un resultado es una
 *   fila y la fila no trae nada electoral. El resultado vive solo en su dominio: `lib/types.ts`
 *   ya no lo reexporta (E21).
 * - Lectores (en ejecución): `valorDe` y `celdaDe` preguntan al descriptor de la medida; una fila
 *   sin el bloque electoral no tiene valor electoral, y no lanza.
 */
import type { ResultadoPlano } from "@/lib/dominios/electoral/tipos";
import fs from "node:fs";
import path from "node:path";
import { describe, expect, expectTypeOf, it } from "vitest";
import {
  celdaDe, celdasDeFila, claveDeRanura, conValores, EditorValores, numeroDe, ranuraDeClave, tieneValores, valorDe,
  type Fila, type UbicacionFila, type ValoresFila,
} from "@/lib/core/fila";
import { claveOperando, type Formula } from "@/lib/core/formula";
import { OBSERVADO, bloqueado, reconstruido } from "@/lib/core/procedencia";
import { esResultado, type BloqueElectoral, type ResultadoAmbito } from "@/lib/dominios/electoral/tipos";
import { getMetricValue } from "@/lib/query/evaluateQuery";
import type { QueryMetric } from "@/lib/store/types";
import { columnas, conColumnas } from "@/lib/__tests__/_columnas";
import { conBloque, plana } from "@/lib/__tests__/_bloque";

// ─── Tipos ───────────────────────────────────────────────────────────────────

describe("fila neutra · tipos", () => {
  it("un resultado electoral es una fila; el bloque no está en su tipo (se lee con `resultadoDe`, fase 5, P6d)", () => {
    expectTypeOf<ResultadoAmbito>().toEqualTypeOf<Fila>();
    expectTypeOf<Extract<keyof ResultadoAmbito, keyof BloqueElectoral>>().toEqualTypeOf<never>();
  });

  it("vive solo en su dominio: `lib/types.ts` no lo reexporta ni importa de un dominio (E21)", () => {
    const src = fs.readFileSync(path.join(__dirname, "../../types.ts"), "utf8");
    expect(src).toMatch(/export type GeoFeatureCollection\b/); // el fichero es el que se cree
    expect(src).not.toMatch(/\bResultadoAmbito\b|\bResultadosResponse\b/);
    expect(src).not.toMatch(/from\s+["'][^"']*dominios[/"']/);
  });

  it("la fila no trae nada electoral: identidad y columnas de valores generales", () => {
    expectTypeOf<Fila>().not.toHaveProperty("ganador");
    expectTypeOf<Fila>().not.toHaveProperty("partidos");
    expectTypeOf<Fila>().not.toHaveProperty("participacion");
    expectTypeOf<keyof Fila>().toEqualTypeOf<keyof UbicacionFila | keyof ValoresFila>();
    // `entidad_id`: la entidad de la fila que sirven /api/results y /api/indicadores (fase 3, S6).
    // `codigoMostrar`: el código para mostrar de una ubicación nombrada por su clave (fase 3, C3).
    expectTypeOf<keyof UbicacionFila>().toEqualTypeOf<"id" | "entidad_id" | "clave" | "nombre" | "codigoMostrar">();
    // Fase 4 (D6c): las medidas, en celdas por su clave de medida; ninguna columna plana.
    expectTypeOf<keyof ValoresFila>().toEqualTypeOf<"valores" | "reasignacion">();
    // El bloque electoral no pisa ninguna columna de la fila.
    expectTypeOf<Extract<keyof BloqueElectoral, keyof Fila>>().toEqualTypeOf<never>();
  });

  it("esResultado estrecha una fila a resultado", () => {
    const f = { id: 1, clave: "X", nombre: "X" } as Fila;
    if (esResultado(f)) expectTypeOf(f).toEqualTypeOf<ResultadoAmbito>();
    expect(esResultado(f)).toBe(false);
  });
});

// ─── Lectores ────────────────────────────────────────────────────────────────

const FILA: Fila = conColumnas({
  id: 1,
  clave: "A",
  nombre: "A",
  indicadores: { pib: 120, pob: 4 },
  indicadoresProcedencia: { pib: reconstruido({ nivelOrigen: "x", nHijos: 2, nHijosTotal: 3 }) },
  indicadoresFuente: { pib: "fuente_a" },
  indicadoresPorFuente: { pib: { fuente_a: 120, fuente_b: 118 } },
  licencias: { pib: { redistribuible: true, derivable: true, comercial: false, copyleft: false, clasificacion: "evidencia" } },
});

const RESULTADO: ResultadoAmbito = conBloque({
  ...FILA,
  ganador: { sigla: "P1", color: "#111111", votos: 60, pct: 0.6, escanos: 2 },
  partidos: [
    { sigla: "P1", color: "#111111", votos: 60, pct: 0.6, escanos: 2 },
    { sigla: "P2", color: "#222222", votos: 40, pct: 0.4, escanos: 1 },
  ],
  participacion: { censo: 200, votantes: 110, validos: 100, blancos: 5, nulos: 5, pct: 0.55 },
  procedencia: reconstruido({ nivelOrigen: "y", nHijos: 4, nHijosTotal: 4 }),
});

const PIB: QueryMetric = { kind: "indicador", codigo: "pib" };
const POB: QueryMetric = { kind: "indicador", codigo: "pob" };
const PCT_P1: QueryMetric = { kind: "pct_votos", sigla: "P1" };
const PER_CAPITA: Formula = {
  id: "f1",
  nombre: "",
  raiz: { tipo: "op", op: "cociente", a: { tipo: "dato", codigo: "pib" }, b: { tipo: "dato", codigo: "pob" } },
};

describe("fila neutra · valorDe y celdaDe", () => {
  it("el bloque se detecta por `partidos`, aunque venga vacío", () => {
    expect(esResultado(RESULTADO)).toBe(true);
    expect(esResultado(conBloque({ ...FILA, ganador: null, partidos: [], participacion: null } as unknown as ResultadoPlano) as Fila)).toBe(true);
    expect(esResultado(FILA)).toBe(false);
  });

  it("valorDe lee con el descriptor de la medida, como getMetricValue", () => {
    expect(valorDe(FILA, PIB)).toBe(120);
    expect(valorDe(RESULTADO, PCT_P1)).toBeCloseTo(0.6);
    for (const m of [PIB, POB, PCT_P1, { kind: "ganador" } as QueryMetric, { kind: "censo" } as QueryMetric]) {
      expect(valorDe(RESULTADO, m)).toEqual(getMetricValue(RESULTADO, m));
    }
    // Un kind que nadie registra no tiene valor.
    expect(valorDe(FILA, { kind: "inventado" } as unknown as QueryMetric)).toBeNull();
  });

  it("una fila sin el bloque electoral no tiene valor electoral, y no lanza", () => {
    expect(valorDe(FILA, PCT_P1)).toBeNull();
    expect(valorDe(FILA, { kind: "ganador" } as QueryMetric)).toBeNull();
    expect(getMetricValue(FILA, PCT_P1)).toBeNull();
    expect(celdaDe(FILA, PCT_P1)).toBeNull();
  });

  it("la celda de un indicador trae su procedencia, fuente, licencia y valores por fuente", () => {
    expect(celdaDe(FILA, PIB)).toEqual({
      v: 120,
      origen: columnas(FILA).indicadoresProcedencia!.pib,
      fuente: "fuente_a",
      licencia: columnas(FILA).licencias!.pib,
      porFuente: { fuente_a: 120, fuente_b: 118 },
    });
    // Sin nada de eso, solo el valor: la celda guardada va tal cual, y sin origen es observada.
    expect(celdaDe(FILA, POB)).toEqual({ v: 4 });
    expect(celdaDe(FILA, { kind: "indicador", codigo: "falta" })).toBeNull();
    // Por su clave de celda, la misma celda (el mismo objeto).
    expect(celdaDe(FILA, claveDeRanura("pib"))).toBe(celdaDe(FILA, PIB));
  });

  it("una celda guardada puede no tener valor: su origen o su licencia siguen leyéndose", () => {
    const bloq = bloqueado({ fuente: "fuente_a" });
    const fila: Fila = conColumnas({ ...FILA, indicadoresProcedencia: { renta: bloq } });
    const RENTA: QueryMetric = { kind: "indicador", codigo: "renta" };
    expect(celdaDe(fila, RENTA)).toEqual({ v: null, origen: bloq });
    expect(valorDe(fila, RENTA)).toBeNull();
    expect(numeroDe(fila, claveDeRanura("renta"))).toBeUndefined();
    expect(tieneValores(fila)).toBe(true);
    expect(tieneValores(conColumnas({ id: 0, clave: "x", nombre: "x", indicadoresProcedencia: { renta: bloq } }))).toBe(false);
  });

  it("la celda de una medida electoral lleva el origen del resultado", () => {
    expect(celdaDe(RESULTADO, PCT_P1)).toEqual({ v: 0.6, origen: plana(RESULTADO).procedencia });
    const propio: ResultadoAmbito = conBloque({ ...RESULTADO, procedencia: undefined });
    expect(celdaDe(propio, PCT_P1)).toEqual({ v: 0.6, origen: OBSERVADO });
  });

  it("la celda de una fórmula lleva el origen de sus operandos derivados", () => {
    // La fórmula lee sus operandos de sus ranuras (`claveOperando`), no del indicador suelto.
    const [a, b] = [{ tipo: "dato", codigo: "pib" } as const, { tipo: "dato", codigo: "pob" } as const];
    const proc = reconstruido({ nivelOrigen: "x", nHijos: 2, nHijosTotal: 2 });
    const fila: Fila = conColumnas({
      ...FILA,
      indicadores: { [claveOperando(a)]: 120, [claveOperando(b)]: 4 },
      indicadoresProcedencia: { [claveOperando(b)]: proc },
    });
    const m: QueryMetric = { kind: "formula", formula: PER_CAPITA };
    expect(celdaDe(fila, m)).toEqual({ v: 30, origen: proc });
    expect(celdaDe(conColumnas({ ...fila, indicadoresProcedencia: undefined }), m)).toEqual({ v: 30, origen: OBSERVADO });
  });
});

describe("fila neutra · el escritor de las celdas (`EditorValores`, D6c)", () => {
  const A = claveDeRanura("a");
  const B = claveDeRanura("b");
  const C = claveDeRanura("c");
  const base = { [A]: { v: 1 }, [B]: { v: 0, fuente: "f" }, [C]: { v: null, origen: bloqueado({ fuente: null }) } };

  it("la clave de una celda es la de su ranura con el prefijo de indicador, y vuelve", () => {
    expect(A).toBe("ind:a");
    expect(ranuraDeClave(A)).toBe("a");
    expect(ranuraDeClave(claveDeRanura("pib#tipo=pc~r1"))).toBe("pib#tipo=pc~r1");
  });

  it("sin cambios devuelve las MISMAS celdas; y la misma fila", () => {
    const ed = new EditorValores(base);
    ed.cambiar(A, { v: 1 });
    ed.cambiar(B, { fuente: "f" });
    ed.cambiar(claveDeRanura("nueva"), { v: undefined });
    ed.poner(claveDeRanura("otra"), undefined);
    expect(ed.cambiado).toBe(false);
    expect(ed.valores()).toBe(base);
    const fila = { id: 0, clave: "x", nombre: "x", valores: base };
    expect(conValores(fila, ed.valores())).toBe(fila);
    expect(new EditorValores(undefined).valores()).toBeUndefined();
  });

  it("copia al primer cambio: la base no se toca", () => {
    const ed = new EditorValores(base);
    ed.cambiar(A, { v: 2 });
    expect(base[A]).toEqual({ v: 1 });
    expect(ed.valores()).not.toBe(base);
    expect(ed.celda(A)).toEqual({ v: 2 });
  });

  it("un -0 sobre un 0 es un cambio (`Object.is`), y un NaN sobre un NaN no", () => {
    const ed = new EditorValores(base);
    ed.cambiar(B, { v: -0 });
    expect(Object.is(ed.celda(B)!.v, -0)).toBe(true);
    const nan = { [A]: { v: Number.NaN } };
    const ed2 = new EditorValores(nan);
    ed2.cambiar(A, { v: Number.NaN });
    expect(ed2.valores()).toBe(nan);
  });

  it("el orden de las celdas con valor es el de llegada de su valor (el de la columna de antes)", () => {
    const ed = new EditorValores(base);
    ed.cambiar(A, { v: 5 }); // cambia: se queda donde estaba
    ed.cambiar(C, { v: 3 }); // gana valor: va la última
    ed.poner(claveDeRanura("d"), { v: 4 }); // nueva: la última
    const orden = celdasDeFila({ valores: ed.valores() }).filter(([, c]) => c.v !== null).map(([k]) => k);
    expect(orden).toEqual([A, B, C, claveDeRanura("d")]);
    // La que gana valor conserva lo demás que constaba (su origen).
    expect(ed.celda(C)).toEqual({ v: 3, origen: bloqueado({ fuente: null }) });
    // Aunque estuviera delante: la celda sin valor que lo gana pasa detrás de las que ya lo tenían.
    const ed2 = new EditorValores({ [C]: { v: null, origen: bloqueado({ fuente: null }) }, [A]: { v: 1 } });
    ed2.cambiar(C, { v: 2 });
    expect(celdasDeFila({ valores: ed2.valores() }).map(([k]) => k)).toEqual([A, C]);
  });

  it("una celda en la que no consta nada se borra; los campos `undefined` no se guardan", () => {
    const ed = new EditorValores(base);
    ed.cambiar(B, { v: null, fuente: undefined });
    expect(ed.celda(B)).toBeUndefined();
    ed.poner(A, { v: 7, fuente: undefined, origen: undefined });
    expect(Object.keys(ed.celda(A)!)).toEqual(["v"]);
    ed.poner(A, undefined);
    ed.poner(C, { v: null });
    expect(ed.valores()).toBeUndefined();
    expect(conValores({ id: 0, clave: "x", nombre: "x", valores: base }, ed.valores())).toEqual({ id: 0, clave: "x", nombre: "x" });
  });
});
