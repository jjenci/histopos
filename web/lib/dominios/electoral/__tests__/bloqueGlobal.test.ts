import { describe, expect, it } from "vitest";
import { operacionSimulacion } from "../simulacion";
import type { Fila } from "@/lib/core/fila";
import type { CircunscripcionBase as Circ, Partido as P } from "@/lib/types";
import type { SimVersion as V } from "../opsEscenario";

// La simulación como operación del escenario (fase 5, P7b), con la forma de las funciones a las que
// sustituye (`resolveScenario`): los mismos casos dicen lo mismo.
const resolver = <T extends Fila>(v: V | null, circs: Circ[], filas: T[], ps: P[], byId: Map<string, V> = new Map()) => {
  const op = operacionSimulacion(v, byId);
  return op ? op.sobreCircunscripciones(circs, filas, ps) : filas;
};
import { versionDePrueba as mkVersion } from "./_version";
import { emptyEdits } from "../motor/edits";
import { clasificacionAFusiones } from "../motor/bloqueTransform";
import type { CircunscripcionBase, Partido, VotosPartido } from "@/lib/types";
import type { SimVersion } from "../opsEscenario";
import type { Clasificacion } from "@/lib/clasificacion";
import type { ResultadoAmbito } from "@/lib/dominios/electoral/tipos";
import { conBloque, plana } from "@/lib/__tests__/_bloque";

function vp(sigla: string, votos: number, escanos: number): VotosPartido {
  return { sigla, color: "#111", votos, pct: 0, escanos };
}

const partidos: Partido[] = [
  { sigla: "PP", color: "#2b6" },
  { sigla: "VOX", color: "#093" },
  { sigla: "PSOE", color: "#c33" },
  { sigla: "SUMAR", color: "#e55" },
];

/** Circunscripción con PP+VOX (550) y PSOE+SUMAR (400), 5 escaños. */
const baseCirc: CircunscripcionBase[] = [
  {
    clave: "01", nombre: "P1", escanos: 5, votos_validos: 1000,
    votos_por_partido: { PP: 350, VOX: 200, PSOE: 300, SUMAR: 100 },
    censo: 1200, votantes: 1000, blancos: 50, nulos: 0,
  },
];
const provItems: ResultadoAmbito[] = [
  conBloque({
    id: 1, clave: "01", nombre: "P1",
    ganador: vp("PP", 350, 2),
    partidos: [vp("PP", 350, 2), vp("VOX", 200, 1), vp("PSOE", 300, 1), vp("SUMAR", 100, 1)],
    participacion: { censo: 1200, votantes: 1000, validos: 1000, blancos: 50, nulos: 0, pct: 1000 / 1200 },
    escanos_circunscripcion: 5,
  }),
];

const clasif: Clasificacion = {
  id: "c", label: "Espectro", fuente: "usuario", editable: true,
  grupos: [
    { id: "der", label: "Derecha", color: "#2563eb", siglas: ["PP", "VOX"] },
    { id: "izq", label: "Izquierda", color: "#e11d48", siglas: ["PSOE", "SUMAR"] },
    { id: "vacio", label: "Vacío", color: "#000", siglas: [] },
  ],
};

/** Escenario GLOBAL que materializa la clasificación como fusiones. */
function mkGlobal(): SimVersion {
  return mkVersion({
    id: "g", label: "Espectro", ambito: "global",
    edits: { ...emptyEdits(), fusiones: clasificacionAFusiones(clasif) },
  });
}

describe("clasificacionAFusiones", () => {
  it("una fusión por grupo NO vacío, marcada normalizado", () => {
    const f = clasificacionAFusiones(clasif);
    expect(f).toHaveLength(2); // el grupo vacío se omite
    const der = f.find((x) => x.sigla === "Derecha")!;
    expect(der.color).toBe("#2563eb");
    expect(der.miembros).toEqual(["PP", "VOX"]);
    expect(der.normalizado).toBe(true);
  });
});

describe("Bloque como transformación global", () => {
  it("Real + global: fusiona los partidos y el ganador es el bloque", () => {
    const byId = new Map<string, SimVersion>([["g", mkGlobal()]]);
    const out = resolver(mkGlobal(), baseCirc, provItems, partidos, byId);
    const siglas = plana(out[0]).partidos.map((p) => p.sigla).sort();
    expect(siglas).toEqual(["Derecha", "Izquierda"]);
    const der = plana(out[0]).partidos.find((p) => p.sigla === "Derecha")!;
    expect(der.votos).toBe(550);
    expect(der.color).toBe("#2563eb"); // color del grupo, no gris
    expect(plana(out[0]).ganador?.sigla).toBe("Derecha");
    // 5 escaños D'Hondt 550/400 → 3/2.
    expect(der.escanos).toBe(3);
  });

  it("local derivado del global ve el voto ya fusionado (trasvase entre bloques)", () => {
    const global = mkGlobal();
    // Local cuelga del global; trasvasa el 50% de Derecha a Izquierda.
    const local = mkVersion({
      id: "L", base: { kind: "escenario", parentId: "g" },
      transferencias: [{ desde: "Derecha", hacia: "Izquierda", pct: 50 }],
    });
    const byId = new Map<string, SimVersion>([["g", global], ["L", local]]);
    const out = resolver(local, baseCirc, provItems, partidos, byId);
    const izq = plana(out[0]).partidos.find((p) => p.sigla === "Izquierda")!;
    const der = plana(out[0]).partidos.find((p) => p.sigla === "Derecha")!;
    expect(der.votos).toBe(275); // 550 - 50%
    expect(izq.votos).toBe(675); // 400 + 275
    expect(plana(out[0]).ganador?.sigla).toBe("Izquierda");
  });

  it("aplica a otra elección con siglas históricas distintas (match normalizado)", () => {
    // Otra elección: mismas familias con variantes de sigla (P.S.O.E., PODEMOS…).
    const circ2: CircunscripcionBase[] = [
      {
        clave: "01", nombre: "P1", escanos: 5, votos_validos: 1000,
        votos_por_partido: { PP: 600, "P.S.O.E.": 250, PODEMOS: 150 },
        censo: 1200, votantes: 1000, blancos: 0, nulos: 0,
      },
    ];
    const items2: ResultadoAmbito[] = [
      conBloque({
        id: 1, clave: "01", nombre: "P1", ganador: vp("PP", 600, 3),
        partidos: [vp("PP", 600, 3), vp("P.S.O.E.", 250, 1), vp("PODEMOS", 150, 1)],
        participacion: { censo: 1200, votantes: 1000, validos: 1000, blancos: 0, nulos: 0, pct: 1000 / 1200 },
        escanos_circunscripcion: 5,
      }),
    ];
    // Clasificación con PODEMOS también en izquierda.
    const clasif2: Clasificacion = {
      ...clasif,
      grupos: [
        { id: "der", label: "Derecha", color: "#2563eb", siglas: ["PP", "VOX"] },
        { id: "izq", label: "Izquierda", color: "#e11d48", siglas: ["PSOE", "PODEMOS"] },
      ],
    };
    const global = mkVersion({ id: "g", label: "Espectro", ambito: "global", edits: { ...emptyEdits(), fusiones: clasificacionAFusiones(clasif2) } });
    const byId = new Map<string, SimVersion>([["g", global]]);
    const out = resolver(global, circ2, items2, partidos, byId);
    const siglas = plana(out[0]).partidos.map((p) => p.sigla).sort();
    expect(siglas).toEqual(["Derecha", "Izquierda"]);
    const izq = plana(out[0]).partidos.find((p) => p.sigla === "Izquierda")!;
    expect(izq.votos).toBe(400); // 250 (P.S.O.E.) + 150 (PODEMOS)
  });
});
