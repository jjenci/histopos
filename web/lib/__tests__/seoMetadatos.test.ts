import { describe, expect, it } from "vitest";
import {
  DESCRIPCION_MAX,
  TITULO_MAX,
  acotar,
  descripcionFicha,
  formatearValor,
  metadatosFicha,
  tituloFicha,
  type EntradaMetadatos,
} from "@/lib/seo/metadatos";

const SITIO = "https://datamaps.example";
const BASE: EntradaMetadatos = {
  nombre: "España",
  nivel: "País",
  padre: null,
  datos: [{ indicador: "Población", valor: 48619695, unidad: "personas", periodo: "2025" }],
  fuente: "INE",
  indexable: true,
  urnCanonico: "entidad:iso_3166_1_alpha3:ESP",
  sitio: SITIO,
};

describe("en inglés", () => {
  it("og:locale es en_US", () => {
    expect(metadatosFicha({ ...BASE, locale: "en" }).openGraph).toMatchObject({ locale: "en_US" });
    expect(metadatosFicha(BASE).openGraph).toMatchObject({ locale: "es_ES" });
  });
  it("el tanto por ciento va pegado", () => {
    expect(formatearValor(3.14159, "%", "en")).toBe("3.14%");
    expect(formatearValor(3.14159, "% of GDP", "en")).toBe("3.14% of GDP");
    expect(formatearValor(48619695, "people", "en")).toBe("48,619,695 people");
  });
});

describe("título y descripción", () => {
  it("el título cabe en 60 caracteres, aunque el nombre sea largo", () => {
    expect(tituloFicha("España", "País")).toBe("España (país) · datos y mapa | Histopos");
    const largo = "Mancomunidad de municipios de la comarca de la Sierra Norte de Guadalajara y alrededores";
    const t = tituloFicha(largo, "Mancomunidad");
    expect(t.length).toBeLessThanOrEqual(TITULO_MAX);
    expect(t.endsWith("| Histopos")).toBe(true);
  });

  it("la descripción lleva el dato, el año y la fuente, y cabe en 160", () => {
    const d = descripcionFicha({ ...BASE, padre: "la Unión Europea" });
    expect(d).toContain("España, país de la Unión Europea.");
    expect(d).toContain("Población: 48.619.695 personas (2025).");
    expect(d).toContain("Fuente: INE.");
    expect(d.length).toBeLessThanOrEqual(DESCRIPCION_MAX);
  });

  it("con muchos datos largos sigue sin pasar de 160", () => {
    const datos = Array.from({ length: 4 }, (_, i) => ({
      indicador: `Un indicador con un nombre bastante largo número ${i}`,
      valor: 1234567.89,
      unidad: "millones de unidades de cuenta",
      periodo: "2024-M12",
    }));
    expect(descripcionFicha({ ...BASE, datos }).length).toBeLessThanOrEqual(DESCRIPCION_MAX);
  });

  it("sin datos cae a una frase genérica", () => {
    const d = descripcionFicha({ ...BASE, datos: [], fuente: null });
    expect(d).toContain("Ficha de España en Histopos");
    expect(d.length).toBeLessThanOrEqual(DESCRIPCION_MAX);
  });

  it("acotar no toca lo que ya cabe y corta en palabra con elipsis", () => {
    expect(acotar("corto", 10)).toBe("corto");
    const c = acotar("una frase que no cabe en el espacio disponible", 20);
    expect(c.length).toBeLessThanOrEqual(20);
    expect(c.endsWith("…")).toBe(true);
  });

  it("formatearValor agrupa miles y pone la unidad", () => {
    expect(formatearValor(48619695, "personas")).toBe("48.619.695 personas");
    expect(formatearValor(3.14159, "%")).toBe("3,14 %");
    expect(formatearValor(10, "")).toBe("10");
  });
});

describe("metadatosFicha", () => {
  it("con sitio y política: index, canonical absoluto sin query y og:url", () => {
    const m = metadatosFicha(BASE);
    expect(m.robots).toEqual({ index: true, follow: true });
    expect(m.alternates?.canonical).toBe(`${SITIO}/explorador/entidad:iso_3166_1_alpha3:ESP`);
    expect(m.openGraph).toMatchObject({ type: "website", url: `${SITIO}/explorador/entidad:iso_3166_1_alpha3:ESP`, locale: "es_ES" });
    expect(m.twitter).toMatchObject({ card: "summary_large_image" });
    expect(String(m.metadataBase)).toBe(`${SITIO}/`);
  });

  it("sin SITE_URL: noindex y ni canonical ni og:url", () => {
    const m = metadatosFicha({ ...BASE, sitio: null });
    expect(m.robots).toEqual({ index: false, follow: true });
    expect(m.alternates).toBeUndefined();
    expect(m.openGraph).not.toHaveProperty("url");
    expect(m.metadataBase).toBeUndefined();
  });

  it("una entidad fuera de la política es noindex aunque haya sitio", () => {
    const m = metadatosFicha({ ...BASE, indexable: false });
    expect(m.robots).toEqual({ index: false, follow: true });
  });

  it("sin código canónico no hay canonical ni index", () => {
    const m = metadatosFicha({ ...BASE, urnCanonico: null });
    expect(m.robots).toEqual({ index: false, follow: true });
    expect(m.alternates).toBeUndefined();
  });

  it("un idioma aún no abierto no se indexa, aunque la ficha sí se pueda", () => {
    const m = metadatosFicha({ ...BASE, locale: "en", locales: ["es"] });
    expect(m.robots).toEqual({ index: false, follow: true });
    // Y sin imagen que anunciar: la ficha en ese idioma no entra en la política.
    expect(m.twitter).toMatchObject({ card: "summary" });
  });

  it("hreflang solo con más de un idioma", () => {
    expect(metadatosFicha({ ...BASE, locales: ["es"] }).alternates?.languages).toBeUndefined();
    expect(metadatosFicha(BASE).alternates?.languages).toEqual({
      es: `${SITIO}/explorador/entidad:iso_3166_1_alpha3:ESP`,
      en: `${SITIO}/en/explorador/entidad:iso_3166_1_alpha3:ESP`,
      "x-default": `${SITIO}/explorador/entidad:iso_3166_1_alpha3:ESP`,
    });
  });
});

describe("imagen OpenGraph y tarjeta de Twitter", () => {
  const IMG = `${SITIO}/explorador/entidad:iso_3166_1_alpha3:ESP/og.png`;

  it("indexable y con sitio: og:image absoluta de 1200×630 y summary_large_image", () => {
    const m = metadatosFicha(BASE);
    expect(m.openGraph).toMatchObject({ images: [{ url: IMG, width: 1200, height: 630, alt: "Ficha de España en Histopos" }] });
    expect(m.twitter).toMatchObject({ card: "summary_large_image", images: [IMG] });
  });

  it("sin SITE_URL no hay imagen y la tarjeta es summary", () => {
    const m = metadatosFicha({ ...BASE, sitio: null });
    expect(m.openGraph).not.toHaveProperty("images");
    expect(m.twitter).toMatchObject({ card: "summary" });
    expect(m.twitter).not.toHaveProperty("images");
  });

  it("fuera de la política no hay imagen (la ruta daría 404)", () => {
    const m = metadatosFicha({ ...BASE, indexable: false });
    expect(m.openGraph).not.toHaveProperty("images");
    expect(m.twitter).toMatchObject({ card: "summary" });
  });

  it("sin urn canónico no hay imagen", () => {
    const m = metadatosFicha({ ...BASE, urnCanonico: null });
    expect(m.openGraph).not.toHaveProperty("images");
    expect(m.twitter).toMatchObject({ card: "summary" });
  });
});
