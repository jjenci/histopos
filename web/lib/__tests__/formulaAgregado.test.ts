// Fórmulas sobre un agregado con cobertura parcial: los operandos se agregan solo
// sobre los miembros que los traen TODOS (`itemDeFormula` / `agregadoConjunto`).
import { describe, it, expect } from "vitest";
import { agregar } from "@/lib/core/ambito";
import {
  claveOperando,
  evaluarFormula,
  trazarFormula,
  type Formula,
  type OperandoDato,
} from "@/lib/core/formula";
import { getMetricValue } from "@/lib/query/evaluateQuery";
import { OBSERVADO } from "@/lib/core/procedencia";
import type { ResultadoAmbito } from "@/lib/dominios/electoral/tipos";
import { columnas, conColumnas } from "@/lib/__tests__/_columnas";

const OP_PIB: OperandoDato = { tipo: "dato", codigo: "pib" };
const OP_POB: OperandoDato = { tipo: "dato", codigo: "poblacion" };
const OP_EXP: OperandoDato = { tipo: "dato", codigo: "exportaciones" };
const R_PIB = claveOperando(OP_PIB);
const R_POB = claveOperando(OP_POB);
const R_EXP = claveOperando(OP_EXP);

const PIB_PC: Formula = { id: "f1", nombre: "", raiz: { tipo: "op", op: "cociente", a: OP_PIB, b: OP_POB } };
const EXP_PC: Formula = { id: "f2", nombre: "", raiz: { tipo: "op", op: "cociente", a: OP_EXP, b: OP_POB } };

const item = (codigo: string, ind: Record<string, number>): ResultadoAmbito => (conColumnas({
  id: 1, clave: codigo, nombre: codigo, ganador: null, partidos: [], participacion: null,
  escanos_circunscripcion: 0, indicadores: ind,
}));

const opts = (codigo: string, nMiembrosTotal?: number) => ({
  id: -1, clave: codigo, nombre: codigo,
  nivelMiembros: "provincia", ...(nMiembrosTotal ? { nMiembrosTotal } : {}),
});

const meta = {
  nombreDe: (op: OperandoDato) => op.codigo,
  unidadDe: () => null,
};

describe("fórmula en un agregado con cobertura parcial", () => {
  it("un miembro sin PIB no suma su población al denominador", () => {
    const a = item("A", { [R_PIB]: 100, [R_POB]: 10 });
    const b = item("B", { [R_POB]: 10 });
    const g = agregar([a, b], opts("G"))!;
    // Cada ranura sigue agregándose sola (el indicador simple no cambia)…
    expect(columnas(g).indicadores?.[R_POB]).toBe(20);
    // …pero la fórmula solo ve al miembro que trae los dos operandos.
    expect(evaluarFormula(g, PIB_PC)).toBe(10);
    expect(getMetricValue(g, { kind: "formula", formula: PIB_PC })).toBe(10);
  });

  it("la traza enseña los valores y la cobertura de ese mismo conjunto", () => {
    const g = agregar([item("A", { [R_PIB]: 100, [R_POB]: 10 }), item("B", { [R_POB]: 10 })], opts("G"))!;
    const t = trazarFormula(g, PIB_PC, meta);
    expect(t.resultado).toBe(10);
    expect(t.operandos.map((o) => o.valor)).toEqual([100, 10]);
    const proc = t.operandos[1].procedencia;
    expect(proc).toMatchObject({ tipo: "reconstruido", nHijos: 1, nHijosTotal: 2 });
  });

  it("si ningún miembro trae todos los operandos, no hay valor", () => {
    const g = agregar([item("A", { [R_PIB]: 100 }), item("B", { [R_POB]: 10 })], opts("G"))!;
    expect(evaluarFormula(g, PIB_PC)).toBeNull();
    const t = trazarFormula(g, PIB_PC, meta);
    expect(t.operandos.map((o) => [o.valor, o.procedencia])).toEqual([[null, null], [null, null]]);
  });

  it("dos fórmulas que comparten la población la agregan cada una sobre sus miembros", () => {
    const g = agregar(
      [item("A", { [R_PIB]: 100, [R_POB]: 10 }), item("B", { [R_EXP]: 30, [R_POB]: 10 }), item("C", { [R_POB]: 80 })],
      opts("G"),
    )!;
    expect(evaluarFormula(g, PIB_PC)).toBe(10);
    expect(evaluarFormula(g, EXP_PC)).toBe(3);
  });

  it("anidado: el conjunto se decide en las hojas, no con las sumas de cada CCAA", () => {
    const ca1 = agregar([item("01", { [R_PIB]: 100, [R_POB]: 10 }), item("02", { [R_POB]: 90 })], opts("CA1"))!;
    const ca2 = agregar([item("03", { [R_PIB]: 60, [R_POB]: 20 })], opts("CA2"))!;
    const nacion = agregar([ca1, ca2], { ...opts("ES"), nivelMiembros: "ccaa" })!;
    // Por ranuras sueltas sería 160 / 120; las provincias completas dan 160 / 30.
    expect(evaluarFormula(nacion, PIB_PC)).toBeCloseTo(160 / 30);
  });

  it("el dato directo de la ubicación (o una edición) pisa la recomposición", () => {
    const g = agregar([item("A", { [R_PIB]: 100, [R_POB]: 10 }), item("B", { [R_POB]: 10 })], opts("G"))!;
    const directo: ResultadoAmbito = conColumnas({
      ...g,
      indicadores: { ...columnas(g).indicadores, [R_POB]: 40 },
      indicadoresProcedencia: { ...columnas(g).indicadoresProcedencia, [R_POB]: OBSERVADO },
    });
    expect(evaluarFormula(directo, PIB_PC)).toBe(2.5);
  });

  it("los miembros no viajan en el JSON del agregado", () => {
    const g = agregar([item("A", { [R_PIB]: 100, [R_POB]: 10 }), item("B", { [R_POB]: 10 })], opts("G"))!;
    const copia = JSON.parse(JSON.stringify(g)) as ResultadoAmbito;
    expect(JSON.stringify(g)).not.toContain('"A"');
    // Sin la base (deserializado) se lee como antes, ranura a ranura.
    expect(evaluarFormula(copia, PIB_PC)).toBe(5);
  });
});
