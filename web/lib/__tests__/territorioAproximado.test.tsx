// Fase 3 del reparto, cableada: en la vista por países, una comunidad que se va a un
// país virtual se lleva su parte del PIB del FMI de España por su PIB regional de
// Eurostat, y España la pierde. Sin reasignaciones, ni una petición a Eurostat y ningún
// valor cambia. El pipeline es el real (`useTerritoryDataDe`); la red, un doble por URL.

import { renderHook, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useAppStore } from "@/lib/store";
import { useTerritoryDataDe, type CoordenadaVista } from "@/lib/query/useTerritoryData";
import { describirProcedencia, esAproximado } from "@/lib/core/procedencia";
import type { GeoFeatureCollection, HierarchyData } from "@/lib/types";
import type { RespuestaUbicaciones } from "@/lib/territorios/ubicaciones";
import type { Fila } from "@/lib/core/fila";
import { sembrarJerarquia } from "./_jerarquia";
import { columnas } from "@/lib/__tests__/_columnas";

type GeoFeature = GeoFeatureCollection["features"][number];

const RAW: HierarchyData = {
  niveles: [
    { key: "nacion", depth: -1, entityType: "nacion", labelSing: "País", labelPlur: "Países" },
    { key: "ccaa", depth: 0, entityType: "ca", labelSing: "CCAA", labelPlur: "CCAA" },
    { key: "provincia", depth: 1, entityType: "provincia", labelSing: "Prov", labelPlur: "Provs" },
    { key: "municipio", depth: 2, entityType: "municipio", labelSing: "Muni", labelPlur: "Munis" },
  ],
  edges: [
    { hijoCodigo: "08", hijoNivel: "provincia", padreCodigo: "09", padreNivel: "ccaa" },
    { hijoCodigo: "28", hijoNivel: "provincia", padreCodigo: "13", padreNivel: "ccaa" },
    { hijoCodigo: "09", hijoNivel: "ccaa", padreCodigo: "id:77", padreNivel: "nacion" },
    { hijoCodigo: "13", hijoNivel: "ccaa", padreCodigo: "id:77", padreNivel: "nacion" },
  ],
  // España es un país más, por su clave (fase 3, C3), y la nación es ese país, con una sola identidad
  // (C9a). Una clave sintética, no la de la BD: la de la raíz sale del dato, nunca de un literal; su
  // ISO-3, para los proxies.
  raiz: { codigo: "id:77", nombre: "España", nivel: "nacion", codigoPais: "ESP" },
};
const ESP = "id:77";
const FRA = "id:78";
/**
 * La raíz en `/api/ubicaciones`: sus comunidades con su nombre (fase 3, C5b: ya no hay `/api/ccaa`;
 * sus provincias son las de las aristas).
 */
const UBICACIONES_RAIZ = {
  ambito: { clave: ESP, nombre: "España" },
  niveles: [],
  ubicaciones: [
    { clave: "09", nombre: "Cataluña", codigo: "09", esquema: "ine_ccaa", padre: ESP, nHijos: 1, profundidad: 1 },
    { clave: "13", nombre: "Comunidad de Madrid", codigo: "13", esquema: "ine_ccaa", padre: ESP, nHijos: 1, profundidad: 1 },
  ],
};
const cuadrado = (codigo: string, x: number, props: Record<string, unknown> = {}): GeoFeature => ({
  type: "Feature", id: codigo,
  properties: { clave: codigo, nombre: codigo, ...props },
  geometry: { type: "Polygon", coordinates: [[[x, 0], [x + 1, 0], [x + 1, 1], [x, 1], [x, 0]]] },
});
/** Los países por el camino general (`/api/geom?nivel=0`): la entidad, su clave y su ISO-3 por código. */
const pais = (entidad: number, iso: string, nombre: string, x: number) => ({
  type: "Feature", id: entidad,
  properties: { clave: `id:${entidad}`, nombre, codigo: iso, esquema: "iso_3166_1_alpha3", padre: null, nHijos: 0, profundidad: 0 },
  geometry: { type: "Polygon", coordinates: [[[x, 0], [x + 1, 0], [x + 1, 1], [x, 1], [x, 0]]] },
});
const PAISES = { type: "FeatureCollection", features: [pais(77, "ESP", "España", 0), pais(78, "FRA", "Francia", 5)] };
/** Una fila de país de `/api/indicadores`, con su entidad si se pide por ella (`entidad=1`). */
const fila = (clave: string, valor: number, entidad: boolean) => ({
  clave, valor, ...(entidad ? { entidad_id: clave === "ESP" ? 77 : 78 } : {}),
});
/**
 * Las filas de las provincias, sin geometría (`/api/ubicaciones?ambito=<raíz>&nivel=2`, fase 3, C6a): lo
 * que compone de la base provincial en el mundo (el país virtual, España sin Cataluña). Su geometría
 * no hace falta (nadie las dibuja). Por su código, como sus aristas en esta jerarquía sintética.
 */
const PROVINCIAS = {
  ambito: { clave: ESP, nombre: "España" },
  niveles: [],
  ubicaciones: [
    { clave: "08", nombre: "Barcelona", codigo: "08", esquema: "ine_provincia", padre: "09", nHijos: 1, profundidad: 2 },
    { clave: "28", nombre: "Madrid", codigo: "28", esquema: "ine_provincia", padre: "13", nHijos: 1, profundidad: 2 },
  ],
};

/** La red: el FMI por país, nada por provincia, Eurostat por comunidad y por país. */
function responder(u: string): unknown {
  const url = new URL(u, "http://x");
  const p = url.searchParams;
  if (url.pathname === "/api/geom" && p.get("nivel") === "0") return PAISES;
  if (url.pathname === "/api/ubicaciones" && p.get("ambito") === ESP && p.get("nivel") === "2") return PROVINCIAS;
  if (url.pathname === "/api/indicadores" && !p.get("indicador")) return { indicadores: [], vocabulario: [] };
  if (url.pathname === "/api/indicadores") {
    const eurostat = p.get("fuente") === "eurostat_dissemination";
    const nivel = p.get("nivel");
    if (eurostat && nivel === "ccaa") return { items: [{ clave: "09", valor: 300 }, { clave: "13", valor: 350 }] };
    const entidad = p.get("entidad") === "1";
    if (eurostat && nivel === "pais") return { items: [fila("ESP", 1000, entidad)] };
    if (!eurostat && nivel === "pais") return { items: [fila("ESP", 1400, entidad), fila("FRA", 2700, entidad)], periodo: "2020" };
    return { items: [] };
  }
  return null;
}

let qc: QueryClient;
const wrapper = ({ children }: { children: ReactNode }) => <QueryClientProvider client={qc}>{children}</QueryClientProvider>;
const urlsEurostat = () =>
  vi.mocked(fetch).mock.calls.map(([u]) => String(u)).filter((u) => u.includes("eurostat_dissemination"));

const coord = (over: Partial<CoordenadaVista> = {}): CoordenadaVista => ({
  eleccionId: "e-test", nivel: "pais", drillPath: [], expandidas: [], colapsadas: [],
  viewportBbox: null, modoLibre: false, fuenteFronteras: useAppStore.getState().fuenteFronteras,
  asOf: null, selectionGroups: [], autocompletar: true, fusiones: [], fusionesVisibles: true,
  vistaUrlPendiente: false, ...over,
});

beforeEach(() => {
  vi.stubGlobal("fetch", vi.fn(async (u: string) => {
    const cuerpo = responder(u);
    return cuerpo === null ? new Response("{}", { status: 404 }) : new Response(JSON.stringify(cuerpo), { status: 200 });
  }));
  qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  // La jerarquía sale de `/api/ubicaciones` (fase 3, C9b): la raíz con el nombre de sus comunidades y
  // sus provincias con el suyo y su código.
  sembrarJerarquia(qc, RAW, {
    nombres: Object.fromEntries(UBICACIONES_RAIZ.ubicaciones.map((u) => [u.clave, u.nombre])),
    con: { segundo: PROVINCIAS as unknown as RespuestaUbicaciones },
  });
  useAppStore.setState({
    reasignaciones: [], virtuales: [], anioVigente: null, eleccionId: "e-test", nivel: "pais", autocompletar: true,
    dato: { ...useAppStore.getState().dato, metrica: { kind: "indicador", codigo: "pib" }, dimensiones: null, periodo: "2020" },
  });
});
afterEach(() => {
  qc.clear();
  vi.unstubAllGlobals();
  useAppStore.setState({ reasignaciones: [], virtuales: [], dato: { ...useAppStore.getState().dato, metrica: null, periodo: null } });
});

const pib = (items: readonly Fila[], c: string) => columnas(items.find((it) => it.clave === c))?.indicadores?.pib;

describe("vista por países con un indicador del FMI", () => {
  it("sin reasignaciones: ni una petición a Eurostat y España sin tocar", async () => {
    const { result } = renderHook(() => useTerritoryDataDe(coord()), { wrapper });
    await waitFor(() => expect(result.current.items.find((it) => it.clave === ESP)).toBeDefined());
    await new Promise((r) => setTimeout(r, 50));
    expect(urlsEurostat()).toEqual([]);
    const esp = result.current.items.find((it) => it.clave === ESP)!;
    // La vista pinta los países sin enriquecer salvo los ajustados: ni valor ni marca.
    expect(columnas(esp).indicadores).toBeUndefined();
    expect(esp.reasignacion).toBeUndefined();
    expect(result.current.items).toBe(result.current.paisItems);
  });

  it("Cataluña → país virtual: España pierde y el virtual gana la parte de Cataluña (30 %), aproximada y marcada", async () => {
    useAppStore.setState({
      virtuales: [{ id: "p1", nivel: "pais", label: "Cataluña independiente", color: "#000", padre: null }],
      reasignaciones: [{ id: "r-cat", hijo: { nivel: "ccaa", codigo: "09" }, padre: { nivel: "pais", codigo: "VIR:p1" } }],
    });
    const { result } = renderHook(() => useTerritoryDataDe(coord()), { wrapper });
    await waitFor(() => expect(pib(result.current.items, ESP)).toBeCloseTo(980, 6));
    const items = result.current.items;
    const esp = items.find((it) => it.clave === ESP)!;
    const vir = items.find((it) => it.clave.includes("VIR"))!;
    expect(pib(items, vir.clave)).toBeCloseTo(420, 6);
    expect(columnas(esp).indicadores!.pib + columnas(vir).indicadores!.pib).toBeCloseTo(1400, 9);
    expect(esAproximado(columnas(esp).indicadoresProcedencia?.pib)).toBe(true);
    expect(esAproximado(columnas(vir).indicadoresProcedencia?.pib)).toBe(true);
    expect(describirProcedencia(columnas(esp).indicadoresProcedencia?.pib)).toBe(
      "Aproximado en este escenario: Cataluña ≈ 30,0 % de España por PIB regional de 2020 (Eurostat)",
    );
    // Francia, intacta: la vista la pinta sin enriquecer, como a cualquier país sin ajuste.
    const fra = items.find((it) => it.clave === FRA)!;
    expect(columnas(fra).indicadores).toBeUndefined();
    expect(fra.reasignacion).toBeUndefined();
    // Exactamente las dos peticiones del proxy.
    const niveles = urlsEurostat().map((u) => new URL(u, "http://x").searchParams.get("nivel")).sort();
    expect(niveles).toEqual(["ccaa", "pais"]);
  });
});

// España es un país más en el mapa mundial (fase 3, C3): su clave es la que da la jerarquía (la de la
// raíz, aquí una sintética, `id:77`), no un literal. Se despliega en sus comunidades desde el mundo
// como cualquier país (C9a, NIV-51) y lleva el agregado electoral de sus provincias.
describe("España por su clave en el mapa mundial: la que da la jerarquía", () => {
  const CCAA: GeoFeatureCollection = {
    type: "FeatureCollection",
    features: [cuadrado("09", 0, { nombre: "Cataluña" }), cuadrado("13", 2, { nombre: "Comunidad de Madrid" })],
  };

  it("desplegada desde el mundo enseña sus comunidades, con la clave de su país como padre", async () => {
    // Las comunidades, por el cargador genérico: las hijas del país desplegado, con la petición de
    // cualquier país (`/api/geom?ambito=<país>&nivel=1`, fase 3, C9a).
    qc.setQueryData(["geom", "1", ESP, null, null], CCAA);
    const { result } = renderHook(() => useTerritoryDataDe(coord({ expandidas: [ESP] })), { wrapper });
    await waitFor(() =>
      expect(result.current.geom?.features.filter((f) => f.properties.padre === ESP).map((f) => f.properties.clave)).toEqual([
        "09",
        "13",
      ]),
    );
    // Francia sigue como país; España ya no está como un polígono entero.
    const codigos = result.current.geom!.features.map((f) => f.properties.clave);
    expect(codigos).toContain(FRA);
    expect(codigos).not.toContain(ESP);
  });
});
