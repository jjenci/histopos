/**
 * Con el dominio histórico APAGADO por `NEXT_PUBLIC_DOMINIOS_APAGADOS`, la aplicación no pide
 * nada suyo (generalización, fase 2, E17): ninguna URL de `/api/hist` ni de su medida `gobierno`, que
 * con él apagado `proxy.ts` responde con 404. Las cartografías históricas se siguen dibujando (su
 * geometría sale de `/api/geom`), sin el eje de años del dominio ni la lente Gobierno.
 *
 * Montado lo mismo que con el electoral apagado (`_montajeApagado.tsx`): el pipeline, el shell,
 * la cabecera, el mapa, la cinta, el Inspector, la Tabla, las Series y el Gestor. En el
 * aterrizaje, en el mapa de OpenHistoricalMap de 1900 y en el de una interpretación (Cliopatria,
 * 1500), con un país seleccionado y, rancias (de una vista guardada con el dominio encendido y
 * puesta tal cual en el store), la lente Gobierno y las secciones históricas del Inspector. Y lo
 * que pide por su cuenta aunque nadie de la interfaz se lo pida hoy con el dominio apagado: quién
 * gobierna (`useCeldasDeUnidades` con la lente Gobierno, que con el dominio apagado no está en el catálogo; el mapa ya cambia la lente Gobierno rancia por el mapa político) y la
 * ficha con que se traduce un enlace viejo al mapa histórico (`sel=Q…`).
 */
import { renderHook } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ReactNode } from "react";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { instalarRedDoble, trasCalma } from "@/lib/__tests__/_redDoble";
import type { InspectorItem } from "@/lib/core/inspectorFields";
import { cargarAplicacion, pedidasDelDominio, type Aplicacion } from "./_montajeApagado";

vi.mock("@/components/ElectionMap", () => ({ default: () => <div data-testid="mapa-doble" /> }));
vi.mock("@tanstack/react-virtual", () => ({
  useVirtualizer: ({ count }: { count: number }) => ({
    getTotalSize: () => count * 28,
    getVirtualItems: () => Array.from({ length: count }, (_, i) => ({ index: i, start: i * 28, size: 28, key: i })),
    scrollToIndex: () => {},
    measureElement: () => {},
  }),
}));

/** Lo histórico que ninguna vista puede pedir. */
const HISTORICO = /^\/api\/(hist|gobierno)(\?|$|\/)/;

/** Rancias: las secciones históricas del Inspector (Gobierno y Pertenencias). */
const ITEMS_INSPECTOR: InspectorItem[] = [
  { tipo: "relacion", relacion: "inferiores" },
  { tipo: "relacion", relacion: "gobierno" },
  { tipo: "relacion", relacion: "pertenencias" },
];

/** Un mapa histórico de `fuente` en `asOf`, con la lente Gobierno rancia y Francia seleccionada. */
function mapaHistorico(fuente: string, asOf: string) {
  return (a: Aplicacion) => {
    a.useAppStore.setState({
      nivel: "pais",
      fuenteFronteras: fuente,
      asOf,
      lens: { kind: "gobierno" } as never,
      inspectorPresetManual: true,
      inspectorItems: ITEMS_INSPECTOR,
      vistaUrlPendiente: false,
    });
    a.useAppStore.getState().select("FRA");
  };
}

const ESCENARIOS: Array<{ id: string; preparar(a: Aplicacion): void }> = [
  { id: "aterrizaje", preparar: (a) => a.useAppStore.setState({ vistaUrlPendiente: false }) },
  { id: "openhistoricalmap 1900 · lente Gobierno", preparar: mapaHistorico("openhistoricalmap", "1900") },
  { id: "cliopatria 1500 · lente Gobierno", preparar: mapaHistorico("cliopatria", "1500") },
  {
    id: "la lente Gobierno en el mapa de hoy, con un año en la cinta",
    preparar(a) {
      a.useAppStore.setState({
        nivel: "pais",
        lens: { kind: "gobierno" } as never,
        anioEje: 1990,
        inspectorPresetManual: true,
        inspectorItems: ITEMS_INSPECTOR,
        vistaUrlPendiente: false,
      });
      a.useAppStore.getState().select("FRA");
    },
  },
];

let a: Aplicacion;

beforeAll(async () => {
  a = await cargarAplicacion("historico");
}, 120_000);

afterEach(() => {
  vi.unstubAllGlobals();
  a.reiniciar();
});

afterAll(() => {
  vi.unstubAllEnvs();
  vi.resetModules();
});

describe("con el dominio histórico apagado no se pide nada suyo", () => {
  it("el build no lo tiene", () => {
    expect(a.REGISTRO.encendido("historico")).toBe(false);
    expect(a.REGISTRO.encendido("electoral")).toBe(true);
  });

  it.each(ESCENARIOS.map((e) => [e.id, e] as const))(
    "%s",
    async (_id, escenario) => {
      escenario.preparar(a);
      const { red, errores, desmontar } = await a.montar();
      try {
        const pedidas = red.pedidas();
        expect(pedidas.some((u) => u.startsWith("/api/geom")), pedidas.join("\n")).toBe(true);
        expect({
          historicas: pedidas.filter((u) => HISTORICO.test(u)),
          delManifiesto: pedidasDelDominio(a, "historico", pedidas),
          errores,
        }).toEqual({ historicas: [], delManifiesto: [], errores: [] });
      } finally {
        desmontar();
      }
    },
    60_000,
  );

  it("quién gobierna no se pide aunque se lo pidan", async () => {
    const { useCeldasDeUnidades } = await import("@/lib/query/useCeldasDeUnidades");
    const { catalogo } = await import("@/lib/core/medida");
    const red = instalarRedDoble();
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const wrapper = ({ children }: { children: ReactNode }) => (
      <QueryClientProvider client={qc}>{children}</QueryClientProvider>
    );
    // Con el dominio apagado su lente no está en el catálogo: sin lente que pinte por unidad, nada que pedir.
    expect(catalogo().lente("gobierno") ?? null).toBeNull();
    const { result, unmount } = renderHook(
      () => useCeldasDeUnidades(catalogo().lente("gobierno")?.deUnidades ?? null, ["pais:FRA"], "1900-01-01"),
      { wrapper },
    );
    await trasCalma(qc);
    // Lo que el hook pide para saber dónde pedir (la jerarquía, que el mapa ya tiene) no es del dominio;
    // ni su medida `gobierno` en `/api/datos`.
    expect(red.pedidas().filter((u) => u.includes("gobierno"))).toEqual([]);
    expect(result.current.porToken.size).toBe(0);
    unmount();
    qc.clear();
  });

  it("un enlace viejo al mapa histórico (`sel=Q…`) no pide la ficha de la entidad", async () => {
    const { canonizarSelHist } = await import("@/lib/vista/selHistLegado");
    const fetchFn = vi.fn<typeof fetch>();
    await expect(canonizarSelHist("Q142", "1900", fetchFn)).resolves.toBeNull();
    expect(fetchFn).not.toHaveBeenCalled();
  });
});
