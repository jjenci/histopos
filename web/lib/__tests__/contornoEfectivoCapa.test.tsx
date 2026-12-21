// El contorno efectivo se pide con la tolerancia de la capa en la que se dibuja (fase 3, C11b,
// `useContornoEfectivo`): una sola vez, cuando las capas han llegado; mientras llegan, nada (con la de
// los países ya en la caché y la de la nación aún en camino, España se pedía a 0,05 y enseguida a 0,01).

import { act, renderHook, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider, QueryObserver } from "@tanstack/react-query";
import type { ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useContornoEfectivo, type PeticionContorno } from "@/lib/query/useContornoEfectivo";
import type { GeoFeatureCollection } from "@/lib/types";

const ESP = "id:281531";
const CAT = "id:283089";

let qc: QueryClient;
let pedidas: string[];
const wrapper = ({ children }: { children: ReactNode }) => <QueryClientProvider client={qc}>{children}</QueryClientProvider>;

const coleccion = (tolerancia: number, ...claves: string[]): GeoFeatureCollection => ({
  type: "FeatureCollection",
  tolerancia,
  features: claves.map((c) => ({ type: "Feature", id: c, properties: { clave: c, nombre: c }, geometry: { type: "Point", coordinates: [0, 0] } })),
});
const RESPUESTA = { type: "FeatureCollection", features: [{ type: "Feature", id: 1, properties: {}, geometry: { type: "Polygon", coordinates: [[[0, 0], [1, 0], [1, 1], [0, 0]]] } }] };

/** Una capa que la vista mira (un observador habilitado) y que el servidor contesta cuando se le diga. */
function capaEnCamino(clave: readonly unknown[], fc: GeoFeatureCollection) {
  let soltar!: () => void;
  const llega = new Promise<GeoFeatureCollection>((r) => (soltar = () => r(fc)));
  const quitar = new QueryObserver(qc, { queryKey: clave, queryFn: () => llega, staleTime: Infinity }).subscribe(() => {});
  return { soltar, quitar };
}

beforeEach(() => {
  qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  pedidas = [];
  vi.stubGlobal("fetch", vi.fn(async (url: string) => {
    pedidas.push(decodeURIComponent(String(url)).replace(/&gv=[^&]*/, ""));
    return new Response(JSON.stringify(RESPUESTA), { status: 200 });
  }));
});

afterEach(() => {
  qc.clear();
  vi.unstubAllGlobals();
});

describe("el contorno a la tolerancia de su capa", () => {
  const PETICIONES: PeticionContorno[] = [{ nivel: "pais", ubicacion: ESP, cartografia: null, sin: [{ nivel: "ccaa", codigo: CAT }], con: [] }];

  it("espera a que lleguen las capas y lo pide una vez, con la más fina de las activas que traen la unidad", async () => {
    // Los países del mundo ya están (0,05); la nación (el ámbito mismo, 0,01) aún llega.
    qc.setQueryData(["geom", "pais", null], coleccion(0.05, ESP, "id:281571"));
    const quitarMundo = new QueryObserver(qc, { queryKey: ["geom", "pais", null], staleTime: Infinity, queryFn: () => Promise.reject(new Error("no")) }).subscribe(() => {});
    const nacion = capaEnCamino(["geom", "0", ESP], coleccion(0.01, ESP));
    const { result } = renderHook(() => useContornoEfectivo(PETICIONES), { wrapper });
    await new Promise((r) => setTimeout(r, 30));
    expect(pedidas).toEqual([]);
    await act(async () => nacion.soltar());
    await waitFor(() => expect(result.current.geometrias.has(ESP)).toBe(true));
    expect(pedidas).toEqual([`/api/geom/efectiva?ubicacion=${ESP}&tolerancia=0.01&sin=${CAT}`]);
    nacion.quitar();
    quitarMundo();
  });

  it("si la unidad no está en ninguna capa, sin tolerancia (la pone el servidor)", async () => {
    const { result } = renderHook(() => useContornoEfectivo(PETICIONES), { wrapper });
    await waitFor(() => expect(result.current.geometrias.has(ESP)).toBe(true));
    expect(pedidas).toEqual([`/api/geom/efectiva?ubicacion=${ESP}&sin=${CAT}`]);
  });
});
