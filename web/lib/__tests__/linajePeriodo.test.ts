import { describe, expect, it } from "vitest";
import { construirLinaje } from "@/lib/core/linaje";
import { origenDeCampo } from "@/lib/core/origen";
import type { VersionEscenario } from "@/lib/core/escenario";

// La ficha de linaje y el punto de la celda tienen que decir lo mismo del mismo
// número: las ediciones y las derivaciones son por periodo (`lib/core/overrides.ts`).

const POB = "indicador:poblacion";
const PIB = "indicador:pib";

const version = (parcial: Partial<VersionEscenario> = {}): VersionEscenario => ({
  id: "v1",
  label: "Sim",
  ambito: "local",
  base: { kind: "real" },
  ops: {},
  indicadores: {},
  fijados: [],
  derivados: {},
  ...parcial,
});

const tipo = (v: VersionEscenario, campo: string, periodo?: string | null) =>
  construirLinaje({ campo, valor: 1, codigo: "28", version: v, periodo }).calculo.tipo;

describe("construirLinaje · periodo de ediciones y derivados", () => {
  it("una edición guardada con periodo es «editado» en ese periodo y solo en él", () => {
    const v = version({ indicadores: { "28": { "poblacion@2015": 123 } } });
    expect(origenDeCampo(v, "28", POB, "2015")).toBe("edit");
    expect(tipo(v, POB, "2015")).toBe("editado");
    // Otro periodo, o no saber cuál se mira: la celda es real y la ficha también.
    expect(origenDeCampo(v, "28", POB, "2020")).toBe("real");
    expect(tipo(v, POB, "2020")).toBe("observado");
    expect(tipo(v, POB)).toBe("observado");
  });

  it("la edición sin periodo sigue valiendo para todos", () => {
    const v = version({ indicadores: { "28": { poblacion: 123 } } });
    expect(tipo(v, POB, "2015")).toBe("editado");
    expect(tipo(v, POB, null)).toBe("editado");
  });

  it("un derivado de 2015 no convierte en «fórmula» el dato de 2020", () => {
    const v = version({
      derivados: {
        "28": [{ campo: PIB, valor: 1, relacion: "pib_pc", operandos: {}, k: 1, periodo: "2015" }],
      },
    });
    expect(tipo(v, PIB, "2015")).toBe("formula");
    expect(origenDeCampo(v, "28", PIB, "2020")).toBe("real");
    expect(tipo(v, PIB, "2020")).toBe("observado");
    expect(tipo(v, PIB)).toBe("observado");
  });

  it("el derivado del periodo gana al que no lleva periodo", () => {
    const v = version({
      derivados: {
        "28": [
          { campo: PIB, valor: 1, relacion: "pib_pc", operandos: {}, k: 7 },
          { campo: PIB, valor: 1, relacion: "pib_pc", operandos: {}, k: 9, periodo: "2015" },
        ],
      },
    });
    const k = (periodo: string) => {
      const c = construirLinaje({ campo: PIB, valor: 1, codigo: "28", version: v, periodo }).calculo;
      return c.tipo === "formula" ? c.k : null;
    };
    expect(k("2015")).toBe(9);
    expect(k("2020")).toBe(7);
  });
});
