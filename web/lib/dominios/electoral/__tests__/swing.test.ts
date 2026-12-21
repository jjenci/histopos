import { describe, expect, it } from "vitest";
import { applySwing } from "../motor/swing";
import type { CircunscripcionBase } from "@/lib/types";

const sum = (r: Record<string, number>) => Object.values(r).reduce((s, v) => s + v, 0);

// 980 votos a candidaturas sobre 1000 válidos (20 en blanco).
const circ = (votos: Record<string, number>): CircunscripcionBase => ({
  clave: "01",
  nombre: "Prueba",
  escanos: 4,
  votos_validos: 1000,
  votos_por_partido: votos,
});
const BASE = { PP: 400, PSOE: 350, VOX: 30, SUMAR: 200 };

describe("applySwing · el swing mueve voto, no lo crea", () => {
  it("un Δpp normal lo absorbe el resto en proporción", () => {
    const r = applySwing(circ(BASE), { PP: 5 });
    expect(r.PP).toBe(450);
    expect(sum(r)).toBeCloseTo(980);
    expect(r.PSOE / r.SUMAR).toBeCloseTo(350 / 200);
  });

  it("quitar más de lo que el partido tiene solo reparte lo que tenía", () => {
    // VOX tiene el 3 %: −10 pp lo deja a 0 y el resto gana 30 votos, no 100.
    const r = applySwing(circ(BASE), { VOX: -10 });
    expect(r.VOX).toBe(0);
    expect(sum(r)).toBeCloseTo(980);
  });

  it("un partido que no se presenta en la circunscripción no mueve nada", () => {
    const r = applySwing(circ(BASE), { ERC: -5 });
    expect(sum(r)).toBeCloseTo(980);
    expect(r.PP).toBe(400);
  });

  it("subir más de lo que el resto puede ceder no supera el total", () => {
    const r = applySwing(circ(BASE), { PP: 70 });
    expect(r).toMatchObject({ PSOE: 0, VOX: 0, SUMAR: 0 });
    expect(r.PP).toBeCloseTo(980);
  });

  it("con todos los partidos ajustados el total tampoco cambia", () => {
    const r = applySwing(circ(BASE), { PP: 5, PSOE: 5, VOX: 5, SUMAR: 5 });
    expect(sum(r)).toBeCloseTo(980);
    expect(Math.min(...Object.values(r))).toBeGreaterThanOrEqual(0);
  });
});
