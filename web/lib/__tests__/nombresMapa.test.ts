// @vitest-environment node
//
// Los nombres que pinta el mapa (fase 3, C4): el de cada unidad llega ya en el idioma de la página
// con su geometría (lo traduce el servidor), así que el mapa pinta el de la feature y ya no traduce
// por su código; aquí quedan las etiquetas de los niveles. Reescrito desde el de la traducción por
// ISO-3 y M49 (`expresionNombres`, `nombreDeUbicacion`, `nombreDeOpcionAmbito`, borradas en C4).
import { beforeEach, describe, expect, it } from "vitest";
import { registrarCatalogo, vaciarCatalogos } from "@/lib/i18n/catalogo";
import * as nombresMapa from "@/lib/map/nombresMapa";
import { NOMBRE_DE_LA_FEATURE, etiquetaNivel, localeMapLibre } from "@/lib/map/nombresMapa";

const CATALOGO = {
  iso_3166_1_alpha3: { nombre: { FRA: "France" } },
  nivel: { label_plur: { provincia: "Provinces" } },
};

describe("nombres del mapa", () => {
  beforeEach(() => vaciarCatalogos());

  it("el rótulo de una feature es su nombre, tal cual llega (ya en el idioma de la página)", () => {
    registrarCatalogo("en", CATALOGO);
    expect(NOMBRE_DE_LA_FEATURE).toEqual(["get", "nombre"]);
    // Nada traduce un nombre por su código en el mapa.
    expect(Object.keys(nombresMapa).sort()).toEqual(["NOMBRE_DE_LA_FEATURE", "etiquetaNivel", "etiquetaNivelFeature", "localeMapLibre"]);
  });

  it("la etiqueta de un nivel, del catálogo de niveles, con el español de reserva", () => {
    expect(etiquetaNivel("provincia", "Provincias", "plur", "en")).toBe("Provincias");
    registrarCatalogo("en", CATALOGO);
    expect(etiquetaNivel("provincia", "Provincias", "plur", "es")).toBe("Provincias");
    expect(etiquetaNivel("provincia", "Provincias", "plur", "en")).toBe("Provinces");
    expect(etiquetaNivel("municipio", "Municipios", "plur", "en")).toBe("Municipios");
  });

  it("los textos de los controles de MapLibre, del diccionario", () => {
    expect(localeMapLibre("es")["NavigationControl.ZoomIn"]).toBe("Acercar");
    expect(Object.keys(localeMapLibre("es"))).toContain("Popup.Close");
  });
});
