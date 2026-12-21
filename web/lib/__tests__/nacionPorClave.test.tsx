// La nación es el país España, por su clave (fase 3, C9a), en el punto único (`useTerritoryDataDe`): la
// vista de la raíz como UNA SOLA UNIDAD (la de su nivel en la escalera, `raiz.nivelComoUnidad`, un dato
// de la jerarquía) pinta la raíz por su clave al nivel de su propia profundidad, por el cargador genérico
// (`/api/geom?ambito=<raíz>&nivel=0`: el ámbito mismo), sin la feature `ES` de `/api/geom?nivel=nacion`;
// su fila lleva su clave y el código para mostrar de su feature; su dato se pide por entidad y casa por
// su clave; y en la vista de sus comunidades es su capa de padres. La raíz es SINTÉTICA (`id:77`): nada
// de lo que se prueba puede depender de la clave de España en la BD escrita en la aplicación.

import { renderHook, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useAppStore } from "@/lib/store";
import { DATO_INICIAL } from "@/lib/core/datoActivo";
import { useTerritoryDataDe, type CoordenadaVista } from "@/lib/query/useTerritoryData";
import { useDatoActivo } from "@/lib/query/useDatoActivo";
import { codigoDeFila } from "@/lib/core/identidadUbicacion";
import type { GeoFeatureCollection, HierarchyData } from "@/lib/types";
import { sembrarJerarquia } from "./_jerarquia";
import { columnas } from "@/lib/__tests__/_columnas";

type GeoFeature = GeoFeatureCollection["features"][number];

/** La raíz, por una clave sintética (la de la BD no se escribe en la aplicación). */
const RAIZ = "id:77";
const CYL = "id:7007";
const BURGOS = "id:7009";

// La jerarquía de siempre (la raíz por su clave, también de madre de sus comunidades), escrita a mano: la
// aplicación la compone de lo que serviría `/api/ubicaciones` (`./_jerarquia`, fase 3, C9b).
const JERARQUIA: HierarchyData = {
  niveles: [
    { key: "subregion", depth: -2, entityType: "subregion", labelSing: "Subregión", labelPlur: "Subregiones" },
    { key: "nacion", depth: -1, entityType: "nacion", labelSing: "País", labelPlur: "Países", porEntidad: true },
    { key: "ccaa", depth: 0, entityType: "ca", labelSing: "Comunidad autónoma", labelPlur: "Comunidades autónomas", porEntidad: true },
    { key: "provincia", depth: 1, entityType: "provincia", labelSing: "Provincia", labelPlur: "Provincias", porEntidad: true },
  ],
  edges: [
    { hijoCodigo: RAIZ, hijoNivel: "pais", padreCodigo: "id:39", padreNivel: "subregion" },
    { hijoCodigo: CYL, hijoNivel: "ccaa", padreCodigo: RAIZ, padreNivel: "nacion" },
    { hijoCodigo: BURGOS, hijoNivel: "provincia", padreCodigo: CYL, padreNivel: "ccaa" },
  ],
  raiz: { codigo: RAIZ, nombre: "España", nivel: "nacion", codigoPais: "ESP" },
  codigos: [
    { nivel: "ccaa", clave: CYL, codigo: "07" },
    { nivel: "provincia", clave: BURGOS, codigo: "09" },
  ],
};

const cuadrado = () => ({ type: "Polygon" as const, coordinates: [[[0, 0], [1, 0], [1, 1], [0, 1], [0, 0]]] });
/** Una unidad como la escribe el cargador (`adaptarColeccion`): su clave, su padre y su profundidad. */
const unidad = (clave: string, nombre: string, padre: string | null, profundidad: number, codigo: string, esquema: string): GeoFeature =>
  ({
    type: "Feature",
    id: clave,
    properties: { clave: clave, nombre, padre, profundidad, n_hijos: 1, entidad_id: Number(clave.slice(3)), codigo, esquema },
    geometry: cuadrado(),
  }) as GeoFeature;

/** La clave de caché del cargador para la raíz como una sola unidad: su propia profundidad, bajo ella. */
const CLAVE_GEOM_RAIZ = ["geom", "0", RAIZ, null, null];
const CLAVE_GEOM_COMUNIDADES = ["geom", "1", RAIZ, null, null];

let qc: QueryClient;
let pedidas: string[];
const wrapper = ({ children }: { children: ReactNode }) => <QueryClientProvider client={qc}>{children}</QueryClientProvider>;

beforeEach(() => {
  pedidas = [];
  vi.stubGlobal("fetch", vi.fn(async (u: string) => {
    pedidas.push(u);
    const url = new URL(u, "http://x");
    const p = url.searchParams;
    if (url.pathname === "/api/indicadores" && !p.get("indicador")) {
      return new Response(JSON.stringify({ indicadores: [], vocabulario: [] }), { status: 200 });
    }
    if (url.pathname === "/api/indicadores" && p.get("nivel") === "nacional") {
      // El dato nacional, por su código de siempre en el esquema de los indicadores y, con entidad=1, con
      // la entidad de la raíz: con ella casa por su clave. Se pide con el nivel del dato que declara el
      // servidor para la raíz como una sola unidad (fase 4, D14), no con la clave de su vista.
      const entidad = p.get("entidad") === "1" ? { entidad_id: 77 } : {};
      return new Response(JSON.stringify({ items: [{ clave: "ES", ...entidad, valor: 47_385_107 }], periodo: "2021" }), { status: 200 });
    }
    if (url.pathname === "/api/indicadores") return new Response(JSON.stringify({ items: [], periodo: "2021" }), { status: 200 });
    throw new Error(`sin red en el test: ${u}`);
  }));
  qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  // La jerarquía sale de `/api/ubicaciones` (fase 3, C9b): la raíz con su comunidad (con su nombre) y
  // la provincia de esta, con el suyo y su código.
  sembrarJerarquia(qc, JERARQUIA, {
    nombres: { [CYL]: "Castilla y León" },
    con: {
      segundo: {
        ambito: null,
        cartografia: { id: "propia", conFecha: false },
        niveles: [],
        ubicaciones: [{ clave: BURGOS, nombre: "Burgos", codigo: "09", esquema: "ine_provincia", padre: CYL, nHijos: 1, profundidad: 2 }],
      },
    },
  });
  qc.setQueryData(CLAVE_GEOM_RAIZ, {
    type: "FeatureCollection",
    features: [unidad(RAIZ, "España", "id:39", 0, "ESP", "iso_3166_1_alpha3")],
  });
  qc.setQueryData(CLAVE_GEOM_COMUNIDADES, {
    type: "FeatureCollection",
    features: [unidad(CYL, "Castilla y León", RAIZ, 1, "07", "ine_ccaa")],
  });
  useAppStore.setState({
    nivel: "nacion", drillPath: [], reasignaciones: [], virtuales: [], anioVigente: null, autocompletar: true,
    dato: { ...DATO_INICIAL, metrica: { kind: "indicador", codigo: "poblacion" }, dimensiones: null, periodo: null },
    fronterasSuperiores: true, activeVersionId: "real", simVersions: [],
  });
});

afterEach(() => {
  qc.clear();
  vi.unstubAllGlobals();
  useAppStore.setState({ dato: DATO_INICIAL });
});

const coord = (over: Partial<CoordenadaVista>): CoordenadaVista => ({
  eleccionId: "e-test", nivel: "nacion", drillPath: [], expandidas: [], colapsadas: [],
  viewportBbox: null, modoLibre: false, fuenteFronteras: null, asOf: null, selectionGroups: [], autocompletar: true,
  fusiones: [], fusionesVisibles: true, vistaUrlPendiente: false, ...over,
});
const codigos = (fc: GeoFeatureCollection | null | undefined) => fc?.features.map((f) => f.properties.clave);
/** El punto único y el dato activo, como los monta el mapa (`MapCanvas`: `enriquecer(items)`). */
const useVista = (c: CoordenadaVista) => {
  const td = useTerritoryDataDe(c);
  const { enriquecer } = useDatoActivo();
  return { td, items: enriquecer(td.items) };
};

describe("la nación es el país España, por su clave (fase 3, C9a)", () => {
  it("la vista de la raíz como una sola unidad: su clave, por el cargador genérico, con su código para mostrar", async () => {
    const { result } = renderHook(() => useTerritoryDataDe(coord({})), { wrapper });
    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(codigos(result.current.geom)).toEqual([RAIZ]);
    expect(result.current.items).toEqual([
      { id: 0, clave: RAIZ, nombre: "España", codigoMostrar: { esquema: "iso_3166_1_alpha3", codigo: "ESP" } },
    ]);
    expect(result.current.error).toBeNull();
    // Lo que se enseña es su ISO-3, nunca su clave.
    expect(codigoDeFila(result.current.items[0], "nacion")).toEqual({ esquema: "iso_3166_1_alpha3", codigo: "ESP" });
    // Ni la feature `ES` de antes: todo estaba en la caché del cargador.
    expect(pedidas.filter((u) => u.startsWith("/api/geom"))).toEqual([]);
  });

  it("su dato, por entidad y casado por su clave (el de su nivel, el nacional: los mismos valores)", async () => {
    const { result } = renderHook(() => useVista(coord({})), { wrapper });
    await waitFor(() => expect(columnas(result.current.items[0])?.indicadores?.poblacion).toBe(47_385_107));
    const pedidos = pedidas.filter((u) => u.startsWith("/api/indicadores?") && u.includes("indicador="));
    expect(pedidos.some((u) => /nivel=nacional&/.test(u) && /entidad=1/.test(u))).toBe(true);
    expect(pedidos.some((u) => /nivel=nacional&/.test(u) && !/entidad=1/.test(u))).toBe(false);
    // Nunca con la clave de la vista (D14): ese nombre no es un nivel del dato.
    expect(pedidos.some((u) => /nivel=nacion&/.test(u))).toBe(false);
  });

  it("la vista de sus comunidades con las fronteras superiores: su capa de padres es la raíz por su clave", async () => {
    useAppStore.setState({ nivel: "ccaa" });
    const { result } = renderHook(() => useTerritoryDataDe(coord({ nivel: "ccaa" })), { wrapper });
    await waitFor(() => expect(codigos(result.current.padresGeom)).toEqual([RAIZ]));
    expect(codigos(result.current.geom)).toEqual([CYL]);
    expect(pedidas.filter((u) => u.startsWith("/api/geom"))).toEqual([]);
  });

  it("sin fronteras superiores, la vista de sus comunidades no pide la raíz entera", async () => {
    useAppStore.setState({ nivel: "ccaa", fronterasSuperiores: false });
    qc.removeQueries({ queryKey: CLAVE_GEOM_RAIZ });
    const { result } = renderHook(() => useTerritoryDataDe(coord({ nivel: "ccaa" })), { wrapper });
    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(result.current.padresGeom).toBeNull();
    expect(pedidas.some((u) => u.startsWith("/api/geom") && u.includes("nivel=0"))).toBe(false);
  });

  it("un nivel con nombre que no es el de la raíz como unidad no es la nación (la clave sale de la jerarquía)", async () => {
    // La jerarquía dice cuál es la vista de la raíz entera; otro nombre cualquiera, no.
    expect(JERARQUIA.raiz?.nivel).toBe("nacion");
    const { result } = renderHook(() => useTerritoryDataDe(coord({ nivel: "otra" as never })), { wrapper });
    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(codigos(result.current.geom) ?? []).not.toContain(RAIZ);
  });
});
