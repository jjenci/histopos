/**
 * Los créditos de una elección los aporta el dominio electoral (`InterfazDominio.creditos`, fase 2,
 * E15; antes, ranuras `electoral` e `indice` en `componerCreditos` y `useCreditos`, IND-71): la
 * fuente de sus resultados y el índice por el que se llegó a ella, en la misma lista que el resto.
 * Solo mirando una elección: con un indicador o sin dato no se cita ni se pide nada electoral.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, renderHook, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ReactNode } from "react";
import { useAppStore } from "@/lib/store";
import { DATO_INICIAL } from "@/lib/core/datoActivo";
import { useCreditos } from "@/lib/query/useCreditos";
import { consultaProcedenciaEleccion } from "@/lib/dominios/electoral/procedencia";
import { CREDITOS_ELECTORALES, creditosEleccion } from "@/lib/dominios/electoral/creditos";
import type { FuenteDataset } from "@/lib/types";

vi.mock("@/lib/query/useDatoActivo", () => ({
  useDatoActivo: () => ({ reqProcedencia: null, combinacion: null, periodoDe: () => null, metrica: null }),
}));
vi.mock("@/lib/query/useProxyReasignacion", () => ({ useProxyReasignacionActivo: () => null }));
vi.mock("@/lib/query/useFronterasHist", () => ({ useFronterasHist: () => ({ creditos: [] }) }));

const fuente = (sourceId: string, proveedor: string, requerida = true): FuenteDataset => ({
  sourceId, nombre: sourceId, proveedor, urlOficial: null, estado: "active",
  licencia: { texto: "x", atribucion: null, requerida, flags: null },
});
const INTERIOR = fuente("mir_infoelectoral_resultados", "Min. Interior");

const INICIAL = useAppStore.getState();
let pedidas: string[];

function wrapper({ children }: { children: ReactNode }) {
  const cliente = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return <QueryClientProvider client={cliente}>{children}</QueryClientProvider>;
}

beforeEach(() => {
  pedidas = [];
  vi.stubGlobal("fetch", async (url: string) => {
    pedidas.push(url);
    if (url.includes("kind=electoral")) return new Response(JSON.stringify({ fuente: INTERIOR }));
    return new Response(JSON.stringify({ fuente: null }));
  });
  useAppStore.setState({ nivel: "provincia", eleccionId: "generales-2023-07-23", fuenteFronteras: null });
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  useAppStore.setState(INICIAL, true);
});

describe("créditos de una elección", () => {
  it("la fuente de los resultados se cita si su licencia lo exige; su ficha va siempre; el índice, detrás", () => {
    const indice = fuente("poliwave_sources_index", "Poliwave");
    const con = creditosEleccion({ fuente: INTERIOR, indice }, "es");
    expect(con.map((c) => c.linea)).toEqual(["Resultados: Min. Interior", "Índice de fuentes: Poliwave"]);
    expect(con.map((c) => c.fuente?.sourceId ?? null)).toEqual([INTERIOR.sourceId, null]);
    const libre = creditosEleccion({ fuente: fuente("x", "X", false) }, "es");
    expect(libre).toEqual([{ linea: null, fuente: expect.objectContaining({ sourceId: "x" }), claveTitulo: expect.any(String) }]);
    expect(creditosEleccion(null, "es")).toEqual([]);
  });

  it("pide lo mismo que `useFuenteEleccion` (comparten caché); sin elección, nada", () => {
    expect(CREDITOS_ELECTORALES.consulta({ eleccionId: null })).toBeNull();
    expect(CREDITOS_ELECTORALES.consulta({ eleccionId: "e" })?.queryKey).toEqual(consultaProcedenciaEleccion("e").queryKey);
  });

  it("mirando la elección, `useCreditos` la cita detrás de la geometría y la lleva al popover", async () => {
    useAppStore.setState({ dato: { ...DATO_INICIAL, metrica: { kind: "resultado" } }, lens: { kind: "ganador" } });
    const { result } = renderHook(() => useCreditos(), { wrapper });
    await waitFor(() => expect(result.current.lineas).toContain("Resultados: Min. Interior"));
    expect(result.current.dominio.map((c) => c.fuente?.sourceId)).toEqual([INTERIOR.sourceId]);
    // La B de una comparación con otra elección: la de esa elección.
    const b = renderHook(() => useCreditos({ eleccionId: "generales-2019-11-10" }), { wrapper });
    await waitFor(() => expect(b.result.current.lineas).toContain("Resultados: Min. Interior"));
    expect(pedidas.some((u) => u.includes("eleccion=generales-2019-11-10"))).toBe(true);
  });

  it("sin dato (el aterrizaje) o mirando un indicador, ni se cita ni se pide nada electoral", async () => {
    for (const metrica of [null, { kind: "indicador", codigo: "poblacion" } as const]) {
      useAppStore.setState({ dato: { ...DATO_INICIAL, metrica }, lens: { kind: "politico" } });
      const { result, unmount } = renderHook(() => useCreditos(), { wrapper });
      await waitFor(() => expect(pedidas.some((u) => u.includes("kind=geom"))).toBe(true));
      expect(result.current.dominio).toEqual([]);
      expect(result.current.lineas.some((l) => l.startsWith("Resultados"))).toBe(false);
      unmount();
    }
    expect(pedidas.some((u) => u.includes("kind=electoral"))).toBe(false);
  });
});
