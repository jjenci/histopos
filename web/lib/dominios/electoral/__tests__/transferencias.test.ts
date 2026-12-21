import { describe, expect, it } from "vitest";
import { applyTransfers, simular, type Transferencia } from "../motor/swing";
import { cambiosElectorales } from "../escenario";
import { hayTrasvase, opsEfectivas } from "../motor/ops";
import { origenDeTerritorio } from "@/lib/core/origen";
import type { CircunscripcionBase } from "@/lib/types";
import { versionDePrueba as mkVersion } from "./_version";

describe("applyTransfers", () => {
  const votos = { A: 1000, B: 400, C: 100 };

  it("mueve el % indicado del origen al destino", () => {
    const out = applyTransfers(votos, [{ desde: "A", hacia: "B", pct: 30 }]);
    expect(out.A).toBe(700);
    expect(out.B).toBe(400 + 300);
    expect(out.C).toBe(100);
  });

  it("conserva el total de votos", () => {
    const total = Object.values(votos).reduce((s, v) => s + v, 0);
    const out = applyTransfers(votos, [{ desde: "A", hacia: "C", pct: 55 }]);
    expect(Object.values(out).reduce((s, v) => s + v, 0)).toBeCloseTo(total);
  });

  it("nunca deja votos negativos (acota pct a 0..100)", () => {
    const out = applyTransfers(votos, [{ desde: "A", hacia: "B", pct: 150 }]);
    expect(out.A).toBe(0);
    expect(out.B).toBe(400 + 1000);
  });

  it("aplica los trasvases en orden (los posteriores ven el resultado previo)", () => {
    // A→B 50% (A=500, B=900); luego B→C 50% (B=450, C=550)
    const ts: Transferencia[] = [
      { desde: "A", hacia: "B", pct: 50 },
      { desde: "B", hacia: "C", pct: 50 },
    ];
    const out = applyTransfers(votos, ts);
    expect(out.A).toBe(500);
    expect(out.B).toBe(450);
    expect(out.C).toBe(550);
  });

  it("ignora trasvases nulos, a sí mismo o sin votos en origen", () => {
    const out = applyTransfers(votos, [
      { desde: "A", hacia: "A", pct: 50 },
      { desde: "B", hacia: "C", pct: 0 },
      { desde: "Z", hacia: "A", pct: 30 },
    ]);
    expect(out).toEqual(votos);
  });

  it("no muta la entrada", () => {
    const original = { ...votos };
    applyTransfers(votos, [{ desde: "A", hacia: "B", pct: 30 }]);
    expect(votos).toEqual(original);
  });
});

describe("simular con transferencias", () => {
  const circ: CircunscripcionBase[] = [
    {
      clave: "01",
      nombre: "Prov",
      escanos: 5,
      votos_validos: 1500,
      votos_por_partido: { A: 1000, B: 400, C: 100 },
    },
  ];

  it("aplica el trasvase antes de repartir y refleja el voto nacional", () => {
    const sim = simular(circ, {}, { method: "dhondt", umbralPct: 0.03, transferencias: [{ desde: "A", hacia: "B", pct: 100 }] });
    expect(sim.votosNacional.A).toBe(0);
    expect(sim.votosNacional.B).toBe(1400);
    // Con A a 0, B se lleva todos los escaños que pasan la barrera.
    expect(sim.totales.A ?? 0).toBe(0);
  });
});

describe("integración con escenario", () => {
  it("cambiosElectorales reporta los trasvases activos y no los nulos", () => {
    const v = mkVersion({
      transferencias: [
        { desde: "VOX", hacia: "PP", pct: 25 },
        { desde: "A", hacia: "A", pct: 50 }, // ignorado
        { desde: "B", hacia: "C", pct: 0 }, // ignorado
      ],
    });
    const ch = cambiosElectorales(v);
    expect(ch.trasvases).toEqual([{ desde: "VOX", hacia: "PP", pct: 25 }]);
    expect(ch.vacio).toBe(false);
  });

  it("un trasvase activo marca la procedencia como transformada", () => {
    const v = mkVersion({ transferencias: [{ desde: "VOX", hacia: "PP", pct: 25 }] });
    expect(hayTrasvase(opsEfectivas(v).transferencias)).toBe(true);
    expect(origenDeTerritorio(v, "01")).toBe("transformado");
  });
});
