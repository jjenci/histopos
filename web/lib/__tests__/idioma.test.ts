// @vitest-environment node
import { describe, expect, it } from "vitest";
import { idiomaDeAcceptLanguage, redireccionDeIdioma, type PeticionIdioma } from "@/lib/core/idioma";
import { rutaEnIdioma } from "@/lib/i18n/rutas";

describe("idiomaDeAcceptLanguage", () => {
  it.each([
    ["en", "en"],
    ["en-US,en;q=0.9", "en"],
    ["es-ES,es;q=0.9,en;q=0.8", "es"],
    ["en-GB,en;q=0.9,es;q=0.8", "en"],
    ["es;q=0.5,en;q=0.9", "en"],
    ["fr-FR,fr;q=0.9,en;q=0.8", "en"],
    ["de,es;q=0.7,en;q=0.3", "es"],
    ["ES-es", "es"],
  ])("%s → %s", (cabecera, idioma) => {
    expect(idiomaDeAcceptLanguage(cabecera)).toBe(idioma);
  });
  it.each([[null], [undefined], [""], ["*"], ["fr-FR,de"], ["en;q=0"], ["english"]])("%s no nombra ninguno", (c) => {
    expect(idiomaDeAcceptLanguage(c)).toBeNull();
  });
  it("con la misma q gana el primero", () => {
    expect(idiomaDeAcceptLanguage("en,es")).toBe("en");
    expect(idiomaDeAcceptLanguage("es,en")).toBe("es");
  });
});

const base: PeticionIdioma = {
  metodo: "GET",
  pathname: "/",
  busqueda: "",
  cookie: null,
  acceptLanguage: "en-US,en;q=0.9",
  secFetchDest: "document",
  navegacionInterna: false,
};

describe("redireccionDeIdioma", () => {
  it("un navegador en inglés entra en /en, conservando ruta y query", () => {
    expect(redireccionDeIdioma(base)).toBe("/en");
    expect(redireccionDeIdioma({ ...base, busqueda: "?d=ind%3Apib&n=pais" })).toBe("/en?d=ind%3Apib&n=pais");
    expect(redireccionDeIdioma({ ...base, pathname: "/explorador/x", busqueda: "?anyo=2000" })).toBe("/en/explorador/x?anyo=2000");
  });
  it("sin Sec-Fetch-Dest también (curl, navegadores viejos)", () => {
    expect(redireccionDeIdioma({ ...base, secFetchDest: null })).toBe("/en");
  });
  it("la cookie del selector gana a la cabecera, en los dos sentidos", () => {
    expect(redireccionDeIdioma({ ...base, cookie: "es" })).toBeNull();
    expect(redireccionDeIdioma({ ...base, cookie: "en", acceptLanguage: "es" })).toBe("/en");
    expect(redireccionDeIdioma({ ...base, cookie: "xx" })).toBe("/en");
  });
  it("español o sin cabecera (los buscadores): se queda", () => {
    expect(redireccionDeIdioma({ ...base, acceptLanguage: "es-ES,es" })).toBeNull();
    expect(redireccionDeIdioma({ ...base, acceptLanguage: null })).toBeNull();
    expect(redireccionDeIdioma({ ...base, acceptLanguage: "*" })).toBeNull();
  });
  it("una URL en inglés no se toca nunca, ni con cookie española", () => {
    expect(redireccionDeIdioma({ ...base, pathname: "/en" })).toBeNull();
    expect(redireccionDeIdioma({ ...base, pathname: "/en/admin", cookie: "es", acceptLanguage: "es" })).toBeNull();
  });
  it("solo documentos: ni API, ni ficheros, ni navegación interna, ni escrituras", () => {
    for (const pathname of ["/api/hierarchy", "/api", "/_next/x", "/robots.txt", "/sitemap.xml", "/icon.svg", "/explorador/x/og.png"]) {
      expect(redireccionDeIdioma({ ...base, pathname }), pathname).toBeNull();
    }
    expect(redireccionDeIdioma({ ...base, metodo: "POST" })).toBeNull();
    expect(redireccionDeIdioma({ ...base, navegacionInterna: true })).toBeNull();
    expect(redireccionDeIdioma({ ...base, secFetchDest: "empty" })).toBeNull();
    expect(redireccionDeIdioma({ ...base, secFetchDest: "image" })).toBeNull();
  });
});

describe("rutaEnIdioma", () => {
  it("cambia de árbol conservando el resto", () => {
    expect(rutaEnIdioma("/", "en")).toBe("/en");
    expect(rutaEnIdioma("/en", "es")).toBe("/");
    expect(rutaEnIdioma("/en?d=1#x", "es")).toBe("/?d=1#x");
    expect(rutaEnIdioma("/explorador?tipo=entidad", "en")).toBe("/en/explorador?tipo=entidad");
    expect(rutaEnIdioma("/en/admin/partidos", "es")).toBe("/admin/partidos");
    expect(rutaEnIdioma("/en/admin", "en")).toBe("/en/admin");
    expect(rutaEnIdioma("/admin", "es")).toBe("/admin");
  });
});
