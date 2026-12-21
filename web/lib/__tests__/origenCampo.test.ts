import { describe, expect, it } from "vitest";
import { origenDeCampo } from "@/lib/core/origen";
import type { SimVersion } from "@/lib/store/types";

// La procedencia de UN campo es por periodo: la edición hecha en 2015 no tiñe 2016.

const base: SimVersion = {
  id: "s1", label: "S1", ambito: "local", base: { kind: "eleccion", eleccionId: "e1" },
  deltas: {}, transferencias: [], method: "dhondt", umbralPct: 3,
  edits: { votos: {}, escanos: {}, participacion: {}, partidos: {}, renames: {}, removed: [], fusiones: [] },
  indicadores: { "28": { "pib@2015": 1, pob: 2 } },
  fijados: [],
  derivados: { "28": [{ campo: "indicador:pib_per_capita", valor: 1, relacion: "pib_pc", operandos: {}, k: 1 }] },
} as unknown as SimVersion;

describe("origenDeCampo", () => {
  it("sin escenario, todo es real", () => {
    expect(origenDeCampo(null, "28", "indicador:pib", "2015")).toBe("real");
  });
  it("la edición con periodo solo tiñe ese periodo; la pelada, todos", () => {
    expect(origenDeCampo(base, "28", "indicador:pib", "2015")).toBe("edit");
    expect(origenDeCampo(base, "28", "indicador:pib", "2016")).toBe("real");
    expect(origenDeCampo(base, "28", "indicador:pob", "2016")).toBe("edit");
    expect(origenDeCampo(base, "28", "indicador:pob", null)).toBe("edit");
  });
  it("lo que movió el solver es derivada, por encima de todo", () => {
    expect(origenDeCampo(base, "28", "indicador:pib_per_capita", "2016")).toBe("derivada");
  });
  it("otra ubicación no hereda nada", () => {
    expect(origenDeCampo(base, "08", "indicador:pib", "2015")).toBe("real");
  });
});
