// @vitest-environment node
/**
 * Las circunscripciones por `/api/datos` (fase 5, P9) contra una BD real, OPT-IN: lo que servía
 * `/api/results?nivel=circunscripcion` (la ruta se borró en P11: su respuesta queda congelada, grabada de
 * producción el 2026-12-09 en `fixtures/circunscripciones/antes/` para las generales, y en la `a` de las
 * fixtures sintéticas) frente a `servirDatos` con el registro de verdad y el adaptador del cliente
 * (`filasDeCircunscripciones`), en el mismo proceso.
 *
 *  - `DATABASE_URL_CIRCUNSCRIPCIONES_TEST` (el rol de la web; solo lee): las elecciones cargadas, cada
 *    una en su vuelta 1 y su tier 1 (en el PC, las 10 generales: sus 52 provincias).
 *  - `DATABASE_URL_CIRCUNSCRIPCIONES_ESCRITURA_TEST` (un rol que pueda escribir `elections.*` y
 *    `geo.entidad_codigo`): dentro de una transacción que acaba SIEMPRE en ROLLBACK (con
 *    `statement_timeout` y `lock_timeout` cortos), dos elecciones de fuera sintéticas en la jurisdicción
 *    francesa, sobre departamentos bretones reales: una a DOS VUELTAS (la segunda solo en dos de las
 *    cuatro circunscripciones) y otra con DOS NIVELES DE LISTA (en el tier 2, Bretaña contiene a dos
 *    departamentos del mismo tier: no es unidad de la vista, ELL-61). Mismas filas, mismas cifras en
 *    cada (vuelta, tier); y los niveles que el catálogo declara para ellas. No deja nada.
 *
 * El orden entre partidos empatados es el del adaptador (`ordenDeEmpate`): se compara sin él (por
 * votos y sigla) y se cuentan aparte las filas cuyo ganador cambia por un empate.
 *
 * Receta en el PC (lectura): `docker run --rm --cpus 4 --user 1001:1001 --network datamaps_net
 * --env-file <repo>/.env --env-file <repo>/.env.web-prod -e HOME=/tmp -v
 * <checkout>:/repo -w /repo/web node:22-alpine sh -c 'DATABASE_URL_CIRCUNSCRIPCIONES_TEST="$DATABASE_URL"
 * node_modules/.bin/vitest run lib/dominios/electoral/__tests__/circunscripcionesDatosBd.test.ts'`. Con
 * escritura, solo `--env-file <repo>/.env` y `DATABASE_URL_CIRCUNSCRIPCIONES_ESCRITURA_TEST`.
 */
import fs from "node:fs";
import path from "node:path";
import zlib from "node:zlib";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import type { RespuestaDatos } from "@/lib/core/datos";
import { desdeFilaPlana, type ResultadoAmbito } from "../tipos";
import { plana } from "@/lib/__tests__/_bloque";

const urlLectura = process.env.DATABASE_URL_CIRCUNSCRIPCIONES_TEST;
const urlEscritura = process.env.DATABASE_URL_CIRCUNSCRIPCIONES_ESCRITURA_TEST;
const url = urlEscritura ?? urlLectura;
/** Con `CIRCUNSCRIPCIONES_GRABAR=<dir>`, las respuestas de las sintéticas quedan como fixtures del cliente. */
const grabar = process.env.CIRCUNSCRIPCIONES_GRABAR;

type Sql = (typeof import("@/lib/db"))["sql"];

const enlace = vi.hoisted(() => ({ real: null as unknown, tx: null as unknown }));

vi.mock("@/lib/db", async (importOriginal) => {
  const real = await importOriginal<typeof import("@/lib/db")>();
  enlace.real = real.sql;
  const sql = (...a: unknown[]) => ((enlace.tx ?? real.sql) as unknown as (...x: unknown[]) => unknown)(...a);
  return { ...real, sql };
});

class Deshacer extends Error {}

async function enTransaccion<T>(fn: (tx: Sql) => Promise<T>): Promise<T> {
  let out: T | undefined;
  try {
    await (enlace.real as Sql).begin(async (tx) => {
      const t = tx as unknown as Sql;
      await t`SET LOCAL statement_timeout = '15s'`;
      await t`SET LOCAL lock_timeout = '2s'`;
      enlace.tx = t;
      try {
        out = await fn(t);
      } finally {
        enlace.tx = null;
      }
      throw new Deshacer();
    });
  } catch (e) {
    if (!(e instanceof Deshacer)) throw e;
  }
  return out as T;
}

/** Una fila sin el orden entre empatados: sus partidos por votos y sigla, y el ganador fuera. */
function sinEmpates(f: ResultadoAmbito) {
  const partidos = [...plana(f).partidos].sort((a, b) => b.votos - a.votos || (a.sigla < b.sigla ? -1 : a.sigla > b.sigla ? 1 : 0));
  return { ...f, partidos, ganador: null, escanos_circunscripcion: plana(f).escanos_circunscripcion ?? undefined };
}

/** ¿Cambia el ganador de una fila por un empate en cabeza? */
const empateEnCabeza = (a: ResultadoAmbito, b: ResultadoAmbito) =>
  plana(a).ganador?.sigla !== plana(b).ganador?.sigla && plana(a).ganador?.votos === plana(b).ganador?.votos;

interface Eleccion {
  id: string;
  fecha: string;
  jurisdiccion_id: string | null;
}

/** Lo que servía `/api/results?nivel=circunscripcion` (borrada en P11), congelado: las generales de producción. */
const DIR_ANTES = path.join(__dirname, "fixtures", "circunscripciones");
function antesGrabado(id: string, vuelta: number, tier: number): ResultadoAmbito[] {
  // En plano, como lo servía la ruta: a la fila con su bloque (`desdeFilaPlana`, P6d).
  const gz = path.join(DIR_ANTES, "antes", `${id}-v${vuelta}-t${tier}.json.gz`);
  if (fs.existsSync(gz)) return (JSON.parse(zlib.gunzipSync(fs.readFileSync(gz)).toString("utf8")) as ResultadoAmbito[]).map(desdeFilaPlana);
  return (JSON.parse(fs.readFileSync(path.join(DIR_ANTES, `${id}-v${vuelta}-t${tier}.json`), "utf8")) as { a: { items: ResultadoAmbito[] } }).a.items.map(desdeFilaPlana);
}

describe.skipIf(!url)("las circunscripciones por /api/datos contra la BD (opt-in)", { timeout: 120_000 }, () => {
  let queries: typeof import("@/lib/queries");
  let celdas: typeof import("../celdas");
  let circ: typeof import("../circunscripciones");
  let core: typeof import("@/lib/core/eleccion");

  /** Módulos nuevos (sin las memorias del proveedor: la lista de elecciones se lee otra vez). */
  async function cargarModulos() {
    vi.resetModules();
    queries = await import("@/lib/queries");
    celdas = await import("../celdas");
    circ = await import("../circunscripciones");
    core = await import("@/lib/core/eleccion");
  }

  beforeAll(async () => {
    vi.stubEnv("DATABASE_URL", url!);
    globalThis._sql = undefined;
    await cargarModulos();
  });

  afterAll(async () => {
    await (enlace.real as Sql | null)?.end?.({ timeout: 5 });
    vi.unstubAllEnvs();
  });

  /** Lo que servía `/api/results?nivel=circunscripcion`: lo congelado (`antesGrabado`). */
  const viejo = async (e: Eleccion, vuelta: number, tier: number): Promise<ResultadoAmbito[]> => antesGrabado(e.id, vuelta, tier);

  /** La última respuesta de `/api/datos` (para grabarla). */
  let ultima: RespuestaDatos | null = null;

  /** Lo de `/api/datos` con el adaptador del cliente (la misma petición que `consultaResultadosCircunscripciones`). */
  async function nuevo(e: Eleccion, vuelta: number, tier: number, ambito: string, cartografia: string): Promise<ResultadoAmbito[]> {
    const { servirDatos } = await import("@/lib/datos/servir");
    const { proveedoresDeDatos } = await import("@/lib/dominios/servidor");
    const el = (await queries.getEleccion(e.id))!;
    const p = celdas.peticionDelResultado({
      ...(e.jurisdiccion_id ? { jurisdiccion: e.jurisdiccion_id } : {}),
      vuelta, tier, fecha: e.fecha, nivel: "circunscripcion", ambito, cartografia, sinParticipacion: true,
    });
    const r = await servirDatos(p, { proveedores: proveedoresDeDatos() });
    ultima = r;
    return circ.filasDeCircunscripciones(r, !core.votosAditivos(el));
  }

  /** Compara las dos; devuelve cuántas filas y cuántos ganadores cambian por un empate. */
  function comparar(antes: ResultadoAmbito[], despues: ResultadoAmbito[], etiqueta: string) {
    expect(despues.map((f) => [f.id, f.clave, f.nombre]), etiqueta).toEqual(antes.map((f) => [f.id, f.clave, f.nombre]));
    expect(despues.map(sinEmpates), etiqueta).toEqual(antes.map(sinEmpates));
    let empates = 0;
    antes.forEach((a, i) => {
      if (empateEnCabeza(a, despues[i]!)) empates++;
      else expect(plana(despues[i]!).ganador, `${etiqueta} ${a.clave}`).toEqual(plana(a).ganador);
    });
    return { filas: antes.length, empates };
  }

  it("las elecciones cargadas, en su vuelta 1 y su tier 1: mismas filas y cifras que la ruta vieja congelada", async () => {
    const { sql } = await import("@/lib/db");
    const elecciones = await sql<Eleccion[]>`
      SELECT e.id, e.fecha::text AS fecha, e.jurisdiccion_id FROM elections.eleccion e
       WHERE e.deleted_at IS NULL AND e.jurisdiccion_id = 'ES-CD' ORDER BY e.fecha`;
    expect(elecciones.length).toBeGreaterThan(0);
    const recuento: string[] = [];
    for (const e of elecciones) {
      // Solo las congeladas (las 10 generales del PC el 2026-12-09); una nueva no tiene «antes».
      if (!fs.existsSync(path.join(DIR_ANTES, "antes", `${e.id}-v1-t1.json.gz`))) continue;
      const antes = await viejo(e, 1, 1);
      const despues = await nuevo(e, 1, 1, "id:281531", "ign_es");
      const { filas, empates } = comparar(antes, despues, e.id);
      expect(filas).toBeGreaterThan(0);
      recuento.push(`${e.id}\t${filas}\t${empates}`);
    }
    console.log(`elección\tfilas\tganadores por empate\n${recuento.join("\n")}`);
    expect(recuento.length).toBeGreaterThan(0);
  });

  it.skipIf(!urlEscritura)("dos elecciones de fuera sintéticas: dos vueltas y dos niveles de lista (ROLLBACK)", async () => {
    const FR = 281571;
    const BRETANA = 564216;
    const DEPS = [[583925, "22"], [583897, "29"], [583938, "35"], [583933, "56"]] as const;
    const V2 = "zz-prueba-vueltas-2099-06-11";
    const T2 = "zz-prueba-tiers-2099-06-18";
    // Una fuente con la licencia clasificada (sin ella, `/api/datos` responde 451: un error en el
    // cliente desde P11; ver `circunscripciones.ts`).
    const FUENTE = "bundeswahlleiterin_kerg";
    await cargarModulos();
    const r = await enTransaccion(async (tx) => {
      await tx`
        INSERT INTO elections.eleccion (id, tipo, fecha, denominacion, jurisdiccion_id, vueltas, source_id)
        VALUES (${V2}, 'legislativas', '2099-06-11', 'Prueba a dos vueltas', 'FR-AN', 2, ${FUENTE}),
               (${T2}, 'legislativas', '2099-06-18', 'Prueba con dos tiers', 'FR-AN', 1, ${FUENTE})`;
      await tx`
        INSERT INTO geo.entidad_codigo (entidad_id, esquema, codigo, primario)
        SELECT d.e::bigint, 'zz_prueba_circ', d.c::text, true FROM (VALUES ${tx(DEPS.map(([e, c]) => [e, c]))}) d(e, c)`;
      await tx`INSERT INTO geo.entidad_codigo (entidad_id, esquema, codigo, primario) VALUES (${BRETANA}, 'zz_prueba_circ', '53', true)`;
      // Las circunscripciones: los cuatro departamentos en el tier 1 de las dos; en el tier 2 de la
      // segunda, Bretaña (que contiene a Finistère y Morbihan) y esos dos.
      await tx`
        INSERT INTO elections.circunscripcion (eleccion_id, entidad_id, tier, escanos, esquema)
        SELECT x.el, d.e::bigint, 1, 1, 'zz_prueba_circ' FROM (VALUES (${V2}), (${T2})) x(el)
          CROSS JOIN (VALUES ${tx(DEPS.map(([e]) => [e]))}) d(e)`;
      await tx`
        INSERT INTO elections.circunscripcion (eleccion_id, entidad_id, tier, escanos, esquema)
        VALUES (${T2}, ${BRETANA}, 2, 6, 'zz_prueba_circ'), (${T2}, 583897, 2, 0, 'zz_prueba_circ'), (${T2}, 583933, 2, 0, 'zz_prueba_circ')`;
      // Tres candidaturas por elección, de partidos que ya existen (PSOE, PP, VOX: canónicos de sí mismos).
      const cand = await tx<{ id: number; eleccion_id: string; partido_id: number }[]>`
        INSERT INTO elections.candidatura (eleccion_id, partido_id, sigla_local)
        SELECT x.el, p.id, p.sigla FROM (VALUES (${V2}), (${T2})) x(el)
          CROSS JOIN elections.partido p WHERE p.id IN (1, 2, 3)
        RETURNING id, eleccion_id, partido_id`;
      const c = (el: string, partido: number) => cand.find((k) => k.eleccion_id === el && k.partido_id === partido)!.id;
      const filas: [string, number, number, number, number, number, number][] = [];
      // [elección, entidad, candidatura, votos, escaños, vuelta, tier]
      DEPS.forEach(([e], i) => {
        filas.push([V2, e, c(V2, 1), 1000 + 10 * i, i % 2, 1, 1], [V2, e, c(V2, 2), 900 + 7 * i, 1 - (i % 2), 1, 1], [V2, e, c(V2, 3), 300 + i, 0, 1, 1]);
        filas.push([T2, e, c(T2, 1), 500 + i, 1, 1, 1], [T2, e, c(T2, 2), 400 + 3 * i, 0, 1, 1]);
      });
      // La segunda vuelta, solo en Finistère y Morbihan (las otras se decidieron en la primera).
      filas.push([V2, 583897, c(V2, 1), 2100, 1, 2, 1], [V2, 583897, c(V2, 2), 1900, 0, 2, 1]);
      filas.push([V2, 583933, c(V2, 2), 2050, 1, 2, 1], [V2, 583933, c(V2, 1), 1950, 0, 2, 1]);
      // El tier 2: listas en Bretaña y en los dos departamentos que contiene.
      for (const [e, k] of [[BRETANA, 10], [583897, 3], [583933, 2]] as const) {
        filas.push([T2, e, c(T2, 1), 700 * k, k > 5 ? 3 : 0, 1, 2], [T2, e, c(T2, 2), 650 * k, k > 5 ? 2 : 0, 1, 2], [T2, e, c(T2, 3), 100 * k, k > 5 ? 1 : 0, 1, 2]);
      }
      await tx`
        INSERT INTO elections.resultado (eleccion_id, entidad_id, candidatura_id, votos, escanos, vuelta, tier)
        SELECT f.el, f.e::bigint, f.c::int, f.v::bigint, f.s::smallint, f.vu::smallint, f.t::smallint
          FROM (VALUES ${tx(filas)}) f(el, e, c, v, s, vu, t)`;

      const out: Record<string, { antes: ResultadoAmbito[]; despues: ResultadoAmbito[] }> = {};
      const lista = (JSON.parse(fs.readFileSync(path.join(DIR_ANTES, `${V2}-v1-t1.json`), "utf8")) as { elecciones: unknown[] }).elecciones;
      for (const [el, fecha, vuelta, tier] of [[V2, "2099-06-11", 1, 1], [V2, "2099-06-11", 2, 1], [T2, "2099-06-18", 1, 1], [T2, "2099-06-18", 1, 2]] as const) {
        const e = { id: el, fecha, jurisdiccion_id: "FR-AN" };
        const k = `${el} v${vuelta} t${tier}`;
        out[k] = { antes: await viejo(e, vuelta, tier), despues: await nuevo(e, vuelta, tier, `id:${FR}`, "geoboundaries_cgaz") };
        if (grabar) {
          // `a`, lo de antes, se conserva tal cual (la ruta vieja ya no existe).
          const a = { eleccion: await queries.getEleccion(el), nivel: "circunscripcion", vuelta, tier, items: out[k]!.antes };
          fs.mkdirSync(grabar, { recursive: true });
          fs.writeFileSync(path.join(grabar, `${el}-v${vuelta}-t${tier}.json`), JSON.stringify({ elecciones: lista, a, b: ultima }, null, 1) + "\n");
        }
      }
      const { leerPeriodos } = await import("../servidor/catalogo");
      const niveles = (await leerPeriodos({ niveles: true, jurisdiccion: "FR-AN" }))
        .filter((p) => p.id === V2 || p.id === T2)
        .map((p) => [p.id, (p.niveles ?? []).map((n) => [n.nivel, n.tier, n.circunscripcion])]);
      return { out, niveles };
    });

    // Lo de cada (vuelta, tier), igual que la ruta vieja.
    const claves = (k: string) => r.out[k]!.despues.map((f) => f.clave);
    for (const [k, { antes, despues }] of Object.entries(r.out)) comparar(antes, despues, k);
    expect(claves(`${V2} v1 t1`)).toEqual(["22", "29", "35", "56"]);
    // La segunda vuelta, solo donde la hubo.
    expect(claves(`${V2} v2 t1`)).toEqual(["29", "56"]);
    expect(r.out[`${V2} v2 t1`]!.despues.map((f) => plana(f).ganador?.sigla)).toEqual(["PSOE", "PP"]);
    // El tier 2, sin Bretaña (contiene a otras del mismo tier).
    expect(claves(`${T2} v1 t2`)).toEqual(["29", "56"]);
    expect(r.out[`${T2} v1 t1`]!.despues.every((f) => plana(f).participacion === null)).toBe(true);
    // El catálogo: un solo nivel de resultado por tier, el de las circunscripciones (el esquema no es de
    // ningún nivel del árbol).
    expect(r.niveles).toEqual([
      [T2, [["circunscripcion", 1, true], ["circunscripcion", 2, true]]],
      [V2, [["circunscripcion", 1, true]]],
    ]);
  });
});
