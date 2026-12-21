// EL TRANSPORTE DEL PUNTO ÚNICO (fase 4, D6a): `useIndicadorData` pide `/api/datos` con el ámbito y la
// cartografía de la escalera de la vista y entrega la forma de siempre (`aRespuestaIndicadores`). Lo que
// fija, con la red doblada (las respuestas grabadas de `/api/ubicaciones` y el puente de `_redDoble.ts`):
//   · dónde se pide cada nivel (`dondeDeLaVista`): la escalera de España en su ámbito y su cartografía,
//     el resto en el mundo (`mundo:WLD`) y su cartografía de defecto; nada sin la respuesta del mundo;
//   · la clave de caché única `["datos", urlDatos(p)]` (la expresión por defecto, plegada: la escrita y la
//     implícita son una entrada) y UNA petición por medida y nivel, la pregunta tal cual;
//   · el puente con la ruta vieja: si una Serie ya pidió `/api/indicadores` de esa pregunta, el mapa no
//     pide nada; lo pedido por `/api/datos` queda también en la clave vieja (no se pide dos veces);
//   · un 400 o un 404 de `/api/datos` es la respuesta vacía de hoy (sin reintentar); un 503 se reintenta
//     tras su `Retry-After`; el 451 no se reintenta;
//   · con la jerarquía caída, la ruta vieja como siempre;
//   · `useCeldasDatos` (§ 2 del plan) lee la MISMA caché: con el eje de la vista no pide nada más.

import { act, renderHook, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { useRef, type ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useAppStore } from "@/lib/store";
import { leerPeticion, urlDatos } from "@/lib/core/datos";
import {
  ErrorHttp,
  esperaIndicador,
  pedirDatos,
  reintentarIndicador,
  segundosDeRetryAfter,
  useIndicadorData,
} from "@/lib/query/useIndicadorData";
import { dondeDeLaVista, TOKEN_MUNDO } from "@/lib/query/datosVista";
import { useCeldasDatos } from "@/lib/query/territorio/useCeldas";
import { claveDato, type IndicadorReq } from "@/lib/query/evaluateQuery";
import type { RespuestaUbicaciones } from "@/lib/territorios/ubicaciones";
import { instalarRedDoble, responder, trasCalma } from "./_redDoble";
import { CASOS, INICIAL, aplicarCaso } from "./_casosPuntoUnico";

const TOTAL = { normalizacion: "total" };
const POB: IndicadorReq[] = [{ codigo: "poblacion", dimensiones: TOTAL }];
const CLAVE = claveDato(POB[0]!);

function conDato(url: string): { status: number; cuerpo: unknown } | null {
  const u = new URL(url, "http://doble");
  if (u.pathname !== "/api/indicadores" || !u.searchParams.has("indicador") || u.searchParams.get("catalogo") === "1") return responder(url);
  return {
    status: 200,
    cuerpo: {
      items: [{ clave: "id:7", entidad_id: 7, valor: 42 }],
      periodo: u.searchParams.get("periodo") ?? "2021",
      licencia: { fuente: "doble", redistribuible: true, derivable: true, comercial: true, copyleft: false, clasificacion: "evidencia" },
    },
  };
}

let qc: QueryClient;
const wrapper = ({ children }: { children: ReactNode }) => <QueryClientProvider client={qc}>{children}</QueryClientProvider>;

beforeEach(() => {
  useAppStore.setState(INICIAL, true);
  qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
});
afterEach(() => {
  vi.unstubAllGlobals();
  qc.clear();
  useAppStore.setState(INICIAL, true);
});

const caso = (prefijo: string) => CASOS.find((c) => c.id.startsWith(prefijo) && c.indicador?.codigo === "poblacion" && !c.fuenteFronteras && !c.drillPath)!;
const deDatos = (pedidas: string[]) => pedidas.filter((u) => u.startsWith("/api/datos?"));
const leida = (u: string) => {
  const l = leerPeticion(u);
  if (!l.ok) throw new Error(u);
  return l.peticion;
};

function montar(reqs: IndicadorReq[] = POB) {
  return renderHook(() => useIndicadorData(useRef(reqs).current), { wrapper });
}

describe("dondeDeLaVista", () => {
  const mundo = (propios: RespuestaUbicaciones["ambitosPropios"]): RespuestaUbicaciones =>
    ({ ambito: null, cartografia: { id: "carto_mundo", conFecha: false }, niveles: [], ubicaciones: [], ambitosPropios: propios }) as RespuestaUbicaciones;

  it("sin la respuesta del mundo, o con un ámbito propio sin sus niveles, no se sabe (null)", () => {
    expect(dondeDeLaVista("pais", null, null)).toBeNull();
    expect(dondeDeLaVista("pais", mundo([{ clave: "id:5", cartografia: "propia" }]), null)).toBeNull();
  });

  it("lo que no es de un ámbito propio, en el mundo y su cartografía (o la elegida)", () => {
    expect(dondeDeLaVista("pais", mundo([]), null)).toEqual({ ambito: TOKEN_MUNDO, cartografia: "carto_mundo", nivel: "pais" });
    expect(dondeDeLaVista("adm1", mundo([]), "otra")).toEqual({ ambito: TOKEN_MUNDO, cartografia: "otra", nivel: "adm1" });
  });
});

describe("useIndicadorData por /api/datos", () => {
  it("la escalera de España se pide en su ámbito y su cartografía; una petición por medida y nivel; la clave `[datos, url]`", async () => {
    aplicarCaso(caso("provincia"));
    const red = instalarRedDoble(conDato);
    const { result } = montar();
    await trasCalma(qc);
    const pedidas = deDatos(red.pedidas());
    expect(pedidas).toHaveLength(1);
    const p = leida(pedidas[0]!);
    // Se pide la pregunta tal cual (con la expresión por defecto escrita, como hoy); la clave de la caché
    // es la de la pregunta sin ella (`claveEfectiva`): la escrita y la implícita son una sola entrada.
    expect(p).toMatchObject({ ambito: "id:281531", cartografia: "ign_es", nivel: "provincia", medidas: [{ indicador: "poblacion", dimensiones: { normalizacion: "total" } }] });
    const plegada = { ...p, medidas: [{ indicador: "poblacion" }] };
    expect(qc.getQueryData(["datos", urlDatos(plegada)])).toMatchObject({ v: 1 });
    expect(qc.getQueryData(["datos", urlDatos(p)])).toBeUndefined();
    // La forma de siempre, por la entidad.
    expect(result.current.byCodigo.get(CLAVE)?.get("id:7")).toBe(42);
    expect(result.current.periodoByCodigo.get(CLAVE)).toBe("2021");
  });

  it("la expresión por defecto escrita (el mapa) y la implícita (el Inspector): UNA petición, la del primero, tal cual", async () => {
    aplicarCaso(caso("provincia"));
    const red = instalarRedDoble(conDato);
    const IMPLICITA: IndicadorReq[] = [{ codigo: "poblacion" }];
    const { result } = renderHook(() => {
      const mapa = useIndicadorData(useRef(POB).current);
      const inspector = useIndicadorData(useRef(IMPLICITA).current);
      return { mapa, inspector };
    }, { wrapper });
    await trasCalma(qc);
    const pedidas = deDatos(red.pedidas());
    expect(pedidas).toHaveLength(1);
    expect(leida(pedidas[0]!).medidas).toEqual([{ indicador: "poblacion", dimensiones: TOTAL }]);
    expect(result.current.inspector.byCodigo.get(claveDato(IMPLICITA[0]!))?.get("id:7")).toBe(42);
  });

  it("el mundo (y lo que no es de un ámbito propio), en `mundo:WLD` con la cartografía del mundo", async () => {
    aplicarCaso(caso("pais"));
    const red = instalarRedDoble(conDato);
    montar();
    await trasCalma(qc);
    const [u] = deDatos(red.pedidas());
    expect(leida(u!)).toMatchObject({ ambito: TOKEN_MUNDO, nivel: "pais", completar: true });
    expect(leida(u!).cartografia).toBe((responder("/api/ubicaciones?nivel=0&campos=padre&propios=2")!.cuerpo as RespuestaUbicaciones).cartografia.id);
  });

  it("el puente: si la ruta vieja ya tiene la pregunta (una Serie), no se pide nada; lo pedido queda también en la clave vieja", async () => {
    aplicarCaso(caso("provincia"));
    const red = instalarRedDoble(conDato);
    const primero = montar();
    await trasCalma(qc);
    expect(deDatos(red.pedidas())).toHaveLength(1);
    const viejas = qc.getQueryCache().findAll({ queryKey: ["indicador"] }).filter((q) => q.state.data !== undefined);
    expect(viejas).toHaveLength(1);
    expect(viejas[0]!.state.data).toMatchObject({ items: [{ clave: "id:7", entidad_id: 7, valor: 42 }], periodo: "2021" });
    // El punto único sigue en su clave (la que él dejó en la vieja no la elige).
    expect(qc.getQueryCache().findAll({ queryKey: ["datos"] }).filter((q) => q.getObserversCount() > 0)).toHaveLength(1);
    expect(viejas[0]!.getObserversCount()).toBe(0);
    primero.unmount();
    // Otra caché con solo la clave vieja (la de una Serie): el punto único la usa y no pide nada.
    const datosViejos = viejas[0]!.state.data;
    const claveVieja = viejas[0]!.queryKey;
    qc.clear();
    qc.setQueryData(claveVieja, structuredClone(datosViejos));
    red.olvidar();
    const { result } = montar();
    await trasCalma(qc);
    expect(red.pedidas().filter((u) => u.startsWith("/api/datos") || u.startsWith("/api/indicadores?indicador"))).toEqual([]);
    expect(result.current.byCodigo.get(CLAVE)?.get("id:7")).toBe(42);
  });

  it("un 404 de `/api/datos` (un indicador que no existe) es la respuesta vacía de hoy, sin reintentar ni error", async () => {
    aplicarCaso(caso("provincia"));
    const red = instalarRedDoble((url) => (url.startsWith("/api/indicadores?") && url.includes("indicador=no_existe") ? { status: 404, cuerpo: { error: "not_found" } } : conDato(url)));
    const { result } = montar([{ codigo: "no_existe" }]);
    await trasCalma(qc);
    expect(deDatos(red.pedidas())).toHaveLength(1);
    expect(result.current.errorByCodigo?.size ?? 0).toBe(0);
    expect(result.current.byCodigo.get("no_existe")).toEqual(new Map());
    expect(result.current.periodoByCodigo.get("no_existe")).toBeNull();
  });

  it("con la jerarquía caída, la ruta vieja como siempre (el dato no depende en silencio de ella)", async () => {
    aplicarCaso(caso("provincia"));
    const red = instalarRedDoble((url) => (url.startsWith("/api/ubicaciones") ? { status: 404, cuerpo: {} } : conDato(url)));
    montar();
    await trasCalma(qc);
    expect(deDatos(red.pedidas())).toEqual([]);
    expect(red.pedidas().some((u) => u.startsWith("/api/indicadores?") && u.includes("indicador=poblacion"))).toBe(true);
  });
});

describe("reintentos", () => {
  it("`Retry-After` manda en la espera; sin él, la exponencial de React Query; un 451 no se reintenta", () => {
    expect(segundosDeRetryAfter("5")).toBe(5);
    expect(segundosDeRetryAfter(" 12 ")).toBe(12);
    expect(segundosDeRetryAfter("Wed, 21 Oct 2015 07:28:00 GMT")).toBeNull();
    expect(segundosDeRetryAfter(null)).toBeNull();
    expect(esperaIndicador(0, new ErrorHttp(503, "/x", 5))).toBe(5000);
    expect(esperaIndicador(2, new ErrorHttp(503, "/x", 1))).toBe(1000);
    expect(esperaIndicador(0, new ErrorHttp(500, "/x"))).toBe(1000);
    expect(esperaIndicador(3, new Error("red"))).toBe(8000);
    expect(esperaIndicador(9, new Error("red"))).toBe(30000);
    expect(reintentarIndicador(0, new ErrorHttp(451, "/x"))).toBe(false);
    expect(reintentarIndicador(0, new ErrorHttp(503, "/x", 5))).toBe(true);
    expect(reintentarIndicador(3, new ErrorHttp(503, "/x", 5))).toBe(false);
  });

  it("`pedirDatos`: 400 y 404 son respuestas; un 503 lanza con su `Retry-After`; un 451, con su estado", async () => {
    const respuesta = (status: number, cabeceras: Record<string, string> = {}) =>
      vi.fn(async () => new Response(JSON.stringify({ v: 1 }), { status, headers: cabeceras }));
    vi.stubGlobal("fetch", respuesta(404));
    expect(await pedirDatos("/api/datos?x")).toEqual({ error: 404 });
    vi.stubGlobal("fetch", respuesta(400));
    expect(await pedirDatos("/api/datos?x")).toEqual({ error: 400 });
    vi.stubGlobal("fetch", respuesta(503, { "Retry-After": "5" }));
    await expect(pedirDatos("/api/datos?x")).rejects.toMatchObject({ status: 503, reintentarTras: 5 });
    vi.stubGlobal("fetch", respuesta(451));
    await expect(pedirDatos("/api/datos?x")).rejects.toMatchObject({ status: 451, reintentarTras: null });
    vi.stubGlobal("fetch", respuesta(200));
    expect(await pedirDatos("/api/datos?x")).toEqual({ v: 1 });
  });

  it("un 503 con `Retry-After` se reintenta tras esa espera y llega el dato", async () => {
    aplicarCaso(caso("provincia"));
    let fallos = 1;
    instalarRedDoble((url) => {
      if (url.startsWith("/api/indicadores?") && url.includes("indicador=poblacion") && fallos > 0) {
        fallos--;
        return { status: 503, cuerpo: { error: "bd_no_disponible" } };
      }
      return conDato(url);
    });
    // Con reintentos (los del punto único, no los del cliente de los tests) y una espera corta.
    qc = new QueryClient();
    const orig = globalThis.fetch;
    vi.stubGlobal("fetch", vi.fn(async (u: RequestInfo | URL) => {
      const r = await orig(u);
      if (r.status !== 503) return r;
      return new Response(await r.text(), { status: 503, headers: { "Retry-After": "0" } });
    }));
    const { result } = montar();
    await waitFor(() => expect(result.current.byCodigo.get(CLAVE)?.get("id:7")).toBe(42), { timeout: 5000 });
  });
});

describe("useCeldasDatos (§ 2 del plan)", () => {
  it("con el eje de la vista lee la caché del punto único (ninguna petición más) y da las celdas por ubicación", async () => {
    aplicarCaso(caso("provincia"));
    const red = instalarRedDoble(conDato);
    // Cada `fetch` a `/api/datos`, con repetidas (`pedidas()` las junta).
    const alDoble = globalThis.fetch;
    let llamadas = 0;
    vi.stubGlobal("fetch", vi.fn((u: RequestInfo | URL) => {
      if (String(u).startsWith("/api/datos?")) llamadas++;
      return alDoble(u);
    }));
    const medidas = [{ kind: "indicador" as const, codigo: "poblacion", dimensiones: TOTAL }];
    const { result } = renderHook(
      () => {
        useIndicadorData(useRef(POB).current);
        return useCeldasDatos({ medidas: useRef(medidas).current, eje: "vista" });
      },
      { wrapper },
    );
    await trasCalma(qc);
    expect(deDatos(red.pedidas())).toHaveLength(1);
    expect(llamadas).toBe(1);
    expect(result.current.cargando).toBe(false);
    expect(result.current.medidas).toHaveLength(1);
    const filas = result.current.filasDe();
    expect(filas).toHaveLength(1);
    expect(filas[0]).toMatchObject({ clave: "id:7", entidad: 7, nivel: "provincia" });
    expect(Object.values(filas[0]!.valores)[0]).toMatchObject({ v: 42 });
    // La misma lista mientras no cambie nada.
    expect(result.current.filasDe()).toBe(filas);
  });

  it("con `{ n }`, una ventana hasta el tiempo de la vista (una petición por medida)", async () => {
    aplicarCaso(caso("provincia"));
    const red = instalarRedDoble(conDato);
    const medidas = [{ kind: "indicador" as const, codigo: "poblacion", dimensiones: TOTAL }];
    renderHook(() => useCeldasDatos({ medidas: useRef(medidas).current, eje: { n: 5 } }), { wrapper });
    await trasCalma(qc);
    const pedidas = deDatos(red.pedidas());
    expect(pedidas).toHaveLength(1);
    expect(leida(pedidas[0]!).eje).toEqual({ tipo: "ventana", hasta: { anio: null, instante: null }, n: 5 });
    act(() => useAppStore.getState().setDato({ periodo: "2020" }));
    await trasCalma(qc);
    expect(deDatos(red.pedidas()).map((u) => leida(u).eje)).toContainEqual({ tipo: "ventana", hasta: { anio: 2020, instante: null }, n: 5 });
  });
});

describe("sin serie en el nivel (`sinSerieEnOtroAnio`)", () => {
  /** Lo que da el servidor de una medida sin ninguna serie en el nivel, en un año. */
  const sinSerie = (url: string) => {
    const p = leida(url);
    const anio = p.eje.tipo === "corte" ? p.eje.tiempo.anio : null;
    const fuente = { sourceId: "wb", dataset: "wb", nombre: "WB", vintage: null, servible: true };
    return {
      v: 1, periodos: [], ubicaciones: [], series: [],
      medidas: [{
        clave: "x", pedida: p.medidas[0], indicador: p.medidas[0]!.indicador, dimensiones: {}, estado: "sin_serie_en_nivel",
        porNivel: {
          [p.nivel!]: {
            estado: "sin_serie_en_nivel", frecuencia: null, anioServido: null, periodoServido: null, cobertura: [],
            resolucion: anio !== null ? { [anio]: { anio, usada: null, preferida: fuente, explicita: false, sustitucion: null, alternativas: [], sinDato: true } } : {},
            hoy: { licencia: { fuente: "wb", redistribuible: true, derivable: true, comercial: true, copyleft: false, clasificacion: "evidencia" } },
          },
        },
      }],
      filas: { s: [], p: [], v: [] },
    };
  };

  it("al mover el año, lo que no tiene serie en el nivel no se vuelve a pedir y se ve igual (la resolución del año)", async () => {
    aplicarCaso(caso("provincia"));
    useAppStore.getState().setDato({ periodo: "2020" });
    instalarRedDoble(conDato);
    const alDoble = globalThis.fetch;
    const deSuperficie: string[] = [];
    vi.stubGlobal("fetch", vi.fn(async (u: RequestInfo | URL) => {
      const url = String(u);
      if (url.startsWith("/api/datos?") && leida(url).medidas[0]!.indicador === "superficie") {
        deSuperficie.push(url);
        return new Response(JSON.stringify(sinSerie(url)), { status: 200 });
      }
      return alDoble(u);
    }));
    const reqs: IndicadorReq[] = [{ codigo: "superficie", periodo: "2020" }];
    const { result, rerender } = renderHook(({ r }) => useIndicadorData(r), { wrapper, initialProps: { r: reqs } });
    await trasCalma(qc);
    expect(deSuperficie).toHaveLength(1);
    const clave = claveDato(reqs[0]!);
    expect(result.current.resolucionByCodigo.get(clave)).toMatchObject({ anio: 2020, sinDato: true, preferida: { sourceId: "wb" } });
    for (const periodo of ["2021", "2019", "2021-M06"]) {
      rerender({ r: [{ codigo: "superficie", periodo }] });
      await trasCalma(qc);
      const anio = Number(periodo.slice(0, 4));
      // Lo mismo que habría dicho el servidor de ese año.
      expect(result.current.resolucionByCodigo.get(clave)).toEqual({ ...sinSerie(deSuperficie[0]!).medidas[0]!.porNivel.provincia!.resolucion[2020], anio });
      expect(result.current.periodoByCodigo.get(clave)).toBe(periodo);
      expect(result.current.licenciasByCodigo.get(clave)).toBeUndefined();
      expect(result.current.fuenteResueltaByCodigo?.get(clave)).toBe("wb");
    }
    expect(deSuperficie).toHaveLength(1);
    // Sin año (lo último), se pide: no es la misma pregunta.
    rerender({ r: [{ codigo: "superficie" }] });
    await trasCalma(qc);
    expect(deSuperficie).toHaveLength(2);
  });
});

