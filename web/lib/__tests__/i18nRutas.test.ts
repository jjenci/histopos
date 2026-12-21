// @vitest-environment node
import { describe, expect, it } from "vitest";
import { localeDeRuta, rutaLocal, sinPrefijoLocale } from "@/lib/i18n/rutas";

describe("localeDeRuta", () => {
  it.each([
    ["/", "es"],
    ["/admin", "es"],
    ["/english", "es"],
    ["/enlaces/x", "es"],
    ["/en", "en"],
    ["/en/", "en"],
    ["/en/admin", "en"],
    ["/en?x=1", "en"],
  ])("%s → %s", (ruta, locale) => {
    expect(localeDeRuta(ruta)).toBe(locale);
  });
  it("sin ruta, español", () => {
    expect(localeDeRuta(null)).toBe("es");
    expect(localeDeRuta(undefined)).toBe("es");
  });
});

describe("sinPrefijoLocale", () => {
  it.each([
    ["/", "/"],
    ["/admin", "/admin"],
    ["/english/x", "/english/x"],
    ["/en", "/"],
    ["/en/", "/"],
    ["/en/admin/partidos", "/admin/partidos"],
    ["/en?x=1", "/?x=1"],
  ])("%s → %s", (ruta, esperada) => {
    expect(sinPrefijoLocale(ruta)).toBe(esperada);
  });
});

describe("rutaLocal", () => {
  it("en español no toca nada", () => {
    expect(rutaLocal("/admin?x=1", "es")).toBe("/admin?x=1");
    expect(rutaLocal("/", "es")).toBe("/");
  });
  it.each([
    ["/", "/en"],
    ["/?v=1", "/en?v=1"],
    ["/#mapa", "/en#mapa"],
    ["/admin", "/en/admin"],
    ["/explorador?tipo=entidad", "/en/explorador?tipo=entidad"],
    ["/english", "/en/english"],
  ])("en inglés, %s → %s", (ruta, esperada) => {
    expect(rutaLocal(ruta, "en")).toBe(esperada);
  });
  it("es idempotente: el destino de /acceso puede venir ya con prefijo", () => {
    for (const r of ["/en", "/en/admin", "/en?x=1"]) expect(rutaLocal(r, "en")).toBe(r);
  });
  it("no toca lo que no es una página de la app", () => {
    for (const r of [
      "/api/hierarchy",
      "/api",
      "/_next/static/x.js",
      "https://github.com/x",
      "//otro-sitio/x",
      "/\\otro-sitio",
      "#ancla",
      "?x=1",
      "mailto:a@b.c",
    ]) {
      expect(rutaLocal(r, "en")).toBe(r);
    }
  });
});
