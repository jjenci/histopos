// @vitest-environment node
//
// La entidad de cada fila del dato es OPT-IN (fase 3, S6): `/api/indicadores` la pide a la ruta general
// solo con `entidad=1`; sin él, la consulta y la respuesta son las de antes. (`/api/results`, que hacía
// lo mismo, se borró en la fase 5, P11: lo electoral va por `/api/datos`, que siempre da la entidad.)

import { describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

// `/api/indicadores` pide los valores a la ruta general por su adaptador (fase 4, D3): la entidad
// de cada fila es lo que le pide, y que la ponga en cada fila lo fija `adaptadorIndicadores.test.ts`.
const servirIndicadores = vi.hoisted(() => vi.fn(async (c: { indicador: string; nivel: string }) => ({
  indicador: c.indicador, nivel: c.nivel, periodo: "2021", fuente: null, dataset: null, items: [{ clave: "01", valor: 1 }],
})));
vi.mock("@/lib/datos/adaptadorIndicadores", () => ({ servirIndicadores }));

vi.mock("@/lib/queries", () => ({
  getIndicadoresDisponibles: vi.fn(),
  getNivelesTerritoriales: vi.fn(async () => []),
  getVocabularioDimensiones: vi.fn(),
}));
vi.mock("@/lib/db", () => ({
  sql: () => ({ then: (ok: (filas: unknown[]) => unknown, mal: (e: unknown) => unknown) => Promise.resolve([]).then(ok, mal) }),
}));
// Los metadatos del dato, sin BD: los que registra `vitest.setup.ts` (sin ellos, los valores son
// un 503 desde S7).
vi.mock("@/lib/catalogo/metaDatoServidor", () => ({
  asegurarMetaDato: vi.fn(async () => (await import("@/lib/core/metaDato")).metaDatoActual()),
}));

async function indicadores(qs: string) {
  const { GET } = await import("@/app/api/indicadores/route");
  return GET(new NextRequest(`http://x/api/indicadores?indicador=poblacion&nivel=provincia&${qs}`));
}

describe("entidad_id opt-in · /api/indicadores", () => {
  it("sin entidad=1 la ruta general no la pide; con él, sí (y con otro valor, 400)", async () => {
    await indicadores("");
    expect(servirIndicadores.mock.lastCall?.[0]).toMatchObject({ entidad: false });
    await indicadores("entidad=1");
    expect(servirIndicadores.mock.lastCall?.[0]).toMatchObject({ entidad: true });
    servirIndicadores.mockClear();
    expect((await indicadores("entidad=2")).status).toBe(400);
    expect(servirIndicadores).not.toHaveBeenCalled();
  });
});
