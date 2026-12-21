import { describe, it, expect } from "vitest";
import {
  AUSENTE,
  ejesFaceta,
  elegirExpresion,
  expresionActual,
  facetasDe,
  type ContextoFacetas,
} from "@/lib/core/facetasExpresion";
import { destacadasDe } from "@/lib/core/destacadas";
import { claveDimensiones } from "@/lib/core/etiquetaIndicador";
import type { IndicadorDisponible } from "@/lib/types";
import { PIB, POBLACION, VOCABULARIO } from "./_catalogoPibPoblacion";

const ctx = (ind: IndicadorDisponible, nivel: string | null = null): ContextoFacetas => ({
  expresiones: ind.expresiones,
  vocabulario: VOCABULARIO,
  nivel,
  expresionDefecto: ind.expresionDefecto,
});

const PIB_MERCADO = { normalizacion: "total", conversion: "mercado", precios: "corrientes", moneda: "USD" };
const PIB_PPA = { normalizacion: "total", conversion: "ppa", precios: "corrientes", moneda: "int$" };
const PIB_PC = { ...PIB_MERCADO, normalizacion: "per_capita" };
const PIB_EUR = { normalizacion: "total", conversion: "ninguna", precios: "corrientes", moneda: "EUR" };
const PIB_2015 = { normalizacion: "total", conversion: "mercado", precios: "constantes", anyo_base: "2015", moneda: "USD" };
const PIB_INDICE = { normalizacion: "indice", precios: "encadenados", frecuencia: "trimestral" };
const POB_TOTAL = { normalizacion: "total" };

/** Las dimensiones de la expresión que elige el selector, o null. */
const elige = (c: ContextoFacetas, desde: Record<string, string> | null, eje: string, valor: string) =>
  elegirExpresion(c, desde, eje, valor)?.dimensiones ?? null;

describe("core/facetasExpresion — qué ejes se enseñan", () => {
  it("el PIB enseña siete ejes, en el orden del vocabulario", () => {
    expect(ejesFaceta(PIB.expresiones, VOCABULARIO)).toEqual([
      "normalizacion", "conversion", "precios", "anyo_base", "moneda", "frecuencia", "referencia",
    ]);
  });

  it("la población no enseña la conversión: no tiene; sí el método y la referencia", () => {
    expect(ejesFaceta(POBLACION.expresiones, VOCABULARIO)).toEqual([
      "normalizacion", "sexo", "grupo_edad", "zona", "metodo", "referencia",
    ]);
  });

  it("la ausencia cuenta como valor y va primero, con el texto corto del eje", () => {
    const ref = facetasDe(ctx(PIB), null).facetas.find((f) => f.eje === "referencia")!;
    expect(ref.nombre).toBe("Referencia territorial");
    expect(ref.opciones.map((o) => [o.valor, o.etiqueta])).toEqual([
      [AUSENTE, "fronteras actuales"],
      ["epoca", "Fronteras de la época"],
    ]);
    const sexo = facetasDe(ctx(POBLACION), null).facetas.find((f) => f.eje === "sexo")!;
    expect(sexo.opciones.map((o) => o.etiqueta)).toEqual(["ambos sexos", "Mujeres", "Hombres"]);
  });

  it("un indicador con una sola expresión no tiene facetas", () => {
    const una = { ...PIB, expresiones: PIB.expresiones.slice(0, 1) };
    expect(facetasDe(ctx(una), null).facetas).toEqual([]);
  });
});

describe("core/facetasExpresion — cuál se está mirando", () => {
  it("en automática es la de defecto (la primera del catálogo)", () => {
    const e = facetasDe(ctx(PIB), null);
    expect(e.automatica).toBe(true);
    expect(e.actual?.dimensiones).toEqual(PIB_MERCADO);
  });

  // Los atajos son las expresiones destacadas de la BD (el fixture de `vitest.setup.ts`).
  it("los atajos son expresiones exactas del catálogo", () => {
    for (const ind of [PIB, POBLACION]) {
      const atajos = destacadasDe(ind.codigo);
      expect(atajos.length).toBeGreaterThan(0);
      for (const d of atajos) expect(expresionActual(ctx(ind), d.dimensiones)?.dimensiones).toEqual(d.dimensiones);
    }
  });

  it("unas dimensiones parciales casan como en el servidor: el defecto rellena el resto", () => {
    expect(expresionActual(ctx(PIB), { normalizacion: "per_capita" })?.dimensiones).toEqual(PIB_PC);
  });

  it("unas dimensiones que no existen se marcan huérfanas y se enseñan tal cual", () => {
    const e = facetasDe(ctx(PIB), { normalizacion: "total", moneda: "JPY" });
    expect(e.huerfana).toBe(true);
    expect(e.actual).toBeNull();
    const moneda = e.facetas.find((f) => f.eje === "moneda")!;
    expect(moneda.opciones.find((o) => o.activa)?.etiqueta).toBe("JPY (no está en el catálogo)");
  });
});

describe("core/facetasExpresion — elegir salta a la expresión existente más cercana", () => {
  it("de PPA a «sin convertir» cae en euros y no en moneda local", () => {
    expect(elige(ctx(PIB), PIB_PPA, "conversion", "ninguna")).toEqual(PIB_EUR);
    expect(elige(ctx(PIB, "pais"), PIB_PPA, "conversion", "ninguna")).toEqual(PIB_EUR);
  });

  it("el nivel desempata: per cápita sin convertir es moneda local en país y euros en CCAA", () => {
    expect(elige(ctx(PIB, "pais"), PIB_PC, "conversion", "ninguna")?.moneda).toBe("LCU");
    expect(elige(ctx(PIB, "ccaa"), PIB_PC, "conversion", "ninguna")?.moneda).toBe("EUR");
  });

  it("base 2021 desde precios corrientes pasa a constantes en PPA (no existe a mercado)", () => {
    expect(elige(ctx(PIB), PIB_MERCADO, "anyo_base", "2021")).toEqual({
      normalizacion: "total", conversion: "ppa", precios: "constantes", anyo_base: "2021", moneda: "int$",
    });
  });

  it("base 2011 desde PPA no arrastra «fronteras de la época»", () => {
    expect(elige(ctx(PIB), PIB_PPA, "anyo_base", "2011")).toEqual({
      normalizacion: "total", conversion: "ppa", precios: "constantes", anyo_base: "2011", moneda: "int$",
    });
  });

  it("la estimación histórica desde la población oficial no arrastra la época; la época sí arrastra el método", () => {
    expect(elige(ctx(POBLACION), POB_TOTAL, "metodo", "estimacion_historica"))
      .toEqual({ normalizacion: "total", metodo: "estimacion_historica" });
    expect(elige(ctx(POBLACION), POB_TOTAL, "referencia", "epoca"))
      .toEqual({ normalizacion: "total", metodo: "estimacion_historica", referencia: "epoca" });
  });

  it("quitar el año base vuelve a precios corrientes", () => {
    expect(elige(ctx(PIB), PIB_2015, "anyo_base", AUSENTE)).toEqual(PIB_MERCADO);
  });

  it("trimestral desde el PIB cae en euros trimestrales, no en el índice; y de vuelta, en el PIB", () => {
    expect(elige(ctx(PIB), PIB_MERCADO, "frecuencia", "trimestral")).toEqual({ ...PIB_EUR, frecuencia: "trimestral" });
    expect(elige(ctx(PIB), PIB_INDICE, "frecuencia", AUSENTE)).toEqual(PIB_MERCADO);
  });

  it("nunca compone una combinación que no existe", () => {
    const claves = new Set(PIB.expresiones.map((e) => claveDimensiones(e.dimensiones)));
    for (const desde of PIB.expresiones) {
      for (const f of facetasDe(ctx(PIB), desde.dimensiones).facetas) {
        for (const o of f.opciones) {
          const x = elige(ctx(PIB), desde.dimensiones, f.eje, o.valor);
          expect(x && claves.has(claveDimensiones(x))).toBe(true);
        }
      }
    }
  });
});

describe("core/facetasExpresion — cobertura del nivel activo", () => {
  it("en CCAA solo queda lo que Eurostat publica, y lo demás dice por qué", () => {
    const e = facetasDe(ctx(PIB, "ccaa"), PIB_EUR);
    const deshabilitadas = (eje: string) =>
      e.facetas.find((f) => f.eje === eje)!.opciones.filter((o) => o.motivo).map((o) => o.valor);
    expect(deshabilitadas("normalizacion")).toEqual(["indice"]);
    expect(deshabilitadas("conversion")).toEqual([AUSENTE, "mercado", "ppa"]);
    expect(deshabilitadas("precios")).toEqual(["constantes", "encadenados"]);
    expect(deshabilitadas("moneda")).toEqual([AUSENTE, "USD", "int$", "LCU"]);
    expect(deshabilitadas("frecuencia")).toEqual(["trimestral"]);
    expect(deshabilitadas("referencia")).toEqual(["epoca"]);
    const mercado = e.facetas.find((f) => f.eje === "conversion")!.opciones.find((o) => o.valor === "mercado")!;
    expect(mercado.motivo).toBe("no se publica a nivel «ccaa»");
  });

  it("la opción activa nunca se deshabilita", () => {
    const e = facetasDe(ctx(PIB, "ccaa"), PIB_MERCADO);
    for (const f of e.facetas) for (const o of f.opciones) if (o.activa) expect(o.motivo).toBeUndefined();
  });

  it("si nada publica en el nivel no se deshabilita nada", () => {
    const e = facetasDe(ctx(PIB, "municipio"), null);
    expect(e.facetas.flatMap((f) => f.opciones).some((o) => o.motivo)).toBe(false);
  });
});

/** Distancia en clics de facetas desde el atajo más cercano a cada expresión. */
function distancias(ind: IndicadorDisponible, atajos: readonly { dimensiones: Record<string, string> }[]) {
  const c = ctx(ind);
  const dist = new Map<string, number>();
  const cola = atajos.map((a) => a.dimensiones);
  for (const a of cola) dist.set(claveDimensiones(a), 0);
  while (cola.length) {
    const d = cola.shift()!;
    const n = dist.get(claveDimensiones(d))!;
    for (const f of facetasDe(c, d).facetas) {
      for (const o of f.opciones) {
        const x = elige(c, d, f.eje, o.valor);
        if (x && !dist.has(claveDimensiones(x))) {
          dist.set(claveDimensiones(x), n + 1);
          cola.push(x);
        }
      }
    }
  }
  return ind.expresiones.map((e) => dist.get(claveDimensiones(e.dimensiones)) ?? Infinity);
}

describe("core/facetasExpresion — cualquier expresión está a mano", () => {
  it("toda expresión del PIB está a dos cambios, como mucho, de un atajo", () => {
    expect(Math.max(...distancias(PIB, destacadasDe(PIB.codigo)))).toBeLessThanOrEqual(2);
  });

  it("y toda expresión de la población, igual", () => {
    expect(Math.max(...distancias(POBLACION, destacadasDe(POBLACION.codigo)))).toBeLessThanOrEqual(2);
  });
});

describe("core/facetasExpresion — con una fuente elegida", () => {
  const MADDISON = { normalizacion: "total", metodo: "estimacion_historica" };
  const MADDISON_EPOCA = { ...MADDISON, referencia: "epoca" };
  const clave = (d: Record<string, string>) =>
    POBLACION.expresiones.find((e) => claveDimensiones(e.dimensiones) === claveDimensiones(d))!.clave;
  const conMaddison = (): ContextoFacetas => ({
    ...ctx(POBLACION, "pais"),
    publicadas: new Set([clave(MADDISON), clave(MADDISON_EPOCA)]),
    nombreFuente: "Maddison Project Database",
  });

  it("lo que la fuente no publica lleva nota, pero sigue habilitado", () => {
    const metodo = facetasDe(conMaddison(), MADDISON).facetas.find((f) => f.eje === "metodo")!;
    const aSecas = metodo.opciones.find((o) => o.valor === AUSENTE)!;
    expect(aSecas.nota).toBe("no la publica «Maddison Project Database»");
    expect(aSecas.motivo).toBeUndefined();
    const est = metodo.opciones.find((o) => o.valor === "estimacion_historica")!;
    expect(est.activa).toBe(true);
    expect(est.nota).toBeUndefined();
  });

  it("la referencia, que Maddison publica en las dos formas, no lleva nota", () => {
    const ref = facetasDe(conMaddison(), MADDISON).facetas.find((f) => f.eje === "referencia")!;
    expect(ref.opciones.every((o) => !o.nota)).toBe(true);
  });

  it("sin fuente elegida no hay notas", () => {
    const todas = facetasDe(ctx(POBLACION, "pais"), MADDISON).facetas.flatMap((f) => f.opciones);
    expect(todas.some((o) => o.nota)).toBe(false);
  });

  it("elegir un valor prefiere la expresión que publica la fuente", () => {
    // Sin fuente, «fronteras de la época» desde la población a secas también cae en
    // Maddison (es la única); con una fuente que solo publica la de la época, igual.
    const soloEpoca: ContextoFacetas = { ...conMaddison(), publicadas: new Set([clave(MADDISON_EPOCA)]) };
    expect(elige(soloEpoca, POB_TOTAL, "metodo", "estimacion_historica")).toEqual(MADDISON_EPOCA);
    expect(elige(ctx(POBLACION, "pais"), POB_TOTAL, "metodo", "estimacion_historica")).toEqual(MADDISON);
  });
});
