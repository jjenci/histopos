// La vista por circunscripciones de una elección de FUERA (tarea 12), cableada en el
// punto único de resolución (`useTerritoryDataDe`), y la GUARDA de España: con una
// elección española el hook pide exactamente lo mismo que antes de la tarea.
//
// Desde la fase 3 (C13) las circunscripciones son la cartografía que aporta el módulo electoral: el
// cargador genérico las pide por el camino general (`/api/geom?ambito=<país>&nivel=2&cartografia=
// electoral:<elección>:<tier>`), cada una con su padre servido (la que la contiene), y su frontera
// superior es el nivel 1 de esa cartografía (las que las contienen). Las que contienen a otras del
// mismo tier ya no llegan ni en la geometría ni en los resultados: no hay marcas `agrupa` que filtrar.

import { renderHook, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useAppStore } from "@/lib/store";
import { useTerritoryDataDe, type CoordenadaVista } from "@/lib/query/useTerritoryData";
import type { Fila } from "@/lib/core/fila";
import { esResultado, type ResultadoAmbito, type ResultadosResponse } from "@/lib/dominios/electoral/tipos";
import { partidosDeVista } from "@/lib/dominios/electoral/vista";
import type { GeoFeatureCollection, HierarchyData } from "@/lib/types";
import { sembrarUbicaciones } from "./_nivelesServidos";
import { sembrarJerarquia } from "./_jerarquia";
import { sembrarCatalogoDeElecciones } from "@/lib/dominios/electoral/__tests__/_catalogoDeElecciones";
import { urlDelResultado } from "@/lib/dominios/electoral/celdas";
import { conBloque, plana } from "@/lib/__tests__/_bloque";

/** El resultado electoral de una fila del contrato (`esResultado`); `undefined` si no lo trae. */
const res = (it?: Fila): ResultadoAmbito | undefined => (it && esResultado(it) ? it : undefined);

type GeoFeature = GeoFeatureCollection["features"][number];

const RAW: HierarchyData = {
  niveles: [
    { key: "subregion", depth: -2, entityType: "subregion", labelSing: "Subregión", labelPlur: "Subregiones" },
    { key: "nacion", depth: -1, entityType: "nacion", labelSing: "País", labelPlur: "Países" },
    { key: "ccaa", depth: 0, entityType: "ca", labelSing: "CCAA", labelPlur: "CCAA" },
    { key: "provincia", depth: 1, entityType: "provincia", labelSing: "Prov", labelPlur: "Provs" },
    { key: "municipio", depth: 2, entityType: "municipio", labelSing: "Muni", labelPlur: "Munis" },
  ],
  edges: [
    { hijoCodigo: "09", hijoNivel: "provincia", padreCodigo: "08", padreNivel: "ccaa" },
    { hijoCodigo: "08", hijoNivel: "ccaa", padreCodigo: "id:281531", padreNivel: "nacion" },
  ],
  // La raíz por su clave (fase 3, C3 en el mapa; C9a, una sola identidad), como la da `/api/hierarchy`.
  raiz: { codigo: "id:281531", nombre: "España", nivel: "nacion" },
};

const cuadrado = (codigo: string, x: number, props: Record<string, unknown> = {}): GeoFeature => ({
  type: "Feature",
  id: codigo,
  properties: { clave: codigo, nombre: `Wahlkreis ${codigo}`, ...props },
  geometry: { type: "Polygon", coordinates: [[[x, 0], [x + 1, 0], [x + 1, 1], [x, 1], [x, 0]]] },
});

const BT = "de-bundestag-2025-02-23";
/** La cartografía electoral de una elección y un tier, y la clave de caché de un nivel suyo bajo Alemania. */
const carto = (eleccion: string, tier: number) => `electoral:${eleccion}:${tier}`;
const claveNivel = (nivel: string, eleccion: string, tier: number) => ["geom", nivel, "DEU", carto(eleccion, tier), null];
/** La URL general de un nivel de la cartografía electoral bajo Alemania. */
const urlNivel = (nivel: string, eleccion: string, tier: number) =>
  `/api/geom?ambito=pais%3ADEU&nivel=${nivel}&cartografia=${encodeURIComponent(carto(eleccion, tier))}`;
const ES = "generales-2023-07-23";

/** Un Wahlkreis con su resultado (Erststimme): gana CDU en los pares y AfD en los impares. */
const wk = (i: number): ResultadoAmbito => {
  const codigo = String(i + 1);
  const gana = i % 2 === 0 ? "CDU" : "AfD";
  const pierde = gana === "CDU" ? "AfD" : "CDU";
  const partidos = [
    { sigla: gana, color: gana === "CDU" ? "#151518" : "#009EE0", votos: 600, pct: 0.6, escanos: 1 },
    { sigla: pierde, color: pierde === "CDU" ? "#151518" : "#009EE0", votos: 400, pct: 0.4, escanos: 0 },
  ];
  return conBloque({ id: 1000 + i, clave: codigo, nombre: `Wahlkreis ${codigo}`, partidos, ganador: partidos[0]!, participacion: null });
};
const WAHLKREISE: ResultadoAmbito[] = Array.from({ length: 299 }, (_, i) => wk(i));
const GEOM_WK: GeoFeatureCollection = {
  type: "FeatureCollection",
  features: WAHLKREISE.map((it, i) => cuadrado(it.clave, i, { padre: i < 150 ? "L1" : "L2" })),
};
const respuesta = (items: ResultadoAmbito[], extra: Record<string, unknown> = {}): ResultadosResponse =>
  ({ eleccion: { id: BT }, nivel: "circunscripcion", items, ...extra } as unknown as ResultadosResponse);

let qc: QueryClient;
function wrapper({ children }: { children: ReactNode }) {
  return <QueryClientProvider client={qc}>{children}</QueryClientProvider>;
}

const coord = (over: Partial<CoordenadaVista>): CoordenadaVista => ({
  eleccionId: ES, nivel: "provincia", drillPath: [], expandidas: [], colapsadas: [],
  viewportBbox: null, modoLibre: false, fuenteFronteras: null,
  asOf: null, selectionGroups: [], autocompletar: true, fusiones: [], fusionesVisibles: true,
  vistaUrlPendiente: false, ...over,
});

/** Lo que el hook ha pedido a la red, sin repetir y en orden. */
const urlsPedidas = () => [...new Set(vi.mocked(fetch).mock.calls.map(([u]) => String(u)))].sort();
/** Espera a que el hook haya disparado sus peticiones (todas salen en el primer efecto). */
const trasPedir = async () => {
  await waitFor(() => expect(vi.mocked(fetch).mock.calls.length).toBeGreaterThan(0));
  await new Promise((r) => setTimeout(r, 30));
};

beforeEach(() => {
  vi.stubGlobal("fetch", vi.fn(() => Promise.reject(new Error("sin red en el test"))));
  qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  sembrarJerarquia(qc, RAW);
  // El catálogo electoral (la lista de elecciones, fase 5, P11): en la app lo pide el selector de elección
  // antes que nada; el resultado lo espera para preguntar a `/api/datos`.
  sembrarCatalogoDeElecciones(qc);
  // Los niveles servidos del mundo (el store está en el mapa mundial, el de aterrizaje).
  sembrarUbicaciones(qc);
  useAppStore.setState({
    reasignaciones: [], virtuales: [], anioVigente: null, eleccionId: ES, fuenteFronteras: null,
    fronterasSuperiores: true, simVersions: [], activeVersionId: "real", activeGlobalVersionId: null,
    paisEleccion: null, vuelta: 1, tier: 1,
    // La elección activa: el resultado electoral (fase 2, E5; antes era `metrica: null`).
    dato: { ...useAppStore.getState().dato, metrica: { kind: "resultado" } },
  });
});

afterEach(() => {
  qc.clear();
  vi.unstubAllGlobals();
});

describe("vista por circunscripciones: Bundestag 2025", () => {
  const enDE = coord({ eleccionId: BT, nivel: "circunscripcion", drillPath: [{ nivel: "pais", codigo: "DEU" }] });

  beforeEach(() => {
    useAppStore.setState({ eleccionId: BT, paisEleccion: ["DEU", "DE"] });
    qc.setQueryData(claveNivel("2", BT, 1), GEOM_WK);
    qc.setQueryData(["results", "circunscripcion", BT, 1, 1], respuesta(WAHLKREISE, { vuelta: 1, tier: 1 }));
  });

  it("pinta 299 Wahlkreise con su ganador, geometría y dato por el mismo código", async () => {
    const { result } = renderHook(() => useTerritoryDataDe(enDE), { wrapper });
    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(result.current.geom?.features).toHaveLength(299);
    expect(result.current.items).toHaveLength(299);
    expect(result.current.items.every((it) => plana(res(it))?.ganador != null)).toBe(true);
    const geomIds = new Set(result.current.geom!.features.map((f) => f.properties.clave));
    expect(result.current.items.every((it) => geomIds.has(it.clave))).toBe(true);
    expect(plana(res(result.current.items.find((it) => it.clave === "1")))?.ganador?.sigla).toBe("CDU");
    // Los partidos de la vista (su extensión electoral) salen de sus circunscripciones, no de
    // las provincias.
    expect(partidosDeVista(result.current).map((p) => p.sigla)).toEqual(["AfD", "CDU"]);
  });

  it("no pide nada de la escalera española ni del simulador", async () => {
    const { result } = renderHook(() => useTerritoryDataDe(enDE), { wrapper });
    await waitFor(() => expect(result.current.loading).toBe(false));
    await new Promise((r) => setTimeout(r, 30));
    const urls = urlsPedidas();
    expect(urls.some((u) => u.includes("nivel=provincia"))).toBe(false);
    expect(urls.some((u) => u.includes("nivel=municipio") || u.includes("nivel=seccion"))).toBe(false);
    expect(urls.some((u) => u.includes("simulador-baseline"))).toBe(false);
    expect(urls.some((u) => u.startsWith("/api/datos"))).toBe(false); // ya estaban en caché
  });

  it("vuelta y tier entran en la petición y en la clave de caché", async () => {
    const c = { ...enDE, vuelta: 2, tier: 2 };
    renderHook(() => useTerritoryDataDe(c), { wrapper });
    await trasPedir();
    // La consulta del resultado, con su vuelta y su tier en la clave (su URL de `/api/datos`, con la vuelta
    // y el tier como dimensiones, la fija `circunscripcionesPorDatos.test.tsx`; aquí sin red ni la
    // elección en el catálogo no llega a pedirse: desde P11 no hay ruta vieja a la que caer).
    expect(qc.getQueryCache().find({ queryKey: ["results", "circunscripcion", BT, 2, 2] })).toBeDefined();
    // Por el camino general, con la cartografía de la elección y su tier (fase 3, C13).
    expect(urlsPedidas()).toContain(urlNivel("2", BT, 2));
    expect(urlsPedidas().some((u) => u.includes("nivel=circunscripcion&eleccion="))).toBe(false);
  });

  it("tier 2: pinta y lista lo que llega; la frontera superior es el nivel de las contenedoras", async () => {
    // El servidor ya no manda los Länder entre las unidades de la vista: son el nivel 1.
    const fc: GeoFeatureCollection = { type: "FeatureCollection", features: GEOM_WK.features.slice(0, 3) };
    qc.setQueryData(claveNivel("2", BT, 2), fc);
    qc.setQueryData(claveNivel("1", BT, 2), {
      type: "FeatureCollection",
      features: [cuadrado("L1", 500, { padre: null, n_hijos: 3 })],
    } satisfies GeoFeatureCollection);
    qc.setQueryData(["results", "circunscripcion", BT, 1, 2], respuesta(WAHLKREISE.slice(0, 3)));
    const { result } = renderHook(() => useTerritoryDataDe({ ...enDE, tier: 2 }), { wrapper });
    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(result.current.items.map((it) => it.clave)).toEqual(["1", "2", "3"]);
    expect(result.current.geom?.features.map((f) => f.properties.clave)).toEqual(["1", "2", "3"]);
    await waitFor(() => expect(result.current.padresGeom?.features.map((f) => f.properties.clave)).toEqual(["L1"]));
  });

  it("tier 1: la frontera superior son las que las contienen (del otro tier), pedidas como su nivel", async () => {
    qc.setQueryData(claveNivel("1", BT, 1), {
      type: "FeatureCollection",
      features: [cuadrado("L1", 0), cuadrado("L2", 1)],
    } satisfies GeoFeatureCollection);
    const { result } = renderHook(() => useTerritoryDataDe(enDE), { wrapper });
    await waitFor(() =>
      expect(result.current.padresGeom?.features.map((f) => f.properties.clave).sort()).toEqual(["L1", "L2"]),
    );
  });

  it("sin ninguna que diga tener padre, no pide las contenedoras: la frontera superior es el país", async () => {
    const sinPadre: GeoFeatureCollection = {
      type: "FeatureCollection",
      features: GEOM_WK.features.map((f) => ({ ...f, properties: { ...f.properties, padre: null } })),
    };
    qc.setQueryData(claveNivel("2", BT, 1), sinPadre);
    // Los países del mundo (la capa de la que sale el contorno del país de la vista).
    qc.setQueryData(["geom", "0", null, null, null], {
      type: "FeatureCollection",
      features: [cuadrado("DEU", 0), cuadrado("FRA", 5)],
    } satisfies GeoFeatureCollection);
    const { result } = renderHook(() => useTerritoryDataDe(enDE), { wrapper });
    await waitFor(() => expect(result.current.loading).toBe(false));
    await waitFor(() => expect(result.current.padresGeom?.features.map((f) => f.properties.clave)).toEqual(["DEU"]));
    expect(urlsPedidas().some((u) => u.includes("&nivel=1&cartografia=electoral"))).toBe(false);
  });

  it("sin fronteras superiores, tampoco", async () => {
    useAppStore.setState({ fronterasSuperiores: false });
    const { result } = renderHook(() => useTerritoryDataDe(enDE), { wrapper });
    await waitFor(() => expect(result.current.loading).toBe(false));
    await new Promise((r) => setTimeout(r, 30));
    expect(urlsPedidas().some((u) => u.includes("&nivel=1&cartografia=electoral"))).toBe(false);
  });

  it("una simulación global (swing) no altera los votos publicados", async () => {
    const id = useAppStore.getState().createGlobalVersion("Swing");
    useAppStore.getState().setVersionDelta(id, "CDU", 10);
    useAppStore.getState().setActiveGlobalVersion(id);
    const { result } = renderHook(() => useTerritoryDataDe(enDE), { wrapper });
    await waitFor(() => expect(result.current.loading).toBe(false));
    const uno = res(result.current.items.find((it) => it.clave === "1"))!;
    expect(plana(uno).partidos.map((p) => [p.sigla, p.votos, p.escanos])).toEqual([["CDU", 600, 1], ["AfD", 400, 0]]);
  });
});

// ── La guarda de España ──────────────────────────────────────────────────────────
// Las URLs que pide el hook con una elección española, vista por vista. Se fijaron
// ejecutando ESTE MISMO test sobre origin/main (5a877cf) antes de la tarea 12: si una
// guarda de la rama de circunscripciones se colara en la escalera española, cambiarían.
describe("guarda de España: con una elección española se pide lo mismo que antes", () => {
  // Desde la fase 3 (C5a) las comunidades llegan por el cargador genérico: el primer nivel bajo la
  // raíz por el camino general (`/api/geom?ambito=<raíz>&nivel=1`, aquí la raíz por su código del
  // mapa, `id:281531`) en vez de `/api/geom?nivel=ccaa`, y la jerarquía pide la raíz en
  // `/api/ubicaciones` (la etiqueta de sus niveles; la misma petición con la que el cargador la
  // nombra). Desde C6a las provincias también (`ambito=<raíz>&nivel=2`) y SOLO donde se dibujan (la
  // vista por provincias y la capa de padres de los municipios; ya no en la de comunidades ni en el
  // mundo), y la base electoral (los resultados por provincias y la baseline) se pide con la entidad
  // de cada fila (`entidad=1`: el cliente la nombra por su clave). Desde C9b la raíz en
  // `/api/ubicaciones` es parte de la jerarquía (sembrada con ella): no se vuelve a pedir. Desde la fase 5
  // (P7b) la baseline del simulador ya no se pide: la base de la simulación son las filas por provincias
  // (`RESULTADOS`), y solo con un escenario o una reasignación. Lo demás, igual.
  const COMUNIDADES = "/api/geom?ambito=id%3A281531&nivel=1";
  const PROVINCIAS = "/api/geom?ambito=id%3A281531&nivel=2";
  // El resultado por `/api/datos` (fase 5, P11: sin la ruta vieja), con la cartografía de la raíz del arnés.
  const datos = (nivel: string, ambito: string) =>
    urlDelResultado({ jurisdiccion: "ES-CD", fecha: "2023-07-23", nivel, ambito, cartografia: "propia" });
  const RESULTADOS = datos("provincia", "id:281531");
  const casos: Array<[string, Partial<CoordenadaVista>, string[]]> = [
    [
      "provincias de toda España",
      { nivel: "provincia" },
      [COMUNIDADES, PROVINCIAS, RESULTADOS],
    ],
    [
      "comunidades",
      { nivel: "ccaa" },
      [COMUNIDADES, "/api/geom?ambito=id%3A281531&nivel=0", RESULTADOS],
    ],
    [
      "municipios de Burgos",
      { nivel: "municipio", drillPath: [{ nivel: "provincia", codigo: "09" }] },
      [
        // Un nivel por padre de la rama de la raíz, por el cargador genérico y su dato por entidad (fase
        // 3, C7 y C8: ya no hay ruta propia por su nombre).
        "/api/geom?ambito=provincia%3A09&nivel=3",
        PROVINCIAS,
        datos("municipio", "provincia:09"),
        // La identidad de los municipios (la geometría del nivel aún no está en la caché cuando sale).
        "/api/ubicaciones?ambito=provincia%3A09&nivel=3",
        RESULTADOS,
      ],
    ],
    [
      "el mundo por países",
      { nivel: "pais" },
      [
        // Los países, por el camino general (fase 3, C3). Sin las subregiones: sus fronteras solo
        // enmarcan la subregión en la que se ha entrado (C4; antes se pedían y no se dibujaban).
        "/api/geom?nivel=0",
        RESULTADOS,
      ],
    ],
  ];

  it.each(casos)("%s", async (_n, over, esperadas) => {
    renderHook(() => useTerritoryDataDe(coord(over)), { wrapper });
    await trasPedir();
    // La lista de elecciones (fase 5, P6a4; desde P11, del catálogo, sembrado): el resultado la espera
    // para preguntar a `/api/datos`.
    expect(urlsPedidas()).toEqual([...esperadas].sort());
  });

  // Con un escenario electoral activo (fase 5, P7b): lo mismo. La base de la simulación son las filas por
  // provincias que ya se piden (`RESULTADOS`, la misma consulta): ni la baseline de antes ni nada más.
  it.each(casos)("con un escenario electoral activo, lo mismo: %s", async (_n, over, esperadas) => {
    useAppStore.setState({ eleccionId: ES });
    const id = useAppStore.getState().createVersion();
    useAppStore.getState().setVersionDelta(id, "PP", 5);
    useAppStore.setState({ activeVersionId: id });
    expect(useAppStore.getState().simVersions.find((v) => v.id === id)?.ops.electoral).toBeTruthy();
    renderHook(() => useTerritoryDataDe(coord(over)), { wrapper });
    await trasPedir();
    expect(urlsPedidas()).toEqual([...esperadas].sort());
  });

  // La aserción al revés (fase 2, E5): SIN DATO —el aterrizaje— las mismas vistas piden su
  // geometría pero ni los resultados ni la baseline del simulador, aunque haya elección activa.
  it.each(casos)("sin dato no pide lo electoral: %s", async (_n, over, esperadas) => {
    useAppStore.setState({ dato: { ...useAppStore.getState().dato, metrica: null }, lens: { kind: "politico" } });
    renderHook(() => useTerritoryDataDe(coord(over)), { wrapper });
    await trasPedir();
    const pedidas = urlsPedidas();
    expect(pedidas.filter((u) => /^\/api\/(results|simulador-baseline)/.test(u))).toEqual([]);
    // La geometría sí: la misma que con la elección.
    for (const u of esperadas.filter((x) => x.startsWith("/api/geom"))) expect(pedidas).toContain(u);
  });
});
