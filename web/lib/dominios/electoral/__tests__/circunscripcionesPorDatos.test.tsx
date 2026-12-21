/**
 * LAS CIRCUNSCRIPCIONES POR `/api/datos` EN EL CLIENTE (fase 5, P9): la consulta de las circunscripciones
 * de una elección en una vuelta y un tier (`consultaResultadosCircunscripciones`) y sus dos clientes
 * además de la vista (`useEscanosPublicados`, `useCrossEleccionData` por circunscripciones), con las
 * respuestas de verdad como fixtures (`fixtures/circunscripciones/`):
 *
 *   · las sintéticas de `circunscripcionesDatosBd.test.ts` (una elección francesa a dos vueltas y otra
 *     con dos niveles de lista que se anidan), grabadas dentro de su transacción con ROLLBACK: `a` lo de
 *     `/api/results?nivel=circunscripcion`, `b` lo de `/api/datos`, `elecciones` la lista del catálogo;
 *   · `generales-2023-07-23-v1-t1.json`, la misma pareja de verdad grabada por HTTP (`a` de producción,
 *     `b` de la build del paso), con el modo en vivo de abajo.
 *
 * Mismas filas que la ruta vieja (el orden de los partidos empatados, el de `ordenDeEmpate`); la petición,
 * UNA por (elección, vuelta, tier) y con la clave de caché de siempre (las tres consultas la comparten).
 * Desde P11 (fase 5) `/api/results` no existe: sin la elección en la lista, o con un 451 de licencia, un
 * error (antes, la ruta vieja). La lista de elecciones sale del catálogo (`/api/catalogo`). El modo en
 * vivo (la ruta vieja contra `/api/datos`) se fue con ella; `a` queda como «lo de antes» grabado.
 */
import fs from "node:fs";
import path from "node:path";
import { renderHook, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { RespuestaDatos } from "@/lib/core/datos";
import { localeDelDocumento } from "@/lib/i18n";
import { useAppStore } from "@/lib/store";
import { useEscanosPublicados } from "@/lib/query/useEscanosPublicados";
import { useCrossEleccionData } from "@/lib/query/useCrossEleccionData";
import { consultaUbicaciones } from "@/lib/query/territorio/nivelServido";
import type { Eleccion } from "@/lib/types";
import { escanosPublicados } from "../escanosPublicados";
import { CARTOGRAFIA_ELECTORAL } from "../cartografia";
import { medidasDelResultado, urlDelResultado } from "../celdas";
import { consultaResultadosCircunscripciones } from "../circunscripciones";
import { CONSULTA_ELECCIONES } from "../tiempo";
import { desdeFilaPlana, type ResultadoAmbito, type ResultadosResponse } from "../tipos";

/** La respuesta grabada de la ruta vieja (en plano) con sus filas con el bloque en su ranura (P6d). */
const desdeRespuestaPlana = (r: ResultadosResponse): ResultadosResponse => ({ ...r, items: r.items.map(desdeFilaPlana) });
import { sembrarJerarquia } from "@/lib/__tests__/_jerarquia";
import { cuerpoCatalogoDeElecciones } from "./_catalogoDeElecciones";
import { plana } from "@/lib/__tests__/_bloque";

interface Fixture {
  elecciones: Eleccion[];
  a: ResultadosResponse;
  b: RespuestaDatos;
}

const DIR = path.join(__dirname, "fixtures", "circunscripciones");
const fixture = (nombre: string): Fixture => JSON.parse(fs.readFileSync(path.join(DIR, `${nombre}.json`), "utf8")) as Fixture;
const ubicacionesGrabadas = (token: string) =>
  JSON.parse(fs.readFileSync(path.join(__dirname, "..", "..", "..", "__tests__", "fixtures", "api", `ubicaciones__ambito=${token.replace(":", "_")}.json`), "utf8")) as unknown;

const V2 = "zz-prueba-vueltas-2099-06-11";
const T2 = "zz-prueba-tiers-2099-06-18";
const GENERALES = "generales-2023-07-23";
const NIVEL = CARTOGRAFIA_ELECTORAL.nivel;

/** Las parejas grabadas: (nombre de la fixture, elección, vuelta, tier). */
const PAREJAS = [
  [`${V2}-v1-t1`, V2, 1, 1],
  [`${V2}-v2-t1`, V2, 2, 1],
  [`${T2}-v1-t1`, T2, 1, 1],
  [`${T2}-v1-t2`, T2, 1, 2],
  [`${GENERALES}-v1-t1`, GENERALES, 1, 1],
] as const;

// ─── La red doblada ─────────────────────────────────────────────────────────────

type Servir = (u: URL) => { status: number; cuerpo: unknown } | null;

/** Una URL como se anota: sin `gv=` y con la consulta serializada siempre igual. */
function normalizada(s: string): URL {
  const u = new URL(s, "http://doble");
  u.searchParams.delete("gv");
  return u;
}

/** `fetch` sirve con `servir` y anota lo pedido (ruta y consulta, sin `gv=`). */
function instalar(servir: Servir): string[] {
  const pedidas: string[] = [];
  vi.stubGlobal("fetch", vi.fn(async (entrada: RequestInfo | URL) => {
    const u = normalizada(String(entrada instanceof Request ? entrada.url : entrada));
    pedidas.push(`${u.pathname}${u.search}`);
    const r = servir(u);
    return new Response(JSON.stringify(r?.cuerpo ?? { error: "sin doble" }), { status: r?.status ?? 404, headers: { "content-type": "application/json" } });
  }));
  return pedidas;
}

/** La red de unas fixtures: el catálogo (la lista de elecciones), las ubicaciones del país y `/api/datos`. */
function redDe(fs_: readonly Fixture[], opciones: { datos451?: boolean } = {}): Servir {
  const elecciones = fs_[0]!.elecciones;
  return (u) => {
    if (u.pathname === "/api/catalogo") return { status: 200, cuerpo: cuerpoCatalogoDeElecciones(elecciones) };
    if (u.pathname === "/api/ubicaciones" && !u.searchParams.get("nivel")) {
      return { status: 200, cuerpo: ubicacionesGrabadas(u.searchParams.get("ambito") ?? "") };
    }
    if (u.pathname === "/api/datos") {
      if (opciones.datos451) return { status: 451, cuerpo: { error: "licencia" } };
      const f = fs_.find((x) => `/api/datos${u.search}` === urlDeDatos(x));
      return f ? { status: 200, cuerpo: f.b } : null;
    }
    return null;
  };
}

/** La URL de `/api/datos` que tiene que pedir el cliente para una fixture. */
function urlDeDatos(f: Fixture): string {
  const e = f.elecciones.find((x) => x.id === f.a.eleccion.id)!;
  const u = normalizada(
    urlDelResultado({
      jurisdiccion: e.jurisdiccion_id!, vuelta: f.a.vuelta!, tier: f.a.tier!, fecha: e.fecha, nivel: NIVEL,
      ambito: e.pais_clave!, cartografia: cartografiaDe(e.pais_clave!), sinParticipacion: true,
    }),
  );
  return `${u.pathname}${u.search}`;
}

const cartografiaDe = (token: string) => (ubicacionesGrabadas(token) as { cartografia: { id: string } }).cartografia.id;

const nuevoCliente = () => new QueryClient({ defaultOptions: { queries: { retry: false } } });

/** Una fila con sus partidos en un orden fijo (votos y sigla): lo que no depende del desempate. */
function sinEmpates(f: ResultadoAmbito) {
  const p = plana(f);
  const partidos = [...p.partidos].sort((a, b) => b.votos - a.votos || (a.sigla < b.sigla ? -1 : a.sigla > b.sigla ? 1 : 0));
  const top = partidos[0]?.votos;
  return { ...p, partidos, ganador: p.ganador && p.ganador.votos === top ? "empate o ganador" : p.ganador };
}

afterEach(() => {
  vi.unstubAllGlobals();
});

// ─── La consulta ────────────────────────────────────────────────────────────────

describe("consultaResultadosCircunscripciones por /api/datos", () => {
  it("las fixtures son de verdad: las sintéticas y la general", () => {
    for (const [nombre] of PAREJAS) expect(fs.existsSync(path.join(DIR, `${nombre}.json`)), nombre).toBe(true);
  });

  it.each(PAREJAS)("%s: mismas filas que /api/results, en UNA petición a /api/datos", async (nombre, id, vuelta, tier) => {
    const f = fixture(nombre);
    const pedidas = instalar(redDe([f]));
    const client = nuevoCliente();
    const pais = f.elecciones.find((e) => e.id === id)!.pais_clave!;
    // Lo que la app ya tiene: la lista de elecciones y las ubicaciones del país.
    await client.prefetchQuery(CONSULTA_ELECCIONES);
    await client.prefetchQuery(consultaUbicaciones(pais, null, localeDelDocumento()));
    const desde = pedidas.length;
    const r = await client.fetchQuery(consultaResultadosCircunscripciones(id, vuelta, tier));
    expect(pedidas.slice(desde)).toEqual([urlDeDatos(f)]);
    expect(r.vuelta).toBe(vuelta);
    expect(r.tier).toBe(tier);
    expect(r.nivel).toBe("circunscripcion");
    expect(r.items.map((x) => [x.id, x.clave, x.nombre])).toEqual(f.a.items.map((x) => [x.id, x.clave, x.nombre]));
    expect(r.items.map(sinEmpates)).toEqual(f.a.items.map(sinEmpates));
    // Sin empates en cabeza en estas fixtures: el ganador es el mismo en todas.
    expect(r.items.map((x) => plana(x).ganador)).toEqual(f.a.items.map((x) => plana(x).ganador));
    // Sin la participación: la ruta vieja no la servía.
    expect(r.items.every((x) => plana(x).participacion === null)).toBe(true);
    // La entidad no viaja como campo aparte (la ruta vieja tampoco la servía): solo como `id`.
    expect(r.items.some((x) => "entidad_id" in x)).toBe(false);
  });

  it("pide solo los votos, los escaños y la magnitud, con la vuelta y el tier como dimensiones", () => {
    const m = medidasDelResultado({ jurisdiccion: "FR-AN", vuelta: 2, tier: 1, sinParticipacion: true });
    expect(m.map((x) => x.indicador)).toEqual(["votos", "escanos", "escanos_en_juego"]);
    expect(m.every((x) => x.dimensiones?.vuelta === "2" && x.dimensiones?.tier === "1" && x.dimensiones?.jurisdiccion === "FR-AN")).toBe(true);
  });

  it("con un 451 de licencia, un error (P11: antes, la ruta vieja, que no miraba licencias)", async () => {
    const f = fixture(`${V2}-v1-t1`);
    const pedidas = instalar(redDe([f], { datos451: true }));
    await expect(nuevoCliente().fetchQuery(consultaResultadosCircunscripciones(V2, 1, 1))).rejects.toThrow();
    expect(pedidas.filter((u) => u.startsWith("/api/datos"))).toHaveLength(1);
  });

  it("una elección que no está en la lista: un error, sin pedir el resultado (P11: antes, la ruta vieja)", async () => {
    const f = fixture(`${V2}-v1-t1`);
    const pedidas = instalar(redDe([{ ...f, elecciones: [] }]));
    await expect(nuevoCliente().fetchQuery(consultaResultadosCircunscripciones(V2, 1, 1))).rejects.toThrow();
    expect(pedidas.some((u) => u.startsWith("/api/datos"))).toBe(false);
  });

  it("un error de /api/datos que no es de licencia se ve", async () => {
    const f = fixture(`${V2}-v1-t1`);
    const servir = redDe([f]);
    instalar((u) => (u.pathname === "/api/datos" ? { status: 500, cuerpo: {} } : servir(u)));
    await expect(nuevoCliente().fetchQuery(consultaResultadosCircunscripciones(V2, 1, 1))).rejects.toThrow();
  });
});

// ─── Los clientes ───────────────────────────────────────────────────────────────

describe("useEscanosPublicados y useCrossEleccionData: la misma caché, una petición por (vuelta, tier)", () => {
  let qc: QueryClient;
  const wrapper = ({ children }: { children: ReactNode }) => <QueryClientProvider client={qc}>{children}</QueryClientProvider>;

  beforeEach(() => {
    qc = nuevoCliente();
    sembrarJerarquia(qc);
    useAppStore.setState({ eleccionId: V2, nivel: NIVEL, vuelta: 1, tier: 1, drillPath: [] });
  });

  it("dos vueltas: los escaños publicados de las dos, como con las respuestas de la ruta vieja", async () => {
    const fs_ = [fixture(`${V2}-v1-t1`), fixture(`${V2}-v2-t1`)];
    const pedidas = instalar(redDe(fs_));
    const e = fs_[0]!.elecciones.find((x) => x.id === V2)!;
    const { result } = renderHook(() => ({ esc: useEscanosPublicados(e), cross: useCrossEleccionData([V2]) }), { wrapper });
    await waitFor(() => expect(result.current.esc.escanos).not.toBeNull());
    await waitFor(() => expect(result.current.cross.loading).toBe(false));
    expect(result.current.esc.escanos).toEqual(escanosPublicados(fs_.map((f) => desdeRespuestaPlana(f.a).items), e.escanos_totales));
    const datos = pedidas.filter((u) => u.startsWith("/api/datos")).sort();
    expect(datos).toEqual(fs_.map(urlDeDatos).sort());
    // La comparación con la vista (su vuelta y su tier): las filas de la v1, por su código.
    expect([...(result.current.cross.ctx.get(V2)?.keys() ?? [])]).toEqual(["22", "29", "35", "56"]);
  });

  it("dos niveles de lista que se anidan: el tier 2 sin la que contiene a las otras", async () => {
    useAppStore.setState({ eleccionId: T2, vuelta: 1, tier: 2 });
    const fs_ = [fixture(`${T2}-v1-t1`), fixture(`${T2}-v1-t2`)];
    const pedidas = instalar(redDe(fs_));
    const e = fs_[0]!.elecciones.find((x) => x.id === T2)!;
    const { result } = renderHook(
      () => ({ esc: useEscanosPublicados(e), cross: useCrossEleccionData([T2], { nivel: NIVEL, vuelta: 1, tier: 2 }) }),
      { wrapper },
    );
    await waitFor(() => expect(result.current.esc.listas).not.toBeNull());
    await waitFor(() => expect(result.current.cross.loading).toBe(false));
    expect(result.current.esc.listas).toEqual(fs_.map((f) => desdeRespuestaPlana(f.a).items));
    expect([...(result.current.cross.ctx.get(T2)?.keys() ?? [])]).toEqual(["29", "56"]);
    expect(pedidas.filter((u) => u.startsWith("/api/datos")).sort()).toEqual(fs_.map(urlDeDatos).sort());
  });

  it("una elección española no pide circunscripciones en useEscanosPublicados (como hoy)", async () => {
    const f = fixture(`${GENERALES}-v1-t1`);
    const pedidas = instalar(redDe([f]));
    const e = f.elecciones.find((x) => x.id === GENERALES)!;
    const { result } = renderHook(() => useEscanosPublicados(e), { wrapper });
    await new Promise((r) => setTimeout(r, 30));
    expect(result.current.escanos).toBeNull();
    expect(pedidas.some((u) => u.startsWith("/api/datos"))).toBe(false);
  });
});
