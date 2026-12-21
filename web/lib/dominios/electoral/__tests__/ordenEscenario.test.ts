// El orden de la simulación como operación del escenario (fase 5, P7b), el de antes: en cada versión de la
// cadena, ediciones → trasvases → swing, cada versión sobre lo que deja su padre; y los escaños con la regla
// de la versión propia (la que se mira), no la de sus padres.

import { describe, expect, it } from "vitest";
import type { CircunscripcionBase, Partido, VotosPartido } from "@/lib/types";
import { emptyEdits } from "../motor/edits";
import { operacionSimulacion } from "../simulacion";
import type { SimVersion } from "../opsEscenario";
import { esResultado, type ResultadoAmbito } from "../tipos";
import { versionDePrueba, type VersionPlana } from "./_version";
import { conBloque, plana } from "@/lib/__tests__/_bloque";

const vp = (sigla: string, votos: number, escanos: number): VotosPartido => ({ sigla, color: "#111", votos, pct: 0, escanos });
const partidos: Partido[] = ["A", "B", "C", "D"].map((sigla) => ({ sigla, color: "#111" }));

function circ(votos: Record<string, number>, escanos = 10): CircunscripcionBase {
  const validos = Object.values(votos).reduce((a, b) => a + b, 0);
  return { clave: "01", nombre: "P1", escanos, votos_validos: validos, votos_por_partido: votos };
}
function fila(c: CircunscripcionBase): ResultadoAmbito {
  return conBloque({
    id: 1, clave: c.clave, nombre: c.nombre, ganador: null,
    partidos: Object.entries(c.votos_por_partido).map(([s, v]) => vp(s, v, 0)),
    participacion: { censo: 2 * c.votos_validos, votantes: c.votos_validos, validos: c.votos_validos, blancos: 0, nulos: 0, pct: 0.5 },
    escanos_circunscripcion: c.escanos,
  });
}

/** Votos (redondeados) y escaños por partido de la cadena que acaba en la última versión. */
function simular(c: CircunscripcionBase, cadena: VersionPlana[]) {
  const versiones = cadena.map((p, i) =>
    versionDePrueba({ id: `v${i}`, ...(i > 0 ? { base: { kind: "escenario", parentId: `v${i - 1}` } } : {}), ...p }),
  );
  const porId = new Map<string, SimVersion>(versiones.map((v) => [v.id, v]));
  const [out] = operacionSimulacion(versiones.at(-1)!, porId)!.sobreCircunscripciones([c], [fila(c)], partidos);
  if (!esResultado(out)) throw new Error("sin resultado");
  return Object.fromEntries(plana(out).partidos.map((p) => [p.sigla, [Math.round(p.votos), p.escanos]]));
}
const votos = (r: Record<string, number[]>) => Object.fromEntries(Object.entries(r).map(([s, [v]]) => [s, v]));
const escanos = (r: Record<string, number[]>) => Object.fromEntries(Object.entries(r).map(([s, [, e]]) => [s, e]));

const editaA = (n: number) => {
  const edits = emptyEdits();
  edits.votos["01"] = { A: n };
  return edits;
};

describe("el orden de las operaciones del escenario", () => {
  const base = circ({ A: 600, B: 400 });

  it("en una versión, las ediciones antes que los trasvases", () => {
    // A = 800 y luego el 50 % de A a B: 400 / 800 (al revés serían 800 / 700).
    expect(votos(simular(base, [{ edits: editaA(800), transferencias: [{ desde: "A", hacia: "B", pct: 50 }] }]))).toEqual({ A: 400, B: 800 });
  });

  it("en una versión, los trasvases antes que el swing", () => {
    // El 50 % de A a B (300 / 700) y luego B −10 pp sobre los 1.000 válidos (600, y A absorbe: 400).
    // Al revés: B −10 pp (300; A 700) y luego el 50 % de A: 350 / 650.
    expect(votos(simular(base, [{ transferencias: [{ desde: "A", hacia: "B", pct: 50 }], deltas: { B: -10 } }]))).toEqual({ A: 400, B: 600 });
  });

  it("en la cadena, cada versión sobre lo que deja su padre (la edición del hijo pisa el trasvase del padre)", () => {
    // Padre: el 50 % de A a B (300 / 700). Hijo: A = 600, sobre eso: 600 / 700.
    expect(votos(simular(base, [{ transferencias: [{ desde: "A", hacia: "B", pct: 50 }] }, { edits: editaA(600) }]))).toEqual({ A: 600, B: 700 });
  });

  it("los escaños, con la regla de la versión propia (no la del padre)", () => {
    // 5 escaños con 6.100 / 2.000 / 1.400 / 500: D'Hondt da 4 / 1 / 0 / 0; Sainte-Laguë, 3 / 1 / 1 / 0.
    const tres = circ({ A: 6100, B: 2000, C: 1400, D: 500 }, 5);
    const dhondt = escanos(simular(tres, [{ method: "dhondt" }]));
    const sainteLague = escanos(simular(tres, [{ method: "sainte_lague" }]));
    expect(dhondt).toEqual({ A: 4, B: 1, C: 0, D: 0 });
    expect(sainteLague).toEqual({ A: 3, B: 1, C: 1, D: 0 });
    expect(escanos(simular(tres, [{ method: "dhondt" }, { method: "sainte_lague" }]))).toEqual(sainteLague);
    expect(escanos(simular(tres, [{ method: "sainte_lague" }, { method: "dhondt" }]))).toEqual(dhondt);
    // Y la barrera también: con el 15 % en el hijo, C (14 %) se queda fuera aunque el padre la pusiera al 3 %.
    expect(escanos(simular(tres, [{ method: "sainte_lague", umbralPct: 0.03 }, { method: "sainte_lague", umbralPct: 0.15 }])).C).toBe(0);
  });
});
