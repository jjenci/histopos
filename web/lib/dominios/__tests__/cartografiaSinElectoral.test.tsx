/**
 * Con el dominio electoral APAGADO, el núcleo no nombra las circunscripciones (fase 3, C13): son la
 * cartografía que aporta el módulo (`Dominio.cartografia`), y sin él no hay nivel que colgar de
 * ningún país ni cartografía que pedir. Con una elección de fuera activa en el store (`paisEleccion`,
 * una vista rancia) y la vista por circunscripciones (`n=circunscripcion`, un enlace de antes), la
 * jerarquía no tiene ese nivel, el punto único no pide la geometría de ninguna cartografía de dominio
 * y el servidor no sirve la cartografía electoral (400, como una desconocida).
 *
 * Se apaga como en producción: con la variable y los módulos recién cargados.
 */
import { renderHook, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ReactNode } from "react";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { instalarRedDoble, trasCalma } from "@/lib/__tests__/_redDoble";
import { sembrarJerarquia, JERARQUIA_GRABADA } from "@/lib/__tests__/_jerarquia";
import { CLAVE_PAIS } from "@/lib/__tests__/_paisesPorClave";

const BT = "de-bundestag-2025-02-23";

let m: {
  useAppStore: typeof import("@/lib/store").useAppStore;
  useHierarchy: typeof import("@/lib/query/useHierarchy").useHierarchy;
  useTerritoryDataDe: typeof import("@/lib/query/useTerritoryData").useTerritoryDataDe;
  REGISTRO: typeof import("@/lib/dominios/registro").REGISTRO;
  lectorDeCartografia: typeof import("@/lib/dominios/servidor").lectorDeCartografia;
  inicial: ReturnType<typeof import("@/lib/store").useAppStore.getState>;
};

beforeAll(async () => {
  vi.stubEnv("NEXT_PUBLIC_DOMINIOS_APAGADOS", "electoral");
  vi.resetModules();
  const store = await import("@/lib/store");
  m = {
    useAppStore: store.useAppStore,
    useHierarchy: (await import("@/lib/query/useHierarchy")).useHierarchy,
    useTerritoryDataDe: (await import("@/lib/query/useTerritoryData")).useTerritoryDataDe,
    REGISTRO: (await import("@/lib/dominios/registro")).REGISTRO,
    lectorDeCartografia: (await import("@/lib/dominios/servidor")).lectorDeCartografia,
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
  sembrarJerarquia(qc, JERARQUIA_GRABADA);
  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={qc}>{children}</QueryClientProvider>
  );
  return { qc, wrapper };
}

const ALEMANIA = { nivel: "pais", codigo: CLAVE_PAIS.DEU };

describe("con el electoral apagado, ninguna cartografía de dominio", () => {
  it("el registro no tiene ninguna, y ningún nivel es de una", () => {
    expect(m.REGISTRO.cartografias).toEqual([]);
    expect(m.REGISTRO.cartografiaDeNivel("circunscripcion")).toBeNull();
  });

  it("la jerarquía no cuelga las circunscripciones de Alemania, ni con una elección de fuera en el store", async () => {
    m.useAppStore.setState({
      eleccionId: BT, paisEleccion: [CLAVE_PAIS.DEU, "DEU", "DE"], nivel: "circunscripcion", drillPath: [ALEMANIA],
    });
    const red = instalarRedDoble();
    const { qc, wrapper } = cliente();
    const { result, unmount } = renderHook(() => m.useHierarchy(), { wrapper });
    await waitFor(() => expect(result.current.isLoading).toBe(false));
    const h = result.current.hierarchy;
    expect(h.level("circunscripcion")).toBeNull();
    expect(h.levels.some((l) => l.cartografia)).toBe(false);
    expect(h.childLevel("pais", CLAVE_PAIS.DEU)).not.toBe("circunscripcion");
    await trasCalma(qc);
    expect(red.pedidas().filter((u) => u.includes("cartografia=electoral"))).toEqual([]);
    unmount();
    qc.clear();
  });

  it("el punto único no pide ninguna cartografía de dominio en la vista por circunscripciones", async () => {
    m.useAppStore.setState({ eleccionId: BT, paisEleccion: [CLAVE_PAIS.DEU], vistaUrlPendiente: false });
    const red = instalarRedDoble();
    const { qc, wrapper } = cliente();
    const { unmount } = renderHook(
      () =>
        m.useTerritoryDataDe({
          eleccionId: BT, nivel: "circunscripcion", drillPath: [ALEMANIA], expandidas: [], colapsadas: [],
          viewportBbox: null, modoLibre: false, fuenteFronteras: null, asOf: null, selectionGroups: [],
          autocompletar: true, fusiones: [], fusionesVisibles: true, vistaUrlPendiente: false, vuelta: 1, tier: 1,
        }),
      { wrapper },
    );
    await trasCalma(qc);
    const pedidas = red.pedidas();
    expect(pedidas.filter((u) => /cartografia=electoral|nivel=circunscripcion/.test(u))).toEqual([]);
    unmount();
    qc.clear();
  });

  it("el servidor no tiene lector para la cartografía electoral (400 en `/api/geom`)", () => {
    expect(m.lectorDeCartografia(`electoral:${BT}:1`)).toBeUndefined();
    // Las del catálogo siguen siendo del catálogo.
    expect(m.lectorDeCartografia("geoboundaries_cgaz")).toBeNull();
  });
});
