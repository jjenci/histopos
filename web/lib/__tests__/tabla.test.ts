import { describe, expect, it } from "vitest";
import {
  alternarSort,
  filasACsv,
  filtrarFilas,
  fmtCelda,
  maxAbsColumna,
  normalizarTexto,
  ordenarFilas,
  repartirSujetos,
} from "@/lib/core/tabla";
import type { FilaAmbito } from "@/lib/core/projection";

const fila = (codigo: string, nombre: string, valores: Array<number | string | null>): FilaAmbito => ({
  clave: codigo, nombre, color: null, etiqueta: null, valores,
});

const ROWS = [
  fila("28", "Madrid", [10, "PP"]),
  fila("08", "Barcelona", [30, "PSOE"]),
  fila("41", "Sevilla", [null, null]),
  fila("46", "València", [20, "PP"]),
];

describe("ordenarFilas", () => {
  it("descendente por columna numérica, nulos siempre al final", () => {
    const d = ordenarFilas(ROWS, { col: 0, dir: "desc" }).map((r) => r.nombre);
    expect(d).toEqual(["Barcelona", "València", "Madrid", "Sevilla"]);
    const a = ordenarFilas(ROWS, { col: 0, dir: "asc" }).map((r) => r.nombre);
    expect(a).toEqual(["Madrid", "València", "Barcelona", "Sevilla"]);
  });
  it("por nombre con reglas del español", () => {
    expect(ordenarFilas(ROWS, { col: "nombre", dir: "asc" }).map((r) => r.nombre)).toEqual([
      "Barcelona", "Madrid", "Sevilla", "València",
    ]);
  });
  it("sin sort devuelve las mismas filas y no muta la entrada", () => {
    expect(ordenarFilas(ROWS, null)).toBe(ROWS);
    ordenarFilas(ROWS, { col: 0, dir: "asc" });
    expect(ROWS[0].nombre).toBe("Madrid");
  });
});

describe("repartirSujetos", () => {
  const SUJETOS: FilaAmbito[] = [
    { ...fila("ES", "España", [60, null]), sujeto: { tipo: "ambito" } },
    { ...fila("g1", "Mi grupo", [25, null]), sujeto: { tipo: "grupo", id: "g1" } },
    { ...fila("W", "Mundo", [900, null]), sujeto: { tipo: "mundo" } },
  ];

  it("sin ordenar o por nombre, todos fijados", () => {
    expect(repartirSujetos(SUJETOS, null)).toEqual({ fijadas: SUJETOS, intercaladas: [] });
    expect(repartirSujetos(SUJETOS, { col: "nombre", dir: "asc" })).toEqual({ fijadas: SUJETOS, intercaladas: [] });
  });

  it("por un valor, los grupos se intercalan; total y mundo siguen fijados", () => {
    const { fijadas, intercaladas } = repartirSujetos(SUJETOS, { col: 0, dir: "desc" });
    expect(fijadas.map((f) => f.nombre)).toEqual(["España", "Mundo"]);
    expect(intercaladas.map((f) => f.nombre)).toEqual(["Mi grupo"]);
    // Y ordenado con las ubicaciones, el grupo cae donde su valor lo pone.
    expect(ordenarFilas([...ROWS, ...intercaladas], { col: 0, dir: "desc" }).map((f) => f.nombre))
      .toEqual(["Barcelona", "Mi grupo", "València", "Madrid", "Sevilla"]);
  });
});

describe("alternarSort", () => {
  it("una columna nueva arranca desc (numérica) o asc (nombre); repetir invierte", () => {
    expect(alternarSort(null, 0)).toEqual({ col: 0, dir: "desc" });
    expect(alternarSort(null, "nombre")).toEqual({ col: "nombre", dir: "asc" });
    expect(alternarSort({ col: 0, dir: "desc" }, 0)).toEqual({ col: 0, dir: "asc" });
    expect(alternarSort({ col: 0, dir: "desc" }, 1)).toEqual({ col: 1, dir: "desc" });
  });
});

describe("filtrarFilas", () => {
  it("ignora acentos y mayúsculas, y busca también por código", () => {
    expect(filtrarFilas(ROWS, "valen").map((r) => r.nombre)).toEqual(["València"]);
    expect(filtrarFilas(ROWS, "MADRID").map((r) => r.nombre)).toEqual(["Madrid"]);
    expect(filtrarFilas(ROWS, "08").map((r) => r.nombre)).toEqual(["Barcelona"]);
  });
  it("texto vacío o solo espacios devuelve todo", () => {
    expect(filtrarFilas(ROWS, "  ")).toBe(ROWS);
  });
  it("normalizarTexto", () => {
    expect(normalizarTexto("  Ávila ")).toBe("avila");
  });
});

describe("fmtCelda / maxAbsColumna / filasACsv", () => {
  it("formatea por tipo y deja el guion para el nulo", () => {
    expect(fmtCelda("porcentaje", 0.5123)).toBe("51,2 %");
    expect(fmtCelda("entero", 1234567)).toBe("1.234.567");
    expect(fmtCelda("numero", 12.3456)).toBe("12,35");
    expect(fmtCelda("texto", "PP")).toBe("PP");
    expect(fmtCelda("numero", null)).toBe("—");
  });
  it("maxAbsColumna ignora nulos y textos", () => {
    expect(maxAbsColumna(ROWS, 0)).toBe(30);
    expect(maxAbsColumna(ROWS, 1)).toBe(0);
  });
  it("filasACsv escribe valores crudos y vacío para el nulo", () => {
    const csv = filasACsv(["PIB", "Ganador"], ROWS.slice(2, 4));
    expect(csv.header).toEqual(["Territorio", "PIB", "Ganador"]);
    expect(csv.rows).toEqual([["Sevilla", "", ""], ["València", 20, "PP"]]);
  });
});
