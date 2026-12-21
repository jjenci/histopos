// La capa de contexto mundial comparte la entrada de React Query del nivel de los países (el camino
// general, fase 3, C3): una sola descarga y una sola copia en memoria, aunque la pidan dos mapas y
// el pipeline; y es la de la cartografía y el año de la vista (NIV-86).

import { QueryClient } from "@tanstack/react-query";
import { afterEach, describe, expect, it, vi } from "vitest";
import { _reiniciarContextoMundial, cargarContextoMundial, cartografiaDelContexto } from "@/lib/map/contextoMundial";
import { consultaGeomPaises } from "@/lib/query/territorio/nivelServido";

const MUNDO = { type: "FeatureCollection", features: [] };

function respuesta(ok: boolean) {
  return { ok, status: ok ? 200 : 500, json: async () => MUNDO } as Response;
}

afterEach(() => {
  vi.unstubAllGlobals();
  _reiniciarContextoMundial();
});

describe("cargarContextoMundial", () => {
  it("con cliente: una descarga, en la misma clave que el nivel país", async () => {
    const fetchMock = vi.fn(async () => respuesta(true));
    vi.stubGlobal("fetch", fetchMock);
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });

    const [a, b] = await Promise.all([cargarContextoMundial(client), cargarContextoMundial(client)]);
    expect(a).toEqual(MUNDO);
    expect(b).toBe(a);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock).toHaveBeenCalledWith("/api/geom?nivel=0");
    // Lo que el pipeline leerá con la fuente por defecto: la misma referencia.
    expect(client.getQueryData(consultaGeomPaises({ fuente: null, asOf: null }).queryKey)).toBe(a);
  });

  it("la cartografía, el año y el idioma de la vista: su consulta, la del nivel de los países", async () => {
    const fetchMock = vi.fn(async () => respuesta(true));
    vi.stubGlobal("fetch", fetchMock);
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const ne = { fuente: "natural_earth", asOf: null };
    const a = await cargarContextoMundial(client, ne);
    expect(fetchMock).toHaveBeenLastCalledWith("/api/geom?nivel=0&cartografia=natural_earth");
    expect(client.getQueryData(consultaGeomPaises(ne).queryKey)).toBe(a);
    await cargarContextoMundial(client, { fuente: "openhistoricalmap", asOf: "1900" }, "en");
    expect(fetchMock).toHaveBeenLastCalledWith("/api/geom?nivel=0&cartografia=openhistoricalmap&asOf=1900&lang=en");
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("un fallo devuelve null y la siguiente llamada reintenta", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(respuesta(false))
      .mockResolvedValueOnce(respuesta(true));
    vi.stubGlobal("fetch", fetchMock);
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });

    expect(await cargarContextoMundial(client)).toBeNull();
    expect(await cargarContextoMundial(client)).toEqual(MUNDO);
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("sin cliente: promesa de módulo compartida", async () => {
    const fetchMock = vi.fn(async () => respuesta(true));
    vi.stubGlobal("fetch", fetchMock);
    const [a, b] = await Promise.all([cargarContextoMundial(), cargarContextoMundial()]);
    expect(b).toBe(a);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
});

describe("cartografiaDelContexto: de qué cartografía son los países del fondo", () => {
  const base = { vistaPendiente: false, jerarquiaLista: true, jerarquiaFallida: false, nivelPorEntidad: true, fuente: null, asOf: null };
  it("la de la vista sin fecha cuando la vista la usa; la de defecto en la escalera de España", () => {
    expect(cartografiaDelContexto({ ...base, fuente: "natural_earth" })).toEqual({ fuente: "natural_earth", asOf: null });
    expect(cartografiaDelContexto(base)).toEqual({ fuente: null, asOf: null });
    expect(cartografiaDelContexto({ ...base, nivelPorEntidad: false, fuente: "natural_earth" })).toBeNull();
  });
  it("en un mapa con fecha, los países de hoy de defecto (se ven en gris donde el año no dibuja nada)", () => {
    expect(cartografiaDelContexto({ ...base, fuente: "openhistoricalmap", asOf: "1900" })).toBeNull();
    expect(cartografiaDelContexto({ ...base, fuente: "cliopatria", asOf: "1500" })).toBeNull();
  });
  it("mientras no se sabe, espera; con la jerarquía caída, la de defecto", () => {
    expect(cartografiaDelContexto({ ...base, vistaPendiente: true })).toBeUndefined();
    expect(cartografiaDelContexto({ ...base, jerarquiaLista: false })).toBeUndefined();
    expect(cartografiaDelContexto({ ...base, jerarquiaLista: false, jerarquiaFallida: true, nivelPorEntidad: false })).toBeNull();
  });
});
