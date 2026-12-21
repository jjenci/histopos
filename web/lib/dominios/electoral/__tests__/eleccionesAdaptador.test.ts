// @vitest-environment node
//
// La lista de elecciones desde el CATÁLOGO (fase 5, P11): `/api/elections` se borró y la lista que leen
// `useElecciones` y la cinta sale de la parte `periodos` de `/api/catalogo` (`eleccionesDeCatalogo`). Con
// las filas de `elections.v_eleccion_periodo` grabadas de la BD del PC, la lista rehecha en el cliente
// da byte a byte la respuesta que servía producción con la ruta vieja (grabada de `datamaps-web-prod`,
// prod-f047939, el 2026-12-06: `fixtures/catalogo/elections-hoy.json`): mismas elecciones, mismo orden
// (`fecha DESC, id` entre jurisdicciones, por la `posicion` de cada periodo), mismas claves en su orden.

import { beforeEach, describe, expect, it, vi } from "vitest";
import { BD, ELECCIONES_HOY, FILAS_PERIODO } from "./_catalogoBd";
import { eleccionesDeCatalogo, type CatalogoElectoral } from "../catalogo";
import { olvidarVeredictos } from "../servidor/veredicto";

vi.mock("@/lib/db", async () => (await import("./_catalogoBd")).moduloDb());

beforeEach(() => {
  BD.periodos = FILAS_PERIODO;
  BD.consultas = [];
  olvidarVeredictos();
});

/** La parte `periodos` del catálogo, tal como la sirve `/api/catalogo` (JSON de ida y vuelta). */
async function periodos(): Promise<CatalogoElectoral> {
  const { GET } = await import("@/app/api/catalogo/route");
  const { NextRequest } = await import("next/server");
  const r = await GET(new NextRequest("http://x/api/catalogo?dominio=electoral&partes=periodos,vocabulario,familias"));
  expect(r.status).toBe(200);
  return ((await r.json()) as { dominios: { electoral: CatalogoElectoral } }).dominios.electoral;
}

describe("la lista de elecciones, del catálogo", () => {
  it("es la de /api/elections de producción antes de borrarla, byte a byte", async () => {
    expect(JSON.stringify(eleccionesDeCatalogo(await periodos()))).toBe(ELECCIONES_HOY);
  });

  it("conserva lo de antes donde la vista dice otra cosa: sin circunscripciones, tiers [1]; sin regla, null", async () => {
    const base = FILAS_PERIODO[0]!;
    BD.periodos = [{ ...base, tiers: null, regla: null }];
    const [e] = eleccionesDeCatalogo(await periodos());
    expect(e!.tiers).toEqual([1]);
    expect(e!.regla).toBeNull();
    // Las claves, en el orden de siempre (lo que se guarda y se compara).
    expect(Object.keys(e!)).toEqual([
      "id", "tipo", "fecha", "denominacion", "jurisdiccion_id", "pais", "vueltas", "escanos_totales",
      "tiers", "pais_iso3", "pais_clave", "sistema", "camara", "regla",
    ]);
  });

  it("la regla lleva sus cuatro campos de siempre en su orden, aunque la BD los dé en otro", async () => {
    const base = FILAS_PERIODO[0]!;
    BD.periodos = [{ ...base, regla: { magnitud_origen: "fija", umbral_ambito: null, umbral_pct: null, metodo: "x", otro: 1 } }];
    const [e] = eleccionesDeCatalogo(await periodos());
    expect(JSON.stringify(e!.regla)).toBe('{"metodo":"x","umbral_pct":null,"umbral_ambito":null,"magnitud_origen":"fija"}');
  });

  it("el orden entre jurisdicciones es el de la lectura (fecha DESC, id), no el de agrupar por jurisdicción", async () => {
    const [a, b] = FILAS_PERIODO as Record<string, unknown>[];
    // Dos jurisdicciones intercaladas: la lectura las da A1, B1, A2; la lista, igual.
    BD.periodos = [
      { ...a!, id: "a1", fecha: "2030-01-03" },
      { ...b!, id: "b1", fecha: "2030-01-02", jurisdiccion_id: "XX-YY" },
      { ...a!, id: "a2", fecha: "2030-01-01" },
    ];
    expect(eleccionesDeCatalogo(await periodos()).map((e) => e.id)).toEqual(["a1", "b1", "a2"]);
  });
});
