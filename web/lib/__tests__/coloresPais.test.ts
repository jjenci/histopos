/**
 * `lib/core/coloresPais.ts`: los colores de atlas de cada país y la normalización de los
 * códigos que llegan en las features del nivel país (§4.2, «Mapa político»).
 */
import { describe, expect, it } from "vitest";
import { COLORES_PAIS, EXCEPCIONES_SOBERANIA, codigoPais, territorioDe } from "@/lib/core/coloresPais";
import { UMBRAL_VECINOS, colorEnTema, deltaEOk } from "@/lib/core/paletaPolitica";
import { oklchDe } from "@/lib/map/rampas";
import type { TemaMapa } from "@/lib/map/tokensMapa";
import reales from "./fixtures/paisesReales.json";
import { FOTO_SOBERANIA, conBd } from "./_soberaniaBd";

/** Territorio → soberano y código o QID → país de hoy: lo que da la BD (la foto) más las excepciones a mano. */
const SOBERANO_DE = { ...FOTO_SOBERANIA.soberano, ...EXCEPCIONES_SOBERANIA.soberano };
const PAIS_ACTUAL = { ...FOTO_SOBERANIA.paisActual, ...EXCEPCIONES_SOBERANIA.paisActual };

type Unidad = [codigo: string, qid: string | null, area: number];
const GRAFOS = reales.grafos as unknown as Record<string, { unidades: Unidad[]; pares: [number, number][] }>;
const TEMAS: TemaMapa[] = ["claro", "oscuro"];

/** Distancia angular entre dos tonos, en grados. */
const dTono = (a: number, b: number) => Math.min(Math.abs(a - b), 360 - Math.abs(a - b));

function lch(alfa3: string, tema: TemaMapa = "claro") {
  const c = oklchDe(colorEnTema(COLORES_PAIS[alfa3], tema));
  if (!c) throw new Error(alfa3);
  return { L: c[0], C: c[1], h: c[2] };
}

/** El país de cada unidad de un grafo real, como lo normaliza el coloreado. */
const paisDe = ([codigo, qid]: Unidad) => codigoPais(conBd({ clave: codigo, qid }));

describe("colores de atlas: las convenciones", () => {
  it("Francia azul, España amarilla, Rusia verde y Alemania gris, en los dos temas", () => {
    for (const tema of TEMAS) {
      const fra = lch("FRA", tema);
      const esp = lch("ESP", tema);
      const rus = lch("RUS", tema);
      const deu = lch("DEU", tema);
      // Tonos en OKLCH: azul ~265°, amarillo ~95°, verde ~140°.
      expect(fra.h, tema).toBeGreaterThan(245);
      expect(fra.h, tema).toBeLessThan(285);
      expect(fra.C, tema).toBeGreaterThan(0.08);
      expect(esp.h, tema).toBeGreaterThan(75);
      expect(esp.h, tema).toBeLessThan(105);
      expect(esp.C, tema).toBeGreaterThan(0.08);
      expect(rus.h, tema).toBeGreaterThan(120);
      expect(rus.h, tema).toBeLessThan(160);
      expect(rus.C, tema).toBeGreaterThan(0.08);
      // Gris: sin croma.
      expect(deu.C, tema).toBeLessThan(0.01);
    }
  });

  it("y las demás que se reconocen: Reino Unido rojo, Italia y Portugal verdes, Austria crema…", () => {
    const gbr = lch("GBR");
    expect(dTono(gbr.h, 25)).toBeLessThan(20);
    const ita = lch("ITA");
    const prt = lch("PRT");
    for (const v of [ita, prt]) expect(dTono(v.h, 140)).toBeLessThan(15);
    expect(prt.L).toBeLessThan(ita.L - 0.1); // Portugal, el verde oscuro
    const aut = lch("AUT");
    expect(aut.L).toBeGreaterThan(0.9);
    expect(aut.C).toBeLessThan(0.05);
    const tur = lch("TUR"); // verde oliva: amarillo verdoso apagado y no muy claro
    expect(tur.h).toBeGreaterThan(100);
    expect(tur.h).toBeLessThan(125);
    expect(tur.L).toBeLessThan(0.75);
    expect(dTono(lch("USA").h, 265)).toBeLessThan(20);
    expect(dTono(lch("CHN").h, 95)).toBeLessThan(15);
    expect(dTono(lch("BRA").h, 140)).toBeLessThan(15);
    expect(dTono(lch("NLD").h, 60)).toBeLessThan(15);
  });

  it("en oscuro cada país conserva su tono (±10°) y es más oscuro", () => {
    for (const a3 of Object.keys(COLORES_PAIS)) {
      const c = lch(a3);
      const o = lch(a3, "oscuro");
      expect(o.L, a3).toBeLessThan(c.L);
      if (c.C > 0.03) expect(dTono(c.h, o.h), a3).toBeLessThan(10);
    }
  });

  it("los colores son hex de 6 cifras (datos, no clases ni oklch())", () => {
    for (const [a3, c] of Object.entries(COLORES_PAIS)) expect(c, a3).toMatch(/^#[0-9a-f]{6}$/);
  });
});

describe("colores de atlas: cobertura frente a lo que de verdad llega", () => {
  /** Los alfa-3 que sirve cada fuente (CGAZ, Natural Earth, OHM de 1500 a 2020). */
  const alfa3 = new Set(
    Object.values(GRAFOS).flatMap((g) => g.unidades.map(([c]) => c).filter((c) => /^[A-Z]{3}$/.test(c))),
  );

  it("cada código que llega es un país con color, un territorio o un código retirado", () => {
    const sinCubrir = [...alfa3].filter((c) => !COLORES_PAIS[c] && !SOBERANO_DE[c] && !PAIS_ACTUAL[c]);
    expect(sinCubrir).toEqual([]);
  });

  it("todos los países de CGAZ y de Natural Earth tienen color propio o son un territorio", () => {
    for (const fuente of ["geoboundaries_cgaz", "natural_earth"]) {
      const cods = GRAFOS[fuente].unidades.map(([c]) => c);
      expect(cods.length, fuente).toBeGreaterThan(190);
      for (const c of cods) expect(COLORES_PAIS[c] ?? SOBERANO_DE[c], `${fuente} ${c}`).toBeDefined();
    }
  });

  it("cubre los ~200 Estados soberanos", () => {
    expect(Object.keys(COLORES_PAIS).length).toBeGreaterThanOrEqual(195);
  });

  it("todo destino (soberano, sucesor, QID) es un país de la tabla", () => {
    for (const destino of [...Object.values(SOBERANO_DE), ...Object.values(PAIS_ACTUAL)]) {
      expect(COLORES_PAIS[destino], destino).toBeDefined();
    }
    // Un territorio no es a la vez un país con color propio.
    for (const t of Object.keys(SOBERANO_DE)) expect(COLORES_PAIS[t], t).toBeUndefined();
  });

  it("en OpenHistoricalMap, el mapa de 2020 casi entero y los imperios de 1914 llevan color de atlas", () => {
    const con = (g: string) => GRAFOS[g].unidades.filter((u) => paisDe(u) !== null);
    expect(con("ohm2020").length / GRAFOS.ohm2020.unidades.length).toBeGreaterThan(0.8);
    const en1914 = new Set(con("ohm1914").map(paisDe));
    // China en 1914 es la República, que OHM sirve como TWN: lleva el color de atlas de Taiwán.
    for (const a3 of ["RUS", "TUR", "FRA", "GBR", "DEU", "AUT", "ITA", "ESP", "PRT", "USA", "IND", "TWN"]) {
      expect(en1914.has(a3), a3).toBe(true);
    }
  });
});

describe("codigoPais: normalización", () => {
  it("ISO 3166-1 alfa-3 de CGAZ y Natural Earth, con espacios o en minúsculas", () => {
    expect(codigoPais({ clave: "ESP" })).toBe("ESP");
    expect(codigoPais({ clave: " fra " })).toBe("FRA");
    expect(codigoPais({ clave: "rara", iso_a3: "PRT" })).toBe("PRT");
  });

  it("la nación es el país por su código alfa-3, no por un alfa-2 (fase 3, C9a)", () => {
    expect(codigoPais({ clave: "id:281531", codigo: "ESP", esquema: "iso_3166_1_alpha3" })).toBe("ESP");
    expect(codigoPais({ clave: "ES" })).toBeNull();
  });

  it("los códigos retirados y propios del histórico, por lo que diga la BD (`paisActual`)", () => {
    expect(codigoPais(conBd({ clave: "SUN" }))).toBe("RUS");
    expect(codigoPais(conBd({ clave: "DDR" }))).toBe("DEU");
    expect(codigoPais(conBd({ clave: "CSK" }))).toBe("CZE");
    expect(codigoPais(conBd({ clave: "YUG" }))).toBe("SRB");
    // Kosovo y los siete sin entidad en la BD: las excepciones a mano, con o sin la propiedad.
    expect(codigoPais({ clave: "XKS" })).toBe("XKX");
    expect(codigoPais({ clave: "id:1", codigo: "ZAR", paisActual: null })).toBe("COD");
  });

  it("una entidad histórica sin alfa-3, por su QID (en la BD, `paisActual`)", () => {
    expect(codigoPais(conBd({ clave: "entidad:id:282703", qid: "Q34266" }))).toBe("RUS"); // Imperio ruso
    expect(codigoPais(conBd({ clave: "entidad:id:281802", qid: "Q12560" }))).toBe("TUR"); // Imperio otomano
    expect(codigoPais(conBd({ clave: "entidad:id:282081", qid: "Q70802" }))).toBe("FRA"); // III República
    expect(codigoPais(conBd({ clave: "entidad:id:282925", qid: "Q43287" }))).toBe("DEU"); // Imperio alemán
    expect(codigoPais(conBd({ clave: "entidad:id:281792", qid: "Q28513" }))).toBe("AUT"); // Austria-Hungría
  });

  it("lo que no es un país de hoy: null", () => {
    expect(codigoPais({ clave: "entidad:id:1", qid: "Q1" })).toBeNull();
    expect(codigoPais({ clave: "entidad:id:1" })).toBeNull();
    expect(codigoPais({ clave: "28" })).toBeNull(); // una provincia
    expect(codigoPais({ clave: "ADM:493" })).toBeNull(); // una ADM1
    expect(codigoPais({ clave: "AGG:subregion:039" })).toBeNull();
    expect(codigoPais({ clave: "XXX" })).toBeNull();
    expect(codigoPais(null)).toBeNull();
    expect(codigoPais({})).toBeNull();
  });

  it("un territorio no es un país: dice quién es su soberano (`soberano` de la BD)", () => {
    expect(codigoPais(conBd({ clave: "GRL" }))).toBeNull();
    expect(territorioDe(conBd({ clave: "GRL" }))).toBe("DNK");
    expect(territorioDe(conBd({ clave: "PRI" }))).toBe("USA");
    expect(territorioDe(conBd({ clave: "PYF" }))).toBe("FRA");
    expect(territorioDe(conBd({ clave: "ESP" }))).toBeNull();
  });
});

describe("soberanía y país de hoy de la BD (fase 6, H11)", () => {
  it("`paisActual`: el país propio con color manda; si no, lo que diga la BD, con color", () => {
    expect(codigoPais({ clave: "id:1", codigo: "ESP", paisActual: "FRA" })).toBe("ESP");
    expect(codigoPais({ clave: "id:1", codigo: "SUN", paisActual: "RUS" })).toBe("RUS");
    expect(codigoPais({ clave: "id:1", qid: "Q34266", paisActual: "rus" })).toBe("RUS");
    expect(codigoPais({ clave: "id:1", qid: "Q1", paisActual: "TUR" })).toBe("TUR");
    // Sin la propiedad, nada: ya no hay tablas.
    expect(codigoPais({ clave: "id:1", codigo: "SUN" })).toBeNull();
    expect(codigoPais({ clave: "id:1", qid: "Q34266", paisActual: null })).toBeNull();
    // Un país de hoy sin color, o algo que no es un alfa-3: null.
    expect(codigoPais({ clave: "id:1", paisActual: "GRL" })).toBeNull();
    expect(codigoPais({ clave: "id:1", paisActual: "id:281571" })).toBeNull();
  });

  it("`soberano`: lo que diga la BD; las Antillas Neerlandesas, a mano", () => {
    expect(territorioDe({ clave: "id:1", codigo: "GRL", soberano: "DNK" })).toBe("DNK");
    expect(territorioDe({ clave: "id:1", codigo: "GRL", soberano: null })).toBeNull();
    expect(territorioDe({ clave: "id:1", codigo: "GRL" })).toBeNull();
    expect(territorioDe({ clave: "id:1", codigo: "XYZ", soberano: "fra" })).toBe("FRA");
    expect(territorioDe({ clave: "id:1", codigo: "ANT", soberano: null })).toBe("NLD");
  });

  it("solo quedan a mano las nueve entradas que la BD no da (equivalencia del 2026-12-14)", () => {
    expect(Object.keys(EXCEPCIONES_SOBERANIA.soberano)).toEqual(["ANT"]);
    expect(Object.keys(EXCEPCIONES_SOBERANIA.paisActual).sort()).toEqual(["BUR", "HVO", "RHO", "TMP", "VDR", "XKS", "YMD", "ZAR"]);
    // La foto de la BD más las excepciones son las 254 de las tablas de antes.
    expect(Object.keys(SOBERANO_DE)).toHaveLength(52);
    expect(Object.keys(PAIS_ACTUAL)).toHaveLength(16 + 186);
  });
});

describe("colores de atlas: los vecinos reales ya se distinguen en la tabla", () => {
  // Sin ajuste en ejecución: la tabla se diseñó contra estas fronteras. Si una geometría
  // nueva junta a dos parecidos, el coloreado los separa (ver coloreadoPolitico.test.ts).
  for (const [nombre, g] of Object.entries(GRAFOS)) {
    it(`${nombre}: todo par de países vecinos a ΔE OKLab ≥ ${UMBRAL_VECINOS} en los dos temas`, () => {
      const pais = g.unidades.map(paisDe);
      const choques: string[] = [];
      for (const [i, j] of g.pares) {
        const a = pais[i];
        const b = pais[j];
        if (!a || !b || a === b) continue;
        for (const tema of TEMAS) {
          const d = deltaEOk(colorEnTema(COLORES_PAIS[a], tema), colorEnTema(COLORES_PAIS[b], tema));
          if (d < UMBRAL_VECINOS) choques.push(`${a}–${b} ${tema} ${d.toFixed(3)}`);
        }
      }
      expect(choques).toEqual([]);
    });
  }
});
