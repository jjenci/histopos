/**
 * Productores neutros (generalización, fase 2, E10; ELL-57, UI-09, ELL-62): las filas que no vienen
 * de un resultado electoral son filas NEUTRAS (`Fila`, `lib/core/fila.ts`): identidad y valores
 * generales, sin el bloque electoral, ni siquiera vacío. Hasta ahora los países del mapa mundial,
 * las identidades desde la geometría (`itemsDesdeGeom`), las virtuales del escenario, el mundo de
 * Tabla y Series (`itemMundo`) y la fila que la Tabla fabrica para editar un agregado llevaban
 * `ganador: null, partidos: [], participacion: null`.
 *
 * «Hecho cuando» de la fase: el mundo por países con un indicador no fabrica items con `ganador`
 * ni `partidos`. Aquí, con el punto único REAL (`TerritoryDataProvider`) y la red doblada
 * (`_redDoble.ts`):
 *  · con un indicador y sin dato (el aterrizaje), ninguna fila de la vista lleva `ganador`,
 *    `partidos` ni `participacion`, ni como clave; y el aterrizaje no pide nada electoral con el
 *    dominio encendido (enmienda 8);
 *  · con la elección activa (`d=resultado`) lo que viene de resultados sigue llevando su bloque
 *    (España, con el agregado de sus provincias) y el resto de países siguen neutros;
 *  · Tabla, Inspector, ficha de hover, exportación, Series, Dispersión y Grupos montados con un
 *    indicador en el nivel país no lanzan.
 * Y, en puro, que el delta de una reasignación y la resolución del escenario no le fabrican el
 * bloque a una fila que no lo trae, y que la marca de una fila (el color de la Tabla y la
 * Dispersión) la da el dominio de su bloque.
 *
 * Lo único simulado: MapLibre, que no arranca en jsdom (el doble de `ElectionMap` guarda sus props
 * para mover el cursor por él); el virtualizador de la Tabla, que en jsdom no ve filas; y dos
 * hooks que piden a rutas sin doble con reintentos propios (`useGobierno`, `useFronterasHist`),
 * como en `vistaSinElectoral.test.tsx`.
 */
import { act, cleanup, fireEvent, render, renderHook, screen, within } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { Component, type ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useAppStore } from "@/lib/store";
import { TerritoryDataProvider } from "@/lib/query/TerritoryDataProvider";
import { useTerritoryData } from "@/lib/query/useTerritoryData";
import { useDatoActivo } from "@/lib/query/useDatoActivo";
import { DATO_INICIAL } from "@/lib/core/datoActivo";
import { MEDIDA_RESULTADO } from "@/lib/dominios/electoral/resultado";
import { esResultado, marcaFilaElectoral, sinBloqueElectoral, type ResultadoAmbito } from "@/lib/dominios/electoral/tipos";
import { itemsDesdeGeom } from "@/lib/core/itemsDesdeGeom";
import { itemMundo } from "@/lib/core/sujeto";
import { marcaDeFila, type Fila } from "@/lib/core/fila";
import { ajustarPorReasignacion } from "@/lib/core/reasignacion";
import { operacionSimulacion } from "@/lib/dominios/electoral/simulacion";
import { proyectarAmbito } from "@/lib/core/projection";
import { crearCatalogo, instalarCatalogo } from "@/lib/core/medida";
import { MEDIDAS_NUCLEO } from "@/lib/core/medidasNucleo";
import { crearRegistro, REGISTRO, TODOS } from "@/lib/dominios/registro";
import { versionDePrueba } from "@/lib/dominios/electoral/__tests__/_version";
import type { SelectionGroup } from "@/lib/types";
import MapCanvas from "@/components/map/MapCanvas";
import TablaPanel from "@/components/panels/TablaPanel";
import InspectorPanel from "@/components/panels/InspectorPanel";
import SeriesPanel from "@/components/panels/SeriesPanel";
import ScatterPanel from "@/components/panels/ScatterPanel";
import GruposPanel from "@/components/panels/GruposPanel";
import { ContenidoExportar } from "@/components/workbench/BotonExportar";
import { instalarRedDoble, normalizarUrl, trasCalma } from "./_redDoble";
import { aplicar, INICIAL, PERIODO, POBLACION_TOTAL, responderMismoValor } from "./_mismoValor";
import { CLAVE_PAIS, coleccionPaises, entidadDe, entidadDeProvincia, type Iso3DeTest } from "./_paisesPorClave";
import { adaptarColeccion } from "@/lib/query/territorio/nivelServido";
import { columnas, conColumnas } from "@/lib/__tests__/_columnas";
import { puenteResultados } from "@/lib/dominios/electoral/__tests__/_celdasDeResultados";
import { conBloque, plana } from "@/lib/__tests__/_bloque";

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
vi.mock("@/lib/query/useGobierno", () => ({
  useGobierno: () => ({ porClave: new Map(), disponible: false, aviso: null, cargando: false, error: null }),
}));
vi.mock("@/lib/query/useFronterasHist", () => ({
  useFronterasHist: () => ({ principal: null, segunda: null, creditos: [], estado: "ok", geomSegunda: null }),
  useSegundaOpinionVigente: () => {},
}));

/** Lo que ninguna fila neutra debe llevar, ni como clave. */
const ELECTORALES = ["ganador", "partidos", "participacion"] as const;
const clavesElectorales = (f: Fila) => Object.keys(f).filter((k) => (ELECTORALES as readonly string[]).includes(k));

/**
 * Los países de la vista: ISO-3, nombre y población. España es la raíz de la jerarquía. El mapa los
 * nombra por su clave (`id:N`, fase 3, C3) y el dato llega por la entidad de cada fila.
 */
const PAISES: ReadonlyArray<[Iso3DeTest, string, number]> = [
  ["ESP", "España", 48_000_000],
  ["FRA", "Francia", 68_000_000],
  ["PRT", "Portugal", 10_400_000],
];
const GEOM_PAISES = coleccionPaises(PAISES.map(([iso, nombre]) => [iso, nombre] as const));
const ESP = CLAVE_PAIS.ESP;
const FRA = CLAVE_PAIS.FRA;
const PRT = CLAVE_PAIS.PRT;

/**
 * Dos provincias con su resultado: lo que compone el agregado de España con la elección activa. Con
 * su entidad (`entidad=1`): el cliente las nombra por su clave (fase 3, C6a).
 */
const voto = (sigla: string, color: string, votos: number, escanos: number) => ({ sigla, color, votos, pct: 0, escanos });
const PROVINCIAS: ResultadoAmbito[] = [
  conBloque({
    id: 1, entidad_id: entidadDeProvincia("09"), clave: "09", nombre: "Burgos", escanos_circunscripcion: 4,
    ganador: voto("A", "#f00", 300, 3), partidos: [voto("A", "#f00", 300, 3), voto("B", "#00f", 100, 1)],
    participacion: { censo: 800, votantes: 420, validos: 400, blancos: 10, nulos: 10, pct: 0.525 },
  }),
  conBloque({
    id: 2, entidad_id: entidadDeProvincia("28"), clave: "28", nombre: "Madrid", escanos_circunscripcion: 2,
    ganador: voto("B", "#00f", 500, 1), partidos: [voto("B", "#00f", 500, 1), voto("A", "#f00", 400, 1)],
    participacion: { censo: 1500, votantes: 920, validos: 900, blancos: 10, nulos: 10, pct: 0.613 },
  }),
];

/** La red del «mismo valor» más los países, su población y los resultados provinciales. */
function responderPaises(url: string): { status: number; cuerpo: unknown } | null {
  const u = new URL(url, "http://doble");
  const p = u.searchParams;
  if (u.pathname === "/api/geom" && p.get("nivel") === "0" && [...p].length === 1) {
    return { status: 200, cuerpo: GEOM_PAISES };
  }
  if (u.pathname === "/api/indicadores" && p.get("indicador") === "poblacion" && p.get("nivel") === "pais") {
    const porEntidad = p.get("entidad") === "1";
    return {
      status: 200,
      cuerpo: {
        items: PAISES.map(([iso, , valor]) => ({ clave: iso, valor, ...(porEntidad ? { entidad_id: entidadDe(iso) } : {}) })),
        periodo: PERIODO,
        licencia: null,
      },
    };
  }
  // El resultado, por `/api/datos` (P11; la lista de elecciones, del catálogo): desde estas filas.
  const puente = puenteResultados(u, (v) => (v.searchParams.get("nivel") === "provincia" ? { items: PROVINCIAS } : { items: [] }));
  if (puente !== undefined) return { status: 200, cuerpo: puente };
  return responderMismoValor(url);
}

/** Lo que cuelga del dominio electoral: con él encendido, el aterrizaje no lo pide. */
const ELECTORAL = /^\/api\/(results|elections|simulador-baseline|catalogo\?dominio=electoral)\b|^\/api\/datos\?.*jurisdiccion/;

type Estado = ReturnType<typeof useAppStore.getState>;

/** El mundo por países con la población total (la coordenada de `aplicar`, en `pais`). */
function conIndicador(extra: Partial<Estado> = {}) {
  aplicar({ nivel: "pais", indicador: POBLACION_TOTAL });
  useAppStore.setState({ lens: { kind: "politico" }, ...extra });
}

/** El aterrizaje: sin dato, el mapa político, el mundo por países. */
function sinDato() {
  aplicar({ nivel: "pais", indicador: POBLACION_TOTAL });
  useAppStore.setState({
    dato: DATO_INICIAL, datosSeleccion: [DATO_INICIAL], datoEnMapa: 0, lens: { kind: "politico" },
  });
}

/** La elección activa: el resultado electoral con la lente del ganador, en el mundo por países. */
function conEleccion() {
  aplicar({ nivel: "pais", indicador: POBLACION_TOTAL });
  const dato = { ...DATO_INICIAL, metrica: MEDIDA_RESULTADO };
  useAppStore.setState({ dato, datosSeleccion: [dato], datoEnMapa: 0, lens: { kind: "ganador" } });
}

/** El punto único real (y el enriquecido del mapa) en la coordenada del store, con la red calmada. */
async function vista() {
  const red = instalarRedDoble(responderPaises);
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={qc}>
      <TerritoryDataProvider>{children}</TerritoryDataProvider>
    </QueryClientProvider>
  );
  const r = renderHook(() => ({ td: useTerritoryData(), activo: useDatoActivo() }), { wrapper });
  await trasCalma(qc);
  return { ...r, red };
}

/** Todas las filas que la vista da a quien la lee (y las del mapa, enriquecidas con el dato). */
function filasDeLaVista(r: Awaited<ReturnType<typeof vista>>): Fila[] {
  const { td, activo } = r.result.current;
  return [...td.items, ...td.itemsBase, ...td.paisItems, ...activo.enriquecer(td.items)];
}

beforeEach(() => {
  useAppStore.setState(INICIAL, true);
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  useAppStore.setState(INICIAL, true);
  mapa.props = null;
});

describe("el mundo por países no fabrica items electorales (punto único real)", () => {
  it("con un indicador: ninguna fila lleva ganador, partidos ni participación, ni como clave", async () => {
    conIndicador();
    const r = await vista();
    try {
      const { td, activo } = r.result.current;
      expect(td.loading).toBe(false);
      expect(td.items.map((it) => it.clave)).toEqual([ESP, FRA, PRT]);
      for (const f of filasDeLaVista(r)) expect(clavesElectorales(f)).toEqual([]);
      // La identidad (con su código para mostrar, el ISO-3: C3), y nada más que no sea el valor del dato.
      expect(Object.keys(td.items[1]).sort()).toEqual(["clave", "codigoMostrar", "id", "nombre"]);
      expect(columnas(activo.enriquecer(td.items).find((it) => it.clave === FRA))?.indicadores).toEqual({ poblacion: 68_000_000 });
      // Con un indicador tampoco se pide nada electoral.
      expect(r.red.pedidas().filter((u) => ELECTORAL.test(u))).toEqual([]);
    } finally {
      r.unmount();
    }
  });

  it("sin dato (el aterrizaje): lo mismo, y no se pide nada electoral con el dominio encendido", async () => {
    sinDato();
    const r = await vista();
    try {
      const { td } = r.result.current;
      expect(td.loading).toBe(false);
      expect(td.items.map((it) => it.clave)).toEqual([ESP, FRA, PRT]);
      expect(td.medidas).toEqual([]);
      for (const f of filasDeLaVista(r)) expect(clavesElectorales(f)).toEqual([]);
      expect(r.red.pedidas().filter((u) => ELECTORAL.test(u))).toEqual([]);
      expect(r.red.pedidas()).toContain(normalizarUrl("/api/geom?nivel=0"));
    } finally {
      r.unmount();
    }
  });

  it("con la elección activa: España lleva el resultado de sus provincias; los demás países siguen neutros", async () => {
    conEleccion();
    const r = await vista();
    try {
      const { td } = r.result.current;
      expect(td.loading).toBe(false);
      const por = new Map(td.items.map((it) => [it.clave, it]));
      const espana = por.get(ESP)!;
      // Un resultado de verdad (el agregado de Burgos y Madrid), no un bloque vacío.
      expect(esResultado(espana)).toBe(true);
      expect(esResultado(espana) && plana(espana).partidos.map((p) => [p.sigla, p.votos, p.escanos])).toEqual([
        ["A", 700, 4],
        ["B", 600, 2],
      ]);
      for (const c of [FRA, PRT]) expect(clavesElectorales(por.get(c)!)).toEqual([]);
      expect(r.red.pedidas().filter((u) => u.startsWith("/api/datos") && u.includes("t=2023-07-23") && u.includes("nivel=provincia"))).toHaveLength(1);
    } finally {
      r.unmount();
    }
  });
});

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

/** Monta `ui` bajo el punto único real en el mundo por países con la población, y espera a la red. */
async function montar(ui: ReactNode, extra: Partial<Estado> = {}) {
  conIndicador(extra);
  const red = instalarRedDoble(responderPaises);
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const errores: Error[] = [];
  const r = render(
    <QueryClientProvider client={qc}>
      <TerritoryDataProvider>
        <Atrapa errores={errores}>{ui}</Atrapa>
      </TerritoryDataProvider>
    </QueryClientProvider>,
  );
  await trasCalma(qc);
  return { ...r, qc, red, errores };
}

const GRUPO: SelectionGroup = {
  id: "g-iberia", label: "Península", color: "#1f77b4",
  miembros: [{ nivel: "pais", codigo: ESP }, { nivel: "pais", codigo: PRT }],
};

describe("las vistas con un indicador en el nivel país no lanzan sobre filas neutras", () => {
  it("el mapa y la ficha de hover", async () => {
    const { errores, container } = await montar(<MapCanvas />);
    expect(errores).toEqual([]);
    act(() => mapa.props?.onHoverFeature?.(FRA, { x: 10, y: 10 }));
    expect(errores).toEqual([]);
    const ficha = within(container).getByTestId("map-tooltip");
    expect(ficha.textContent).toContain("Francia");
    expect(ficha.textContent).toContain("68.000.000");
  });

  it("la Tabla", async () => {
    const { errores } = await montar(<TablaPanel />);
    expect(errores).toEqual([]);
    for (const [, nombre] of PAISES) expect(screen.getAllByText(nombre).length).toBeGreaterThan(0);
  });

  it("el Inspector con un país enfocado y con un grupo fijado", async () => {
    const a = await montar(<InspectorPanel />, { selectedCodigo: FRA });
    expect(a.errores).toEqual([]);
    expect(a.container.textContent).toContain("Francia");
    cleanup();
    const b = await montar(<InspectorPanel />, {
      selectionGroups: [GRUPO], gruposVisibles: true, inspectorFocoGrupoId: GRUPO.id,
    });
    expect(b.errores).toEqual([]);
    expect(b.container.textContent).toContain("Península");
  });

  it("la exportación: el CSV sale con la población de cada país", async () => {
    // La descarga del navegador, sin navegador: el fichero se recoge al crear su URL y el clic del
    // enlace no navega (jsdom no lo implementa).
    let csv: Blob | null = null;
    const original = { crear: URL.createObjectURL, revocar: URL.revokeObjectURL };
    URL.createObjectURL = (b: Blob | MediaSource) => {
      csv = b as Blob;
      return "blob:doble";
    };
    URL.revokeObjectURL = () => {};
    const clic = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => {});
    try {
      const { errores } = await montar(<ContenidoExportar cerrar={() => {}} />);
      expect(errores).toEqual([]);
      fireEvent.click(screen.getByRole("button", { name: /CSV/ }));
      expect(errores).toEqual([]);
      expect(clic).toHaveBeenCalledTimes(1);
      expect(csv).not.toBeNull();
      // jsdom no implementa `Blob.text()`: se lee como lo leería el navegador al guardarlo.
      const texto = await new Promise<string>((ok) => {
        const lector = new FileReader();
        lector.onload = () => ok(String(lector.result));
        lector.readAsText(csv as unknown as Blob);
      });
      expect(texto).toContain("FRA");
      expect(texto).toContain("68000000");
    } finally {
      URL.createObjectURL = original.crear;
      URL.revokeObjectURL = original.revocar;
      clic.mockRestore();
    }
  });

  it("las Series", async () => {
    const { errores, container } = await montar(<SeriesPanel />);
    expect(errores).toEqual([]);
    expect(container.textContent).not.toBe("error");
  });

  it("la Dispersión", async () => {
    const { errores, container } = await montar(<ScatterPanel />);
    expect(errores).toEqual([]);
    expect(container.textContent).not.toBe("error");
  });

  it("los Grupos, con un grupo de dos países", async () => {
    const { errores, container } = await montar(<GruposPanel />, { selectionGroups: [GRUPO], gruposVisibles: true });
    expect(errores).toEqual([]);
    expect(container.textContent).toContain("Península");
  });
});

describe("productores y núcleo: la fila neutra no gana un bloque vacío por el camino", () => {
  const neutra = (codigo: string, ind?: Record<string, number>): Fila => conColumnas({
    id: 0, clave: codigo, nombre: codigo, ...(ind ? { indicadores: ind } : {}),
  });
  const conVoto = (codigo: string, a: number, b: number): ResultadoAmbito => (conBloque({
    ...neutra(codigo),
    ganador: voto("A", "#f00", a, 0),
    partidos: [voto("A", "#f00", a, 0), voto("B", "#00f", b, 0)],
    participacion: { censo: (a + b) * 2, votantes: a + b, validos: a + b, blancos: 0, nulos: 0, pct: 0.5 },
  }));

  it("itemsDesdeGeom e itemMundo son identidad y nada más", () => {
    // Un país del camino general trae además su código para mostrar (el ISO-3, C3).
    for (const f of itemsDesdeGeom(adaptarColeccion(GEOM_PAISES as never).features)) {
      expect(Object.keys(f).sort()).toEqual(["clave", "codigoMostrar", "id", "nombre"]);
    }
    expect(Object.keys(itemMundo("es")).sort()).toEqual(["clave", "id", "nombre"]);
  });

  it("el delta de una reasignación entre filas neutras da una fila neutra", () => {
    const padre = neutra("FRA", { poblacion: 100 });
    const ajustado = ajustarPorReasignacion(padre, [neutra("ADM:1", { poblacion: 10 })], [], { nivelHijos: "adm1" });
    expect(columnas(ajustado).indicadores).toEqual({ poblacion: 90 });
    expect(clavesElectorales(ajustado)).toEqual([]);
  });

  it("el delta con piezas que traen resultado le pone al padre el bloque de sus votos (como antes)", () => {
    const ajustado = ajustarPorReasignacion(neutra("VIR:m1"), [], [conVoto("0900101001", 30, 5)], { nivelHijos: "seccion" });
    expect(esResultado(ajustado) && plana(ajustado).partidos.map((p) => [p.sigla, p.votos])).toEqual([["A", 30], ["B", 5]]);
    // Sin sus votos (`sinBloqueElectoral`), la pieza ya no le pone ninguno.
    const sinVotos = ajustarPorReasignacion(neutra("FRA"), [], [sinBloqueElectoral(conVoto("X", 30, 5))], { nivelHijos: "adm1" });
    expect(clavesElectorales(sinVotos)).toEqual([]);
  });

  it("el escenario da su bloque a una fila neutra con circunscripción y deja tal cual la que no la tiene", () => {
    const version = versionDePrueba();
    const circ = [{ clave: "VIR:v1", nombre: "Enclave", escanos: 0, votos_validos: 110, votos_por_partido: { A: 100, B: 10 } }];
    const [vir, otra] = operacionSimulacion(version, new Map())!.sobreCircunscripciones(circ, [neutra("VIR:v1"), neutra("VIR:v2")], []);
    expect(esResultado(vir) && plana(vir).partidos.map((p) => [p.sigla, p.votos, p.escanos])).toEqual([["A", 100, 0], ["B", 10, 0]]);
    expect(clavesElectorales(otra)).toEqual([]);
  });

  it("la marca de una fila (color de la Tabla y la Dispersión) la da el dominio de su bloque", () => {
    const res = conVoto("09", 300, 100);
    // Con cómo se lee junto a la ubicación («· ganó A»): lo dice el dominio, no el gráfico (UI-21).
    const marca = { color: "#f00", etiqueta: "A", claveRotulo: "graficos.gano" };
    expect(marcaFilaElectoral(res)).toEqual(marca);
    expect(marcaDeFila(res)).toEqual(marca);
    expect(marcaDeFila(neutra("FRA"))).toBeNull();
    const [fRes, fNeutra] = proyectarAmbito([res, neutra("FRA")], [], { registry: new Map() });
    expect([fRes.color, fRes.etiqueta, fRes.claveMarca]).toEqual(["#f00", "A", "graficos.gano"]);
    expect([fNeutra.color, fNeutra.etiqueta, fNeutra.claveMarca]).toEqual([null, null, null]);
    // El marcador está en el catálogo solo con el dominio encendido; sin él, ninguna fila tiene marca.
    expect(REGISTRO.catalogo.marcadores()).toEqual([marcaFilaElectoral]);
    const apagado = crearRegistro(TODOS, new Set(["electoral"])).catalogo;
    expect(apagado.marcadores()).toEqual([]);
    expect(crearCatalogo(MEDIDAS_NUCLEO).marcadores()).toEqual([]);
    try {
      instalarCatalogo(apagado);
      expect(marcaDeFila(res)).toBeNull();
    } finally {
      instalarCatalogo(REGISTRO.catalogo);
    }
  });
});
