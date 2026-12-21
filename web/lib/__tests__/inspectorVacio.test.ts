// Fase 3, C6b: el Inspector vacío (sin hover, selección ni ficha por defecto) nombra la unidad de la
// granularidad de la vista por la etiqueta de su nivel en la jerarquía, con su artículo, en el idioma
// de la página: «una región» en Francia por regiones, «una comunidad autónoma» en España por
// comunidades, «una sección censal» por secciones. Antes, una cadena por nivel con su nombre que caía
// en «una sección» en cualquier otro (las regiones de Francia lo decían). Sin etiqueta curada (un nivel
// servido con la genérica, uno que la jerarquía no conoce), «una ubicación».

import fs from "node:fs";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { buildHierarchy, conNivelesServidos } from "@/lib/core/hierarchy";
import { unidadConArticulo } from "@/lib/core/unidadDeNivel";
import { conArticuloIndeterminado } from "@/lib/i18n/articulos";
import { etiquetaCatalogo, registrarCatalogo, vaciarCatalogos } from "@/lib/i18n/catalogo";
import { registrarDiccionario, t } from "@/lib/i18n";
import { en } from "@/lib/i18n/en";
import type { Locale } from "@/lib/i18n";
import type { HierarchyData } from "@/lib/types";
import { RESPUESTA_JERARQUIA } from "./_nivelesCargados";
import { nivelServido } from "./_nivelesServidos";

// El inglés: el diccionario de la app y las etiquetas de los niveles del catálogo de la BD
// (`meta.traduccion`, ámbito `nivel`), como las tiene la BD del PC.
beforeAll(() => {
  registrarDiccionario("en", en);
  registrarCatalogo("en", {
    nivel: {
      label_sing: {
        nacion: "Country", subregion: "Subregion", ccaa: "Autonomous community", provincia: "Province",
        municipio: "Municipality", seccion: "Census section",
      },
    },
  });
});
afterAll(vaciarCatalogos);

/** Los niveles de la escalera con su etiqueta en `locale`, como los rotula `useHierarchy`. */
function enIdioma(data: HierarchyData, locale: Locale): HierarchyData {
  if (locale === "es") return data;
  return {
    ...data,
    niveles: data.niveles.map((n) => ({
      ...n,
      labelSing: etiquetaCatalogo("nivel", n.key === "pais" ? "nacion" : n.key, "label_sing", n.labelSing, locale),
      labelPlur: etiquetaCatalogo("nivel", n.key === "pais" ? "nacion" : n.key, "label_plur", n.labelPlur, locale),
    })),
  };
}

/** La jerarquía de la app con los niveles servidos de Francia (en CGAZ: «Región», «Departamento», y
 *  un nivel 3 sin etiqueta curada), en `locale`. */
function conFrancia(locale: Locale) {
  const region = locale === "en" ? ["Region", "Regions"] : ["Región", "Regiones"];
  const servidos = [
    nivelServido(1, { etiqueta: region[0], etiquetaPlural: region[1] }),
    nivelServido(2, { etiqueta: locale === "en" ? "Department" : "Departamento", etiquetaPlural: null }),
    nivelServido(3),
  ];
  return buildHierarchy(conNivelesServidos(enIdioma(RESPUESTA_JERARQUIA, locale), servidos, locale));
}

const vacio = (nivel: string, locale: Locale) =>
  t("panelesDatos.inspector.vacio.unidad", { unidad: unidadConArticulo(nivel, conFrancia(locale), locale) }, locale);

describe("el Inspector vacío nombra la unidad de la vista", () => {
  it("Francia por regiones, España por comunidades y por secciones, en español", () => {
    expect(vacio("1", "es")).toBe("Pasa el cursor o haz click en una región.");
    expect(vacio("ccaa", "es")).toBe("Pasa el cursor o haz click en una comunidad autónoma.");
    expect(vacio("seccion", "es")).toBe("Pasa el cursor o haz click en una sección censal.");
    // Y las demás de la escalera y del mundo.
    expect(vacio("pais", "es")).toBe("Pasa el cursor o haz click en un país.");
    expect(vacio("provincia", "es")).toBe("Pasa el cursor o haz click en una provincia.");
    expect(vacio("municipio", "es")).toBe("Pasa el cursor o haz click en un municipio.");
    expect(vacio("2", "es")).toBe("Pasa el cursor o haz click en un departamento.");
  });

  it("lo mismo en inglés", () => {
    expect(vacio("1", "en")).toBe("Hover over or click a region.");
    expect(vacio("ccaa", "en")).toBe("Hover over or click an autonomous community.");
    expect(vacio("seccion", "en")).toBe("Hover over or click a census section.");
    expect(vacio("pais", "en")).toBe("Hover over or click a country.");
    expect(vacio("municipio", "en")).toBe("Hover over or click a municipality.");
  });

  it("sin etiqueta curada, una ubicación", () => {
    // El nivel 3 de Francia solo tiene la genérica «División de nivel 3»; un nivel que no está, nada.
    expect(vacio("3", "es")).toBe("Pasa el cursor o haz click en una ubicación.");
    expect(vacio("3", "en")).toBe("Hover over or click a location.");
    expect(vacio("9", "es")).toBe("Pasa el cursor o haz click en una ubicación.");
  });

  it("nunca «una sección» fuera de las secciones", () => {
    for (const nivel of ["1", "2", "3", "pais", "subregion", "ccaa", "provincia", "municipio"]) {
      expect(vacio(nivel, "es"), nivel).not.toMatch(/secci/);
    }
  });

  it("el panel usa esta regla (si cambia de forma, este test lo dice)", () => {
    const fuente = fs.readFileSync(path.join(__dirname, "../../components/panels/InspectorPanel.tsx"), "utf8");
    expect(fuente).toContain('t("panelesDatos.inspector.vacio.unidad", { unidad: unidadConArticulo(nivel, hierarchy, locale) })');
  });
});

describe("el artículo indeterminado", () => {
  it("español: por cómo acaba la primera palabra", () => {
    expect(["región", "comunidad autónoma", "provincia", "sección censal", "comuna", "circunscripción"].map((s) => conArticuloIndeterminado(s, "es")))
      .toEqual(["una región", "una comunidad autónoma", "una provincia", "una sección censal", "una comuna", "una circunscripción"]);
    expect(["país", "municipio", "departamento", "estado", "land", "cantón"].map((s) => conArticuloIndeterminado(s, "es")))
      .toEqual(["un país", "un municipio", "un departamento", "un estado", "un land", "un cantón"]);
  });

  it("inglés: «an» delante de vocal, salvo la «u» que suena /ju/", () => {
    expect(conArticuloIndeterminado("autonomous community", "en")).toBe("an autonomous community");
    expect(conArticuloIndeterminado("region", "en")).toBe("a region");
    expect(conArticuloIndeterminado("unit", "en")).toBe("a unit");
    expect(conArticuloIndeterminado("island", "en")).toBe("an island");
  });
});
