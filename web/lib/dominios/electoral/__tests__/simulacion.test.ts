import { describe, expect, it } from "vitest";
import { filasSimuladas, operacionSimulacion } from "../simulacion";
import type { Fila } from "@/lib/core/fila";
import type { CircunscripcionBase as Circ, Partido as P } from "@/lib/types";
import type { SimVersion as V } from "../opsEscenario";

// La simulación como operación del escenario (fase 5, P7b), con la forma de las funciones a las que
// sustituye (`resolveScenario`, `resolveScenarioVotos`, `baselineDeEdicion`): los mismos casos dicen lo mismo.
const resolver = <T extends Fila>(v: V | null, circs: Circ[], filas: T[], ps: P[], byId: Map<string, V> = new Map()) => {
  const op = operacionSimulacion(v, byId);
  return op ? op.sobreCircunscripciones(circs, filas, ps) : filas;
};
const resolverVotos = <T extends Fila>(v: V | null, filas: T[], ps: P[], byId: Map<string, V> = new Map()) =>
  filasSimuladas(operacionSimulacion(v, byId), filas, ps);
const deEdicion = (v: V, circs: Circ[], ps: P[], byId: Map<string, V> = new Map()) => operacionSimulacion(v, byId)!.baseDeEdicion(circs, ps);
import { versionDePrueba as mkVersion } from "./_version";
import { emptyEdits } from "../motor/edits";
import { versionNueva } from "@/lib/core/escenario";
import type { CircunscripcionBase, Partido, VotosPartido } from "@/lib/types";
import type { ResultadoAmbito } from "@/lib/dominios/electoral/tipos";
import { conBloque, plana } from "@/lib/__tests__/_bloque";

function vp(sigla: string, votos: number, escanos: number): VotosPartido {
  return { sigla, color: "#111", votos, pct: 0, escanos };
}

const baseCirc: CircunscripcionBase[] = [
  { clave: "01", nombre: "P1", escanos: 5, votos_validos: 1000, votos_por_partido: { PP: 600, PSOE: 400 } },
];
const partidos: Partido[] = [
  { sigla: "PP", color: "#111" },
  { sigla: "PSOE", color: "#222" },
];
const provItems: ResultadoAmbito[] = [
  conBloque({
    id: 1, clave: "01", nombre: "P1",
    ganador: vp("PP", 600, 3),
    partidos: [vp("PP", 600, 3), vp("PSOE", 400, 2)],
    participacion: { censo: 1200, votantes: 1000, validos: 1000, blancos: 0, nulos: 0, pct: 1000 / 1200 },
    escanos_circunscripcion: 5,
  }),
];

describe("la simulación sobre las circunscripciones (antes resolveScenario)", () => {
  it("Real (null) es identidad: devuelve provItems", () => {
    expect(resolver(null, baseCirc, provItems, partidos)).toBe(provItems);
  });

  it("simulación sin swing reparte por D'Hondt y conserva participación", () => {
    const out = resolver(mkVersion(), baseCirc, provItems, partidos);
    expect(out).toHaveLength(1);
    const it = out[0];
    const pp = plana(it).partidos.find((p) => p.sigla === "PP")!;
    const psoe = plana(it).partidos.find((p) => p.sigla === "PSOE")!;
    // D'Hondt, 5 escaños, 600/400 → PP 3, PSOE 2.
    expect(pp.escanos).toBe(3);
    expect(psoe.escanos).toBe(2);
    expect(pp.escanos + psoe.escanos).toBe(5);
    expect(plana(it).ganador?.sigla).toBe("PP");
    // La participación real se mantiene intacta.
    expect(plana(it).participacion).toEqual(plana(provItems[0]).participacion);
  });

  it("una versión sin operaciones electorales (solo edita indicadores) se resuelve como una nueva", () => {
    // E18: lo que llevaba toda simulación recién creada (D'Hondt, 3 %, sin swing ni ediciones).
    const sinOps = versionNueva("v1", "Sim");
    expect(sinOps.ops).toEqual({});
    expect(resolver(sinOps, baseCirc, provItems, partidos)).toEqual(
      resolver(mkVersion(), baseCirc, provItems, partidos),
    );
    // Un hijo sin operaciones hereda las del padre, que sí tiene.
    const padre = mkVersion({ id: "p", deltas: { PSOE: 30 } });
    const hijo = { ...versionNueva("h", "H"), base: { kind: "escenario" as const, parentId: "p" } };
    const byId = new Map([["p", padre], ["h", hijo]]);
    expect(plana(resolver(hijo, baseCirc, provItems, partidos, byId)[0]).ganador?.sigla).toBe("PSOE");
  });

  it("un swing fuerte cambia el ganador", () => {
    // +30pp a PSOE: PSOE 700, PP 300 → PSOE gana.
    const out = resolver(mkVersion({ deltas: { PSOE: 30 } }), baseCirc, provItems, partidos);
    expect(plana(out[0]).ganador?.sigla).toBe("PSOE");
  });

  it("escenario derivado hereda el voto transformado del padre", () => {
    const padre = mkVersion({ id: "p", deltas: { PSOE: 30 } }); // PSOE gana
    const hijo = mkVersion({ id: "h", base: { kind: "escenario", parentId: "p" } }); // sin ops propios
    const byId = new Map([["p", padre], ["h", hijo]]);
    // Con la cadena resuelta, el hijo hereda al padre → PSOE.
    expect(plana(resolver(hijo, baseCirc, provItems, partidos, byId)[0]).ganador?.sigla).toBe("PSOE");
    // Sin versionsById no puede resolver el padre → cae al baseline bruto → PP.
    expect(plana(resolver(hijo, baseCirc, provItems, partidos)[0]).ganador?.sigla).toBe("PP");
  });

  it("un ciclo de derivación no cuelga y devuelve un resultado", () => {
    const a = mkVersion({ id: "a", base: { kind: "escenario", parentId: "b" } });
    const b = mkVersion({ id: "b", base: { kind: "escenario", parentId: "a" } });
    const byId = new Map([["a", a], ["b", b]]);
    const out = resolver(a, baseCirc, provItems, partidos, byId);
    expect(out).toHaveLength(1);
    expect(plana(out[0]).ganador?.sigla).toBeTruthy();
  });
});

describe("la base de Editar (antes baselineDeEdicion): de dónde parte el Editor", () => {
  it("sin padre son los edits del escenario sobre el bruto", () => {
    const v = mkVersion({ edits: { ...emptyEdits(), votos: { "01": { PP: 500 } } } });
    const out = deEdicion(v, baseCirc, partidos);
    expect(out.circunscripciones[0].votos_por_partido).toEqual({ PP: 500, PSOE: 400 });
  });

  it("un hijo parte de lo que fijó el padre, no del dato bruto", () => {
    // El padre deja PP en 500; «mover votos» en el hijo lee de aquí el valor actual.
    const padre = mkVersion({ id: "p", edits: { ...emptyEdits(), votos: { "01": { PP: 500 } } } });
    const hijo = mkVersion({
      id: "h",
      base: { kind: "escenario", parentId: "p" },
      edits: { ...emptyEdits(), votos: { "01": { PSOE: 450 } } },
    });
    const byId = new Map([["p", padre], ["h", hijo]]);
    const out = deEdicion(hijo, baseCirc, partidos, byId);
    expect(out.circunscripciones[0].votos_por_partido).toEqual({ PP: 500, PSOE: 450 });
    // Y coincide con lo que pinta el mapa para ese mismo escenario.
    const mapa = resolver(hijo, baseCirc, provItems, partidos, byId)[0];
    expect(plana(mapa).partidos.find((p) => p.sigla === "PP")?.votos).toBe(500);
  });

  it("hereda el swing y las fusiones del padre, pero no aplica el swing propio", () => {
    const abuelo = mkVersion({
      id: "a",
      edits: { ...emptyEdits(), fusiones: [{ sigla: "IZQ", color: "#000", miembros: ["PSOE"] }] },
    });
    const padre = mkVersion({ id: "p", base: { kind: "escenario", parentId: "a" }, deltas: { IZQ: 30 } });
    const hijo = mkVersion({ id: "h", base: { kind: "escenario", parentId: "p" }, deltas: { PP: 30 } });
    const byId = new Map([["a", abuelo], ["p", padre], ["h", hijo]]);
    const out = deEdicion(hijo, baseCirc, partidos, byId);
    // +30pp a IZQ en el padre: IZQ 700, PP 300. El +30pp a PP del hijo lo aplica `simular`.
    expect(out.circunscripciones[0].votos_por_partido.IZQ).toBeCloseTo(700, 6);
    expect(out.circunscripciones[0].votos_por_partido.PP).toBeCloseTo(300, 6);
    expect(out.partidos.map((p) => p.sigla).sort()).toEqual(["IZQ", "PP"]);
  });
});

const muniItems: ResultadoAmbito[] = [
  conBloque({
    id: 10,
    clave: "01001",
    nombre: "M1",
    ganador: vp("PP", 600, 0),
    partidos: [vp("PP", 600, 0), vp("PSOE", 400, 0)],
    participacion: { censo: 1200, votantes: 1000, validos: 1000, blancos: 0, nulos: 0, pct: 1000 / 1200 },
  }),
];

describe("la simulación de lo que no reparte (antes resolveScenarioVotos; municipios: swing+trasvases+edits, sin reparto)", () => {
  it("Real (null) es identidad: devuelve los items", () => {
    expect(resolverVotos(null, muniItems, partidos)).toBe(muniItems);
  });

  it("aplica swing y recalcula el ganador, sin asignar escaños", () => {
    // +30pp a PSOE: PSOE 700, PP 300 → PSOE gana.
    const out = resolverVotos(mkVersion({ deltas: { PSOE: 30 } }), muniItems, partidos);
    expect(plana(out[0]).ganador?.sigla).toBe("PSOE");
    for (const p of plana(out[0]).partidos) expect(p.escanos).toBe(0);
  });

  it("un trasvase conserva el total de votos válidos", () => {
    const out = resolverVotos(
      mkVersion({ transferencias: [{ desde: "PP", hacia: "PSOE", pct: 50 }] }),
      muniItems,
      partidos,
    );
    const total = plana(out[0]).partidos.reduce((s, p) => s + p.votos, 0);
    expect(total).toBe(1000);
    expect(plana(out[0]).participacion?.validos).toBe(1000);
    expect(plana(out[0]).ganador?.sigla).toBe("PSOE"); // PP 300, PSOE 700
  });

  it("aplica edits estructurales de partido (rename)", () => {
    const out = resolverVotos(
      mkVersion({ edits: { ...emptyEdits(), renames: { PP: "DER" } } }),
      muniItems,
      partidos,
    );
    expect(plana(out[0]).ganador?.sigla).toBe("DER");
  });

  it("hereda el voto transformado del escenario padre en la cadena", () => {
    const padre = mkVersion({ id: "p", deltas: { PSOE: 30 } });
    const hijo = mkVersion({ id: "h", base: { kind: "escenario", parentId: "p" } });
    const byId = new Map([["p", padre], ["h", hijo]]);
    expect(plana(resolverVotos(hijo, muniItems, partidos, byId)[0]).ganador?.sigla).toBe("PSOE");
  });

  it("aplica los edits de participación hechos sobre el propio municipio", () => {
    const edits = { ...emptyEdits(), participacion: { "01001": { censo: 2000, votantes: 1500, nulos: 40, blancos: 25 } } };
    const out = resolverVotos(mkVersion({ edits }), muniItems, partidos);
    const p = plana(out[0]).participacion!;
    expect(p.censo).toBe(2000);
    expect(p.votantes).toBe(1500);
    expect(p.nulos).toBe(40);
    expect(p.blancos).toBe(25);
    expect(p.validos).toBe(1000 + 25); // Σvotos + blancos editados
    expect(p.pct).toBeCloseTo(1500 / 2000, 9); // se recompone desde sus bases
  });

  it("sin edits propios la participación del municipio no se toca", () => {
    const edits = { ...emptyEdits(), participacion: { "01002": { censo: 9 } } };
    const out = resolverVotos(mkVersion({ edits }), muniItems, partidos);
    expect(plana(out[0]).participacion).toEqual(plana(muniItems[0]).participacion);
  });

  it("el hijo hereda la participación editada en el padre y pisa lo que él edita", () => {
    const padre = mkVersion({
      id: "p",
      edits: { ...emptyEdits(), participacion: { "01001": { censo: 2000, nulos: 40 } } },
    });
    const hijo = mkVersion({
      id: "h",
      base: { kind: "escenario", parentId: "p" },
      edits: { ...emptyEdits(), participacion: { "01001": { censo: 3000 } } },
    });
    const byId = new Map([["p", padre], ["h", hijo]]);
    const p = plana(resolverVotos(hijo, muniItems, partidos, byId)[0]).participacion!;
    expect(p.censo).toBe(3000);
    expect(p.nulos).toBe(40);
  });

  it("sin participación, los válidos caen a la suma de votos", () => {
    const sinPart: ResultadoAmbito[] = [conBloque({ ...muniItems[0], participacion: null })];
    const out = resolverVotos(mkVersion(), sinPart, partidos);
    const pp = plana(out[0]).partidos.find((p) => p.sigla === "PP")!;
    expect(plana(out[0]).participacion).toBeNull();
    expect(pp.pct).toBeCloseTo(600 / 1000, 5);
  });
});
