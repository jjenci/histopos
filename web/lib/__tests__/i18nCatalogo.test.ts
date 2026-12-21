// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  catalogoRegistrado,
  etiquetaCatalogo,
  etiquetaMetadato,
  etiquetaUnidad,
  nombrePais,
  registrarCatalogo,
  suscribirCatalogo,
  vaciarCatalogos,
  versionCatalogo,
} from "@/lib/i18n/catalogo";
import { etiquetaExpresion, etiquetaIndicador } from "@/lib/core/etiquetaIndicador";
import { fragmentoValor, nombreEje, nombreValor, rotuloExpresionEn } from "@/lib/core/rotuloExpresion";

const CATALOGO = {
  indicador: { nombre: { pib: "GDP" } },
  unidad: { etiqueta: { "% del PIB": "% of GDP" } },
  metadato: { etiqueta: { "De 20 a 24 años": "Ages 20 to 24" } },
  iso_3166_1_alpha3: { nombre: { ESP: "Spain" } },
};

describe("etiquetaCatalogo", () => {
  beforeEach(() => vaciarCatalogos());

  it("en español devuelve el valor de la consulta, sin mirar el catálogo", () => {
    registrarCatalogo("en", CATALOGO);
    expect(etiquetaCatalogo("indicador", "pib", "nombre", "PIB")).toBe("PIB");
    expect(etiquetaCatalogo("indicador", "pib", "nombre", "PIB", "es")).toBe("PIB");
  });

  it("en inglés traduce por ámbito, clave y campo", () => {
    registrarCatalogo("en", CATALOGO);
    expect(etiquetaCatalogo("indicador", "pib", "nombre", "PIB", "en")).toBe("GDP");
    expect(etiquetaUnidad("% del PIB", "en")).toBe("% of GDP");
    expect(etiquetaMetadato("De 20 a 24 años", "en")).toBe("Ages 20 to 24");
    expect(nombrePais("ESP", "España", "en")).toBe("Spain");
  });

  it("sin catálogo o sin traducción cae al español, sin lanzar", () => {
    expect(etiquetaCatalogo("indicador", "pib", "nombre", "PIB", "en")).toBe("PIB");
    registrarCatalogo("en", CATALOGO);
    expect(etiquetaCatalogo("indicador", "nuevo", "nombre", "Nuevo", "en")).toBe("Nuevo");
    expect(etiquetaCatalogo("indicador", "pib", "descripcion", "Producto", "en")).toBe("Producto");
    expect(etiquetaCatalogo("dataset", "x", "nombre", "X", "en")).toBe("X");
    expect(etiquetaCatalogo("indicador", null, "nombre", "PIB", "en")).toBe("PIB");
    expect(nombrePais(undefined, "España", "en")).toBe("España");
  });

  it("avisa cuando llega el catálogo, para repintar", () => {
    const oyente = vi.fn();
    const quitar = suscribirCatalogo(oyente);
    const antes = versionCatalogo();
    expect(catalogoRegistrado("en")).toBe(false);
    registrarCatalogo("en", CATALOGO);
    expect(oyente).toHaveBeenCalledTimes(1);
    expect(versionCatalogo()).toBe(antes + 1);
    expect(catalogoRegistrado("en")).toBe(true);
    quitar();
    registrarCatalogo("en", CATALOGO);
    expect(oyente).toHaveBeenCalledTimes(1);
  });
});

describe("el núcleo compone con el catálogo", () => {
  const CATALOGO_EXPR = {
    indicador: { nombre: { paro_x: "Unemployment" } },
    dimension: { orden: { sexo: "6", normalizacion: "1" }, nombre: { sexo: "Sex" }, ausencia_abrev: { sexo: "both sexes" } },
    dimension_valor: {
      abrev: { "sexo/mujeres": "women", "normalizacion/per_capita": "per capita" },
      nombre: { "sexo/mujeres": "Women" },
    },
  };
  const VOCAB = [
    {
      clave: "sexo",
      nombre: "Sexo",
      ausencia: "ambos sexos",
      orden: 6,
      valores: [{ valor: "mujeres", nombre: "Mujeres", abrev: "mujeres", orden: 1 }],
    },
  ];
  const IND = {
    codigo: "paro_x",
    nombre: "Paro",
    expresiones: <{ dimensiones: Record<string, string>; label: string }[]>[
      { dimensiones: {}, label: "Ambos sexos" },
      { dimensiones: { sexo: "mujeres" }, label: "Mujeres" },
      { dimensiones: { normalizacion: "per_capita", sexo: "mujeres" }, label: "Per cápita · mujeres" },
    ],
  };
  beforeEach(() => vaciarCatalogos());

  it("en español, exactamente lo de la consulta", () => {
    registrarCatalogo("en", CATALOGO_EXPR);
    expect(etiquetaIndicador(IND, { sexo: "mujeres" })).toBe("Paro · Mujeres");
    expect(fragmentoValor("sexo", "mujeres", VOCAB)).toBe("mujeres");
    expect(nombreEje("sexo", VOCAB)).toBe("Sexo");
  });

  it("en inglés, nombre y expresión recompuestos en el orden de los ejes", () => {
    registrarCatalogo("en", CATALOGO_EXPR);
    expect(etiquetaIndicador(IND, { sexo: "mujeres" }, "en")).toBe("Unemployment · Women");
    expect(etiquetaIndicador(IND, { sexo: "mujeres", normalizacion: "per_capita" }, "en")).toBe("Unemployment · Per capita · women");
    expect(etiquetaExpresion("paro_x", IND.expresiones[1], "en")).toBe("Women");
    expect(fragmentoValor("sexo", "mujeres", VOCAB, "en")).toBe("women");
    expect(nombreValor("sexo", "mujeres", VOCAB, "en")).toBe("Women");
    expect(nombreEje("sexo", VOCAB, "en")).toBe("Sex");
  });

  it("la ausencia de sexo se nombra solo si el indicador tiene expresiones por sexo", () => {
    registrarCatalogo("en", CATALOGO_EXPR);
    const lista = IND.expresiones.map((e) => e.dimensiones);
    expect(rotuloExpresionEn({}, lista, "Ambos sexos", "en")).toBe("Both sexes");
    expect(rotuloExpresionEn({}, [{}], "", "en")).toBe("");
  });

  it("si falta una pieza o aún no hay catálogo, el rótulo español entero", () => {
    expect(rotuloExpresionEn({ sexo: "mujeres" }, [], "Mujeres", "en")).toBe("Mujeres");
    registrarCatalogo("en", CATALOGO_EXPR);
    expect(rotuloExpresionEn({ sexo: "otro" }, [], "Otro", "en")).toBe("Otro");
    expect(rotuloExpresionEn({ sexo: "mujeres" }, [], "Mujeres", "es")).toBe("Mujeres");
  });
});
