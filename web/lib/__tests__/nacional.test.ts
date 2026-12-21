import { describe, expect, it } from "vitest";
import { nacionalCirc } from "../core/nacional";
import { apportion } from "../dominios/electoral/motor/apportion";
import type { CircunscripcionBase } from "../types";

function circ(
  codigo: string,
  votos: Record<string, number>,
  escanos: number,
  extra?: Partial<CircunscripcionBase>,
): CircunscripcionBase {
  const validos = Object.values(votos).reduce((s, v) => s + v, 0);
  return {
    clave: codigo,
    nombre: codigo,
    escanos,
    votos_validos: validos,
    votos_por_partido: votos,
    censo: validos * 2,
    votantes: validos,
    blancos: 0,
    nulos: 0,
    ...extra,
  };
}

describe("nacionalCirc (España como distrito único)", () => {
  it("devuelve null sin circunscripciones", () => {
    expect(nacionalCirc([], { codigo: "id:77" })).toBeNull();
  });

  it("suma votos/censo nacionales y la capacidad total de escaños en un único reparto", () => {
    // Las capacidades de las circunscripciones suman 350 (como en España real); el
    // distrito único reparte esa Σ, derivada del dato (no una constante hardcodeada).
    const circs = [
      circ("01", { PSOE: 600, PP: 400 }, 200),
      circ("02", { PP: 700, PSOE: 300 }, 150),
    ];
    // La raíz por su clave (la de la jerarquía, fase 3, C9a): es la de sus ediciones.
    const es = nacionalCirc(circs, { codigo: "id:77", nombre: "España" })!;

    expect(es.clave).toBe("id:77");
    expect(es.nombre).toBe("España");
    // Capacidad = suma de las capacidades por circunscripción (200 + 150 = 350).
    expect(es.escanos).toBe(350);
    expect(es.votos_por_partido.PSOE).toBe(900);
    expect(es.votos_por_partido.PP).toBe(1100);
    expect(es.votos_validos).toBe(2000);
    expect(es.censo).toBe(4000);

    // El reparto distrito único reparte exactamente esa capacidad sobre el voto nacional.
    const reparto = apportion(es.votos_por_partido, es.escanos, es.votos_validos, "dhondt", 0.03);
    const total = Object.values(reparto).reduce((s, v) => s + v, 0);
    expect(total).toBe(350);
    // PP tiene más voto nacional → más escaños que PSOE.
    expect(reparto.PP).toBeGreaterThan(reparto.PSOE);
  });
});
