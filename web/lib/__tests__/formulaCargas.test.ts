import { describe, it, expect } from "vitest";
import { claveOperando, trazarFormula, type Formula, type OperandoDato } from "@/lib/core/formula";
import { construirFicha, trazaParaFicha } from "@/lib/core/tooltip";
import { reqsCreditoFormula } from "@/lib/query/useCreditos";
import { claveEfectiva, partirClaveEfectiva } from "@/lib/core/claveIndicador";
import { overridesDeRanuras } from "@/lib/core/overrides";
import { clavesDePeso } from "@/lib/core/ambito";
import {
  claveDato,
  conPeriodoCinta,
  indicadoresConPeso,
  indicadoresDeMetricas,
  type IndicadorReq,
} from "@/lib/query/evaluateQuery";
import {
  agruparRespuestas,
  claveDeReq,
  enriquecerConIndicadores,
  peticionesUnicas,
  type IndicadorResponse,
} from "@/lib/query/useIndicadorData";
import { completarPeriodosFormula } from "@/lib/query/useDatoActivo";
import type { QueryMetric } from "@/lib/store/types";
import type { IndicadorDisponible } from "@/lib/types";
import type { ResultadoAmbito } from "@/lib/dominios/electoral/tipos";
import { columnas, conColumnas } from "@/lib/__tests__/_columnas";
import { conBloque } from "@/lib/__tests__/_bloque";

// Cómo llegan los operandos de una fórmula a `item.indicadores`: cada uno en su
// ranura, con su periodo, sin pisar al dato del mapa ni entre sí.

const PIB: OperandoDato = { tipo: "dato", codigo: "pib" };
const PIB_2008: OperandoDato = { ...PIB, periodo: "2008" };
const REBASE: Formula = {
  id: "fxr",
  nombre: "PIB 2008 = 100",
  raiz: {
    tipo: "op", op: "producto",
    a: { tipo: "op", op: "cociente", a: PIB, b: PIB_2008 },
    b: { tipo: "constante", valor: 100, rotulo: "índice 100" },
  },
};
const R_PIB = claveOperando(PIB);
const R_PIB_2008 = claveOperando(PIB_2008);

const resp = (valores: Record<string, number>, periodo: string): IndicadorResponse => ({
  items: Object.entries(valores).map(([clave, valor]) => ({ clave, valor })),
  periodo,
});

const item = (codigo: string): ResultadoAmbito => (conBloque({
  id: 1, clave: codigo, nombre: codigo, ganador: null, partidos: [], participacion: null,
  escanos_circunscripcion: 0,
}));

describe("claves: ninguna clave de hoy cambia", () => {
  it("partirClaveEfectiva ignora la ranura y deja igual las claves sin ella", () => {
    expect(partirClaveEfectiva("pib")).toEqual({ codigo: "pib", dimensiones: null });
    expect(partirClaveEfectiva(R_PIB)).toEqual({ codigo: "pib", dimensiones: null });
    const pc = claveEfectiva("pib", { normalizacion: "per_capita" });
    expect(partirClaveEfectiva(`${pc}~ds:x~2008`)).toEqual(partirClaveEfectiva(pc));
    // Mismos pesos que el indicador a secas: la ranura se agrega igual que él.
    expect(clavesDePeso(`${pc}~auto~cinta`)).toEqual(clavesDePeso(pc));
  });

  it("claveDato: la ranura si la hay, la clave efectiva si no", () => {
    expect(claveDato({ codigo: "pib" })).toBe("pib");
    expect(claveDato({ codigo: "pib", slot: R_PIB })).toBe(R_PIB);
  });
});

describe("cargas: los operandos se piden y se pegan aparte", () => {
  const metricas: QueryMetric[] = [{ kind: "indicador", codigo: "pib" }, { kind: "formula", formula: REBASE }];

  it("indicadoresDeMetricas expande los operandos con su ranura y su periodo fijado", () => {
    const reqs = indicadoresDeMetricas(metricas);
    expect(reqs.map((r) => [r.slot ?? "—", r.periodo ?? "—", !!r.periodoFijo])).toEqual([
      ["—", "—", false],
      [R_PIB, "—", false],
      [R_PIB_2008, "2008", true],
    ]);
  });

  it("conPeriodoCinta respeta el periodo fijado", () => {
    const [, cinta, fijo] = indicadoresConPeso(metricas, "2020");
    expect(cinta.periodo).toBe("2020");
    expect(fijo.periodo).toBe("2008");
    expect(conPeriodoCinta(fijo, "2021")).toBe(fijo);
  });

  it("el mismo indicador en otro periodo no colisiona («gana la última» ya no)", () => {
    const reqs = indicadoresConPeso(metricas, "2020");
    const datos = agruparRespuestas(reqs, [
      resp({ ESP: 1300 }, "2020"),
      resp({ ESP: 1300 }, "2020"),
      resp({ ESP: 1000 }, "2008"),
    ]);
    expect(datos.byCodigo.get("pib")?.get("ESP")).toBe(1300);
    expect(datos.byCodigo.get(R_PIB)?.get("ESP")).toBe(1300);
    expect(datos.byCodigo.get(R_PIB_2008)?.get("ESP")).toBe(1000);
    expect(datos.periodoByCodigo.get(R_PIB_2008)).toBe("2008");
    const [it0] = enriquecerConIndicadores([item("ESP")], datos.byCodigo, undefined, undefined, undefined, datos.periodoByCodigo);
    expect(columnas(it0).indicadores).toEqual({ pib: 1300, [R_PIB]: 1300, [R_PIB_2008]: 1000 });
  });

  it("una petición por clave de caché aunque la pidan el dato y una ranura", () => {
    const reqs = indicadoresConPeso(metricas, "2020");
    const { unicas, indice } = peticionesUnicas(reqs, reqs.map(claveDeReq));
    expect(unicas.length).toBe(2);
    expect(indice).toEqual([0, 0, 1]);
  });

  it("sin año en la cinta, cada ranura toma el último año común de su fórmula", () => {
    const fichas = [] as IndicadorDisponible[];
    const reqs: IndicadorReq[] = [
      { codigo: "pib", slot: R_PIB, formulaId: "fxr" },
      { codigo: "pib", slot: R_PIB_2008, periodo: "2008", periodoFijo: true, formulaId: "fxr" },
    ];
    // Sin catálogo no hay año común: se queda como estaba.
    expect(completarPeriodosFormula(reqs, metricas, fichas, "pais", ["pais"])).toEqual(reqs);
  });
});

describe("ediciones del escenario en las ranuras", () => {
  it("cada ranura lee la edición de su indicador en su periodo; la pelada vale siempre", () => {
    const ov = { pib: 5, "pib@2008": 900 };
    const periodo = (r: string) => (r === R_PIB_2008 ? "2008" : "2020");
    expect(overridesDeRanuras(ov, [R_PIB, R_PIB_2008, "pib"], periodo)).toEqual({ [R_PIB]: 5, [R_PIB_2008]: 900 });
    expect(overridesDeRanuras({ "pib@2008": 900 }, [R_PIB, R_PIB_2008], periodo)).toEqual({ [R_PIB_2008]: 900 });
  });

  it("enriquecer aplica la edición del PIB a la ranura: la fórmula cambia en caliente", () => {
    const reqs = indicadoresConPeso([{ kind: "formula", formula: REBASE }], "2020");
    const datos = agruparRespuestas(reqs, [resp({ ESP: 1300 }, "2020"), resp({ ESP: 1000 }, "2008")]);
    const [it0] = enriquecerConIndicadores(
      [item("ESP")], datos.byCodigo, { ESP: { "pib@2020": 1500 } }, undefined, undefined, datos.periodoByCodigo,
    );
    expect(columnas(it0).indicadores?.[R_PIB]).toBe(1500);
    expect(columnas(it0).indicadores?.[R_PIB_2008]).toBe(1000);
  });
});

describe("créditos y ficha de una fórmula", () => {
  it("se acredita cada operando con su fuente y su periodo (el fijado manda)", () => {
    const reqs = reqsCreditoFormula(REBASE, "pais", (c) => (c === R_PIB ? "2020" : null));
    expect(reqs.length).toBe(4);
    expect(reqs.slice(0, 2).map((r) => [r?.indicador, r?.periodo])).toEqual([["pib", "2020"], ["pib", "2008"]]);
    expect(reqs.slice(2)).toEqual([null, null]);
  });

  it("la ficha del hover enseña la operación, cada operando y los avisos", () => {
    const traza = trazarFormula(
      conColumnas({ ...item("ESP"), indicadores: { [R_PIB]: 1300, [R_PIB_2008]: 1000 } }),
      REBASE,
      { nombreDe: (op) => `PIB${op.periodo ? ` @${op.periodo}` : ""}`, unidadDe: () => "M US$", fuenteDe: () => "FMI WEO" },
    );
    const ficha = construirFicha(item("ESP"), {
      nivelLabel: "País",
      dato: { label: "PIB 2008 = 100", valor: 130, tipo: "numero", traza: trazaParaFicha(traza) },
    });
    expect(ficha.filas.map((f) => [f.label, f.valor])).toEqual([
      ["PIB 2008 = 100", "130"],
      ["Cálculo", "(1.300 / 1.000) × 100 = 130"],
      ["PIB", "1.300 M US$"],
      ["PIB @2008", "1.000 M US$"],
    ]);
    expect(ficha.filas[3].nota).toBe("FMI WEO · 2008 (fijo)");
    // Las ranuras no salen como «otros indicadores».
    expect(ficha.extra).toEqual([]);
  });
});
