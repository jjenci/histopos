/**
 * La EXPRESIÓN viaja de verdad del cliente a la API y de vuelta (migraciones 084-100).
 *
 * Desde la fusión del PIB la API acepta `dim`, pero el camino de datos del cliente
 * no lo mandaba, indexaba la caché y los valores por el código pelado y leía la
 * métrica por él: «PIB per cápita» pedía `pib` a secas, y la densidad (que desde la
 * 098 es `poblacion` por km²) se habría pisado con la población que pondera a otro
 * dato en el mismo item.
 */
import { describe, it, expect } from "vitest";
import { conColumnas } from "@/lib/__tests__/_columnas";
import { agruparRespuestas, claveDeReq, urlDe } from "@/lib/query/useIndicadorData";
import { getMetricValue } from "@/lib/query/evaluateQuery";
import { claveEfectiva, esExpresionDefecto } from "@/lib/core/claveIndicador";
import type { ResultadoAmbito } from "@/lib/dominios/electoral/tipos";

const DENS = { normalizacion: "por_km2" };

describe("camino de datos del cliente con dimensiones", () => {
  it("la petición lleva la expresión en `dim`", () => {
    const url = new URL(urlDe({ codigo: "poblacion", dimensiones: DENS }, "pais", false), "http://x");
    expect(JSON.parse(url.searchParams.get("dim")!)).toEqual(DENS);
    // Sin expresión, la petición de siempre.
    expect(new URL(urlDe({ codigo: "poblacion" }, "pais", false), "http://x").searchParams.has("dim")).toBe(false);
  });

  it("dos expresiones del mismo código no comparten caché", () => {
    expect(claveDeReq({ codigo: "poblacion", dimensiones: DENS })).not.toBe(claveDeReq({ codigo: "poblacion" }));
  });

  it("cada respuesta se guarda bajo su clave efectiva: la densidad no pisa a la población", () => {
    const { byCodigo } = agruparRespuestas(
      [{ codigo: "poblacion" }, { codigo: "poblacion", dimensiones: DENS }],
      [
        { items: [{ clave: "ESP", valor: 48_352_528 }] },
        { items: [{ clave: "ESP", valor: 96.76 }] },
      ],
    );
    expect(byCodigo.get("poblacion")?.get("ESP")).toBe(48_352_528);
    expect(byCodigo.get(claveEfectiva("poblacion", DENS))?.get("ESP")).toBe(96.76);
  });

  it("la métrica se lee por su clave efectiva", () => {
    const item = conColumnas({
      clave: "ESP",
      indicadores: { poblacion: 48_352_528, [claveEfectiva("poblacion", DENS)]: 96.76 },
    }) as unknown as ResultadoAmbito;
    expect(getMetricValue(item, { kind: "indicador", codigo: "poblacion" })).toBe(48_352_528);
    expect(getMetricValue(item, { kind: "indicador", codigo: "poblacion", dimensiones: DENS })).toBe(96.76);
  });

  it("la expresión por defecto colapsa al código a secas", () => {
    expect(claveEfectiva("poblacion", { normalizacion: "total" })).toBe("poblacion");
    expect(claveEfectiva("pib", { normalizacion: "total", conversion: "mercado", precios: "corrientes", moneda: "USD" }))
      .toBe("pib");
    // Un eje de más ya no es el defecto: la población de mujeres es otra clave.
    expect(esExpresionDefecto("poblacion", { normalizacion: "total", sexo: "mujeres" })).toBe(false);
    expect(claveEfectiva("poblacion", { normalizacion: "total", sexo: "mujeres" })).not.toBe("poblacion");
  });
});
