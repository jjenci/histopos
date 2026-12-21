/**
 * `useFronterasHist`: de dónde salen la capa punteada, los créditos, la instantánea y el aviso
 * del mapa vacío. Contra el catálogo y `/api/geom` simulados.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, renderHook, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ReactNode } from "react";
import { useFronterasHist, useSegundaOpinionVigente } from "@/lib/query/useFronterasHist";
import { useAppStore } from "@/lib/store";
import { FUENTE_FRONTERAS_HIST } from "@/lib/__tests__/fixtures/cartografiasConFecha";
import { ATRIBUCION_CLIOPATRIA, ATRIBUCION_CSHAPES, AVISO_CSHAPES, CGAZ, CLIOPATRIA, CSHAPES, HBM, OHM } from "./fixturesFronterasHist";

let catalogo = [CGAZ, OHM, CLIOPATRIA, CSHAPES, HBM];
let respuestas: Record<string, unknown>;
let pedidas: string[];
/** Cómo contesta el catálogo: bien, con un 500 o sin llegar a contestar. */
let modoCatalogo: "ok" | "falla" | "retenido" = "ok";
/** La geometría no llega a contestar: como mientras la consulta del mapa reintenta un 400. */
let geomRetenida = false;

function wrapper({ children }: { children: ReactNode }) {
  const cliente = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return <QueryClientProvider client={cliente}>{children}</QueryClientProvider>;
}

beforeEach(() => {
  catalogo = [CGAZ, OHM, CLIOPATRIA, CSHAPES, HBM];
  respuestas = {};
  pedidas = [];
  modoCatalogo = "ok";
  geomRetenida = false;
  vi.stubGlobal("fetch", async (url: string) => {
    pedidas.push(url);
    if (url.startsWith("/api/geom/fuentes")) {
      if (modoCatalogo === "falla") return new Response("{}", { status: 500 });
      if (modoCatalogo === "retenido") return new Promise<Response>(() => {});
      return new Response(JSON.stringify({ fuentes: catalogo, porDefecto: CGAZ.sourceId }));
    }
    if (geomRetenida) return new Promise<Response>(() => {});
    const fuente = new URL(url, "http://x").searchParams.get("cartografia") ?? "";
    if (!(fuente in respuestas)) return new Response("{}", { status: 400 });
    return new Response(JSON.stringify(respuestas[fuente]));
  });
  useAppStore.setState({ nivel: "pais", fuenteFronteras: null, segundaOpinion: null, asOf: null });
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const fc = (features: unknown[], extra: Record<string, unknown> = {}) => ({ type: "FeatureCollection", features, ...extra });
const feature = (props: Record<string, unknown>) => ({ type: "Feature", id: "x", properties: props, geometry: null });

/** Lo que `/api/geom` añade a la colección: la atribución viaja con la geometría. */
const CREDITO_CSHAPES = {
  sourceId: CSHAPES.sourceId,
  nombre: CSHAPES.nombre,
  atribucion: ATRIBUCION_CSHAPES,
  licencia: CSHAPES.licencia,
  licenciaUrl: CSHAPES.licenciaUrl,
  origenUrl: CSHAPES.origenUrl,
  codigoUrl: null,
  aviso: AVISO_CSHAPES,
  noComercial: true,
  shareAlike: true,
  copyleft: true,
  modoTemporal: "intervalo",
};

describe("useFronterasHist", () => {
  it.each(["falla", "retenido"] as const)(
    "catálogo %s: la geometría trae su propia atribución, y el mapa no se queda sin ella",
    async (modo) => {
      modoCatalogo = modo;
      respuestas.cshapes_2_0 = fc([feature({ clave: "cshapes_gw:355" })], { credito: CREDITO_CSHAPES });
      useAppStore.setState({ fuenteFronteras: "cshapes_2_0", asOf: "1938" });
      const { result } = renderHook(() => useFronterasHist(), { wrapper });
      await waitFor(() => expect(result.current.creditos).toHaveLength(1));
      expect(result.current.creditos[0]).toMatchObject({
        sourceId: "cshapes_2_0",
        atribucion: ATRIBUCION_CSHAPES,
        licencia: CSHAPES.licencia,
        licenciaUrl: CSHAPES.licenciaUrl,
        aviso: AVISO_CSHAPES,
        noComercial: true,
        shareAlike: true,
      });
      expect(result.current.estado).toBe("ok");
    },
  );

  it("lo que dice la geometría manda sobre el catálogo: es lo que de verdad se ha servido", async () => {
    respuestas.cshapes_2_0 = fc([feature({ clave: "a" })], { credito: { ...CREDITO_CSHAPES, atribucion: "literal de la respuesta" } });
    useAppStore.setState({ fuenteFronteras: "cshapes_2_0", asOf: "1938" });
    const { result } = renderHook(() => useFronterasHist(), { wrapper });
    await waitFor(() => expect(result.current.creditos[0]?.atribucion).toBe("literal de la respuesta"));
  });

  it("si el catálogo contesta sin ella se sabe enseguida: no hay que esperar a la geometría", async () => {
    catalogo = [CGAZ, OHM, CLIOPATRIA];
    geomRetenida = true;
    useAppStore.setState({ fuenteFronteras: "cshapes_2_0", asOf: "1938" });
    const { result } = renderHook(() => useFronterasHist(), { wrapper });
    await waitFor(() => expect(result.current.estado).toBe("noDisponible"));
  });

  it("con el catálogo caído y la geometría sin contestar todavía no se sabe: no se dice", async () => {
    modoCatalogo = "falla";
    geomRetenida = true;
    useAppStore.setState({ fuenteFronteras: "cshapes_2_0", asOf: "1938" });
    const { result } = renderHook(() => useFronterasHist(), { wrapper });
    await waitFor(() => expect(pedidas.some((u) => u.includes("cartografia=cshapes_2_0"))).toBe(true));
    await act(async () => {
      await new Promise((r) => setTimeout(r, 30));
    });
    expect(result.current.estado).toBe("ok");
  });

  it("catálogo caído y geometría rechazada: no disponible", async () => {
    modoCatalogo = "falla";
    useAppStore.setState({ fuenteFronteras: "cshapes_2_0", asOf: "1938" });
    const { result } = renderHook(() => useFronterasHist(), { wrapper });
    await waitFor(() => expect(result.current.estado).toBe("noDisponible"));
    expect(result.current.creditos).toEqual([]);
  });

  it("con un mapa moderno no pide ninguna geometría ni acredita nada", async () => {
    const { result } = renderHook(() => useFronterasHist(), { wrapper });
    await waitFor(() => expect(pedidas.length).toBeGreaterThan(0));
    expect(pedidas.every((u) => u.startsWith("/api/geom/fuentes"))).toBe(true);
    expect(result.current.creditos).toEqual([]);
    expect(result.current.estado).toBe("ok");
  });

  it("una interpretación se acredita por el catálogo, con su texto literal", async () => {
    respuestas.cliopatria = fc([feature({ clave: "a", nombre: "Roma" })]);
    useAppStore.setState({ fuenteFronteras: "cliopatria", asOf: "100" });
    const { result } = renderHook(() => useFronterasHist(), { wrapper });
    await waitFor(() => expect(result.current.creditos).toHaveLength(1));
    expect(result.current.creditos[0].atribucion).toBe(ATRIBUCION_CLIOPATRIA);
    expect(result.current.interpretacion).toBe(true);
  });

  it("la segunda opinión se pide con el mismo año, y sale en los créditos", async () => {
    respuestas.openhistoricalmap = fc([feature({ clave: "b" })]);
    respuestas.cliopatria = fc([feature({ clave: "a" })]);
    useAppStore.setState({ fuenteFronteras: "cliopatria", segundaOpinion: FUENTE_FRONTERAS_HIST, asOf: "1500" });
    const { result } = renderHook(() => useFronterasHist(), { wrapper });
    await waitFor(() => expect(result.current.geomSegunda).not.toBeNull());
    // Los países, por el camino general (fase 3, C3).
    expect(pedidas).toContain("/api/geom?nivel=0&cartografia=openhistoricalmap&asOf=1500");
    expect(result.current.creditos.map((c) => c.rol)).toEqual(["principal", "segunda"]);
  });

  it("una segunda opinión que no está en el catálogo (flag apagado) no se pide ni se acredita", async () => {
    catalogo = [CGAZ, OHM, CLIOPATRIA];
    respuestas.openhistoricalmap = fc([feature({ clave: "b" })]);
    useAppStore.setState({ fuenteFronteras: FUENTE_FRONTERAS_HIST, segundaOpinion: "cshapes_2_0", asOf: "1900" });
    const { result } = renderHook(() => useFronterasHist(), { wrapper });
    await waitFor(() => expect(result.current.principal).not.toBeNull());
    expect(pedidas.some((u) => u.includes("cshapes"))).toBe(false);
    expect(result.current.segunda).toBeNull();
    expect(result.current.creditos).toEqual([]);
  });

  it("instantánea: la que dice la respuesta, no el año pedido", async () => {
    respuestas.historical_basemaps = fc([feature({ clave: "a", instantanea: 1880 })], { fecha_efectiva: "1880-07-01" });
    useAppStore.setState({ fuenteFronteras: "historical_basemaps", asOf: "1900" });
    const { result } = renderHook(() => useFronterasHist(), { wrapper });
    await waitFor(() => expect(result.current.instantanea).toBe(1880));
    expect(result.current.creditos[0].instantanea).toBe(1880);
    expect(result.current.anio).toBe(1900);
    expect(result.current.estado).toBe("ok");
  });

  it("antes de la primera instantánea el estado lo dice, en vez de un mapa vacío mudo", async () => {
    respuestas.historical_basemaps = fc([], { fecha_efectiva: null });
    useAppStore.setState({ fuenteFronteras: "historical_basemaps", asOf: "-9000" });
    const { result } = renderHook(() => useFronterasHist(), { wrapper });
    await waitFor(() => expect(result.current.estado).toBe("antesDePrimera"));
    expect(result.current.instantanea).toBeNull();
  });

  it("una fuente de intervalos sin unidades ese año tiene su propio estado", async () => {
    respuestas.cshapes_2_0 = fc([]);
    useAppStore.setState({ fuenteFronteras: "cshapes_2_0", asOf: "1500" });
    const { result } = renderHook(() => useFronterasHist(), { wrapper });
    await waitFor(() => expect(result.current.estado).toBe("sinUnidades"));
  });

  it("un enlace a una capa apagada (fuera del catálogo y con 400) no se queda en silencio", async () => {
    catalogo = [CGAZ, OHM, CLIOPATRIA];
    useAppStore.setState({ fuenteFronteras: "cshapes_2_0", asOf: "1900" });
    const { result } = renderHook(() => useFronterasHist(), { wrapper });
    await waitFor(() => expect(result.current.estado).toBe("noDisponible"));
  });

  describe("una segunda opinión que el catálogo no ofrece", () => {
    it("se quita del estado (y de la URL): el selector dice «Ninguna» y no había forma de limpiarla", async () => {
      catalogo = [CGAZ, OHM, CLIOPATRIA];
      useAppStore.setState({ fuenteFronteras: FUENTE_FRONTERAS_HIST, segundaOpinion: "cshapes_2_0", asOf: "1900" });
      renderHook(() => useSegundaOpinionVigente(), { wrapper });
      await waitFor(() => expect(useAppStore.getState().segundaOpinion).toBeNull());
    });

    it("una que sí ofrece se queda", async () => {
      useAppStore.setState({ fuenteFronteras: FUENTE_FRONTERAS_HIST, segundaOpinion: "cshapes_2_0", asOf: "1900" });
      renderHook(() => useSegundaOpinionVigente(), { wrapper });
      await waitFor(() => expect(pedidas.length).toBeGreaterThan(0));
      await act(async () => {
        await new Promise((r) => setTimeout(r, 20));
      });
      expect(useAppStore.getState().segundaOpinion).toBe("cshapes_2_0");
    });

    it("sin catálogo no se toca: no saber no es lo mismo que no estar", async () => {
      modoCatalogo = "falla";
      useAppStore.setState({ fuenteFronteras: FUENTE_FRONTERAS_HIST, segundaOpinion: "cshapes_2_0", asOf: "1900" });
      renderHook(() => useSegundaOpinionVigente(), { wrapper });
      await waitFor(() => expect(pedidas.length).toBeGreaterThan(0));
      await act(async () => {
        await new Promise((r) => setTimeout(r, 20));
      });
      expect(useAppStore.getState().segundaOpinion).toBe("cshapes_2_0");
    });
  });

  it("en otro nivel la fuente guardada no está pintando nada: no se acredita", async () => {
    respuestas.cliopatria = fc([feature({ clave: "a" })]);
    useAppStore.setState({ nivel: "ccaa", fuenteFronteras: "cliopatria", asOf: "1500" });
    const { result } = renderHook(() => useFronterasHist(), { wrapper });
    await act(async () => {
      await new Promise((r) => setTimeout(r, 20));
    });
    expect(result.current.creditos).toEqual([]);
    expect(result.current.estado).toBe("ok");
    expect(pedidas.some((u) => u.includes("cartografia=cliopatria"))).toBe(false);
  });
});
