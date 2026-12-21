// Las SECCIONES por su clave (fase 3, C8): su geometría por el cargador genérico
// (`/api/geom?ambito=<municipio>&nivel=4`) y su dato y su resultado por entidad (`entidad=1`), cada fila
// re-clavada; la capa del encuadre (la banda del zoom más honda) por el camino general y el bbox, con
// cada sección colgada de su municipio por el `padre` que sirve el servidor (nunca cortando su código) y
// con su nivel (`nivel_hijo`) y su cadena de antepasados; los resultados de un nivel que pasa del tope
// del servidor, por padres (las secciones de toda España, por comunidades); y lo puro de los enlaces
// por la clave de una sección y de las mesas. La red anota lo pedido y responde lo justo.

import { renderHook, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useAppStore } from "@/lib/store";
import { DATO_INICIAL } from "@/lib/core/datoActivo";
import { buildHierarchy, jerarquiaDeUbicaciones } from "@/lib/core/hierarchy";
import { leerAncestros } from "@/lib/core/frontera";
import { useTerritoryDataDe, type CoordenadaVista } from "@/lib/query/useTerritoryData";
import { cambiosDeIdentidad } from "./_identidad";
import { abrirEnSuPadre, nivelDeUbicacion } from "@/lib/vista/enlaceAmbito";
import { nivelSoloDatoBajo, rotuloMesa } from "@/lib/dominios/electoral/ui/SeccionesInspector";
import type { HierarchyData } from "@/lib/types";
import { bboxKey, type BBox } from "@/lib/core/bbox";
import { conDivisiones, sembrarUbicaciones } from "./_nivelesServidos";
import { CLAVE_COMUNIDAD, CLAVE_MUNICIPIO, CLAVE_PAIS, CLAVE_PROVINCIA, CLAVE_SECCION } from "./_paisesPorClave";
import { comoServida, respuestasDeJerarquia, sembrarJerarquia, sembrarRaiz } from "./_jerarquia";
import { puenteResultados } from "@/lib/dominios/electoral/__tests__/_celdasDeResultados";
import { plana } from "./_bloque";

const { ESP } = CLAVE_PAIS;
const CYL = CLAVE_COMUNIDAD["07"];
const RIOJA = CLAVE_COMUNIDAD["17"];
const BURGOS_P = CLAVE_PROVINCIA["09"];
const BURGOS_M = CLAVE_MUNICIPIO["09059"];
const ABAJAS = CLAVE_MUNICIPIO["09001"];
const MADRID_P = CLAVE_PROVINCIA["28"];
const MADRID_M = CLAVE_MUNICIPIO["28079"];
const ELECCION = "generales-2023-07-23";
/** Las secciones de Burgos (municipio) del test, por su clave, con su código INE. */
const SECCIONES = [
  { clave: CLAVE_SECCION["0905901001"], cusec: "0905901001" },
  { clave: CLAVE_SECCION["0905901002"], cusec: "0905901002" },
  { clave: CLAVE_SECCION["0905902001"], cusec: "0905902001" },
];
const entidad = (clave: string) => Number(clave.slice(3));

/** `/api/hierarchy` desde C8: los cuatro niveles bajo la raíz se nombran por su clave (`porEntidad`). */
const JERARQUIA: HierarchyData = {
  niveles: [
    { key: "subregion", depth: -2, entityType: "subregion", labelSing: "Subregión", labelPlur: "Subregiones" },
    { key: "nacion", depth: -1, entityType: "nacion", labelSing: "País", labelPlur: "Países" },
    { key: "ccaa", depth: 0, entityType: "ca", labelSing: "Comunidad autónoma", labelPlur: "Comunidades autónomas", porEntidad: true },
    { key: "provincia", depth: 1, entityType: "provincia", labelSing: "Provincia", labelPlur: "Provincias", porEntidad: true },
    { key: "municipio", depth: 2, entityType: "municipio", labelSing: "Municipio", labelPlur: "Municipios", porEntidad: true },
    { key: "seccion", depth: 3, entityType: "seccion", labelSing: "Sección censal", labelPlur: "Secciones censales", porEntidad: true },
  ],
  edges: [
    { hijoCodigo: CYL, hijoNivel: "ccaa", padreCodigo: ESP, padreNivel: "nacion" },
    { hijoCodigo: RIOJA, hijoNivel: "ccaa", padreCodigo: ESP, padreNivel: "nacion" },
    { hijoCodigo: BURGOS_P, hijoNivel: "provincia", padreCodigo: CYL, padreNivel: "ccaa" },
  ],
  raiz: { codigo: ESP, nombre: "España", nivel: "nacion", codigoPais: "ESP" },
  codigos: [
    { nivel: "ccaa", clave: CYL, codigo: "07" },
    { nivel: "ccaa", clave: RIOJA, codigo: "17" },
    { nivel: "provincia", clave: BURGOS_P, codigo: "09" },
  ],
};

let x = 0;
const cuadrado = () => ({ type: "Polygon" as const, coordinates: [[[x, 0], [x + 1, 0], [x + 1, 1], [x, 1], [x++, 0]]] });
/** Una unidad como la sirve el camino general de `/api/geom` (la entidad y sus propiedades). */
const general = (clave: string, nombre: string, codigo: string, esquema: string, padre: string, profundidad: number) => ({
  type: "Feature",
  id: entidad(clave),
  properties: { clave, nombre, codigo, esquema, padre, nHijos: 1, profundidad },
  geometry: cuadrado(),
});
const coleccion = (features: unknown[]) => ({ type: "FeatureCollection", features });
const seccionGeneral = (s: (typeof SECCIONES)[number]) =>
  general(s.clave, `Burgos — ${s.cusec}`, s.cusec, "ine_seccion", BURGOS_M, 4);
const BBOX: BBox = [-3.8, 42.3, -3.6, 42.4];
/** Un resultado por sección: con su código de siempre y, con `entidad=1`, su entidad. */
const filaResultado = (cusec: string, clave: string, i: number, conEntidad: boolean) => {
  const voto = (sigla: string, votos: number) => ({ sigla, color: "#000", votos, pct: 0, escanos: 0 });
  return {
    id: i + 1, clave: cusec, nombre: cusec, ...(conEntidad ? { entidad_id: entidad(clave) } : {}),
    partidos: [voto("A", 30 + i), voto("B", 10)], ganador: voto("A", 30 + i),
    participacion: { censo: 80, votantes: 42, validos: 40, blancos: 1, nulos: 1, pct: 0.525 },
  };
};

/** Lo que responde la red a cada ruta: `[estado, cuerpo]` (el resto, un error: no se esperaba). */
function responder(u: URL): [number, unknown] | undefined {
  const p = u.searchParams;
  if (u.pathname === "/api/geom" && p.get("ambito") === ESP && p.get("nivel") === "1") {
    return [200, coleccion([general(CYL, "Castilla y León", "07", "ine_ccaa", ESP, 1)])];
  }
  if (u.pathname === "/api/geom" && p.get("ambito") === ESP && p.get("nivel") === "2") {
    return [200, coleccion([general(BURGOS_P, "Burgos", "09", "ine_provincia", CYL, 2)])];
  }
  // Los municipios de la provincia de Burgos (la frontera de la vista por provincias, desplegada).
  if (u.pathname === "/api/geom" && p.get("ambito") === BURGOS_P && p.get("nivel") === "3") {
    return [200, coleccion([
      general(BURGOS_M, "Burgos", "09059", "ine_municipio", BURGOS_P, 3),
      general(ABAJAS, "Abajas", "09001", "ine_municipio", BURGOS_P, 3),
    ])];
  }
  // Los de la provincia de Madrid (fuera de Castilla y León: una frontera guardada de otra vista).
  if (u.pathname === "/api/geom" && p.get("ambito") === MADRID_P && p.get("nivel") === "3") {
    return [200, coleccion([general(MADRID_M, "Madrid", "28079", "ine_municipio", MADRID_P, 3)])];
  }
  // Las secciones de Burgos (municipio), por el camino general.
  if (u.pathname === "/api/geom" && p.get("ambito") === BURGOS_M && p.get("nivel") === "4") {
    return [200, coleccion(SECCIONES.map(seccionGeneral))];
  }
  // Las de la pantalla (la capa del encuadre): por la raíz y el bbox.
  if (u.pathname === "/api/geom" && p.get("ambito") === ESP && p.get("nivel") === "4" && p.get("bbox")) {
    return [200, coleccion(SECCIONES.slice(0, 2).map(seccionGeneral))];
  }
  if (u.pathname === "/api/geom" && p.get("nivel") === "nacion") return [200, coleccion([])];
  if (u.pathname === "/api/indicadores" && !p.get("indicador")) return [200, { indicadores: [], vocabulario: [] }];
  if (u.pathname === "/api/indicadores") return [200, { items: [], periodo: "2020" }];
  // El resultado, por `/api/datos` (fase 5, P11: sin `/api/results` ni la baseline; la lista de elecciones,
  // del catálogo electoral), desde las filas de antes con su entidad.
  const puente = puenteResultados(u, (v) => {
    const q = v.searchParams;
    if (q.get("nivel") === "seccion") {
      const filas = (q.get("bbox") ? SECCIONES.slice(0, 2) : SECCIONES).map((s, i) => filaResultado(s.cusec, s.clave, i, true));
      return { items: filas };
    }
    if (q.get("nivel") === "municipio") return { items: [filaResultado("09059", BURGOS_M, 0, true), filaResultado("09001", ABAJAS, 1, true)] };
    return { items: [] };
  });
  if (puente !== undefined) return [200, puente];
  return undefined;
}

let qc: QueryClient;
let pedidas: string[];
const wrapper = ({ children }: { children: ReactNode }) => <QueryClientProvider client={qc}>{children}</QueryClientProvider>;

beforeEach(() => {
  x = 0;
  pedidas = [];
  vi.stubGlobal("fetch", vi.fn(async (entrada: string) => {
    const url = new URL(entrada, "http://x");
    url.searchParams.delete("gv");
    pedidas.push(`${url.pathname}${url.search}`);
    const r = responder(url);
    if (r === undefined) throw new Error(`sin red en el test: ${url.pathname}${url.search}`);
    return new Response(JSON.stringify(r[1]), { status: r[0] });
  }));
  qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  sembrarJerarquia(qc, JERARQUIA);
  sembrarRaiz(qc, ESP, {
    ambito: { clave: ESP, nombre: "España" },
    cartografia: { id: "ign_es", conFecha: false },
    niveles: [],
    ubicaciones: [
      { clave: CYL, nombre: "Castilla y León", codigo: "07", esquema: "ine_ccaa", padre: ESP, nHijos: 9, profundidad: 1 },
      { clave: RIOJA, nombre: "La Rioja", codigo: "17", esquema: "ine_ccaa", padre: ESP, nHijos: 1, profundidad: 1 },
    ],
  });
  // El padre servido del municipio del drill (`/api/ubicaciones?ambito=<municipio>`, C7).
  // Con su nivel de las secciones y el esquema de su código, como lo sirve (fase 3, C12a: el código de una
  // fila de resultados se enseña con el esquema servido, no deducido de su forma).
  const secciones = { clave: "4", etiqueta: null, etiquetaPlural: null, nUnidades: 3, conFrontera: true, areaKm2: null, zoomMin: null, nivelDato: "seccion", esquema: "ine_seccion" };
  for (const m of [BURGOS_M, ABAJAS]) sembrarUbicaciones(qc, m, { ambito: { clave: m, padre: BURGOS_P, profundidad: 3 }, niveles: [secciones], ubicaciones: [] });
  sembrarUbicaciones(qc, null, { ambito: null, cartografia: null, niveles: [], ubicaciones: [] });
  useAppStore.setState({
    nivel: "seccion", drillPath: [], reasignaciones: [], virtuales: [], anioVigente: null, autocompletar: true,
    eleccionId: ELECCION, fronterasSuperiores: false, activeVersionId: "real", simVersions: [], vistaUrlPendiente: false,
    dato: { ...DATO_INICIAL, metrica: { kind: "resultado" } },
  });
});

afterEach(() => {
  qc.clear();
  vi.unstubAllGlobals();
  useAppStore.setState({ dato: DATO_INICIAL });
});

const coord = (over: Partial<CoordenadaVista>): CoordenadaVista => ({
  eleccionId: ELECCION, nivel: "seccion", drillPath: [], expandidas: [], colapsadas: [],
  viewportBbox: null, modoLibre: false, fuenteFronteras: null, asOf: null, selectionGroups: [], autocompletar: true,
  fusiones: [], fusionesVisibles: true, vistaUrlPendiente: false, ...over,
});
const codigos = (xs: ReadonlyArray<{ clave: string }> | undefined) => (xs ?? []).map((it) => it.clave).sort();

describe("las secciones por su clave (fase 3, C8)", () => {
  it("las de un municipio, por el cargador genérico; su resultado, por entidad y re-clavado", async () => {
    const drill = [{ nivel: "provincia", codigo: BURGOS_P }, { nivel: "municipio", codigo: BURGOS_M }];
    const { result } = renderHook(() => useTerritoryDataDe(coord({ drillPath: drill })), { wrapper });
    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(codigos(result.current.geom?.features.map((f) => f.properties))).toEqual(SECCIONES.map((s) => s.clave).sort());
    // Una fila por sección, por su clave, con su código para enseñarlo y su resultado.
    expect(codigos(result.current.items)).toEqual(SECCIONES.map((s) => s.clave).sort());
    const primera = result.current.items.find((it) => it.clave === SECCIONES[0].clave);
    expect(primera?.codigoMostrar).toEqual({ esquema: "ine_seccion", codigo: "0905901001" });
    // Por el camino general y por la entidad: ya no por su nombre en la ruta de siempre.
    expect(pedidas).toContain(`/api/geom?ambito=${encodeURIComponent(BURGOS_M)}&nivel=4`);
    expect(pedidas.filter((u) => u.startsWith("/api/datos") && u.includes("nivel=seccion") && u.includes(`ambito=${encodeURIComponent(BURGOS_M)}`))).toHaveLength(1);
    expect(pedidas.some((u) => u.startsWith("/api/geom?nivel=seccion"))).toBe(false);
  });

  it("la capa del encuadre: por el camino general y el bbox; cada sección en su municipio por su `padre`, nunca por su código", async () => {
    useAppStore.setState({ nivel: "provincia" });
    // Más que el tope del servidor (las de la BD): la navegación por zoom las pide por el bbox de la
    // pantalla (fase 3, C11: `nivelPorBbox`, por cuántas son y no por el nombre del nivel).
    sembrarJerarquia(qc, {
      ...JERARQUIA,
      niveles: JERARQUIA.niveles.map((n) => (n.key === "seccion" ? { ...n, nUnidades: 36446 } : n)),
    });
    const { result } = renderHook(
      () => useTerritoryDataDe(coord({ nivel: "provincia", expandidas: [BURGOS_P], viewportBbox: BBOX })),
      { wrapper },
    );
    await waitFor(() => expect(codigos(result.current.geom?.features.map((f) => f.properties))).toContain(SECCIONES[0].clave));
    const geom = result.current.geom!;
    // Burgos (municipio) se sustituye por sus secciones de la pantalla; Abajas no tiene ninguna y se queda.
    expect(codigos(geom.features.map((f) => f.properties))).toEqual([SECCIONES[0].clave, SECCIONES[1].clave, ABAJAS].sort());
    const s = geom.features.find((f) => f.properties.clave === SECCIONES[0].clave)!;
    // Su nivel y su cadena (el municipio y su provincia), como las hijas que pinta la composición.
    expect(s.properties).toMatchObject({ padre: BURGOS_M, nivel_hijo: "seccion" });
    expect(leerAncestros(s.properties)).toEqual([{ nivel: "municipio", codigo: BURGOS_M }, { nivel: "provincia", codigo: BURGOS_P }]);
    expect(s.properties).not.toHaveProperty("municipio_codigo_ine");
    expect(s.properties).not.toHaveProperty("profundidad");
    // Sus filas, por su clave.
    expect(codigos(result.current.items)).toEqual([SECCIONES[0].clave, SECCIONES[1].clave, ABAJAS].sort());
    expect(pedidas).toContain(`/api/geom?ambito=${encodeURIComponent(ESP)}&nivel=4&bbox=${encodeURIComponent(bboxKey(BBOX))}`);
    expect(pedidas.filter((u) => u.startsWith("/api/datos") && u.includes("nivel=seccion") && u.includes(`bbox=${encodeURIComponent(bboxKey(BBOX))}`))).toHaveLength(1);
  });
});

// Los resultados de un nivel que pasa del tope del servidor, por padres (C8): los de `/api/datos`, en
// `electoral/__tests__/resultadoPorRuta.test.ts` (los de la ruta vieja se fueron con ella en P11).
describe("las fronteras superiores de la vista de secciones: sus municipios (fase 3, C9d)", () => {
  // El camino de un nivel por padre bajo otro por padre (`padresPorPadre`): vivo. Dentro de un municipio,
  // su contorno, de la lista de su provincia (la misma petición que entrar en ella); dentro de una
  // provincia, sus municipios. Sin las fronteras superiores no se pide nada.
  const municipios = `/api/geom?ambito=${encodeURIComponent(BURGOS_P)}&nivel=3`;
  const lineas = (r: { current: { padresGeom: { features: Array<{ properties: { clave: string } }> } | null } }) =>
    r.current.padresGeom ? codigos(r.current.padresGeom.features.map((f) => f.properties)) : null;

  it("dentro de un municipio, el municipio", async () => {
    const drill = [{ nivel: "provincia", codigo: BURGOS_P }, { nivel: "municipio", codigo: BURGOS_M }];
    // El padre servido del municipio llega a la jerarquía por el camino de drill del espacio de trabajo.
    useAppStore.setState({ drillPath: drill, fronterasSuperiores: true });
    const { result } = renderHook(() => useTerritoryDataDe(coord({ drillPath: drill })), { wrapper });
    await waitFor(() => expect(lineas(result)).toEqual([BURGOS_M]));
    expect(pedidas).toContain(municipios);
  });

  it("dentro de una provincia, sus municipios; sin las fronteras superiores, nada", async () => {
    const drill = [{ nivel: "provincia", codigo: BURGOS_P }];
    useAppStore.setState({ drillPath: drill, fronterasSuperiores: true });
    const { result, unmount } = renderHook(() => useTerritoryDataDe(coord({ drillPath: drill })), { wrapper });
    await waitFor(() => expect(lineas(result)).toEqual([ABAJAS, BURGOS_M].sort()));
    unmount();
    qc.clear();
    pedidas = [];
    useAppStore.setState({ fronterasSuperiores: false });
    sembrarJerarquia(qc, JERARQUIA);
    const sin = renderHook(() => useTerritoryDataDe(coord({ drillPath: drill })), { wrapper });
    await new Promise((r) => setTimeout(r, 200));
    expect(sin.result.current.padresGeom).toBeNull();
    expect(pedidas).not.toContain(municipios);
  });
});

describe("la frontera de detalle, el modo libre y la capa del encuadre en cualquier nivel (fase 3, C11)", () => {
  const enBurgos = [{ nivel: "provincia", codigo: BURGOS_P }];
  const libre = (miembros: Array<{ nivel: string; codigo: string }>) => [{ id: "g", label: "g", color: "#000", miembros }];
  const features = (r: { current: { geom?: { features: Array<{ properties: { clave: string } }> } } }) =>
    codigos(r.current.geom?.features.map((f) => f.properties));

  it("los municipios de una provincia: uno desplegado en sus secciones, con su resultado", async () => {
    useAppStore.setState({ nivel: "municipio" });
    const { result } = renderHook(
      () => useTerritoryDataDe(coord({ nivel: "municipio", drillPath: enBurgos, expandidas: [BURGOS_M] })),
      { wrapper },
    );
    await waitFor(() => expect(features(result)).toContain(SECCIONES[0].clave));
    expect(features(result)).toEqual([...SECCIONES.map((x) => x.clave), ABAJAS].sort());
    const s = result.current.geom!.features.find((f) => f.properties.clave === SECCIONES[0].clave)!;
    expect(s.properties).toMatchObject({ nivel_hijo: "seccion", desplegado_de: BURGOS_M });
    // Sus filas, con el resultado de cada sección (pedido por el municipio desplegado, por entidad).
    await waitFor(() => expect(plana(result.current.items.find((it) => it.clave === SECCIONES[0].clave))).toHaveProperty("ganador"));
    expect(codigos(result.current.items)).toEqual([...SECCIONES.map((x) => x.clave), ABAJAS].sort());
    expect(pedidas).toContain(`/api/geom?ambito=${encodeURIComponent(BURGOS_M)}&nivel=4`);
  });

  it("las provincias de una comunidad: se despliegan las suyas, no una desplegada en otra vista", async () => {
    useAppStore.setState({ nivel: "provincia" });
    const { result } = renderHook(
      () =>
        useTerritoryDataDe(
          coord({ nivel: "provincia", drillPath: [{ nivel: "ccaa", codigo: CYL }], expandidas: [BURGOS_P, MADRID_P] }),
        ),
      { wrapper },
    );
    await waitFor(() => expect(features(result)).toContain(ABAJAS));
    expect(features(result)).toEqual([ABAJAS, BURGOS_M].sort());
    expect(features(result)).not.toContain(MADRID_M);
  });

  it("el modo libre recorta cualquier nivel a los miembros de los grupos de ese nivel, sin frontera", async () => {
    useAppStore.setState({ nivel: "municipio" });
    const { result } = renderHook(
      () =>
        useTerritoryDataDe(
          coord({
            nivel: "municipio",
            drillPath: enBurgos,
            expandidas: [BURGOS_M],
            modoLibre: true,
            selectionGroups: libre([{ nivel: "municipio", codigo: ABAJAS }, { nivel: "provincia", codigo: BURGOS_P }]),
          }),
        ),
      { wrapper },
    );
    await waitFor(() => expect(result.current.loading).toBe(false));
    await waitFor(() => expect(features(result)).toEqual([ABAJAS]));
    expect(codigos(result.current.items)).toEqual([ABAJAS]);
    // Con el modo libre la vista es homogénea: el municipio desplegado no se pide.
    expect(pedidas).not.toContain(`/api/geom?ambito=${encodeURIComponent(BURGOS_M)}&nivel=4`);
  });

  it("la vista de municipios: sus hijas pasan del tope y van por el bbox de la pantalla, sobre la vista entera", async () => {
    useAppStore.setState({ nivel: "municipio" });
    sembrarJerarquia(qc, {
      ...JERARQUIA,
      niveles: JERARQUIA.niveles.map((n) => (n.key === "seccion" ? { ...n, nUnidades: 36446 } : n)),
    });
    const { result } = renderHook(
      () => useTerritoryDataDe(coord({ nivel: "municipio", drillPath: enBurgos, viewportBbox: BBOX })),
      { wrapper },
    );
    await waitFor(() => expect(features(result)).toContain(SECCIONES[0].clave));
    // Burgos (municipio) se sustituye por sus secciones de la pantalla; Abajas se queda.
    expect(features(result)).toEqual([SECCIONES[0].clave, SECCIONES[1].clave, ABAJAS].sort());
    const s = result.current.geom!.features.find((f) => f.properties.clave === SECCIONES[0].clave)!;
    // Su cadena: el municipio de la vista del que cuelga (sin más antepasados).
    expect(leerAncestros(s.properties)).toEqual([{ nivel: "municipio", codigo: BURGOS_M }]);
    expect(pedidas).toContain(`/api/geom?ambito=${encodeURIComponent(ESP)}&nivel=4&bbox=${encodeURIComponent(bboxKey(BBOX))}`);
  });
});

describe("lo puro de C8", () => {
  const h = buildHierarchy(comoServida(JERARQUIA));

  it("un enlace por la clave de una sección: su nivel, por su profundidad en la rama de la raíz de la cartografía de la raíz", () => {
    // Con los niveles servidos del mundo, la profundidad de una sección (4) es también la de las
    // divisiones de nivel 4 de otro país: la desempata la cartografía (la de la raíz, la rama de la raíz).
    const conMundo = buildHierarchy(conDivisiones(JERARQUIA));
    const raiz = { ambito: { clave: ESP } as never, ubicaciones: [], cartografia: { id: "ign_es" } };
    const seccion = { clave: SECCIONES[0].clave, profundidad: 4, padre: BURGOS_M };
    expect(nivelDeUbicacion(conMundo, { ...seccion, cartografia: "ign_es" }, raiz)).toBe("seccion");
    // De otra cartografía, una división de otro país a la misma profundidad: el nivel servido de esa
    // profundidad, fuera de la rama de la raíz (fase 3, C12a).
    expect(nivelDeUbicacion(conMundo, { ...seccion, cartografia: "geoboundaries_cgaz" }, raiz)).toBe("4");
    expect(nivelDeUbicacion(conMundo, seccion, raiz)).toBeNull();
  });

  it("del nivel de la vista, se abre dentro de su padre y seleccionada; de otro, igual que antes", () => {
    const sec = { nivel: "seccion", codigo: SECCIONES[0].clave };
    // Su municipio no lo enumera la jerarquía: va por el token de su ubicación, que se resuelve después
    // con su provincia delante.
    expect(abrirEnSuPadre(h, [sec], BURGOS_M, "seccion")).toEqual({
      pasos: [{ nivel: "id", codigo: BURGOS_M.slice(3) }],
      seleccion: sec,
    });
    // Un municipio con su provincia delante (C7), a su propio nivel: en su provincia.
    const conProvincia = [{ nivel: "provincia", codigo: BURGOS_P }, { nivel: "municipio", codigo: BURGOS_M }];
    expect(abrirEnSuPadre(h, conProvincia, BURGOS_P, "municipio")).toEqual({
      pasos: [{ nivel: "provincia", codigo: BURGOS_P }],
      seleccion: { nivel: "municipio", codigo: BURGOS_M },
    });
    // Un municipio con la vista por secciones: el ámbito, sin selección.
    expect(abrirEnSuPadre(h, conProvincia, BURGOS_P, "seccion")).toEqual({ pasos: conProvincia, seleccion: null });
  });

  it("las mesas: el nivel de resultados de debajo que el mapa no pinta; su rótulo, por el código que se enseña", () => {
    const delMapa = (n: string) => !!h.level(n);
    expect(nivelSoloDatoBajo("seccion", delMapa)).toBe("mesa");
    expect(nivelSoloDatoBajo("municipio", delMapa)).toBeNull();
    expect(nivelSoloDatoBajo("circunscripcion", delMapa)).toBeNull();
    expect(nivelSoloDatoBajo("otro", delMapa)).toBeNull();
    expect(rotuloMesa("0905901001A", "0905901001")).toBe("A");
    // Con la clave de la sección (la de la selección) no se corta nada: el código entero.
    expect(rotuloMesa("0905901001A", SECCIONES[0].clave)).toBe("0905901001A");
  });

  it("la jerarquía sabe cuántas unidades tiene cada nivel bajo la raíz (con el tope, cómo se pide entero)", () => {
    // Los niveles de la raíz con su recuento, los de `/api/ubicaciones` (fase 3, C9b: la jerarquía sale de ahí).
    const r = respuestasDeJerarquia(JERARQUIA);
    const nUnidades: Record<string, number> = { "3": 8132, "4": 36446 };
    const con = buildHierarchy(
      jerarquiaDeUbicaciones({ ...r, raiz: { ...r.raiz, niveles: r.raiz.niveles.map((n) => ({ ...n, nUnidades: nUnidades[n.clave] ?? 0 })) } }),
    );
    expect(con.level("seccion")?.nUnidades).toBe(36446);
    expect(con.level("municipio")?.nUnidades).toBe(8132);
    expect(con.level("provincia")?.nUnidades).toBe(0);
  });
});

describe("la identidad de lo que se pinta al cambiar de dato (fase 3, C9d, ronda 1)", () => {
  // Otro indicador, el resultado electoral y vuelta, con la vista ya cargada: el mapa vuelve a subir la
  // colección entera cada vez que `geom` o `padresGeom` cambian de identidad, y la geometría no depende del dato.
  it("las secciones de un municipio (con él encima)", async () => {
    const drill = [{ nivel: "provincia", codigo: BURGOS_P }, { nivel: "municipio", codigo: BURGOS_M }];
    useAppStore.setState({ drillPath: drill, fronterasSuperiores: true });
    const r = await cambiosDeIdentidad(() => useTerritoryDataDe(coord({ drillPath: drill })), { wrapper, qc });
    expect(r.vista.geom?.features.length).toBeGreaterThan(0);
    expect(r.vista.padresGeom).not.toBeNull();
    expect({ geom: r.geom, padres: r.padres }).toEqual({ geom: 0, padres: 0 });
  }, 20_000);

  // Con algo desplegado (fase 3, C9g): las hijas las pide el cargador genérico, y lo que se pinta no cambia
  // de identidad aunque lo compuesto se rehaga con el dato (las hijas marcadas son siempre las mismas y la
  // colección se firma por sus features). En `main` (292c46d), 6 cambios de `geom` en cada uno de estos
  // tres (`IDENTIDAD_EN_MAIN`): la frontera lleva las filas dentro y marcaba las hijas de nuevo cada vez.
  it("los municipios de una provincia con uno desplegado en sus secciones", async () => {
    const drill = [{ nivel: "provincia", codigo: BURGOS_P }];
    useAppStore.setState({ nivel: "municipio", drillPath: drill, fronterasSuperiores: true });
    const r = await cambiosDeIdentidad(
      () => useTerritoryDataDe(coord({ nivel: "municipio", drillPath: drill, expandidas: [BURGOS_M] })),
      { wrapper, qc },
    );
    expect(r.vista.geom?.features.map((f) => f.properties.clave)).toContain(SECCIONES[0].clave);
    expect({ geom: r.geom, padres: r.padres }).toEqual({ geom: 0, padres: 0 });
    expect(IDENTIDAD_EN_MAIN.municipios.geom).toBeGreaterThan(r.geom);
  }, 20_000);

  it("las provincias de una comunidad con Burgos desplegada y su capital, a su vez, en sus secciones", async () => {
    const drill = [{ nivel: "ccaa", codigo: CYL }];
    useAppStore.setState({ nivel: "provincia", drillPath: drill, fronterasSuperiores: true });
    const r = await cambiosDeIdentidad(
      () =>
        useTerritoryDataDe(
          coord({ nivel: "provincia", drillPath: drill, expandidas: [BURGOS_P, `municipio:${BURGOS_M}`] }),
        ),
      { wrapper, qc },
    );
    expect(r.vista.geom?.features.map((f) => f.properties.clave)).toContain(SECCIONES[0].clave);
    expect({ geom: r.geom, padres: r.padres }).toEqual({ geom: 0, padres: 0 });
    expect(IDENTIDAD_EN_MAIN.provincias.geom).toBeGreaterThan(r.geom);
  }, 20_000);

  it("las provincias con Burgos desplegada y la capa del encuadre (sus secciones de la pantalla)", async () => {
    useAppStore.setState({ nivel: "provincia", drillPath: [], fronterasSuperiores: true });
    sembrarJerarquia(qc, {
      ...JERARQUIA,
      niveles: JERARQUIA.niveles.map((n) => (n.key === "seccion" ? { ...n, nUnidades: 36446 } : n)),
    });
    const r = await cambiosDeIdentidad(
      () => useTerritoryDataDe(coord({ nivel: "provincia", expandidas: [BURGOS_P], viewportBbox: BBOX })),
      { wrapper, qc },
    );
    expect(r.vista.geom?.features.map((f) => f.properties.clave)).toContain(SECCIONES[0].clave);
    expect({ geom: r.geom, padres: r.padres }).toEqual({ geom: 0, padres: 0 });
    expect(IDENTIDAD_EN_MAIN.encuadre.geom).toBeGreaterThan(r.geom);
  }, 20_000);
});

/** Los cambios de identidad con algo desplegado en `main` (292c46d), medidos con estos mismos tests. */
const IDENTIDAD_EN_MAIN = {
  municipios: { geom: 6, padres: 0 },
  provincias: { geom: 6, padres: 0 },
  encuadre: { geom: 6, padres: 0 },
};
