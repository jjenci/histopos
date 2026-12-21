// @vitest-environment node
//
// La procedencia de las elecciones de fuera de España por circunscripción (tarea 12), con la SQL
// sustituida: qué exige y qué acredita. Su resultado lo servía `/api/results?nivel=circunscripcion`, que
// se borró en la fase 5 (P11): va por `/api/datos` (`circunscripcionesPorDatos.test.tsx`, y los colores de
// fuera en `proveedorElectoral.test.ts`). Su geometría la sirve la cartografía del módulo electoral por el
// camino general de `/api/geom` (fase 3, C13; `lib/dominios/electoral/__tests__/cartografiaElectoral.test.ts`).

import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import type { Eleccion } from "@/lib/types";

const DE: Eleccion = {
  id: "de-bundestag-2025-02-23", tipo: "generales", fecha: "2025-02-23", denominacion: "Bundestag 2025",
  jurisdiccion_id: "DE-BT", pais: "DE", vueltas: 1, escanos_totales: 630, tiers: [1, 2], pais_iso3: "DEU",
  sistema: "mmp", camara: "Bundestag",
};
const ES: Eleccion = { ...DE, id: "generales-2023-07-23", jurisdiccion_id: "ES-CD", pais: "ES", tiers: [1] };
const getEleccion = vi.fn(async (id: string) => [DE, ES].find((e) => e.id === id) ?? null);
const getFuenteGeomCircunscripcion = vi.fn(async () => ({ sourceId: "bundeswahlleiterin_wahlkreise_geometrie" }));
const getFuenteEleccion = vi.fn(async () => ({ sourceId: "bundeswahlleiterin_kerg" }));
const getIndiceProcedenciaEleccion = vi.fn(async (id: string) =>
  id === DE.id ? { sourceId: "poliwave_sources_index" } : null,
);

// El aporte al catálogo, sin uso aquí (lo registra `lib/dominios/servidor.ts`, que importa la ruta de
// procedencia por el gancho de fuente de las cartografías).
vi.mock("@/lib/dominios/electoral/servidor/catalogo", () => ({
  catalogoElectoral: { partes: [], porDefecto: [], filtros: [], leer: vi.fn() },
}));

// Las fronteras de las circunscripciones las acredita el gancho de fuente de la cartografía electoral
// (P9b, API-93), con la consulta de siempre (`getFuenteGeomCircunscripcion`, doblada aquí).
vi.mock("@/lib/queries", () => ({
  FUENTE_FRONTERAS_HIST: "openhistoricalmap",
  getEleccion: (id: string) => getEleccion(id),
  getFuenteEleccion: () => getFuenteEleccion(),
  getFuenteGeom: vi.fn(async () => null),
  getFuenteGeomCircunscripcion: () => getFuenteGeomCircunscripcion(),
  getIndiceProcedenciaEleccion: (id: string) => getIndiceProcedenciaEleccion(id),
  getProcedenciaObservacion: vi.fn(),
  getFuentesDeConsulta: vi.fn(),
  resolverConsulta: vi.fn(),
}));

async function procedencia(qs: string) {
  const { GET } = await import("@/app/api/procedencia/route");
  return GET(new NextRequest(`http://x/api/procedencia?${qs}`));
}

// Las rutas se compilan una vez antes de medir nada: la primera importación de Next es
// lenta y no debe contar contra el tiempo de una prueba (ni dejarle llamadas a la siguiente).
beforeAll(async () => {
  await import("@/app/api/procedencia/route");
}, 60_000);

beforeEach(() => {
  getFuenteGeomCircunscripcion.mockClear();
});

describe("/api/procedencia (créditos de una elección de fuera)", () => {
  it("las fronteras de circunscripción exigen la elección", async () => {
    expect((await procedencia("kind=geom&nivel=circunscripcion")).status).toBe(400);
    const r = await procedencia(`kind=geom&nivel=circunscripcion&eleccion=${DE.id}`);
    expect(r.status).toBe(200);
    expect((await r.json()).fuente.sourceId).toBe("bundeswahlleiterin_wahlkreise_geometrie");
  });

  it("kind=electoral acredita además el índice de Poliwave en las de fuera; en España, no", async () => {
    const de = await (await procedencia(`kind=electoral&eleccion=${DE.id}`)).json();
    expect(de.indice.sourceId).toBe("poliwave_sources_index");
    const es = await (await procedencia(`kind=electoral&eleccion=${ES.id}`)).json();
    expect(es.indice).toBeUndefined();
  });
});
