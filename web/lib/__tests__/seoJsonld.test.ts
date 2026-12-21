// @vitest-environment node
import { describe, expect, it } from "vitest";
import type { FichaSeo } from "@/lib/agentes/seo";
import { POLITICA_INDEXABLE } from "@/lib/seo/indexable";
import { jsonLdFicha, serializarJsonLd, type JsonLd } from "@/lib/seo/jsonld";

const SITIO = "https://datamaps.example";

const FICHA: FichaSeo = {
  nivel: "Provincia",
  urnCanonico: "entidad:ine_provincia:28",
  urnPedido: "entidad:id:9",
  indexable: true,
  ficha: {
    urn: "entidad:id:9",
    tipo: { clave: "entidad", label_sing: "Entidad", label_plur: "Entidades", icono: null, descripcion: "", filas_estimadas: null, esquema_urn: "id", facetas: [] },
    nombre: "Madrid",
    campos: {},
    codigos: [
      { esquema: "ine_provincia", codigo: "28", primario: true, vigencia: "(,)" },
      { esquema: "iso_3166_2", codigo: "ES-M", primario: false, vigencia: "(,)" },
      { esquema: "wikidata", codigo: "Q5756", primario: false, vigencia: "(,)" },
    ],
    niveles: [],
    conteos: {},
    mapa: { nivel: "provincia", codigo: "28" },
    mapaHist: null,
  },
  padre: { nombre: "Comunidad de Madrid", urn: "entidad:ine_ccaa:13", nivel: null },
  ancestros: [
    { nombre: "España", urn: "entidad:iso_3166_1_alpha3:ESP", nivel: null },
    { nombre: "Comunidad de Madrid", urn: "entidad:ine_ccaa:13", nivel: null },
  ],
  hijos: [],
  hijosTotal: 0,
  hermanos: [],
  relaciones: [],
  datos: [
    { indicador: "Población", serie: "Población residente", valor: 7000000, unidad: "personas", periodo: "2025", anyo: 2025, fuente: "INE", sourceId: "ine_pob" },
    { indicador: "Paro", serie: "Paro registrado", valor: 250000, unidad: "personas", periodo: "2024", anyo: 2024, fuente: "SEPE", sourceId: "sepe" },
  ],
  fuentes: [
    { sourceId: "ine_pob", fuente: "Instituto Nacional de Estadística", credito: "Fuente: INE", licencia: "CC BY 4.0", marcas: [], proveedor: "INE", urlOficial: "https://www.ine.es" },
    { sourceId: "sepe", fuente: "Servicio Público de Empleo Estatal", credito: null, licencia: "CC BY 4.0", marcas: ["licencia por confirmar"], proveedor: null, urlOficial: "javascript:alert(1)" },
  ],
};

function grafo(f: FichaSeo = FICHA): JsonLd[] {
  const j = jsonLdFicha(f, { sitio: SITIO });
  if (!j) throw new Error("se esperaba JSON-LD");
  return j["@graph"] as JsonLd[];
}
const nodo = (g: JsonLd[], tipo: string) => g.find((n) => n["@type"] === tipo) as JsonLd;

describe("jsonLdFicha: cuándo hay", () => {
  it("null sin sitio, sin indexable o sin urn canónico", () => {
    expect(jsonLdFicha(FICHA, { sitio: null })).toBeNull();
    expect(jsonLdFicha({ ...FICHA, indexable: false }, { sitio: SITIO })).toBeNull();
    expect(jsonLdFicha({ ...FICHA, urnCanonico: null }, { sitio: SITIO })).toBeNull();
  });

  it("lleva el contexto de schema.org y un grafo", () => {
    const j = jsonLdFicha(FICHA, { sitio: SITIO }) as JsonLd;
    expect(j["@context"]).toBe("https://schema.org");
    expect(grafo().map((n) => n["@type"])).toEqual(["AdministrativeArea", "Dataset", "BreadcrumbList"]);
  });
});

describe("Place", () => {
  it("toda regla de la política dice con qué tipo de schema.org se describe", () => {
    for (const r of POLITICA_INDEXABLE) expect(["Country", "AdministrativeArea", "Place"]).toContain(r.schemaOrg);
  });

  it("el tipo sale de la regla del código canónico", () => {
    const tipo = (urn: string) => (grafo({ ...FICHA, urnCanonico: urn })[0] as JsonLd)["@type"];
    expect(tipo("entidad:iso_3166_1_alpha3:ESP")).toBe("Country");
    expect(tipo("entidad:ine_ccaa:13")).toBe("AdministrativeArea");
    expect(tipo("entidad:ine_municipio:28079")).toBe("AdministrativeArea");
    expect(tipo("entidad:hist_polity:roma")).toBe("Place");
  });

  it("url canónica absoluta, nombre, identificadores y padre", () => {
    const p = nodo(grafo(), "AdministrativeArea");
    expect(p.url).toBe(`${SITIO}/explorador/entidad:ine_provincia:28`);
    expect(p.name).toBe("Madrid");
    expect(p.identifier).toContainEqual({ "@type": "PropertyValue", propertyID: "iso_3166_2", value: "ES-M" });
    expect(p.containedInPlace).toEqual({
      "@type": "Place",
      name: "Comunidad de Madrid",
      url: `${SITIO}/explorador/entidad:ine_ccaa:13`,
    });
  });

  it("sameAs a Wikidata solo con un código Qnnn", () => {
    expect(nodo(grafo(), "AdministrativeArea").sameAs).toEqual(["https://www.wikidata.org/entity/Q5756"]);
    const sin = { ...FICHA, ficha: { ...FICHA.ficha, codigos: FICHA.ficha.codigos.filter((c) => c.esquema !== "wikidata") } };
    expect(nodo(grafo(sin), "AdministrativeArea").sameAs).toBeUndefined();
    const malo = { ...FICHA, ficha: { ...FICHA.ficha, codigos: [{ esquema: "wikidata", codigo: "no-es-q", primario: false, vigencia: "(,)" }] } };
    expect(nodo(grafo(malo), "AdministrativeArea").sameAs).toBeUndefined();
  });

  it("sin padre no hay containedInPlace", () => {
    expect(nodo(grafo({ ...FICHA, padre: null, ancestros: [] }), "AdministrativeArea").containedInPlace).toBeUndefined();
  });
});

describe("Dataset", () => {
  it("solo si la ficha enseña datos", () => {
    expect(grafo({ ...FICHA, datos: [], fuentes: [] }).map((n) => n["@type"])).toEqual(["AdministrativeArea", "BreadcrumbList"]);
  });

  it("campos que Google pide: nombre, descripción, url y licencia", () => {
    const d = nodo(grafo(), "Dataset");
    expect(d.name).toBe("Datos destacados de Madrid");
    expect(String(d.description).length).toBeGreaterThanOrEqual(50);
    expect(d.description).toContain("Población, Paro");
    expect(d.url).toBe(`${SITIO}/explorador/entidad:ine_provincia:28`);
    expect(d.isAccessibleForFree).toBe(true);
    expect(d.spatialCoverage).toEqual({ "@id": `${SITIO}/explorador/entidad:ine_provincia:28#lugar` });
  });

  it("la licencia es el texto de la BD, sin repetir, y el crédito sale del crédito de la fuente", () => {
    const d = nodo(grafo(), "Dataset");
    expect(d.license).toEqual([{ "@type": "CreativeWork", name: "CC BY 4.0" }]);
    expect(d.creditText).toBe("Fuente: INE");
    expect(d.creator).toEqual([{ "@type": "Organization", name: "INE" }]);
  });

  it("isBasedOn: una fuente por entrada, con URL solo si es http(s)", () => {
    const b = nodo(grafo(), "Dataset").isBasedOn as JsonLd[];
    expect(b).toHaveLength(2);
    expect(b[0]).toEqual({
      "@type": "Dataset",
      name: "Instituto Nacional de Estadística",
      url: "https://www.ine.es/",
      creator: { "@type": "Organization", name: "INE" },
    });
    expect(b[1].url).toBeUndefined();
  });

  it("variableMeasured trae exactamente los datos de la ficha, con su valor y unidad", () => {
    const v = nodo(grafo(), "Dataset").variableMeasured as JsonLd[];
    expect(v.map((x) => [x.name, x.value, x.unitText])).toEqual([
      ["Población", 7000000, "personas"],
      ["Paro", 250000, "personas"],
    ]);
  });

  it("no contiene nada que no esté en la ficha: una serie fuera de `datos` no aparece", () => {
    const sinParo = { ...FICHA, datos: [FICHA.datos[0]], fuentes: [FICHA.fuentes[0]] };
    const txt = JSON.stringify(jsonLdFicha(sinParo, { sitio: SITIO }));
    expect(txt).not.toContain("Paro");
    expect(txt).not.toContain("SEPE");
    expect(txt).not.toContain("Servicio Público de Empleo");
  });

  it("temporalCoverage: un año o un rango", () => {
    expect(nodo(grafo(), "Dataset").temporalCoverage).toBe("2024/2025");
    const uno = { ...FICHA, datos: [FICHA.datos[0]] };
    expect(nodo(grafo(uno), "Dataset").temporalCoverage).toBe("2025");
  });
});

describe("BreadcrumbList", () => {
  it("Inicio, los ancestros y la ficha, con posiciones 1..n y sin item en el último", () => {
    const l = nodo(grafo(), "BreadcrumbList").itemListElement as JsonLd[];
    expect(l.map((x) => x.position)).toEqual([1, 2, 3, 4]);
    expect(l.map((x) => x.name)).toEqual(["Inicio", "España", "Comunidad de Madrid", "Madrid"]);
    expect(l.map((x) => x.item)).toEqual([
      `${SITIO}/`,
      `${SITIO}/explorador/entidad:iso_3166_1_alpha3:ESP`,
      `${SITIO}/explorador/entidad:ine_ccaa:13`,
      undefined,
    ]);
  });

  it("es coherente con las migas visibles de la ficha", () => {
    const l = nodo(grafo(), "BreadcrumbList").itemListElement as JsonLd[];
    expect(l.slice(1, -1).map((x) => x.name)).toEqual(FICHA.ancestros.map((a) => a.nombre));
  });
});

describe("serialización", () => {
  it("todas las URL son absolutas y ningún valor es undefined o null", () => {
    const txt = JSON.stringify(jsonLdFicha(FICHA, { sitio: SITIO }));
    expect(txt).not.toContain("undefined");
    expect(txt).not.toContain("null");
    for (const m of txt.matchAll(/"(?:url|item)":"([^"]+)"/g)) expect(m[1]).toMatch(/^https?:\/\//);
  });

  it("un nombre con </script> no cierra la etiqueta", () => {
    const peligrosa = { ...FICHA, ficha: { ...FICHA.ficha, nombre: "</script><script>alert(1)</script> & Co" } };
    const s = serializarJsonLd(jsonLdFicha(peligrosa, { sitio: SITIO }) as JsonLd);
    expect(s).not.toContain("<");
    expect(s).not.toContain(">");
    expect(s).not.toContain("&");
    expect(JSON.parse(s)["@graph"][0].name).toBe("</script><script>alert(1)</script> & Co");
  });
});
