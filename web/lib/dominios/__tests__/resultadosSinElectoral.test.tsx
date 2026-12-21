/**
 * Con el dominio electoral APAGADO, lo que antes preguntaba al binario «elecciones» / «datos» de
 * la interfaz no pide resultados (generalización, fase 2, E16): el punto
 * único (`useTerritoryData`, con las piezas movidas y la baseline del simulador) pregunta al módulo
 * si se mira un resultado (`useResultadoActivo`) y qué escenario se resuelve
 * (`useEscenarioEfectivo`), y con el dominio apagado nada es suyo, ni una vista guardada con el
 * resultado electoral y un escenario activo (rancia: puesta tal cual en el store).
 *
 * Se apaga como en producción: con `NEXT_PUBLIC_DOMINIOS_APAGADOS` y los módulos recién cargados
 * (el registro lee la variable al cargarse). La red es el doble de los dorados.
 *
 * El desglose (`useUbicacionesInferiores`) y los miembros de fuera del nivel
 * (`useMiembrosExternos`), que aún enumeraban las hijas con `/api/results`, y el resto de la
 * aplicación montada, en `dominioApagado.test.tsx` (E17).
 */
import { renderHook } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ReactNode } from "react";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import type { Nivel } from "@/lib/store/types";
import { versionDePrueba } from "@/lib/dominios/electoral/__tests__/_version";
import { instalarRedDoble, trasCalma } from "@/lib/__tests__/_redDoble";

const ELECTORAL = /^\/api\/(results|elections|simulador-baseline)(\?|$)/;

const SIM = versionDePrueba({
  id: "sim-rancio", label: "Swing", eleccionId: "congreso-2023-07-23", method: "dhondt", umbralPct: 3,
});

/** Lo que se carga con los módulos recién leídos (y el electoral apagado). */
let m: {
  useAppStore: typeof import("@/lib/store").useAppStore;
  useTerritoryData: typeof import("@/lib/query/useTerritoryData").useTerritoryData;
  useResultadoActivo: typeof import("@/lib/dominios/electoral/useResultadoActivo").useResultadoActivo;
  useEscenarioEfectivo: typeof import("@/lib/dominios/electoral/useEscenarioEfectivo").useEscenarioEfectivo;
  REGISTRO: typeof import("@/lib/dominios/registro").REGISTRO;
  inicial: ReturnType<typeof import("@/lib/store").useAppStore.getState>;
};

beforeAll(async () => {
  vi.stubEnv("NEXT_PUBLIC_DOMINIOS_APAGADOS", "electoral");
  vi.resetModules();
  const store = await import("@/lib/store");
  m = {
    useAppStore: store.useAppStore,
    useTerritoryData: (await import("@/lib/query/useTerritoryData")).useTerritoryData,
    useResultadoActivo: (await import("@/lib/dominios/electoral/useResultadoActivo")).useResultadoActivo,
    useEscenarioEfectivo: (await import("@/lib/dominios/electoral/useEscenarioEfectivo")).useEscenarioEfectivo,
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

describe("con el electoral apagado, el punto único no pide resultados", () => {
  it("el registro está sin el electoral", () => {
    expect(m.REGISTRO.encendido("electoral")).toBe(false);
  });

  it.each<Nivel>(["provincia", "ccaa", "municipio"])(
    "una vista rancia con el resultado y un escenario activo, en %s: ni resultados ni baseline",
    async (nivel) => {
      m.useAppStore.setState({
        dato: { ...m.inicial.dato, metrica: { kind: "resultado" } as never },
        lens: { kind: "ganador" } as never,
        nivel,
        drillPath: nivel === "municipio" ? [{ nivel: "provincia", codigo: "28" }] : [],
        simVersions: [SIM],
        activeVersionId: SIM.id,
        vistaUrlPendiente: false,
      });
      const red = instalarRedDoble();
      const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
      const wrapper = ({ children }: { children: ReactNode }) => (
        <QueryClientProvider client={qc}>{children}</QueryClientProvider>
      );
      const { result, unmount } = renderHook(
        () => {
          m.useTerritoryData();
          return { resultado: m.useResultadoActivo(), escenario: m.useEscenarioEfectivo() };
        },
        { wrapper },
      );
      await trasCalma(qc);
      expect(result.current.resultado).toBe(false);
      expect(result.current.escenario.activeVersion).toBeNull();
      expect(red.pedidas().filter((u) => ELECTORAL.test(u))).toEqual([]);
      unmount();
      qc.clear();
    },
    30_000,
  );
});
