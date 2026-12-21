import { describe, expect, it } from "vitest";
import {
  COLORES_PROHIBIDOS,
  EPOCAS,
  ESTRATOS,
  ESTRATOS_POR_REGION,
  GORROS,
  HALLAZGOS,
  PALETA_TOPO,
  REGIONES,
  TEMA_DEFECTO,
  anioDeContexto,
  elegirPieza,
  elegirTema,
  epocaDeAnio,
  interiorSvgTopo,
  paisDeContexto,
  regionDePais,
  svgTopo,
} from "@/lib/marca/topo";

// El topo (docs/marca.md): la época sale del año, la región del país, y de las dos la
// ruina, el gorro y los estratos, siempre igual para la misma entrada. El catálogo solo
// habla en claves de la paleta, y la paleta no toca los colores de los datos.

describe("epocaDeAnio", () => {
  it("corta donde dice la tabla, con años a. C. y sin año", () => {
    expect(epocaDeAnio(-3000)).toBe("prehistoria");
    expect(epocaDeAnio(-801)).toBe("prehistoria");
    expect(epocaDeAnio(-800)).toBe("antiguedad");
    expect(epocaDeAnio(476)).toBe("antiguedad");
    expect(epocaDeAnio(477)).toBe("medieval");
    expect(epocaDeAnio(1492)).toBe("medieval");
    expect(epocaDeAnio(1493)).toBe("moderna");
    expect(epocaDeAnio(1788)).toBe("moderna");
    expect(epocaDeAnio(1789)).toBe("contemporanea");
    expect(epocaDeAnio(1945)).toBe("contemporanea");
    expect(epocaDeAnio(1946)).toBe("actual");
    expect(epocaDeAnio(2024)).toBe("actual");
    expect(epocaDeAnio(null)).toBe("actual");
    expect(epocaDeAnio(Number.NaN)).toBe("actual");
  });
});

describe("regionDePais", () => {
  it("conoce el alpha-3 del mapa mundial y el alpha-2 de España; lo demás es el mundo", () => {
    expect(regionDePais("ESP")).toBe("iberia");
    expect(regionDePais("ES")).toBe("iberia");
    expect(regionDePais("ita")).toBe("mediterraneo");
    expect(regionDePais("FRA")).toBe("europa");
    expect(regionDePais("GBR")).toBe("islas-britanicas");
    expect(regionDePais("MEX")).toBe("americas");
    expect(regionDePais("JPN")).toBe("oriente");
    expect(regionDePais("NGA")).toBe("africa");
    expect(regionDePais("ATA")).toBe("mundo");
    expect(regionDePais(null)).toBe("mundo");
    expect(regionDePais("")).toBe("mundo");
  });
});

describe("paisDeContexto", () => {
  // Lo que dice la jerarquía, ya resuelto (fase 3, C9b): ningún nivel por su nombre.
  it("el país del drill manda; en la escalera de la raíz, el de la raíz; en el mundo, nadie", () => {
    expect(paisDeContexto({ paisDelDrill: "FRA", paisDeLaRaiz: "ESP" })).toBe("FRA");
    expect(paisDeContexto({ paisDeLaRaiz: "ESP" })).toBe("ESP");
    expect(paisDeContexto({ paisDeLaRaiz: "PRT" })).toBe("PRT");
    expect(paisDeContexto({})).toBeNull();
  });

  it("por circunscripciones es el país de la elección, y el de la raíz si no hay", () => {
    expect(paisDeContexto({ enCircunscripciones: true, paisEleccion: "DEU", paisDeLaRaiz: "ESP" })).toBe("DEU");
    expect(paisDeContexto({ enCircunscripciones: true, paisEleccion: null, paisDeLaRaiz: "ESP" })).toBe("ESP");
  });
});

describe("anioDeContexto", () => {
  it("la cinta manda; después el mapa histórico, el dato, la elección y hoy", () => {
    const base = { anioVisto: null, asOf: null, periodo: null, anioEleccion: null, hoy: 2026 };
    expect(anioDeContexto({ ...base, anioVisto: -200, asOf: "1500", periodo: "2024" })).toBe(-200);
    expect(anioDeContexto({ ...base, asOf: "1500", periodo: "2024" })).toBe(1500);
    expect(anioDeContexto({ ...base, asOf: "-0044" })).toBe(-44);
    expect(anioDeContexto({ ...base, periodo: "2024-M12", anioEleccion: 2023 })).toBe(2024);
    expect(anioDeContexto({ ...base, anioEleccion: 2023 })).toBe(2023);
    expect(anioDeContexto(base)).toBe(2026);
    expect(anioDeContexto({ anioVisto: null, asOf: null, periodo: null })).toBe(new Date().getFullYear());
  });

  it("el año del periodo lo lee la gramática de las etiquetas (D11b): un texto que no es una etiqueta no cuenta", () => {
    const sin = { anioVisto: null, asOf: null, anioEleccion: 1999, hoy: 2026 };
    expect(anioDeContexto({ ...sin, periodo: "2024-M12" })).toBe(2024);
    expect(anioDeContexto({ ...sin, periodo: "-0044" })).toBe(-44);
    expect(anioDeContexto({ ...sin, periodo: "M12" })).toBe(1999);
    // Antes el topo tenía su propia lectura y aceptaba `1999/2000`; ninguna etiqueta lleva barra.
    expect(anioDeContexto({ ...sin, periodo: "2010/2011" })).toBe(1999);
  });
});

describe("elegirTema", () => {
  it("es determinista y total: la misma entrada da el mismo tema, y cualquier entrada da uno", () => {
    const a = elegirTema({ anio: -100, iso3: "ITA" });
    expect(elegirTema({ anio: -100, iso3: "ITA" })).toEqual(a);
    expect(a).toEqual({
      epoca: "antiguedad",
      region: "mediterraneo",
      hallazgo: "columna-jonica",
      gorro: "casco-romano",
      estratos: "tierra",
    });
    for (const anio of [-5000, -800, 0, 1000, 1600, 1900, 2030, null]) {
      for (const pais of ["ESP", "XXX", null, "", "zzz"]) {
        const t = elegirTema({ anio, iso3: pais });
        expect(HALLAZGOS.some((p) => p.id === t.hallazgo)).toBe(true);
        expect(t.gorro === null || GORROS.some((p) => p.id === t.gorro)).toBe(true);
        expect(ESTRATOS[t.estratos]).toBeDefined();
      }
    }
  });

  it("prefiere la pieza de la región a la genérica, y la genérica a una de otra región", () => {
    expect(elegirTema({ anio: 1200, iso3: "ESP" }).hallazgo).toBe("arco-herradura");
    expect(elegirTema({ anio: 1200, iso3: "JPN" }).hallazgo).toBe("almena");
    expect(elegirTema({ anio: 1600, iso3: null }).hallazgo).toBe("moneda");
    expect(elegirTema({ anio: 1600, iso3: "ESP" }).hallazgo).toBe("ancla");
    expect(elegirTema({ anio: -2000, iso3: "ESP" }).gorro).toBeNull();
    expect(elegirTema({ anio: 2024, iso3: "ESP" }).gorro).toBe("boina");
    expect(elegirTema({ anio: 2024, iso3: null }).gorro).toBe("casco-obra");
  });

  it("el empate lo decide la prioridad y luego el id, no el orden del catálogo", () => {
    const piezas = [
      { id: "b", epocas: ["actual" as const], prioridad: 1, trazos: [] },
      { id: "a", epocas: ["actual" as const], prioridad: 1, trazos: [] },
      { id: "c", epocas: ["actual" as const], prioridad: 2, trazos: [] },
    ];
    expect(elegirPieza(piezas, "actual", "mundo")?.id).toBe("c");
    expect(elegirPieza(piezas.slice(0, 2), "actual", "mundo")?.id).toBe("a");
    expect(elegirPieza(piezas, "medieval", "mundo")).toBeNull();
  });

  it("el tema por defecto es España hoy", () => {
    expect(TEMA_DEFECTO).toEqual(elegirTema({ anio: null, iso3: "ESP" }));
    expect(TEMA_DEFECTO.epoca).toBe("actual");
    expect(TEMA_DEFECTO.region).toBe("iberia");
  });
});

describe("catálogo", () => {
  const claves = Object.keys(PALETA_TOPO);

  it("cada pieza habla en claves de la paleta, épocas y regiones conocidas, y tiene id único", () => {
    for (const lista of [HALLAZGOS, GORROS]) {
      const ids = lista.map((p) => p.id);
      expect(new Set(ids).size).toBe(ids.length);
      for (const p of lista) {
        expect(p.epocas.length).toBeGreaterThan(0);
        for (const e of p.epocas) expect(EPOCAS).toContain(e);
        for (const r of p.regiones ?? []) expect(REGIONES).toContain(r);
        expect(p.trazos.length).toBeGreaterThan(0);
        for (const t of p.trazos) {
          expect(t.relleno || t.trazo, `${p.id}: trazo sin color`).toBeTruthy();
          if (t.relleno) expect(claves).toContain(t.relleno);
          if (t.trazo) expect(claves).toContain(t.trazo);
        }
      }
    }
  });

  it("hay un hallazgo genérico por época, para que ninguna región se quede sin ruina", () => {
    for (const e of EPOCAS) expect(HALLAZGOS.some((p) => p.epocas.includes(e) && !p.regiones), e).toBe(true);
  });

  it("los estratos terminan en tierra oscura (ahí yace la ruina) y toda región tiene los suyos", () => {
    for (const colores of Object.values(ESTRATOS)) expect(colores[colores.length - 1]).toBe("topo");
    for (const r of REGIONES) expect(ESTRATOS[ESTRATOS_POR_REGION[r]]).toBeDefined();
  });

  it("la paleta no toca el teal de la rampa ni los acentos de la interfaz", () => {
    for (const hex of Object.values(PALETA_TOPO)) {
      expect(hex).toMatch(/^#[0-9a-f]{6}$/);
      expect(COLORES_PROHIBIDOS).not.toContain(hex);
    }
  });
});

describe("svgTopo", () => {
  const tema = elegirTema({ anio: 1200, iso3: "ESP" });

  it("marca el tema en data-*, es decorativo sin título y una imagen con él", () => {
    const sin = svgTopo(tema, { idPrefijo: "x" });
    expect(sin).toContain('data-epoca="medieval"');
    expect(sin).toContain('data-region="iberia"');
    expect(sin).toContain('data-hallazgo="arco-herradura"');
    expect(sin).toContain('data-gorro="yelmo"');
    expect(sin).toContain('aria-hidden="true"');
    expect(sin).not.toContain("<title");
    expect(sin).toContain('clip-path="url(#x-monticulo)"');

    const con = svgTopo(tema, { idPrefijo: "x", titulo: 'Topo <"medieval">' });
    expect(con).toContain('role="img" aria-labelledby="x-titulo"');
    expect(con).toContain('<title id="x-titulo">Topo &lt;&quot;medieval&quot;&gt;</title>');
  });

  it("sanea el prefijo de los ids y pone tamaño solo si se pide", () => {
    expect(svgTopo(tema, { idPrefijo: ":r1:" })).toContain('id="_r1_-monticulo"');
    const etiqueta = (s: string) => s.slice(0, s.indexOf(">"));
    expect(etiqueta(svgTopo(tema))).not.toMatch(/ width=/);
    expect(etiqueta(svgTopo(tema, { alto: 116 }))).toContain('width="160" height="116"');
  });

  it("el modo compacto deja tres bandas como mucho y la silueta es monocroma sin estratos", () => {
    const cuatro = elegirTema({ anio: 1200, iso3: "FRA" });
    expect(ESTRATOS[cuatro.estratos]).toHaveLength(4);
    const completo = svgTopo(cuatro, { idPrefijo: "a" });
    const compacto = svgTopo(cuatro, { idPrefijo: "a", detalle: "compacto" });
    const silueta = svgTopo(cuatro, { idPrefijo: "a", detalle: "silueta" });
    const bandas = (s: string) => (s.match(/<path d="M-2,/g) ?? []).length;
    expect(bandas(completo)).toBe(3);
    expect(bandas(compacto)).toBe(2);
    expect(bandas(silueta)).toBe(0);
    expect(completo).toContain("<circle"); // guijarros
    // Se quita la tercera (teja), no la segunda: la arcilla es lo que distingue la región.
    const bandaTeja = new RegExp(`<path d="M-2,[^"]*" fill="${PALETA_TOPO.teja}"/>`);
    expect(completo).toMatch(bandaTeja);
    expect(compacto).not.toMatch(bandaTeja);
    expect(compacto).toContain(`fill="${PALETA_TOPO.arcilla}"`);
    expect(silueta).not.toContain(PALETA_TOPO.ocre);
    expect(silueta).not.toContain(PALETA_TOPO.hocico);
  });

  it("interiorSvgTopo es lo de dentro, sin la etiqueta svg", () => {
    const interior = interiorSvgTopo(tema, { idPrefijo: "i" });
    expect(interior.startsWith("<defs>")).toBe(true);
    expect(interior.endsWith("</svg>")).toBe(false);
    expect(interior).not.toContain("<svg");
  });

  it("tres variantes, congeladas: un cambio del dibujo se ve en el diff", () => {
    expect(svgTopo(TEMA_DEFECTO, { idPrefijo: "t" })).toMatchSnapshot();
    expect(svgTopo(elegirTema({ anio: -100, iso3: "ITA" }), { idPrefijo: "t", detalle: "compacto" })).toMatchSnapshot();
    expect(svgTopo(elegirTema({ anio: -2500, iso3: "NGA" }), { idPrefijo: "t", detalle: "silueta" })).toMatchSnapshot();
  });
});
