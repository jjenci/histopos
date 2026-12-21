import { describe, it, expect } from "vitest";
import { conColumnas } from "@/lib/__tests__/_columnas";
import { metricaDeValor, valorDeMetrica } from "@/lib/core/datoValor";
import { claveEfectiva } from "@/lib/core/claveIndicador";
import { getMetricValue } from "@/lib/query/evaluateQuery";
import { metricaDelDato } from "@/lib/query/useDatoActivo";
import type { QueryMetric } from "@/lib/store/types";

const PARTIDOS = [{ sigla: "PSOE" }, { sigla: "PP" }];

describe("datoValor", () => {
  it("va y vuelve sin perder nada (gestor y ficha leen lo mismo)", () => {
    const casos: (QueryMetric | null)[] = [
      null,
      { kind: "participacion" },
      { kind: "censo" },
      { kind: "escanos_total" },
      { kind: "indicador", codigo: "poblacion" },
    ];
    for (const m of casos) {
      expect(metricaDeValor(valorDeMetrica(m), PARTIDOS)).toEqual(m);
    }
  });

  it("el % de partido arranca en el primer partido de la vista", () => {
    expect(metricaDeValor("met:pct_votos", PARTIDOS)).toEqual({ kind: "pct_votos", sigla: "PSOE" });
    // Sin partidos cargados aún no puede quedarse sin sigla.
    expect(metricaDeValor("met:pct_votos", [])).toEqual({ kind: "pct_votos", sigla: "PP" });
  });

  it("un valor desconocido cae al escenario en vez de inventar una métrica", () => {
    expect(metricaDeValor("met:loquesea", PARTIDOS)).toBeNull();
  });

  it("el código del indicador sobrevive a los dos puntos del prefijo", () => {
    expect(valorDeMetrica({ kind: "indicador", codigo: "pib_per_capita_ppa_2011" })).toBe(
      "ind:pib_per_capita_ppa_2011",
    );
  });
});

describe("metricaDelDato · la métrica activa lleva su expresión", () => {
  const PC = { normalizacion: "per_capita", conversion: "mercado", precios: "corrientes", moneda: "USD" };

  it("lee el valor por la clave bajo la que se guarda", () => {
    const m = metricaDelDato({ metrica: { kind: "indicador", codigo: "pib" }, dimensiones: PC });
    const item = conColumnas({ indicadores: { [claveEfectiva("pib", PC)]: 30000, pib: 1e12 } }) as never;
    expect(getMetricValue(item, m!)).toBe(30000);
  });

  it("sin expresión, o si no es un indicador, es la métrica tal cual", () => {
    const ind = { kind: "indicador", codigo: "pib" } as const;
    expect(metricaDelDato({ metrica: ind, dimensiones: null })).toBe(ind);
    expect(metricaDelDato({ metrica: ind, dimensiones: {} })).toBe(ind);
    const censo = { kind: "censo" } as const;
    expect(metricaDelDato({ metrica: censo, dimensiones: PC })).toBe(censo);
    expect(metricaDelDato({ metrica: null, dimensiones: PC })).toBeNull();
  });
});
