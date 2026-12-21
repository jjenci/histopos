import { describe, it, expect } from "vitest";
import { agruparAmbito, agruparAgregado } from "../motor/grupos";
import type { Clasificacion } from "@/lib/clasificacion";
import type { VotosPartido } from "@/lib/types";
import type { ResultadoAmbito } from "@/lib/dominios/electoral/tipos";
import { conBloque, plana } from "@/lib/__tests__/_bloque";

// Clasificación de prueba: Izquierda [PSOE, SUMAR], Derecha [PP, VOX]. ERC sin grupo.
const CLASIF: Clasificacion = {
  id: "test",
  label: "Test",
  fuente: "usuario",
  editable: true,
  grupos: [
    { id: "izq", label: "Izquierda", color: "#e11d48", siglas: ["PSOE", "SUMAR"] },
    { id: "der", label: "Derecha", color: "#2563eb", siglas: ["PP", "VOX"] },
  ],
};

// La regla del re-reparto la pone quien agrupa (no hay una por defecto): la de siempre de estos tests.
const REREPARTO = { modo: "rereparto", method: "dhondt", umbralPct: 0.03 } as const;

type P = [sigla: string, votos: number, escanos: number];
function prov(codigo: string, escanosCirc: number, validos: number, ps: P[]): ResultadoAmbito {
  const partidos: VotosPartido[] = ps
    .map(([sigla, votos, escanos]) => ({ sigla, color: "#888", votos, pct: votos / validos, escanos }))
    .sort((a, b) => b.votos - a.votos);
  return conBloque({
    id: Number(codigo),
    clave: codigo,
    nombre: codigo,
    ganador: partidos[0] ?? null,
    partidos,
    participacion: { censo: validos * 2, votantes: validos, validos, blancos: 0, nulos: 0, pct: 0.5 },
    escanos_circunscripcion: escanosCirc,
  });
}

// Escenario calculado a mano: 7 escaños, válidos 83.000.
// PSOE 30000, SUMAR 7000, PP 22000, VOX 6000, ERC 18000.
//  · D'Hondt individual → PSOE3 PP2 ERC2 (SUMAR0 VOX0).
//  · Reales por grupo   → Izq3 Der2 ERC2.
//  · Re-reparto (bloques como candidatura única) → Izq3 Der3 ERC1 (la Derecha gana la
//    "prima": VOX, que solo desperdiciaba votos, sumado a PP arrebata un escaño a ERC).
const ITEM = prov("28", 7, 83000, [
  ["PSOE", 30000, 3],
  ["SUMAR", 7000, 0],
  ["PP", 22000, 2],
  ["VOX", 6000, 0],
  ["ERC", 18000, 2],
]);

const seatsBySigla = (r: ResultadoAmbito) =>
  Object.fromEntries(plana(r).partidos.map((p) => [p.sigla, p.escanos]));
const votesBySigla = (r: ResultadoAmbito) =>
  Object.fromEntries(plana(r).partidos.map((p) => [p.sigla, p.votos]));

describe("core/grupos · agruparAmbito", () => {
  it("modo reales: suma votos y escaños por grupo, conserva partidos sin grupo", () => {
    const r = agruparAmbito(ITEM, CLASIF, { modo: "reales" });
    expect(votesBySigla(r)).toEqual({ Izquierda: 37000, Derecha: 28000, ERC: 18000 });
    expect(seatsBySigla(r)).toEqual({ Izquierda: 3, Derecha: 2, ERC: 2 });
    // Σ escaños preservada.
    expect(plana(r).partidos.reduce((s, p) => s + p.escanos, 0)).toBe(7);
  });

  it("modo rereparto: D'Hondt sobre votos por bloque (prima de unión)", () => {
    const r = agruparAmbito(ITEM, CLASIF, REREPARTO);
    expect(seatsBySigla(r)).toEqual({ Izquierda: 3, Derecha: 3, ERC: 1 });
    // Los votos no cambian entre modos.
    expect(votesBySigla(r)).toEqual({ Izquierda: 37000, Derecha: 28000, ERC: 18000 });
  });

  it("el ganador se decide por votos (estable entre modos) y lleva el color del grupo", () => {
    const reales = agruparAmbito(ITEM, CLASIF, { modo: "reales" });
    const rep = agruparAmbito(ITEM, CLASIF, REREPARTO);
    expect(plana(reales).ganador?.sigla).toBe("Izquierda");
    expect(plana(rep).ganador?.sigla).toBe("Izquierda");
    expect(plana(reales).ganador?.color).toBe("#e11d48");
  });

  it("recompone pct sobre los válidos del ámbito", () => {
    const r = agruparAmbito(ITEM, CLASIF, { modo: "reales" });
    const izq = plana(r).partidos.find((p) => p.sigla === "Izquierda")!;
    expect(izq.pct).toBeCloseTo(37000 / 83000, 6);
  });
});

describe("core/grupos · agruparAgregado", () => {
  it("re-reparte por provincia y luego SUMA (no distrito único)", () => {
    const r = agruparAgregado([ITEM, ITEM], CLASIF, REREPARTO, {
      clave: "ES",
      nombre: "España",
    });
    expect(r).not.toBeNull();
    expect(seatsBySigla(r!)).toEqual({ Izquierda: 6, Derecha: 6, ERC: 2 });
    expect(votesBySigla(r!)).toEqual({ Izquierda: 74000, Derecha: 56000, ERC: 36000 });
    // pct recompuesto sobre válidos agregados.
    expect(plana(r!).partidos.find((p) => p.sigla === "Izquierda")!.pct).toBeCloseTo(74000 / 166000, 6);
  });

  it("devuelve null sin items", () => {
    expect(agruparAgregado([], CLASIF, { modo: "reales" }, { clave: "ES", nombre: "España" })).toBeNull();
  });
});
