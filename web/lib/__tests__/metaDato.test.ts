// El registro de metadatos del dato (`lib/core/metaDato.ts`): registro, aviso a quien pinta,
// validación del bloque que llega de la red y lectores. `vitest.setup.ts` registra el fixture
// de la BD del PC antes de cada fichero; aquí se vuelve a dejar tal cual al acabar cada test.

import { afterEach, describe, expect, it, vi } from "vitest";
import { act, renderHook } from "@testing-library/react";
import fixture from "./fixtures/metaDato.json";
import {
  META_VACIO,
  aIndicadorAgg,
  adoptarMetaGlobal,
  aliasRegistrado,
  destacadasRegistradas,
  expresionDefectoRegistrada,
  magnitudIndicador,
  metaDatoActual,
  metaDatoDe,
  metaDatoRegistrado,
  metaIndicador,
  metaValorEje,
  ordenDestacado,
  esAlias,
  registrarMetaDato,
  resolverAlias,
  reglaIndicador,
  reglasEnBd,
  reglasPorExpresion,
  suscribirMetaDato,
  vaciarMetaDato,
  versionMetaDato,
  type MetaDato,
} from "@/lib/core/metaDato";
import { useVersionMetaDato } from "@/lib/hooks/useMetaDato";

const FIXTURE = metaDatoDe(fixture) as MetaDato;

/** Un bloque como el de una BD en la 163: reglas en los tres niveles y destacadas. */
const MIGRADA = {
  reglasEnBd: true,
  indicadores: {
    poblacion: { magnitud: "extensiva", regla: { agregacion: "suma" }, ordenDestacado: 1 },
    exportaciones: {
      magnitud: "intensiva",
      regla: { agregacion: "media_ponderada", pesoIndicador: "pib", pesoHereda: ["frecuencia"] },
    },
    deuda_pde_pib: {
      magnitud: "intensiva",
      regla: { agregacion: "media_ponderada", pesoIndicador: "pib", pesoDimensiones: { moneda: "EUR" } },
    },
  },
  ejes: [
    { eje: "normalizacion", valor: "per_capita", ordenEje: 1, magnitud: "intensiva",
      regla: { agregacion: "media_ponderada", pesoIndicador: "poblacion" } },
    { eje: "moneda", valor: "LCU", ordenEje: 5, regla: { agregacion: "no_agregable" } },
  ],
  expresiones: [
    { indicador: "esperanza_vida", cuando: { sexo: "hombres" }, orden: 2,
      regla: { agregacion: "media_ponderada", pesoIndicador: "poblacion", pesoDimensiones: { sexo: "hombres" } } },
    { indicador: "esperanza_vida", cuando: { sexo: "mujeres" }, orden: 1,
      regla: { agregacion: "media_ponderada", pesoIndicador: "poblacion", pesoDimensiones: { sexo: "mujeres" } } },
  ],
  alias: { pib_ppp: { codigo: "pib", dimensiones: { conversion: "ppa" } } },
  destacadas: [
    { id: "rnb_pc", indicador: "rnb", dimensiones: { normalizacion: "per_capita" }, rotulo: "RNB per cápita", ayuda: "", orden: 1 },
  ],
};

afterEach(() => {
  registrarMetaDato(FIXTURE);
  delete (globalThis as { __DATAMAPS_META__?: unknown }).__DATAMAPS_META__;
});

describe("el fixture de la BD del PC (migración 163)", () => {
  it("está registrado para toda la suite, con las reglas y las destacadas de la BD", () => {
    expect(metaDatoRegistrado()).toBe(true);
    expect(metaDatoActual()).toEqual(FIXTURE);
    expect(reglasEnBd()).toBe(true);
    expect(destacadasRegistradas()?.length).toBeGreaterThan(0);
  });

  it("su validación no tira nada: el fichero ya es un bloque bien formado", () => {
    expect(FIXTURE).toEqual(fixture);
  });

  // Que el fixture es la BD lo comprueba `metaDatoBd.test.ts` (opt-in, con BD). Desde la fase 1
  // (A6) no hay copias en código con las que compararlo: alias, expresiones por defecto y reglas
  // solo existen en la BD.
  it("trae los 19 alias, las expresiones por defecto y una regla para cada indicador", () => {
    expect(Object.keys(FIXTURE.alias)).toHaveLength(19);
    expect(Object.values(FIXTURE.indicadores).filter((m) => m.expresionDefecto).length).toBeGreaterThan(0);
    for (const [codigo, m] of Object.entries(FIXTURE.indicadores)) expect(m.regla, codigo).toBeDefined();
  });
});

describe("registro", () => {
  it("avisa a los suscritos y sube la versión; el mismo bloque otra vez no cuenta", () => {
    const oyente = vi.fn();
    const quitar = suscribirMetaDato(oyente);
    const v0 = versionMetaDato();
    registrarMetaDato(metaDatoDe(MIGRADA)!);
    expect(oyente).toHaveBeenCalledTimes(1);
    expect(versionMetaDato()).toBe(v0 + 1);
    registrarMetaDato(metaDatoDe(MIGRADA)!);
    expect(oyente).toHaveBeenCalledTimes(1);
    quitar();
    registrarMetaDato(FIXTURE);
    expect(oyente).toHaveBeenCalledTimes(1);
  });

  it("vacío, todos los lectores dicen «sin dato»", () => {
    vaciarMetaDato();
    expect(metaDatoRegistrado()).toBe(false);
    expect(metaDatoActual()).toBe(META_VACIO);
    expect(reglasEnBd()).toBe(false);
    expect(aliasRegistrado("pib_ppp")).toBeUndefined();
    expect(expresionDefectoRegistrada("pib")).toBeUndefined();
    expect(ordenDestacado("poblacion")).toBeNull();
    expect(destacadasRegistradas()).toBeNull();
  });

  it("useVersionMetaDato repinta cuando llega un bloque", () => {
    const { result, unmount } = renderHook(() => useVersionMetaDato());
    const antes = result.current;
    act(() => registrarMetaDato(metaDatoDe(MIGRADA)!));
    expect(result.current).toBe(antes + 1);
    unmount();
  });
});

describe("lectores con un bloque migrado", () => {
  it("regla y magnitud por indicador, por valor de eje y por expresión", () => {
    registrarMetaDato(metaDatoDe(MIGRADA)!);
    expect(reglasEnBd()).toBe(true);
    expect(reglaIndicador("poblacion")).toEqual({ agregacion: "suma" });
    expect(magnitudIndicador("exportaciones")).toBe("intensiva");
    expect(reglaIndicador("desconocido")).toBeUndefined();
    expect(metaValorEje("moneda", "LCU")?.regla).toEqual({ agregacion: "no_agregable" });
    expect(metaValorEje("moneda", "USD")).toBeUndefined();
    // Por `orden`, no por el orden en que llegan.
    expect(reglasPorExpresion("esperanza_vida").map((r) => r.cuando)).toEqual([{ sexo: "mujeres" }, { sexo: "hombres" }]);
    expect(reglasPorExpresion("poblacion")).toEqual([]);
    expect(ordenDestacado("poblacion")).toBe(1);
    expect(ordenDestacado("exportaciones")).toBeNull();
    expect(destacadasRegistradas()?.map((d) => d.id)).toEqual(["rnb_pc"]);
  });

  it("un código que coincide con lo que hereda un objeto no es un indicador ni un alias", () => {
    registrarMetaDato(metaDatoDe(MIGRADA)!);
    expect(metaIndicador("constructor")).toBeUndefined();
    expect(aliasRegistrado("toString")).toBeUndefined();
    expect(esAlias("toString")).toBe(false);
    expect(resolverAlias("toString")).toEqual({ codigo: "toString", dimensiones: null });
  });

  it("resolverAlias traduce un código retirado sin pisar una expresión explícita", () => {
    registrarMetaDato(metaDatoDe(MIGRADA)!);
    expect(esAlias("pib_ppp")).toBe(true);
    expect(resolverAlias("pib_ppp")).toEqual({ codigo: "pib", dimensiones: { conversion: "ppa" } });
    expect(resolverAlias("pib_ppp", {})).toEqual({ codigo: "pib", dimensiones: { conversion: "ppa" } });
    expect(resolverAlias("pib_ppp", { moneda: "EUR" })).toEqual({ codigo: "pib", dimensiones: { moneda: "EUR" } });
    expect(resolverAlias("poblacion", { normalizacion: "total" })).toEqual({
      codigo: "poblacion", dimensiones: { normalizacion: "total" },
    });
  });
});

describe("metaDatoDe: el bloque que llega de la red", () => {
  it("no es un bloque si no es un objeto con `indicadores`", () => {
    expect(metaDatoDe(null)).toBeNull();
    expect(metaDatoDe("x")).toBeNull();
    expect(metaDatoDe([])).toBeNull();
    expect(metaDatoDe({ alias: {} })).toBeNull();
  });

  it("descarta pieza a pieza lo mal formado, sin tumbar el resto", () => {
    const m = metaDatoDe({
      reglasEnBd: "sí",
      indicadores: {
        bueno: { regla: { agregacion: "suma" } },
        // Una media ponderada sin peso no es una regla: no se adivina (y nunca se suma).
        sin_peso: { regla: { agregacion: "media_ponderada" } },
        modo_raro: { regla: { agregacion: "max" }, magnitud: "rara" },
        vacio: {},
      },
      ejes: [{ eje: "normalizacion", valor: "total" }, { eje: "moneda", valor: "LCU", regla: { agregacion: "no_agregable" } }],
      expresiones: [
        { indicador: "x", cuando: {}, regla: { agregacion: "no_agregable" } },
        { indicador: "x", cuando: { a: 1 }, regla: { agregacion: "no_agregable" } },
        { indicador: "x", cuando: { a: "b" }, regla: { agregacion: "no_agregable" } },
      ],
      alias: { viejo: { codigo: "vivo", dimensiones: { a: "b" } }, roto: { codigo: "vivo" } },
    })!;
    expect(m.reglasEnBd).toBe(false);
    expect(Object.keys(m.indicadores)).toEqual(["bueno"]);
    expect(m.ejes.map((e) => e.valor)).toEqual(["LCU"]);
    expect(m.expresiones.map((e) => e.cuando)).toEqual([{ a: "b" }]);
    expect(Object.keys(m.alias)).toEqual(["viejo"]);
    // Sin la lista, la BD no tiene la tabla: `null`, no `[]`.
    expect(m.destacadas).toBeNull();
  });

  it("acepta los nombres de columna de la BD en una regla y no hace viajar lo vacío", () => {
    const m = metaDatoDe({
      indicadores: {
        x: { regla: { agregacion: "media_ponderada", peso_indicador: "pib", peso_dimensiones: {}, peso_hereda: [] } },
      },
    })!;
    expect(m.indicadores.x.regla).toEqual({ agregacion: "media_ponderada", pesoIndicador: "pib" });
  });
});

describe("aIndicadorAgg: la regla en la forma de los llamantes", () => {
  it("suma y no agregable", () => {
    expect(aIndicadorAgg({ agregacion: "suma" })).toEqual({ modo: "suma" });
    expect(aIndicadorAgg({ agregacion: "no_agregable" })).toEqual({ modo: "no_agregable" });
  });

  it("sin expresión del peso no hay `pesoDim`", () => {
    expect(aIndicadorAgg({ agregacion: "media_ponderada", pesoIndicador: "poblacion" }, { sexo: "mujeres" }))
      .toStrictEqual({ modo: "media_ponderada", peso: "poblacion" });
  });

  it("los ejes de `pesoHereda` presentes en la expresión pedida pasan a la del peso", () => {
    const regla = {
      agregacion: "media_ponderada" as const,
      pesoIndicador: "pib",
      pesoDimensiones: { normalizacion: "total" },
      pesoHereda: ["frecuencia"],
    };
    expect(aIndicadorAgg(regla, { normalizacion: "pct_del_pib", frecuencia: "trimestral" })).toEqual({
      modo: "media_ponderada", peso: "pib", pesoDim: { normalizacion: "total", frecuencia: "trimestral" },
    });
    expect(aIndicadorAgg(regla, { normalizacion: "pct_del_pib" })).toEqual({
      modo: "media_ponderada", peso: "pib", pesoDim: { normalizacion: "total" },
    });
  });

  it("una media ponderada sin peso nunca suma", () => {
    expect(aIndicadorAgg({ agregacion: "media_ponderada" })).toEqual({ modo: "no_agregable" });
  });
});

describe("arranque en el navegador", () => {
  it("adopta el bloque que dejó el script de arranque", () => {
    vaciarMetaDato();
    globalThis.__DATAMAPS_META__ = MIGRADA;
    expect(adoptarMetaGlobal()).toBe(true);
    expect(reglasEnBd()).toBe(true);
  });

  it("si el script falló, el registro sigue como estaba", () => {
    vaciarMetaDato();
    globalThis.__DATAMAPS_META__ = undefined;
    expect(adoptarMetaGlobal()).toBe(false);
    globalThis.__DATAMAPS_META__ = "/* nada */";
    expect(adoptarMetaGlobal()).toBe(false);
    expect(metaDatoRegistrado()).toBe(false);
  });

  it("lo adopta al cargarse el módulo, antes que nadie lo lea", async () => {
    globalThis.__DATAMAPS_META__ = MIGRADA;
    vi.resetModules();
    const fresco = await import("@/lib/core/metaDato");
    expect(fresco.metaDatoRegistrado()).toBe(true);
    expect(fresco.reglaIndicador("poblacion")).toEqual({ agregacion: "suma" });
  });
});
