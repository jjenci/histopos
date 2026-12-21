// Los niveles SERVIDOS (generalización, fase 3, C2b y C9b): un segundo país no toca la app. Un país
// SINTÉTICO («Arcadia», `id:9000`, `ARC` para mostrarlo) con tres niveles que nadie ha escrito en el código —«Marca»,
// «Comarca», «Aldea», cada uno con su nivel del dato— llega solo por `/api/ubicaciones` (doblada)
// y la aplicación los rotula, baja por ellos, los ofrece en «Ver por», pide su geometría por el
// camino general y casa su dato por la entidad de cada unidad, con el mismo código que las
// divisiones de Francia. Desde C9b la jerarquía entera sale de `/api/ubicaciones` (sin
// `/api/hierarchy`): aquí la red doblada sirve también el mundo y España (las respuestas grabadas), y
// Arcadia puede ser además un ámbito con cartografía PROPIA, la raíz, por el mismo camino que España.
// Lo único que el test escribe es la respuesta del servidor.

import { act, renderHook, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useAppStore } from "@/lib/store";
import { DATO_INICIAL } from "@/lib/core/datoActivo";
import { nivelesPorDebajo } from "@/lib/core/hierarchy";
import { accionesMenuUbicacion, etiquetaNivelDeFeature } from "@/lib/core/menuUbicacion";
import { rangoBorde } from "@/lib/core/estiloFrontera";
import { useHierarchy } from "@/lib/query/useHierarchy";
import { agruparRespuestas, nivelDelDato, urlDe } from "@/lib/query/useIndicadorData";
import { useTerritoryDataDe, type CoordenadaVista } from "@/lib/query/useTerritoryData";
import { adaptarColeccion, tokenDeAmbito, urlGeomNivel, urlUbicaciones, type ColeccionGeneral } from "@/lib/query/territorio/nivelServido";
import { nivelServido, respuestaUbicaciones } from "./_nivelesServidos";
import { CLAVE_PAIS } from "./_paisesPorClave";
import { UBICACIONES_GRABADAS, sembrarJerarquia } from "./_jerarquia";

/** Lo que `/api/ubicaciones?ambito=id:9000` sirve (el país por su clave, fase 3, C3): tres niveles con nombre y su nivel del dato. */
const ARCADIA = respuestaUbicaciones(
  [
    nivelServido(1, { etiqueta: "Marca", etiquetaPlural: "Marcas", nUnidades: 2, nivelDato: "arc_marca" }),
    nivelServido(2, { etiqueta: "Comarca", etiquetaPlural: "Comarcas", nUnidades: 5, nivelDato: "arc_comarca" }),
    nivelServido(3, { etiqueta: "Aldea", etiquetaPlural: "Aldeas", nUnidades: 40, nivelDato: "arc_aldea" }),
  ],
  { clave: "id:9000", nombre: "Arcadia", codigo: "ARC" },
);

/** Las comarcas de la marca `id:9001`, como las sirve el camino general de `/api/geom`. */
const COMARCAS = {
  type: "FeatureCollection",
  cartografia: { id: "cgaz", conFecha: false },
  nivel: "2",
  tolerancia: 0.005,
  features: [9101, 9102].map((id, i) => ({
    type: "Feature",
    id,
    properties: { clave: `id:${id}`, nombre: `Comarca ${i + 1}`, codigo: String(id), esquema: "arc", padre: "id:9001", nHijos: 8, profundidad: 2 },
    geometry: { type: "Polygon", coordinates: [[[i, 0], [i + 1, 0], [i + 1, 1], [i, 1], [i, 0]]] },
  })),
};

/**
 * El mundo y España de las respuestas grabadas, por la red doblada (`null` si no es una de ellas): la
 * jerarquía sale de aquí, como en la aplicación.
 */
function delMundoGrabado(u: URL): unknown {
  if (u.pathname !== "/api/ubicaciones" || u.searchParams.has("lang") || u.searchParams.has("cartografia")) return null;
  const ambito = u.searchParams.get("ambito");
  const nivel = u.searchParams.get("nivel");
  if (!ambito && nivel === "0") return UBICACIONES_GRABADAS.mundo;
  if (!ambito && nivel === "-1") return UBICACIONES_GRABADAS.encima;
  if (ambito === CLAVE_PAIS.ESP && !nivel) return UBICACIONES_GRABADAS.raiz;
  if (ambito === CLAVE_PAIS.ESP && nivel === "2") return UBICACIONES_GRABADAS.segundo;
  return null;
}

let qc: QueryClient;
let pedidas: string[];
const wrapper = ({ children }: { children: ReactNode }) => <QueryClientProvider client={qc}>{children}</QueryClientProvider>;

beforeEach(() => {
  pedidas = [];
  vi.stubGlobal("fetch", vi.fn(async (url: string) => {
    const u = new URL(url, "http://x");
    pedidas.push(decodeURIComponent(`${u.pathname}${u.search}`));
    const ambito = u.searchParams.get("ambito");
    const grabada = delMundoGrabado(u);
    if (grabada) return new Response(JSON.stringify(grabada));
    if (u.pathname === "/api/ubicaciones" && (ambito === "id:9000" || ambito === "id:9001")) {
      return new Response(JSON.stringify(ambito === "id:9000" ? ARCADIA : { ...ARCADIA, ambito: { clave: "id:9001", nombre: "Marca del Norte" } }));
    }
    if (u.pathname === "/api/geom" && ambito === "id:9001" && u.searchParams.get("nivel") === "2") {
      return new Response(JSON.stringify(COMARCAS));
    }
    return new Response("{}", { status: 404 });
  }));
  // Nada sembrado: la jerarquía entera llega por la red doblada.
  qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  useAppStore.setState({
    reasignaciones: [], virtuales: [], anioVigente: null, dato: DATO_INICIAL, fuenteFronteras: null,
    nivel: "1", drillPath: [{ nivel: "pais", codigo: "id:9000" }],
  });
});

afterEach(() => {
  qc.clear();
  vi.unstubAllGlobals();
});

async function jerarquia() {
  const r = renderHook(() => useHierarchy(), { wrapper });
  await waitFor(() => expect(r.result.current.hierarchy.level("3")).not.toBeNull());
  return r;
}

describe("un país sintético de tres niveles, solo por /api/ubicaciones", () => {
  it("la jerarquía cuelga sus tres niveles del país, con sus rótulos y su nivel del dato", async () => {
    const { result } = await jerarquia();
    const h = result.current.hierarchy;
    expect(pedidas).toContain("/api/ubicaciones?ambito=id:9000");
    // La jerarquía, solo de `/api/ubicaciones`: ni `/api/hierarchy` ni nada más.
    expect(pedidas.filter((p) => !p.startsWith("/api/ubicaciones"))).toEqual([]);
    expect(pedidas).toEqual(expect.arrayContaining(["/api/ubicaciones?nivel=0&campos=padre&propios=2", "/api/ubicaciones?nivel=-1"]));
    expect(["1", "2", "3"].map((k) => [h.level(k)?.labelSing, h.level(k)?.labelPlur, h.level(k)?.nivelDato])).toEqual([
      ["Marca", "Marcas", "arc_marca"],
      ["Comarca", "Comarcas", "arc_comarca"],
      ["Aldea", "Aldeas", "arc_aldea"],
    ]);
    // Las claves del enlace se confirman contra ellas.
    expect([...(result.current.clavesNivel ?? [])]).toEqual(expect.arrayContaining(["1", "2", "3"]));
  });

  it("drill: del país a sus marcas, de una marca a sus comarcas, y de ahí a las aldeas; España sigue por la suya", async () => {
    const h = (await jerarquia()).result.current.hierarchy;
    expect(h.childLevel("pais", "id:9000")).toBe("1");
    expect(h.childLevel("1", "id:9001")).toBe("2");
    expect(h.childLevel("2")).toBe("3");
    expect(h.childLevel("3")).toBeNull();
    // España, por su clave de país (la clave de la raíz grabada, C3), baja por la suya.
    expect(h.childLevel("pais", CLAVE_PAIS.ESP)).toBe("ccaa");
    expect(h.parentLevel("1")).toBe("pais");
  });

  it("«Ver por»: desde el país, sus tres niveles; desde una marca, los dos de debajo", async () => {
    const h = (await jerarquia()).result.current.hierarchy;
    const ver = (camino: { nivel: string; codigo: string }[]) => nivelesPorDebajo(h, camino).map((n) => h.level(n)?.labelPlur);
    expect(ver([{ nivel: "pais", codigo: "id:9000" }])).toEqual(["Marcas", "Comarcas", "Aldeas"]);
    expect(ver([{ nivel: "pais", codigo: "id:9000" }, { nivel: "1", codigo: "id:9001" }])).toEqual(["Comarcas", "Aldeas"]);
  });

  it("rótulos de una unidad: su nivel por la profundidad que trae, el menú con el nombre de sus hijas y el grosor", async () => {
    const h = (await jerarquia()).result.current.hierarchy;
    const props = { profundidad: 2, padre: "id:9001", n_hijos: 8 };
    expect(etiquetaNivelDeFeature("id:9101", props, "2", h)).toBe("Comarca");
    const menu = accionesMenuUbicacion({
      codigo: "id:9101", props, nivel: "2", hierarchy: h, gestoDetallePosible: true, expandidas: [],
      enGrupoActivo: false, topeGruposAlcanzado: false,
    });
    expect(menu.find((a) => a.id === "inferiores")).toMatchObject({ etiqueta: "Ver sus aldeas", deshabilitada: false });
    expect(rangoBorde("id:9101", props, "2", h)).toBe(2);
  });

  it("la vista por comarcas de una marca: geometría del camino general, filas por entidad y el ámbito nombrado", async () => {
    act(() => useAppStore.setState({ nivel: "2", drillPath: [{ nivel: "pais", codigo: "id:9000" }, { nivel: "1", codigo: "id:9001" }] }));
    const coord: CoordenadaVista = {
      eleccionId: "e-test", nivel: "2", drillPath: [{ nivel: "pais", codigo: "id:9000" }, { nivel: "1", codigo: "id:9001" }],
      expandidas: [], colapsadas: [], viewportBbox: null, modoLibre: false, fuenteFronteras: null, asOf: null,
      selectionGroups: [], autocompletar: true, fusiones: [], fusionesVisibles: true, vistaUrlPendiente: false,
    };
    const { result } = renderHook(() => useTerritoryDataDe(coord), { wrapper });
    // Toda la jerarquía viaja por la red doblada (C9b): con la máquina cargada tarda más de un segundo.
    await waitFor(() => expect(result.current.items.map((it) => [it.clave, it.nombre])).toEqual([
      ["id:9101", "Comarca 1"],
      ["id:9102", "Comarca 2"],
    ]), { timeout: 5000 });
    await waitFor(() => expect(result.current.ambitoDivision).toEqual({ codigo: "id:9001", nombre: "Marca del Norte" }));
    expect(pedidas).toContain("/api/geom?ambito=id:9001&nivel=2");
    expect(result.current.geom?.features[0].properties).toMatchObject({ padre: "id:9001", profundidad: 2, n_hijos: 8 });
  });

  it("su dato se pide por su nivel del dato con la entidad de cada fila, y casa por la clave", async () => {
    const h = (await jerarquia()).result.current.hierarchy;
    const d = nivelDelDato("2", h);
    expect(d).toEqual({ nivel: "arc_comarca", porEntidad: true });
    expect(urlDe({ codigo: "poblacion" }, d.nivel!, false, d.porEntidad)).toBe("/api/indicadores?indicador=poblacion&nivel=arc_comarca&entidad=1");
    const { byCodigo } = agruparRespuestas([{ codigo: "poblacion" }], [{ items: [{ clave: "ARC-01", entidad_id: 9101, valor: 7 }] } as never]);
    expect(byCodigo.get("poblacion")?.get("id:9101")).toBe(7);
  });
});

describe("mientras llegan los niveles servidos no se sabe qué niveles hay (`clavesNivel`)", () => {
  it("null hasta que llegan los del país, y otra vez null mientras se ven los de otro país", async () => {
    // `/api/ubicaciones` se contesta a mano: así se ve el estado mientras viaja.
    const pendientes = new Map<string, (r: Response) => void>();
    vi.stubGlobal("fetch", vi.fn((url: string) => {
      const ambito = new URL(url, "http://x").searchParams.get("ambito") ?? "mundo";
      return new Promise<Response>((resolver) => pendientes.set(ambito, resolver));
    }));
    // La jerarquía de siempre ya está (sembrada: aquí solo viaja lo de Arcadia).
    sembrarJerarquia(qc);
    const { result } = renderHook(() => useHierarchy(), { wrapper });
    // La jerarquía de siempre ya está, pero los niveles de Arcadia no: «3» no se puede confirmar
    // ni descartar todavía (un enlace con `n=3` espera).
    await waitFor(() => expect(pendientes.has("id:9000")).toBe(true));
    expect(result.current.clavesNivel).toBeNull();
    act(() => pendientes.get("id:9000")!(new Response(JSON.stringify(ARCADIA))));
    await waitFor(() => expect(result.current.clavesNivel?.has("3")).toBe(true));
    // Otro país: con los de Arcadia aún a la vista (`keepPreviousData`), tampoco se sabe.
    act(() => useAppStore.setState({ drillPath: [{ nivel: "pais", codigo: "BEO" }] }));
    await waitFor(() => expect(pendientes.has("pais:BEO")).toBe(true));
    expect(result.current.clavesNivel).toBeNull();
    const BEOCIA = respuestaUbicaciones([nivelServido(1)], { clave: "id:9500", nombre: "Beocia", codigo: "BEO" });
    act(() => pendientes.get("pais:BEO")!(new Response(JSON.stringify(BEOCIA))));
    await waitFor(() => expect(result.current.clavesNivel).not.toBeNull());
    expect(result.current.clavesNivel!.has("1")).toBe(true);
    expect(result.current.clavesNivel!.has("3")).toBe(false);
  });
});

describe("del mapa mundial a un país: mientras llegan los suyos, los niveles del mundo", () => {
  it("se siguen viendo los del mundo (los de su respuesta con los países), sin claves que confirmar", async () => {
    sembrarJerarquia(qc);
    let soltar: () => void = () => {};
    vi.stubGlobal("fetch", vi.fn((url: string) => {
      const u = new URL(url, "http://x");
      if (u.pathname === "/api/ubicaciones" && u.searchParams.get("ambito") === "id:9000") {
        return new Promise<Response>((r) => (soltar = () => r(new Response(JSON.stringify(ARCADIA)))));
      }
      return Promise.reject(new Error("sin red en el test"));
    }));
    act(() => useAppStore.setState({ nivel: "pais", drillPath: [] }));
    const { result, rerender } = renderHook(() => useHierarchy(), { wrapper });
    // En el mundo: sus niveles servidos, los de la respuesta del mundo con sus países.
    await waitFor(() => expect(result.current.clavesNivel?.has("5")).toBe(true));
    act(() => useAppStore.setState({ nivel: "1", drillPath: [{ nivel: "pais", codigo: "id:9000" }] }));
    await waitFor(() => expect(vi.mocked(fetch)).toHaveBeenCalled());
    // Viajan los de Arcadia: se ven los del mundo, y no se confirma ningún nivel. También tras otros
    // renders mientras viajan (la vista se repinta por muchas cosas a la vez).
    expect(result.current.hierarchy.level("1")?.nivelDato).toBe("adm1");
    expect(result.current.clavesNivel).toBeNull();
    rerender();
    rerender();
    expect(result.current.hierarchy.level("1")?.nivelDato).toBe("adm1");
    expect(result.current.clavesNivel).toBeNull();
    act(() => soltar());
    await waitFor(() => expect(result.current.hierarchy.level("1")?.labelSing).toBe("Marca"));
    expect(result.current.clavesNivel?.has("3")).toBe(true);
    expect(result.current.clavesNivel?.has("5")).toBe(false);
  });
});

describe("un enlace dentro de una unidad, con los niveles aún viajando", () => {
  it("no pide el nivel entero del país (el ámbito aún no se sabe): espera y pide el de la unidad", async () => {
    // `/api/ubicaciones` de Arcadia se contesta a mano; la geometría, al momento; la jerarquía de
    // siempre, sembrada.
    sembrarJerarquia(qc);
    let soltar: (() => void) | null = null;
    vi.stubGlobal("fetch", vi.fn((url: string) => {
      const u = new URL(url, "http://x");
      pedidas.push(decodeURIComponent(`${u.pathname}${u.search}`));
      const ambito = u.searchParams.get("ambito");
      if (u.pathname === "/api/ubicaciones" && ambito === "id:9000") {
        return new Promise<Response>((r) => { soltar = () => r(new Response(JSON.stringify(ARCADIA))); });
      }
      if (u.pathname === "/api/ubicaciones" && ambito === "id:9001") {
        return Promise.resolve(new Response(JSON.stringify({ ...ARCADIA, ambito: { clave: "id:9001", nombre: "Marca del Norte" } })));
      }
      if (u.pathname === "/api/geom" && ambito === "id:9001") return Promise.resolve(new Response(JSON.stringify(COMARCAS)));
      return Promise.resolve(new Response("{}", { status: 404 }));
    }));
    const drillPath = [{ nivel: "pais", codigo: "id:9000" }, { nivel: "1", codigo: "id:9001" }];
    act(() => useAppStore.setState({ nivel: "2", drillPath }));
    const coord: CoordenadaVista = {
      eleccionId: "e-test", nivel: "2", drillPath, expandidas: [], colapsadas: [], viewportBbox: null, modoLibre: false,
      fuenteFronteras: null, asOf: null, selectionGroups: [], autocompletar: true, fusiones: [], fusionesVisibles: true,
      vistaUrlPendiente: false,
    };
    const { result } = renderHook(() => useTerritoryDataDe(coord), { wrapper });
    await waitFor(() => expect(soltar).not.toBeNull());
    await new Promise((r) => setTimeout(r, 20));
    expect(result.current.loading).toBe(true);
    const delNivel = () => pedidas.filter((p) => p.startsWith("/api/geom?ambito="));
    expect(delNivel()).toEqual([]);
    act(() => soltar!());
    await waitFor(() => expect(result.current.items.map((it) => it.clave)).toEqual(["id:9101", "id:9102"]));
    expect(delNivel()).toEqual(["/api/geom?ambito=id:9001&nivel=2"]);
  });
});

describe("Arcadia como ámbito con cartografía propia: la raíz, por el mismo camino que España (C9b)", () => {
  /** El mundo de Arcadia: un país bajo una región, y Arcadia con cartografía propia. */
  const MUNDO = {
    ambito: null,
    cartografia: { id: "cgaz", conFecha: false },
    ambitosPropios: [{ clave: "id:9000", cartografia: "arc" }],
    niveles: [
      { clave: "-1", etiqueta: "Región", etiquetaPlural: "Regiones", nUnidades: 1, conFrontera: true, nivelDato: null },
      { clave: "0", etiqueta: "País", etiquetaPlural: "Países", nUnidades: 2, conFrontera: true, nivelDato: "pais" },
    ],
    ubicaciones: [
      { clave: "id:9000", nombre: "Arcadia", codigo: "ARC", esquema: "iso", padre: "id:8000", nHijos: 2, profundidad: 0 },
      { clave: "id:9500", nombre: "Beocia", codigo: "BEO", esquema: "iso", padre: "id:8000", nHijos: 0, profundidad: 0 },
    ],
  };
  const ENCIMA = { ...MUNDO, ambitosPropios: undefined, niveles: [], ubicaciones: [{ clave: "id:8000", nombre: "Hélade", codigo: "800", esquema: "m49", padre: null, nHijos: 2, profundidad: -1 }] };
  const marca = (id: number, nombre: string, codigo: string) =>
    ({ clave: `id:${id}`, nombre, codigo, esquema: "arc", padre: "id:9000", nHijos: 1, profundidad: 1 });
  const comarca = (id: number, padre: number, codigo: string) =>
    ({ clave: `id:${id}`, nombre: `Comarca ${codigo}`, codigo, esquema: "arc", padre: `id:${padre}`, nHijos: 4, profundidad: 2 });
  const RAIZ = { ...ARCADIA, ubicaciones: [marca(9002, "Marca del Sur", "02"), marca(9001, "Marca del Norte", "01")] };
  const SEGUNDO = { ...ARCADIA, ubicaciones: [comarca(9102, 9001, "0102"), comarca(9101, 9001, "0101"), comarca(9201, 9002, "0201")] };

  beforeEach(() => {
    vi.stubGlobal("fetch", vi.fn(async (url: string) => {
      const u = new URL(url, "http://x");
      pedidas.push(decodeURIComponent(`${u.pathname}${u.search}`));
      const ambito = u.searchParams.get("ambito");
      const nivel = u.searchParams.get("nivel");
      const cuerpo =
        u.pathname !== "/api/ubicaciones" ? null
          : !ambito && nivel === "0" ? MUNDO
            : !ambito && nivel === "-1" ? ENCIMA
              : ambito === "id:9000" && !nivel ? RAIZ
                : ambito === "id:9000" && nivel === "2" ? SEGUNDO
                  : null;
      return cuerpo ? new Response(JSON.stringify(cuerpo)) : new Response("{}", { status: 404 });
    }));
    useAppStore.setState({ nivel: "pais", drillPath: [] });
  });

  async function raiz() {
    const r = renderHook(() => useHierarchy(), { wrapper });
    await waitFor(() => expect(r.result.current.hierarchy.raiz).not.toBeNull());
    return r.result.current;
  }

  it("la raíz es Arcadia, con su nombre y su código de país; su escalera, por su nivel del dato y con sus rótulos", async () => {
    const { hierarchy: h, ubicacionesRaiz } = await raiz();
    expect(h.raiz).toMatchObject({ codigo: "id:9000", nombre: "Arcadia", nivel: "pais", codigoPais: "ARC" });
    expect(h.levels.map((l) => [l.key, l.labelPlur, l.profundidad])).toEqual([
      ["subregion", "Regiones", -1],
      ["pais", "Países", 0],
      ["arc_marca", "Marcas", 1],
      ["arc_comarca", "Comarcas", 2],
      ["arc_aldea", "Aldeas", 3],
    ]);
    expect(ubicacionesRaiz?.map((u) => u.nombre)).toEqual(["Marca del Sur", "Marca del Norte"]);
    expect(pedidas.filter((p) => !p.startsWith("/api/ubicaciones"))).toEqual([]);
  });

  it("drill y aristas: Arcadia baja a sus marcas y cada marca a sus comarcas (en el orden de su código); Beocia, a ninguna", async () => {
    const { hierarchy: h } = await raiz();
    expect(h.childLevel("pais", "id:9000")).toBe("arc_marca");
    expect(h.childLevel("pais", "id:9500")).toBeNull();
    expect(h.childLevel("arc_marca")).toBe("arc_comarca");
    expect(h.unidadesDe("arc_marca")).toEqual(["id:9001", "id:9002"]);
    expect(h.childrenOf("id:9001", "arc_marca")).toEqual(["id:9101", "id:9102"]);
    expect(h.parentOf("id:9201", "arc_comarca")).toBe("id:9002");
    expect(h.ancestros("id:9101", "arc_comarca").map((a) => a.codigo)).toEqual(["id:9001", "id:9000", "id:8000"]);
    expect(h.claveDeCodigo("0201", "arc_comarca")).toBe("id:9201");
    expect(h.codigoDeClave("id:9001")).toBe("01");
  });

  it("«Ver por»: sin ámbito, el mundo y la escalera de la raíz; dentro de una marca, lo de debajo", async () => {
    const { hierarchy: h } = await raiz();
    const ver = (camino: { nivel: string; codigo: string }[]) => nivelesPorDebajo(h, camino).map((n) => h.level(n)?.labelPlur);
    expect(ver([])).toEqual(["Regiones", "Países", "Marcas", "Comarcas", "Aldeas"]);
    expect(ver([{ nivel: "arc_marca", codigo: "id:9001" }])).toEqual(["Comarcas", "Aldeas"]);
  });
});

describe("lo que se pide de un nivel servido y cómo se lee (`territorio/nivelServido.ts`)", () => {
  it("el ámbito por su clave si la tiene y, si no (el país, hasta C3), por `nivel:codigo`", () => {
    // El país por su clave (C3); un enlace que lo nombre por su ISO-3 sigue pidiéndose por `nivel:codigo`.
    expect(tokenDeAmbito({ nivel: "pais", codigo: "id:9000" })).toBe("id:9000");
    expect(tokenDeAmbito({ nivel: "pais", codigo: "ARC" })).toBe("pais:ARC");
    expect(tokenDeAmbito({ nivel: "1", codigo: "id:9001" })).toBe("id:9001");
    expect(decodeURIComponent(urlGeomNivel("1", { nivel: "pais", codigo: "id:9000" }, { fuente: "natural_earth", asOf: null }))).toBe(
      "/api/geom?ambito=id:9000&nivel=1&cartografia=natural_earth",
    );
    expect(decodeURIComponent(urlUbicaciones("id:9000", null, "en"))).toBe("/api/ubicaciones?ambito=id:9000&lang=en");
    expect(urlUbicaciones(null, null, "es")).toBe("/api/ubicaciones");
  });

  it("cada feature, como la lee el cliente: la clave por código y el padre que dice el servidor, también bajo un país", () => {
    const general = (profundidad: number, padre: string): ColeccionGeneral => ({
      type: "FeatureCollection",
      features: [{
        type: "Feature",
        id: 9001,
        properties: { clave: "id:9001", nombre: "Marca del Norte", codigo: "77", esquema: "arc", padre, nHijos: 3, profundidad },
        geometry: { type: "Point", coordinates: [0, 0] },
      }],
    });
    // Las hijas directas de un país cuelgan de su clave (C3: sin traducirla a su ISO-3).
    expect(adaptarColeccion(general(1, "id:9000")).features[0]).toMatchObject({
      id: "id:9001",
      properties: { clave: "id:9001", nombre: "Marca del Norte", padre: "id:9000", profundidad: 1, n_hijos: 3, entidad_id: 9001, codigo: "77", esquema: "arc" },
    });
    expect(adaptarColeccion(general(2, "id:9001")).features[0].properties.padre).toBe("id:9001");
  });
});
