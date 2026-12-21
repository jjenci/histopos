import { describe, expect, it } from "vitest";
import { apportion } from "../motor/apportion";

const sum = (r: Record<string, number>) => Object.values(r).reduce((s, v) => s + v, 0);

describe("apportion", () => {
  it("D'Hondt coincide con el caso de Wikipedia", () => {
    const r = apportion({ A: 340000, B: 280000, C: 160000, D: 60000 }, 10, 840000, "dhondt", 0);
    expect(r).toEqual({ A: 4, B: 4, C: 2, D: 0 });
  });

  it("Sainte-Laguë reparte el total exacto de escaños", () => {
    const r = apportion({ A: 340000, B: 280000, C: 160000, D: 60000 }, 10, 840000, "sainte_lague", 0);
    expect(sum(r)).toBe(10);
  });

  it("Hare (resto mayor) reparte por cuota + restos", () => {
    // cuota = 200/10 = 20 → A=5, B=4, C=1 (sin restos pendientes).
    const r = apportion({ A: 100, B: 80, C: 20 }, 10, 200, "hare", 0);
    expect(r).toEqual({ A: 5, B: 4, C: 1 });
  });

  it("aplica la barrera sobre votos válidos", () => {
    // C = 50/2000 = 2.5 % < 3 % → fuera.
    const r = apportion({ A: 1200, B: 750, C: 50 }, 5, 2000, "dhondt", 0.03);
    expect(r.C).toBe(0);
    expect(sum(r)).toBe(5);
  });

  // Con primer divisor 0 todos los primeros cocientes son ∞: si hay más candidaturas
  // que escaños, esos escaños van a las más votadas, no a las primeras del objeto.
  it.each(["adams", "huntington_hill"] as const)("%s da los primeros escaños por votos, no por orden de clave", (m) => {
    expect(apportion({ mini: 40, medio: 300, grande: 660 }, 2, 1000, m, 0.03)).toEqual({
      mini: 0,
      medio: 1,
      grande: 1,
    });
  });

  it("un empate de cocientes se resuelve por votos totales, venga en el orden que venga", () => {
    // 2000/2 = 1000/1: el segundo escaño es de A (LOREG art. 163.1.d).
    expect(apportion({ A: 2000, B: 1000 }, 2, 3000, "dhondt", 0)).toEqual({ A: 2, B: 0 });
    expect(apportion({ B: 1000, A: 2000 }, 2, 3000, "dhondt", 0)).toEqual({ B: 0, A: 2 });
  });
});
