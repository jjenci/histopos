// El CARGADOR GENÉRICO POR NIVEL (`lib/query/territorio/useCargadorNivel.ts`, fase 3, C1) sobre
// una jerarquía SINTÉTICA cuyos niveles se llaman por su profundidad («1» regiones, «2» comarcas,
// «3» pueblos, «4» barrios): nada en el cargador sabe de países, divisiones ni España. Se fija lo
// que hace con el cable de C2b (el camino general de `/api/geom` por ámbito, nivel y cartografía,
// y la clave de caché del drill; el nombre del ámbito, de `/api/ubicaciones`): el plan por ámbito
// (con la pieza de un padre que salió fuera), las unidades efectivas, las hijas desplegadas (las
// del nivel, las profundas y las de fuera), la frontera, la capa de padres, el estado de carga y
// el error. La red es un doble que sirve colecciones por (nivel, ámbito, cartografía) con la
// forma del camino general y apunta lo pedido.

import { renderHook, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ReactNode } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { claveGeom } from "@/lib/core/asOf";
import { buildHierarchy } from "@/lib/core/hierarchy";
import { aplicarReasignaciones, SIN_AFECTADOS } from "@/lib/core/reasignacion";
import { SIN_MOVIDOS } from "@/lib/query/useMovidos";
import { NivelDemasiadoGrandeError } from "@/lib/query/territorio/nivelServido";
import {
  useCargadorNivel,
  type EscenarioDelCargador,
  type PeticionNivel,
} from "@/lib/query/territorio/useCargadorNivel";
import type { GeoFeatureCollection, HierarchyData, Miembro, UbicacionVirtual } from "@/lib/types";

type GeoFeature = GeoFeatureCollection["features"][number];

const HDATA: HierarchyData = {
  niveles: [
    { key: "1", depth: 1, entityType: "1", labelSing: "Región", labelPlur: "Regiones" },
    { key: "2", depth: 2, entityType: "2", labelSing: "Comarca", labelPlur: "Comarcas" },
    { key: "3", depth: 3, entityType: "3", labelSing: "Pueblo", labelPlur: "Pueblos" },
    { key: "4", depth: 4, entityType: "4", labelSing: "Barrio", labelPlur: "Barrios" },
  ],
  edges: [
    { hijoCodigo: "B1", hijoNivel: "2", padreCodigo: "A", padreNivel: "1" },
    { hijoCodigo: "B2", hijoNivel: "2", padreCodigo: "A", padreNivel: "1" },
    { hijoCodigo: "B3", hijoNivel: "2", padreCodigo: "Z", padreNivel: "1" },
  ],
};
const H = buildHierarchy(HDATA);

const cuadrado = (x: number) => ({
  type: "Polygon" as const,
  coordinates: [[[x, 0], [x + 1, 0], [x + 1, 1], [x, 1], [x, 0]]],
});
let x = 0;
const feature = (codigo: string, padre: string | null): GeoFeature =>
  ({ type: "Feature", id: codigo, properties: { clave: codigo, nombre: `n-${codigo}`, padre }, geometry: cuadrado(x++) }) as GeoFeature;
const coleccion = (features: GeoFeature[], ambito?: { codigo: string; nombre: string }): GeoFeatureCollection =>
  ({ type: "FeatureCollection", features, ...(ambito ? { ambito } : {}) }) as GeoFeatureCollection;

/** Lo que sirve la red: `nivel|ámbito|cartografía` → colección (aquí, como la lee el cliente). */
const RED = new Map<string, GeoFeatureCollection>([
  ["2|1:A|", coleccion([feature("B1", "A"), feature("B2", "A")], { codigo: "A", nombre: "Región A" })],
  ["3|1:A|", coleccion([feature("C1", "B1"), feature("C2", "B2")])],
  ["3|1:Z|", coleccion([feature("C3", "B3")])],
  ["3|2:B1|", coleccion([feature("C1", "B1"), feature("C4", "B1")])],
  ["3|2:B2|", coleccion([feature("C2", "B2")])],
  ["4|3:C1|", coleccion([feature("D1", "C1"), feature("D2", "C1")])],
  ["2|1:A|otra", coleccion([feature("B9", "A")])],
]);

/** La colección como la sirve el camino general (`lib/territorios/geometria.ts`). */
const comoGeneral = (fc: GeoFeatureCollection, nivel: string) => ({
  type: "FeatureCollection",
  cartografia: { id: "cgaz", conFecha: false },
  nivel,
  tolerancia: 0.01,
  features: fc.features.map((f, i) => ({
    type: "Feature",
    id: 100 + i,
    properties: {
      clave: f.properties.clave,
      nombre: f.properties.nombre,
      codigo: null,
      esquema: null,
      padre: f.properties.padre ?? null,
      nHijos: 0,
      profundidad: Number(nivel),
    },
    geometry: f.geometry,
  })),
});

/** Los ámbitos con nombre en `/api/ubicaciones`. */
const NOMBRES = new Map([["1:A", "Región A"]]);

/** Las URLs pedidas, sin codificar (`1:A` y no `1%3AA`). */
function instalarRed(fallar: Set<string> = new Set()) {
  const pedidas: string[] = [];
  vi.stubGlobal("fetch", async (url: string) => {
    pedidas.push(decodeURIComponent(url));
    const u = new URL(url, "http://x");
    const p = u.searchParams;
    if (u.pathname === "/api/ubicaciones") {
      const nombre = NOMBRES.get(p.get("ambito") ?? "");
      const ambito = nombre ? { clave: p.get("ambito"), nombre } : null;
      return new Response(JSON.stringify({ ambito, niveles: [], ubicaciones: [] }), { status: 200 });
    }
    const clave = `${p.get("nivel")}|${p.get("ambito")}|${p.get("cartografia") ?? ""}`;
    const fc = RED.get(clave);
    if (fallar.has(clave) || !fc) return new Response("{}", { status: 500 });
    return new Response(JSON.stringify(comoGeneral(fc, p.get("nivel") ?? "")), { status: 200 });
  });
  return pedidas;
}
/** Solo las de geometría. */
const deGeometria = (pedidas: string[]) => pedidas.filter((u) => u.startsWith("/api/geom")).sort();

const SIN_ESCENARIO: EscenarioDelCargador = {
  hierarchy: H,
  hierarchyBase: H,
  afectados: SIN_AFECTADOS,
  esperando: false,
  virtuales: [],
  movidos: SIN_MOVIDOS,
  servidas: new Map(),
};
const NADA: string[] = [];
const SIN_PROFUNDAS: Miembro[] = [];
const padreDe = (f: GeoFeature) => (f.properties as { padre?: string | null }).padre ?? null;
const CARTOGRAFIA = { fuente: null, asOf: null };

function peticion(p: Partial<PeticionNivel>): PeticionNivel {
  return {
    nivel: null,
    ambito: null,
    cartografia: CARTOGRAFIA,
    expandidas: NADA,
    profundas: SIN_PROFUNDAS,
    desplieguesDeFuera: [],
    padreDe,
    contornoAmbito: null,
    escenario: SIN_ESCENARIO,
    ...p,
  };
}

function montar(p: PeticionNivel) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const wrapper = ({ children }: { children: ReactNode }) => <QueryClientProvider client={qc}>{children}</QueryClientProvider>;
  const r = renderHook(() => useCargadorNivel(p), { wrapper });
  return { ...r, qc };
}

const codigos = (fc: GeoFeatureCollection | undefined) => fc?.features.map((f) => f.properties.clave);

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("useCargadorNivel", () => {
  it("pide el nivel bajo el ámbito por el camino general y con la clave de caché del drill", async () => {
    const pedidas = instalarRed();
    const { result, qc } = montar(peticion({ nivel: "2", ambito: { nivel: "1", codigo: "A" } }));
    await waitFor(() => expect(result.current.cargando).toBe(false));
    await waitFor(() => expect(result.current.ambitoNombrado).not.toBeNull());
    // El ámbito por su token (`nivel:codigo` si no se nombra por su entidad) y el nivel por su
    // profundidad; el nombre del ámbito, de `/api/ubicaciones`.
    expect(pedidas.sort()).toEqual(["/api/geom?ambito=1:A&nivel=2", "/api/ubicaciones?ambito=1:A"]);
    // Cada unidad, con su clave por código del mapa, su profundidad y su entidad.
    expect(result.current.geom!.features[0].properties).toMatchObject({ clave: "B1", profundidad: 2, entidad_id: 100, padre: "A" });
    expect(result.current.activo).toBe(true);
    expect(codigos(result.current.geom)).toEqual(["B1", "B2"]);
    expect(result.current.items.map((it) => [it.clave, it.nombre])).toEqual([["B1", "n-B1"], ["B2", "n-B2"]]);
    expect(result.current.ambitoNombrado).toEqual({ codigo: "A", nombre: "Región A" });
    expect(result.current.error).toBeNull();
    // La misma entrada que el drill y el despliegue (`claveGeom`): entrar después no vuelve a pedir.
    expect(qc.getQueryData(claveGeom(["geom", "2", "A"], null, null))).toBe(result.current.geom);
  });

  it("la cartografía entra en la URL y en la clave", async () => {
    const pedidas = instalarRed();
    const { result, qc } = montar(
      peticion({ nivel: "2", ambito: { nivel: "1", codigo: "A" }, cartografia: { fuente: "otra", asOf: null } }),
    );
    await waitFor(() => expect(result.current.cargando).toBe(false));
    expect(deGeometria(pedidas)).toEqual(["/api/geom?ambito=1:A&nivel=2&cartografia=otra"]);
    expect(pedidas).toContain("/api/ubicaciones?ambito=1:A&cartografia=otra");
    expect(codigos(result.current.geom)).toEqual(["B9"]);
    expect(qc.getQueryData(claveGeom(["geom", "2", "A"], "otra", null))).toBeDefined();
    expect(qc.getQueryData(claveGeom(["geom", "2", "A"], null, null))).toBeUndefined();
  });

  it("sin nivel no pinta ni pide nada; sin ámbito, se queda cargando sin pedir", async () => {
    const pedidas = instalarRed();
    const inactivo = montar(peticion({ ambito: { nivel: "1", codigo: "A" } }));
    expect(inactivo.result.current).toMatchObject({ activo: false, geom: undefined, items: [], cargando: false, padres: null });
    const sinAmbito = montar(peticion({ nivel: "2" }));
    expect(sinAmbito.result.current).toMatchObject({ activo: true, geom: undefined, cargando: true, error: null });
    await new Promise((r) => setTimeout(r, 20));
    expect(pedidas).toEqual([]);
  });

  it("un fallo de la petición es el error del nivel, no una espera", async () => {
    instalarRed(new Set(["2|1:A|"]));
    const { result } = montar(peticion({ nivel: "2", ambito: { nivel: "1", codigo: "A" } }));
    await waitFor(() => expect(result.current.error).not.toBeNull());
    expect(result.current.geom).toBeUndefined();
    expect(result.current.cargando).toBe(false);
  });

  it("un nivel que no cabe ni por padres es un aviso y deja de cargar (pendiente de C2b, cerrado en C7)", async () => {
    // El servidor cuenta más unidades que su tope por más de las veces que se reparten por padres:
    // `NivelDemasiadoGrandeError` sin pedir nada más. La vista enseña el aviso; antes seguía
    // «cargando» para siempre (sin base y sin nada en vuelo).
    vi.stubGlobal("fetch", async (url: string) => {
      const u = new URL(url, "http://x");
      if (u.pathname === "/api/ubicaciones") return new Response(JSON.stringify({ ambito: null, niveles: [], ubicaciones: [] }), { status: 200 });
      return new Response(JSON.stringify({ error: "demasiadas_unidades", n: 10_000_000, tope: 20_000, nivel: "2" }), { status: 400 });
    });
    const { result } = montar(peticion({ nivel: "2", ambito: { nivel: "1", codigo: "A" } }));
    await waitFor(() => expect(result.current.error).toBeInstanceOf(NivelDemasiadoGrandeError));
    expect(result.current.cargando).toBe(false);
    expect(result.current.geom).toBeUndefined();
  });

  it("un nivel que no cabe ni por padres se pinta por el encuadre: el contorno del ámbito y, desde el zoom, las de la pantalla (C9g)", async () => {
    // 900.000 unidades en 9.000 km² (lado de 0,0009°): el recorte máximo es de 0,09° y la rejilla de 0,01.
    const pedidas: string[] = [];
    const general = (fs: GeoFeature[], nivel: string) => new Response(JSON.stringify(comoGeneral(coleccion(fs), nivel)), { status: 200 });
    const PANTALLAS: Record<string, GeoFeature[]> = {
      "0.0000,0.0000,0.0500,0.0500": [feature("U1", "B1"), feature("U2", "B2")],
      "0.1000,0.0000,0.1500,0.0500": [feature("U3", "B1")],
    };
    let soltar: () => void = () => {};
    vi.stubGlobal("fetch", async (url: string) => {
      pedidas.push(decodeURIComponent(url));
      const u = new URL(url, "http://x");
      const p = u.searchParams;
      if (u.pathname === "/api/ubicaciones") {
        const niveles = [{ clave: "2", nUnidades: 900_000, areaKm2: 9_000, zoomMin: null }];
        return new Response(JSON.stringify({ ambito: { clave: "1:A", nombre: "Región A" }, niveles, ubicaciones: [] }), { status: 200 });
      }
      if (p.get("nivel") === "1") return general([feature("A", null)], "1");
      const bbox = p.get("bbox");
      if (bbox !== null) {
        // La segunda pantalla tarda: mientras, siguen las de la primera.
        if (bbox.startsWith("0.1")) await new Promise<void>((r) => (soltar = r));
        return general(PANTALLAS[bbox] ?? [], "2");
      }
      return new Response(JSON.stringify({ error: "demasiadas_unidades", n: 900_000, tope: 20_000, nivel: "2" }), { status: 400 });
    });
    let encuadre: [number, number, number, number] | null = null;
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const wrapper = ({ children }: { children: ReactNode }) => <QueryClientProvider client={qc}>{children}</QueryClientProvider>;
    const { result, rerender } = renderHook(
      () => useCargadorNivel(peticion({ nivel: "2", ambito: { nivel: "1", codigo: "A" }, encuadre })),
      { wrapper },
    );
    // Sin encuadre (por debajo del zoom del nivel): el contorno del ámbito, sin filas, y el aviso.
    await waitFor(() => expect(codigos(result.current.geom)).toEqual(["A"]));
    expect(result.current).toMatchObject({ porEncuadre: true, items: [], cargando: false });
    expect(result.current.error).toBeInstanceOf(NivelDemasiadoGrandeError);
    expect(deGeometria(pedidas)).toEqual(["/api/geom?ambito=1:A&nivel=1", "/api/geom?ambito=1:A&nivel=2"]);
    // Con encuadre: las de la pantalla encima del contorno; sus filas, solo las suyas.
    encuadre = [0, 0, 0.05, 0.05];
    rerender();
    expect(result.current.cargando).toBe(true);
    await waitFor(() => expect(codigos(result.current.geom)).toEqual(["A", "U1", "U2"]));
    expect(result.current.items.map((it) => it.clave)).toEqual(["U1", "U2"]);
    expect(result.current.cargando).toBe(false);
    expect(pedidas).toContain("/api/geom?ambito=1:A&nivel=2&bbox=0.0000,0.0000,0.0500,0.0500");
    // Otra pantalla: mientras llega, las de la anterior; luego, las suyas.
    encuadre = [0.1, 0, 0.15, 0.05];
    rerender();
    await waitFor(() => expect(pedidas).toContain("/api/geom?ambito=1:A&nivel=2&bbox=0.1000,0.0000,0.1500,0.0500"));
    expect(codigos(result.current.geom)).toEqual(["A", "U1", "U2"]);
    expect(result.current.cargando).toBe(false);
    soltar();
    await waitFor(() => expect(codigos(result.current.geom)).toEqual(["A", "U3"]));
    // Por debajo del zoom otra vez: solo el contorno.
    encuadre = null;
    rerender();
    expect(codigos(result.current.geom)).toEqual(["A"]);
    expect(result.current.items).toEqual([]);
  });

  it("frontera: una unidad desplegada se sustituye por sus hijas, marcadas; una que no está en la base no se pide", async () => {
    const pedidas = instalarRed();
    const { result } = montar(
      peticion({ nivel: "2", ambito: { nivel: "1", codigo: "A" }, expandidas: ["B1", "B3"] }),
    );
    await waitFor(() => expect(codigos(result.current.geom)).toEqual(["B2", "C1", "C4"]));
    expect(deGeometria(pedidas)).toEqual(["/api/geom?ambito=1:A&nivel=2", "/api/geom?ambito=2:B1&nivel=3"]);
    const hija = result.current.geom!.features.find((f) => f.properties.clave === "C1")!;
    expect(hija.properties).toMatchObject({ nivel_hijo: "3", desplegado_de: "B1" });
    expect(result.current.items.map((it) => it.clave)).toEqual(["B2", "C1", "C4"]);
    expect(result.current.hijas.expandidasListas).toEqual(["B1"]);
  });

  it("profundas: una hija desplegada a su vez, encima de la frontera", async () => {
    const pedidas = instalarRed();
    const { result } = montar(
      peticion({
        nivel: "2",
        ambito: { nivel: "1", codigo: "A" },
        expandidas: ["B1"],
        profundas: [{ nivel: "3", codigo: "C1" }],
      }),
    );
    await waitFor(() => expect(codigos(result.current.geom)).toEqual(["B2", "C4", "D1", "D2"]));
    expect(pedidas).toContain("/api/geom?ambito=3:C1&nivel=4");
    const nieta = result.current.geom!.features.find((f) => f.properties.clave === "D1")!;
    expect(nieta.properties).toMatchObject({ nivel_hijo: "4", desplegado_de: "3:C1" });
  });

  it("despliegues de fuera: sirve las hijas aunque no pinte ningún nivel", async () => {
    instalarRed();
    const { result } = montar(
      peticion({ desplieguesDeFuera: [{ padre: { nivel: "1", codigo: "A" }, nivelHijos: "2", profundo: false }] }),
    );
    await waitFor(() => expect(result.current.hijas.expandidasListas).toEqual(["A"]));
    expect(result.current.hijas.childFeaturesByParent.get("A")?.map((f) => f.properties.clave)).toEqual(["B1", "B2"]);
    expect(result.current.hijas.childItemsByParent.get("A")?.map((it) => it.clave)).toEqual(["B1", "B2"]);
    expect(result.current.activo).toBe(false);
    expect(result.current.geom).toBeUndefined();
  });

  it("padres: el contorno del ámbito solo si es el padre directo (profundidad k−1) del nivel", () => {
    instalarRed();
    const contorno = coleccion([feature("A", null)]);
    const directo = montar(peticion({ nivel: "2", ambito: { nivel: "1", codigo: "A" }, contornoAmbito: contorno }));
    expect(directo.result.current.padres).toBe(contorno);
    const lejano = montar(peticion({ nivel: "3", ambito: { nivel: "1", codigo: "A" }, contornoAmbito: contorno }));
    expect(lejano.result.current.padres).toBeNull();
  });

  describe("con el escenario: la comarca B2 pasa de la región A a la Z", () => {
    const out = aplicarReasignaciones({
      data: HDATA,
      base: H,
      reasignaciones: [{ id: "r1", hijo: { nivel: "2", codigo: "B2" }, padre: { nivel: "1", codigo: "Z" } }],
      virtuales: [],
      anio: null,
    });
    const escenario: EscenarioDelCargador = {
      ...SIN_ESCENARIO,
      hierarchy: buildHierarchy(out.data),
      afectados: out.afectados,
    };

    it("los pueblos de A pierden los de B2: se caen por su padre (el que dice su feature)", async () => {
      instalarRed();
      const { result } = montar(peticion({ nivel: "3", ambito: { nivel: "1", codigo: "A" }, escenario }));
      await waitFor(() => expect(result.current.cargando).toBe(false));
      expect(codigos(result.current.geom)).toEqual(["C1"]);
    });

    it("los de Z ganan los de B2: una petición más, por la comarca que entró", async () => {
      const pedidas = instalarRed();
      const { result } = montar(peticion({ nivel: "3", ambito: { nivel: "1", codigo: "Z" }, escenario }));
      await waitFor(() => expect(result.current.cargando).toBe(false));
      expect(deGeometria(pedidas)).toEqual(["/api/geom?ambito=1:Z&nivel=3", "/api/geom?ambito=2:B2&nivel=3"]);
      expect(codigos(result.current.geom)).toEqual(["C3", "C2"]);
    });

    it("un ámbito virtual no se pide y espera a la jerarquía", () => {
      const pedidas = instalarRed();
      const virtual: UbicacionVirtual = { id: "v", nivel: "1", label: "Nueva", color: "#000", padre: null };
      const { result } = montar(
        peticion({
          nivel: "2",
          ambito: { nivel: "1", codigo: "VIR:v" },
          escenario: { ...escenario, virtuales: [virtual], esperando: true },
        }),
      );
      expect(result.current.cargando).toBe(true);
      expect(pedidas).toEqual([]);
    });
  });
});
