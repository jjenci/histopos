import { describe, expect, it } from "vitest";
import { baseDelDiff, datosEditadosDe } from "../core/diff";
import { origenEnCadena, origenDeTerritorio } from "../core/origen";
import { versionNueva, type VersionEscenario } from "../core/escenario";

// Lo general del diff de un escenario (E18): contra qué se mide y las ediciones de indicadores.
// Lo que cambian las operaciones electorales (swing, votos, partidos) se prueba en el dominio:
// `lib/dominios/electoral/__tests__/escenarioElectoral.test.ts`.

function mkVersion(p: Partial<VersionEscenario> = {}): VersionEscenario {
  return { ...versionNueva("v1", "Sim"), ...p };
}

describe("datosEditadosDe · ediciones de indicador", () => {
  it("un valor editado a mano cuenta como cambio, agrupado por indicador y sin el periodo", () => {
    const d = datosEditadosDe({
      "08": { renta: 100, "pib@2015": 5 },
      "28": { "pib@2016": 7 },
    });
    expect(d).toEqual([
      { codigo: "pib", unidades: 2 },
      { codigo: "renta", unidades: 1 },
    ]);
  });

  it("sin ediciones de indicador, la lista va vacía", () => {
    expect(datosEditadosDe(mkVersion().indicadores)).toEqual([]);
  });
});

describe("baseDelDiff", () => {
  it("escenario recién creado: base = Real", () => {
    expect(baseDelDiff(mkVersion())).toEqual({ kind: "real" });
  });

  it("derivado: base = su padre", () => {
    expect(baseDelDiff(mkVersion({ base: { kind: "escenario", parentId: "p0" } }))).toEqual({
      kind: "escenario",
      parentId: "p0",
    });
  });
});

describe("origenEnCadena", () => {
  const padre = mkVersion({ id: "p", indicadores: { "01": { pib: 3 } } });
  const hijo = mkVersion({ id: "h", base: { kind: "escenario", parentId: "p" } });
  const byId = new Map<string, VersionEscenario>([["p", padre], ["h", hijo]]);

  it("Real (null) siempre es real", () => {
    expect(origenEnCadena(null, "01", byId)).toBe("real");
  });

  it("hereda la procedencia del padre aunque el hijo no toque nada", () => {
    expect(origenDeTerritorio(hijo, "01")).toBe("real");
    expect(origenEnCadena(hijo, "01", byId)).toBe("edit");
    expect(origenEnCadena(hijo, "02", byId)).toBe("real");
  });

  it("corta en ciclos sin colgarse", () => {
    const a = mkVersion({ id: "a", base: { kind: "escenario", parentId: "b" } });
    const b = mkVersion({ id: "b", base: { kind: "escenario", parentId: "a" } });
    const cyc = new Map<string, VersionEscenario>([["a", a], ["b", b]]);
    expect(origenEnCadena(a, "01", cyc)).toBe("real");
  });
});
