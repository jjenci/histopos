// @vitest-environment node
//
// «Hecho cuando» de la fase 1 (enmienda E.2 del plan): un indicador INTENSIVO dado de alta en el
// catálogo se pondera al agregar un grupo sin tocar la app. La fila nueva llega por el mismo
// camino que en producción —`leerMetaDato()` sobre la BD (aquí simulada, con la forma que da
// la BD en la 162) y el registro de `lib/core/metaDato.ts`— y la agrega `agregar()` del núcleo
// de ámbito. Sin regla, el mismo indicador no se agrega: nunca se suma por defecto.

import { afterAll, describe, expect, it, vi } from "vitest";
import fixture from "./fixtures/metaDato.json";
import { agregar } from "@/lib/core/ambito";
import { esAutocompletable, indicadorAgg, pesosRequeridos } from "@/lib/core/indicadores";
import { metaDatoDe, registrarMetaDato, type MetaDato } from "@/lib/core/metaDato";
import type { ResultadoAmbito } from "@/lib/dominios/electoral/tipos";
import { columnas, conColumnas } from "@/lib/__tests__/_columnas";

/** Un código que no existe en ningún sitio del código de la app. */
const NUEVO = "indicador_intensivo_de_prueba";

type Fila = Record<string, unknown>;
let filasIndicador: Fila[] = [];

/** Lo que devuelve cada consulta de `leerMetaDato()`, según la tabla que nombra. */
function respuesta(texto: string): Promise<unknown[]> {
  if (texto.includes("indicadores.expresion_destacada")) {
    return Promise.reject(Object.assign(new Error("relation does not exist"), { code: "42P01" }));
  }
  if (
    texto.includes("indicadores.dimension") ||
    texto.includes("indicadores.regla_agregacion_expresion") ||
    texto.includes("indicadores.indicador_alias")
  ) {
    return Promise.resolve([]);
  }
  return Promise.resolve(filasIndicador);
}

vi.mock("@/lib/db", () => ({ sql: (partes: TemplateStringsArray) => respuesta(partes.join("?")) }));

/** Una fila de `indicadores.indicador` tal como la lee `leerMetaDato()` en una BD con la 161. */
const fila = (codigo: string, regla: Partial<Fila>): Fila => ({
  codigo, expresion_defecto: {}, con_regla: true,
  magnitud: null, agregacion: null, peso_indicador: null, peso_dimensiones: {}, peso_hereda: [],
  orden_destacado: null, ...regla,
});

const POBLACION = fila("poblacion", { magnitud: "extensiva", agregacion: "suma" });

/** Dos territorios con el indicador nuevo y su población. */
const miembro = (codigo: string, poblacion: number, valor: number): ResultadoAmbito => (conColumnas({
  id: Number(codigo),
  clave: codigo,
  nombre: codigo,
  ganador: null,
  partidos: [],
  participacion: null,
  indicadores: { poblacion, [NUEVO]: valor },
}));
const OPTS = { id: -1, clave: "G1", nombre: "Grupo", conjunto: true };

async function registrarDesdeBd(): Promise<void> {
  const { leerMetaDato } = await import("@/lib/catalogo/metaDatoServidor");
  registrarMetaDato(await leerMetaDato());
}

afterAll(() => registrarMetaDato(metaDatoDe(fixture) as MetaDato));

describe("un indicador intensivo nuevo se pondera sin tocar la app", () => {
  it("dado de alta con media ponderada por población, el grupo es Σ(valor·pob)/Σpob", async () => {
    filasIndicador = [
      POBLACION,
      fila(NUEVO, { magnitud: "intensiva", agregacion: "media_ponderada", peso_indicador: "poblacion" }),
    ];
    await registrarDesdeBd();

    expect(indicadorAgg(NUEVO)).toEqual({ modo: "media_ponderada", peso: "poblacion" });
    expect(esAutocompletable(NUEVO)).toBe(true);
    expect(pesosRequeridos([NUEVO])).toEqual([{ codigo: "poblacion" }]);
    // A: 100 hab · 10 ; B: 300 hab · 20 → (100·10 + 300·20) / 400 = 17,5 (la suma daría 30).
    const grupo = agregar([miembro("1", 100, 10), miembro("2", 300, 20)], OPTS);
    expect(columnas(grupo)?.indicadores?.[NUEVO]).toBeCloseTo(17.5, 9);
    expect(columnas(grupo)?.indicadores?.poblacion).toBe(400);
  });

  it("dado de alta sin regla, no se agrega: el grupo no inventa una cifra", async () => {
    filasIndicador = [POBLACION, fila(NUEVO, {})];
    await registrarDesdeBd();

    expect(indicadorAgg(NUEVO)).toEqual({ modo: "no_agregable" });
    expect(esAutocompletable(NUEVO)).toBe(false);
    const grupo = agregar([miembro("1", 100, 10), miembro("2", 300, 20)], OPTS);
    expect(columnas(grupo)?.indicadores?.[NUEVO]).toBeUndefined();
    expect(columnas(grupo)?.indicadores?.poblacion).toBe(400);
  });
});
