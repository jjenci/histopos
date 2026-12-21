// Series en UNA petición (generalización, fase 4, D7). La Serie del dato activo pide TODA su ventana
// (sus periodos y sus medidas) en una sola petición de `/api/datos` con un rango de años, y ninguna a la
// ruta vieja (`/api/indicadores`). Los dos casos del plan: una serie mundial anual (los países, 60 años) y
// una municipal mensual (60 meses). Y lo que se ve si la ventana no cabe en el presupuesto de celdas del
// servidor: sus periodos más recientes, en una segunda petición.
//
// Lo que no es del paso se dobla: el dato del mapa (`useDatoCombinado`, que monta `useDatoActivo`; con el
// mapa montado esa petición es la suya, no de la Serie), el catálogo (`useIndicadores`) y la estructura de
// la vista (`useTerritoryData`). La jerarquía y la respuesta del mundo son las grabadas.

import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { createElement, type ReactNode } from "react";
import { act, cleanup, renderHook } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { IndicadorDisponible } from "@/lib/types";
import { buildHierarchy } from "@/lib/core/hierarchy";
import { DATO_INICIAL } from "@/lib/core/datoActivo";
import { consultaJerarquiaMundo } from "@/lib/query/territorio/nivelServido";
import { leerPeticion, type RespuestaDatos } from "@/lib/core/datos";
import { useAppStore } from "@/lib/store";
import { JERARQUIA_GRABADA, UBICACIONES_GRABADAS } from "./_jerarquia";
import { trasCalma } from "./_redDoble";

const anios = (desde: number, n: number) => Array.from({ length: n }, (_x, i) => String(desde + i));
const meses = (desde: number, n: number) =>
  Array.from({ length: n }, (_x, i) => `${desde + Math.floor(i / 12)}-M${String((i % 12) + 1).padStart(2, "0")}`);

const ANUAL = anios(1966, 60);
const MENSUAL = meses(2021, 60);
const ficha = (codigo: string, nivel: string, periodos: string[]): IndicadorDisponible => ({
  codigo, nombre: codigo, unidad: null,
  variantes: [{ clave: "{}", label: "T", metadata: {}, niveles: [{ nivel, periodos }] }],
  expresiones: [], fuentes: [], cobertura: [],
});
let FICHAS: IndicadorDisponible[] = [];

const vacio = () => ({
  byCodigo: new Map(), procedenciaByCodigo: new Map(), licenciasByCodigo: new Map(), periodoByCodigo: new Map(),
  fuentesByCodigo: new Map(), fuenteResueltaByCodigo: new Map(), resolucionByCodigo: new Map(), combinacion: null, loading: false,
});
vi.mock("@/lib/query/useDatoCombinado", async (orig) => ({
  ...((await orig()) as object),
  useDatoCombinado: () => vacio(),
}));
vi.mock("@/lib/query/useIndicadores", () => ({
  useIndicadores: () => ({ indicadores: FICHAS, vocabulario: {}, loading: false, completo: true }),
  useCatalogoSiHace: () => FICHAS,
}));
// Una ubicación de la vista: la entidad 7 (su clave, `id:7`).
const ITEMS = [{
  id: 7, clave: "id:7", nombre: "Siete", ganador: null, partidos: [], participacion: null, escanos_circunscripcion: 0,
}];
vi.mock("@/lib/query/useTerritoryData", () => ({ useTerritoryData: () => ({ itemsBase: ITEMS, items: ITEMS, loading: false }) }));
// El punto único sin saber dónde pedir (sin la jerarquía del mundo, o un ámbito propio sin sus niveles):
// `useDondePedir` da «vieja», como lo ve el mapa en ese caso.
let DONDE_VIEJA = false;
vi.mock("@/lib/query/useIndicadorData", async (orig) => {
  const m = (await orig()) as typeof import("@/lib/query/useIndicadorData");
  return {
    ...m,
    useDondePedir: (nivel: string | null) => {
      const d = m.useDondePedir(nivel);
      // Como el de verdad: sin el nivel del dato aún no se sabe (`null`).
      return DONDE_VIEJA && nivel !== null ? "vieja" : d;
    },
  };
});

import { peticionDeVentana, useSerieDato } from "@/lib/query/useSerieDato";
import { corteDeRespuesta } from "@/lib/query/territorio/useCeldas";
import type { CtxSujetos, Sujeto } from "@/lib/core/sujeto";

/** La red: cada URL pedida y, para `/api/datos` con rango, una respuesta con un valor por periodo. */
let pedidas: string[] = [];
let presupuesto: number | null = null;
function responder(url: string): Response {
  pedidas.push(url);
  const u = new URL(url, "http://red");
  if (u.pathname === "/api/indicadores" && u.searchParams.has("nivel")) {
    // La ruta vieja: un periodo, con el valor de su posición en la lista (el i-ésimo vale i + 1).
    const todos = u.searchParams.get("nivel") === "pais" ? ANUAL : MENSUAL;
    const periodo = u.searchParams.get("periodo") ?? "";
    return Response.json({ items: [{ clave: "id:7", valor: todos.indexOf(periodo) + 1 }], periodo });
  }
  if (u.pathname !== "/api/datos") return Response.json({ error: "sin doble" }, { status: 404 });
  const l = leerPeticion(u.searchParams);
  if (!l.ok || l.peticion.eje.tipo !== "rango") return Response.json({ error: "no es un rango" }, { status: 400 });
  const { desde, hasta } = l.peticion.eje;
  const todos = l.peticion.nivel === "pais" ? ANUAL : MENSUAL;
  const periodos = todos.filter((p) => parseInt(p, 10) >= desde && parseInt(p, 10) <= hasta);
  // El tope del servidor: celdas = periodos de esos años (una ubicación, una medida).
  if (presupuesto !== null && periodos.length > presupuesto) {
    return Response.json({ error: "demasiadas_celdas", maximo: presupuesto, estimadas: periodos.length }, { status: 400 });
  }
  const r: RespuestaDatos = {
    v: 1,
    periodos: periodos.map((periodo) => ({ periodo, fecha: `${parseInt(periodo, 10)}-01-01`, anio: parseInt(periodo, 10), frecuencia: l.peticion.nivel === "pais" ? "anual" : "mensual" })),
    ubicaciones: [{ entidad: 7, codigo: "id:7", nivel: l.peticion.nivel! }],
    series: [{ medida: 0, serie: 1, sourceId: "s", dataset: "d", nombre: null, vintage: null, unidad: null, licencia: { redistribuible: true, derivable: true, comercial: true, copyleft: false, clasificacion: "evidencia" }, atribucion: null }],
    medidas: l.peticion.medidas.map((m, i) => ({
      clave: `ind:${m.indicador}#${i}`, pedida: m, dimensiones: {}, estado: "ok",
      porNivel: { [l.peticion.nivel!]: { estado: "ok", frecuencia: "anual", anioServido: hasta, periodoServido: null, resolucion: {}, cobertura: [] } },
    })) as never,
    filas: { s: periodos.map(() => 0), u: periodos.map(() => 0), p: periodos.map((_x, i) => i), v: periodos.map((_x, i) => i + 1) },
  };
  return Response.json(r);
}

let qc: QueryClient;
const envoltorio = ({ children }: { children: ReactNode }) => createElement(QueryClientProvider, { client: qc }, children);

beforeEach(() => {
  qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  qc.setQueryData(consultaJerarquiaMundo("es").queryKey, UBICACIONES_GRABADAS.mundo);
  pedidas = [];
  presupuesto = null;
  DONDE_VIEJA = false;
  vi.stubGlobal("fetch", vi.fn(async (entrada: RequestInfo | URL) => responder(String(entrada))));
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const deDatos = () => pedidas.filter((u) => u.startsWith("/api/datos?"));
const deLaRutaVieja = () => pedidas.filter((u) => u.startsWith("/api/indicadores?") && u.includes("nivel="));

// Como el panel (`SeriesDatos.tsx`): los sujetos y su contexto, memoizados.
const SUJETOS: Sujeto[] = [{ tipo: "ubicacion", codigo: "id:7" }];
const CTX = {} as CtxSujetos;

async function montar(nivel: string, codigo: string, periodos: string[]) {
  FICHAS = [ficha(codigo, nivel, periodos)];
  useAppStore.setState({
    hierarchy: buildHierarchy(JERARQUIA_GRABADA), nivel, autocompletar: false,
    dato: { ...DATO_INICIAL, metrica: { kind: "indicador", codigo } },
  });
  const r = renderHook(() => useSerieDato(SUJETOS, CTX, { ventana: null }), { wrapper: envoltorio });
  await trasCalma(qc);
  return r;
}

describe("Series en una petición (D7)", () => {
  it("una serie mundial anual de 60 años: UN GET a /api/datos y ninguno a la ruta vieja", async () => {
    const { result } = await montar("pais", "pib", ANUAL);
    expect(deDatos()).toHaveLength(1);
    expect(deDatos()[0]).toContain("desde=1966");
    expect(deDatos()[0]).toContain("hasta=2025");
    expect(deLaRutaVieja()).toEqual([]);
    expect(result.current.periodos).toEqual(ANUAL);
    // Cada periodo, con su valor de la respuesta (el i-ésimo vale i + 1).
    expect(result.current.series.get("u:id:7")).toEqual(ANUAL.map((_x, i) => i + 1));
    expect(result.current.recortadaPorPresupuesto).toBe(false);
  });

  it("una serie municipal mensual de 60 meses: UN GET a /api/datos y ninguno a la ruta vieja", async () => {
    const { result } = await montar("municipio", "paro_registrado", MENSUAL);
    expect(deDatos()).toHaveLength(1);
    expect(deDatos()[0]).toContain("desde=2021");
    expect(deDatos()[0]).toContain("hasta=2025");
    expect(deLaRutaVieja()).toEqual([]);
    expect(result.current.periodos).toEqual(MENSUAL);
    expect(result.current.series.get("u:id:7")).toEqual(MENSUAL.map((_x, i) => i + 1));
  });

  it("mover la cinta 30 pasos sin que cambie la ventana no recalcula las líneas ni pide nada", async () => {
    const { result } = await montar("pais", "pib", ANUAL);
    const lineas = result.current.series;
    const periodos = result.current.periodos;
    // La cinta en años sin dato del indicador (antes de 1966): la ventana sigue siendo la misma.
    for (let i = 0; i < 30; i++) {
      act(() => useAppStore.setState({ dato: { ...useAppStore.getState().dato, periodo: String(1900 + i) } }));
    }
    await trasCalma(qc);
    expect(result.current.periodos).toBe(periodos);
    expect(result.current.series).toBe(lineas);
    expect(deDatos()).toHaveLength(1);
  });

  it("mover la cinta dentro de la ventana: una petición por ventana nueva, y la anterior se ve mientras llega", async () => {
    const { result } = await montar("pais", "pib", ANUAL);
    expect(deDatos()).toHaveLength(1);
    act(() => useAppStore.setState({ dato: { ...useAppStore.getState().dato, periodo: "2010" } }));
    // Mientras llega la nueva (1966–2010), los periodos que trae la anterior conservan su valor.
    expect(result.current.series.get("u:id:7")?.at(-1)).toBe(45);
    await trasCalma(qc);
    expect(deDatos()).toHaveLength(2);
    expect(deDatos()[1]).toContain("hasta=2010");
    expect(result.current.periodos.at(-1)).toBe("2010");
  });

  it("si la ventana no cabe en el presupuesto de celdas, se enseñan sus años más recientes que caben", async () => {
    presupuesto = 30;
    const { result } = await montar("pais", "pib", ANUAL);
    // La entera (400 `demasiadas_celdas`) y la que cabe: los 30 años más recientes.
    expect(deDatos()).toHaveLength(2);
    expect(deDatos()[1]).toContain("desde=1996");
    expect(result.current.periodos).toEqual(ANUAL.slice(30));
    expect(result.current.recortadaPorPresupuesto).toBe(true);
    expect(result.current.series.get("u:id:7")).toEqual(ANUAL.slice(30).map((_x, i) => i + 1));
  });

  it("si el punto único no sabe dónde pedir («vieja»), cada periodo por la ruta vieja, como antes de D7", async () => {
    DONDE_VIEJA = true;
    const { result } = await montar("pais", "pib", ANUAL);
    expect(deDatos()).toEqual([]);
    expect(deLaRutaVieja()).toHaveLength(ANUAL.length);
    expect(result.current.periodos).toEqual(ANUAL);
    expect(result.current.series.get("u:id:7")).toEqual(ANUAL.map((_x, i) => i + 1));
    expect(result.current.loading).toBe(false);
  });
});

describe("corteDeRespuesta: un periodo de una medida de una ventana, como la respuesta de un corte", () => {
  const LIC = { redistribuible: true, derivable: true, comercial: true, copyleft: false, clasificacion: "evidencia" } as const;
  const serie = (medida: number, sourceId: string) => ({ medida, serie: null, sourceId, dataset: "d", nombre: null, vintage: null, unidad: null, licencia: LIC, atribucion: null });
  const enNivel = { estado: "ok", frecuencia: "anual", anioServido: 2021, periodoServido: null, resolucion: {}, cobertura: [] } as const;
  const R: RespuestaDatos = {
    v: 1,
    periodos: [
      { periodo: "2020", fecha: "2020-01-01", anio: 2020, frecuencia: "anual" },
      { periodo: "2021", fecha: "2021-01-01", anio: 2021, frecuencia: "anual" },
    ],
    ubicaciones: [{ entidad: 1, codigo: "id:1", nivel: "pais" }, { entidad: 2, codigo: "id:2", nivel: "pais" }],
    series: [serie(0, "a"), serie(1, "b")],
    medidas: [
      { clave: "ind:x", pedida: { indicador: "x" }, dimensiones: {}, estado: "ok", porNivel: { pais: enNivel } },
      { clave: "ind:y", pedida: { indicador: "y" }, dimensiones: {}, estado: "ok", porNivel: { pais: enNivel } },
    ] as never,
    filas: { s: [0, 1, 1, 0, 1], u: [0, 0, 1, 1, 1], p: [1, 0, 1, 1, 1], v: [10, 20, 30, 40, 50], o: { 4: { tipo: "observado" } as never } },
  };

  it("solo las filas de esa medida y ese periodo, con sus series y su procedencia; el periodo servido, el del corte", () => {
    const c = corteDeRespuesta(R, 1, "2021");
    expect(c.periodos.map((p) => p.periodo)).toEqual(["2021"]);
    expect(c.filas.v).toEqual([30, 50]);
    expect(c.filas.p).toEqual([0, 0]);
    expect(c.filas.u).toEqual([1, 1]);
    expect(c.filas.o).toEqual({ 1: { tipo: "observado" } });
    // La medida pedida es la 0 del corte; la otra queda fuera de rango.
    expect(c.series.map((s) => s.medida)).toEqual([-1, 0]);
    expect(c.medidas).toHaveLength(1);
    expect(c.medidas[0]!.porNivel.pais!.periodoServido).toBe("2021");
    // Un periodo que la respuesta no trae: vacío.
    expect(corteDeRespuesta(R, 0, "2019").filas.v).toEqual([]);
  });
});

describe("peticionDeVentana: cada petición lee SU medida", () => {
  it("en el orden de la petición canónica (el del servidor), no en el de las peticiones", () => {
    // La renta per cápita ponderada pide la renta y la población (el peso); la URL las ordena por su texto.
    const reqs = [
      { codigo: "renta", dimensiones: { normalizacion: "per_capita" } },
      { codigo: "poblacion" },
    ] as never;
    const pv = peticionDeVentana(
      reqs, { desde: 2015, hasta: 2023 }, { nivel: "municipio", porEntidad: true }, "municipio", true,
      { ambito: "id:281531", cartografia: "ign_es", nivel: "municipio" }, [],
    )!;
    const enUrl = new URL(pv.datos.url, "http://x").searchParams.getAll("m").map((m) => (JSON.parse(m) as { indicador: string }).indicador);
    expect(enUrl).toEqual(["poblacion", "renta"]);
    expect(pv.medidaDe).toEqual([1, 0]);
    expect(pv.datos.url).toContain("desde=2015");
    expect(pv.datos.url).toContain("hasta=2023");
  });
});
