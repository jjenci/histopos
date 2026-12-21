import { describe, expect, it } from "vitest";
import { applyEdits, conCampoDeParticipacion, effectivePartidos, emptyEdits, participacionLeida } from "../motor/edits";
import type { CircunscripcionBase, Partido } from "@/lib/types";

const circ = (): CircunscripcionBase[] => [
  {
    clave: "28",
    nombre: "Madrid",
    escanos: 37,
    votos_validos: 100, // blancos implícitos = 100 - (60 + 30) = 10
    votos_por_partido: { A: 60, B: 30 },
  },
];

describe("applyEdits", () => {
  it("sobrescribe votos y recalcula válidos manteniendo los blancos", () => {
    const e = emptyEdits();
    e.votos["28"] = { A: 40 };
    const out = applyEdits(circ(), e)[0];
    expect(out.votos_por_partido.A).toBe(40);
    expect(out.votos_validos).toBe(40 + 30 + 10); // 80
  });

  it("elimina un partido en todo el territorio", () => {
    const e = emptyEdits();
    e.removed = ["B"];
    const out = applyEdits(circ(), e)[0];
    expect(out.votos_por_partido.B).toBeUndefined();
    expect(out.votos_validos).toBe(60 + 10); // 70
  });

  it("añade un partido nuevo a una unidad", () => {
    const e = emptyEdits();
    e.votos["28"] = { C: 25 };
    const out = applyEdits(circ(), e)[0];
    expect(out.votos_por_partido.C).toBe(25);
  });

  it("sobrescribe los escaños de la circunscripción", () => {
    const e = emptyEdits();
    e.escanos["28"] = 50;
    expect(applyEdits(circ(), e)[0].escanos).toBe(50);
  });

  it("fusiona miembros sumando sus votos en la sigla resultante", () => {
    const e = emptyEdits();
    e.fusiones = [{ sigla: "AB", color: "#000", miembros: ["A", "B"] }];
    const out = applyEdits(circ(), e)[0];
    expect(out.votos_por_partido.A).toBeUndefined();
    expect(out.votos_por_partido.B).toBeUndefined();
    expect(out.votos_por_partido.AB).toBe(90);
    expect(out.votos_validos).toBe(90 + 10); // + blancos
  });

  it("editar los votos de un partido fusionado fija su total, sin volver a sumar a los miembros", () => {
    const e = emptyEdits();
    e.fusiones = [{ sigla: "AB", color: "#000", miembros: ["A", "B"] }];
    e.votos["28"] = { AB: 50 };
    const out = applyEdits(circ(), e)[0];
    expect(out.votos_por_partido).toEqual({ AB: 50 });
    expect(out.votos_validos).toBe(50 + 10); // + blancos
  });

  it("lo mismo cuando la fusión reusa la sigla de un miembro", () => {
    const e = emptyEdits();
    e.fusiones = [{ sigla: "A", color: "#000", miembros: ["A", "B"] }];
    e.votos["28"] = { A: 50 };
    expect(applyEdits(circ(), e)[0].votos_por_partido).toEqual({ A: 50 });
  });

  it("un override sobre un MIEMBRO sigue entrando en la suma de la fusión", () => {
    const e = emptyEdits();
    e.fusiones = [{ sigla: "AB", color: "#000", miembros: ["A", "B"] }];
    e.votos["28"] = { A: 40 };
    expect(applyEdits(circ(), e)[0].votos_por_partido).toEqual({ AB: 70 });
  });

  it("renombra una sigla remapeando los votos del baseline", () => {
    const e = emptyEdits();
    e.renames = { A: "X" };
    const out = applyEdits(circ(), e)[0];
    expect(out.votos_por_partido.A).toBeUndefined();
    expect(out.votos_por_partido.X).toBe(60);
    expect(out.votos_por_partido.B).toBe(30);
  });

  it("renombrar a una sigla existente fusiona los votos", () => {
    const e = emptyEdits();
    e.renames = { A: "B" }; // A→B: se suman
    const out = applyEdits(circ(), e)[0];
    expect(out.votos_por_partido.A).toBeUndefined();
    expect(out.votos_por_partido.B).toBe(90);
  });

  it("override de participación: censo/válidos explícitos se respetan", () => {
    const e = emptyEdits();
    e.participacion["28"] = { censo: 500, validos: 95, blancos: 5 };
    const out = applyEdits(circ(), e)[0];
    expect(out.censo).toBe(500);
    expect(out.votos_validos).toBe(95); // override explícito, no derivado
    expect(out.blancos).toBe(5);
  });

  it("la participación se guarda por la clave de la medida; lo guardado con la clave vieja se sigue leyendo (ELL-26)", () => {
    // Lo nuevo: `censo_electoral`, `votos_validos`, `votos_blancos`… (las medidas del catálogo).
    let p = conCampoDeParticipacion(undefined, "validos", 95);
    p = conCampoDeParticipacion(p, "censo", 500);
    expect(p).toEqual({ votos_validos: 95, censo_electoral: 500 });
    // Reescribir un campo guardado con la clave vieja la cambia por la nueva (no quedan las dos).
    expect(conCampoDeParticipacion({ validos: 90, blancos: 5 }, "validos", 95)).toEqual({ blancos: 5, votos_validos: 95 });
    // Leer: lo viejo y lo nuevo dan lo mismo; si están las dos, manda la nueva.
    expect(participacionLeida({ censo: 500, validos: 95, blancos: 5 })).toEqual({ censo: 500, validos: 95, blancos: 5 });
    expect(participacionLeida({ censo_electoral: 500, votos_validos: 95, votos_blancos: 5 })).toEqual({ censo: 500, validos: 95, blancos: 5 });
    expect(participacionLeida({ validos: 1, votos_validos: 95 })).toEqual({ validos: 95 });
    // Y el motor aplica igual una edición guardada con cualquiera de las dos.
    const viejo = emptyEdits();
    viejo.participacion["28"] = { censo: 500, validos: 95, blancos: 5 };
    const nuevo = emptyEdits();
    nuevo.participacion["28"] = { censo_electoral: 500, votos_validos: 95, votos_blancos: 5 };
    expect(applyEdits(circ(), nuevo)).toEqual(applyEdits(circ(), viejo));
  });

  it("sin override de válidos, deriva de la suma + blancos del baseline", () => {
    const e = emptyEdits();
    e.votos["28"] = { A: 40 };
    const out = applyEdits(circ(), e)[0];
    expect(out.votos_validos).toBe(40 + 30 + 10); // 80
  });
});

describe("effectivePartidos", () => {
  it("quita eliminados y añade/recolorea", () => {
    const partidos: Partido[] = [
      { sigla: "A", color: "#111" },
      { sigla: "B", color: "#222" },
    ];
    const e = emptyEdits();
    e.removed = ["B"];
    e.partidos = { C: { color: "#333" }, A: { color: "#999" } };
    const out = effectivePartidos(partidos, e);
    expect(out.find((p) => p.sigla === "B")).toBeUndefined();
    expect(out.find((p) => p.sigla === "A")?.color).toBe("#999");
    expect(out.find((p) => p.sigla === "C")?.color).toBe("#333");
  });

  it("la fusión elimina los miembros y añade la sigla resultante", () => {
    const partidos: Partido[] = [
      { sigla: "A", color: "#111" },
      { sigla: "B", color: "#222" },
    ];
    const e = emptyEdits();
    e.fusiones = [{ sigla: "AB", color: "#000", miembros: ["A", "B"] }];
    const out = effectivePartidos(partidos, e);
    expect(out.map((p) => p.sigla)).toEqual(["AB"]);
    expect(out[0].color).toBe("#000");
  });

  it("renombra la sigla y conserva nombre largo", () => {
    const partidos: Partido[] = [{ sigla: "A", color: "#111", nombre: "Partido A" }];
    const e = emptyEdits();
    e.renames = { A: "X" };
    e.partidos = { X: { color: "#111", nombre: "Partido X" } };
    const out = effectivePartidos(partidos, e);
    expect(out.map((p) => p.sigla)).toEqual(["X"]);
    expect(out[0].nombre).toBe("Partido X");
  });
});
