/**
 * Con el dominio electoral APAGADO, ningún consumidor del contrato del punto único lanza al leer
 * filas sin el bloque electoral (generalización, fase 2, E9). El contrato (`TerritoryData`,
 * `lib/query/contratoVista.ts`) declara filas neutras (`Fila`): quien lee `partidos`, `ganador` o
 * `participacion` pregunta antes `esResultado`, y los partidos de la elección van en la extensión
 * del dominio, que con él apagado no está.
 *
 * Se apaga como en producción: con `NEXT_PUBLIC_DOMINIOS_APAGADOS` y los módulos recién cargados
 * (el registro lee la variable al cargarse). La vista es la del mundo por países con un indicador
 * (la población), puesta en el contexto del punto único tal cual: filas sin bloque electoral, como
 * las que ya da un agregado con el electoral apagado (E8) y las que darán los productores neutros
 * (E10). Sobre ella se montan el mapa (con el cursor sobre un país), la Tabla y el Inspector (un
 * país enfocado y un grupo de dos países fijado).
 *
 * Lo único simulado: MapLibre, que no arranca en jsdom (el doble de `ElectionMap` guarda sus props
 * para mover el cursor por él); el virtualizador de la Tabla, que en jsdom no ve filas; y dos
 * hooks que piden a rutas sin doble con reintentos propios (`useCeldasDeUnidades` de la lente Gobierno, `useFronterasHist`),
 * como en `components/__tests__/mismoValor.test.tsx`. La red es el doble de los dorados.
 */
import { act, cleanup, render, screen, within } from "@testing-library/react";
import { conColumnas } from "@/lib/__tests__/_columnas";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { Component, type ComponentType, type ReactNode } from "react";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import type { Fila } from "@/lib/core/fila";
import type { TerritoryData } from "@/lib/query/contratoVista";
import type { GeoFeatureCollection, SelectionGroup } from "@/lib/types";
import { instalarRedDoble, trasCalma } from "@/lib/__tests__/_redDoble";

const mapa = vi.hoisted(() => ({ props: null as null | { onHoverFeature?: (c: string | null, p?: { x: number; y: number }) => void } }));

vi.mock("@/components/ElectionMap", () => ({
  default: (props: typeof mapa.props) => {
    mapa.props = props;
    return <div data-testid="mapa-doble" />;
  },
}));
vi.mock("@tanstack/react-virtual", () => ({
  useVirtualizer: ({ count }: { count: number }) => ({
    getTotalSize: () => count * 28,
    getVirtualItems: () => Array.from({ length: count }, (_, i) => ({ index: i, start: i * 28, size: 28, key: i })),
    scrollToIndex: () => {},
    measureElement: () => {},
  }),
}));
vi.mock("@/lib/query/useCeldasDeUnidades", () => ({
  useCeldasDeUnidades: () => ({ porToken: new Map(), cargando: false, error: null }),
}));
vi.mock("@/lib/query/useFronterasHist", () => ({
  useFronterasHist: () => ({ principal: null, segunda: null, creditos: [], estado: "ok", geomSegunda: null }),
  useSegundaOpinionVigente: () => {},
}));

/** Los países de la vista: código, nombre y población. */
const PAISES: ReadonlyArray<[string, string, number]> = [
  ["FRA", "Francia", 68_000_000],
  ["PRT", "Portugal", 10_400_000],
  ["ITA", "Italia", 59_000_000],
];
const METRICA = { kind: "indicador", codigo: "poblacion" } as const;

/** Lo que se carga con los módulos recién leídos (y el electoral apagado). */
let m: {
  useAppStore: typeof import("@/lib/store").useAppStore;
  TerritoryDataContext: typeof import("@/lib/query/useTerritoryData").TerritoryDataContext;
  MapCanvas: ComponentType;
  TablaPanel: ComponentType;
  InspectorPanel: ComponentType;
  esResultado: typeof import("@/lib/dominios/electoral/tipos").esResultado;
  partidosDeVista: typeof import("@/lib/dominios/electoral/vista").partidosDeVista;
  medidasDeVista: typeof import("@/lib/core/vista").medidasDeVista;
  catalogo: typeof import("@/lib/core/medida").catalogo;
  REGISTRO: typeof import("@/lib/dominios/registro").REGISTRO;
  inicial: ReturnType<typeof import("@/lib/store").useAppStore.getState>;
};

beforeAll(async () => {
  vi.stubEnv("NEXT_PUBLIC_DOMINIOS_APAGADOS", "electoral");
  vi.resetModules();
  const store = await import("@/lib/store");
  m = {
    useAppStore: store.useAppStore,
    TerritoryDataContext: (await import("@/lib/query/useTerritoryData")).TerritoryDataContext,
    MapCanvas: (await import("@/components/map/MapCanvas")).default,
    TablaPanel: (await import("@/components/panels/TablaPanel")).default,
    InspectorPanel: (await import("@/components/panels/InspectorPanel")).default,
    esResultado: (await import("@/lib/dominios/electoral/tipos")).esResultado,
    partidosDeVista: (await import("@/lib/dominios/electoral/vista")).partidosDeVista,
    medidasDeVista: (await import("@/lib/core/vista")).medidasDeVista,
    catalogo: (await import("@/lib/core/medida")).catalogo,
    REGISTRO: (await import("@/lib/dominios/registro")).REGISTRO,
    inicial: store.useAppStore.getState(),
  };
}, 60_000);

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  m.useAppStore.setState(m.inicial, true);
  mapa.props = null;
});

afterAll(() => {
  vi.unstubAllEnvs();
  vi.resetModules();
});

/** Un cuadrado de 1° en la columna `i`: la geometría no importa, solo que haya una por país. */
function cuadrado(i: number): GeoJSON.Polygon {
  return { type: "Polygon", coordinates: [[[i, 0], [i + 1, 0], [i + 1, 1], [i, 1], [i, 0]]] };
}

/** La vista del mundo por países con la población: filas neutras, sin bloque electoral. */
function vistaDePaises(): TerritoryData {
  const items: Fila[] = PAISES.map(([clave, nombre, poblacion], i) => conColumnas({
    id: i + 1,
    clave,
    nombre,
    indicadores: { poblacion },
  }));
  const geom: GeoFeatureCollection = {
    type: "FeatureCollection",
    features: PAISES.map(([clave, nombre], i) => ({
      type: "Feature",
      id: clave,
      properties: { clave, nombre },
      geometry: cuadrado(i),
    })),
  };
  return {
    geom,
    items,
    itemsBase: items,
    medidas: m.medidasDeVista(METRICA),
    loading: false,
    error: null,
    fusionesAplicadas: [],
    reasignacionesAplicadas: [],
    reasignacionesPendientes: new Map(),
    padresGeom: null,
    // Con el electoral apagado, ninguna extensión suya.
    extensiones: {},
    filasNivel: () => [],
    nivelesConFilas: [],
    paisItems: items,
    paisGeomEf: geom,
    ambitoDivision: null,
    paisAfectado: false,
  };
}

/** Lo que lanza un componente al pintar: sin límite de error, React lo tragaría como un fallo suelto. */
class Atrapa extends Component<{ errores: Error[]; children: ReactNode }, { error: Error | null }> {
  state = { error: null as Error | null };
  static getDerivedStateFromError(error: Error) {
    return { error };
  }
  componentDidCatch(error: Error) {
    this.props.errores.push(error);
  }
  render() {
    return this.state.error ? <p>error</p> : this.props.children;
  }
}

/** Monta `ui` en la vista de países con el estado `extra` y espera a que la red se calme. */
async function montar(ui: ReactNode, extra: Record<string, unknown> = {}) {
  m.useAppStore.setState({
    nivel: "pais",
    drillPath: [],
    fuenteFronteras: null,
    asOf: null,
    lens: { kind: "politico" },
    dato: { ...m.inicial.dato, metrica: METRICA },
    datosSeleccion: [{ ...m.inicial.dato, metrica: METRICA }],
    datoEnMapa: 0,
    vistaUrlPendiente: false,
    ...extra,
  });
  const red = instalarRedDoble();
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const errores: Error[] = [];
  const vista = vistaDePaises();
  const r = render(
    <QueryClientProvider client={qc}>
      <m.TerritoryDataContext.Provider value={vista}>
        <Atrapa errores={errores}>{ui}</Atrapa>
      </m.TerritoryDataContext.Provider>
    </QueryClientProvider>,
  );
  await trasCalma(qc);
  return { ...r, qc, red, errores, vista };
}

describe("vista sin el dominio electoral", () => {
  it("el electoral está apagado y la vista no lleva nada suyo", () => {
    expect(m.REGISTRO.encendido("electoral")).toBe(false);
    expect(m.catalogo().medida("resultado")).toBeNull();
    const vista = vistaDePaises();
    expect(vista.items.some(m.esResultado)).toBe(false);
    expect(m.partidosDeVista(vista)).toEqual([]);
    expect(vista.medidas).toEqual([{ clave: "ind:poblacion", medida: METRICA, dominio: null }]);
  });

  it("el mapa y el hover sobre un país con un indicador", async () => {
    const { errores, container } = await montar(<m.MapCanvas />);
    expect(errores).toEqual([]);
    expect(screen.getByTestId("mapa-doble")).toBeTruthy();
    // El cursor sobre Francia: la ficha se construye con la fila sin bloque.
    act(() => mapa.props?.onHoverFeature?.("FRA", { x: 10, y: 10 }));
    expect(errores).toEqual([]);
    const ficha = within(container).getByTestId("map-tooltip");
    expect(ficha.textContent).toContain("Francia");
  });

  it("la Tabla", async () => {
    const { errores } = await montar(<m.TablaPanel />);
    expect(errores).toEqual([]);
    for (const [, nombre] of PAISES) expect(screen.getAllByText(nombre).length).toBeGreaterThan(0);
  });

  it("el Inspector con un país enfocado", async () => {
    const { errores, container } = await montar(<m.InspectorPanel />, { selectedCodigo: "FRA" });
    expect(errores).toEqual([]);
    expect(container.textContent).toContain("Francia");
  });

  // Las secciones del Inspector son de su dominio (fase 2, E12): la de la última elección no sale
  // aunque la selección la lleve (una guardada de antes), y no se pide nada electoral; la del
  // Gobierno, del histórico, sí, con su «beta».
  it("el Inspector de la vista Política sin el electoral: Gobierno sí, la última elección no", async () => {
    const { errores, red } = await montar(<m.InspectorPanel />, {
      selectedCodigo: "FRA",
      inspectorPresetId: "politica",
      inspectorPresetManual: true,
      inspectorItems: [
        { tipo: "relacion", relacion: "gobierno" },
        { tipo: "relacion", relacion: "ultima_eleccion" },
        { tipo: "relacion", relacion: "escanos" },
      ],
    });
    expect(errores).toEqual([]);
    const gobierno = screen.getByTestId("inspector-seccion-gobierno");
    expect(within(gobierno).getByText("beta")).toBeDefined();
    expect(screen.queryByTestId("inspector-seccion-ultima_eleccion")).toBeNull();
    expect(screen.queryByTestId("inspector-seccion-escanos")).toBeNull();
    expect(red.pedidas().filter((u) => /^\/api\/(results|elections|simulador-baseline)/.test(u))).toEqual([]);
  });

  it("el Inspector con un grupo de dos países fijado (su agregado no lleva bloque)", async () => {
    const grupo: SelectionGroup = {
      id: "g-sin", label: "Dos países", color: "#1f77b4",
      miembros: [{ nivel: "pais", codigo: "FRA" }, { nivel: "pais", codigo: "PRT" }],
    };
    const { errores, container } = await montar(<m.InspectorPanel />, {
      selectionGroups: [grupo],
      inspectorFocoGrupoId: grupo.id,
    });
    expect(errores).toEqual([]);
    expect(container.textContent).toContain("Dos países");
  });
});
