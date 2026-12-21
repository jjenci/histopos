/** `useCreditos` con una fuente histórica: literal del catálogo y sin ficha de procedencia. */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, renderHook, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ReactNode } from "react";
import { useAppStore } from "@/lib/store";
import { useCreditos } from "@/lib/query/useCreditos";
import { FUENTE_FRONTERAS_HIST } from "@/lib/__tests__/fixtures/cartografiasConFecha";
import { ATRIBUCION_CLIOPATRIA, ATRIBUCION_HBM, CGAZ, CLIOPATRIA, HBM, OHM } from "./fixturesFronterasHist";

vi.mock("@/lib/query/useDatoActivo", () => ({
  useDatoActivo: () => ({ reqProcedencia: null, combinacion: null, periodoDe: () => null, metrica: null }),
}));
vi.mock("@/lib/query/useProxyReasignacion", () => ({ useProxyReasignacionActivo: () => null }));

let pedidas: string[];

function wrapper({ children }: { children: ReactNode }) {
  const cliente = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return <QueryClientProvider client={cliente}>{children}</QueryClientProvider>;
}

beforeEach(() => {
  pedidas = [];
  vi.stubGlobal("fetch", async (url: string) => {
    pedidas.push(url);
    if (url.startsWith("/api/geom/fuentes")) {
      return new Response(JSON.stringify({ fuentes: [CGAZ, OHM, CLIOPATRIA, HBM], porDefecto: CGAZ.sourceId }));
    }
    if (url.startsWith("/api/procedencia")) return new Response(JSON.stringify({ fuente: null }));
    return new Response(JSON.stringify({ type: "FeatureCollection", features: [{ type: "Feature", properties: {} }] }));
  });
  useAppStore.setState({ nivel: "pais", eleccionId: "", fuenteFronteras: null, segundaOpinion: null, asOf: null });
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("useCreditos con fuentes históricas", () => {
  it("una interpretación se acredita con su literal, y no pregunta a la ficha de procedencia", async () => {
    useAppStore.setState({ fuenteFronteras: "cliopatria", asOf: "1500" });
    const { result } = renderHook(() => useCreditos(), { wrapper });
    await waitFor(() => expect(result.current.lineas[0]).toBe(ATRIBUCION_CLIOPATRIA));
    expect(result.current.geom).toBeNull();
    expect(result.current.fronteras.map((c) => c.sourceId)).toEqual(["cliopatria"]);
    expect(pedidas.some((u) => u.includes("kind=geom"))).toBe(false);
  });

  it("las dos fuentes activas salen en los créditos", async () => {
    useAppStore.setState({ fuenteFronteras: "cliopatria", segundaOpinion: "historical_basemaps", asOf: "1500" });
    const { result } = renderHook(() => useCreditos(), { wrapper });
    await waitFor(() => expect(result.current.lineas).toContain(ATRIBUCION_HBM));
    expect(result.current.lineas).toContain(ATRIBUCION_CLIOPATRIA);
    expect(result.current.fronteras.map((c) => c.rol)).toEqual(["principal", "segunda"]);
  });

  it("en un nivel español la fuente guardada no dibuja nada: las geometrías se piden sin ella", async () => {
    useAppStore.setState({ nivel: "ccaa", fuenteFronteras: "cliopatria", asOf: "1500" });
    const { result } = renderHook(() => useCreditos(), { wrapper });
    await waitFor(() => expect(pedidas.some((u) => u.includes("kind=geom"))).toBe(true));
    const geom = pedidas.find((u) => u.includes("kind=geom")) ?? "";
    expect(geom).toContain("nivel=ccaa");
    expect(geom).not.toContain("fuente=");
    expect(result.current.fronteras).toEqual([]);
  });

  it("OHM sola sigue por la ficha de procedencia, sin créditos aparte", async () => {
    useAppStore.setState({ fuenteFronteras: FUENTE_FRONTERAS_HIST, asOf: "1500" });
    const { result } = renderHook(() => useCreditos(), { wrapper });
    await waitFor(() => expect(pedidas.some((u) => u.includes("kind=geom"))).toBe(true));
    expect(result.current.fronteras).toEqual([]);
  });
});
