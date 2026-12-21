/**
 * EL RESULTADO DEL PUNTO ÚNICO POR `/api/datos` (fase 5, P6a2; P11): las filas que devuelve la consulta
 * del resultado (`consultaResultadosPorClave`, la que piden `useTerritoryData`, su base electoral y todo
 * lo que comparte su caché) frente a las que daba `/api/results` con los MISMOS datos (lo grabado por
 * P6a1 en `fixtures/celdas`: «lo de antes», re-clavado con `porSuClave` como hacía la consulta):
 * `/api/datos` en una petición (`urlDelResultado`) con la identidad de `/api/ubicaciones` del nivel o de
 * la geometría ya pedida, y `filasDeCeldas`.
 *
 * Iguales campo a campo salvo (1) `id` (antes el id de la tabla geo de cada nivel; con las celdas, la
 * entidad: no lo enseña nadie) y (2) el orden de partidos empatados a votos, que con las celdas es el
 * del desempate estable y provisional de `ordenDeEmpate` (antes, el de la consulta, sin regla): si el
 * empate es en cabeza puede cambiar el ganador (decisión 25 del dueño, abierta; lo que daba la ruta vieja
 * en las 10 generales está congelado en `fixtures/celdas/empates-cabeza-results.tsv.gz`: 9.736 filas, una
 * por unidad empatada y forma de pedirla; 1.422 de municipios, 4.785 de secciones, 3.529 de mesas, ninguna
 * de provincias).
 *
 * `/api/results` y `/api/elections` se borraron en P11: el diferencial en vivo de las dos rutas
 * se fue con ellas; la lista de elecciones sale del
 * catálogo (`/api/catalogo`).
 */
import fs from "node:fs";
import path from "node:path";
import { isDeepStrictEqual } from "node:util";
import type { Eleccion } from "@/lib/types";
import { QueryClient } from "@tanstack/react-query";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { AmbitoRef } from "@/lib/core/ambitoPeticion";
import type { RespuestaDatos } from "@/lib/core/datos";
import { localeDelDocumento } from "@/lib/i18n";
import type { BBox } from "@/lib/core/bbox";
import { consultaGeomEnBbox, consultaGeomNivel, consultaUbicaciones } from "@/lib/query/territorio/nivelServido";
import { consultaResultadosPorClave } from "../baseProvincial";
import { porSuClave } from "@/lib/query/territorio/porClave";
import { CONSULTA_ELECCIONES } from "../tiempo";
import { cuerpoCatalogoDeElecciones } from "./_catalogoDeElecciones";
import type { BloqueElectoral, ResultadoAmbito, ResultadosResponse } from "../tipos";
import { plana } from "@/lib/__tests__/_bloque";

// ─── La comparación ─────────────────────────────────────────────────────────────

/** El bloque con los partidos empatados en un orden fijo (votos y sigla), para ver si solo difiere eso. */
function sinOrdenDeEmpates<T extends BloqueElectoral>(x: T): T {
  const partidos = [...x.partidos].sort((a, b) => b.votos - a.votos || (a.sigla < b.sigla ? -1 : a.sigla > b.sigla ? 1 : 0));
  return { ...x, partidos, ganador: x.ganador ? { ...x.ganador, sigla: "", color: "", escanos: 0, pct: 0 } : null };
}

interface Empate {
  entidad: number | null;
  /** Las siglas empatadas en cabeza, en orden alfabético. */
  empatados: string;
  clave: string;
  nombre: string;
  codigo: string;
  antes: string;
  despues: string;
  votos: number;
}

interface Comparacion {
  filas: number;
  /** Filas distintas en algo más que el `id` y el orden de un empate. */
  diferencias: string[];
  /** Filas cuyo `id` cambia (todas: ver la cabecera). */
  ids: number;
  /** Filas que solo difieren en el orden de partidos empatados. */
  empates: number;
  /** De ellas, las que cambian de ganador: un empate EXACTO en cabeza (se comprueba). */
  ganador: Empate[];
  /** Todas las filas con un empate exacto en cabeza (cambie o no el ganador). */
  cabeza: Empate[];
}

function empate(a: ResultadoAmbito, b: ResultadoAmbito): Empate {
  const top = plana(a).partidos[0]?.votos ?? 0;
  return {
    entidad: a.entidad_id ?? null, empatados: plana(a).partidos.filter((p) => p.votos === top).map((p) => p.sigla).sort().join("+"),
    clave: a.clave, nombre: a.nombre, codigo: a.codigoMostrar?.codigo ?? "",
    antes: plana(a).ganador?.sigla ?? "", despues: plana(b).ganador?.sigla ?? "", votos: plana(a).ganador?.votos ?? 0,
  };
}

function comparar(vieja: readonly ResultadoAmbito[], nueva: readonly ResultadoAmbito[]): Comparacion {
  const c: Comparacion = { filas: vieja.length, diferencias: [], ids: 0, empates: 0, ganador: [], cabeza: [] };
  if (vieja.length !== nueva.length) c.diferencias.push(`filas: ${vieja.length} hoy, ${nueva.length} con celdas`);
  const n = Math.min(vieja.length, nueva.length);
  for (let i = 0; i < n; i++) {
    const { id: idA, ...a } = plana(vieja[i]!);
    const { id: idB, ...b } = plana(nueva[i]!);
    if (idA !== idB) c.ids++;
    const [p0, p1] = plana(vieja[i]!).partidos;
    if (p0 && p1 && p0.votos > 0 && p0.votos === p1.votos) c.cabeza.push(empate(vieja[i]!, nueva[i]!));
    if (isDeepStrictEqual(a, b)) continue;
    if (isDeepStrictEqual(sinOrdenDeEmpates(a), sinOrdenDeEmpates(b))) {
      c.empates++;
      if (a.ganador?.sigla !== b.ganador?.sigla) {
        // Un empate EXACTO en cabeza: los dos ganadores tienen los mismos votos y son los dos primeros.
        const exacto = !!a.ganador && !!b.ganador && a.ganador.votos === b.ganador.votos && a.partidos[0]!.votos === b.partidos[0]!.votos;
        if (!exacto) c.diferencias.push(`${a.clave}: cambia el ganador sin empate exacto en cabeza`);
        c.ganador.push(empate(vieja[i]!, nueva[i]!));
      }
      continue;
    }
    c.diferencias.push(`${a.clave}: hoy ${JSON.stringify(a).slice(0, 300)}\n    celdas ${JSON.stringify(b).slice(0, 300)}`);
  }
  return c;
}

// ─── La red ─────────────────────────────────────────────────────────────────────

type Servir = (url: URL) => Promise<{ status: number; cuerpo: unknown } | null>;

/** Sustituye `fetch` por `servir` y anota lo pedido. */
function instalar(servir: Servir): string[] {
  const pedidas: string[] = [];
  vi.stubGlobal("fetch", vi.fn(async (entrada: RequestInfo | URL) => {
    const url = new URL(String(entrada instanceof Request ? entrada.url : entrada), "http://doble");
    pedidas.push(`${url.pathname}${url.search}`);
    const r = await servir(url);
    return new Response(JSON.stringify(r?.cuerpo ?? { error: "sin doble" }), { status: r?.status ?? 404, headers: { "content-type": "application/json" } });
  }));
  return pedidas;
}

const ESP = "id:281531";
const nuevoCliente = () => new QueryClient({ defaultOptions: { queries: { retry: false } } });

interface Caso {
  id: string;
  eleccion: string;
  nivel: string;
  ambito?: AmbitoRef;
  raiz?: AmbitoRef;
  /** Antes de pedir el resultado, la geometría del nivel bajo este ámbito (como el mapa): identidad de ella. */
  conGeometria?: { profundidad: number; ref: AmbitoRef };
  /** Las del encuadre (la capa del encuadre del mapa, fase 5, P6a4), con la geometría del mismo bbox pedida antes. */
  bbox?: { caja: BBox; profundidad: number };
  /** Sin la lista de elecciones ni la raíz en la caché (fase 5, P6a4: se esperan, no la ruta vieja). */
  sinCache?: boolean;
}

/** El resultado de un caso, con un cliente nuevo, y lo que se ha pedido para él. */
async function pedir(c: Caso, pedidas: string[]): Promise<{ r: ResultadosResponse; pedidas: string[] }> {
  const client = nuevoCliente();
  // Lo que la app ya tiene cuando pide un resultado: la lista de elecciones y la raíz con sus niveles.
  if (!c.sinCache) {
    await client.prefetchQuery(CONSULTA_ELECCIONES);
    await client.prefetchQuery(consultaUbicaciones(ESP, null, localeDelDocumento()));
  }
  if (c.conGeometria) {
    await client.fetchQuery(consultaGeomNivel(String(c.conGeometria.profundidad), c.conGeometria.ref, { fuente: null, asOf: null }));
  }
  if (c.bbox) await client.fetchQuery(consultaGeomEnBbox(c.bbox.profundidad, { nivel: "", codigo: ESP }, { fuente: null, asOf: null }, c.bbox.caja));
  const desde = pedidas.length;
  const r = await client.fetchQuery(consultaResultadosPorClave(c.eleccion, c.nivel, c.ambito ?? null, c.bbox?.caja ?? null, c.raiz ?? null));
  return { r, pedidas: pedidas.slice(desde) };
}

afterEach(() => {
  vi.unstubAllGlobals();
});

// ─── Sin red: lo grabado por P6a1 ───────────────────────────────────────────────

interface FixtureP6a1 {
  a: ResultadosResponse;
  b: RespuestaDatos;
}

const fixture = (nombre: string) =>
  JSON.parse(fs.readFileSync(path.join(__dirname, "fixtures", "celdas", `${nombre}.json`), "utf8")) as FixtureP6a1;

/** Lo que daba `/api/results` re-clavado (la consulta de antes): las filas de la fixture con su clave. */
const deAntes = (f: FixtureP6a1, esquema: string) => porSuClave(f.a.items, esquema);

/** Una red con los datos de una fixture de P6a1: `/api/datos`, el catálogo y lo que el cliente ya tiene. */
function redDeFixture(f: FixtureP6a1, nivelDato: string, profundidad: number, esquema: string): Servir {
  const eleccion = f.a.eleccion;
  const ubicaciones = f.a.items.map((it) => ({
    clave: `id:${it.entidad_id}`, nombre: it.nombre, codigo: it.clave, esquema, padre: ESP, nHijos: 0, profundidad,
  }));
  return async (u) => {
    if (u.pathname === "/api/datos") return { status: 200, cuerpo: f.b };
    if (u.pathname === "/api/catalogo") return { status: 200, cuerpo: cuerpoCatalogoDeElecciones([eleccion as Eleccion]) };
    if (u.pathname === "/api/ubicaciones" && u.searchParams.get("ambito") === ESP) {
      const nivel = u.searchParams.get("nivel");
      return {
        status: 200,
        cuerpo: {
          ambito: null,
          cartografia: { id: "ign_es", conFecha: false },
          niveles: [{ clave: String(profundidad), etiqueta: null, etiquetaPlural: null, nUnidades: ubicaciones.length, conFrontera: true, areaKm2: null, zoomMin: null, nivelDato, esquema }],
          ubicaciones: nivel === String(profundidad) ? ubicaciones : [],
        },
      };
    }
    if (u.pathname === "/api/geom") {
      return { status: 200, cuerpo: { type: "FeatureCollection", features: ubicaciones.map((p) => ({ type: "Feature", properties: p, geometry: null })) } };
    }
    return null;
  };
}

describe("/api/datos frente a lo de antes, con los datos grabados de P6a1", () => {
  for (const [nombre, conGeometria] of [["provincias-generales-2023-07-23", false], ["provincias-generales-2008-03-09", false], ["provincias-generales-2023-07-23", true]] as const) {
    it(`${nombre}${conGeometria ? " (identidad de la geometría)" : ""}: las filas de antes; lo que pide`, async () => {
      const f = fixture(nombre);
      const pedidas = instalar(redDeFixture(f, "provincia", 2, "ine_provincia"));
      const c: Caso = { id: nombre, eleccion: f.a.eleccion.id, nivel: "provincia", ...(conGeometria ? { conGeometria: { profundidad: 2, ref: { nivel: "", codigo: ESP } } } : {}) };
      const nueva = await pedir(c, pedidas);
      const cmp = comparar(deAntes(f, "ine_provincia"), nueva.r.items);
      expect(cmp.filas).toBe(52);
      expect(cmp.diferencias).toEqual([]);
      expect(cmp.ganador).toEqual([]);
      // La nueva: el resultado y, sin la geometría del nivel, su identidad (en la app, las provincias de
      // la raíz llegan con la jerarquía); la lista de elecciones y la raíz ya estaban.
      const rutas = nueva.pedidas.map((p) => p.split("?")[0]);
      expect(rutas).not.toContain("/api/catalogo");
      expect(rutas.filter((p) => p === "/api/datos")).toHaveLength(1);
      expect(rutas.filter((p) => p === "/api/geom")).toHaveLength(0);
      expect(nueva.pedidas.filter((p) => p.startsWith("/api/ubicaciones") && p.includes("nivel="))).toHaveLength(conGeometria ? 0 : 1);
      // La cabecera de siempre (la elección y el nivel).
      expect(nueva.r.eleccion).toEqual(f.a.eleccion);
      expect(nueva.r.nivel).toBe("provincia");
    });
  }

  it("una elección de otra jurisdicción que se simula (su regla la reproduce, fase 5, P5): las filas de antes", async () => {
    const f = fixture("provincias-generales-2023-07-23");
    const fuera = { ...f, a: { ...f.a, eleccion: { ...f.a.eleccion, jurisdiccion_id: "XX-YY" } } };
    const pedidas = instalar(redDeFixture(fuera, "provincia", 2, "ine_provincia"));
    const caso = { id: "fuera", eleccion: f.a.eleccion.id, nivel: "provincia" };
    const nueva = await pedir(caso, pedidas);
    expect(nueva.pedidas.some((p) => p.startsWith("/api/datos"))).toBe(true);
    const cmp = comparar(deAntes(f, "ine_provincia"), nueva.r.items);
    expect(cmp.diferencias).toEqual([]);
    expect(cmp.ganador).toEqual([]);
  });

  it("una elección que no se simula (sin regla: escaños publicados) también va por /api/datos (P11: ya no hay ruta vieja)", async () => {
    const f = fixture("provincias-generales-2023-07-23");
    const sinRegla = { ...f, a: { ...f.a, eleccion: { ...f.a.eleccion, jurisdiccion_id: "XX-YY", regla: null } } };
    const pedidas = instalar(redDeFixture(sinRegla, "provincia", 2, "ine_provincia"));
    const r = await pedir({ id: "publicada", eleccion: f.a.eleccion.id, nivel: "provincia" }, pedidas);
    expect(r.pedidas.filter((p) => p.startsWith("/api/datos"))).toHaveLength(1);
    const cmp = comparar(deAntes(sinRegla, "ine_provincia"), r.r.items);
    expect(cmp.diferencias).toEqual([]);
    expect(cmp.ganador).toEqual([]);
  });

  it("sin la elección en la lista (no se sabe qué preguntar): un error, sin pedir el resultado (P11: ya no hay ruta vieja)", async () => {
    const f = fixture("provincias-generales-2023-07-23");
    const base = redDeFixture(f, "provincia", 2, "ine_provincia");
    const pedidas = instalar(async (u) => (u.pathname === "/api/catalogo" ? { status: 200, cuerpo: cuerpoCatalogoDeElecciones([]) } : base(u)));
    await expect(pedir({ id: "sin", eleccion: f.a.eleccion.id, nivel: "provincia" }, pedidas)).rejects.toThrow(/sin lo necesario/);
    expect(pedidas.some((p) => p.startsWith("/api/datos"))).toBe(false);
  });

  it("el encuadre (bbox, fase 5, P6a4): por /api/datos con el mismo bbox y la identidad de su geometría; las filas de antes, una petición", async () => {
    const f = fixture("provincias-generales-2023-07-23");
    const pedidas = instalar(redDeFixture(f, "provincia", 2, "ine_provincia"));
    const caja: BBox = [-4, 40, -3, 41];
    const c: Caso = { id: "bbox", eleccion: f.a.eleccion.id, nivel: "provincia", bbox: { caja, profundidad: 2 } };
    const nueva = await pedir(c, pedidas);
    const cmp = comparar(deAntes(f, "ine_provincia"), nueva.r.items);
    expect(cmp.filas).toBe(52);
    expect(cmp.diferencias).toEqual([]);
    // Solo el resultado: la geometría del encuadre ya la había pedido el mapa.
    expect(nueva.pedidas).toHaveLength(1);
    const q = new URL(nueva.pedidas[0]!, "http://x").searchParams;
    expect(new URL(nueva.pedidas[0]!, "http://x").pathname).toBe("/api/datos");
    expect([q.get("ambito"), q.get("nivel"), q.get("bbox")]).toEqual([ESP, "provincia", "-4.0000,40.0000,-3.0000,41.0000"]);
  });

  it("un encuadre con demasiadas unidades (el 400 de su geometría) es el aviso de siempre, no medio resultado", async () => {
    const f = fixture("provincias-generales-2023-07-23");
    const base = redDeFixture(f, "provincia", 2, "ine_provincia");
    instalar(async (u) => (u.pathname === "/api/datos" ? { status: 400, cuerpo: { error: "demasiadas_unidades", message: "x", tope: 20_000 } } : base(u)));
    const { NivelDemasiadoGrandeError } = await import("@/lib/query/territorio/nivelServido");
    await expect(pedir({ id: "grande", eleccion: f.a.eleccion.id, nivel: "provincia", bbox: { caja: [-10, 35, 5, 44], profundidad: 2 } }, []))
      .rejects.toBeInstanceOf(NivelDemasiadoGrandeError);
  });

  it("sin la lista de elecciones ni la raíz en la caché aún (fase 5, P6a4): se esperan (la lista, del catálogo)", async () => {
    const f = fixture("provincias-generales-2023-07-23");
    const pedidas = instalar(redDeFixture(f, "provincia", 2, "ine_provincia"));
    const r = await pedir({ id: "sin caché", eleccion: f.a.eleccion.id, nivel: "provincia", sinCache: true }, pedidas);
    const rutas = r.pedidas.map((p) => p.split("?")[0]);
    expect(rutas.filter((p) => p === "/api/catalogo")).toHaveLength(1);
    expect(rutas.filter((p) => p === "/api/datos")).toHaveLength(1);
    expect(r.r.items).toHaveLength(52);
  });

  it("voto limitado: cada fila lleva la marca, como la ponía la ruta vieja", async () => {
    const f = fixture("provincias-generales-2023-07-23");
    // Una elección de la raíz con voto limitado no está cargada: el adaptador recibe la marca de las capacidades.
    const { filasDeCeldas } = await import("../celdas");
    const filas = filasDeCeldas(f.b, [{ id: 1, entidad_id: f.a.items[0]!.entidad_id!, clave: "x", nombre: "x" }], { votosNoAditivos: true });
    expect(plana(filas[0]!).votos_no_aditivos).toBe(true);
  });
});
