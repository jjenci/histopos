/**
 * `lib/map/rampas.ts`: la rampa secuencial perceptual y la divergente de los Δ
 * (docs/diseno-producto.md §4.2).
 */
import { describe, expect, it } from "vitest";
import {
  PASOS_RAMPA,
  RAMPA_DIVERGENTE,
  RAMPA_SECUENCIAL,
  colorDePaso,
  colorDivergente,
  colorSecuencial,
  degradadoCss,
  dominioDivergente,
  dominioDivergenteFijado,
  dominioFijado,
  dominioRobusto,
  esDominioDivergente,
  escalaDivergenteDe,
  posicionDivergente,
  interpolarRampa,
  oklabDe,
  oklchDe,
  pasosDeClases,
  posicionEnDominio,
  rampaDeColor,
  rampaDesdeTono,
} from "@/lib/map/rampas";
import { TOKENS_POR_DEFECTO, rgbaDe, type TemaMapa } from "@/lib/map/tokensMapa";

const TEMAS: TemaMapa[] = ["claro", "oscuro"];
const HEX = /^#[0-9a-f]{6}$/;
const L = (c: string) => oklabDe(c)![0];

/** Diferencia de tono en grados, por el camino corto. */
function difTono(a: number, b: number): number {
  const d = Math.abs(a - b) % 360;
  return d > 180 ? 360 - d : d;
}

describe("la rampa por defecto", () => {
  it("es la de los tokens --seq-* de cada tema, con nueve pasos", () => {
    expect(RAMPA_SECUENCIAL.claro).toEqual(TOKENS_POR_DEFECTO.claro.seq);
    expect(RAMPA_SECUENCIAL.oscuro).toEqual(TOKENS_POR_DEFECTO.oscuro.seq);
    for (const tema of TEMAS) expect(RAMPA_SECUENCIAL[tema]).toHaveLength(PASOS_RAMPA);
  });

  it("es monótona en claridad, con ΔL ≥ 0,06 entre pasos: baja en claro y sube en oscuro", () => {
    for (const tema of TEMAS) {
      const ls = RAMPA_SECUENCIAL[tema].map(L);
      for (let i = 1; i < ls.length; i++) {
        const delta = tema === "claro" ? ls[i - 1] - ls[i] : ls[i] - ls[i - 1];
        expect(delta, `${tema} ${i}`).toBeGreaterThanOrEqual(0.06);
      }
    }
  });
});

describe("interpolarRampa", () => {
  it("los extremos devuelven el primer y el último paso, y recorta lo que se sale", () => {
    for (const tema of TEMAS) {
      const p = RAMPA_SECUENCIAL[tema];
      expect(interpolarRampa(p, 0)).toBe(p[0]);
      expect(interpolarRampa(p, 1)).toBe(p[8]);
      expect(interpolarRampa(p, -3)).toBe(p[0]);
      expect(interpolarRampa(p, 7)).toBe(p[8]);
      expect(interpolarRampa(p, Number.NaN)).toBe(p[0]);
    }
  });

  it("en cada paso exacto devuelve ese paso tal cual", () => {
    const p = RAMPA_SECUENCIAL.claro;
    for (let i = 0; i < p.length; i++) expect(interpolarRampa(p, i / (p.length - 1))).toBe(p[i]);
  });

  it("la claridad L es monótona a lo largo de toda la rampa, en los dos temas", () => {
    for (const tema of TEMAS) {
      const p = RAMPA_SECUENCIAL[tema];
      let anterior = L(interpolarRampa(p, 0));
      for (let k = 1; k <= 64; k++) {
        const c = interpolarRampa(p, k / 64);
        expect(c).toMatch(HEX);
        const l = L(c);
        if (tema === "claro") expect(l, `${tema} ${k}`).toBeLessThan(anterior);
        else expect(l, `${tema} ${k}`).toBeGreaterThan(anterior);
        anterior = l;
      }
    }
  });

  it("entre dos pasos mezcla en OKLab (el punto medio tiene la claridad media)", () => {
    const m = interpolarRampa(["#000000", "#ffffff"], 0.5);
    expect(L(m)).toBeCloseTo(0.5, 2);
  });

  it("sale en hex, que entienden MapLibre y la frontera por contraste", () => {
    const c = interpolarRampa(RAMPA_SECUENCIAL.oscuro, 0.37);
    expect(c).toMatch(HEX);
    expect(rgbaDe(c)).not.toBeNull();
  });
});

describe("dominioRobusto", () => {
  it("con 50 valores o menos, la escala es el mínimo y el máximo de verdad", () => {
    const d = dominioRobusto([5, 1, 9, 3])!;
    expect([d.min, d.max]).toEqual([1, 9]);
    expect(d.mediana).toBe(4);
    expect([d.porDebajo, d.porEncima]).toEqual([0, 0]);
    expect(d.n).toBe(4);
  });

  it("un atípico no estira la escala: p2–p98, con lo que queda fuera contado", () => {
    const valores = [...Array.from({ length: 100 }, (_, i) => i + 1), 1e6];
    const d = dominioRobusto(valores)!;
    expect([d.min, d.max]).toEqual([3, 99]);
    expect(d.porDebajo).toBe(2);
    expect(d.porEncima).toBe(2);
    expect(d.mediana).toBe(51);
    // Y con el millón dentro, todos los demás saldrían del primer noveno de la rampa.
    expect(posicionEnDominio(50, [d.min, d.max])).toBeCloseTo(0.5, 1);
  });

  it("si el recorte deja una escala plana pero hay dispersión, vuelve al mínimo y al máximo", () => {
    const valores = [...Array.from({ length: 200 }, () => 0), 5, 10];
    const d = dominioRobusto(valores)!;
    expect([d.min, d.max]).toEqual([0, 10]);
    expect([d.porDebajo, d.porEncima]).toEqual([0, 0]);
  });

  it("ignora lo que no es un número finito; sin ninguno, null", () => {
    expect(dominioRobusto([Number.NaN, Infinity, 2, 4])).toMatchObject({ min: 2, max: 4, n: 2 });
    expect(dominioRobusto([])).toBeNull();
    expect(dominioRobusto([Number.NaN])).toBeNull();
  });

  it("dominioFijado respeta los extremos dados y cuenta lo que queda fuera", () => {
    expect(dominioFijado([-5, 10, 50, 120], [0, 100])).toEqual({
      min: 0,
      max: 100,
      mediana: 30,
      porDebajo: 1,
      porEncima: 1,
      n: 4,
    });
    expect(dominioFijado([], [0, 1])).toBeNull();
  });
});

describe("colorSecuencial y posicionEnDominio", () => {
  const p = RAMPA_SECUENCIAL.claro;

  it("el mínimo y el máximo de la escala son el primer y el último paso; fuera, recorta", () => {
    expect(colorSecuencial(10, [10, 20], p)).toBe(p[0]);
    expect(colorSecuencial(20, [10, 20], p)).toBe(p[8]);
    expect(colorSecuencial(-1e9, [10, 20], p)).toBe(p[0]);
    expect(colorSecuencial(1e9, [10, 20], p)).toBe(p[8]);
    expect(colorSecuencial(15, [10, 20], p)).toBe(p[4]);
  });

  it("con una escala de anchura cero (un valor, o todos iguales), el centro de la rampa", () => {
    expect(posicionEnDominio(3, [3, 3])).toBe(0.5);
    expect(posicionEnDominio(2, [3, 3])).toBe(0);
    expect(posicionEnDominio(4, [3, 3])).toBe(1);
  });
});

describe("rampaDesdeTono", () => {
  const colores = ["#e30613", "#1d84ce", "#63be21", "#f59e0b", "#8b5cf6", "#0ea5e9", "#e11d48"];

  it("conserva el tono del color (±5°) en los pasos con croma, en los dos temas", () => {
    for (const color of colores) {
      const h = oklchDe(color)![2];
      for (const tema of TEMAS) {
        const rampa = rampaDesdeTono(color, tema);
        expect(rampa).toHaveLength(PASOS_RAMPA);
        for (const paso of rampa) {
          expect(paso).toMatch(HEX);
          const [, C, hPaso] = oklchDe(paso)!;
          if (C > 0.02) expect(difTono(hPaso, h), `${color} ${tema} ${paso}`).toBeLessThanOrEqual(5);
        }
      }
    }
  });

  it("lleva la curva de claridad de la teal: de claro a oscuro en claro y al revés en oscuro", () => {
    for (const tema of TEMAS) {
      const ref = RAMPA_SECUENCIAL[tema].map(L);
      for (const color of colores) {
        rampaDesdeTono(color, tema).forEach((paso, i) => expect(L(paso)).toBeCloseTo(ref[i], 2));
      }
    }
  });

  it("un gris da una rampa de grises, y un color que no se entiende, la rampa por defecto", () => {
    for (const paso of rampaDesdeTono("#888888", "claro")) expect(oklchDe(paso)![1]).toBeLessThan(0.005);
    expect(rampaDesdeTono("no-es-un-color", "oscuro")).toEqual(RAMPA_SECUENCIAL.oscuro);
  });

  it("rampaDeColor: sin color, la por defecto vigente; con color, la de su tono", () => {
    const vigente = ["#000000", "#ffffff"];
    expect(rampaDeColor(null, "claro", vigente)).toBe(vigente);
    expect(rampaDeColor(null, "oscuro")).toBe(RAMPA_SECUENCIAL.oscuro);
    expect(rampaDeColor("#e30613", "oscuro", vigente)).toEqual(rampaDesdeTono("#e30613", "oscuro"));
  });
});

describe("pasosDeClases", () => {
  it("5 clases toman {2,4,5,6,8} y 7 clases {1,2,4,5,6,8,9} (§4.2)", () => {
    expect(pasosDeClases(5)).toEqual([2, 4, 5, 6, 8]);
    expect(pasosDeClases(7)).toEqual([1, 2, 4, 5, 6, 8, 9]);
  });

  it("de 1 a 9 clases, pasos enteros distintos y crecientes dentro de la rampa", () => {
    expect(pasosDeClases(0)).toEqual([]);
    expect(pasosDeClases(1)).toEqual([5]);
    for (let n = 1; n <= PASOS_RAMPA; n++) {
      const p = pasosDeClases(n);
      expect(p).toHaveLength(n);
      for (let i = 0; i < n; i++) {
        expect(Number.isInteger(p[i])).toBe(true);
        expect(p[i]).toBeGreaterThanOrEqual(1);
        expect(p[i]).toBeLessThanOrEqual(PASOS_RAMPA);
        if (i > 0) expect(p[i]).toBeGreaterThan(p[i - 1]);
      }
    }
    expect(pasosDeClases(9)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9]);
  });

  it("con más de nueve clases, posiciones fraccionarias del 1 al 9 que se interpolan", () => {
    const p = pasosDeClases(12);
    expect(p).toHaveLength(12);
    expect(p[0]).toBe(1);
    expect(p[11]).toBe(9);
    const colores = p.map((x) => colorDePaso(x, RAMPA_SECUENCIAL.claro));
    expect(new Set(colores).size).toBe(12);
  });

  it("colorDePaso de un paso entero es ese paso de la rampa", () => {
    for (const tema of TEMAS) expect(colorDePaso(4, RAMPA_SECUENCIAL[tema])).toBe(RAMPA_SECUENCIAL[tema][3]);
  });
});

describe("degradadoCss", () => {
  it("recorre todos los pasos de la rampa, del primero al último", () => {
    const css = degradadoCss(RAMPA_SECUENCIAL.claro);
    expect(css.startsWith("linear-gradient(to right, ")).toBe(true);
    for (const c of RAMPA_SECUENCIAL.claro) expect(css).toContain(c);
    expect(css).toContain(`${RAMPA_SECUENCIAL.claro[0]} 0.00%`);
    expect(css).toContain(`${RAMPA_SECUENCIAL.claro[8]} 100.00%`);
  });
});

describe("la rampa divergente (Δ)", () => {
  it("es la de los tokens --div-n4…p4 de cada tema, con nueve pasos y --div-0 en el centro", () => {
    for (const tema of TEMAS) {
      expect(RAMPA_DIVERGENTE[tema]).toEqual(TOKENS_POR_DEFECTO[tema].div);
      expect(RAMPA_DIVERGENTE[tema]).toHaveLength(PASOS_RAMPA);
    }
  });

  it("cada brazo es monótono en claridad y el centro es el extremo: el más claro en claro, el más oscuro en oscuro", () => {
    for (const tema of TEMAS) {
      const ls = RAMPA_DIVERGENTE[tema].map(L);
      for (let i = 1; i <= 4; i++) {
        // Del extremo morado al centro, y del centro al extremo naranja.
        const haciaCentro = tema === "claro" ? ls[i] - ls[i - 1] : ls[i - 1] - ls[i];
        const desdeCentro = tema === "claro" ? ls[3 + i] - ls[4 + i] : ls[4 + i] - ls[3 + i];
        expect(haciaCentro, `${tema} n${5 - i}`).toBeGreaterThan(0);
        expect(desdeCentro, `${tema} p${i}`).toBeGreaterThan(0);
      }
    }
  });

  it("el 0 da --div-0, en los dos temas; y el centro declarado, aunque no sea 0", () => {
    for (const tema of TEMAS) {
      const div = RAMPA_DIVERGENTE[tema];
      expect(colorDivergente(0, { semiancho: 0.12 }, div)).toBe(TOKENS_POR_DEFECTO[tema].div[4]);
      expect(colorDivergente(-0, { centro: 0, semiancho: 3 }, div)).toBe(div[4]);
      expect(colorDivergente(50, { centro: 50, semiancho: 7 }, div)).toBe(div[4]);
    }
    // Sin pasos, los del tema claro.
    expect(colorDivergente(0, { semiancho: 1 })).toBe(RAMPA_DIVERGENTE.claro[4]);
  });

  it("la simetría da colores espejo: centro ± d caen en pasos espejo, n_k y p_k", () => {
    for (const tema of TEMAS) {
      const div = RAMPA_DIVERGENTE[tema];
      for (const centro of [0, 10]) {
        const escala = { centro, semiancho: 8 };
        for (let k = 1; k <= 4; k++) {
          // Cada paso es una cuarta parte del semiancho.
          expect(colorDivergente(centro + 2 * k, escala, div), `${tema} +${k}`).toBe(div[4 + k]);
          expect(colorDivergente(centro - 2 * k, escala, div), `${tema} −${k}`).toBe(div[4 - k]);
        }
      }
    }
    // Entre pasos también: la posición es espejo, y con una rampa simétrica el color es el mismo.
    const espejo = ["#101010", "#404040", "#707070", "#a0a0a0", "#f0f0f0", "#a0a0a0", "#707070", "#404040", "#101010"];
    for (const d of [0.37, 1.9, 5.5, 7.99]) {
      const escala = { centro: 1, semiancho: 8 };
      expect(posicionDivergente(1 + d, escala) + posicionDivergente(1 - d, escala)).toBeCloseTo(1, 12);
      expect(colorDivergente(1 + d, escala, espejo)).toBe(colorDivergente(1 - d, escala, espejo));
    }
  });

  it("lo que pasa del semiancho se recorta al extremo de su lado", () => {
    const div = RAMPA_DIVERGENTE.oscuro;
    const escala = { semiancho: 5 };
    expect(colorDivergente(5, escala, div)).toBe(div[8]);
    expect(colorDivergente(12, escala, div)).toBe(div[8]);
    expect(colorDivergente(1e9, escala, div)).toBe(div[8]);
    expect(colorDivergente(-5, escala, div)).toBe(div[0]);
    expect(colorDivergente(-40, escala, div)).toBe(div[0]);
    expect(posicionDivergente(Number.POSITIVE_INFINITY, escala)).toBe(1);
  });

  it("con semiancho cero (todo igual al centro), el centro; y lo que se aparte, a su extremo", () => {
    const div = RAMPA_DIVERGENTE.claro;
    expect(colorDivergente(0, { semiancho: 0 }, div)).toBe(div[4]);
    expect(colorDivergente(0.01, { semiancho: 0 }, div)).toBe(div[8]);
    expect(colorDivergente(-0.01, { semiancho: 0 }, div)).toBe(div[0]);
  });

  it("los colores salen en hex, que entienden MapLibre y la frontera por contraste", () => {
    for (const tema of TEMAS) {
      for (const v of [-9, -3.3, -0.4, 0, 0.7, 2.2, 9]) {
        const c = colorDivergente(v, { semiancho: 4 }, RAMPA_DIVERGENTE[tema]);
        expect(c).toMatch(HEX);
        expect(rgbaDe(c)).not.toBeNull();
      }
    }
  });
});

describe("dominioDivergente", () => {
  it("es simétrico alrededor del centro: semiancho = max(|p2 − c|, |p98 − c|)", () => {
    // Con ≤ 50 valores, p2 y p98 son el mínimo y el máximo: el brazo largo es el de +3.
    expect(dominioDivergente([-1, 0, 2, 3])).toMatchObject({
      centro: 0,
      semiancho: 3,
      min: -3,
      max: 3,
      porDebajo: 0,
      porEncima: 0,
      n: 4,
    });
    // Todo positivo: el 0 sigue siendo el centro (gris) y nada cae en el brazo morado.
    expect(dominioDivergente([1, 2, 5])).toMatchObject({ centro: 0, semiancho: 5, min: -5, max: 5 });
    // Otro centro declarado.
    expect(dominioDivergente([10, 12, 15], 12)).toMatchObject({ centro: 12, semiancho: 3, min: 9, max: 15 });
  });

  it("es robusto: un atípico no estira la escala y la leyenda cuenta lo que queda fuera", () => {
    // 101 valores: de −40 a 58 y dos atípicos por arriba. Se recortan dos por cada lado
    // (p2 = −38, p98 = 58): el brazo largo, 58, da la escala a los dos lados, y el −40 no se
    // recorta porque cabe en el brazo morado.
    const valores = [...Array.from({ length: 99 }, (_, i) => i - 40), 500, 900];
    const d = dominioDivergente(valores)!;
    expect(d.semiancho).toBe(58);
    expect([d.min, d.max]).toEqual([-58, 58]);
    expect([d.porDebajo, d.porEncima]).toEqual([0, 2]);
    // Y al revés, el mismo semiancho y lo de fuera por abajo.
    const espejo = dominioDivergente(valores.map((v) => -v))!;
    expect([espejo.semiancho, espejo.porDebajo, espejo.porEncima]).toEqual([58, 2, 0]);
  });

  it("sin valores finitos, null; todo en el centro, semiancho cero", () => {
    expect(dominioDivergente([])).toBeNull();
    expect(dominioDivergente([Number.NaN, Number.POSITIVE_INFINITY])).toBeNull();
    expect(dominioDivergente([0, 0, 0])).toMatchObject({ centro: 0, semiancho: 0, min: 0, max: 0 });
  });

  it("fijado (la escala común de una comparación) toma centro y semiancho del dominio simétrico", () => {
    expect(escalaDivergenteDe([-4, 4])).toEqual({ centro: 0, semiancho: 4 });
    expect(dominioDivergenteFijado([-6, -1, 0, 2, 5], [-4, 4])).toMatchObject({
      centro: 0,
      semiancho: 4,
      porDebajo: 1,
      porEncima: 1,
      mediana: 0,
    });
    expect(dominioDivergenteFijado([], [-1, 1])).toBeNull();
  });

  it("esDominioDivergente distingue la escala divergente de la secuencial", () => {
    expect(esDominioDivergente(dominioDivergente([-1, 1]))).toBe(true);
    expect(esDominioDivergente(dominioRobusto([-1, 1]))).toBe(false);
    expect(esDominioDivergente(null)).toBe(false);
  });
});
