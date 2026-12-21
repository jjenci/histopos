import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createElement, type ReactNode } from "react";
import { act, cleanup, renderHook, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { leerPeticion, MAX_UBICACIONES, type RespuestaDatos } from "@/lib/core/datos";
import { MARGEN_POBLACION_POSTERIOR, MEDIDA_POBLACION_PROPIA, NIVEL_DATO_PUNTOS, esPoblacionTotal, type PropsPunto } from "@/lib/core/puntos";
import type { PropsPuntoServido } from "@/lib/queries";
import { consultaJerarquiaMundo } from "@/lib/query/territorio/nivelServido";
import { TOKEN_MUNDO } from "@/lib/query/datosVista";
import {
  anioDeLosPuntos,
  ESPERA_POBLACION_MS,
  planPoblacion,
  poblacionDePunto,
  poblacionesDe,
  puntosConPoblacion,
  urlPoblacionPuntos,
  useAsentamientos,
  type PuntosServidosFC,
  type VistaPuntos,
} from "@/lib/query/useAsentamientos";
import { UBICACIONES_GRABADAS } from "./_jerarquia";

// D13b: la población de un punto es un dato. `/api/asentamientos` sirve el punto sin la población de su
// serie (con su entidad, si tiene serie y la cifra de su fuente), `/api/datos` sirve la serie de TODOS
// los asentamientos de un año con `regla=vigente`, y `useAsentamientos` casa las dos por entidad y
// entrega al mapa los puntos de siempre (`PropsPunto`), con la misma regla y la misma identidad.

const MUNDO = UBICACIONES_GRABADAS.mundo;
const CARTO = MUNDO.cartografia.id;

/** Un punto como lo sirve `/api/asentamientos` desde D13b. */
function servido(entidad: number, extra: Partial<PropsPuntoServido> = {}): PropsPuntoServido {
  return {
    clave: `wikidata:Q${entidad}`, nombre: `Lugar ${entidad}`, clase: "ciudad", clase_etiqueta: "Ciudad", rango: 4,
    contenedores: ["id:281531"],
    vigencia_desde: null, vigencia_hasta: null, precision: null, sin_fecha: false, fuentes: ["wikidata_asentamientos"],
    entidad, poblacion_ref: 1000 + entidad, poblacion_ref_anyo: 2020, con_serie: false, ...extra,
  };
}
const fc = (...props: PropsPuntoServido[]): PuntosServidosFC => ({
  type: "FeatureCollection",
  features: props.map((p) => ({ type: "Feature", id: p.clave, properties: p, geometry: { type: "Point", coordinates: [p.entidad / 100, 40] } })),
  meta: { truncado: false, limite: 4000 },
});
/** Una respuesta de `/api/datos` con una fila por (entidad, periodo, valor). */
function respuesta(filas: [entidad: number, periodo: number, valor: number][], conU = false): RespuestaDatos {
  const periodos = [...new Set(filas.map((f) => f[1]))];
  return {
    v: 1,
    periodos: periodos.map((a) => ({ periodo: String(a), fecha: `${a < 0 ? "-" : ""}${String(Math.abs(a)).padStart(4, "0")}-01-01`, anio: a, frecuencia: "anual" })),
    ubicaciones: filas.map((f) => ({ entidad: f[0], codigo: `wikidata:Q${f[0]}`, nivel: NIVEL_DATO_PUNTOS })),
    series: [],
    medidas: [],
    filas: { s: filas.map(() => 0), ...(conU ? { u: filas.map((_, i) => i) } : {}), p: filas.map((f) => periodos.indexOf(f[1])), v: filas.map((f) => f[2]) },
  } as unknown as RespuestaDatos;
}

const CLAVES_PUNTO: (keyof PropsPunto)[] = [
  "clave", "nombre", "clase", "clase_etiqueta", "poblacion", "poblacion_anyo", "rango", "contenedores",
  "vigencia_desde", "vigencia_hasta", "precision", "sin_fecha", "fuentes",
];

describe("la población de un punto (la regla de hoy, en el cliente)", () => {
  it("con fila en /api/datos: su valor y el año de su periodo; con serie y sin fila: nada; sin serie: la cifra de la fuente", () => {
    const p = servido(1, { con_serie: true, poblacion_ref: 99, poblacion_ref_anyo: 2024 });
    expect(poblacionDePunto(p, { valor: 3_332_035, anio: 2024 })).toEqual({ poblacion: 3_332_035, poblacion_anyo: 2024 });
    // Con serie y sin cifra dentro del margen: sin población, NUNCA la de la fuente (la de hoy en 1500 sería falsa).
    expect(poblacionDePunto(p, undefined)).toEqual({ poblacion: null, poblacion_anyo: null });
    const sin = servido(2, { poblacion_ref: 15, poblacion_ref_anyo: null });
    expect(poblacionDePunto(sin, undefined)).toEqual({ poblacion: 15, poblacion_anyo: null });
    expect(poblacionDePunto(servido(3, { poblacion_ref: null, poblacion_ref_anyo: null }), undefined)).toEqual({ poblacion: null, poblacion_anyo: null });
    // Una fila manda aunque el punto diga que no tiene serie (lo que sirve el dato es la verdad).
    expect(poblacionDePunto(sin, { valor: 7, anio: -550 })).toEqual({ poblacion: 7, poblacion_anyo: -550 });
  });

  it("las cifras de una respuesta, por entidad (con y sin `filas.u`), con años antes de Cristo tal cual", () => {
    const r = respuesta([[10, -550, 300000], [11, 1500, 34], [12, 2024, 5]]);
    expect([...poblacionesDe(r)]).toEqual([[10, { valor: 300000, anio: -550 }], [11, { valor: 34, anio: 1500 }], [12, { valor: 5, anio: 2024 }]]);
    // Con `u` explícita, la fila i es la ubicación u[i]: aquí al revés.
    const r2 = respuesta([[10, 1, 1], [11, 2, 2]], true);
    (r2.filas as { u?: number[] }).u = [1, 0];
    expect(poblacionesDe(r2).get(11)).toEqual({ valor: 1, anio: 1 });
    expect(poblacionesDe(r2).get(10)).toEqual({ valor: 2, anio: 2 });
    // La misma respuesta, el mismo mapa.
    expect(poblacionesDe(r)).toBe(poblacionesDe(r));
  });

  it("casa por ENTIDAD, no por clave ni por código, y entrega los puntos de siempre (`PropsPunto`, nada más)", () => {
    const entrada = fc(
      servido(1, { con_serie: true }),
      servido(2, { con_serie: true }),
      servido(3),
      // Una clave que no es el código de su fila en /api/datos: casa igual (por entidad).
      servido(4, { clave: "ine_entidad_poblacion:28079000101", con_serie: true }),
    );
    const pob = new Map([[1, { valor: 500, anio: 1900 }], [4, { valor: 3_332_035, anio: 2024 }], [99, { valor: 1, anio: 1 }]]);
    const out = puntosConPoblacion(entrada, pob);
    expect(out.features.map((f) => [f.properties.clave, f.properties.poblacion, f.properties.poblacion_anyo])).toEqual([
      ["wikidata:Q1", 500, 1900],
      ["wikidata:Q2", null, null],
      ["wikidata:Q3", 1003, 2020],
      ["ine_entidad_poblacion:28079000101", 3_332_035, 2024],
    ]);
    for (const f of out.features) expect(Object.keys(f.properties).sort()).toEqual([...CLAVES_PUNTO].sort());
    // La geometría, el id y la meta, los mismos objetos.
    expect(out.features[0]!.geometry).toBe(entrada.features[0]!.geometry);
    expect(out.features[0]!.id).toBe("wikidata:Q1");
    expect(out.meta).toEqual(entrada.meta);
    // Sin la población (no se pudo pedir): los de serie sin cifra, los demás con la suya.
    expect(puntosConPoblacion(entrada, null).features.map((f) => f.properties.poblacion)).toEqual([null, null, 1003, null]);
  });

  it("el año: el del mapa (los a. C. acotados al 4700 a. C., como la consulta de los puntos), y sin año válido, el de hoy", () => {
    expect(anioDeLosPuntos("1500", 2026)).toBe(1500);
    expect(anioDeLosPuntos("1500-06-01", 2026)).toBe(1500);
    expect(anioDeLosPuntos("-0044", 2026)).toBe(-44);
    expect(anioDeLosPuntos("-500", 2026)).toBe(-500);
    expect(anioDeLosPuntos("-9999", 2026)).toBe(-4700);
    expect(anioDeLosPuntos(null, 2026)).toBe(2026);
    expect(anioDeLosPuntos(undefined, 2031)).toBe(2031);
    expect(anioDeLosPuntos("0", 2026)).toBe(2026);
    expect(anioDeLosPuntos("ayer", 2026)).toBe(2026);
  });

  it("la petición: la población propia de los puntos en su nivel, en el mundo, un corte con regla=vigente", () => {
    const url = urlPoblacionPuntos({ ambito: TOKEN_MUNDO, cartografia: CARTO, nivel: NIVEL_DATO_PUNTOS }, -550);
    const p = leerPeticion(new URLSearchParams(url.split("?")[1]));
    expect(p.ok).toBe(true);
    if (!p.ok) return;
    expect(p.peticion).toMatchObject({
      medidas: [MEDIDA_POBLACION_PROPIA], ambito: TOKEN_MUNDO, cartografia: CARTO, nivel: NIVEL_DATO_PUNTOS,
      eje: { tipo: "corte", tiempo: { anio: -550, instante: null } }, regla: "vigente", margen: MARGEN_POBLACION_POSTERIOR,
    });
    // El margen de los puntos lo pide esta petición (no es general en `regla=vigente`).
    expect(url).toContain(`regla=vigente&margen=${MARGEN_POBLACION_POSTERIOR}`);
    expect(p.peticion.ubicaciones).toBeUndefined();
    // La medida es la que el mapa reconoce como «la población total» (su color propio).
    expect(esPoblacionTotal({ kind: "indicador", codigo: MEDIDA_POBLACION_PROPIA.indicador, dimensiones: MEDIDA_POBLACION_PROPIA.dimensiones })).toBe(true);
  });
});

// ─── El plan de la petición ──────────────────────────────────────────────────

describe("qué población se pide (planPoblacion)", () => {
  const ids = (n: number, desde = 1) => Array.from({ length: n }, (_, i) => desde + i);
  it("nada sin puntos con serie, con la de todos en la caché o si ya se sabe la de todos", () => {
    expect(planPoblacion([], undefined, false)).toEqual({ tipo: "nada" });
    expect(planPoblacion([1, 2], undefined, true)).toEqual({ tipo: "nada" });
    expect(planPoblacion([1, 2], new Map([[1, null], [2, { valor: 3, anio: 2000 }]]), false)).toEqual({ tipo: "nada" });
  });
  it("las que faltan por sus entidades, ordenadas y sin repetir, si caben en una petición", () => {
    expect(planPoblacion([5, 3, 5, 1], new Map([[3, null]]), false)).toEqual({ tipo: "entidades", entidades: [1, 5] });
    expect(planPoblacion(ids(MAX_UBICACIONES), undefined, false)).toEqual({ tipo: "entidades", entidades: ids(MAX_UBICACIONES) });
  });
  it("con más de las que caben, la de todos los asentamientos de ese año", () => {
    expect(planPoblacion(ids(MAX_UBICACIONES + 1), undefined, false)).toEqual({ tipo: "todas" });
    // Contando solo las que faltan.
    expect(planPoblacion(ids(MAX_UBICACIONES + 1), new Map([[1, null]]), false)).toEqual({ tipo: "entidades", entidades: ids(MAX_UBICACIONES, 2) });
  });
  it("la petición por entidades: sus claves en u=, sin el nivel", () => {
    const url = urlPoblacionPuntos({ ambito: TOKEN_MUNDO, cartografia: CARTO, nivel: NIVEL_DATO_PUNTOS }, 1900, [7, 3]);
    const p = leerPeticion(new URLSearchParams(url.split("?")[1]));
    expect(p.ok && p.peticion.ubicaciones).toEqual(["id:3", "id:7"]);
    expect(p.ok && p.peticion.nivel).toBeUndefined();
    expect(p.ok && p.peticion.regla).toBe("vigente");
  });
});

// ─── El hook: peticiones e identidad ─────────────────────────────────────────

let qc: QueryClient;
const envoltorio = ({ children }: { children: ReactNode }) => createElement(QueryClientProvider, { client: qc }, children);
let pedidas: string[] = [];
/** Respuestas pendientes de las peticiones de datos, para soltarlas a mano. */
let soltar: Map<string, () => void>;
let retener = false;
/** Cuántos puntos con serie trae cada encuadre (los de entidad 1, 1001, 1002…). */
let conSerieExtra = 0;
let sinNingunaSerie = false;
/** La población falla (503 con Retry-After: 0, para que los reintentos no esperen). */
let poblacionFalla = false;
/** El estado HTTP del fallo de la población. */
let estadoFallo = 503;
/** Si no es null, los puntos con serie extra de la próxima respuesta de puntos (en vez de `conSerieExtra`). */
let extrasAhora: number[] | null = null;
/** Entidades con serie que no tienen cifra en el año (`/api/datos` no trae fila suya). */
const SIN_CIFRA = new Set([7777]);

const datosPedidos = () => pedidas.filter((u) => u.startsWith("/api/datos"));

function responder(url: string): unknown {
  if (url.startsWith("/api/asentamientos?")) {
    const q = new URLSearchParams(url.split("?")[1]);
    const anio = q.get("asOf");
    // Un punto con serie (1) y uno sin ella (2), y otro según el encuadre (para ver que es otra respuesta).
    return fc(
      servido(1, { con_serie: !sinNingunaSerie }), servido(2), servido(3 + Number(q.get("zoom")), { nombre: `z ${anio}` }),
      ...(extrasAhora ?? Array.from({ length: conSerieExtra }, (_, i) => 1001 + i)).map((e) => servido(e, { con_serie: true })),
    );
  }
  if (url.startsWith("/api/datos?")) {
    const q = new URLSearchParams(url.split("?")[1]);
    const t = Number(q.get("t"));
    // Con u=, una fila por cada entidad pedida; sin u= (todos), la de la entidad 1 y las extra.
    const u = q.get("u")?.split(",").map((x) => Number(x.slice(3)));
    const todas = [1, ...Array.from({ length: conSerieExtra }, (_, i) => 1001 + i)];
    return respuesta((u ?? todas).filter((e) => !SIN_CIFRA.has(e)).map((e) => [e, t - 3, t * 10 + (e === 1 ? 0 : e)]));
  }
  throw new Error(`petición inesperada ${url}`);
}

beforeEach(() => {
  qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  pedidas = [];
  soltar = new Map();
  retener = false;
  conSerieExtra = 0;
  sinNingunaSerie = false;
  poblacionFalla = false;
  estadoFallo = 503;
  extrasAhora = null;
  vi.stubGlobal("fetch", vi.fn((url: string) => {
    pedidas.push(url);
    if (poblacionFalla && url.startsWith("/api/datos?")) {
      return Promise.resolve({ ok: false, status: estadoFallo, headers: new Headers({ "Retry-After": "0" }), json: async () => ({}) } as unknown as Response);
    }
    const cuerpo = responder(url);
    const r = { ok: true, status: 200, headers: new Headers(), json: async () => cuerpo } as unknown as Response;
    if (!retener || !url.startsWith("/api/datos?")) return Promise.resolve(r);
    return new Promise<Response>((ok) => soltar.set(url, () => ok(r)));
  }));
});
afterEach(() => {
  vi.useRealTimers();
  cleanup();
  vi.unstubAllGlobals();
});

const ESPANA: VistaPuntos = { bounds: [-10, 35, 5, 44], zoom: 6.3 };
const PANEO: VistaPuntos = { bounds: [-4, 39, 1, 43], zoom: 6.3 };

describe("useAsentamientos (D13b)", () => {
  it("la población, solo la de los puntos con serie del encuadre (u=); al desplazar o acercar con los mismos, nada", async () => {
    qc.setQueryData(consultaJerarquiaMundo("es").queryKey, MUNDO);
    const { result, rerender } = renderHook(({ v, a }: { v: VistaPuntos; a: string | null }) => useAsentamientos(v, a, true), {
      wrapper: envoltorio, initialProps: { v: ESPANA, a: "1900" },
    });
    await waitFor(() => expect(result.current.puntos).not.toBeNull());
    expect(pedidas.filter((u) => u.startsWith("/api/asentamientos")).length).toBe(1);
    expect(datosPedidos()).toHaveLength(1);
    const datos = datosPedidos()[0]!;
    expect(datos).toContain("t=1900");
    expect(datos).toContain("regla=vigente");
    expect(datos).toContain("u=id:1");
    expect(datos).not.toContain("nivel=");
    expect(result.current.puntos!.features.map((f) => [f.properties.poblacion, f.properties.poblacion_anyo])).toEqual([
      [19000, 1897], [1002, 2020], [1009, 2020],
    ]);

    // Desplazar y acercar: los puntos del encuadre nuevo; la población de su punto con serie ya se sabe.
    rerender({ v: PANEO, a: "1900" });
    await waitFor(() => expect(result.current.puntos!.features[2]!.properties.clave).toBe("wikidata:Q9"));
    rerender({ v: { ...PANEO, zoom: 9.2 }, a: "1900" });
    await waitFor(() => expect(result.current.puntos!.features[2]!.properties.clave).toBe("wikidata:Q12"));
    expect(pedidas.filter((u) => u.startsWith("/api/asentamientos")).length).toBe(3);
    expect(datosPedidos()).toHaveLength(1);

    // Otro año: los puntos y la población de ese año; otro día del mismo año, solo los puntos.
    rerender({ v: PANEO, a: "1950" });
    await waitFor(() => expect(result.current.puntos!.features[0]!.properties.poblacion).toBe(19500));
    rerender({ v: PANEO, a: "1950-03-01" });
    await waitFor(() => expect(result.current.puntos!.features[2]!.properties.nombre).toBe("z 1950-03-01"));
    expect(datosPedidos()).toHaveLength(2);
    // Volver a un año ya visto no pide nada.
    rerender({ v: PANEO, a: "1900" });
    await waitFor(() => expect(result.current.puntos!.features[0]!.properties.poblacion).toBe(19000));
    // 5 de puntos (España, paneo, zoom, 1950, 1950-03-01) y 2 de población; ninguna más al volver.
    expect(pedidas.length).toBe(7);
  });

  it("lo que se sabe de un año se suma entre encuadres (también quién no tiene cifra): solo se pide lo que falta", async () => {
    qc.setQueryData(consultaJerarquiaMundo("es").queryKey, MUNDO);
    const u = (url: string) => new URLSearchParams(url.split("?")[1]).get("u");
    extrasAhora = [1001, 7777];
    const { result, rerender } = renderHook(({ v }: { v: VistaPuntos }) => useAsentamientos(v, "1900", true), {
      wrapper: envoltorio, initialProps: { v: ESPANA },
    });
    await waitFor(() => expect(result.current.puntos).not.toBeNull());
    expect(datosPedidos().map(u)).toEqual(["id:1,id:1001,id:7777"]);
    expect(result.current.puntos!.features.find((f) => f.properties.clave === "wikidata:Q7777")!.properties.poblacion).toBeNull();
    // Otro encuadre: solo el que no se sabía.
    extrasAhora = [1002];
    rerender({ v: PANEO });
    await waitFor(() => expect(result.current.puntos!.features.at(-1)!.properties.poblacion).toBe(19000 + 1002));
    expect(datosPedidos().map(u)).toEqual(["id:1,id:1001,id:7777", "id:1002"]);
    // Uno con los de las dos peticiones y el que no tiene cifra: nada.
    extrasAhora = [1001, 1002, 7777];
    rerender({ v: { ...PANEO, zoom: 9.2 } });
    await waitFor(() => expect(result.current.puntos!.features).toHaveLength(6));
    expect(result.current.puntos!.features.slice(3).map((f) => f.properties.poblacion)).toEqual([19000 + 1001, 19000 + 1002, null]);
    expect(datosPedidos()).toHaveLength(2);
    // Lo sabido del año a la vista no se recoge mientras se mire (el observador es el de ese año).
    const sabido = qc.getQueryCache().findAll({ queryKey: ["asentamientos", "conocidas"] });
    expect(sabido.filter((q) => q.getObserversCount() > 0).map((q) => String(q.queryKey[2]))).toEqual([expect.stringContaining("t=1900")]);
  });

  it("sin ningún punto con serie en el encuadre, no se pide la población", async () => {
    qc.setQueryData(consultaJerarquiaMundo("es").queryKey, MUNDO);
    sinNingunaSerie = true;
    const { result } = renderHook(() => useAsentamientos(ESPANA, "1900", true), { wrapper: envoltorio });
    await waitFor(() => expect(result.current.puntos).not.toBeNull());
    expect(datosPedidos()).toEqual([]);
    expect(result.current.puntos!.features.map((f) => f.properties.poblacion)).toEqual([1001, 1002, 1009]);
  });

  it("con más puntos con serie de los que caben en u=, la de todos de ese año, que sirve después para cualquier encuadre", async () => {
    qc.setQueryData(consultaJerarquiaMundo("es").queryKey, MUNDO);
    conSerieExtra = MAX_UBICACIONES;
    const { result, rerender } = renderHook(({ v }: { v: VistaPuntos }) => useAsentamientos(v, "1900", true), {
      wrapper: envoltorio, initialProps: { v: ESPANA },
    });
    await waitFor(() => expect(result.current.puntos).not.toBeNull());
    expect(datosPedidos()).toHaveLength(1);
    expect(datosPedidos()[0]).toContain(`nivel=${NIVEL_DATO_PUNTOS}`);
    expect(datosPedidos()[0]).not.toContain("u=");
    expect(result.current.puntos!.features.find((f) => f.properties.clave === "wikidata:Q1200")!.properties.poblacion).toBe(19000 + 1200);
    // Otro encuadre del mismo año: la de todos ya está.
    conSerieExtra = 3;
    rerender({ v: PANEO });
    await waitFor(() => expect(result.current.puntos!.features).toHaveLength(6));
    expect(datosPedidos()).toHaveLength(1);
  });

  it("al cambiar de año, los puntos cambian UNA vez, cuando están los dos (nunca los nuevos con la población vieja)", async () => {
    qc.setQueryData(consultaJerarquiaMundo("es").queryKey, MUNDO);
    const vistos: unknown[] = [];
    const { result, rerender } = renderHook(({ a }: { a: string }) => {
      const r = useAsentamientos(ESPANA, a, true);
      if (vistos.at(-1) !== r.puntos) vistos.push(r.puntos);
      return r;
    }, { wrapper: envoltorio, initialProps: { a: "1900" } });
    await waitFor(() => expect(result.current.puntos).not.toBeNull());
    const primero = result.current.puntos;
    expect(vistos).toEqual([null, primero]);

    retener = true;
    rerender({ a: "1950" });
    // Los puntos de 1950 ya han llegado; la población no: se queda lo de 1900, entero.
    await waitFor(() => expect(soltar.size).toBe(1));
    await act(async () => { await new Promise((r) => setTimeout(r, 20)); });
    expect(result.current.puntos).toBe(primero);
    expect(result.current.cargando).toBe(true);
    act(() => [...soltar.values()][0]!());
    await waitFor(() => expect(result.current.puntos!.features[0]!.properties.poblacion).toBe(19500));
    expect(result.current.puntos!.features[2]!.properties.nombre).toBe("z 1950");
    expect(vistos).toHaveLength(3);
    // Repintar sin cambiar nada no cambia la referencia.
    const ultimo = result.current.puntos;
    rerender({ a: "1950" });
    expect(result.current.puntos).toBe(ultimo);
  });

  it("si la población tarda más de ESPERA_POBLACION_MS, los puntos salen ya (con nombre, los de serie sin cifra) y se completan al llegar", async () => {
    qc.setQueryData(consultaJerarquiaMundo("es").queryKey, MUNDO);
    retener = true;
    const { result } = renderHook(() => useAsentamientos(ESPANA, "1900", true), { wrapper: envoltorio });
    await waitFor(() => expect(result.current.puntos).not.toBeNull(), { timeout: ESPERA_POBLACION_MS + 2000 });
    expect(result.current.puntos!.features.map((f) => [f.properties.nombre, f.properties.poblacion])).toEqual([
      ["Lugar 1", null], ["Lugar 2", 1002], ["z 1900", 1009],
    ]);
    expect(result.current.cargando).toBe(true);
    act(() => [...soltar.values()][0]!());
    await waitFor(() => expect(result.current.puntos!.features[0]!.properties.poblacion).toBe(19000));
    expect(result.current.cargando).toBe(false);
  }, ESPERA_POBLACION_MS + 6000);

  it("si la población falla (503), los puntos se pintan igual, sin ella, y el fallo se dice", async () => {
    qc.setQueryData(consultaJerarquiaMundo("es").queryKey, MUNDO);
    poblacionFalla = true;
    const { result } = renderHook(() => useAsentamientos(ESPANA, "1900", true), { wrapper: envoltorio });
    await waitFor(() => expect(result.current.puntos).not.toBeNull());
    expect(result.current.puntos!.features.map((f) => [f.properties.nombre, f.properties.poblacion])).toEqual([
      ["Lugar 1", null], ["Lugar 2", 1002], ["z 1900", 1009],
    ]);
    expect(result.current.error).not.toBeNull();
    expect(result.current.cargando).toBe(false);
  });

  it.each([400, 404])("un %i de la población es un fallo, no «no hay dato»: no se guarda vacío y se vuelve a intentar", async (estado) => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    qc.setQueryData(consultaJerarquiaMundo("es").queryKey, MUNDO);
    poblacionFalla = true;
    estadoFallo = estado;
    const { result } = renderHook(() => useAsentamientos(ESPANA, "1900", true), { wrapper: envoltorio });
    await waitFor(() => expect(result.current.error).not.toBeNull());
    expect(result.current.puntos!.features.map((f) => [f.properties.nombre, f.properties.poblacion])).toEqual([
      ["Lugar 1", null], ["Lugar 2", 1002], ["z 1900", 1009],
    ]);
    // Nada guardado como respuesta: ni en la caché de /api/datos ni en lo que se sabe del año.
    expect(qc.getQueryCache().findAll({ queryKey: ["datos"] }).every((q) => q.state.data === undefined)).toBe(true);
    poblacionFalla = false;
    await act(async () => { await vi.advanceTimersByTimeAsync(31_000); });
    await waitFor(() => expect(result.current.puntos!.features[0]!.properties.poblacion).toBe(19000));
    expect(result.current.error).toBeNull();
  });

  it("tras un fallo de la población se vuelve a intentar sola (cada 30 s) y al volver a un encuadre que quedó sin ella", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    qc.setQueryData(consultaJerarquiaMundo("es").queryKey, MUNDO);
    poblacionFalla = true;
    const { result, rerender } = renderHook(({ v }: { v: VistaPuntos }) => useAsentamientos(v, "1900", true), {
      wrapper: envoltorio, initialProps: { v: ESPANA },
    });
    await waitFor(() => expect(result.current.error).not.toBeNull());
    expect(result.current.puntos!.features[0]!.properties.poblacion).toBeNull();
    poblacionFalla = false;
    await act(async () => { await vi.advanceTimersByTimeAsync(31_000); });
    await waitFor(() => expect(result.current.puntos!.features[0]!.properties.poblacion).toBe(19000));
    expect(result.current.error).toBeNull();

    // Otro encuadre (con un punto con serie que no se sabía) que se queda sin ella; se va a otro y vuelve
    // antes de los 30 s: se pide otra vez.
    poblacionFalla = true;
    extrasAhora = [1003];
    rerender({ v: { ...PANEO, zoom: 9.2 } });
    await waitFor(() => expect(result.current.error).not.toBeNull());
    poblacionFalla = false;
    rerender({ v: ESPANA });
    await waitFor(() => expect(result.current.error).toBeNull());
    rerender({ v: { ...PANEO, zoom: 9.2 } });
    await waitFor(() => expect(result.current.puntos!.features.at(-1)!.properties.poblacion).toBe(19000 + 1003));
    expect(result.current.puntos!.features[2]!.properties.clave).toBe("wikidata:Q12");
  });

  it("sin la respuesta del mundo espera (no pide la población sin saber dónde); si el mundo falla, los de serie sin cifra", async () => {
    const { result } = renderHook(({ v }: { v: VistaPuntos }) => useAsentamientos(v, "1900", true), {
      wrapper: envoltorio, initialProps: { v: ESPANA },
    });
    await act(async () => { await new Promise((r) => setTimeout(r, 20)); });
    expect(pedidas).toEqual([]);
    expect(result.current.puntos).toBeNull();
    // Llega el mundo: se pide todo.
    act(() => { qc.setQueryData(consultaJerarquiaMundo("es").queryKey, MUNDO); });
    await waitFor(() => expect(result.current.puntos).not.toBeNull());
    expect(datosPedidos().some((u) => u.includes(`cartografia=${CARTO}`))).toBe(true);

    // Con el mundo fallido (otra sesión): los puntos llegan, el de serie sin población.
    qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    pedidas = [];
    await qc.prefetchQuery({ queryKey: consultaJerarquiaMundo("es").queryKey, queryFn: () => Promise.reject(new Error("503")) });
    const r2 = renderHook(() => useAsentamientos(ESPANA, "1900", true), { wrapper: envoltorio });
    await waitFor(() => expect(r2.result.current.puntos).not.toBeNull());
    expect(datosPedidos()).toEqual([]);
    expect(r2.result.current.puntos!.features.map((f) => f.properties.poblacion)).toEqual([null, 1002, 1009]);
    // Y cuando el mundo vuelve, la población de la serie llega (no se queda lo de sin ella en la caché).
    act(() => { qc.setQueryData(consultaJerarquiaMundo("es").queryKey, MUNDO); });
    await waitFor(() => expect(r2.result.current.puntos!.features[0]!.properties.poblacion).toBe(19000));
    expect(datosPedidos()).toHaveLength(1);
  });

  it("inactivo (el mapa por áreas) no pide nada", async () => {
    qc.setQueryData(consultaJerarquiaMundo("es").queryKey, MUNDO);
    const { result } = renderHook(() => useAsentamientos(ESPANA, "1900", false), { wrapper: envoltorio });
    await act(async () => { await new Promise((r) => setTimeout(r, 20)); });
    expect(pedidas).toEqual([]);
    expect(result.current.puntos).toBeNull();
    expect(result.current.cargando).toBe(false);
  });
});
