// La caché de las pantallas por encuadre tiene tope (fase 7, R17): cada pantalla (`consultaGeomEnBbox`)
// es su entrada de caché y, sin tope, la memoria crecía con cada paneo (63 → 205 MiB en la India de
// nivel 5). La que ya no se mira se suelta a los `GC_PANTALLA_MS`.
//
// Y por qué NO se cancela su petición al mover el mapa (R15, retirado): la consulta la comparte por
// `fetchQuery` la base de un dominio. Si la `queryFn` consumiera el `signal` de React Query, al irse el
// último observador se cancelaría aunque ese `fetchQuery` la esperase (rechaza y su llamante cae a otra
// ruta con una petición de más). El último caso lo fija: quien quiera reponer la cancelación, que lo lea.

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { renderHook, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider, useQuery } from "@tanstack/react-query";
import type { ReactNode } from "react";
import type { BBox } from "@/lib/core/bbox";
import { consultaGeomEnBbox, GC_PANTALLA_MS } from "@/lib/query/territorio/nivelServido";

const INDIA = { nivel: "pais", codigo: "IND" };
const CARTO = { fuente: null, asOf: null };
const CAJA_A: BBox = [77, 28, 77.5, 28.5];
const CAJA_B: BBox = [78, 28, 78.5, 28.5];
const UNA = { type: "FeatureCollection", features: [{ type: "Feature", geometry: null, properties: { clave: "id:1", nombre: "Aldea" } }] };

let qc: QueryClient;
function wrapper({ children }: { children: ReactNode }) {
  return <QueryClientProvider client={qc}>{children}</QueryClientProvider>;
}

beforeEach(() => {
  qc = new QueryClient({ defaultOptions: { queries: { retryDelay: 0 } } });
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  qc.clear();
});

describe("pantallas por encuadre: caché con tope (R17), sin cancelación (R15 retirado)", () => {
  it("la que no se mira se suelta a los `GC_PANTALLA_MS`", async () => {
    expect(consultaGeomEnBbox(5, INDIA, CARTO, CAJA_A).gcTime).toBe(GC_PANTALLA_MS);
    expect(GC_PANTALLA_MS).toBeLessThanOrEqual(60_000);

    vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify(UNA))));
    const { result, unmount } = renderHook(() => useQuery(consultaGeomEnBbox(5, INDIA, CARTO, CAJA_A)), { wrapper });
    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    const clave = consultaGeomEnBbox(5, INDIA, CARTO, CAJA_A).queryKey;
    vi.useFakeTimers();
    unmount();
    expect(qc.getQueryData(clave)).toBeDefined();
    vi.advanceTimersByTime(GC_PANTALLA_MS + 1);
    expect(qc.getQueryData(clave)).toBeUndefined();
  });

  it("un `fetchQuery` de la pantalla, ya soltada, la vuelve a pedir (el tope no le quita nada)", async () => {
    const f = vi.fn(async () => new Response(JSON.stringify(UNA)));
    vi.stubGlobal("fetch", f);
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    await qc.fetchQuery(consultaGeomEnBbox(5, INDIA, CARTO, CAJA_A));
    vi.advanceTimersByTime(GC_PANTALLA_MS + 1);
    vi.useRealTimers();
    expect(qc.getQueryData(consultaGeomEnBbox(5, INDIA, CARTO, CAJA_A).queryKey)).toBeUndefined();
    const fc = await qc.fetchQuery(consultaGeomEnBbox(5, INDIA, CARTO, CAJA_A));
    expect(fc.features).toHaveLength(1);
    expect(f).toHaveBeenCalledTimes(2);
  });

  it("con un `fetchQuery` en vuelo, el mapa que se va (al panear) no la cancela: el `fetchQuery` resuelve con los datos", async () => {
    let soltar: () => void = () => {};
    const f = vi.fn((url: string) =>
      url.includes(`bbox=${CAJA_A.map((v) => v.toFixed(4)).join(",")}`)
        ? new Promise<Response>((ok) => {
            soltar = () => ok(new Response(JSON.stringify(UNA)));
          })
        : Promise.resolve(new Response(JSON.stringify({ type: "FeatureCollection", features: [] }))),
    );
    vi.stubGlobal("fetch", f);
    const { result, rerender } = renderHook(({ caja }: { caja: BBox }) => useQuery(consultaGeomEnBbox(5, INDIA, CARTO, caja)), {
      wrapper,
      initialProps: { caja: CAJA_A },
    });
    await waitFor(() => expect(f).toHaveBeenCalledTimes(1));
    // La base del dominio espera la misma pantalla mientras está en vuelo.
    const esperada = qc.fetchQuery(consultaGeomEnBbox(5, INDIA, CARTO, CAJA_A));
    // El mapa se mueve: su observador se va de la pantalla A.
    rerender({ caja: CAJA_B });
    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    soltar();
    const fc = await esperada;
    expect(fc.features).toHaveLength(1);
    // Una sola petición por pantalla: ni se canceló A ni se repitió.
    expect(f).toHaveBeenCalledTimes(2);
  });
});
