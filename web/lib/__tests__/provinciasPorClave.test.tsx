// Las provincias por su clave y bajo demanda en el punto único (`useTerritoryDataDe`, fase 3, C6a): su
// geometría por el cargador genérico (`/api/geom?ambito=<raíz>&nivel=2`) SOLO donde se dibujan (su
// vista, una comunidad desplegada, la capa de padres de los municipios) y no en el mapa mundial ni en
// la vista por comunidades; sus filas sin geometría (`/api/ubicaciones` del nivel), que desde la fase 3,
// C9b, son parte de la jerarquía (de ellas salen sus aristas: se piden siempre con ella, como antes iban
// en `/api/hierarchy`); su dato por entidad (`entidad=1`); la base electoral (resultados y baseline) por la
// clave de cada provincia (`entidad=1`), con su código INE para enseñarlo; y un municipio, que dice su
// provincia por su código, cuelga de ella por su clave. La red anota lo pedido y responde lo justo.

import { renderHook, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useAppStore } from "@/lib/store";
import type { RespuestaUbicaciones } from "@/lib/territorios/ubicaciones";
import { DATO_INICIAL } from "@/lib/core/datoActivo";
import { buildHierarchy } from "@/lib/core/hierarchy";
import { useTerritoryDataDe, type CoordenadaVista } from "@/lib/query/useTerritoryData";
import { cambiosDeIdentidad } from "./_identidad";
import { useDatoActivo } from "@/lib/query/useDatoActivo";
import { porSuClave } from "@/lib/query/territorio/porClave";
import { semillaDe } from "@/lib/core/coloreadoPolitico";
import { filasDeUbicaciones } from "@/lib/query/territorio/nivelServido";
import { esResultado } from "@/lib/dominios/electoral/tipos";
import { bloqueoEdicionDe } from "@/lib/dominios/edicion";
import { claveCampo } from "@/lib/core/relaciones";
import type { HierarchyData } from "@/lib/types";
import { sembrarUbicaciones } from "./_nivelesServidos";
import { CLAVE_COMUNIDAD, CLAVE_MUNICIPIO, CLAVE_PAIS, CLAVE_PROVINCIA, entidadDeProvincia } from "./_paisesPorClave";
import { comoServida, sembrarJerarquia, sembrarRaiz } from "./_jerarquia";
import { columnas } from "@/lib/__tests__/_columnas";
import { puenteResultados } from "@/lib/dominios/electoral/__tests__/_celdasDeResultados";

const { ESP } = CLAVE_PAIS;
const CYL = CLAVE_COMUNIDAD["07"];
const RIOJA = CLAVE_COMUNIDAD["17"];
const BURGOS = CLAVE_PROVINCIA["09"];
const LEON = CLAVE_PROVINCIA["24"];
const LA_RIOJA_P = CLAVE_PROVINCIA["26"];
const ELECCION = "generales-2023-07-23";

/**
 * `/api/hierarchy` desde C6a: comunidades y provincias por su clave, con su código INE aparte; desde C7,
 * los tres niveles bajo la raíz marcados como nombrados por su clave (`porEntidad`: los municipios no
 * tienen aristas que lo delaten).
 */
const JERARQUIA: HierarchyData = {
  niveles: [
    { key: "subregion", depth: -2, entityType: "subregion", labelSing: "Subregión", labelPlur: "Subregiones" },
    { key: "nacion", depth: -1, entityType: "nacion", labelSing: "País", labelPlur: "Países" },
    { key: "ccaa", depth: 0, entityType: "ca", labelSing: "Comunidad autónoma", labelPlur: "Comunidades autónomas", porEntidad: true },
    { key: "provincia", depth: 1, entityType: "provincia", labelSing: "Provincia", labelPlur: "Provincias", porEntidad: true },
    { key: "municipio", depth: 2, entityType: "municipio", labelSing: "Municipio", labelPlur: "Municipios", porEntidad: true },
  ],
  edges: [
    { hijoCodigo: CYL, hijoNivel: "ccaa", padreCodigo: ESP, padreNivel: "nacion" },
    { hijoCodigo: RIOJA, hijoNivel: "ccaa", padreCodigo: ESP, padreNivel: "nacion" },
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
const PROVINCIAS = [
  { ine: "09" as const, nombre: "Burgos", padre: CYL },
  { ine: "24" as const, nombre: "León", padre: CYL },
  { ine: "26" as const, nombre: "La Rioja", padre: RIOJA },
];

let x = 0;
const cuadrado = () => ({ type: "Polygon" as const, coordinates: [[[x, 0], [x + 1, 0], [x + 1, 1], [x, 1], [x++, 0]]] });
/** Una unidad como la sirve el camino general de `/api/geom` (la entidad y sus propiedades). */
const general = (clave: string, nombre: string, codigo: string, esquema: string, padre: string, profundidad: number) => ({
  type: "Feature",
  id: Number(clave.slice(3)),
  properties: { clave, nombre, codigo, esquema, padre, nHijos: 1, profundidad },
  geometry: cuadrado(),
});
const coleccion = (features: unknown[]) => ({ type: "FeatureCollection", features });
/** Lo que responde la red a cada ruta (el resto, un error: no se esperaba). */
function responder(u: URL): unknown {
  const p = u.searchParams;
  if (u.pathname === "/api/geom" && p.get("ambito") === ESP && p.get("nivel") === "1") {
    return coleccion([
      general(CYL, "Castilla y León", "07", "ine_ccaa", ESP, 1),
      general(RIOJA, "La Rioja", "17", "ine_ccaa", ESP, 1),
    ]);
  }
  if (u.pathname === "/api/geom" && p.get("ambito") === ESP && p.get("nivel") === "2") {
    return coleccion(PROVINCIAS.map((q) => general(CLAVE_PROVINCIA[q.ine], q.nombre, q.ine, "ine_provincia", q.padre, 2)));
  }
  if (u.pathname === "/api/ubicaciones" && p.get("ambito") === ESP && p.get("nivel") === "2") {
    return {
      ambito: { clave: ESP, nombre: "España" },
      niveles: [],
      // En otro orden que el de su código: las filas salen en el de su código.
      ubicaciones: [...PROVINCIAS].reverse().map((q) => ({
        clave: CLAVE_PROVINCIA[q.ine], nombre: q.nombre, codigo: q.ine, esquema: "ine_provincia", padre: q.padre, nHijos: 1, profundidad: 2,
      })),
    };
  }
  if (u.pathname === "/api/geom" && p.get("nivel") === "nacion") return coleccion([]);
  if (u.pathname === "/api/geom" && p.get("nivel") === "0") return coleccion([]);
  // Los municipios de Burgos por el camino general y su clave (fase 3, C7).
  if (u.pathname === "/api/geom" && p.get("nivel") === "3" && p.get("ambito") === BURGOS) {
    return coleccion([general(CLAVE_MUNICIPIO["09059"], "Burgos", "09059", "ine_municipio", BURGOS, 3)]);
  }
  if (u.pathname === "/api/indicadores" && !p.get("indicador")) return { indicadores: [], vocabulario: [] };
  if (u.pathname === "/api/indicadores") {
    // Por provincia, con la entidad de cada fila si se pide (`entidad=1`).
    if (p.get("nivel") !== "provincia") return { items: [], periodo: "2020" };
    const porEntidad = p.get("entidad") === "1";
    return {
      items: PROVINCIAS.map((q, i) => ({
        clave: q.ine, valor: 1000 * (i + 1), ...(porEntidad ? { entidad_id: entidadDeProvincia(q.ine) } : {}),
      })),
      periodo: "2020",
    };
  }
  // El resultado por provincias, por `/api/datos` (fase 5, P11: sin `/api/results` ni la baseline; la lista de
  // elecciones, del catálogo electoral), desde las filas de antes con su entidad.
  const puente = puenteResultados(u, (v) => {
    if (v.searchParams.get("nivel") !== "provincia") return { items: [] };
    const voto = (sigla: string, votos: number, escanos: number) => ({ sigla, color: "#000", votos, pct: 0, escanos });
    return {
      items: PROVINCIAS.map((q, i) => ({
        id: i + 1, clave: q.ine, nombre: q.nombre, escanos_circunscripcion: 4, entidad_id: entidadDeProvincia(q.ine),
        partidos: [voto("A", 300 + i, 3), voto("B", 100, 1)], ganador: voto("A", 300 + i, 3),
        participacion: { censo: 800, votantes: 420, validos: 400, blancos: 10, nulos: 10, pct: 0.525 },
      })),
    };
  });
  if (puente !== undefined) return puente;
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
    const cuerpo = responder(url);
    if (cuerpo === undefined) throw new Error(`sin red en el test: ${url.pathname}${url.search}`);
    return new Response(JSON.stringify(cuerpo), { status: 200 });
  }));
  qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  // Las filas de las provincias (sus aristas y su nombre) son parte de la jerarquía (C9b): las de la red.
  sembrarJerarquia(qc, JERARQUIA, {
    con: { segundo: responder(new URL(`/api/ubicaciones?ambito=${encodeURIComponent(ESP)}&nivel=2`, "http://x")) as RespuestaUbicaciones },
  });
  sembrarRaiz(qc, ESP, {
    ambito: { clave: ESP, nombre: "España" },
    niveles: [
      // Con el esquema del código de sus unidades, como lo sirve (fase 3, C12a).
      { clave: "1", etiqueta: "Comunidad autónoma", etiquetaPlural: "Comunidades autónomas", nUnidades: 2, conFrontera: true, nivelDato: "ccaa", esquema: "ine_ccaa" },
      { clave: "2", etiqueta: "Provincia", etiquetaPlural: "Provincias", nUnidades: 3, conFrontera: true, nivelDato: "provincia", esquema: "ine_provincia" },
    ],
    ubicaciones: [
      { clave: CYL, nombre: "Castilla y León", codigo: "07", esquema: "ine_ccaa", padre: ESP, nHijos: 2, profundidad: 1 },
      { clave: RIOJA, nombre: "La Rioja", codigo: "17", esquema: "ine_ccaa", padre: ESP, nHijos: 1, profundidad: 1 },
    ],
  });
  // Los niveles del mundo (el mapa mundial): ninguno aquí.
  sembrarUbicaciones(qc, null, { ambito: null, cartografia: null, niveles: [], ubicaciones: [] });
  useAppStore.setState({
    nivel: "provincia", drillPath: [], reasignaciones: [], virtuales: [], anioVigente: null, autocompletar: true,
    eleccionId: ELECCION, fronterasSuperiores: true, activeVersionId: "real", simVersions: [], vistaUrlPendiente: false,
    dato: { ...DATO_INICIAL, metrica: { kind: "indicador", codigo: "pib" }, dimensiones: null, periodo: "2020" },
  });
});

afterEach(() => {
  qc.clear();
  vi.unstubAllGlobals();
  useAppStore.setState({ dato: DATO_INICIAL });
});

const coord = (over: Partial<CoordenadaVista>): CoordenadaVista => ({
  eleccionId: ELECCION, nivel: "provincia", drillPath: [], expandidas: [], colapsadas: [],
  viewportBbox: null, modoLibre: false, fuenteFronteras: null, asOf: null, selectionGroups: [], autocompletar: true,
  fusiones: [], fusionesVisibles: true, vistaUrlPendiente: false, ...over,
});
const GEOM_PROVINCIAS = `/api/geom?ambito=${encodeURIComponent(ESP)}&nivel=2`;
const FILAS_PROVINCIAS = `/api/ubicaciones?ambito=${encodeURIComponent(ESP)}&nivel=2`;
const deProvincias = () => pedidas.filter((u) => u === GEOM_PROVINCIAS || u === FILAS_PROVINCIAS || u.includes("nivel=provincia"));
/** Las filas de las provincias, las de la jerarquía (C9b): en la caché con ella, sin pedirlas otra vez. */
const filasDeLaJerarquia = () => qc.getQueryData<RespuestaUbicaciones>(["ubicaciones", ESP, "nivel", 2, null]);
/** Espera a que la red se calme (todas las consultas del primer render han salido y vuelto). */
const trasCalma = async () => {
  await waitFor(() => expect(qc.isFetching()).toBe(0));
  await new Promise((r) => setTimeout(r, 20));
  await waitFor(() => expect(qc.isFetching()).toBe(0));
};

describe("las provincias por su clave y bajo demanda (fase 3, C6a)", () => {
  it("el mapa mundial no pide nada de las provincias (ni su geometría, ni sus filas aparte, ni su dato)", async () => {
    useAppStore.setState({ nivel: "pais", dato: DATO_INICIAL });
    renderHook(() => useTerritoryDataDe(coord({ nivel: "pais" })), { wrapper });
    await trasCalma();
    expect(deProvincias()).toEqual([]);
  });

  it("en el mapa mundial, un escenario que mueve una provincia pide sus filas (su nombre), no su geometría", async () => {
    useAppStore.setState({
      nivel: "pais", dato: DATO_INICIAL,
      reasignaciones: [{ id: "r-burgos", hijo: { nivel: "provincia", codigo: BURGOS }, padre: { nivel: "ccaa", codigo: RIOJA } }],
    });
    const { result } = renderHook(() => useTerritoryDataDe(coord({ nivel: "pais" })), { wrapper });
    await trasCalma();
    // Sus filas, las de la jerarquía (C9b): ya en la caché.
    expect(filasDeLaJerarquia()?.ubicaciones.length).toBe(3);
    expect(pedidas).not.toContain(GEOM_PROVINCIAS);
    await waitFor(() => expect(result.current.filasNivel("provincia", { real: true }).find((it) => it.clave === BURGOS)?.nombre).toBe("Burgos"));
  });

  it("en el mapa mundial, un grupo de comunidades (se compone de sus provincias) pide sus filas", async () => {
    useAppStore.setState({ nivel: "pais", dato: DATO_INICIAL });
    const grupos = [{ id: "g1", label: "Grupo 1", color: "#1f77b4", miembros: [{ nivel: "ccaa", codigo: CYL }] }];
    const { result } = renderHook(() => useTerritoryDataDe(coord({ nivel: "pais", selectionGroups: grupos })), { wrapper });
    await trasCalma();
    expect(filasDeLaJerarquia()?.ubicaciones.length).toBe(3);
    expect(pedidas).not.toContain(GEOM_PROVINCIAS);
    await waitFor(() => expect(result.current.filasNivel("provincia", { real: true }).map((it) => it.clave)).toContain(BURGOS));
  });

  it("la vista por comunidades no pide su geometría: solo sus filas, para lo que compone de ellas", async () => {
    useAppStore.setState({ nivel: "ccaa" });
    const { result } = renderHook(() => useTerritoryDataDe(coord({ nivel: "ccaa" })), { wrapper });
    await waitFor(() => expect(result.current.loading).toBe(false));
    await trasCalma();
    expect(pedidas).not.toContain(GEOM_PROVINCIAS);
    expect(filasDeLaJerarquia()?.ubicaciones.length).toBe(3);
    // Sus filas, por su clave, en el orden de su código y con su código INE para enseñarlo.
    expect(result.current.filasNivel("provincia", { real: true }).map((it) => [it.clave, it.nombre, it.codigoMostrar?.codigo])).toEqual([
      [BURGOS, "Burgos", "09"],
      [LEON, "León", "24"],
      [LA_RIOJA_P, "La Rioja", "26"],
    ]);
    // Y el mapa político colorea cada comunidad como cuando se nombraba `CA:<INE>` (C5a la cambió).
    expect(result.current.geom?.features.map((f) => semillaDe(f.properties, f.properties.clave))).toEqual(["CA:07", "CA:17"]);
  });

  it("desplegar una comunidad sí la pide (sus provincias, de las de la raíz)", async () => {
    useAppStore.setState({ nivel: "ccaa" });
    const { result } = renderHook(() => useTerritoryDataDe(coord({ nivel: "ccaa", expandidas: [CYL] })), { wrapper });
    await waitFor(() => expect(result.current.geom?.features.map((f) => f.properties.clave)).toContain(BURGOS));
    expect(pedidas).toContain(GEOM_PROVINCIAS);
    expect(result.current.geom?.features.map((f) => f.properties.clave).sort()).toEqual([BURGOS, LEON, RIOJA].sort());
  });

  it("su vista: su geometría por el cargador, por su clave; su dato por entidad (entidad=1), casado por su clave", async () => {
    const { result } = renderHook(
      () => {
        const td = useTerritoryDataDe(coord({}));
        const { enriquecer } = useDatoActivo();
        return { td, items: enriquecer(td.items) };
      },
      { wrapper },
    );
    await waitFor(() => expect(columnas(result.current.items.find((it) => it.clave === LEON))?.indicadores?.pib).toBe(2000));
    expect(pedidas).toContain(GEOM_PROVINCIAS);
    const delDato = pedidas.filter((u) => u.startsWith("/api/indicadores?") && u.includes("nivel=provincia"));
    expect(delDato.length).toBeGreaterThan(0);
    for (const u of delDato) expect(u).toMatch(/[?&]entidad=1(&|$)/);
    expect(result.current.td.geom?.features.map((f) => f.properties.clave)).toEqual([BURGOS, LEON, LA_RIOJA_P]);
    // El mapa político las colorea como cuando se nombraban por su código: es su semilla.
    expect(result.current.td.geom?.features.map((f) => semillaDe(f.properties, f.properties.clave))).toEqual(["09", "24", "26"]);
    // Ni rastro del código de antes como clave.
    expect(result.current.items.map((it) => it.clave)).toEqual([BURGOS, LEON, LA_RIOJA_P]);
    expect(columnas(result.current.items.find((it) => it.clave === BURGOS))?.indicadores?.pib).toBe(1000);
  });

  it("la base electoral, por la clave de cada provincia (por `/api/datos`, cada fila con su entidad)", async () => {
    useAppStore.setState({ dato: { ...DATO_INICIAL, metrica: { kind: "resultado" } } });
    const { result } = renderHook(() => useTerritoryDataDe(coord({})), { wrapper });
    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(pedidas.filter((u) => u.startsWith("/api/datos") && u.includes("nivel=provincia"))).toHaveLength(1);
    const burgos = result.current.items.find((it) => it.clave === BURGOS)!;
    expect(esResultado(burgos)).toBe(true);
    expect(burgos.codigoMostrar).toEqual({ esquema: "ine_provincia", codigo: "09" });
    // Mirando una elección no hacen falta sus filas sin geometría: son las del resultado.
    expect(pedidas).not.toContain(FILAS_PROVINCIAS);
    // Una provincia por su clave es una circunscripción: sus cifras electorales se editan (su
    // comunidad por su clave, no: es la suma de las suyas).
    const censo = claveCampo({ kind: "censo" })!;
    expect(bloqueoEdicionDe(BURGOS, censo)).toBeNull();
    expect(bloqueoEdicionDe(CYL, censo)).toBe("dominios.electoral.edicionAgregado");
  });

  it("los municipios de una provincia, por el camino general y su clave (fase 3, C7); su capa de padres es ella", async () => {
    useAppStore.setState({ nivel: "municipio" });
    const { result } = renderHook(
      () => useTerritoryDataDe(coord({ nivel: "municipio", drillPath: [{ nivel: "provincia", codigo: BURGOS }] })),
      { wrapper },
    );
    await waitFor(() => expect(result.current.padresGeom?.features.map((f) => f.properties.clave)).toEqual([BURGOS]));
    expect(pedidas).toContain(`/api/geom?ambito=${encodeURIComponent(BURGOS)}&nivel=3`);
    expect(pedidas.some((u) => u.includes("nivel=municipio") && u.startsWith("/api/geom"))).toBe(false);
    // Un municipio ya no cuelga de su provincia por el prefijo de su código: sin su padre servido, la
    // jerarquía no lo sabe (lo dice cada feature, `padre`).
    const h = buildHierarchy(comoServida(JERARQUIA));
    expect(h.parentOf("09059", "municipio")).toBeNull();
  });

  it("sin la capa de fronteras superiores, los municipios no piden las provincias", async () => {
    useAppStore.setState({ nivel: "municipio", fronterasSuperiores: false });
    const { result } = renderHook(
      () => useTerritoryDataDe(coord({ nivel: "municipio", drillPath: [{ nivel: "provincia", codigo: BURGOS }] })),
      { wrapper },
    );
    await waitFor(() => expect(result.current.loading).toBe(false));
    await trasCalma();
    expect(pedidas).not.toContain(GEOM_PROVINCIAS);
    expect(result.current.padresGeom).toBeNull();
  });
});

describe("las filas por su clave (fase 3, C6a)", () => {
  it("`porSuClave`: la clave de su entidad y su código para mostrar con el esquema servido; sin entidad, igual", () => {
    const filas = [
      { id: 1, clave: "09", nombre: "Burgos", entidad_id: 283101 },
      { id: 2, clave: "99", nombre: "Sin entidad" },
    ];
    expect(porSuClave(filas, "ine_provincia")).toEqual([
      { id: 1, clave: "id:283101", nombre: "Burgos", entidad_id: 283101, codigoMostrar: { esquema: "ine_provincia", codigo: "09" } },
      { id: 2, clave: "99", nombre: "Sin entidad" },
    ]);
    // Sin esquema servido no se deduce de la forma del código (fase 3, C12a, NIV-35): sin código.
    expect(porSuClave(filas)[0]).not.toHaveProperty("codigoMostrar");
    // Ya por su clave, o sin ninguna con entidad: la MISMA lista.
    const yaPorClave = porSuClave(filas, "ine_provincia");
    expect(porSuClave(yaPorClave, "ine_provincia")).toBe(yaPorClave);
    const sin = [filas[1]];
    expect(porSuClave(sin, "ine_provincia")).toBe(sin);
  });

  it("`filasDeUbicaciones`: en el orden de su código, con su código para mostrar", () => {
    const filas = filasDeUbicaciones([
      { clave: "id:2", nombre: "B", codigo: "26", esquema: "ine_provincia", padre: null, nHijos: 0, profundidad: 2 },
      { clave: "id:1", nombre: "A", codigo: "09", esquema: "ine_provincia", padre: null, nHijos: 0, profundidad: 2 },
      { clave: "id:3", nombre: "C", codigo: null, esquema: null, padre: null, nHijos: 0, profundidad: 2 },
    ]);
    expect(filas.map((f) => [f.clave, f.codigoMostrar?.codigo ?? null])).toEqual([
      ["id:3", null],
      ["id:1", "09"],
      ["id:2", "26"],
    ]);
    expect(filasDeUbicaciones(undefined)).toEqual([]);
  });
});

describe("la identidad de lo que se pinta al cambiar de dato (fase 3, C9d, ronda 1)", () => {
  // Otro indicador, el resultado electoral y vuelta, con la vista ya cargada: el mapa vuelve a subir la
  // colección entera cada vez que `geom` o `padresGeom` cambian de identidad, y la geometría no depende del dato.
  it("las provincias dentro de una comunidad (con ella encima)", async () => {
    const drillPath = [{ nivel: "ccaa", codigo: CYL }];
    useAppStore.setState({ nivel: "provincia", drillPath, fronterasSuperiores: true });
    const r = await cambiosDeIdentidad(() => useTerritoryDataDe(coord({ nivel: "provincia", drillPath })), { wrapper, qc });
    expect(r.vista.geom?.features.length).toBeGreaterThan(0);
    expect(r.vista.padresGeom).not.toBeNull();
    expect({ geom: r.geom, padres: r.padres }).toEqual({ geom: 0, padres: 0 });
  }, 20_000);

  it("los municipios de una provincia (con ella encima)", async () => {
    const drillPath = [{ nivel: "provincia", codigo: BURGOS }];
    useAppStore.setState({ nivel: "municipio", drillPath, fronterasSuperiores: true });
    const r = await cambiosDeIdentidad(() => useTerritoryDataDe(coord({ nivel: "municipio", drillPath })), { wrapper, qc });
    expect(r.vista.geom?.features.length).toBeGreaterThan(0);
    expect(r.vista.padresGeom).not.toBeNull();
    expect({ geom: r.geom, padres: r.padres }).toEqual({ geom: 0, padres: 0 });
  }, 20_000);
});
