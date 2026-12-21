// `useMovidos` y la composición con lo que sirve el servidor (F2 de «Reasignar
// ubicaciones»): una pieza cuyo padre se pide POR PADRE (municipio → otra provincia,
// división → otro país) se pide en su ámbito de ORIGEN con las claves del drill, sale
// con la pertenencia reescrita, entra en los hijos de su destino, sale de los del
// origen, mueve los contornos y el dato del padre observado, y la baseline electoral
// re-reparte solo las provincias que cambian. El núcleo puro ya está probado en
// `reasignacion.test.ts` / `reasignacionGeom.test.ts`; aquí, el cableado.

import { act, renderHook, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useAppStore } from "@/lib/store";
import { sembrarUbicaciones } from "./_nivelesServidos";
import { useHierarchy } from "@/lib/query/useHierarchy";
import {
  SIN_MOVIDOS,
  ajustarPadresObservados,
  destinoDentroDe,
  esNivelPorPadre,
  featuresHijosEfectivos,
  geomPadresEfectiva,
  itemsHijosEfectivos,
  itemsPorUnidad,
  padresVirtualesEfectivos,
  useMovidos,
} from "@/lib/query/useMovidos";
import { simulacionAjustada } from "@/lib/dominios/electoral/simulacion";
import { useBaseSimulacion } from "@/lib/dominios/electoral/useSimulacion";
import { enriquecerConIndicadores } from "@/lib/query/useIndicadorData";
import { ajustarCircunscripciones, circunscripcionesVirtuales } from "@/lib/dominios/electoral/rereparto";
import { claveGeom } from "@/lib/core/asOf";
import { bboxKey, type BBox } from "@/lib/core/bbox";
import { useTerritoryData, useTerritoryDataDe, type CoordenadaVista } from "@/lib/query/useTerritoryData";
import { useItemsB } from "@/lib/query/useItemsB";
import { nuevaComparacion } from "@/lib/core/compare";
import { bDeEleccion } from "@/lib/dominios/electoral/comparacion";
import type { Fila } from "@/lib/core/fila";
import { esResultado, type ResultadoAmbito, type ResultadosResponse } from "@/lib/dominios/electoral/tipos";
import { DATO_INICIAL } from "@/lib/core/datoActivo";
import { buildHierarchy } from "@/lib/core/hierarchy";
import { conPadresServidos, municipiosDe, seccionesDe } from "./_padresServidos";
import type {
  GeoFeatureCollection,
  HierarchyData,
  UbicacionReasignada,
  UbicacionVirtual,
} from "@/lib/types";
import { aristasNoServidas, sembrarJerarquia, sembrarRaiz as sembrarRaizEn } from "./_jerarquia";
import type { RespuestaUbicaciones, Ubicacion } from "@/lib/territorios/ubicaciones";
import { cambiosDeIdentidad, DATOS_SUCESIVOS } from "./_identidad";
import { FUENTE_FRONTERAS_HIST } from "@/lib/__tests__/fixtures/cartografiasConFecha";
import { columnas, conColumnas } from "@/lib/__tests__/_columnas";
import { conBloque, plana } from "@/lib/__tests__/_bloque";

type GeoFeature = GeoFeatureCollection["features"][number];

// Un dato activo falso: `poblacion` por código, pegado con el enriquecedor REAL. Evita
// montar la carga de `/api/indicadores`; solo se activa en los tests que lo piden y el
// resto del hook (`reqs`, `loading`…) sigue siendo el verdadero.
const falso = vi.hoisted(() => ({ activo: false }));
// Los padres servidos de los municipios y las secciones del test (fase 3, C7): la jerarquía los sabe por
// las aristas sueltas que `useHierarchy` añade (`useAristasSueltas`); desde C9b la jerarquía sale de
// `/api/ubicaciones` y no las trae: el hook se dobla con las del test, ya llegadas.
const sueltas = vi.hoisted(() => ({ aristas: [] as Array<{ hijoCodigo: string; hijoNivel: string; padreCodigo: string; padreNivel: string }> }));
vi.mock("@/lib/query/territorio/padresServidos", async (importOriginal) => {
  const real = await importOriginal<typeof import("@/lib/query/territorio/padresServidos")>();
  const NINGUNA = new Set<string>();
  return { ...real, useAristasSueltas: () => ({ aristas: sueltas.aristas, pendientes: false, esperando: NINGUNA }) };
});
vi.mock("@/lib/query/useDatoActivo", async (importOriginal) => {
  const real = await importOriginal<typeof import("@/lib/query/useDatoActivo")>();
  const { enriquecerConIndicadores: enriquecer } = await import("@/lib/query/useIndicadorData");
  const POBLACION = new Map([["poblacion", new Map([["09", 350000], ["01", 330000], ["09001", 1000]])]]);
  const pega = (items: ResultadoAmbito[]) => enriquecer(items, POBLACION);
  return {
    ...real,
    useDatoActivo: (opts?: Parameters<typeof real.useDatoActivo>[0]) => {
      const r = real.useDatoActivo(opts);
      return falso.activo ? { ...r, enriquecer: pega, enriquecerPiezas: pega, enriquecerOtro: pega } : r;
    },
  };
});

const RAW_BD: HierarchyData = {
  niveles: [
    { key: "nacion", depth: -1, entityType: "nacion", labelSing: "País", labelPlur: "Países" },
    { key: "ccaa", depth: 0, entityType: "ca", labelSing: "CCAA", labelPlur: "CCAA" },
    { key: "provincia", depth: 1, entityType: "provincia", labelSing: "Prov", labelPlur: "Provs" },
    // Los municipios y las secciones se nombran por su clave y se piden por el camino general (fase 3,
    // C7 y C8: `porEntidad`, que marca `/api/hierarchy`); aquí, con códigos sintéticos.
    { key: "municipio", depth: 2, entityType: "municipio", labelSing: "Muni", labelPlur: "Munis", porEntidad: true },
  ],
  edges: [
    { hijoCodigo: "09", hijoNivel: "provincia", padreCodigo: "08", padreNivel: "ccaa" },
    { hijoCodigo: "01", hijoNivel: "provincia", padreCodigo: "16", padreNivel: "ccaa" },
    { hijoCodigo: "08", hijoNivel: "ccaa", padreCodigo: "ESP", padreNivel: "nacion" },
    { hijoCodigo: "16", hijoNivel: "ccaa", padreCodigo: "ESP", padreNivel: "nacion" },
  ],
  // La raíz con una sola identidad (fase 3, C9a; aquí su ISO-3 como clave de prueba).
  raiz: { codigo: "ESP", nombre: "España", nivel: "nacion" },
};
/**
 * Los padres SERVIDOS de los municipios y las secciones del test (fase 3, C7): ya no se cortan sus
 * códigos; la jerarquía los sabe por una arista suelta (la que `useHierarchy` añade con el `padre` de
 * `/api/ubicaciones` de las unidades que nombra el escenario), sin enumerar su nivel.
 */
const RAW = conPadresServidos(RAW_BD, [
  ...municipiosDe([["09001", "09"], ["09002", "09"], ["01001", "01"], ["26001", "26"], ["42001", "42"], ["28001", "28"]]),
  ...seccionesDe([
    ["0900101001", "09001"], ["0900101002", "09001"], ["0900201001", "09002"], ["0900201002", "09002"], ["0100101001", "01001"],
  ]),
]);
/**
 * Una comunidad de la raíz como la da `/api/ubicaciones` (su nombre; desde la fase 3, C5b, ya no hay
 * `/api/ccaa`: sus provincias son las de las aristas).
 */
const ubiRaiz = (clave: string, nombre: string) =>
  ({ clave, nombre, codigo: clave, esquema: "ine_ccaa", padre: "ESP", nHijos: 1, profundidad: 1 });
const COMUNIDADES = [ubiRaiz("08", "Castilla y León"), ubiRaiz("16", "País Vasco")];
/**
 * La clave de caché de las provincias (fase 3, C6a): el cargador genérico, todas las de la raíz por su
 * código del mapa (`ambito=ESP&nivel=2`), de la cartografía de defecto. Aquí la jerarquía es sintética
 * y las nombra por su código, como antes.
 */
const CLAVE_PROVINCIAS = ["geom", "2", "ESP", null, null];
/**
 * La raíz en `/api/ubicaciones`: sus comunidades con su nombre (sus niveles, los de la jerarquía) y, en
 * los del dato de los resultados, el esquema de su código (fase 3, C12a: con él se enseña el código de
 * una fila de resultados).
 */
const sembrarRaiz = (ubicaciones: readonly unknown[]) => {
  sembrarRaizEn(qc, "ESP", { ubicaciones: ubicaciones as Ubicacion[] });
  const clave = ["ubicaciones", "ESP", null, "es"];
  const r = qc.getQueryData<RespuestaUbicaciones>(clave);
  if (r) {
    const conEsquema = (n: RespuestaUbicaciones["niveles"][number]) =>
      n.nivelDato === "municipio" || n.nivelDato === "seccion" ? { ...n, esquema: `ine_${n.nivelDato}` } : n;
    qc.setQueryData(clave, { ...r, niveles: r.niveles.map(conEsquema) });
  }
  // Quien nombra la raíz por su nivel y su código (`tokenDeAmbito`: aquí no es una clave `id:N`), igual.
  qc.setQueryData(["ubicaciones", "pais:ESP", null, "es"], qc.getQueryData(clave));
};
/** La jerarquía de prueba: la de `/api/ubicaciones` y, aparte, sus aristas sueltas (las de los padres servidos). */
const sembrar = (raw: HierarchyData) => {
  sembrarJerarquia(qc, raw);
  sueltas.aristas = aristasNoServidas(raw);
};

const cuadrado = (codigo: string, x: number, props: Record<string, unknown> = {}): GeoFeature => ({
  type: "Feature",
  id: codigo,
  properties: { clave: codigo, nombre: codigo, ...props },
  geometry: { type: "Polygon", coordinates: [[[x, 0], [x + 1, 0], [x + 1, 1], [x, 1], [x, 0]]] },
});

const muni = (codigo: string, votos: Record<string, number>, ind?: Record<string, number>): ResultadoAmbito => {
  const validos = Object.values(votos).reduce((a, b) => a + b, 0);
  return conColumnas({
    id: 0,
    clave: codigo,
    nombre: codigo,
    ganador: null,
    partidos: Object.entries(votos).map(([sigla, v]) => ({ sigla, color: "#000", votos: v, pct: v / validos, escanos: 0 })),
    participacion: { censo: validos * 2, votantes: validos, validos, blancos: 0, nulos: 0, pct: 0.5 },
    ...(ind ? { indicadores: ind } : {}),
  });
};

// Treviño (09001) es un enclave burgalés en Álava: el caso de manual.
const TREVINO: UbicacionReasignada = {
  id: "r-trevino",
  hijo: { nivel: "municipio", codigo: "09001" },
  padre: { nivel: "provincia", codigo: "01" },
};

const GEOM_BURGOS: GeoFeatureCollection = {
  type: "FeatureCollection",
  features: [cuadrado("09001", 0, { padre: "09" }), cuadrado("09002", 1, { padre: "09" })],
};
const GEOM_ALAVA: GeoFeatureCollection = {
  type: "FeatureCollection",
  features: [cuadrado("01001", 3, { padre: "01" })],
};
const ELECCION = "e-test";
/** La elección de los dobles: con su regla (se simula, como el Congreso). */
const ELECCION_FILA = { id: ELECCION, regla: { metodo: "dhondt", umbral_pct: 0.03, umbral_ambito: "circunscripcion" } };
const resultados = (items: ResultadoAmbito[]): ResultadosResponse =>
  ({ eleccion: ELECCION_FILA, items } as unknown as ResultadosResponse);
const RES_BURGOS = resultados([muni("09001", { A: 100, B: 10 }), muni("09002", { A: 50, B: 400 })]);

let qc: QueryClient;
function wrapper({ children }: { children: ReactNode }) {
  return <QueryClientProvider client={qc}>{children}</QueryClientProvider>;
}

beforeEach(() => {
  vi.stubGlobal("fetch", vi.fn(() => Promise.reject(new Error("sin red en el test"))));
  qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  sembrar(RAW);
  // La raíz en `/api/ubicaciones` (sus niveles y su nombre, fase 3, C5a; sus comunidades, C5b): ya
  // en la caché, como la jerarquía.
  sembrarRaiz(COMUNIDADES);
  // Los niveles servidos del mundo (el store está en el mapa mundial): las divisiones son «1», «2»…
  sembrarUbicaciones(qc);
  // Las MISMAS claves que el drill de `useTerritoryData`: si `useMovidos` pidiera otras,
  // el test fallaría por la red.
  qc.setQueryData(["geom", "3", "09", null, null], GEOM_BURGOS);
  qc.setQueryData(["geom", "3", "01", null, null], GEOM_ALAVA);
  qc.setQueryData(["results", "municipio", ELECCION, "provincia:09"], RES_BURGOS);
  useAppStore.setState({ reasignaciones: [], virtuales: [], anioVigente: null, eleccionId: ELECCION });
});

afterEach(() => {
  qc.clear();
  falso.activo = false;
  vi.unstubAllGlobals();
});

function usarMovidos(opts: Parameters<typeof useMovidos>[1] = {}) {
  return renderHook(
    () => {
      const h = useHierarchy();
      return { h, m: useMovidos(h.afectados, { electoral: true, enriquecer: false, ...opts }) };
    },
    { wrapper },
  );
}

describe("useMovidos", () => {
  it("sin reasignaciones devuelve SIN_MOVIDOS y no pide nada", () => {
    const { result } = usarMovidos();
    expect(result.current.m).toBe(SIN_MOVIDOS);
    expect(fetch).not.toHaveBeenCalled();
  });

  it("una provincia movida de CCAA no se pide por padre: SIN_MOVIDOS", () => {
    useAppStore.setState({
      reasignaciones: [{ id: "r", hijo: { nivel: "provincia", codigo: "09" }, padre: { nivel: "ccaa", codigo: "16" } }],
    });
    const { result } = usarMovidos();
    expect(result.current.m).toBe(SIN_MOVIDOS);
  });

  it("Treviño → Álava: la pieza sale de la caché de Burgos, reescrita, con su item y los restantes", async () => {
    useAppStore.setState({ reasignaciones: [TREVINO] });
    const { result } = usarMovidos();
    await waitFor(() => expect(result.current.m.listo).toBe(true));
    const m = result.current.m;
    expect(fetch).not.toHaveBeenCalled();
    expect(m.movimientos).toEqual([
      { hijo: { nivel: "municipio", codigo: "09001" }, origen: { nivel: "provincia", codigo: "09" }, destino: { nivel: "provincia", codigo: "01" } },
    ]);
    expect(m.features.get("09001")?.properties.padre).toBe("01");
    // La feature de la caché no se toca (es de React Query y la comparte el drill).
    expect(GEOM_BURGOS.features[0].properties.padre).toBe("09");
    expect(m.restantesDe.get("09")?.map((f) => f.properties.clave)).toEqual(["09002"]);
    expect(plana(res(m.items.get("09001")))?.partidos.map((p) => p.votos)).toEqual([100, 10]);
  });

  it("fuera del electoral el item sale de la geometría y no se piden resultados", async () => {
    useAppStore.setState({ reasignaciones: [TREVINO] });
    qc.removeQueries({ queryKey: ["results"] });
    const { result } = usarMovidos({ electoral: false });
    await waitFor(() => expect(result.current.m.listo).toBe(true));
    expect(fetch).not.toHaveBeenCalled();
    // Su identidad, sin bloque electoral (ni vacío: fase 2, E10).
    const it = result.current.m.items.get("09001");
    expect(it?.clave).toBe("09001");
    expect(it && esResultado(it)).toBe(false);
    expect(Object.keys(it ?? {})).not.toContain("partidos");
  });

  it("sin decir `electoral`, pide resultados solo si se mira una elección (`useResultadoActivo`)", async () => {
    useAppStore.setState({ reasignaciones: [TREVINO] });
    try {
      // Sin dato: el item sale de la geometría, sin bloque electoral.
      useAppStore.setState({ dato: DATO_INICIAL, lens: { kind: "politico" } });
      const sin = usarMovidos({ electoral: undefined });
      await waitFor(() => expect(sin.result.current.m.listo).toBe(true));
      const it = sin.result.current.m.items.get("09001");
      expect(it && esResultado(it)).toBe(false);
      sin.unmount();
      // Con el resultado electoral: el de la caché de resultados de Burgos.
      useAppStore.setState({ dato: { ...DATO_INICIAL, metrica: { kind: "resultado" } }, lens: { kind: "ganador" } });
      const con = usarMovidos({ electoral: undefined });
      await waitFor(() => expect(con.result.current.m.listo).toBe(true));
      expect(plana(res(con.result.current.m.items.get("09001")))?.partidos.map((p) => p.votos)).toEqual([100, 10]);
      expect(fetch).not.toHaveBeenCalled();
    } finally {
      useAppStore.setState({ dato: DATO_INICIAL, lens: { kind: "politico" } });
    }
  });

  it("una división del mundo se pide a su origen declarado con la clave de `claveGeom`", async () => {
    useAppStore.setState({
      reasignaciones: [{
        id: "r-adm", hijo: { nivel: "1", codigo: "id:1" }, padre: { nivel: "pais", codigo: "PRT" },
        origen: { nivel: "pais", codigo: "FRA" },
      }],
    });
    const { fuenteFronteras, asOf } = useAppStore.getState();
    qc.setQueryData(claveGeom(["geom", "1", "FRA"], fuenteFronteras, asOf), {
      type: "FeatureCollection",
      features: [cuadrado("id:1", 0, { padre: "FRA", profundidad: 1 }), cuadrado("id:2", 1, { padre: "FRA", profundidad: 1 })],
    } satisfies GeoFeatureCollection);
    const { result } = usarMovidos();
    await waitFor(() => expect(result.current.m.listo).toBe(true));
    expect(fetch).not.toHaveBeenCalled();
    expect(result.current.m.features.get("id:1")?.properties.padre).toBe("PRT");
    expect(result.current.m.restantesDe.get("FRA")?.map((f) => f.properties.clave)).toEqual(["id:2"]);
    expect(result.current.m.items.get("id:1")?.clave).toBe("id:1");
  });

  it("C2: una división con la cartografía histórica no se pide y queda `sin_cartografia`", async () => {
    useAppStore.setState({
      reasignaciones: [
        TREVINO,
        {
          id: "r-adm", hijo: { nivel: "1", codigo: "id:1" }, padre: { nivel: "pais", codigo: "PRT" },
          origen: { nivel: "pais", codigo: "FRA" },
        },
      ],
    });
    const { result } = usarMovidos({ fuenteFronteras: FUENTE_FRONTERAS_HIST });
    await waitFor(() => expect(result.current.m.listo).toBe(true));
    expect(result.current.m.estados.get("1:id:1")).toBe("sin_cartografia");
    expect(result.current.m.estados.get("municipio:09001")).toBe("aplicado");
    expect(fetch).not.toHaveBeenCalled();
  });

  it("una ADM1 movida A España usa su clave (la de la raíz: una sola identidad desde C9a)", async () => {
    useAppStore.setState({
      reasignaciones: [{
        id: "r-esp", hijo: { nivel: "1", codigo: "id:1" }, padre: { nivel: "pais", codigo: "ESP" },
        origen: { nivel: "pais", codigo: "FRA" },
      }],
    });
    const { fuenteFronteras, asOf } = useAppStore.getState();
    qc.setQueryData(claveGeom(["geom", "1", "FRA"], fuenteFronteras, asOf), {
      type: "FeatureCollection",
      features: [cuadrado("id:1", 0, { padre: "FRA", profundidad: 1 }), cuadrado("id:2", 1, { padre: "FRA", profundidad: 1 })],
    } satisfies GeoFeatureCollection);
    const { result } = usarMovidos();
    await waitFor(() => expect(result.current.m.listo).toBe(true));
    const { h, m } = result.current;
    expect(m.movimientos[0].destino).toEqual({ nivel: "pais", codigo: "ESP" });
    expect(m.features.get("id:1")?.properties.padre).toBe("ESP");
    // El contorno de España (feature `ESP`) anexa la división; Francia se re-disuelve.
    const paises = [cuadrado("ESP", 5), cuadrado("FRA", 0)];
    const ef = geomPadresEfectiva(paises, "pais", m);
    expect((ef[0].geometry as GeoJSON.MultiPolygon).coordinates.length).toBe(2);
    expect(JSON.stringify(ef[1].geometry)).not.toContain("[0,0]");
    // Y «dentro de España», por su clave.
    expect(destinoDentroDe({ nivel: "pais", codigo: "ESP" }, h.hierarchy)(m.movimientos[0])).toBe(true);
    expect(destinoDentroDe({ nivel: "pais", codigo: "FRA" }, h.hierarchy)(m.movimientos[0])).toBe(false);
  });

  it("una ADM1 movida DESDE España pide el origen con ESP", async () => {
    useAppStore.setState({
      reasignaciones: [{
        id: "r-esp", hijo: { nivel: "1", codigo: "id:7" }, padre: { nivel: "pais", codigo: "FRA" },
        origen: { nivel: "pais", codigo: "ESP" },
      }],
    });
    const { fuenteFronteras, asOf } = useAppStore.getState();
    qc.setQueryData(claveGeom(["geom", "1", "ESP"], fuenteFronteras, asOf), {
      type: "FeatureCollection",
      features: [cuadrado("id:7", 0, { padre: "ESP", profundidad: 1 }), cuadrado("id:8", 1, { padre: "ESP", profundidad: 1 })],
    } satisfies GeoFeatureCollection);
    const { result } = usarMovidos();
    await waitFor(() => expect(result.current.m.listo).toBe(true));
    expect(fetch).not.toHaveBeenCalled(); // la clave de caché es la del mapa
    expect(result.current.m.movimientos[0].origen).toEqual({ nivel: "pais", codigo: "ESP" });
    expect(result.current.m.restantesDe.get("ESP")?.map((f) => f.properties.clave)).toEqual(["id:8"]);
  });

  it("un municipio movido a una provincia VIRTUAL se aplica: sale de Burgos y entra en la virtual (0 escaños)", async () => {
    useAppStore.setState({
      virtuales: [{ id: "v1", nivel: "provincia", label: "Enclave", color: "#123456", padre: { nivel: "ccaa", codigo: "16" } }],
      reasignaciones: [{ id: "r-vir", hijo: { nivel: "municipio", codigo: "09001" }, padre: { nivel: "provincia", codigo: "VIR:v1" } }],
    });
    const { result } = usarMovidos();
    await waitFor(() => expect(result.current.m.listo).toBe(true));
    const { h, m } = result.current;
    expect(fetch).not.toHaveBeenCalled(); // las claves del drill de Burgos
    expect(m.movimientos).toEqual([
      { hijo: { nivel: "municipio", codigo: "09001" }, origen: { nivel: "provincia", codigo: "09" }, destino: { nivel: "provincia", codigo: "VIR:v1" } },
    ]);
    expect(m.features.get("09001")?.properties.padre).toBe("VIR:v1");
    expect(m.restantesDe.get("09")?.map((f) => f.properties.clave)).toEqual(["09002"]);
    expect(m.entradasPorDestino.get("VIR:v1")?.features.map((f) => f.properties.clave)).toEqual(["09001"]);
    // El contorno de la virtual, disuelto de sus piezas, con el código que pida la vista.
    const vir = padresVirtualesEfectivos(useAppStore.getState().virtuales, "provincia", m, (v) => `VIR:${v.id}`);
    expect(vir.map((f) => f.properties.clave)).toEqual(["VIR:v1"]);
    expect(padresVirtualesEfectivos(useAppStore.getState().virtuales, "municipio", m, (v) => v.id)).toEqual([]);
    // Burgos se re-disuelve sin Treviño (la virtual no es una feature del servidor).
    const provs = [cuadrado("09", 0), cuadrado("01", 3)];
    const ef = geomPadresEfectiva(provs, "provincia", m);
    expect(JSON.stringify(ef[0].geometry)).not.toContain("[0,0]");
    expect(ef[1]).toBe(provs[1]);
    // Y la baseline lo resta de Burgos y lo suma a la circunscripción virtual inyectada.
    const circ = [
      { clave: "09", nombre: "Burgos", escanos: 4, votos_validos: 560, votos_por_partido: { A: 150, B: 410 } },
    ];
    const conVir = circunscripcionesVirtuales(circ, h.afectados.virtualesVivas, h.hierarchy, "provincia");
    expect(conVir[1]).toEqual({ clave: "VIR:v1", nombre: "Enclave", escanos: 0, votos_validos: 0, votos_por_partido: {} });
    const out = ajustarCircunscripciones(conVir, h.afectados, itemsPorUnidad(m), "provincia");
    expect(out[0]).toMatchObject({ clave: "09", escanos: 4, votos_validos: 450, votos_por_partido: { A: 50, B: 400 } });
    expect(out[1]).toMatchObject({ clave: "VIR:v1", escanos: 0, votos_validos: 110, votos_por_partido: { A: 100, B: 10 } });
  });

  it("un origen que falla deja la pieza en su sitio: movimientos sin aplicar, listo y contornos del servidor", async () => {
    useAppStore.setState({ reasignaciones: [TREVINO] });
    qc.removeQueries({ queryKey: ["results"] }); // el fetch rechaza → error
    const { result } = usarMovidos();
    await waitFor(() => expect(result.current.m.listo).toBe(true));
    const { h, m } = result.current;
    expect(m.todos).toHaveLength(1);
    expect(m.movimientos).toEqual([]);
    // C2: el fallo es permanente (no «cargando»).
    expect(m.estados.get("municipio:09001")).toBe("error");
    const enAlava = featuresHijosEfectivos(GEOM_ALAVA.features, "municipio", destinoDentroDe({ nivel: "provincia", codigo: "01" }, h.hierarchy), m);
    expect(enAlava).toBe(GEOM_ALAVA.features);
    const enBurgos = itemsHijosEfectivos(RES_BURGOS.items, "municipio", destinoDentroDe({ nivel: "provincia", codigo: "09" }, h.hierarchy), m);
    expect(enBurgos).toBe(RES_BURGOS.items);
    const provs = [cuadrado("09", 0), cuadrado("01", 3)];
    expect(geomPadresEfectiva(provs, "provincia", m)).toBe(provs);
  });

  it("mientras el origen carga nada se aplica, ni en contornos ni en hijos; al llegar, todo a la vez", async () => {
    useAppStore.setState({ reasignaciones: [TREVINO] });
    qc.removeQueries({ queryKey: ["results"] });
    // La red no responde (fase 5, P11: el resultado espera al catálogo electoral para preguntar a
    // `/api/datos`): lo que queda colgado es el resultado, y llega cuando se le pone en la caché.
    vi.stubGlobal("fetch", vi.fn(() => new Promise<Response>(() => {})));
    const { result } = usarMovidos();
    expect(result.current.m.listo).toBe(false);
    expect(result.current.m.todos).toHaveLength(1);
    expect(result.current.m.estados.get("municipio:09001")).toBe("cargando");
    expect(result.current.m.movimientos).toEqual([]);
    const provs = [cuadrado("09", 0), cuadrado("01", 3)];
    expect(geomPadresEfectiva(provs, "provincia", result.current.m)).toBe(provs);
    await waitFor(() => expect(vi.mocked(fetch).mock.calls.length).toBeGreaterThan(0));
    expect(result.current.m.listo).toBe(false);
    act(() => {
      qc.setQueryData(["results", "municipio", ELECCION, "provincia:09"], RES_BURGOS);
    });
    await waitFor(() => expect(result.current.m.movimientos).toHaveLength(1));
    expect(result.current.m.listo).toBe(true);
    expect(geomPadresEfectiva(provs, "provincia", result.current.m)).not.toBe(provs);
    expect(result.current.m.estados.get("municipio:09001")).toBe("aplicado");
  });

  it("una división sin origen (ni en la base ni declarado) se salta", () => {
    useAppStore.setState({
      reasignaciones: [{ id: "r-adm", hijo: { nivel: "1", codigo: "id:1" }, padre: { nivel: "pais", codigo: "PRT" } }],
    });
    const { result } = usarMovidos();
    expect(result.current.m).toBe(SIN_MOVIDOS);
    expect(fetch).not.toHaveBeenCalled();
  });
});

describe("composición con el servidor", () => {
  async function movidosTrevino() {
    useAppStore.setState({ reasignaciones: [TREVINO] });
    const r = usarMovidos();
    await waitFor(() => expect(r.result.current.m.listo).toBe(true));
    return r.result.current;
  }

  it("hijos efectivos: Treviño entra en Álava y sale de Burgos; Castilla y León lo pierde", async () => {
    const { h, m } = await movidosTrevino();
    const enAlava = featuresHijosEfectivos(GEOM_ALAVA.features, "municipio", destinoDentroDe({ nivel: "provincia", codigo: "01" }, h.hierarchy), m);
    expect(enAlava.map((f) => f.properties.clave)).toEqual(["01001", "09001"]);
    expect(enAlava[1].properties.padre).toBe("01");
    const enBurgos = itemsHijosEfectivos(RES_BURGOS.items, "municipio", destinoDentroDe({ nivel: "provincia", codigo: "09" }, h.hierarchy), m);
    expect(enBurgos.map((it) => it.clave)).toEqual(["09002"]);
    // Dentro de la comunidad del destino también (ancestro efectivo).
    const enPV = featuresHijosEfectivos([], "municipio", destinoDentroDe({ nivel: "ccaa", codigo: "16" }, h.hierarchy), m);
    expect(enPV.map((f) => f.properties.clave)).toEqual(["09001"]);
    // Una lista que nadie toca sale idéntica.
    const otra = [cuadrado("01001", 3)];
    expect(featuresHijosEfectivos(otra, "seccion", () => true, m)).toBe(otra);
  });

  it("contornos: Burgos se re-disuelve desde 09002 y Álava anexa Treviño; sin listo, el del servidor", async () => {
    const { m } = await movidosTrevino();
    const provs = [cuadrado("09", 0), cuadrado("01", 3)];
    const ef = geomPadresEfectiva(provs, "provincia", m);
    expect(ef).not.toBe(provs);
    const anillos = (f: GeoFeature) => (f.geometry as GeoJSON.MultiPolygon).coordinates.length;
    expect(ef[0].properties.clave).toBe("09");
    expect(JSON.stringify(ef[0].geometry)).toContain("[2,0]"); // el cuadrado de 09002 (x=1..2)
    expect(JSON.stringify(ef[0].geometry)).not.toContain("[0,0]");
    expect(anillos(ef[1])).toBe(2);
    expect(geomPadresEfectiva(provs, "provincia", { ...m, movimientos: [] })).toBe(provs);
    expect(geomPadresEfectiva(provs, "pais", m)).toBe(provs);
  });

  it("delta del padre observado: suma de indicadores; los votos solo si no vienen ya de la baseline", async () => {
    const { h, m } = await movidosTrevino();
    const afectados = h.afectados;
    const conPob = {
      ...m,
      items: new Map([["09001", conColumnas({ ...m.items.get("09001")!, indicadores: { poblacion: 1000 } })]]),
    };
    const burgos = conColumnas({ ...muni("09", { A: 150, B: 410 }), indicadores: { poblacion: 350000 } });
    const alava = conColumnas({ ...muni("01", { A: 1000 }), indicadores: { poblacion: 330000 } });
    const [b, a] = ajustarPadresObservados([burgos, alava], {
      nivelPadre: "provincia", nivelesHijos: ["municipio", "seccion"], movidos: conPob, afectados, sinVotos: true,
    });
    expect(columnas(b).indicadores?.poblacion).toBe(349000);
    expect(columnas(a).indicadores?.poblacion).toBe(331000);
    expect(plana(b).partidos.find((p) => p.sigla === "A")?.votos).toBe(150); // intactos
    expect(a.reasignacion?.entradas).toEqual([{ nivel: "municipio", codigo: "09001" }]);
    const [b2] = ajustarPadresObservados([burgos, alava], {
      nivelPadre: "provincia", nivelesHijos: ["municipio"], movidos: conPob, afectados, sinVotos: false,
    });
    expect(plana(b2).partidos.find((p) => p.sigla === "A")?.votos).toBe(50);
    // Sin movidos de ese nivel, la MISMA lista.
    const lista = [burgos];
    expect(ajustarPadresObservados(lista, { nivelPadre: "pais", nivelesHijos: ["1"], movidos: conPob, afectados, sinVotos: false })).toBe(lista);
    expect(ajustarPadresObservados(lista, { nivelPadre: "provincia", nivelesHijos: ["seccion"], movidos: conPob, afectados, sinVotos: false })).toBe(lista);
  });
});

describe("secciones movidas de municipio (por padre: municipio)", () => {
  // La misma España mínima con el nivel sección debajo del municipio.
  const RAW_SEC: HierarchyData = {
    ...RAW,
    niveles: [...RAW.niveles, { key: "seccion", depth: 3, entityType: "seccion", labelSing: "Sec", labelPlur: "Secs", porEntidad: true }],
  };
  const SEC = "0900101001"; // una sección de Treviño
  const SECCION: UbicacionReasignada = {
    id: "r-sec",
    hijo: { nivel: "seccion", codigo: SEC },
    padre: { nivel: "municipio", codigo: "01001" },
  };
  const GEOM_SEC_TREVINO: GeoFeatureCollection = {
    type: "FeatureCollection",
    features: [
      cuadrado(SEC, 0, { padre: "09001" }),
      cuadrado("0900101002", 1, { padre: "09001" }),
    ],
  };
  const RES_SEC_TREVINO = resultados([muni(SEC, { A: 30, B: 5 }), muni("0900101002", { A: 70, B: 5 })]);

  beforeEach(() => {
    sembrar(RAW_SEC);
    // Las claves del drill a un municipio: las del cargador genérico (`["geom", <profundidad>, <código>]`).
    qc.setQueryData(["geom", "4", "09001", null, null], GEOM_SEC_TREVINO);
    qc.setQueryData(["results", "seccion", ELECCION, "municipio:09001"], RES_SEC_TREVINO);
  });

  it("es un nivel por padre", () => {
    // Por la jerarquía (las secciones no viajan en sus aristas; las provincias sí), no por su nombre.
    const h = buildHierarchy(RAW_SEC);
    expect(esNivelPorPadre("seccion", h)).toBe(true);
    expect(esNivelPorPadre("municipio", h)).toBe(true);
    expect(esNivelPorPadre("provincia", h)).toBe(false);
    expect(esNivelPorPadre("ccaa", h)).toBe(false);
  });

  it("se pide a su municipio de origen con las claves del drill; su padre, reescrito", async () => {
    useAppStore.setState({ reasignaciones: [SECCION] });
    const { result } = usarMovidos();
    await waitFor(() => expect(result.current.m.listo).toBe(true));
    const { h, m } = result.current;
    expect(fetch).not.toHaveBeenCalled();
    expect(m.movimientos).toEqual([
      { hijo: { nivel: "seccion", codigo: SEC }, origen: { nivel: "municipio", codigo: "09001" }, destino: { nivel: "municipio", codigo: "01001" } },
    ]);
    expect(m.features.get(SEC)?.properties).toMatchObject({ padre: "01001" });
    expect(m.restantesDe.get("09001")?.map((f) => f.properties.clave)).toEqual(["0900101002"]);
    expect(plana(res(m.items.get(SEC)))?.partidos.map((p) => p.votos)).toEqual([30, 5]);
    expect(m.entradasPorDestino.get("01001")?.items.map((it) => it.clave)).toEqual([SEC]);

    // Delta PROFUNDO: la sección cruza de Burgos a Álava (y de Castilla y León al País
    // Vasco) aunque ninguna de las dos sea su padre directo.
    expect(h.afectados.salidasProfundasDe({ nivel: "provincia", codigo: "09" })).toEqual([{ nivel: "seccion", codigo: SEC }]);
    expect(h.afectados.entradasProfundasDe({ nivel: "ccaa", codigo: "16" })).toEqual([{ nivel: "seccion", codigo: SEC }]);
    const circ = [
      { clave: "01", nombre: "Álava", escanos: 4, votos_validos: 1000, votos_por_partido: { A: 520, B: 480 } },
      { clave: "09", nombre: "Burgos", escanos: 4, votos_validos: 560, votos_por_partido: { A: 150, B: 410 } },
    ];
    const out = ajustarCircunscripciones(circ, h.afectados, itemsPorUnidad(m), "provincia");
    expect(out[0].votos_por_partido).toEqual({ A: 550, B: 485 });
    expect(out[1].votos_por_partido).toEqual({ A: 120, B: 405 });

    // El dato observado de la provincia, por la sección (si se piden las secciones).
    const conPob = { ...m, items: new Map([[SEC, conColumnas({ ...m.items.get(SEC)!, indicadores: { poblacion: 40 } })]]) };
    const burgos = conColumnas({ ...muni("09", { A: 150, B: 410 }), indicadores: { poblacion: 350000 } });
    const [b] = ajustarPadresObservados([burgos], {
      nivelPadre: "provincia", nivelesHijos: ["municipio", "seccion"], movidos: conPob, afectados: h.afectados, sinVotos: true,
    });
    expect(columnas(b).indicadores?.poblacion).toBe(349960);
    expect(b.reasignacion?.salidas).toEqual([{ nivel: "seccion", codigo: SEC }]);
    // El municipio de origen se re-disuelve desde la sección que le queda.
    const munis = [cuadrado("09001", 0), cuadrado("01001", 3)];
    const ef = geomPadresEfectiva(munis, "municipio", m);
    expect(JSON.stringify(ef[0].geometry)).not.toContain("[0,0]");
    expect((ef[1].geometry as GeoJSON.MultiPolygon).coordinates.length).toBe(2);
  });

  it("sección y su municipio movidos: cuenta la hoja más externa (sin contar dos veces)", async () => {
    // Treviño entero a Álava y una de sus secciones se queda en Burgos (a 09002).
    useAppStore.setState({
      reasignaciones: [
        TREVINO,
        { id: "r-sec2", hijo: { nivel: "seccion", codigo: SEC }, padre: { nivel: "municipio", codigo: "09002" } },
      ],
    });
    const { result } = usarMovidos();
    await waitFor(() => expect(result.current.m.listo).toBe(true));
    const { h, m } = result.current;
    expect(m.movimientos).toHaveLength(2);
    // Sale de Burgos el municipio entero (con la sección dentro) y vuelve a entrar la sección.
    expect(h.afectados.salidasProfundasDe({ nivel: "provincia", codigo: "09" })).toEqual([{ nivel: "municipio", codigo: "09001" }]);
    expect(h.afectados.entradasProfundasDe({ nivel: "provincia", codigo: "09" })).toEqual([{ nivel: "seccion", codigo: SEC }]);
    const circ = [
      { clave: "01", nombre: "Álava", escanos: 4, votos_validos: 1000, votos_por_partido: { A: 520, B: 480 } },
      { clave: "09", nombre: "Burgos", escanos: 4, votos_validos: 560, votos_por_partido: { A: 150, B: 410 } },
    ];
    const out = ajustarCircunscripciones(circ, h.afectados, itemsPorUnidad(m), "provincia");
    // Treviño = {A:100, B:10}; la sección = {A:30, B:5}: Álava gana 70/5, Burgos pierde 70/5.
    expect(out[0].votos_por_partido).toEqual({ A: 590, B: 485 });
    expect(out[1].votos_por_partido).toEqual({ A: 80, B: 405 });
    // La sección lleva su municipio NUEVO por su `padre`; la provincia de éste la dice la jerarquía
    // efectiva (fase 3, C8: ya no se reescribe su `provincia_codigo_ine`).
    expect(m.features.get(SEC)?.properties.padre).toBe("09002");
    expect(m.features.get(SEC)?.properties).not.toHaveProperty("provincia_codigo_ine");
    expect(h.hierarchy.parentOf("09002", "municipio")).toBe("09");
  });

  it("si el municipio que la contiene no llega, la sección tampoco se aplica", async () => {
    useAppStore.setState({
      reasignaciones: [
        TREVINO,
        { id: "r-sec2", hijo: { nivel: "seccion", codigo: SEC }, padre: { nivel: "municipio", codigo: "09002" } },
      ],
    });
    qc.removeQueries({ queryKey: ["results", "municipio"] }); // el fetch rechaza → error
    const { result } = usarMovidos();
    await waitFor(() => expect(result.current.m.listo).toBe(true));
    const { h, m } = result.current;
    expect(m.todos).toHaveLength(2);
    expect(m.movimientos).toEqual([]);
    // C2: Treviño falla (permanente) y su sección, que SÍ llegó, espera a que se aplique.
    expect(m.estados.get("municipio:09001")).toBe("error");
    expect(m.estados.get(`seccion:${SEC}`)).toBe("dependiente");
    const circ = [{ clave: "09", nombre: "Burgos", escanos: 4, votos_validos: 560, votos_por_partido: { A: 150, B: 410 } }];
    expect(ajustarCircunscripciones(circ, h.afectados, itemsPorUnidad(m), "provincia")).toBe(circ);
  });
});

describe("useBaseSimulacion (la base de la simulación, de las filas de las circunscripciones)", () => {
  // Las filas de las circunscripciones que ya pide el mapa (la misma consulta): de ellas sale la base.
  const RESULTADOS = resultados([
    { ...provItem("01", 520, 480, 2, 2), nombre: "Álava" },
    { ...provItem("09", 150, 410, 1, 3), nombre: "Burgos" },
  ]);

  it("mueve los votos de Treviño de Burgos a Álava y en Real re-reparte solo esas dos (Σ escaños igual)", async () => {
    qc.setQueryData(["results", "provincia", ELECCION], RESULTADOS);
    useAppStore.setState({ reasignaciones: [TREVINO] });
    const { result } = renderHook(() => ({ b: useBaseSimulacion(), h: useHierarchy() }), { wrapper });
    await waitFor(() => expect(result.current.b.movidos.listo).toBe(true));
    const { b, h } = result.current;
    const circ = b.data!.circunscripciones;
    expect(circ.find((c) => c.clave === "01")?.votos_por_partido).toEqual({ A: 620, B: 490 });
    expect(circ.find((c) => c.clave === "09")?.votos_por_partido).toEqual({ A: 50, B: 400 });
    expect([...b.cambiadas].sort()).toEqual(["01", "09"]);

    const provItems: ResultadoAmbito[] = [
      conBloque({ ...muni("01", { A: 520, B: 480 }), partidos: [
        { sigla: "A", color: "#f00", votos: 520, pct: 0.52, escanos: 2 },
        { sigla: "B", color: "#00f", votos: 480, pct: 0.48, escanos: 2 },
      ] }),
      conBloque({ ...muni("09", { A: 150, B: 410 }), partidos: [
        { sigla: "A", color: "#f00", votos: 150, pct: 0.27, escanos: 1 },
        { sigla: "B", color: "#00f", votos: 410, pct: 0.73, escanos: 3 },
      ] }),
      conBloque({ ...muni("28", { A: 1 }), partidos: [{ sigla: "A", color: "#f00", votos: 1, pct: 1, escanos: 1 }] }),
    ];
    const real = simulacionAjustada(null, circ, provItems, [], h.afectados, b.cambiadas, "provincia");
    const esc = (it: ResultadoAmbito) => plana(it).partidos.reduce((s, p) => s + p.escanos, 0);
    expect(real.map(esc)).toEqual([4, 4, 1]);
    expect(real[2]).toBe(provItems[2]); // la intacta conserva su reparto oficial (y su identidad)
    expect(plana(real[1]).partidos.find((p) => p.sigla === "A")?.votos).toBe(50);
    expect(real[1].reasignacion?.salidas).toEqual([{ nivel: "municipio", codigo: "09001" }]);
    // Sin cambiadas, exactamente lo de antes.
    expect(simulacionAjustada(null, circ, provItems, [], h.afectados, new Set(), "provincia")).toBe(provItems);
  });

  it("una provincia virtual es una circunscripción nueva de 0 escaños que recibe los votos de sus municipios", async () => {
    qc.setQueryData(["results", "provincia", ELECCION], RESULTADOS);
    useAppStore.setState({
      virtuales: [{ id: "v1", nivel: "provincia", label: "Enclave", color: "#123456", padre: { nivel: "ccaa", codigo: "08" } }],
      reasignaciones: [{ id: "r-vir", hijo: { nivel: "municipio", codigo: "09001" }, padre: { nivel: "provincia", codigo: "VIR:v1" } }],
    });
    const { result } = renderHook(
      () => ({ b: useBaseSimulacion(true, { nombreDeVirtual: (v) => `Provincia de ${v.label}` }), h: useHierarchy() }),
      { wrapper },
    );
    await waitFor(() => expect(result.current.b.cambiadas.has("09")).toBe(true));
    const { b, h } = result.current;
    const circ = b.data!.circunscripciones;
    expect(circ.find((c) => c.clave === "09")?.votos_por_partido).toEqual({ A: 50, B: 400 });
    expect(circ.find((c) => c.clave === "VIR:v1")).toMatchObject({
      nombre: "Provincia de Enclave", escanos: 0, votos_validos: 110, votos_por_partido: { A: 100, B: 10 },
    });
    expect([...b.cambiadas].sort()).toEqual(["09", "VIR:v1"]);

    // En Real: Burgos re-reparte sus 4 entre lo que le queda; la virtual, con su stub
    // (lo inyecta el llamante), sale con 0 escaños y sus votos. Σ escaños igual.
    const provItems: ResultadoAmbito[] = [
      conBloque({ ...muni("09", { A: 150, B: 410 }), partidos: [
        { sigla: "A", color: "#f00", votos: 150, pct: 0.27, escanos: 1 },
        { sigla: "B", color: "#00f", votos: 410, pct: 0.73, escanos: 3 },
      ] }),
      conBloque({ ...muni("VIR:v1", {}), partidos: [] }),
    ];
    const real = simulacionAjustada(null, circ, provItems, [], h.afectados, b.cambiadas, "provincia");
    const esc = (it: ResultadoAmbito) => plana(it).partidos.reduce((s, p) => s + p.escanos, 0);
    expect(real.map(esc)).toEqual([4, 0]);
    expect(plana(real[1]).partidos.map((p) => [p.sigla, p.votos, p.escanos])).toEqual([["A", 100, 0], ["B", 10, 0]]);
    expect(real[1].reasignacion?.entradas).toEqual([{ nivel: "municipio", codigo: "09001" }]);
    // Sin el stub de la virtual no se cae nada: solo las que vienen.
    expect(simulacionAjustada(null, circ, [provItems[0]], [], h.afectados, b.cambiadas, "provincia")).toHaveLength(1);
  });

  it("sin reasignaciones: la base de las filas, la MISMA entre renders, y ninguna petición (la consulta es la del mapa)", async () => {
    qc.setQueryData(["results", "provincia", ELECCION], RESULTADOS);
    const { result, rerender } = renderHook(() => useBaseSimulacion(), { wrapper });
    await waitFor(() => expect(result.current.data).toBeDefined());
    const data = result.current.data!;
    expect(data.circunscripciones.map((c) => [c.clave, c.escanos, c.votos_validos, c.votos_por_partido])).toEqual([
      ["01", 4, 1000, { A: 520, B: 480 }],
      ["09", 4, 560, { A: 150, B: 410 }],
    ]);
    expect(data.partidos).toEqual([{ sigla: "A", color: "#f00" }, { sigla: "B", color: "#00f" }]);
    rerender();
    expect(result.current.data).toBe(data);
    expect(result.current.movidos).toBe(SIN_MOVIDOS);
    expect(result.current.cambiadas.size).toBe(0);
    expect(vi.mocked(fetch)).not.toHaveBeenCalled();
  });

  it("de una elección que no se simula no hay base (como el 404 de la ruta vieja)", async () => {
    qc.setQueryData(["results", "provincia", ELECCION], { ...RESULTADOS, eleccion: { id: ELECCION, regla: null } });
    const { result } = renderHook(() => useBaseSimulacion(), { wrapper });
    await new Promise((r) => setTimeout(r, 50));
    expect(result.current.data).toBeUndefined();
  });
});

const coordBase = (over: Partial<CoordenadaVista>): CoordenadaVista => ({
  eleccionId: ELECCION, nivel: "provincia", drillPath: [], expandidas: [], colapsadas: [],
  viewportBbox: null, modoLibre: false, fuenteFronteras: useAppStore.getState().fuenteFronteras,
  asOf: null, selectionGroups: [], autocompletar: true, fusiones: [], fusionesVisibles: true,
  vistaUrlPendiente: false, ...over,
});
const provItem = (codigo: string, a: number, b: number, ea: number, eb: number): ResultadoAmbito => (conBloque({
  ...muni(codigo, { A: a, B: b }),
  escanos_circunscripcion: ea + eb,
  partidos: [
    { sigla: "A", color: "#f00", votos: a, pct: a / (a + b), escanos: ea },
    { sigla: "B", color: "#00f", votos: b, pct: b / (a + b), escanos: eb },
  ],
}));
/** Las B de la comparación con la que se prueba la virtual: «Real» como otra simulación, y la misma
 *  elección como otra (la caché es la misma: lo que se prueba es la resolución, no la carga). */
const B_SIMULACION = nuevaComparacion({ versionId: "real" });
const B_ELECCION = nuevaComparacion(bDeEleccion({ eleccionId: ELECCION }));
/** El resultado electoral de una fila del contrato (`esResultado`); `undefined` si no lo trae. */
const res = (it?: Fila): ResultadoAmbito | undefined => (it && esResultado(it) ? it : undefined);
const esc = (it?: Fila) => plana(res(it))?.partidos.reduce((s, p) => s + p.escanos, 0);

// Contornos SERVIDOS (`/api/geom/efectiva`): desde la fase 3, C10, se piden por la CLAVE de cada
// unidad (`id:N`). Este fixture nombra provincias y municipios por su código INE (el de antes de C6a y
// C7): no se pide ninguno y manda el RESPALDO en cliente. Lo servido por clave, pedido y aplicado, en
// `comunidadesPorClave.test.tsx` y `contornoEfectivo.test.ts`.
const pidioContornos = () =>
  vi.mocked(fetch).mock.calls.map(([u]) => String(u)).filter((u) => u.startsWith("/api/geom/efectiva"));

describe("useTerritoryDataDe con un municipio movido de provincia (electoral, Real)", () => {
  beforeEach(() => {
    useAppStore.setState({
      reasignaciones: [TREVINO],
      // El resultado electoral (fase 2, E5: antes `metrica: null`).
      dato: { ...useAppStore.getState().dato, metrica: { kind: "resultado" } },
    });
    qc.setQueryData(CLAVE_PROVINCIAS, {
      type: "FeatureCollection",
      features: [cuadrado("09", 0), cuadrado("01", 3)],
    } satisfies GeoFeatureCollection);
    qc.setQueryData(["results", "provincia", ELECCION], resultados([
      provItem("01", 520, 480, 2, 2),
      provItem("09", 150, 410, 1, 3),
    ]));
    qc.setQueryData(["results", "municipio", ELECCION, "provincia:01"], resultados([muni("01001", { A: 420, B: 470 })]));
  });

  it("drill en Álava: Treviño aparece, con su pertenencia reescrita", async () => {
    const coord = coordBase({ nivel: "municipio", drillPath: [{ nivel: "provincia", codigo: "01" }] });
    const { result } = renderHook(() => useTerritoryDataDe(coord), { wrapper });
    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(result.current.items.map((it) => it.clave).sort()).toEqual(["01001", "09001"]);
    const f = result.current.geom?.features.find((x) => x.properties.clave === "09001");
    expect(f?.properties.padre).toBe("01");
  });

  it("drill en Burgos: Treviño ya no está", async () => {
    const coord = coordBase({ nivel: "municipio", drillPath: [{ nivel: "provincia", codigo: "09" }] });
    const { result } = renderHook(() => useTerritoryDataDe(coord), { wrapper });
    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(result.current.items.map((it) => it.clave)).toEqual(["09002"]);
  });

  it("vista por provincias: votos y escaños siguen a Treviño (Σ igual) y los contornos cambian", async () => {
    const { result } = renderHook(() => useTerritoryDataDe(coordBase({})), { wrapper });
    await waitFor(() => {
      expect(result.current.loading).toBe(false);
      const burgos = result.current.items.find((it) => it.clave === "09");
      expect(plana(res(burgos))?.partidos.find((p) => p.sigla === "A")?.votos).toBe(50);
    });
    const porCodigo = new Map(result.current.items.map((it) => [it.clave, it]));
    expect(plana(res(porCodigo.get("01")))?.partidos.find((p) => p.sigla === "A")?.votos).toBe(620);
    expect([esc(porCodigo.get("01")), esc(porCodigo.get("09"))]).toEqual([4, 4]);
    const alava = result.current.geom?.features.find((x) => x.properties.clave === "01");
    expect((alava?.geometry as GeoJSON.MultiPolygon).coordinates.length).toBe(2);
  });

  // Fase 3, C6b: las filas de la base son `filasNivel(<su nivel>)` (antes `scenProvAjustado`) y las
  // reales, `filasNivel(<su nivel>, { real: true })` (antes `provItems`, sin escenario ni delta).
  it("las filas de la base llevan el delta del dato observado; las reales, no", async () => {
    falso.activo = true;
    const { result } = renderHook(() => useTerritoryDataDe(coordBase({})), { wrapper });
    await waitFor(() => {
      const burgos = result.current.filasNivel("provincia").find((it) => it.clave === "09");
      expect(columnas(burgos)?.indicadores?.poblacion).toBe(349000);
    });
    const por = new Map(result.current.filasNivel("provincia").map((it) => [it.clave, it]));
    expect(columnas(por.get("01"))?.indicadores?.poblacion).toBe(331000);
    expect(por.get("01")?.reasignacion?.entradas).toEqual([{ nivel: "municipio", codigo: "09001" }]);
    // Los votos ya vienen ajustados por la baseline: los mismos en ambas listas.
    expect(plana(res(por.get("09")))?.partidos.find((p) => p.sigla === "A")?.votos).toBe(50);
    // Las reales no llevan delta de indicadores.
    expect(columnas(result.current.filasNivel("provincia", { real: true }).find((it) => it.clave === "09"))?.indicadores).toBeUndefined();
    // Re-enriquecer (como el Inspector con sus `extra`) no devuelve el valor oficial.
    const POB = new Map([["poblacion", new Map([["09", 350000]])], ["extra", new Map([["09", 5]])]]);
    const [b] = enriquecerConIndicadores([por.get("09")!], POB);
    expect(columnas(b).indicadores).toMatchObject({ poblacion: 349000, extra: 5 });
  });

  it("sin reasignaciones ni simulación, las filas de la base son las reales (la misma lista)", async () => {
    falso.activo = true;
    useAppStore.setState({ reasignaciones: [] });
    const { result } = renderHook(() => useTerritoryDataDe(coordBase({})), { wrapper });
    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(result.current.filasNivel("provincia")).toBe(result.current.filasNivel("provincia", { real: true }));
  });

  describe("contornos servidos (F4-c)", () => {
    const CCAA_GEOM: GeoFeatureCollection = {
      type: "FeatureCollection",
      features: [cuadrado("08", 0), cuadrado("16", 3)],
    };
    // Las comunidades llegan por el cargador genérico (fase 3, C5a): el primer nivel bajo la raíz,
    // con la clave de caché del camino general, cada una por su código (aquí, sin clave).
    beforeEach(() => qc.setQueryData(["geom", "1", "ESP", null, null], CCAA_GEOM));

    it("sin claves no se pide ningún contorno: Álava y Burgos con el respaldo (Álava anexa Treviño)", async () => {
      const { result } = renderHook(() => useTerritoryDataDe(coordBase({})), { wrapper });
      await waitFor(() => {
        expect(result.current.loading).toBe(false);
        const alava = result.current.geom?.features.find((f) => f.properties.clave === "01");
        expect((alava?.geometry as GeoJSON.MultiPolygon | undefined)?.coordinates).toHaveLength(2);
      });
      const geom = new Map(result.current.geom!.features.map((f) => [f.properties.clave, f]));
      expect(geom.get("01")!.properties.nombre).toBe("01");
      expect(pidioContornos()).toEqual([]);
    });

    it("`padresGeom` en la vista de provincias: las CCAA EFECTIVAS, con el respaldo", async () => {
      const { result } = renderHook(() => useTerritoryDataDe(coordBase({})), { wrapper });
      await waitFor(() => {
        const cyl = result.current.padresGeom?.features.find((f) => f.properties.clave === "08");
        expect(JSON.stringify(cyl?.geometry ?? null)).toContain("[2,0]");
      });
      // Las comunidades EFECTIVAS (desde C9d, el contrato ya no expone su colección aparte).
      const padres = result.current.padresGeom!;
      expect(padres.features.map((f) => f.properties.clave)).toEqual(["08", "16"]);
      // Castilla y León re-disuelta desde Burgos sin Treviño.
      expect(JSON.stringify(padres.features[0].geometry)).not.toContain("[0,0]");
      expect(pidioContornos()).toEqual([]);
    });

    it("con el escenario (Treviño a Álava), cambiar de indicador no cambia la identidad de `geom` ni de `padresGeom` (C9d, ronda 1)", async () => {
      // El mapa vuelve a subir la colección entera cada vez que cambian de identidad; sus contornos
      // efectivos no dependen del dato.
      // De un indicador a otro. Las piezas movidas (`movidos`) cambian de identidad con cada dato (sus filas
      // llevan el dato activo); las geometrías leen una vista de ellas que solo cambia con lo geométrico
      // (`movidosGeom`, fase 3, C9f): en `main` (a72307e) los contornos efectivos cambiaban 2 veces aquí. Del
      // indicador al resultado electoral (y vuelta) sí se rehacen: con resultados o sin ellos, `useMovidos`
      // rehace sus piezas enteras.
      const poblacion = DATOS_SUCESIVOS[0];
      useAppStore.setState({ dato: poblacion });
      const r = await cambiosDeIdentidad(() => useTerritoryDataDe(coordBase({})), {
        wrapper,
        qc,
        datos: [DATOS_SUCESIVOS[2], poblacion],
      });
      expect(r.vista.geom?.features.length).toBeGreaterThan(0);
      expect(r.vista.padresGeom).not.toBeNull();
      expect({ geom: r.geom, padres: r.padres }).toEqual({ geom: 0, padres: 0 });
    }, 20_000);

    it("sin reasignaciones `padresGeom` son las CCAA del servidor y no se pide ningún contorno", async () => {
      useAppStore.setState({ reasignaciones: [] });
      const { result } = renderHook(() => useTerritoryDataDe(coordBase({})), { wrapper });
      await waitFor(() => expect(result.current.padresGeom).toBe(CCAA_GEOM));
      expect(result.current.paisAfectado).toBe(false);
      expect(pidioContornos()).toEqual([]);
    });

    it("mientras el origen de la pieza no llega, el contorno no cambia (contorno y cifra cambian a la vez)", async () => {
      // Sin los municipios de Burgos en la caché (y sin red), Treviño no se aplica.
      qc.removeQueries({ queryKey: ["geom", "3", "09", null, null] });
      const { result } = renderHook(() => useTerritoryDataDe(coordBase({})), { wrapper });
      await waitFor(() => expect(result.current.reasignacionesPendientes.get("r-trevino")).toBe("error"));
      const alava = result.current.geom?.features.find((f) => f.properties.clave === "01");
      expect(alava?.geometry).toEqual(cuadrado("01", 3).geometry);
    });

    it("`padresGeom` en la vista de municipios de Álava: su provincia efectiva; en la de comunidades, la nación", async () => {
      qc.setQueryData(["geom", "0", "ESP", null, null], { type: "FeatureCollection", features: [cuadrado("ESP", 0)] });
      const { result } = renderHook(
        () => ({
          muni: useTerritoryDataDe(coordBase({ nivel: "municipio", drillPath: [{ nivel: "provincia", codigo: "01" }] })),
          ccaa: useTerritoryDataDe(coordBase({ nivel: "ccaa" })),
        }),
        { wrapper },
      );
      // Álava con Treviño anexado (el respaldo).
      await waitFor(() =>
        expect((result.current.muni.padresGeom?.features[0]?.geometry as GeoJSON.MultiPolygon | undefined)?.coordinates).toHaveLength(2),
      );
      expect(result.current.muni.padresGeom!.features.map((f) => f.properties.clave)).toEqual(["01"]);
      await waitFor(() => expect(result.current.ccaa.padresGeom?.features.map((f) => f.properties.clave)).toEqual(["ESP"]));
    });
  });
});

describe("useTerritoryDataDe genérico (F4-b): virtuales, ámbitos afectados y secciones", () => {
  // La España mínima con La Rioja (17, con Logroño 26), Soria (42) en Castilla y León y el
  // nivel sección: lo justo para que haya niveles intermedios entre el ámbito y lo pedido.
  const RAW_F4: HierarchyData = {
    ...RAW,
    // Las secciones, más que el tope del servidor (las de la BD): la navegación por zoom las pide por el
    // bbox de la pantalla (fase 3, C11: `nivelPorBbox`, por cuántas son y no por el nombre del nivel).
    niveles: [
      ...RAW.niveles,
      { key: "seccion", depth: 3, entityType: "seccion", labelSing: "Sec", labelPlur: "Secs", porEntidad: true, nUnidades: 36446 },
    ],
    edges: [
      ...RAW.edges,
      { hijoCodigo: "26", hijoNivel: "provincia", padreCodigo: "17", padreNivel: "ccaa" },
      { hijoCodigo: "42", hijoNivel: "provincia", padreCodigo: "08", padreNivel: "ccaa" },
      { hijoCodigo: "17", hijoNivel: "ccaa", padreCodigo: "ESP", padreNivel: "nacion" },
    ],
  };
  const COMUNIDADES_F4 = [...COMUNIDADES, ubiRaiz("17", "La Rioja")];
  const ENCLAVE: UbicacionVirtual = {
    id: "v1", nivel: "provincia", label: "Enclave", color: "#123456", padre: { nivel: "ccaa", codigo: "16" },
  };
  const A_ENCLAVE: UbicacionReasignada = {
    id: "r-vir", hijo: { nivel: "municipio", codigo: "09001" }, padre: { nivel: "provincia", codigo: "VIR:v1" },
  };
  const BURGOS_A_RIOJA: UbicacionReasignada = {
    id: "r-burgos", hijo: { nivel: "provincia", codigo: "09" }, padre: { nivel: "ccaa", codigo: "17" },
  };
  // Lo pedido a `/api/geom` y `/api/results`. Los contornos servidos (`/api/geom/efectiva`)
  // van aparte: admiten un `VIR:` como padre (con `con`) y los prueba su propio bloque.
  const urlsPedidas = () =>
    vi.mocked(fetch).mock.calls.map(([u]) => String(u)).filter((u) => !u.startsWith("/api/geom/efectiva"));
  const codigos = (xs: ReadonlyArray<{ clave: string }> | undefined) => (xs ?? []).map((x) => x.clave).sort();
  const fcodigos = (fc: GeoFeatureCollection | undefined) => codigos(fc?.features.map((f) => f.properties));

  beforeEach(() => {
    sembrar(RAW_F4);
    sembrarRaiz(COMUNIDADES_F4);
    useAppStore.setState({ reasignaciones: [], virtuales: [], dato: { ...useAppStore.getState().dato, metrica: { kind: "resultado" } } });
    qc.setQueryData(["geom", "0", "ESP", null, null], { type: "FeatureCollection", features: [cuadrado("ESP", 0)] });
    qc.setQueryData(CLAVE_PROVINCIAS, {
      type: "FeatureCollection",
      features: [cuadrado("09", 0), cuadrado("01", 3), cuadrado("26", 6), cuadrado("42", 9)],
    } satisfies GeoFeatureCollection);
    qc.setQueryData(["results", "provincia", ELECCION], resultados([
      provItem("01", 520, 480, 2, 2),
      provItem("09", 150, 410, 1, 3),
      provItem("26", 300, 100, 3, 1),
      provItem("42", 200, 200, 1, 1),
    ]));
    qc.setQueryData(["results", "municipio", ELECCION, "provincia:01"], resultados([muni("01001", { A: 420, B: 470 })]));
  });

  describe("Treviño → provincia virtual (`VIR:v1`, colgada del País Vasco)", () => {
    beforeEach(() => useAppStore.setState({ virtuales: [ENCLAVE], reasignaciones: [A_ENCLAVE] }));

    it("dentro de la virtual, por municipios, con la vista del enlace aún sin aplicar: cargando, no un mapa vacío (C9f)", async () => {
      // Sin el escenario aplicado la virtual «no existe»: su plan no pide nada y la unión es una colección
      // vacía «ya cargada». Se espera (lo cuenta el cargador genérico); al aplicarse, Treviño.
      const dentro = { nivel: "municipio", drillPath: [{ nivel: "provincia", codigo: "VIR:v1" }] };
      let pendiente = true;
      const { result, rerender } = renderHook(() => useTerritoryDataDe(coordBase({ ...dentro, vistaUrlPendiente: pendiente })), { wrapper });
      await new Promise((r) => setTimeout(r, 200));
      expect(result.current.loading).toBe(true);
      pendiente = false;
      rerender();
      await waitFor(() => expect(result.current.loading).toBe(false));
      expect(result.current.geom?.features.map((f) => f.properties.clave)).toContain("09001");
    });

    it("vista por provincias: la virtual es un item con sus votos y 0 escaños, con contorno; Burgos sin Treviño", async () => {
      const { result } = renderHook(() => useTerritoryDataDe(coordBase({})), { wrapper });
      await waitFor(() => {
        expect(result.current.loading).toBe(false);
        expect(plana(res(result.current.items.find((it) => it.clave === "VIR:v1")))?.partidos).toHaveLength(2);
      });
      const por = new Map(result.current.items.map((it) => [it.clave, it]));
      const vir = res(por.get("VIR:v1"))!;
      expect(vir.nombre).toBe("Enclave");
      expect(plana(vir).partidos.map((p) => [p.sigla, p.votos, p.escanos])).toEqual([["A", 100, 0], ["B", 10, 0]]);
      expect(vir.reasignacion?.entradas).toEqual([{ nivel: "municipio", codigo: "09001" }]);
      // Burgos conserva sus 4 escaños y los re-reparte entre lo que le queda.
      expect(plana(res(por.get("09")))?.partidos.find((p) => p.sigla === "A")?.votos).toBe(50);
      expect(esc(por.get("09"))).toBe(4);
      expect(esc(por.get("01"))).toBe(4);
      // Contornos: la virtual disuelta de Treviño; Burgos re-disuelto sin él.
      const geom = result.current.geom!;
      expect(geom.features.some((f) => f.properties.clave === "VIR:v1")).toBe(true);
      const burgos = geom.features.find((f) => f.properties.clave === "09");
      expect(JSON.stringify(burgos?.geometry)).not.toContain("[0,0]");
      // La lista de provincias del escenario la lleva; la real, no.
      // Las filas reales de la base llevan la virtual (antes `provItemsEf`).
      expect(codigos(result.current.filasNivel("provincia", { real: true }))).toEqual(["01", "09", "26", "42", "VIR:v1"]);
      expect(result.current.geom?.features.some((f) => f.properties.clave === "VIR:v1")).toBe(true);
      expect(urlsPedidas().some((u) => u.includes("VIR"))).toBe(false);
    });

    it("la B conserva la virtual: su fila es neutra y el bloque se lo da su circunscripción (enmienda 15)", async () => {
      // Las filas reales de la base (`filasNivel(…, { real: true })`, antes `provItemsEf`) llevan la virtual como fila NEUTRA (fase 2, E10: sin bloque electoral, ni
      // vacío). La B de otra simulación y la de otra elección la resuelven contra su
      // circunscripción inyectada en la baseline: si filtraran las provincias por `esResultado`
      // antes de resolver, la virtual saldría de la B.
      useAppStore.setState({
        nivel: "provincia", drillPath: [], expandidas: [], colapsadas: [], viewportBbox: null, modoLibre: false,
        selectionGroups: [], autocompletar: true, fusiones: [], vistaUrlPendiente: false,
      });
      const { result } = renderHook(
        () => ({ a: useTerritoryData(), sim: useItemsB(B_SIMULACION), otra: useItemsB(B_ELECCION) }),
        { wrapper },
      );
      await waitFor(() => {
        expect(result.current.a.loading).toBe(false);
        expect(result.current.sim.loading).toBe(false);
        expect(result.current.otra.loading).toBe(false);
        expect(plana(res(result.current.sim.itemsB.find((it) => it.clave === "VIR:v1")))?.partidos).toHaveLength(2);
        expect(plana(res(result.current.otra.itemsB.find((it) => it.clave === "VIR:v1")))?.partidos).toHaveLength(2);
      });
      const fila = result.current.a.filasNivel("provincia", { real: true }).find((it) => it.clave === "VIR:v1")!;
      expect(Object.keys(fila).sort()).toEqual(["clave", "id", "nombre"]);
      for (const b of [result.current.sim, result.current.otra]) {
        expect(b.sinDato).toBe(false);
        const vir = res(b.itemsB.find((it) => it.clave === "VIR:v1"))!;
        expect(plana(vir).partidos.map((p) => [p.sigla, p.votos, p.escanos])).toEqual([["A", 100, 0], ["B", 10, 0]]);
        // Burgos, sin Treviño, re-reparte sus 4 en las dos.
        expect(esc(b.itemsB.find((it) => it.clave === "09"))).toBe(4);
      }
    });

    it("la virtual con una pieza sin clave no pide contorno: se dibuja de sus piezas (el respaldo)", async () => {
      const { result } = renderHook(() => useTerritoryDataDe(coordBase({})), { wrapper });
      await waitFor(() => expect(result.current.loading).toBe(false));
      expect(pidioContornos()).toEqual([]);
      await waitFor(() => {
        const vir = result.current.geom?.features.find((f) => f.properties.clave === "VIR:v1");
        expect(vir?.geometry).toBeTruthy();
      });
    });

    it("dentro del País Vasco la virtual es una provincia más (lista de su comunidad efectiva)", async () => {
      const coord = coordBase({ drillPath: [{ nivel: "ccaa", codigo: "16" }] });
      const { result } = renderHook(() => useTerritoryDataDe(coord), { wrapper });
      await waitFor(() => expect(codigos(result.current.items)).toEqual(["01", "VIR:v1"]));
      expect(fcodigos(result.current.geom)).toEqual(["01", "VIR:v1"]);
    });

    it("vista municipio con ámbito `VIR:v1`: Treviño, sin pedir nada al servidor", async () => {
      const coord = coordBase({ nivel: "municipio", drillPath: [{ nivel: "provincia", codigo: "VIR:v1" }] });
      const { result } = renderHook(() => useTerritoryDataDe(coord), { wrapper });
      await waitFor(() => {
        expect(result.current.loading).toBe(false);
        expect(codigos(result.current.items)).toEqual(["09001"]);
      });
      const f = result.current.geom?.features.find((x) => x.properties.clave === "09001");
      expect(f?.properties.padre).toBe("VIR:v1");
      expect(plana(res(result.current.items[0]))?.partidos.map((p) => p.votos)).toEqual([100, 10]);
      expect(urlsPedidas().some((u) => u.includes("VIR"))).toBe(false);
    });

    it("desplegada en la frontera: sus municipios salen de las piezas movidas, sin petición", async () => {
      const coord = coordBase({ expandidas: ["VIR:v1"] });
      const { result } = renderHook(() => useTerritoryDataDe(coord), { wrapper });
      await waitFor(() => expect(fcodigos(result.current.geom)).toContain("09001"));
      expect(fcodigos(result.current.geom)).not.toContain("VIR:v1");
      expect(codigos(result.current.items)).toContain("09001");
      expect(urlsPedidas().some((u) => u.includes("VIR"))).toBe(false);
    });
  });

  describe("Burgos → La Rioja (y Treviño → Álava): municipios de un ámbito CCAA", () => {
    beforeEach(() => {
      useAppStore.setState({ reasignaciones: [BURGOS_A_RIOJA, TREVINO] });
      // Lo que el servidor sirve por la FK de la base.
      qc.setQueryData(["geom", "3", "17", null, null], {
        type: "FeatureCollection", features: [cuadrado("26001", 6, { padre: "26" })],
      } satisfies GeoFeatureCollection);
      qc.setQueryData(["results", "municipio", ELECCION, "ccaa:17"], resultados([muni("26001", { A: 300, B: 100 })]));
      qc.setQueryData(["geom", "3", "08", null, null], {
        type: "FeatureCollection",
        features: [...GEOM_BURGOS.features, cuadrado("42001", 9, { padre: "42" })],
      } satisfies GeoFeatureCollection);
      qc.setQueryData(
        ["results", "municipio", ELECCION, "ccaa:08"],
        resultados([...RES_BURGOS.items, muni("42001", { A: 200, B: 200 })]),
      );
    });

    it("La Rioja incluye los municipios de Burgos (pedidos a Burgos con la clave del drill) menos Treviño", async () => {
      const coord = coordBase({ nivel: "municipio", drillPath: [{ nivel: "ccaa", codigo: "17" }] });
      const { result } = renderHook(() => useTerritoryDataDe(coord), { wrapper });
      await waitFor(() => {
        expect(result.current.loading).toBe(false);
        expect(codigos(result.current.items)).toEqual(["09002", "26001"]);
      });
      expect(fcodigos(result.current.geom)).toEqual(["09002", "26001"]);
      expect(urlsPedidas()).toEqual([]);
    });

    it("Castilla y León las excluye (Burgos ya no es suya)", async () => {
      const coord = coordBase({ nivel: "municipio", drillPath: [{ nivel: "ccaa", codigo: "08" }] });
      const { result } = renderHook(() => useTerritoryDataDe(coord), { wrapper });
      await waitFor(() => {
        expect(result.current.loading).toBe(false);
        expect(codigos(result.current.items)).toEqual(["42001"]);
      });
      expect(fcodigos(result.current.geom)).toEqual(["42001"]);
    });

    it("el País Vasco gana Treviño aunque su provincia de origen no sea suya", async () => {
      qc.setQueryData(["geom", "3", "16", null, null], GEOM_ALAVA);
      qc.setQueryData(["results", "municipio", ELECCION, "ccaa:16"], resultados([muni("01001", { A: 420, B: 470 })]));
      const coord = coordBase({ nivel: "municipio", drillPath: [{ nivel: "ccaa", codigo: "16" }] });
      const { result } = renderHook(() => useTerritoryDataDe(coord), { wrapper });
      await waitFor(() => expect(codigos(result.current.items)).toEqual(["01001", "09001"]));
    });
  });

  // Fase 3, C5b: el resultado por comunidades se compone de las provincias por la jerarquía EFECTIVA
  // (`agregarEnSusPadres` del módulo electoral; fuera `Comunidad.provincias`). Mover una provincia de
  // comunidad mueve sus votos y sus escaños; la suma de España no cambia.
  describe("Burgos → La Rioja, vista por comunidades: el resultado sigue a la provincia (C5b)", () => {
    const COMUNIDADES_GEOM: GeoFeatureCollection = {
      type: "FeatureCollection",
      features: [
        cuadrado("08", 0, { nombre: "Castilla y León" }),
        cuadrado("16", 3, { nombre: "País Vasco" }),
        cuadrado("17", 6, { nombre: "La Rioja" }),
      ],
    };
    beforeEach(() => qc.setQueryData(["geom", "1", "ESP", null, null], COMUNIDADES_GEOM));

    const votos = (it?: Fila) => plana(res(it))?.partidos.map((p) => [p.sigla, p.votos, p.escanos]);

    it("sin escenario: cada comunidad, sus provincias de la base", async () => {
      const { result } = renderHook(() => useTerritoryDataDe(coordBase({ nivel: "ccaa" })), { wrapper });
      await waitFor(() => {
        expect(result.current.loading).toBe(false);
        expect(plana(res(result.current.items.find((it) => it.clave === "17")))?.partidos).toHaveLength(2);
      });
      const por = new Map(result.current.items.map((it) => [it.clave, it]));
      // Castilla y León = Burgos (A 150, B 410; 1 + 3) + Soria (A 200, B 200; 1 + 1).
      expect(votos(por.get("08"))).toEqual([["B", 610, 4], ["A", 350, 2]]);
      expect(votos(por.get("17"))).toEqual([["A", 300, 3], ["B", 100, 1]]);
    });

    it("con Burgos en La Rioja: La Rioja suma sus votos y sus escaños, Castilla y León los pierde (Σ igual)", async () => {
      useAppStore.setState({ reasignaciones: [BURGOS_A_RIOJA] });
      const { result } = renderHook(() => useTerritoryDataDe(coordBase({ nivel: "ccaa" })), { wrapper });
      await waitFor(() => {
        expect(result.current.loading).toBe(false);
        expect(plana(res(result.current.items.find((it) => it.clave === "17")))?.partidos[0]?.votos).toBe(510);
      });
      const por = new Map(result.current.items.map((it) => [it.clave, it]));
      // La Rioja = Logroño (A 300, B 100; 3 + 1) + Burgos (A 150, B 410; 1 + 3): ganan los de B.
      const rioja = res(por.get("17"))!;
      expect(votos(rioja)).toEqual([["B", 510, 4], ["A", 450, 4]]);
      expect(rioja.nombre).toBe("La Rioja");
      expect(plana(rioja).ganador?.sigla).toBe("B");
      expect(plana(rioja).partidos[0]!.pct).toBeCloseTo(510 / 960, 10);
      expect(plana(rioja).procedencia).toMatchObject({ nHijos: 2, nHijosTotal: 2 });
      // Castilla y León, solo Soria.
      expect(votos(por.get("08"))).toEqual([["A", 200, 1], ["B", 200, 1]]);
      expect(plana(res(por.get("08"))!).procedencia).toMatchObject({ nHijos: 1, nHijosTotal: 1 });
      // Los escaños de España, los mismos: 4 + 8 + 2.
      expect([...por.values()].reduce((t, it) => t + (esc(it) ?? 0), 0)).toBe(14);
    });
  });

  it("sección → municipio de Álava: el LOD de secciones la agrupa bajo su municipio EFECTIVO", async () => {
    const SEC = "0900201001";
    useAppStore.setState({
      reasignaciones: [{ id: "r-sec", hijo: { nivel: "seccion", codigo: SEC }, padre: { nivel: "municipio", codigo: "01001" } }],
    });
    const secDeOrigen = cuadrado(SEC, 1, { padre: "09002" });
    const otraDeOrigen = cuadrado("0900201002", 1.5, { padre: "09002" });
    qc.setQueryData(["geom", "4", "09002", null, null], { type: "FeatureCollection", features: [secDeOrigen, otraDeOrigen] });
    qc.setQueryData(
      ["results", "seccion", ELECCION, "municipio:09002"],
      resultados([muni(SEC, { A: 5, B: 5 }), muni("0900201002", { A: 45, B: 395 })]),
    );
    // El recorte del viewport trae la sección movida (con su FK de la base) y una de Álava.
    const bbox: BBox = [0, 0, 5, 1];
    const deAlava = cuadrado("0100101001", 3, { padre: "01001" });
    qc.setQueryData(["geom", "4", "ESP", null, null, "bbox", bboxKey(bbox)], { type: "FeatureCollection", features: [secDeOrigen, deAlava] });
    qc.setQueryData(
      ["results", "seccion", ELECCION, "bbox", bboxKey(bbox)],
      resultados([muni(SEC, { A: 5, B: 5 }), muni("0100101001", { A: 1, B: 1 })]),
    );

    const coord = coordBase({ expandidas: ["01", "09"], viewportBbox: bbox });
    const { result } = renderHook(() => useTerritoryDataDe(coord), { wrapper });
    await waitFor(() => expect(fcodigos(result.current.geom)).toContain(SEC));
    const geom = result.current.geom!;
    const sec = geom.features.find((f) => f.properties.clave === SEC);
    expect(sec?.properties).toMatchObject({ padre: "01001" });
    // Álava (01001) se sustituye por sus secciones —la movida incluida—; 09002 no tiene
    // ninguna en el recorte y se queda como municipio (y 26/42, sin desplegar, provincias).
    expect(fcodigos(geom)).toEqual(["0100101001", SEC, "09001", "09002", "26", "42"].sort());
    // Y 09002 publica sus votos sin la sección que se fue.
    const m09002 = result.current.items.find((it) => it.clave === "09002");
    expect(plana(res(m09002))?.partidos.map((p) => [p.sigla, p.votos])).toEqual([["B", 395], ["A", 45]]);
  });

  it("C3: una sección movida a un municipio sin otras secciones en el recorte no lo sustituye por una sola", async () => {
    const SEC = "0900201001";
    useAppStore.setState({
      reasignaciones: [{ id: "r-sec", hijo: { nivel: "seccion", codigo: SEC }, padre: { nivel: "municipio", codigo: "01001" } }],
    });
    const secDeOrigen = cuadrado(SEC, 1, { padre: "09002" });
    const otraDeOrigen = cuadrado("0900201002", 1.5, { padre: "09002" });
    qc.setQueryData(["geom", "4", "09002", null, null], { type: "FeatureCollection", features: [secDeOrigen, otraDeOrigen] });
    qc.setQueryData(
      ["results", "seccion", ELECCION, "municipio:09002"],
      resultados([muni(SEC, { A: 5, B: 5 }), muni("0900201002", { A: 45, B: 395 })]),
    );
    // El recorte solo trae secciones de 09002 (la movida y otra): ninguna de Álava (01001).
    const bbox: BBox = [0, 0, 2, 1];
    qc.setQueryData(["geom", "4", "ESP", null, null, "bbox", bboxKey(bbox)], { type: "FeatureCollection", features: [secDeOrigen, otraDeOrigen] });
    qc.setQueryData(
      ["results", "seccion", ELECCION, "bbox", bboxKey(bbox)],
      resultados([muni(SEC, { A: 5, B: 5 }), muni("0900201002", { A: 45, B: 395 })]),
    );

    const coord = coordBase({ expandidas: ["01", "09"], viewportBbox: bbox });
    const { result } = renderHook(() => useTerritoryDataDe(coord), { wrapper });
    await waitFor(() => expect(fcodigos(result.current.geom)).toContain(SEC));
    const geom = result.current.geom!;
    // 01001 sigue siendo UN municipio (con su item), no una sola sección; la movida se
    // queda bajo su municipio de origen, que sí se sustituye por sus secciones.
    expect(fcodigos(geom)).toEqual(["0900201002", SEC, "01001", "09001", "26", "42"].sort());
    expect(geom.features.find((f) => f.properties.clave === SEC)?.properties).toMatchObject({ padre: "09002" });
    expect(codigos(result.current.items)).toContain("01001");
    expect(codigos(result.current.items)).not.toContain("09002");
  });

  it("vista sección de Álava con Treviño dentro: sus secciones, pedidas a Treviño (plan `porHijo`)", async () => {
    useAppStore.setState({ reasignaciones: [TREVINO] });
    const deTrevino = cuadrado("0900101001", 0, { padre: "09001" });
    qc.setQueryData(["geom", "4", "01", null, null], {
      type: "FeatureCollection", features: [cuadrado("0100101001", 3, { padre: "01001" })],
    });
    qc.setQueryData(["results", "seccion", ELECCION, "provincia:01"], resultados([muni("0100101001", { A: 1, B: 1 })]));
    qc.setQueryData(["geom", "4", "09001", null, null], { type: "FeatureCollection", features: [deTrevino] });
    qc.setQueryData(["results", "seccion", ELECCION, "municipio:09001"], resultados([muni("0900101001", { A: 100, B: 10 })]));
    const coord = coordBase({ nivel: "seccion", drillPath: [{ nivel: "provincia", codigo: "01" }] });
    const { result } = renderHook(() => useTerritoryDataDe(coord), { wrapper });
    await waitFor(() => {
      expect(result.current.loading).toBe(false);
      expect(codigos(result.current.items)).toEqual(["0100101001", "0900101001"]);
    });
    expect(fcodigos(result.current.geom)).toEqual(["0100101001", "0900101001"]);
    expect(urlsPedidas()).toEqual([]);
  });

  it("una CCAA movida a un país virtual sale de la suma nacional", async () => {
    useAppStore.setState({
      virtuales: [{ id: "p1", nivel: "pais", label: "Nuevo país", color: "#000", padre: null }],
      reasignaciones: [{ id: "r-ccaa", hijo: { nivel: "ccaa", codigo: "08" }, padre: { nivel: "pais", codigo: "VIR:p1" } }],
    });
    const { result } = renderHook(() => useTerritoryDataDe(coordBase({ nivel: "nacion" })), { wrapper });
    await waitFor(() => expect(result.current.loading).toBe(false));
    const es = res(result.current.items[0])!;
    // Solo Álava (01) y La Rioja (26); Burgos y Soria se fueron con Castilla y León.
    expect(plana(es).partidos.find((p) => p.sigla === "A")?.votos).toBe(520 + 300);
    expect(esc(es)).toBe(8);
  });

  it("C1: una provincia virtual FUERA de la raíz (bajo un país virtual) conserva los votos de sus municipios", async () => {
    // País virtual → comunidad virtual → provincia virtual, y Treviño se va a ella. La
    // virtual no es circunscripción (no cuelga de España): la baseline le quita los votos
    // a Burgos y no se los da a nadie, así que los tiene que componer el escenario desde
    // sus piezas. Antes quedaba con `partidos: []` y el voto se perdía.
    useAppStore.setState({
      virtuales: [
        { id: "p1", nivel: "pais", label: "Nuevo país", color: "#000", padre: null },
        { id: "c1", nivel: "ccaa", label: "Nueva comunidad", color: "#111", padre: { nivel: "pais", codigo: "VIR:p1" } },
        { id: "v1", nivel: "provincia", label: "Enclave", color: "#222", padre: { nivel: "ccaa", codigo: "VIR:c1" } },
      ],
      reasignaciones: [A_ENCLAVE],
    });
    const { result } = renderHook(
      () => ({ prov: useTerritoryDataDe(coordBase({})), nacion: useTerritoryDataDe(coordBase({ nivel: "nacion" })) }),
      { wrapper },
    );
    await waitFor(() => {
      expect(result.current.prov.loading).toBe(false);
      expect(result.current.nacion.loading).toBe(false);
      expect(plana(res(result.current.prov.filasNivel("provincia").find((it) => it.clave === "VIR:v1")))?.partidos).toHaveLength(2);
    });
    const vir = res(result.current.prov.filasNivel("provincia").find((it) => it.clave === "VIR:v1"))!;
    expect(plana(vir).partidos.map((p) => [p.sigla, p.votos])).toEqual([["A", 100], ["B", 10]]);
    expect(plana(vir).participacion).toMatchObject({ validos: 110, votantes: 110 });
    // No es de España: la suma nacional no la cuenta; Σ nacional + virtual = Σ original.
    const es = result.current.nacion.items[0];
    const voto = (it: Fila, sigla: string) => plana(res(it))?.partidos.find((p) => p.sigla === sigla)?.votos ?? 0;
    expect(voto(es, "A") + voto(vir, "A")).toBe(520 + 150 + 300 + 200);
    expect(voto(es, "B") + voto(vir, "B")).toBe(480 + 410 + 100 + 200);
    // Y Burgos ya no tiene a Treviño.
    expect(voto(result.current.prov.filasNivel("provincia").find((it) => it.clave === "09")!, "A")).toBe(50);
  });

  it("`reasignacionesAplicadas`: solo lo aplicado (un origen que falla deja su reasignación sin aplicar)", async () => {
    useAppStore.setState({
      reasignaciones: [
        TREVINO,
        BURGOS_A_RIOJA,
        // Su origen (la provincia 28) no está en la caché y la red falla.
        { id: "r-28", hijo: { nivel: "municipio", codigo: "28001" }, padre: { nivel: "provincia", codigo: "01" } },
      ],
    });
    const { result } = renderHook(() => useTerritoryDataDe(coordBase({})), { wrapper });
    await waitFor(() => expect(result.current.loading).toBe(false));
    expect([...result.current.reasignacionesAplicadas].sort()).toEqual(["r-burgos", "r-trevino"]);
    // Y la que no, dice por qué: el origen falló (no es «aún carga»).
    expect([...result.current.reasignacionesPendientes]).toEqual([["r-28", "error"]]);
  });
});
