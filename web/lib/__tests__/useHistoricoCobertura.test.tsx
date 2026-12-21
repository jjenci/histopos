// La cobertura anual del rótulo (`useHistorico`) es solo de la cartografía del modelo (fase 4, D9): se decide
// por lo declarado en la BD (`esCartografiaDelModelo`), no por el nombre de OHM. `hist.cobertura_anual` mide
// las lindes de la interpretación por defecto; con una interpretación propia el eje es el mismo y la
// cobertura, `null`.

import { renderHook, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ReactNode } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { useAppStore } from "@/lib/store";
import { useHistorico } from "@/lib/query/useHistorico";

const INICIAL = useAppStore.getState();
const ANIOS = [
  { anio: 1890, pct: 40, nLindes: 100, nSinFecha: 3 },
  { anio: 1900, pct: 50, nLindes: 120, nSinFecha: 2 },
];

afterEach(() => {
  vi.unstubAllGlobals();
  useAppStore.setState(INICIAL, true);
});

async function leer(fuente: string) {
  vi.stubGlobal("fetch", async () => new Response(JSON.stringify({ anios: ANIOS })));
  useAppStore.setState({ fuenteFronteras: fuente, asOf: "1895" });
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const wrapper = ({ children }: { children: ReactNode }) => <QueryClientProvider client={qc}>{children}</QueryClientProvider>;
  const { result } = renderHook(() => useHistorico(), { wrapper });
  await waitFor(() => expect(result.current.anios).toHaveLength(2));
  return result.current;
}

describe("useHistorico: la cobertura anual, solo de la cartografía del modelo", () => {
  it("OHM: la de la última fila por debajo del año", async () => {
    const h = await leer("openhistoricalmap");
    expect(h.activo).toBe(true);
    expect(h.cobertura).toEqual({ anio: 1890, pct: 40, km2: null, nLindes: 100, nSinFecha: 3 });
  });

  it("una interpretación propia: el mismo eje, sin cobertura", async () => {
    const h = await leer("cliopatria");
    expect(h.activo).toBe(true);
    expect(h.cobertura).toBeNull();
  });
});
