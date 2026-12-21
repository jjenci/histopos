/**
 * Las cifras de un bloque de dominio con la regla de cada medida (fase 5, P6a3): `agregarCifras` y
 * `mediaRecompuesta` de `lib/core/agregado.ts`, sin ningún dominio.
 */
import { describe, expect, it } from "vitest";
import { agregarCifras, mediaRecompuesta } from "@/lib/core/agregado";

const m = (o: Record<string, number>) => new Map(Object.entries(o));

describe("agregarCifras", () => {
  it("suma, omite lo no agregable y pondera con el peso de la misma fila", () => {
    const out = agregarCifras(
      [m({ a: 1, r: 10, w: 1, x: 5 }), m({ a: 2, w: 3, r: 20 }), m({ b: 4 })],
      (k) => ({ modo: k === "x" ? "no_agregable" : k === "r" ? "media_ponderada" : "suma" }),
      (k) => (k === "r" ? "w" : undefined),
    );
    expect([...out]).toEqual([["a", 3], ["r", 17.5], ["w", 4], ["b", 4]]);
  });

  it("una media ponderada sin peso cae a la media simple; sin miembros, nada", () => {
    expect(agregarCifras([m({ r: 1 }), m({ r: 3 })], () => ({ modo: "media_ponderada" })).get("r")).toBe(2);
    expect(agregarCifras([], () => ({ modo: "suma" })).size).toBe(0);
  });

  it("suma miembro a miembro en su orden (bit a bit como un bucle)", () => {
    const vs = [0.1, 0.2, 0.3, 1e16, -1e16, 0.7];
    let t = 0;
    for (const v of vs) t += v;
    expect(agregarCifras(vs.map((v) => m({ a: v })), () => ({ modo: "suma" })).get("a")).toBe(t);
  });
});

describe("mediaRecompuesta", () => {
  it("es la razón de las sumas, y 0 sin peso", () => {
    expect(mediaRecompuesta(1500, 2000)).toBe(1500 / 2000);
    expect(mediaRecompuesta(7, 0)).toBe(0);
    expect(mediaRecompuesta(0, 0)).toBe(0);
  });
});
