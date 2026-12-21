// Lógica pura de /admin/territorios: vigencias (daterange ↔ {desde, hasta}), nombre y
// orden de las fuentes desde el catálogo de cartografías, descendientes (para no ofrecer
// un destino que crea un ciclo) y validación del GeoJSON que se sube.

import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  MENSAJE_SOLO_LECTURA,
  URL_PROCEDIMIENTO_EDITORIAL,
  avisosUnicos,
  conEnlaces,
  esDescendiente,
  esFronteraOhm,
  formatVigencia,
  fuenteEfectiva,
  fuentesSoloLectura,
  nombreFuente,
  ordenarFuentes,
  parseVigencia,
  textoVigencia,
  validarGeoJSON,
  vigenciaValida,
  vigenteEn,
  type Cartografia,
} from "@/lib/core/territorios";
import { registrarCatalogo, vaciarCatalogos } from "@/lib/i18n/catalogo";
import "@/lib/i18n/en/registro";

describe("vigencias", () => {
  it("lee los daterange canónicos de Postgres", () => {
    expect(parseVigencia("(,)")).toEqual({ desde: null, hasta: null });
    expect(parseVigencia("[2020-01-01,)")).toEqual({ desde: "2020-01-01", hasta: null });
    expect(parseVigencia("[2020-01-01,2025-01-01)")).toEqual({ desde: "2020-01-01", hasta: "2025-01-01" });
    expect(parseVigencia("(,2025-01-01)")).toEqual({ desde: null, hasta: "2025-01-01" });
  });

  it("ajusta límites no canónicos al mismo conjunto de días", () => {
    expect(parseVigencia("(2020-01-01,2020-12-31]")).toEqual({ desde: "2020-01-02", hasta: "2021-01-01" });
  });

  it("vacía o ilegible es null", () => {
    expect(parseVigencia("empty")).toBeNull();
    expect(parseVigencia(null)).toBeNull();
    expect(parseVigencia("[ayer,hoy)")).toBeNull();
  });

  it("ida y vuelta", () => {
    for (const t of ["(,)", "[2020-01-01,)", "[,2025-01-01)", "[2020-01-01,2025-01-01)"]) {
      const v = parseVigencia(t)!;
      expect(parseVigencia(formatVigencia(v))).toEqual(v);
    }
  });

  it("el fin es exclusivo: la lectura humana enseña el último día", () => {
    expect(textoVigencia({ desde: "2020-01-01", hasta: "2025-01-01" })).toBe("2020-01-01 → 2024-12-31");
    expect(textoVigencia({ desde: null, hasta: null })).toBe("siempre");
    expect(textoVigencia({ desde: null, hasta: "2025-01-01" })).toBe("hasta 2024-12-31");
  });

  it("vigente en una fecha", () => {
    const v = { desde: "2020-01-01", hasta: "2025-01-01" };
    expect(vigenteEn(v, "2020-01-01")).toBe(true);
    expect(vigenteEn(v, "2024-12-31")).toBe(true);
    expect(vigenteEn(v, "2025-01-01")).toBe(false);
    expect(vigenteEn(v, "2019-12-31")).toBe(false);
  });

  it("el fin tiene que ir después del inicio", () => {
    expect(vigenciaValida({ desde: "2020-01-01", hasta: "2020-01-01" })).toBe(false);
    expect(vigenciaValida({ desde: "2020-01-01", hasta: "2020-01-02" })).toBe(true);
    expect(vigenciaValida({ desde: null, hasta: null })).toBe(true);
  });
});

// El catálogo de la BD del PC tras la 167 (`geo.cartografia` + `geo.cartografia_fuente`).
const CATALOGO: Cartografia[] = [
  carto("ign_es", "IGN (España)", 10, ["ign_cnig_lineas_limite", "ine_cartografia_seccionado"]),
  carto("geoboundaries_cgaz", "geoBoundaries CGAZ", 20, ["geoboundaries_cgaz", "geoboundaries_gbopen"]),
  carto("natural_earth", "Natural Earth", 30, ["natural_earth"]),
  carto("un_m49", "ONU M49", 40, ["un_m49"]),
  carto("openhistoricalmap", "OpenHistoricalMap", 50, [], true),
  carto("cliopatria", "Cliopatria (Seshat)", 60, [], true),
];

function carto(id: string, nombre: string, orden: number, fuentes: string[], conFecha = false): Cartografia {
  return { id, nombre, proveedor: "", licencia: null, orden, conFecha, reservaId: null, fuentes };
}

// Lo que la gestión enseñaba antes de leer el catálogo (la lista fija de `core/territorios.ts` y sus
// claves de i18n): leerlo de la BD no puede cambiar ni un nombre, en ninguno de los dos idiomas.
const NOMBRES_ANTES: [string, string, string][] = [
  ["ign_cnig_lineas_limite", "IGN (España)", "IGN (Spain)"],
  ["geoboundaries_cgaz", "geoBoundaries CGAZ", "geoBoundaries CGAZ"],
  ["geoboundaries_gbopen", "geoBoundaries gbOpen", "geoBoundaries gbOpen"],
  ["natural_earth", "Natural Earth", "Natural Earth"],
  ["un_m49", "ONU M49", "UN M49"],
  ["openhistoricalmap", "OpenHistoricalMap", "OpenHistoricalMap"],
  ["ine_cartografia_seccionado", "INE secciones", "INE sections"],
  ["mir_infoelectoral_resultados", "MIR mesas", "MIR polling stations"],
  ["ign_cnig_nomenclator", "IGN nomenclátor", "IGN gazetteer"],
  ["ohm_openhistoricalmap", "OpenHistoricalMap (puntos)", "OpenHistoricalMap (points)"],
  ["wikidata_asentamientos", "Wikidata", "Wikidata"],
  ["pleiades_places", "Pleiades", "Pleiades"],
  ["ine_datos_abiertos", "ine_datos_abiertos", "ine_datos_abiertos"],
];

describe("cartografías desde el catálogo", () => {
  beforeAll(() => {
    // `traduccion-load` de la ingesta: ámbito `cartografia`, clave = id, campo `nombre`.
    registrarCatalogo("en", {
      cartografia: {
        nombre: {
          ign_es: "IGN (Spain)",
          geoboundaries_cgaz: "geoBoundaries CGAZ",
          natural_earth: "Natural Earth",
          un_m49: "UN M49",
          openhistoricalmap: "OpenHistoricalMap",
        },
      },
    });
  });
  afterAll(() => vaciarCatalogos());

  it("las que nombran una cartografía, por su orden; el resto, alfabético (el orden de antes)", () => {
    expect(ordenarFuentes(["zeta", "un_m49", "natural_earth", "alfa", "ign_cnig_lineas_limite", "geoboundaries_cgaz"], CATALOGO)).toEqual([
      "ign_cnig_lineas_limite",
      "geoboundaries_cgaz",
      "natural_earth",
      "un_m49",
      "alfa",
      "zeta",
    ]);
    // Las secundarias de una cartografía no se adelantan: van con el resto, como antes.
    expect(ordenarFuentes(["ine_cartografia_seccionado", "geoboundaries_gbopen", "ign_cnig_lineas_limite"], CATALOGO)).toEqual([
      "ign_cnig_lineas_limite",
      "geoboundaries_gbopen",
      "ine_cartografia_seccionado",
    ]);
  });

  it("una cartografía nueva sale con su nombre y en su sitio, sin tocar la app", () => {
    const conNueva = [...CATALOGO, carto("igc_cat", "ICGC (Cataluña)", 15, ["icgc_limits"])];
    expect(ordenarFuentes(["natural_earth", "icgc_limits", "geoboundaries_cgaz", "ign_cnig_lineas_limite"], conNueva)).toEqual([
      "ign_cnig_lineas_limite",
      "icgc_limits",
      "geoboundaries_cgaz",
      "natural_earth",
    ]);
    expect(nombreFuente("icgc_limits", conNueva)).toBe("ICGC (Cataluña)");
    // Sin su traducción, en inglés sale el español: lo cuenta `traduccion-cobertura`.
    expect(nombreFuente("icgc_limits", conNueva, "en")).toBe("ICGC (Cataluña)");
  });

  it("los nombres son los de antes, en español y en inglés", () => {
    for (const [fuente, es, en] of NOMBRES_ANTES) {
      expect([fuente, nombreFuente(fuente, CATALOGO, "es")]).toEqual([fuente, es]);
      expect([fuente, nombreFuente(fuente, CATALOGO, "en")]).toEqual([fuente, en]);
    }
  });

  it("sin catálogo (BD sin la 167): el id y orden alfabético", () => {
    expect(nombreFuente("ign_cnig_lineas_limite", [])).toBe("ign_cnig_lineas_limite");
    expect(ordenarFuentes(["un_m49", "ign_cnig_lineas_limite"], [])).toEqual(["ign_cnig_lineas_limite", "un_m49"]);
  });

  it("la fuente pedida si la entidad está en ella; si no, la primera por el orden del catálogo", () => {
    expect(fuenteEfectiva("natural_earth", ["natural_earth", "geoboundaries_cgaz"], CATALOGO)).toBe("natural_earth");
    expect(fuenteEfectiva("ign_cnig_lineas_limite", ["un_m49", "geoboundaries_cgaz"], CATALOGO)).toBe("geoboundaries_cgaz");
    expect(fuenteEfectiva(null, ["geoboundaries_gbopen", "ign_cnig_lineas_limite"], CATALOGO)).toBe("ign_cnig_lineas_limite");
    expect(fuenteEfectiva(null, [], CATALOGO)).toBeNull();
  });

  it("mientras llega el catálogo no se elige a ciegas", () => {
    expect(fuenteEfectiva(null, ["geoboundaries_gbopen", "ign_cnig_lineas_limite"], undefined)).toBeNull();
    // La pedida no depende del catálogo.
    expect(fuenteEfectiva("ign_cnig_lineas_limite", ["geoboundaries_gbopen", "ign_cnig_lineas_limite"], undefined)).toBe(
      "ign_cnig_lineas_limite",
    );
    expect(fuenteEfectiva("x", [], undefined)).toBe("x");
  });
});

describe("esDescendiente", () => {
  const aristas = [
    { padre: 1, hijo: 2 },
    { padre: 2, hijo: 3 },
    { padre: 3, hijo: 4 },
    { padre: 1, hijo: 5 },
  ];
  it("la propia entidad y su subárbol no son destinos válidos", () => {
    expect(esDescendiente(aristas, 2, 2)).toBe(true);
    expect(esDescendiente(aristas, 2, 4)).toBe(true);
    expect(esDescendiente(aristas, 2, 5)).toBe(false);
    expect(esDescendiente(aristas, 2, 1)).toBe(false);
  });
  it("termina aunque los datos tengan un ciclo", () => {
    expect(esDescendiente([...aristas, { padre: 4, hijo: 2 }], 2, 99)).toBe(false);
  });
});

describe("validarGeoJSON", () => {
  const cuadrado = [[[0, 0], [1, 0], [1, 1], [0, 1], [0, 0]]];

  it("Polygon, Feature y FeatureCollection acaban en un MultiPolygon", () => {
    const fc = {
      type: "FeatureCollection",
      features: [
        { type: "Feature", properties: {}, geometry: { type: "Polygon", coordinates: cuadrado } },
        { type: "Feature", properties: {}, geometry: { type: "MultiPolygon", coordinates: [cuadrado, cuadrado] } },
      ],
    };
    const r = validarGeoJSON(fc);
    expect(r.ok).toBe(true);
    if (r.ok) {
      expect(r.geometria.type).toBe("MultiPolygon");
      expect(r.poligonos).toBe(3);
      expect(r.vertices).toBe(15);
    }
  });

  it("descarta la tercera coordenada", () => {
    const r = validarGeoJSON({ type: "Polygon", coordinates: [[[0, 0, 5], [1, 0, 5], [1, 1, 5], [0, 0, 5]]] });
    expect(r.ok && r.geometria.coordinates[0][0][0]).toEqual([0, 0]);
  });

  it("rechaza lo que no son polígonos, anillos abiertos y coordenadas proyectadas", () => {
    expect(validarGeoJSON({ type: "LineString", coordinates: [[0, 0], [1, 1]] }).ok).toBe(false);
    expect(validarGeoJSON({ type: "Polygon", coordinates: [[[0, 0], [1, 0], [1, 1], [0, 1]]] }).ok).toBe(false);
    expect(validarGeoJSON({ type: "Polygon", coordinates: [[[400000, 4400000], [400100, 4400000], [400100, 4400100], [400000, 4400000]]] }).ok).toBe(false);
    expect(validarGeoJSON({ type: "FeatureCollection", features: [] }).ok).toBe(false);
    expect(validarGeoJSON("no").ok).toBe(false);
  });
});

it("avisosUnicos quita los repetidos de una cascada", () => {
  const a = { codigo: "x", mensaje: "m" };
  expect(avisosUnicos([a, { ...a }, { codigo: "x", mensaje: "otro" }])).toHaveLength(2);
});

describe("fronteras de OHM en solo lectura", () => {
  it("solo hist.territory_shape es espejo de OHM", () => {
    expect(esFronteraOhm("hist.territory_shape")).toBe(true);
    expect(esFronteraOhm("gestion")).toBe(false);
    expect(esFronteraOhm("gestion_hist")).toBe(false);
    expect(esFronteraOhm(null)).toBe(false);
    expect(esFronteraOhm(undefined)).toBe(false);
  });

  it("fuentesSoloLectura recoge las fuentes con alguna fila espejada", () => {
    const s = fuentesSoloLectura([
      { fuente_id: "openhistoricalmap", origen_modelo: "hist.territory_shape" },
      { fuente_id: "openhistoricalmap", origen_modelo: "gestion" },
      { fuente_id: "natural_earth", origen_modelo: "world.pais" },
      { fuente_id: "ign", origen_modelo: null },
    ]);
    expect([...s]).toEqual(["openhistoricalmap"]);
    expect(fuentesSoloLectura([]).size).toBe(0);
  });

  it("el mensaje lleva la URL del procedimiento", () => {
    expect(MENSAJE_SOLO_LECTURA).toContain(URL_PROCEDIMIENTO_EDITORIAL);
  });
});

describe("conEnlaces", () => {
  it("separa la URL del texto y deja fuera la puntuación final", () => {
    expect(conEnlaces("Mira https://x.org/a#b. Y luego más")).toEqual([
      { texto: "Mira ", url: false },
      { texto: "https://x.org/a#b", url: true },
      { texto: ". Y luego más", url: false },
    ]);
  });
  it("sin URL devuelve el texto tal cual; vacío, nada", () => {
    expect(conEnlaces("sin enlaces")).toEqual([{ texto: "sin enlaces", url: false }]);
    expect(conEnlaces("")).toEqual([]);
  });
  it("URL sola, y dos URL", () => {
    expect(conEnlaces("http://a.es")).toEqual([{ texto: "http://a.es", url: true }]);
    expect(conEnlaces("http://a.es y (https://b.es)").map((t) => t.texto)).toEqual(["http://a.es", " y (", "https://b.es", ")"]);
  });
});
