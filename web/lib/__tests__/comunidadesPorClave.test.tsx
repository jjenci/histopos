// Las comunidades autónomas por su clave en el punto único (`useTerritoryDataDe`, fase 3, C5a): su
// geometría y sus ubicaciones por el cargador genérico (`/api/geom?ambito=<raíz>&nivel=1`, el primer
// nivel bajo la raíz), cada una por su entidad (`id:N`), sin el prefijo de agregado; agrupadas entre
// provincias, con el código de agregado de cualquier padre (`AGG:ccaa:id:N`); su dato por entidad
// (`entidad=1`) y autocompletado en el servidor, sin la capa provincial; su contorno con provincias
// movidas por la forma general de `/api/geom/efectiva`; y nada de su clave en lo visible. La
// jerarquía, las comunidades y las provincias, sembradas en la caché (la red anota y falla, salvo el
// dato).

import { renderHook, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useAppStore } from "@/lib/store";
import { DATO_INICIAL } from "@/lib/core/datoActivo";
import { useTerritoryDataDe, type CoordenadaVista } from "@/lib/query/useTerritoryData";
import { cambiosDeIdentidad } from "./_identidad";
import { useDatoActivo } from "@/lib/query/useDatoActivo";
import { consultaGeomPaises } from "@/lib/query/territorio/nivelServido";
import { claveContorno } from "@/lib/query/useContornoEfectivo";
import type { GeoFeatureCollection, HierarchyData, UbicacionReasignada } from "@/lib/types";
import { construirFicha } from "@/lib/core/tooltip";
import { filas } from "@/lib/export/vista";
import { CLAVE_COMUNIDAD, CLAVE_PAIS, CLAVE_PROVINCIA } from "./_paisesPorClave";
import { sembrarJerarquia, sembrarRaiz } from "./_jerarquia";
import { columnas } from "@/lib/__tests__/_columnas";

type GeoFeature = GeoFeatureCollection["features"][number];

const { ESP } = CLAVE_PAIS;
const CYL = CLAVE_COMUNIDAD["07"];
const RIOJA = CLAVE_COMUNIDAD["17"];
/** Una comunidad que la cartografía sirviera sin provincias (la 20 del IGN, hasta la migración 174 de la ingesta). */
const SIN_PROVINCIAS = "id:283080";
/** Las provincias, por su clave (fase 3, C6a). */
const BURGOS = CLAVE_PROVINCIA["09"];
const LEON = CLAVE_PROVINCIA["24"];
const LA_RIOJA_P = CLAVE_PROVINCIA["26"];

// `/api/hierarchy` desde C5a: las comunidades por su clave en las aristas (de hija de la raíz y de
// madre de sus provincias); y desde C6a, las provincias también, con su código INE aparte.
const JERARQUIA: HierarchyData = {
  niveles: [
    { key: "subregion", depth: -2, entityType: "subregion", labelSing: "Subregión", labelPlur: "Subregiones" },
    { key: "nacion", depth: -1, entityType: "nacion", labelSing: "País", labelPlur: "Países" },
    { key: "ccaa", depth: 0, entityType: "ca", labelSing: "Comunidad autónoma", labelPlur: "Comunidades autónomas" },
    { key: "provincia", depth: 1, entityType: "provincia", labelSing: "Provincia", labelPlur: "Provincias" },
    { key: "municipio", depth: 2, entityType: "municipio", labelSing: "Municipio", labelPlur: "Municipios" },
  ],
  edges: [
    // La raíz por su clave (fase 3, C9a): una sola identidad, también de madre de sus comunidades.
    { hijoCodigo: CYL, hijoNivel: "ccaa", padreCodigo: ESP, padreNivel: "nacion" },
    { hijoCodigo: RIOJA, hijoNivel: "ccaa", padreCodigo: ESP, padreNivel: "nacion" },
    { hijoCodigo: SIN_PROVINCIAS, hijoNivel: "ccaa", padreCodigo: ESP, padreNivel: "nacion" },
    { hijoCodigo: BURGOS, hijoNivel: "provincia", padreCodigo: CYL, padreNivel: "ccaa" },
    { hijoCodigo: LEON, hijoNivel: "provincia", padreCodigo: CYL, padreNivel: "ccaa" },
    { hijoCodigo: LA_RIOJA_P, hijoNivel: "provincia", padreCodigo: RIOJA, padreNivel: "ccaa" },
  ],
  raiz: { codigo: ESP, nombre: "España", nivel: "nacion", codigoPais: "ESP" },
  codigos: [
    { nivel: "ccaa", clave: CYL, codigo: "07" },
    { nivel: "ccaa", clave: RIOJA, codigo: "17" },
    { nivel: "provincia", clave: BURGOS, codigo: "09" },
    { nivel: "provincia", clave: LEON, codigo: "24" },
    { nivel: "provincia", clave: LA_RIOJA_P, codigo: "26" },
  ],
};
/**
 * Las comunidades de la raíz en `/api/ubicaciones` (su nombre; desde la fase 3, C5b, ya no hay
 * `/api/ccaa`: sus provincias son las de las aristas).
 */
const UBICACIONES_RAIZ = [
  { clave: CYL, nombre: "Castilla y León", codigo: "07", esquema: "ine_ccaa", padre: ESP, nHijos: 2, profundidad: 1 },
  { clave: RIOJA, nombre: "La Rioja", codigo: "17", esquema: "ine_ccaa", padre: ESP, nHijos: 1, profundidad: 1 },
];

let x = 0;
const cuadrado = () => ({ type: "Polygon" as const, coordinates: [[[x, 0], [x + 1, 0], [x + 1, 1], [x, 1], [x++, 0]]] });
/** Una comunidad como la escribe el cargador (`adaptarColeccion`): con su profundidad declarada. */
const comunidad = (clave: string, nombre: string, codigo: string, nHijos: number): GeoFeature =>
  ({
    type: "Feature",
    id: clave,
    properties: {
      clave: clave, nombre, padre: ESP, profundidad: 1, n_hijos: nHijos,
      entidad_id: Number(clave.slice(3)), codigo, esquema: "ine_ccaa",
    },
    geometry: cuadrado(),
  }) as GeoFeature;
const provincia = (codigo: string, nombre: string): GeoFeature =>
  ({ type: "Feature", id: codigo, properties: { clave: codigo, nombre }, geometry: cuadrado() }) as GeoFeature;
/** Una provincia como la escribe el cargador (fase 3, C6a): por su clave, con su INE y su comunidad. */
const provinciaPorClave = (clave: string, nombre: string, codigo: string, padre: string): GeoFeature =>
  ({
    type: "Feature",
    id: clave,
    properties: {
      clave: clave, nombre, padre, profundidad: 2, n_hijos: 1,
      entidad_id: Number(clave.slice(3)), codigo, esquema: "ine_provincia",
    },
    geometry: cuadrado(),
  }) as GeoFeature;

const GEOM_COMUNIDADES: GeoFeatureCollection = {
  type: "FeatureCollection",
  features: [
    comunidad(CYL, "Castilla y León", "07", 2),
    comunidad(RIOJA, "La Rioja", "17", 1),
    comunidad(SIN_PROVINCIAS, "Territorios no asociados a ninguna autonomía", "20", 0),
  ],
};
/** La clave de caché del cargador: el nivel por su profundidad bajo la raíz, de defecto. */
const CLAVE_GEOM_COMUNIDADES = ["geom", "1", ESP, null, null];
/** La de las provincias (fase 3, C6a): todas las de la raíz. */
const CLAVE_GEOM_PROVINCIAS = ["geom", "2", ESP, null, null];
/** La de la raíz como una sola unidad (fase 3, C9a): el ámbito mismo, a su profundidad. */
const CLAVE_GEOM_RAIZ = ["geom", "0", ESP, null, null];

const BURGOS_A_RIOJA: UbicacionReasignada = { id: "r-burgos", hijo: { nivel: "provincia", codigo: BURGOS }, padre: { nivel: "ccaa", codigo: RIOJA } };

/** El dato del servidor: por comunidad, por su entidad y autocompletado; por provincia, por su código. */
const PIB: Record<string, Record<string, number>> = {
  ccaa: { "07": 25_000, "17": 30_000 },
  provincia: { "09": 26_000, "24": 24_000, "26": 30_000 },
};
const ENTIDAD: Record<string, Record<string, number>> = {
  ccaa: { "07": 283077, "17": 283088 },
  provincia: { "09": Number(BURGOS.slice(3)), "24": Number(LEON.slice(3)), "26": Number(LA_RIOJA_P.slice(3)) },
};

let qc: QueryClient;
let pedidas: string[];
const wrapper = ({ children }: { children: ReactNode }) => <QueryClientProvider client={qc}>{children}</QueryClientProvider>;

beforeEach(() => {
  x = 0;
  pedidas = [];
  vi.stubGlobal("fetch", vi.fn(async (u: string) => {
    pedidas.push(u);
    const url = new URL(u, "http://x");
    const p = url.searchParams;
    if (url.pathname === "/api/indicadores" && !p.get("indicador")) {
      return new Response(JSON.stringify({ indicadores: [], vocabulario: [] }), { status: 200 });
    }
    if (url.pathname === "/api/indicadores") {
      const nivel = p.get("nivel")!;
      const porEntidad = p.get("entidad") === "1";
      const items = Object.entries(PIB[nivel] ?? {}).map(([codigo, valor]) => ({
        clave: codigo, valor, ...(porEntidad && ENTIDAD[nivel]?.[codigo] ? { entidad_id: ENTIDAD[nivel][codigo] } : {}),
      }));
      return new Response(JSON.stringify({ items, periodo: "2020" }), { status: 200 });
    }
    throw new Error("sin red en el test");
  }));
  qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  sembrarJerarquia(qc, JERARQUIA);
  qc.setQueryData(CLAVE_GEOM_COMUNIDADES, GEOM_COMUNIDADES);
  // Las provincias por el cargador (fase 3, C6a): todas las de la raíz (`ambito=<raíz>&nivel=2`) y sus
  // filas sin geometría (`/api/ubicaciones` del nivel).
  qc.setQueryData(CLAVE_GEOM_PROVINCIAS, {
    type: "FeatureCollection",
    features: [
      provinciaPorClave(BURGOS, "Burgos", "09", CYL),
      provinciaPorClave(LEON, "León", "24", CYL),
      provinciaPorClave(LA_RIOJA_P, "La Rioja", "26", RIOJA),
    ],
  });
  qc.setQueryData(["ubicaciones", ESP, "nivel", 2, null], {
    ambito: { clave: ESP, nombre: "España" },
    niveles: [],
    ubicaciones: [
      { clave: BURGOS, nombre: "Burgos", codigo: "09", esquema: "ine_provincia", padre: CYL, nHijos: 1, profundidad: 2 },
      { clave: LEON, nombre: "León", codigo: "24", esquema: "ine_provincia", padre: CYL, nHijos: 1, profundidad: 2 },
      { clave: LA_RIOJA_P, nombre: "La Rioja", codigo: "26", esquema: "ine_provincia", padre: RIOJA, nHijos: 1, profundidad: 2 },
    ],
  });
  qc.setQueryData(CLAVE_GEOM_RAIZ, {
    type: "FeatureCollection",
    features: [{ ...provincia(ESP, "España"), properties: { clave: ESP, nombre: "España", profundidad: 0, codigo: "ESP", esquema: "iso_3166_1_alpha3" } }],
  });
  // La raíz en `/api/ubicaciones`: la consulta con la que la jerarquía rotula sus niveles y el
  // cargador nombra el ámbito de las comunidades (una sola).
  sembrarRaiz(qc, ESP, {
    ambito: { clave: ESP, nombre: "España" },
    niveles: [
      { clave: "1", etiqueta: "Comunidad autónoma", etiquetaPlural: "Comunidades autónomas", nUnidades: 3, conFrontera: true, nivelDato: "ccaa" },
    ],
    ubicaciones: UBICACIONES_RAIZ,
  });
  useAppStore.setState({
    nivel: "ccaa", drillPath: [], reasignaciones: [], virtuales: [], anioVigente: null, autocompletar: true,
    dato: { ...DATO_INICIAL, metrica: { kind: "indicador", codigo: "pib" }, dimensiones: null, periodo: "2020" },
    fronterasSuperiores: true, activeVersionId: "real", simVersions: [],
  });
});

afterEach(() => {
  qc.clear();
  vi.unstubAllGlobals();
  useAppStore.setState({ dato: DATO_INICIAL });
});

const coord = (over: Partial<CoordenadaVista>): CoordenadaVista => ({
  eleccionId: "e-test", nivel: "ccaa", drillPath: [], expandidas: [], colapsadas: [],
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
const indicadoresPedidos = () => pedidas.filter((u) => u.startsWith("/api/indicadores?") && u.includes("indicador="));

describe("las comunidades por su clave, por el cargador genérico (fase 3, C5a)", () => {
  it("la vista por comunidades: sus unidades por su clave, sin prefijo de agregado ni profundidad declarada", async () => {
    const { result } = renderHook(() => useTerritoryDataDe(coord({})), { wrapper });
    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(codigos(result.current.geom)).toEqual([CYL, RIOJA, SIN_PROVINCIAS]);
    // Su nivel es el de la jerarquía (con nombre hasta C9), no un nivel servido: sin `profundidad`.
    for (const f of result.current.geom!.features) expect(f.properties).not.toHaveProperty("profundidad");
    // Las filas: el agregado electoral de las que tienen provincias (por su clave) y la de
    // identidad de la que no tiene; cada una con su código INE para mostrar.
    expect(result.current.items.map((it) => [it.clave, it.codigoMostrar])).toEqual([
      [CYL, { esquema: "ine_ccaa", codigo: "07" }],
      [RIOJA, { esquema: "ine_ccaa", codigo: "17" }],
      [SIN_PROVINCIAS, { esquema: "ine_ccaa", codigo: "20" }],
    ]);
    expect(result.current.error).toBeNull();
    // Ni la ruta vieja: lo del cargador estaba en la caché.
    expect(pedidas.filter((u) => u.startsWith("/api/geom"))).toEqual([]);
  });

  it("su dato, por entidad y autocompletado por el servidor: ya no se pide la capa provincial", async () => {
    const { result } = renderHook(() => useVista(coord({})), { wrapper });
    await waitFor(() => expect(columnas(result.current.items.find((it) => it.clave === CYL))?.indicadores?.pib).toBe(25_000));
    expect(columnas(result.current.items.find((it) => it.clave === RIOJA))?.indicadores?.pib).toBe(30_000);
    const pedidos = indicadoresPedidos();
    expect(pedidos.some((u) => /entidad=1/.test(u) && /nivel=ccaa/.test(u) && /completar=1/.test(u))).toBe(true);
    expect(pedidos.some((u) => /nivel=ccaa/.test(u) && !/entidad=1/.test(u))).toBe(false);
    expect(pedidos.some((u) => /nivel=provincia/.test(u))).toBe(false);
  });

  it("agrupadas entre provincias: con el código de agregado de cualquier padre, su nombre y su código INE", async () => {
    useAppStore.setState({ nivel: "provincia" });
    const { result } = renderHook(() => useTerritoryDataDe(coord({ nivel: "provincia", colapsadas: [CYL] })), { wrapper });
    await waitFor(() => expect(codigos(result.current.geom)).toEqual([LA_RIOJA_P, `AGG:ccaa:${CYL}`]));
    const agg = result.current.items.find((it) => it.clave === `AGG:ccaa:${CYL}`);
    expect(agg?.nombre).toBe("Castilla y León");
    expect(agg?.codigoMostrar).toEqual({ esquema: "ine_ccaa", codigo: "07" });
    // Su capa de padres (las fronteras superiores): las comunidades por su clave.
    expect(codigos(result.current.padresGeom)).toEqual([CYL, RIOJA, SIN_PROVINCIAS]);
  });

  it("dentro de una comunidad, sus provincias (la de la clave del drill), de las de la raíz (C6a)", async () => {
    useAppStore.setState({ nivel: "provincia" });
    // Las de la raíz (`ambito=<raíz>&nivel=2`, con su tolerancia de siempre), recortadas a las hijas de
    // la comunidad en la jerarquía: pedidas por ella, el servidor elegiría otra tolerancia (fase 3, C6a).
    const { result } = renderHook(
      () => useTerritoryDataDe(coord({ nivel: "provincia", drillPath: [{ nivel: "ccaa", codigo: CYL }] })),
      { wrapper },
    );
    await waitFor(() => expect(codigos(result.current.geom)).toEqual([BURGOS, LEON]));
    expect(codigos(result.current.padresGeom)).toEqual([CYL]);
    expect(qc.getQueryData(["geom", "2", CYL, null, null])).toBeUndefined();
    expect(pedidas.filter((u) => u.startsWith("/api/geom"))).toEqual([]);
  });

  it("los municipios de una comunidad se piden por su clave, por el cargador genérico (C7, C8: sin ruta propia)", async () => {
    useAppStore.setState({ nivel: "municipio" });
    renderHook(() => useTerritoryDataDe(coord({ nivel: "municipio", drillPath: [{ nivel: "ccaa", codigo: RIOJA }] })), { wrapper });
    const deMunicipios = () => pedidas.filter((u) => u.startsWith("/api/geom") && u.endsWith("&nivel=3"));
    await waitFor(() => expect(deMunicipios().length).toBeGreaterThan(0));
    expect(deMunicipios()).toEqual([`/api/geom?ambito=${encodeURIComponent(RIOJA)}&nivel=3`]);
    expect(pedidas.some((u) => u.startsWith("/api/geom?nivel=municipio"))).toBe(false);
  });

  it("Burgos a La Rioja: el contorno de las dos por la forma general (por su clave) y su dato recompuesto de sus provincias", async () => {
    useAppStore.setState({ reasignaciones: [BURGOS_A_RIOJA] });
    const { result } = renderHook(() => useVista(coord({})), { wrapper });
    await waitFor(() =>
      expect(pedidas.filter((u) => u.startsWith("/api/geom/efectiva")).sort()).toEqual([
        // Burgos, por su clave (fase 3, C6a): el mismo contorno que por su par (la red de paridad).
        // Sin tolerancia (la del nivel de la ubicación la pone el servidor) ni cartografía (la de la
        // raíz, la de la ubicación: fase 3, C10).
        `/api/geom/efectiva?ubicacion=${encodeURIComponent(CYL)}&sin=${BURGOS}`,
        `/api/geom/efectiva?ubicacion=${encodeURIComponent(RIOJA)}&con=${BURGOS}`,
      ].sort()),
    );
    // Las dos que cambian no valen lo que dice el servidor (su pertenencia es la de la BD): se
    // recomponen de sus provincias, que entonces sí se piden.
    await waitFor(() => expect(indicadoresPedidos().some((u) => /nivel=provincia/.test(u))).toBe(true));
    await waitFor(() => expect(columnas(result.current.items.find((it) => it.clave === CYL))?.indicadores?.pib).toBe(24_000));
    // La Rioja con Burgos: el PIB total suma (sus provincias, 30.000 + 26.000).
    const rioja = result.current.items.find((it) => it.clave === RIOJA);
    expect(columnas(rioja)?.indicadores?.pib).toBe(56_000);
  });

  it("Burgos a La Rioja: lo servido para cada una, por su clave, manda sobre el respaldo (C10)", async () => {
    const anillo = (x0: number, x1: number): GeoJSON.MultiPolygon => ({
      type: "MultiPolygon",
      coordinates: [[[[x0, 0], [x1, 0], [x1, 1], [x0, 1], [x0, 0]]]],
    });
    const servida = (g: GeoJSON.MultiPolygon): GeoFeatureCollection => ({
      type: "FeatureCollection",
      features: [{ type: "Feature", id: "x", properties: { clave: "x", nombre: "x" }, geometry: g }],
    });
    const pieza = { nivel: "provincia", codigo: BURGOS };
    qc.setQueryData(claveContorno({ nivel: "ccaa", ubicacion: CYL, cartografia: null, sin: [pieza], con: [] }), servida(anillo(0, 4)));
    qc.setQueryData(claveContorno({ nivel: "ccaa", ubicacion: RIOJA, cartografia: null, sin: [], con: [pieza] }), servida(anillo(5, 9)));
    useAppStore.setState({ reasignaciones: [BURGOS_A_RIOJA] });
    const { result } = renderHook(() => useTerritoryDataDe(coord({})), { wrapper });
    const geometria = (clave: string) => result.current.geom?.features.find((f) => f.properties.clave === clave)?.geometry;
    await waitFor(() => expect(geometria(CYL)).toEqual(anillo(0, 4)));
    expect(geometria(RIOJA)).toEqual(anillo(5, 9));
    // De la caché: no se piden otra vez.
    expect(pedidas.filter((u) => u.startsWith("/api/geom/efectiva"))).toEqual([]);
  });

  it("una comunidad a un país virtual: España, su capa de padre en la vista de comunidades, con su contorno servido (C9a, C10)", async () => {
    // La raíz por su clave (C9a) es una unidad más: lo servido para ella (por su clave, sin alias) lo
    // lleva la feature de España que la vista de comunidades con las fronteras superiores pinta encima.
    const anillo: GeoJSON.MultiPolygon = { type: "MultiPolygon", coordinates: [[[[0, 0], [7, 0], [7, 1], [0, 1], [0, 0]]]] };
    const servida: GeoFeatureCollection = {
      type: "FeatureCollection",
      features: [{ type: "Feature", id: "x", properties: { clave: "x", nombre: "x" }, geometry: anillo }],
    };
    qc.setQueryData(
      claveContorno({ nivel: "pais", ubicacion: ESP, cartografia: null, sin: [{ nivel: "ccaa", codigo: RIOJA }], con: [] }),
      servida,
    );
    useAppStore.setState({
      virtuales: [{ id: "c10pc", nivel: "pais", label: "Rioja libre", color: "#123456", padre: { nivel: "subregion", codigo: "id:281387" } }],
      reasignaciones: [{ id: "r-pc", hijo: { nivel: "ccaa", codigo: RIOJA }, padre: { nivel: "pais", codigo: "VIR:c10pc" } }],
    });
    const { result } = renderHook(() => useTerritoryDataDe(coord({})), { wrapper });
    await waitFor(() => expect(result.current.padresGeom?.features.find((f) => f.properties.clave === ESP)?.geometry).toEqual(anillo));
    // Pedido por su clave, sin tolerancia: ya estaba en la caché.
    expect(pedidas.filter((u) => u.startsWith(`/api/geom/efectiva?ubicacion=${encodeURIComponent(ESP)}`))).toEqual([]);
  });

  it("una sección a otro municipio: ningún contorno mientras su municipio de origen espera su padre servido (C10)", async () => {
    // Una sección (por padre) a Abajas. Sus padres los sirve `/api/ubicaciones?ambito=<clave>`: la
    // sección cuelga de Burgos (el municipio) y Abajas de la provincia; el padre de Burgos (el
    // municipio) se pregunta en una segunda vuelta y aquí se retiene. Con la cadena del origen a medias,
    // todos los ancestros de Abajas darían por recibida la sección: no se pide ningún contorno hasta que
    // llega, y entonces solo los de los dos municipios.
    const SECCION = "id:298610";
    const ABAJAS = "id:283925";
    const BURGOS_M = "id:283955";
    // Las secciones, un nivel más de la escalera de la raíz (desde C9b, de su `/api/ubicaciones`).
    sembrarRaiz(qc, ESP, {
      niveles: [{ clave: "4", etiqueta: "Sección", etiquetaPlural: "Secciones", nUnidades: 1, conFrontera: true, nivelDato: "seccion" }],
    });
    const padreDe: Record<string, string> = { [SECCION]: BURGOS_M, [ABAJAS]: BURGOS };
    let soltarBurgos: (() => void) | null = null;
    const ubicacion = (clave: string, padre: string) =>
      new Response(JSON.stringify({ ambito: { clave, nombre: clave, padre }, niveles: [], ubicaciones: [] }), { status: 200 });
    const anterior = globalThis.fetch;
    vi.stubGlobal("fetch", vi.fn(async (u: string) => {
      const url = new URL(u, "http://x");
      const ambito = url.searchParams.get("ambito");
      if (url.pathname === "/api/ubicaciones" && ambito && !url.searchParams.has("nivel")) {
        if (ambito === BURGOS_M) {
          pedidas.push(u);
          return new Promise<Response>((ok) => (soltarBurgos = () => ok(ubicacion(BURGOS_M, BURGOS))));
        }
        if (padreDe[ambito]) {
          pedidas.push(u);
          return ubicacion(ambito, padreDe[ambito]);
        }
      }
      return anterior(u);
    }));
    useAppStore.setState({
      reasignaciones: [{ id: "r-sec", hijo: { nivel: "seccion", codigo: SECCION }, padre: { nivel: "municipio", codigo: ABAJAS } }],
    });
    renderHook(() => useTerritoryDataDe(coord({})), { wrapper });
    const contornos = () => pedidas.filter((u) => u.startsWith("/api/geom/efectiva")).sort();
    await waitFor(() => expect(soltarBurgos).not.toBeNull());
    // La sección ya tiene padre (Burgos) y su reasignación rige; Burgos aún no: ningún contorno.
    await new Promise((r) => setTimeout(r, 100));
    expect(contornos()).toEqual([]);
    soltarBurgos!();
    await waitFor(() =>
      expect(contornos()).toEqual([
        `/api/geom/efectiva?ubicacion=${encodeURIComponent(ABAJAS)}&con=${SECCION}`,
        `/api/geom/efectiva?ubicacion=${encodeURIComponent(BURGOS_M)}&sin=${SECCION}`,
      ]),
    );
  });

  it("España desplegada desde el mundo: sus comunidades por el cargador genérico, como cualquier país (C9a, NIV-51)", async () => {
    qc.setQueryData(consultaGeomPaises({ fuente: null, asOf: null }).queryKey, {
      type: "FeatureCollection",
      features: [{ ...provincia(ESP, "España"), properties: { clave: ESP, nombre: "España", codigo: "ESP", esquema: "iso_3166_1_alpha3" } }],
    });
    useAppStore.setState({ nivel: "pais" });
    const { result } = renderHook(() => useTerritoryDataDe(coord({ nivel: "pais", expandidas: [ESP] })), { wrapper });
    // Sus hijas, las de la petición de cualquier país desplegado (`/api/geom?ambito=<país>&nivel=1`, la
    // de la vista por comunidades: la misma clave de caché), con su padre (el país efectivo) y su
    // nivel, sin un país estampado aparte.
    await waitFor(() =>
      expect(result.current.geom?.features.filter((f) => f.properties.padre === ESP && f.properties.nivel_hijo === "ccaa").map((f) => f.properties.clave)).toEqual([
        CYL, RIOJA, SIN_PROVINCIAS,
      ]),
    );
    const hija = result.current.geom!.features.find((f) => f.properties.clave === CYL)!;
    expect(hija.properties).not.toHaveProperty("pais_iso3");
    expect(hija.properties).not.toHaveProperty("profundidad");
    // Sus filas, las de la vista por comunidades (el agregado de la base), con su código para mostrar.
    expect(result.current.items.find((it) => it.clave === CYL)?.codigoMostrar).toEqual({ esquema: "ine_ccaa", codigo: "07" });
    // Ninguna petición propia (la de la vista por comunidades estaba en la caché), ni la nación entera.
    expect(pedidas.filter((u) => u.startsWith("/api/geom"))).toEqual([]);
  });

  it("España desplegada en el mundo de otra cartografía: sus comunidades, en esa cartografía, como las de Francia (C9a, NIV-51)", async () => {
    // Antes de C9a, España se desplegaba por su camino propio: sus comunidades, siempre las de su
    // cartografía (la de la vista por comunidades), con el mundo en la que fuera. Ahora, como cualquier
    // país: las de la cartografía del mundo que se pinta (`&cartografia=`), sea cual sea el país.
    qc.setQueryData(consultaGeomPaises({ fuente: "natural_earth", asOf: null }).queryKey, {
      type: "FeatureCollection",
      features: [{ ...provincia(ESP, "España"), properties: { clave: ESP, nombre: "España", codigo: "ESP", esquema: "iso_3166_1_alpha3" } }],
    });
    useAppStore.setState({ nivel: "pais", fuenteFronteras: "natural_earth" });
    renderHook(() => useTerritoryDataDe(coord({ nivel: "pais", expandidas: [ESP], fuenteFronteras: "natural_earth" })), { wrapper });
    const deSusHijas = () => pedidas.filter((u) => u.startsWith(`/api/geom?ambito=${encodeURIComponent(ESP)}&nivel=1`));
    await waitFor(() => expect(deSusHijas().length).toBeGreaterThan(0));
    expect(deSusHijas()).toEqual([`/api/geom?ambito=${encodeURIComponent(ESP)}&nivel=1&cartografia=natural_earth`]);
  });

  it("nada de la clave en lo visible: la ficha y la exportación enseñan su código INE", async () => {
    const { result } = renderHook(() => useVista(coord({})), { wrapper });
    await waitFor(() => expect(columnas(result.current.items.find((it) => it.clave === CYL))?.indicadores?.pib).toBe(25_000));
    for (const locale of ["es", "en"] as const) {
      const visibles = result.current.items.map((it) => construirFicha(it, { nivelLabel: "Comunidad autónoma" }, locale));
      expect(visibles.find((f) => f.titulo === "Castilla y León")?.subtitulo).toBe("Comunidad autónoma · 07");
      for (const f of visibles) expect(`${f.titulo} ${f.subtitulo}`, f.titulo).not.toMatch(/id:\d/);
    }
    const exportadas = filas({
      items: result.current.items, metrica: null, etiquetaValor: "valor", nivel: "ccaa", creditos: [],
    });
    expect(exportadas.map((f) => f.codigo)).toEqual(["07", "17", "20"]);
    expect(JSON.stringify(exportadas)).not.toMatch(/id:\d/);
  });
});

describe("la identidad de lo que se pinta al cambiar de dato (fase 3, C9d, ronda 1)", () => {
  // Otro indicador, el resultado electoral y vuelta, con la vista ya cargada: el mapa vuelve a subir la
  // colección entera cada vez que `geom` o `padresGeom` cambian de identidad, y la geometría no depende del dato.
  it("España por comunidades (con la nación encima)", async () => {
    useAppStore.setState({ nivel: "ccaa", fronterasSuperiores: true });
    const r = await cambiosDeIdentidad(() => useTerritoryDataDe(coord({ nivel: "ccaa" })), { wrapper, qc });
    expect(r.vista.geom?.features.length).toBeGreaterThan(0);
    expect(r.vista.padresGeom).not.toBeNull();
    expect({ geom: r.geom, padres: r.padres }).toEqual({ geom: 0, padres: 0 });
  }, 20_000);

  // Con algo desplegado (fase 3, C9g): lo compuesto se rehace con el dato, lo que se pinta no. En `main`
  // (292c46d), 6 cambios de `geom` en cada uno (`IDENTIDAD_EN_MAIN`). En el mundo quedan los 2 de esperar
  // las filas de las comunidades al pasar al resultado (sin ellas España se pinta entera, como en `main`).
  it("las comunidades con Castilla y León desplegada en sus provincias", async () => {
    useAppStore.setState({ nivel: "ccaa", fronterasSuperiores: true });
    const r = await cambiosDeIdentidad(() => useTerritoryDataDe(coord({ nivel: "ccaa", expandidas: [CYL] })), { wrapper, qc });
    expect(r.vista.geom?.features.length).toBeGreaterThan(2);
    expect({ geom: r.geom, padres: r.padres }).toEqual({ geom: 0, padres: 0 });
    expect(IDENTIDAD_EN_MAIN.comunidades.geom).toBeGreaterThan(r.geom);
  }, 20_000);

  it("el mundo con España desplegada en sus comunidades", async () => {
    qc.setQueryData(consultaGeomPaises({ fuente: null, asOf: null }).queryKey, {
      type: "FeatureCollection",
      features: [{ ...provincia(ESP, "España"), properties: { clave: ESP, nombre: "España", codigo: "ESP", esquema: "iso_3166_1_alpha3" } }],
    });
    useAppStore.setState({ nivel: "pais", fronterasSuperiores: true });
    const r = await cambiosDeIdentidad(() => useTerritoryDataDe(coord({ nivel: "pais", expandidas: [ESP] })), { wrapper, qc });
    expect(r.vista.geom?.features.map((f) => f.properties.clave)).toContain(CYL);
    expect(r.geom).toBeLessThanOrEqual(2);
    expect(r.padres).toBe(0);
    expect(IDENTIDAD_EN_MAIN.mundo.geom).toBeGreaterThan(r.geom);
  }, 20_000);
});

/** Los cambios de identidad con algo desplegado en `main` (292c46d), medidos con estos mismos tests. */
const IDENTIDAD_EN_MAIN = {
  comunidades: { geom: 6, padres: 0 },
  mundo: { geom: 6, padres: 0 },
};
