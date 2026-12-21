import { describe, expect, it } from "vitest";
import { repartirEdicion } from "@/lib/core/repartoEdicion";

// Editar un agregado = repartir el cambio entre sus miembros de forma que el agregado
// recompuesto dé EXACTAMENTE el valor escrito.

const suma = { modo: "suma" } as const;
const media = { modo: "media_ponderada", peso: "poblacion" } as const;

describe("repartirEdicion · suma", () => {
  it("escala cada miembro por nuevo/actual y la suma queda exacta", () => {
    const r = repartirEdicion({
      miembros: [{ codigo: "a", valor: 100 }, { codigo: "b", valor: 300 }],
      regla: suma, valorNuevo: 800, valorActual: 400,
    });
    expect(r).toEqual({ ok: true, escrituras: [{ codigo: "a", valor: 200 }, { codigo: "b", valor: 600 }] });
    if (r.ok) expect(r.escrituras.reduce((s, e) => s + e.valor, 0)).toBe(800);
  });
  it("los miembros sin dato no se tocan y no reciben parte", () => {
    const r = repartirEdicion({
      miembros: [{ codigo: "a", valor: 100 }, { codigo: "b", valor: null }],
      regla: suma, valorNuevo: 50, valorActual: 100,
    });
    expect(r).toEqual({ ok: true, escrituras: [{ codigo: "a", valor: 50 }] });
  });
  it("con el agregado a cero reparte a partes iguales", () => {
    const r = repartirEdicion({
      miembros: [{ codigo: "a", valor: 0 }, { codigo: "b", valor: 0 }],
      regla: suma, valorNuevo: 10, valorActual: 0,
    });
    expect(r).toEqual({ ok: true, escrituras: [{ codigo: "a", valor: 5 }, { codigo: "b", valor: 5 }] });
  });
  it("respeta signos: un saldo negativo se escala igual", () => {
    const r = repartirEdicion({
      miembros: [{ codigo: "a", valor: -20 }, { codigo: "b", valor: 30 }],
      regla: suma, valorNuevo: 20, valorActual: 10,
    });
    expect(r).toEqual({ ok: true, escrituras: [{ codigo: "a", valor: -40 }, { codigo: "b", valor: 60 }] });
  });
  it("un solo miembro toma el valor nuevo", () => {
    const r = repartirEdicion({ miembros: [{ codigo: "a", valor: 3 }], regla: suma, valorNuevo: 9, valorActual: 3 });
    expect(r).toEqual({ ok: true, escrituras: [{ codigo: "a", valor: 9 }] });
  });
});

describe("repartirEdicion · media ponderada", () => {
  it("aplica el mismo factor a cada miembro: la media ponderada escala sin tocar los pesos", () => {
    // pc = 10 (pob 1) y 30 (pob 3): media = (10·1+30·3)/4 = 25. Editar a 50 → k=2.
    const r = repartirEdicion({
      miembros: [{ codigo: "a", valor: 10 }, { codigo: "b", valor: 30 }],
      regla: media, valorNuevo: 50, valorActual: 25,
    });
    expect(r).toEqual({ ok: true, escrituras: [{ codigo: "a", valor: 20 }, { codigo: "b", valor: 60 }] });
    if (r.ok) {
      const pesos = { a: 1, b: 3 };
      const agg = r.escrituras.reduce((s, e) => s + e.valor * pesos[e.codigo as "a" | "b"], 0) / 4;
      expect(agg).toBe(50);
    }
  });
  it("con la media a cero cada miembro toma el valor nuevo", () => {
    const r = repartirEdicion({
      miembros: [{ codigo: "a", valor: 0 }, { codigo: "b", valor: 0 }],
      regla: media, valorNuevo: 7, valorActual: 0,
    });
    expect(r).toEqual({ ok: true, escrituras: [{ codigo: "a", valor: 7 }, { codigo: "b", valor: 7 }] });
  });
});

describe("repartirEdicion · rechazos", () => {
  it("un número índice no se reparte", () => {
    expect(
      repartirEdicion({ miembros: [{ codigo: "a", valor: 1 }], regla: { modo: "no_agregable" }, valorNuevo: 2, valorActual: 1 }),
    ).toEqual({ ok: false, motivo: "no_agregable" });
  });
  it("sin miembros con dato no hay nada que escribir", () => {
    expect(
      repartirEdicion({ miembros: [{ codigo: "a", valor: null }], regla: suma, valorNuevo: 2, valorActual: 1 }),
    ).toEqual({ ok: false, motivo: "sin_miembros" });
  });
});
