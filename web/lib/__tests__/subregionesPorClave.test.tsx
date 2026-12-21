// Las subregiones M49 por su clave en el punto único (`useTerritoryDataDe`, fase 3, C4): su geometría
// por el camino general (`/api/geom?nivel=-1`) con el código de agregado del mapa delante de su clave,
// sus países por las aristas EFECTIVAS de la jerarquía (no por una lista propia: fuera
// `/api/subregiones`), su nombre el de su feature, y su contorno con países movidos por la forma
// general de `/api/geom/efectiva`. La jerarquía, los países y las subregiones, sembrados en la caché
// (la red falla y se anota lo pedido).

import { renderHook, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useAppStore } from "@/lib/store";
import { DATO_INICIAL } from "@/lib/core/datoActivo";
import { consultaGeomMundo, consultaGeomPaises } from "@/lib/query/territorio/nivelServido";
import { useTerritoryDataDe, type CoordenadaVista } from "@/lib/query/useTerritoryData";
import { cambiosDeIdentidad } from "./_identidad";
import type { GeoFeatureCollection, HierarchyData, UbicacionReasignada } from "@/lib/types";
import { construirFicha } from "@/lib/core/tooltip";
import { filas } from "@/lib/export/vista";
import type { Fila } from "@/lib/core/fila";
import { sembrarUbicaciones } from "./_nivelesServidos";
import { CLAVE_PAIS, CLAVE_SUBREGION } from "./_paisesPorClave";
import { sembrarJerarquia } from "./_jerarquia";
import { columnas } from "@/lib/__tests__/_columnas";

type GeoFeature = GeoFeatureCollection["features"][number];

const S039 = CLAVE_SUBREGION["039"];
const S155 = CLAVE_SUBREGION["155"];
const { ESP, PRT, FRA } = CLAVE_PAIS;

// `/api/hierarchy` desde C4: las subregiones por su clave en las aristas (también la de la raíz).
const JERARQUIA: HierarchyData = {
  niveles: [
    { key: "subregion", depth: -2, entityType: "subregion", labelSing: "Subregión", labelPlur: "Subregiones" },
    { key: "nacion", depth: -1, entityType: "nacion", labelSing: "País", labelPlur: "Países" },
    { key: "ccaa", depth: 0, entityType: "ca", labelSing: "CCAA", labelPlur: "CCAA" },
    { key: "provincia", depth: 1, entityType: "provincia", labelSing: "Provincia", labelPlur: "Provincias" },
  ],
  edges: [
    { hijoCodigo: "ES", hijoNivel: "nacion", padreCodigo: S039, padreNivel: "subregion" },
    { hijoCodigo: ESP, hijoNivel: "pais", padreCodigo: S039, padreNivel: "subregion" },
    { hijoCodigo: PRT, hijoNivel: "pais", padreCodigo: S039, padreNivel: "subregion" },
    { hijoCodigo: FRA, hijoNivel: "pais", padreCodigo: S155, padreNivel: "subregion" },
  ],
  raiz: { codigo: "ES", nombre: "España", nivel: "nacion", codigoPais: "ESP" },
};

let x = 0;
const cuadrado = () => ({ type: "Polygon" as const, coordinates: [[[x, 0], [x + 1, 0], [x + 1, 1], [x, 1], [x++, 0]]] });
const unidad = (clave: string, nombre: string, profundidad: number, padre: string | null, extra: object = {}): GeoFeature =>
  ({
    type: "Feature",
    id: clave,
    properties: { clave: clave, nombre, padre, profundidad, n_hijos: 0, ...extra },
    geometry: cuadrado(),
  }) as GeoFeature;
const iso = (codigo: string) => ({ codigo, esquema: "iso_3166_1_alpha3" });

// Como los escribe el cliente (`adaptarColeccion`): los países (C3) y las subregiones (C4), por su clave.
const PAISES: GeoFeatureCollection = {
  type: "FeatureCollection",
  features: [
    unidad(ESP, "España", 0, S039, iso("ESP")),
    unidad(PRT, "Portugal", 0, S039, iso("PRT")),
    unidad(FRA, "Francia", 0, S155, iso("FRA")),
  ],
};
const SUBREGIONES: GeoFeatureCollection = {
  type: "FeatureCollection",
  features: [
    unidad(S039, "Europa Meridional", -1, "id:281370", { codigo: "039", esquema: "un_m49" }),
    unidad(S155, "Europa Occidental", -1, "id:281370", { codigo: "155", esquema: "un_m49" }),
  ],
};
const AGG = (clave: string) => `AGG:subregion:${clave}`;
const PORTUGAL_A_OCCIDENTAL: UbicacionReasignada = {
  id: "r-prt",
  hijo: { nivel: "pais", codigo: PRT },
  padre: { nivel: "subregion", codigo: S155 },
};

let qc: QueryClient;
let pedidas: string[];
const wrapper = ({ children }: { children: ReactNode }) => <QueryClientProvider client={qc}>{children}</QueryClientProvider>;

beforeEach(() => {
  x = 0;
  pedidas = [];
  vi.stubGlobal("fetch", vi.fn((url: string) => {
    pedidas.push(url);
    return Promise.reject(new Error("sin red en el test"));
  }));
  qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  sembrarJerarquia(qc, JERARQUIA);
  qc.setQueryData(consultaGeomPaises({ fuente: null, asOf: null }).queryKey, PAISES);
  qc.setQueryData(consultaGeomMundo(-1, { fuente: null, asOf: null }).queryKey, SUBREGIONES);
  sembrarUbicaciones(qc);
  useAppStore.setState({ reasignaciones: [], virtuales: [], anioVigente: null, dato: DATO_INICIAL, fronterasSuperiores: true });
});

afterEach(() => {
  qc.clear();
  vi.unstubAllGlobals();
});

const coord = (over: Partial<CoordenadaVista>): CoordenadaVista => ({
  eleccionId: "e-test", nivel: "pais", drillPath: [], expandidas: [], colapsadas: [],
  viewportBbox: null, modoLibre: false, fuenteFronteras: null, asOf: null, selectionGroups: [], autocompletar: true,
  fusiones: [], fusionesVisibles: true, vistaUrlPendiente: false, ...over,
});
const codigos = (fc: GeoFeatureCollection | null | undefined) => fc?.features.map((f) => f.properties.clave);

describe("las subregiones por su clave (fase 3, C4)", () => {
  it("la vista por subregiones: sus features por su clave, con el código de agregado del mapa", async () => {
    const { result } = renderHook(() => useTerritoryDataDe(coord({ nivel: "subregion" })), { wrapper });
    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(codigos(result.current.geom)).toEqual([AGG(S039), AGG(S155)]);
    expect(result.current.geom!.features[0].properties).toMatchObject({ nombre: "Europa Meridional", profundidad: -1 });
    expect(result.current.error).toBeNull();
    // Ni la ruta vieja ni la lista: nada que pedir (estaba en la caché).
    expect(pedidas.filter((u) => /subregion/.test(u))).toEqual([]);
  });

  it("el mundo por países: ni se piden las subregiones ni enmarcan el mundo (sin capa de padres)", async () => {
    qc.removeQueries({ queryKey: consultaGeomMundo(-1, { fuente: null, asOf: null }).queryKey });
    const { result } = renderHook(() => useTerritoryDataDe(coord({})), { wrapper });
    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(codigos(result.current.geom)).toEqual([ESP, PRT, FRA]);
    expect(result.current.padresGeom).toBeNull();
    expect(pedidas.filter((u) => u.includes("nivel=-1"))).toEqual([]);
  });

  it("Europa Meridional agrupada: su agregado, con el nombre de su feature, en lugar de sus países", async () => {
    const { result } = renderHook(() => useTerritoryDataDe(coord({ colapsadas: [S039] })), { wrapper });
    await waitFor(() => expect(codigos(result.current.geom)).toEqual([FRA, AGG(S039)]));
    const agg = result.current.items.find((it) => it.clave === AGG(S039));
    expect(agg?.nombre).toBe("Europa Meridional");
    expect(result.current.items.map((it) => it.clave)).toEqual([FRA, AGG(S039)]);
  });

  it("dentro de Europa Meridional: sus países (los de las aristas) y su línea encima", async () => {
    const { result } = renderHook(
      () => useTerritoryDataDe(coord({ drillPath: [{ nivel: "subregion", codigo: S039 }] })),
      { wrapper },
    );
    await waitFor(() => expect(codigos(result.current.padresGeom)).toEqual([AGG(S039)]));
    expect(codigos(result.current.geom)).toEqual([ESP, PRT]);
    expect(result.current.items.map((it) => it.clave)).toEqual([ESP, PRT]);
  });

  it("Portugal a Europa Occidental en el escenario: la pertenencia efectiva y el contorno de las dos por la forma general", async () => {
    useAppStore.setState({ reasignaciones: [PORTUGAL_A_OCCIDENTAL] });
    const { result } = renderHook(
      () => useTerritoryDataDe(coord({ drillPath: [{ nivel: "subregion", codigo: S155 }] })),
      { wrapper },
    );
    await waitFor(() => expect(codigos(result.current.geom)).toEqual([PRT, FRA]));
    // El contorno de cada una, pedido por su clave (la red falla: se queda el respaldo del cliente).
    await waitFor(() =>
      expect(pedidas.filter((u) => u.startsWith("/api/geom/efectiva")).sort()).toEqual([
        `/api/geom/efectiva?ubicacion=${encodeURIComponent(S155)}&con=${PRT}`,
        `/api/geom/efectiva?ubicacion=${encodeURIComponent(S039)}&sin=${PRT}`,
      ].sort()),
    );
    // Con las dos agrupadas, cada agregado con sus países del escenario.
    const agrupadas = renderHook(() => useTerritoryDataDe(coord({ colapsadas: [S039, S155] })), { wrapper });
    await waitFor(() => expect(codigos(agrupadas.result.current.geom)).toEqual([AGG(S039), AGG(S155)]));
    expect(agrupadas.result.current.items.map((it) => [it.clave, it.nombre])).toEqual([
      [AGG(S039), "Europa Meridional"],
      [AGG(S155), "Europa Occidental"],
    ]);
  });
});

describe("«N de M» de una subregión agrupada y lo que se enseña de ella (C4, ronda 1)", () => {
  /** El dato del país por su entidad (`entidad=1`): España y Francia con valor; Portugal, sin él. */
  const DATO: Record<string, number> = { [ESP]: 100, [FRA]: 300 };
  beforeEach(() => {
    vi.stubGlobal("fetch", vi.fn(async (u: string) => {
      pedidas.push(u);
      const url = new URL(u, "http://x");
      const p = url.searchParams;
      if (url.pathname === "/api/indicadores" && !p.get("indicador")) {
        return new Response(JSON.stringify({ indicadores: [], vocabulario: [] }), { status: 200 });
      }
      if (url.pathname === "/api/indicadores" && p.get("nivel") === "pais") {
        const items = Object.entries(DATO).map(([clave, valor]) => ({
          clave: clave, valor, entidad_id: Number(clave.slice(3)),
        }));
        return new Response(JSON.stringify({ items, periodo: "2020" }), { status: 200 });
      }
      return new Response("{}", { status: 404 });
    }));
    useAppStore.setState({
      dato: { ...DATO_INICIAL, metrica: { kind: "indicador", codigo: "pib" }, dimensiones: null, periodo: "2020" },
    });
  });
  afterEach(() => useAppStore.setState({ dato: DATO_INICIAL }));

  const pib = (it: Fila | undefined) => columnas(it)?.indicadoresProcedencia?.pib;

  it("cuenta como total los países que la cartografía dibuja bajo ella (con dato o sin él)", async () => {
    const { result } = renderHook(() => useTerritoryDataDe(coord({ colapsadas: [S039, S155] })), { wrapper });
    await waitFor(() => expect(columnas(result.current.items.find((it) => it.clave === AGG(S039)))?.indicadores?.pib).toBe(100));
    const sur = result.current.items.find((it) => it.clave === AGG(S039));
    const oeste = result.current.items.find((it) => it.clave === AGG(S155));
    // Europa Meridional: España con dato, Portugal sin él → 1 de 2. Europa Occidental: Francia → 1 de 1.
    expect(pib(sur)).toMatchObject({ nHijos: 1, nHijosTotal: 2 });
    expect(pib(oeste)).toMatchObject({ nHijos: 1, nHijosTotal: 1 });
    // Con Portugal en Europa Occidental (el escenario): 1 de 1 y 1 de 2.
    useAppStore.setState({ reasignaciones: [PORTUGAL_A_OCCIDENTAL] });
    const escenario = renderHook(() => useTerritoryDataDe(coord({ colapsadas: [S039, S155] })), { wrapper });
    await waitFor(() =>
      expect(pib(escenario.result.current.items.find((it) => it.clave === AGG(S155)))).toMatchObject({ nHijos: 1, nHijosTotal: 2 }),
    );
    expect(pib(escenario.result.current.items.find((it) => it.clave === AGG(S039)))).toMatchObject({ nHijos: 1, nHijosTotal: 1 });
  });

  it("el agregado lleva el M49 de su feature para mostrarlo: la ficha y la exportación no enseñan su clave", async () => {
    const { result } = renderHook(() => useTerritoryDataDe(coord({ colapsadas: [S039] })), { wrapper });
    await waitFor(() => expect(columnas(result.current.items.find((it) => it.clave === AGG(S039)))?.indicadores?.pib).toBe(100));
    const sur = result.current.items.find((it) => it.clave === AGG(S039))!;
    expect(sur.codigoMostrar).toEqual({ esquema: "un_m49", codigo: "039" });
    for (const locale of ["es", "en"] as const) {
      const visibles = result.current.items.map((it) => construirFicha(it, { nivelLabel: "País" }, locale));
      expect(visibles.find((f) => f.titulo === "Europa Meridional")?.subtitulo).toBe("País · 039");
      for (const f of visibles) expect(`${f.titulo} ${f.subtitulo}`, f.titulo).not.toMatch(/id:\d/);
    }
    const exportadas = filas({
      items: result.current.items, metrica: null, etiquetaValor: "valor", nivel: "pais", creditos: [],
    });
    expect(exportadas.find((f) => f.nombre === "Europa Meridional")?.codigo).toBe("039");
    expect(JSON.stringify(exportadas)).not.toMatch(/id:\d/);
  });
});

describe("la identidad de lo que se pinta al cambiar de dato (fase 3, C9d, ronda 1)", () => {
  // Otro indicador, el resultado electoral y vuelta, con la vista ya cargada: el mapa vuelve a subir la
  // colección entera cada vez que `geom` o `padresGeom` cambian de identidad, y la geometría no depende del dato.
  it("el mundo por países", async () => {
    const r = await cambiosDeIdentidad(() => useTerritoryDataDe(coord({})), { wrapper, qc });
    expect(r.vista.geom?.features.length).toBeGreaterThan(0);
    expect({ geom: r.geom, padres: r.padres }).toEqual({ geom: 0, padres: 0 });
  }, 20_000);

  it("los países de una subregión (con ella encima)", async () => {
    const drillPath = [{ nivel: "subregion", codigo: S039 }];
    const r = await cambiosDeIdentidad(() => useTerritoryDataDe(coord({ drillPath })), { wrapper, qc });
    expect(r.vista.geom?.features.length).toBeGreaterThan(0);
    expect(r.vista.padresGeom).not.toBeNull();
    expect({ geom: r.geom, padres: r.padres }).toEqual({ geom: 0, padres: 0 });
  }, 20_000);
});
