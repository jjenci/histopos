/**
 * Con el dominio electoral APAGADO, los hooks que piden sus rutas no piden aunque quien los llame
 * se lo pida (fase 2, E17): la base de la simulación (`useBaseSimulacion`, la de la vista o la de
 * otra elección; hasta P7b, `useSimuladorBaseline`) y los resultados de las piezas movidas por el
 * escenario (`useMovidos` con `electoral: true`, como lo llama la base ajustada). Hoy ningún consumidor les llega con el
 * dominio apagado (`dominioApagado.test.tsx`); esto fija la guarda de cada uno en aislamiento.
 *
 * Se apaga como en producción: con la variable y los módulos recién cargados. La red es el doble
 * de los dorados, que anota todo lo pedido.
 */
import { renderHook, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ReactNode } from "react";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import type { GeoFeatureCollection, HierarchyData, UbicacionReasignada } from "@/lib/types";
import { instalarRedDoble, trasCalma } from "@/lib/__tests__/_redDoble";
import { sembrarJerarquia } from "@/lib/__tests__/_jerarquia";

type GeoFeature = GeoFeatureCollection["features"][number];

const ES = "generales-2023-07-23";

/** La jerarquía mínima de Burgos y Álava (la de `useMovidos.test.tsx`). */
const JERARQUIA: HierarchyData = {
  niveles: [
    { key: "nacion", depth: -1, entityType: "nacion", labelSing: "País", labelPlur: "Países" },
    { key: "ccaa", depth: 0, entityType: "ca", labelSing: "CCAA", labelPlur: "CCAA" },
    { key: "provincia", depth: 1, entityType: "provincia", labelSing: "Prov", labelPlur: "Provs" },
    // Por su clave y por el camino general (fase 3, C7: `porEntidad`, que marca `/api/hierarchy`).
    { key: "municipio", depth: 2, entityType: "municipio", labelSing: "Muni", labelPlur: "Munis", porEntidad: true },
  ],
  edges: [
    { hijoCodigo: "09", hijoNivel: "provincia", padreCodigo: "08", padreNivel: "ccaa" },
    { hijoCodigo: "01", hijoNivel: "provincia", padreCodigo: "16", padreNivel: "ccaa" },
    { hijoCodigo: "08", hijoNivel: "ccaa", padreCodigo: "ES", padreNivel: "nacion" },
    { hijoCodigo: "16", hijoNivel: "ccaa", padreCodigo: "ES", padreNivel: "nacion" },
  ],
  raiz: { codigo: "ES", nombre: "España", nivel: "nacion" },
};

const cuadrado = (codigo: string, x: number, props: Record<string, unknown> = {}): GeoFeature => ({
  type: "Feature",
  id: codigo,
  properties: { clave: codigo, nombre: codigo, ...props },
  geometry: { type: "Polygon", coordinates: [[[x, 0], [x + 1, 0], [x + 1, 1], [x, 1], [x, 0]]] },
});

/**
 * Treviño (09001), de Burgos a Álava: una pieza que se pide en el ámbito de su origen. Su origen, el que
 * guarda el diálogo (su padre servido): desde la fase 3 (C7) ya no se corta su código.
 */
const TREVINO: UbicacionReasignada = {
  id: "r-trevino",
  hijo: { nivel: "municipio", codigo: "09001" },
  padre: { nivel: "provincia", codigo: "01" },
  origen: { nivel: "provincia", codigo: "09" },
};

let m: {
  useAppStore: typeof import("@/lib/store").useAppStore;
  useBaseSimulacion: typeof import("@/lib/dominios/electoral/useSimulacion").useBaseSimulacion;
  useMovidos: typeof import("@/lib/query/useMovidos").useMovidos;
  useHierarchy: typeof import("@/lib/query/useHierarchy").useHierarchy;
  REGISTRO: typeof import("@/lib/dominios/registro").REGISTRO;
  inicial: ReturnType<typeof import("@/lib/store").useAppStore.getState>;
};

beforeAll(async () => {
  vi.stubEnv("NEXT_PUBLIC_DOMINIOS_APAGADOS", "electoral");
  vi.resetModules();
  const store = await import("@/lib/store");
  m = {
    useAppStore: store.useAppStore,
    useBaseSimulacion: (await import("@/lib/dominios/electoral/useSimulacion")).useBaseSimulacion,
    useMovidos: (await import("@/lib/query/useMovidos")).useMovidos,
    useHierarchy: (await import("@/lib/query/useHierarchy")).useHierarchy,
    REGISTRO: (await import("@/lib/dominios/registro")).REGISTRO,
    inicial: store.useAppStore.getState(),
  };
}, 60_000);

afterEach(() => {
  vi.unstubAllGlobals();
  m.useAppStore.setState(m.inicial, true);
});

afterAll(() => {
  vi.unstubAllEnvs();
  vi.resetModules();
});

function cliente() {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={qc}>{children}</QueryClientProvider>
  );
  return { qc, wrapper };
}

describe("con el electoral apagado, las guardas de los hooks", () => {
  it("el registro está sin el electoral", () => {
    expect(m.REGISTRO.encendido("electoral")).toBe(false);
  });

  it("la base de la simulación no se pide, ni la de la vista ni la de otra elección", async () => {
    m.useAppStore.setState({ eleccionId: ES, eleccionActiva: null, nivel: "provincia" });
    const red = instalarRedDoble();
    const { qc, wrapper } = cliente();
    const { unmount } = renderHook(
      () => {
        m.useBaseSimulacion();
        m.useBaseSimulacion(true, { eleccionId: "generales-2019-11-10" });
      },
      { wrapper },
    );
    await trasCalma(qc);
    // Solo la jerarquía del núcleo (de ella sale el nivel de la base), que cualquier vista ya ha pedido;
    // nada del dominio.
    expect(red.pedidas().filter((u) => !u.startsWith("/api/ubicaciones?"))).toEqual([]);
    unmount();
    qc.clear();
  });

  it("las piezas movidas no piden resultados aunque se pidan con `electoral: true`", async () => {
    m.useAppStore.setState({ eleccionId: ES, reasignaciones: [TREVINO], virtuales: [], anioVigente: null });
    const red = instalarRedDoble();
    const { qc, wrapper } = cliente();
    sembrarJerarquia(qc, JERARQUIA);
    // La geometría del origen, con la clave del drill (la del cargador genérico): el item sale de ella.
    qc.setQueryData(["geom", "3", "09", null, null], {
      type: "FeatureCollection",
      features: [cuadrado("09001", 0, { padre: "09" })],
    } satisfies GeoFeatureCollection);
    const { result, unmount } = renderHook(
      () => m.useMovidos(m.useHierarchy().afectados, { electoral: true, enriquecer: false }),
      { wrapper },
    );
    await waitFor(() => expect(result.current.listo).toBe(true));
    await trasCalma(qc);
    // El hook trabajó (la pieza movida está), pero sin resultados: de la geometría.
    expect(result.current.items.has("09001")).toBe(true);
    expect(red.pedidas().filter((u) => u.startsWith("/api/results"))).toEqual([]);
    unmount();
    qc.clear();
  });
});
