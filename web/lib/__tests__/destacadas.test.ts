// Las expresiones destacadas (`lib/core/destacadas.ts`): los atajos del selector, que salen del
// catálogo de la BD (`indicadores.expresion_destacada`, migración 163) para cualquier indicador.
// Sustituye a `presetsIndicador.test.ts`: los atajos dejaron de ser una lista en código.
//
// `vitest.setup.ts` registra el fixture de la BD del PC (en la 163) antes de cada fichero; los
// tests con metadatos sintéticos lo vuelven a dejar al acabar.

import { afterEach, describe, expect, it } from "vitest";
import fixture from "./fixtures/metaDato.json";
import {
  destacadaDe,
  destacadaPorId,
  destacadasDe,
  indicadoresPorOrdenDestacado,
} from "@/lib/core/destacadas";
import {
  aliasRegistrado,
  metaDatoDe,
  registrarMetaDato,
  vaciarMetaDato,
  type ExpresionDestacada,
  type MetaDato,
} from "@/lib/core/metaDato";
import { indicadorAgg } from "@/lib/core/indicadores";
import { changeKind } from "@/lib/core/metrics";
import { registrarCatalogo, vaciarCatalogos } from "@/lib/i18n/catalogo";

const FIXTURE = metaDatoDe(fixture) as MetaDato;

afterEach(() => {
  registrarMetaDato(FIXTURE);
  vaciarCatalogos();
});

/** Un bloque sintético: lo del fixture con otras destacadas y otro orden de indicadores. */
function con(destacadas: ExpresionDestacada[] | null, ordenes: Record<string, number> = {}): MetaDato {
  const indicadores = Object.fromEntries(
    Object.entries(ordenes).map(([codigo, ordenDestacado]) => [codigo, { ordenDestacado }]),
  );
  return { ...FIXTURE, indicadores, destacadas };
}

const d = (id: string, indicador: string, dimensiones: Record<string, string>, orden: number, rotulo = id) => ({
  id,
  indicador,
  dimensiones,
  rotulo,
  ayuda: `ayuda de ${id}`,
  orden,
});

describe("con el catálogo de la BD (fixture en la 163)", () => {
  // «Hecho cuando» de la fase 1: el PIB deja de ser el único con atajos.
  it("más de un indicador tiene destacadas, y `rnb` las tiene", () => {
    const conAtajos = new Set(FIXTURE.destacadas?.map((x) => x.indicador));
    expect(conAtajos.size).toBeGreaterThan(1);
    expect(destacadasDe("rnb").length).toBeGreaterThan(0);
    expect(destacadasDe("rnb").every((x) => x.indicador === "rnb")).toBe(true);
  });

  it("cada indicador las da por `orden`", () => {
    for (const codigo of new Set(FIXTURE.destacadas?.map((x) => x.indicador))) {
      const ordenes = destacadasDe(codigo).map((x) => x.orden);
      expect(ordenes).toEqual([...ordenes].sort((a, b) => a - b));
    }
  });

  // Los nueve atajos que eran código hasta la fase 1 (`presetsIndicador.ts`, borrado en A6)
  // conservan su `id`: el Inspector y las vistas por defecto los nombran por él.
  it("los atajos de siempre conservan su id, su indicador y su orden", () => {
    const deSiempre = {
      pib: ["pib", "pib_ppa", "pib_pc", "pib_ppa_pc"],
      poblacion: ["poblacion", "densidad", "poblacion_0_14", "poblacion_65_mas", "poblacion_urbana"],
    };
    for (const [indicador, ids] of Object.entries(deSiempre)) {
      expect(destacadasDe(indicador).map((x) => x.id)).toEqual(ids);
      for (const id of ids) expect(destacadaPorId(id)?.rotulo, id).toBeTruthy();
    }
  });

  it("cada atajo que sustituye a un código viejo lleva a la misma expresión que su alias", () => {
    // Si alguien cambia una expresión en un sitio y no en el otro, un enlace viejo y su atajo
    // dejarían de llevar al mismo dato.
    const porAlias = {
      pib_ppp: "pib_ppa",
      pib_per_capita: "pib_pc",
      pib_ppp_per_capita: "pib_ppa_pc",
      densidad: "densidad",
      poblacion_0_14_pct: "poblacion_0_14",
      poblacion_65_mas_pct: "poblacion_65_mas",
      poblacion_urbana_pct: "poblacion_urbana",
    } as const;
    for (const [viejo, id] of Object.entries(porAlias)) {
      const x = destacadaPorId(id)!;
      expect(aliasRegistrado(viejo)).toEqual({ codigo: x.indicador, dimensiones: x.dimensiones });
    }
  });

  it("los totales se suman y los per cápita se promedian por población", () => {
    for (const x of destacadasDe("pib")) {
      const agg = indicadorAgg(x.indicador, x.dimensiones);
      if (x.dimensiones.normalizacion === "total") expect(agg).toEqual({ modo: "suma" });
      else expect(agg).toEqual({ modo: "media_ponderada", peso: "poblacion" });
    }
    expect(indicadorAgg("poblacion", destacadaPorId("densidad")!.dimensiones)).toEqual({
      modo: "media_ponderada",
      peso: "superficie",
    });
  });

  it("reconoce la expresión activa y no confunde una parcial con un atajo", () => {
    const ppa = destacadaPorId("pib_ppa")!;
    expect(destacadaDe("pib", ppa.dimensiones)?.id).toBe("pib_ppa");
    expect(destacadaDe("pib", { normalizacion: "total" })).toBeNull();
    expect(destacadaDe("pib", null)).toBeNull();
    expect(destacadasDe("gini")).toEqual([]);
    expect(destacadaPorId("no_existe")).toBeNull();
  });

  it("los ejes que varían en los atajos del PIB son moneda, normalización, precios y conversión (2×2)", () => {
    const pib = destacadasDe("pib");
    expect(pib).toHaveLength(4);
    const ejes = new Set(pib.flatMap((x) => Object.keys(x.dimensiones)));
    expect([...ejes].sort()).toEqual(["conversion", "moneda", "normalizacion", "precios"]);
    // Normalización y conversión: 2 x 2 = los cuatro.
    expect(new Set(pib.map((x) => x.dimensiones.normalizacion))).toEqual(new Set(["total", "per_capita"]));
    expect(new Set(pib.map((x) => x.dimensiones.conversion))).toEqual(new Set(["mercado", "ppa"]));
    expect(new Set(pib.map((x) => `${x.dimensiones.normalizacion}|${x.dimensiones.conversion}`)).size).toBe(4);
  });

  it("las expresiones vienen en el orden de los ejes, el de la URL", () => {
    expect(Object.keys(destacadaPorId("pib_pc")!.dimensiones)).toEqual([
      "normalizacion",
      "conversion",
      "precios",
      "moneda",
    ]);
  });

  it("los indicadores preferidos salen de `orden_destacado`", () => {
    expect(indicadoresPorOrdenDestacado()).toEqual(["poblacion", "pib", "ipc"]);
  });
});

describe("con metadatos sintéticos: cualquier indicador, sin tocar la app", () => {
  const X = [
    d("x_b", "x", { normalizacion: "per_capita", moneda: "USD" }, 2, "X per cápita"),
    d("x_a", "x", { normalizacion: "total" }, 1, "X"),
    d("y_a", "y", { sexo: "mujeres" }, 1),
  ];

  it("agrupa por indicador, ordena por `orden` y busca por id", () => {
    registrarMetaDato(con(X));
    expect(destacadasDe("x").map((x) => x.id)).toEqual(["x_a", "x_b"]);
    expect(destacadasDe("y").map((x) => x.id)).toEqual(["y_a"]);
    expect(destacadaPorId("x_b")?.rotulo).toBe("X per cápita");
    // Las de la BD de verdad ya no están: manda lo registrado.
    expect(destacadasDe("pib")).toEqual([]);
  });

  it("casa la expresión exacta con los ejes en cualquier orden", () => {
    registrarMetaDato(con(X));
    expect(destacadaDe("x", { moneda: "USD", normalizacion: "per_capita" })?.id).toBe("x_b");
    expect(destacadaDe("x", { normalizacion: "per_capita" })).toBeNull();
    expect(destacadaDe("y", { normalizacion: "per_capita", moneda: "USD" })).toBeNull();
  });

  it("un bloque nuevo sustituye al anterior (sin quedarse con lo indexado)", () => {
    registrarMetaDato(con(X));
    expect(destacadasDe("x")).toHaveLength(2);
    registrarMetaDato(con([d("x_c", "x", { normalizacion: "indice" }, 1)]));
    expect(destacadasDe("x").map((x) => x.id)).toEqual(["x_c"]);
    expect(destacadaPorId("x_a")).toBeNull();
  });

  it("en inglés, rótulo y ayuda salen de `meta.traduccion`; sin traducción, el español", () => {
    registrarMetaDato(con(X));
    registrarCatalogo("en", {
      expresion_destacada: { rotulo: { x_b: "X per capita" }, ayuda: { x_b: "help for x_b" } },
    });
    expect(destacadaPorId("x_b", "en")).toMatchObject({ rotulo: "X per capita", ayuda: "help for x_b" });
    expect(destacadasDe("x", "en").map((x) => x.rotulo)).toEqual(["X", "X per capita"]);
    expect(destacadaDe("x", { normalizacion: "per_capita", moneda: "USD" }, "en")?.rotulo).toBe("X per capita");
    // El español no se toca.
    expect(destacadaPorId("x_b")?.rotulo).toBe("X per cápita");
  });

  it("los preferidos siguen a `orden_destacado`, sea cual sea el indicador", () => {
    registrarMetaDato(con(X, { y: 2, x: 1, z: 3 }));
    expect(indicadoresPorOrdenDestacado()).toEqual(["x", "y", "z"]);
  });

  it("un indicador sin código previo toma el primero de `orden_destacado` (IND-52)", () => {
    registrarMetaDato(con(X, { y: 1, x: 2 }));
    expect(changeKind({ kind: "participacion" }, "indicador")).toEqual({ kind: "indicador", codigo: "y" });
    // Sin orden en el catálogo (BD < 163), ninguno: el selector admite «indicador…».
    registrarMetaDato(con(X));
    expect(changeKind({ kind: "participacion" }, "indicador")).toEqual({ kind: "indicador", codigo: "" });
    // Y antes de que llegue el bloque `meta`, lo mismo.
    vaciarMetaDato();
    expect(changeKind({ kind: "participacion" }, "indicador")).toEqual({ kind: "indicador", codigo: "" });
    // Un código previo se conserva siempre.
    expect(changeKind({ kind: "indicador", codigo: "x" }, "indicador")).toMatchObject({ codigo: "x" });
  });
});

describe("sin destacadas en el catálogo: no hay atajos (sin copia en código)", () => {
  it("sin la tabla (`destacadas: null`, BD anterior a la 163)", () => {
    registrarMetaDato(con(null));
    expect(destacadasDe("pib")).toEqual([]);
    expect(destacadaPorId("pib_pc")).toBeNull();
    expect(destacadaDe("pib", { normalizacion: "total" })).toBeNull();
    expect(indicadoresPorOrdenDestacado()).toEqual([]);
  });

  it("con el registro vacío (antes de que llegue el bloque), lo mismo", () => {
    vaciarMetaDato();
    expect(destacadasDe("pib")).toEqual([]);
    expect(destacadaPorId("densidad")).toBeNull();
  });

  it("una tabla vacía tampoco tiene atajos", () => {
    registrarMetaDato(con([]));
    expect(destacadasDe("pib")).toEqual([]);
  });
});
