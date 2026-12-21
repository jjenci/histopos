/**
 * `lib/core/paletaPolitica.ts`: la paleta del mapa político en cada tema. En oscuro, una
 * variante más oscura derivada de la clara, sobre la que el rótulo y la frontera normal se
 * leen (§4.2); la separación entre vecinos por claridad; el color de una dependencia.
 */
import { describe, expect, it } from "vitest";
import { COLORES_PAIS } from "@/lib/core/coloresPais";
import {
  CONTRASTE_FRONTERA,
  CONTRASTE_ROTULO,
  OPACIDAD_BORDE_POLITICO,
  PALETA_POLITICA,
  PALETA_POLITICA_OSCURA,
  UMBRAL_VECINOS,
  colorDependencia,
  colorEnTema,
  colorOscuro,
  contrasteFronteraPolitica,
  contrasteRotulo,
  deltaEOk,
  paletaPolitica,
  rellenoValido,
  separarDeVecinos,
} from "@/lib/core/paletaPolitica";
import { bordePorContraste } from "@/lib/map/bordeContraste";
import { TOKENS_POR_DEFECTO, type TemaMapa } from "@/lib/map/tokensMapa";
import { oklchDe } from "@/lib/map/rampas";

const TEMAS: TemaMapa[] = ["claro", "oscuro"];
const ATLAS = Object.values(COLORES_PAIS);
const L = (c: string) => oklchDe(c)![0];

describe("paleta oscura: rótulo y frontera legibles sobre todo relleno", () => {
  const casos: Array<[string, readonly string[]]> = [
    ["atlas", ATLAS],
    ["grafo", PALETA_POLITICA],
  ];
  for (const [nombre, claros] of casos) {
    it(`${nombre}: en oscuro, rótulo ≥ 4,5:1 y frontera normal ≥ 3:1, y la frontera por contraste elige la normal`, () => {
      for (const claro of claros) {
        const o = colorEnTema(claro, "oscuro");
        expect(o, claro).toMatch(/^#[0-9a-f]{6}$/);
        expect(contrasteRotulo(o, "oscuro"), `${claro} → ${o}`).toBeGreaterThanOrEqual(CONTRASTE_ROTULO);
        expect(contrasteFronteraPolitica(o, "oscuro"), `${claro} → ${o}`).toBeGreaterThanOrEqual(CONTRASTE_FRONTERA);
        expect(bordePorContraste(o, TOKENS_POR_DEFECTO.oscuro, OPACIDAD_BORDE_POLITICO), `${claro} → ${o}`).toBe("normal");
      }
    });

    it(`${nombre}: en claro, igual con el rótulo y la frontera oscuros`, () => {
      for (const c of claros) {
        expect(contrasteRotulo(c, "claro"), c).toBeGreaterThanOrEqual(CONTRASTE_ROTULO);
        expect(contrasteFronteraPolitica(c, "claro"), c).toBeGreaterThanOrEqual(CONTRASTE_FRONTERA);
        expect(bordePorContraste(c, TOKENS_POR_DEFECTO.claro, OPACIDAD_BORDE_POLITICO), c).toBe("normal");
      }
    });
  }

  it("la variante oscura es determinista, más oscura y conserva el orden de claridad", () => {
    expect(PALETA_POLITICA_OSCURA).toEqual(PALETA_POLITICA.map(colorOscuro));
    expect(paletaPolitica("claro")).toBe(PALETA_POLITICA);
    expect(paletaPolitica("oscuro")).toBe(PALETA_POLITICA_OSCURA);
    for (const c of [...ATLAS, ...PALETA_POLITICA]) {
      expect(colorOscuro(c)).toBe(colorOscuro(c));
      expect(L(colorOscuro(c)), c).toBeLessThan(L(c));
    }
    // Lo claro sigue siendo lo más claro (Austria crema frente a Portugal verde oscuro).
    expect(L(colorEnTema(COLORES_PAIS.AUT, "oscuro"))).toBeGreaterThan(L(colorEnTema(COLORES_PAIS.PRT, "oscuro")));
  });

  it("los diez colores del grafo se distinguen entre sí en los dos temas", () => {
    for (const tema of TEMAS) {
      const p = paletaPolitica(tema);
      for (let i = 0; i < p.length; i++) {
        for (let j = i + 1; j < p.length; j++) {
          expect(deltaEOk(p[i], p[j]), `${tema} ${p[i]} ${p[j]}`).toBeGreaterThanOrEqual(UMBRAL_VECINOS);
        }
      }
    }
  });
});

describe("separarDeVecinos", () => {
  it("sin vecino parecido, el color no cambia", () => {
    for (const tema of TEMAS) {
      const c = colorEnTema(COLORES_PAIS.ESP, tema);
      expect(separarDeVecinos(c, [colorEnTema(COLORES_PAIS.FRA, tema)], tema)).toEqual({ color: c, ok: true });
      expect(separarDeVecinos(c, [], tema)).toEqual({ color: c, ok: true });
    }
  });

  it("con un vecino igual, cambia SOLO la claridad, hasta ≥ el umbral, y vale en el tema", () => {
    for (const tema of TEMAS) {
      const gris = colorEnTema(COLORES_PAIS.DEU, tema);
      const r = separarDeVecinos(gris, [gris], tema);
      expect(r.ok).toBe(true);
      expect(deltaEOk(r.color, gris)).toBeGreaterThanOrEqual(UMBRAL_VECINOS);
      expect(rellenoValido(r.color, tema)).toBe(true);
      const verde = colorEnTema(COLORES_PAIS.RUS, tema);
      const v = separarDeVecinos(verde, [verde], tema);
      const [, , h0] = oklchDe(verde)!;
      const [, , h1] = oklchDe(v.color)!;
      expect(Math.abs(h0 - h1)).toBeLessThan(3);
      expect(L(v.color)).not.toBeCloseTo(L(verde), 2);
    }
  });

  it("se aleja del vecino: si el vecino es más claro, se oscurece", () => {
    const base = "#9a9a9a";
    const masClaro = "#a3a3a3";
    const r = separarDeVecinos(base, [masClaro], "claro");
    expect(L(r.color)).toBeLessThan(L(base));
  });

  it("es determinista", () => {
    const c = colorEnTema(COLORES_PAIS.DEU, "oscuro");
    expect(separarDeVecinos(c, [c], "oscuro")).toEqual(separarDeVecinos(c, [c], "oscuro"));
  });
});

describe("colorDependencia: un color de la familia de la metrópoli", () => {
  it("mismo tono, distinto lo justo (≥ el umbral, < 0,2) y válido en el tema", () => {
    for (const tema of TEMAS) {
      for (const a3 of ["ESP", "FRA", "GBR", "RUS", "DEU", "AUT", "PRT", "NLD"]) {
        const m = colorEnTema(COLORES_PAIS[a3], tema);
        const d = colorDependencia(m, [], tema);
        const dist = deltaEOk(d, m);
        expect(dist, `${tema} ${a3}`).toBeGreaterThanOrEqual(UMBRAL_VECINOS);
        expect(dist, `${tema} ${a3}`).toBeLessThan(0.2);
        expect(rellenoValido(d, tema), `${tema} ${a3}`).toBe(true);
        const [, cm, hm] = oklchDe(m)!;
        const [, , hd] = oklchDe(d)!;
        if (cm > 0.03) expect(Math.min(Math.abs(hm - hd), 360 - Math.abs(hm - hd)), `${tema} ${a3}`).toBeLessThan(10);
      }
    }
  });

  it("hacia el fondo del tema: más clara en claro y más oscura en oscuro", () => {
    const esp = COLORES_PAIS.ESP;
    expect(L(colorDependencia(esp, [], "claro"))).toBeGreaterThan(L(esp));
    const espO = colorEnTema(esp, "oscuro");
    expect(L(colorDependencia(espO, [], "oscuro"))).toBeLessThan(L(espO));
  });

  it("si el desplazamiento choca con un vecino, toma otro", () => {
    const m = COLORES_PAIS.FRA;
    const primero = colorDependencia(m, [], "claro");
    const otro = colorDependencia(m, [primero], "claro");
    expect(otro).not.toBe(primero);
    expect(deltaEOk(otro, primero)).toBeGreaterThanOrEqual(UMBRAL_VECINOS);
    expect(deltaEOk(otro, m)).toBeGreaterThanOrEqual(UMBRAL_VECINOS);
  });
});
