// @vitest-environment node
//
// `/api/indicadores?meta=1|js` y el bloque `meta` del catálogo completo, con el lector de
// servidor simulado. `?meta=js` es el script de arranque de `app/raiz.tsx`: deja el bloque en
// `globalThis.__DATAMAPS_META__` antes del bundle, con caché corta y ETag, y si no hay
// metadatos responde sin romper nada para que la app arranque (y lo vuelva a pedir). Con
// `indicador`, la ruta espera al registro del servidor antes de traducir el alias y de pedir los
// valores a la ruta general (su adaptador, fase 4 D3, que decide si se autocompleta).
// Reescrito en D3: la rama de valores ya no llama a `resolverConsulta`/`getObservaciones*` sino a
// `servirIndicadores`, y es esa llamada (con qué indicador, expresión y `completar`) lo que se fija.

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { gunzipSync } from "node:zlib";
import { runInNewContext } from "node:vm";
import { NextRequest } from "next/server";
import fixture from "./fixtures/metaDato.json";
import { metaDatoDe, registrarMetaDato, vaciarMetaDato, type MetaDato } from "@/lib/core/metaDato";
import { servirIndicadores } from "@/lib/datos/adaptadorIndicadores";

const asegurarMetaDato = vi.fn<(esperaMaxMs?: number) => Promise<MetaDato | null>>();
vi.mock("@/lib/catalogo/metaDatoServidor", () => ({
  asegurarMetaDato: (...a: [number?]) => asegurarMetaDato(...a),
}));

vi.mock("@/lib/queries", () => ({
  getVocabularioDimensiones: vi.fn(async () => []),
  getIndicadoresDisponibles: vi.fn(async () => [{ codigo: "x", nombre: "X" }]),
  getNivelesTerritoriales: vi.fn(async () => ["mundo", "nacion", "pais"]),
}));

vi.mock("@/lib/datos/adaptadorIndicadores", () => ({
  servirIndicadores: vi.fn(async (c: { indicador: string; nivel: string }) => ({
    indicador: c.indicador, nivel: c.nivel, periodo: null, fuente: null, dataset: null, items: [],
  })),
}));

const META = fixture as unknown as MetaDato;

async function pedir(qs: string, headers: Record<string, string> = {}) {
  const { GET } = await import("@/app/api/indicadores/route");
  return GET(new NextRequest(`http://x/api/indicadores${qs}`, { headers }));
}

beforeEach(() => {
  asegurarMetaDato.mockReset();
  asegurarMetaDato.mockResolvedValue(META);
});

afterEach(() => {
  vi.restoreAllMocks();
  registrarMetaDato(metaDatoDe(fixture)!);
});

describe("?meta=1", () => {
  it("el bloque en JSON, comprimido, con ETag y 304", async () => {
    const r = await pedir("?meta=1", { "accept-encoding": "gzip" });
    expect(r.status).toBe(200);
    expect(r.headers.get("content-type")).toBe("application/json");
    expect(r.headers.get("content-encoding")).toBe("gzip");
    expect(r.headers.get("cache-control")).toMatch(/^public, max-age=\d+/);
    const etag = r.headers.get("etag")!;
    expect(etag).toMatch(/^W\/"/);
    expect(JSON.parse(gunzipSync(Buffer.from(await r.arrayBuffer())).toString("utf8"))).toEqual(META);

    const r304 = await pedir("?meta=1", { "if-none-match": etag });
    expect(r304.status).toBe(304);
    expect(await r304.text()).toBe("");
  });

  it("manda sobre el resto de la petición y no espera a la BD más de la cuenta", async () => {
    const r = await pedir("?meta=1&indicador=x&nivel=y");
    expect(await r.json()).toEqual(META);
    expect(asegurarMetaDato).toHaveBeenCalledWith(expect.any(Number));
    expect(asegurarMetaDato.mock.calls[0][0]).toBeLessThanOrEqual(5000);
  });

  it("sin metadatos, 503 sin caché", async () => {
    asegurarMetaDato.mockResolvedValue(null);
    const r = await pedir("?meta=1");
    expect(r.status).toBe(503);
    expect(r.headers.get("cache-control")).toBe("no-store");
  });

  it("un formato desconocido es una petición mal formada", async () => {
    expect((await pedir("?meta=xml")).status).toBe(400);
  });
});

describe("?meta=js, el script de arranque", () => {
  it("deja el bloque en globalThis.__DATAMAPS_META__, con caché corta y ETag", async () => {
    const r = await pedir("?meta=js");
    expect(r.status).toBe(200);
    expect(r.headers.get("content-type")).toBe("text/javascript; charset=utf-8");
    expect(r.headers.get("cache-control")).toMatch(/^public, max-age=([1-9]|[1-9]\d|[12]\d\d|300),/);
    const etag = r.headers.get("etag")!;
    expect(etag).toMatch(/^W\/"/);

    const contexto: { __DATAMAPS_META__?: unknown; globalThis?: unknown } = {};
    contexto.globalThis = contexto;
    runInNewContext(await r.text(), contexto);
    expect(contexto.__DATAMAPS_META__).toEqual(META);

    const r304 = await pedir("?meta=js", { "if-none-match": etag });
    expect(r304.status).toBe(304);
  });

  it("comprimido si el navegador lo acepta", async () => {
    const r = await pedir("?meta=js", { "accept-encoding": "gzip, br" });
    expect(r.headers.get("content-encoding")).toBe("gzip");
    expect(gunzipSync(Buffer.from(await r.arrayBuffer())).toString("utf8")).toMatch(/^globalThis\.__DATAMAPS_META__=/);
  });

  it("sin metadatos, un script vacío con 200 y sin caché: la app arranca igual", async () => {
    asegurarMetaDato.mockResolvedValue(null);
    const r = await pedir("?meta=js");
    expect(r.status).toBe(200);
    expect(r.headers.get("cache-control")).toBe("no-store");
    const contexto: Record<string, unknown> = {};
    contexto.globalThis = contexto;
    runInNewContext(await r.text(), contexto);
    expect(contexto.__DATAMAPS_META__).toBeUndefined();
  });
});

describe("el catálogo", () => {
  it("el completo lleva el bloque `meta`", async () => {
    const r = await pedir("");
    const j = await r.json();
    // Sin las cartografías con fecha (fase 4, D9): las lleva el arranque (`?meta=js`, `?meta=1`).
    const { cartografias: _c, ...sinCartografias } = META;
    void _c;
    expect(j.meta).toEqual(sinCartografias);
    expect(j.meta).not.toHaveProperty("cartografias");
    expect(j.indicadores).toEqual([{ codigo: "x", nombre: "X" }]);
    expect(j.nivelesTerritoriales).toEqual(["mundo", "nacion", "pais"]);
  });

  it("sin metadatos, el catálogo sale igual que antes, sin `meta`", async () => {
    asegurarMetaDato.mockResolvedValue(null);
    const j = await (await pedir("")).json();
    expect(j).not.toHaveProperty("meta");
    // Más los niveles territoriales (D11a), que no dependen de los metadatos.
    expect(Object.keys(j)).toEqual(["indicadores", "vocabulario", "monetiza", "nivelesTerritoriales"]);
  });

  it("la ficha de un indicador no lo lleva, pero lo espera para traducir el alias", async () => {
    const j = await (await pedir("?indicador=x&catalogo=1")).json();
    expect(j).not.toHaveProperty("meta");
    // Los niveles territoriales sí: la cinta los lee de la misma respuesta que la ficha (D11a).
    expect(j.nivelesTerritoriales).toEqual(["mundo", "nacion", "pais"]);
    expect(asegurarMetaDato).toHaveBeenCalledTimes(1);
  });
});

describe("con `indicador`, el registro del servidor", () => {
  // Un alias y una regla que solo conoce la BD, así que solo salen bien si la ruta lee el
  // registro DESPUÉS de cargarlo.
  const SOLO_BD = metaDatoDe({
    reglasEnBd: true,
    indicadores: { medida_nueva: { magnitud: "extensiva", regla: { agregacion: "suma" } } },
    ejes: [],
    expresiones: [],
    alias: { medida_retirada: { codigo: "medida_nueva", dimensiones: { normalizacion: "total" } } },
    destacadas: null,
  })!;

  beforeEach(() => {
    // El servidor recién arrancado: nada leído. `asegurarMetaDato` lee y registra, como el real.
    vaciarMetaDato();
    asegurarMetaDato.mockImplementation(async () => {
      registrarMetaDato(SOLO_BD);
      return SOLO_BD;
    });
    vi.mocked(servirIndicadores).mockClear();
  });

  it("la rama de valores espera a los metadatos antes de pedir los valores (y si autocompleta)", async () => {
    const r = await pedir("?indicador=medida_nueva&nivel=pais&completar=1");
    expect(r.status).toBe(200);
    // Sin tope, como el catálogo: la respuesta se cachea y no debe salir sin reglas.
    expect(asegurarMetaDato).toHaveBeenCalledWith();
    expect(asegurarMetaDato.mock.invocationCallOrder[0]!).toBeLessThan(vi.mocked(servirIndicadores).mock.invocationCallOrder[0]!);
    expect(vi.mocked(servirIndicadores)).toHaveBeenCalledWith(
      expect.objectContaining({ indicador: "medida_nueva", nivel: "pais", completar: true }),
    );
    expect(r.headers.get("cache-control")).toMatch(/^public, /);
  });

  // Antes (hasta la fase 3, S7) salía un 200 sin caché con lo observado y nada reconstruido: un
  // resultado parcial que el cliente guardaba toda la sesión (`staleTime: Infinity`) como si fuera
  // el bueno. Ahora, 503 con `Retry-After` y ninguna consulta de valores.
  it("si la BD nunca ha contestado, 503 con Retry-After y sin filas: nada de autocompletar a medias", async () => {
    asegurarMetaDato.mockResolvedValue(null);
    for (const qs of ["?indicador=medida_nueva&nivel=pais&completar=1", "?indicador=medida_retirada&nivel=pais"]) {
      const r = await pedir(qs);
      expect(r.status, qs).toBe(503);
      expect(r.headers.get("retry-after"), qs).toBe("5");
      expect(r.headers.get("cache-control"), qs).toBe("no-store");
      expect(await r.json(), qs).toEqual({ error: "meta_no_disponible" });
    }
    expect(vi.mocked(servirIndicadores)).not.toHaveBeenCalled();
  });

  it("el alias se traduce con el registro del servidor, código y expresión", async () => {
    const r = await pedir("?indicador=medida_retirada&nivel=pais");
    expect((await r.json()).indicador).toBe("medida_nueva");
    expect(vi.mocked(servirIndicadores)).toHaveBeenCalledWith(
      expect.objectContaining({ indicador: "medida_nueva", nivel: "pais", dimensiones: { normalizacion: "total" } }),
    );
  });
});
