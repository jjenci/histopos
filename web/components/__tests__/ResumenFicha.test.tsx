// @vitest-environment node
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { ResumenFicha } from "@/components/explorador/ResumenFicha";
import type { FichaSeo } from "@/lib/agentes/seo";
import { registrarCatalogo, vaciarCatalogos } from "@/lib/i18n/catalogo";
import { es } from "@/lib/i18n/es";
import "@/lib/i18n/en/registro";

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
    ],
    niveles: [{ fuente_id: "ine", profundidad: 2, label: "Provincia", label_plur: "Provincias" }],
    conteos: {},
    mapa: { nivel: "provincia", codigo: "28" },
    mapaHist: null,
  },
  padre: { nombre: "Comunidad de Madrid", urn: "entidad:ine_ccaa:13", nivel: null },
  ancestros: [
    { nombre: "España", urn: "entidad:iso_3166_1_alpha3:ESP", nivel: null },
    { nombre: "Comunidad de Madrid", urn: "entidad:ine_ccaa:13", nivel: null },
  ],
  hijos: [
    { nombre: "Alcalá de Henares", urn: "entidad:ine_municipio:28005", nivel: "Municipio" },
    { nombre: "Getafe", urn: "entidad:ine_municipio:28065", nivel: "Municipio" },
  ],
  hijosTotal: 179,
  hermanos: [{ nombre: "Toledo", urn: "entidad:ine_provincia:45", nivel: "Provincia" }],
  relaciones: [{ etiqueta: "limita con", nombre: "Segovia", urn: "entidad:ine_provincia:40", vigencia: null }],
  datos: [
    { indicador: "Población", serie: "Población residente", valor: 7000000, unidad: "personas", periodo: "2025", anyo: 2025, fuente: "INE", sourceId: "ine_pob" },
  ],
  fuentes: [
    { sourceId: "ine_pob", fuente: "Instituto Nacional de Estadística", credito: "Fuente: INE", licencia: "CC BY 4.0", marcas: ["licencia por confirmar"], proveedor: null, urlOficial: null },
  ],
};

const html = renderToStaticMarkup(<ResumenFicha ficha={FICHA} />);

describe("ResumenFicha", () => {
  it("el nivel se lee de la cartografía y no repite el tipo genérico", () => {
    expect(html).toContain("<p class=\"mt-1\">Provincia · <a");
    expect(html).not.toContain("Entidad");
  });

  it("un solo h1, el nombre", () => {
    expect(html.match(/<h1[ >]/g)).toHaveLength(1);
    expect(html).toContain(">Madrid</h1>");
  });

  it("los enlaces apuntan al urn canónico con los dos puntos legibles", () => {
    expect(html).toContain('href="/explorador/entidad:ine_ccaa:13"');
    expect(html).toContain('href="/explorador/entidad:ine_municipio:28005"');
    expect(html).toContain('href="/explorador/entidad:ine_provincia:45"');
    expect(html).toContain('href="/explorador/entidad:ine_provincia:40"');
    expect(html).not.toContain("/explorador/entidad%3A");
  });

  it("las migas son la cadena completa: Inicio, los ancestros y la ficha sin enlace", () => {
    const nav = html.match(/<nav[\s\S]*?<\/nav>/)![0];
    const textos = [...nav.matchAll(/<li[^>]*>([\s\S]*?)<\/li>/g)].map((m) => m[1].replace(/<[^>]+>/g, "").replace("› ", ""));
    expect(textos).toEqual(["Inicio", "España", "Comunidad de Madrid", "Madrid"]);
    const hrefs = [...nav.matchAll(/href="([^"]+)"/g)].map((m) => m[1]);
    expect(hrefs).toEqual(["/", "/explorador/entidad:iso_3166_1_alpha3:ESP", "/explorador/entidad:ine_ccaa:13"]);
    expect(nav).toContain('aria-current="page"');
  });

  it("sin ancestros las migas son «Inicio › ficha»", () => {
    const solo = renderToStaticMarkup(<ResumenFicha ficha={{ ...FICHA, padre: null, ancestros: [] }} />);
    const nav = solo.match(/<nav[\s\S]*?<\/nav>/)![0];
    expect(nav.match(/<a /g)).toHaveLength(1);
    expect(nav).toContain("Madrid");
  });

  it("los enlaces llevan texto descriptivo, no «abrir» ni «aquí»", () => {
    const textos = [...html.matchAll(/<a [^>]*>(.*?)<\/a>/g)].map((m) => m[1].toLowerCase());
    expect(textos.length).toBeGreaterThan(5);
    for (const t of textos) expect(t).not.toMatch(/^(abrir|aquí|ver|más|click)$/);
  });

  it("los datos en un dl, con valor, año y fuente", () => {
    expect(html).toMatch(/<dl[^>]*>[\s\S]*Población[\s\S]*7\.000\.000 personas[\s\S]*<\/dl>/);
    expect(html).toContain("último dato: 2025");
  });

  it("el crédito y la licencia salen de la BD, con su aviso", () => {
    expect(html).toContain("Instituto Nacional de Estadística");
    expect(html).toContain("Fuente: INE");
    expect(html).toContain("CC BY 4.0");
    expect(html).toContain("licencia por confirmar");
  });

  it("enlaza «ver todas» las divisiones y «ver en el mapa»", () => {
    expect(html).toContain("/explorador?tipo=entidad&amp;padre=entidad%3Aine_provincia%3A28");
    expect(html).toContain('href="/?n=provincia&amp;sel=28"');
  });

  it("en español no hay aviso de traducción de licencias", () => {
    expect(html).not.toContain(es.seo.licencia.prevalece);
  });

  it("en inglés el enlace al mapa lleva el prefijo y el tipo se traduce", () => {
    registrarCatalogo("en", { meta_objeto: { label_sing: { entidad: "Entity" } } });
    const en = renderToStaticMarkup(<ResumenFicha ficha={{ ...FICHA, nivel: null }} locale="en" />);
    vaciarCatalogos();
    expect(en).toContain('href="/en?n=provincia&amp;sel=28"');
    expect(en).toContain('<p class="mt-1">Entity · <a');
  });

  it("una licencia traducida avisa de que prevalece el original y lo da en el title", () => {
    const fuente = { ...FICHA.fuentes[0], licencia: "Reuse with attribution", licenciaOriginal: "Reutilización con atribución" };
    const en = renderToStaticMarkup(<ResumenFicha ficha={{ ...FICHA, fuentes: [fuente] }} locale="en" />);
    expect(en).toContain("Translated for reference only: the original text of each license prevails.");
    expect(en).toContain('title="Original text, which prevails: Reutilización con atribución"');
  });

  it("sin JavaScript: ni scripts ni handlers", () => {
    expect(html).not.toContain("<script");
    expect(html).not.toMatch(/\son[a-z]+=/);
  });


  it("sin datos dice que no hay series y no pinta el pie de fuentes", () => {
    const vacio = renderToStaticMarkup(<ResumenFicha ficha={{ ...FICHA, datos: [], fuentes: [], hijos: [], hermanos: [], relaciones: [], padre: null, ancestros: [] }} />);
    expect(vacio).toContain("todavía no tiene series");
    expect(vacio).not.toContain("<footer");
  });
});
