// @vitest-environment node
/**
 * Los niveles de una elección, del catálogo (fase 5, P9b), contra una BD real, OPT-IN:
 *
 *  - `DATABASE_URL_NIVELES_TEST` (el rol de la web; solo lee): lo que declara `/api/catalogo` (parte
 *    `periodos`) para las jurisdicciones cargadas (en el PC, el Congreso: el fixture
 *    `fixtures/niveles/jurisdicciones.json`) y cómo se mira cada una de sus elecciones.
 *  - `DATABASE_URL_NIVELES_ESCRITURA_TEST` (un rol que pueda escribir `elections.*` y
 *    `geo.entidad_codigo`): dentro de una transacción que acaba SIEMPRE en ROLLBACK (con
 *    `statement_timeout` y `lock_timeout` cortos), una elección de fuera sintética en la jurisdicción
 *    francesa sobre departamentos bretones reales, a dos vueltas y con dos niveles de lista, con dos
 *    partidos propios (uno gris, sin color curado, y otro con color propio) y uno compartido con el
 *    Congreso. Se comprueban: los niveles que el catálogo declara para ella y cómo se mira (en su
 *    cartografía, dentro de Francia); el color de sus partidos en sus circunscripciones por `/api/datos`
 *    frente al de la BD para su jurisdicción (`elections.v_partido`: lo que daba `/api/results`, P10a;
 *    la ruta se borró en P11); y la procedencia de la
 *    geometría de sus circunscripciones por la ruta (el gancho de fuente de la cartografía, API-93) igual
 *    que la consulta de antes. No deja nada.
 *
 * Receta en el PC: como `circunscripcionesDatosBd.test.ts` (lectura con el rol de la web; escritura con
 * `--env-file <repo>/.env` y `DATABASE_URL_NIVELES_ESCRITURA_TEST="$DATABASE_URL"`).
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import path from "node:path";
import { NextRequest } from "next/server";
import { resultadoDe, type ResultadoAmbito } from "../tipos";
import type { JurisdiccionCatalogo } from "../catalogo";

const urlLectura = process.env.DATABASE_URL_NIVELES_TEST;
const urlEscritura = process.env.DATABASE_URL_NIVELES_ESCRITURA_TEST;
const url = urlEscritura ?? urlLectura;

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

const NIVELES_BD = JSON.parse(
  readFileSync(path.join(__dirname, "fixtures/niveles/jurisdicciones.json"), "utf8"),
) as Record<string, [string, boolean][]>;

/** Lo que sirve el catálogo electoral (`periodos`), leído como la ruta. */
async function periodos(jurisdiccion?: string): Promise<JurisdiccionCatalogo[]> {
  const { catalogoElectoral } = await import("../servidor/catalogo");
  const r = await catalogoElectoral.leer({
    partes: new Set(["periodos"]),
    filtros: jurisdiccion ? { jurisdiccion } : {},
  } as Parameters<typeof catalogoElectoral.leer>[0]);
  return r.periodos as JurisdiccionCatalogo[];
}

describe.skipIf(!url)("los niveles de una elección, del catálogo, contra la BD (opt-in)", { timeout: 120_000 }, () => {
  beforeAll(() => {
    vi.stubEnv("DATABASE_URL", url!);
    globalThis._sql = undefined;
  });

  afterAll(async () => {
    await (enlace.real as Sql | null)?.end?.({ timeout: 5 });
    vi.unstubAllEnvs();
  });

  it("las jurisdicciones cargadas declaran los niveles del fixture; el Congreso se mira en el árbol", async () => {
    vi.resetModules();
    const js = await periodos();
    const cat = await import("../catalogo");
    cat.registrarCatalogoElectoral({ periodos: js, vocabulario: {} });
    expect(js.length).toBeGreaterThan(0);
    for (const j of js) {
      const fixture = NIVELES_BD[j.id ?? ""];
      expect(fixture, `${j.id}: sin fixture`).toBeDefined();
      expect(j.niveles?.map((n) => [n.nivel, n.esCircunscripcion]), j.id ?? "").toEqual(fixture);
      for (const p of j.periodos) {
        const como = cat.comoSeMiraEleccion(p.id)!;
        const circ = fixture!.find(([, c]) => c)![0];
        expect(como, p.id).toEqual(circ === "circunscripcion" || j.id !== "ES-CD"
          ? { nivel: "circunscripcion", enSuCartografia: true }
          : { nivel: circ, enSuCartografia: false });
      }
    }
    // La procedencia de la geometría de sus circunscripciones: la ruta (el gancho de fuente) frente a la
    // consulta de antes, elección a elección.
    const { GET } = await import("@/app/api/procedencia/route");
    const queries = await import("@/lib/queries");
    let fuentes = 0;
    for (const j of js) {
      for (const p of j.periodos) {
        const ruta = await (await GET(new NextRequest(`http://x/api/procedencia?kind=geom&nivel=circunscripcion&eleccion=${p.id}`))).text();
        expect(ruta, p.id).toBe(JSON.stringify({ fuente: await queries.getFuenteGeomCircunscripcion(p.id) }));
        if (JSON.parse(ruta).fuente) fuentes++;
      }
    }
    console.log(`procedencia: ${fuentes} elecciones con fuente, el mismo texto que antes`);
    console.log(`niveles: ${js.map((j) => `${j.id} (${j.periodos.length} elecciones) ${j.niveles?.map((n) => n.nivel + (n.esCircunscripcion ? "*" : "")).join(",")}`).join("; ")}`);
  });

  it.skipIf(!urlEscritura)("una elección de fuera sintética: niveles, colores y procedencia (ROLLBACK)", async () => {
    const FR = 281571;
    const BRETANA = 564216;
    const DEPS = [[583925, "22"], [583897, "29"], [583938, "35"], [583933, "56"]] as const;
    const ID = "zz-p9b-fuera-2099-06-11";
    const FUENTE = "bundeswahlleiterin_kerg";
    vi.resetModules();
    const r = await enTransaccion(async (tx) => {
      await tx`
        INSERT INTO elections.eleccion (id, tipo, fecha, denominacion, jurisdiccion_id, vueltas, source_id)
        VALUES (${ID}, 'legislativas', '2099-06-11', 'Prueba P9b', 'FR-AN', 2, ${FUENTE})`;
      await tx`
        INSERT INTO geo.entidad_codigo (entidad_id, esquema, codigo, primario)
        SELECT d.e::bigint, 'zz_prueba_circ', d.c::text, true FROM (VALUES ${tx(DEPS.map(([e, c]) => [e, c]))}) d(e, c)`;
      await tx`INSERT INTO geo.entidad_codigo (entidad_id, esquema, codigo, primario) VALUES (${BRETANA}, 'zz_prueba_circ', '53', true)`;
      await tx`
        INSERT INTO elections.circunscripcion (eleccion_id, entidad_id, tier, escanos, esquema)
        SELECT ${ID}, d.e::bigint, 1, 1, 'zz_prueba_circ' FROM (VALUES ${tx(DEPS.map(([e]) => [e]))}) d(e)`;
      await tx`
        INSERT INTO elections.circunscripcion (eleccion_id, entidad_id, tier, escanos, esquema)
        VALUES (${ID}, ${BRETANA}, 2, 6, 'zz_prueba_circ'), (${ID}, 583897, 2, 0, 'zz_prueba_circ'), (${ID}, 583933, 2, 0, 'zz_prueba_circ')`;
      // Dos partidos de la jurisdicción de fuera (uno gris, sin color curado: el determinista; otro con
      // color propio) y PSOE (id 1), compartido con el Congreso.
      const propios = await tx<{ id: number; sigla: string }[]>`
        WITH n AS (SELECT nextval('elections.partido_id_seq')::int AS id, s.sigla, s.color
                     FROM (VALUES ('ZZGRIS', '#888888'), ('ZZROJO', '#c0392b')) s(sigla, color))
        INSERT INTO elections.partido (id, sigla, nombre, color_hex, canonico_id, jurisdiccion_id)
        SELECT n.id, n.sigla, n.sigla, n.color, n.id, 'FR-AN' FROM n
        RETURNING id, sigla`;
      const partidos = [...propios.map((p) => p.id), 1];
      const cand = await tx<{ id: number; partido_id: number }[]>`
        INSERT INTO elections.candidatura (eleccion_id, partido_id, sigla_local)
        SELECT ${ID}, p.id, p.sigla FROM elections.partido p WHERE p.id IN ${tx(partidos)}
        RETURNING id, partido_id`;
      const c = (partido: number) => cand.find((k) => k.partido_id === partido)!.id;
      const filas: [number, number, number, number, number, number][] = [];
      DEPS.forEach(([e], i) => {
        // Cada partido gana en alguna (el ganador lleva su color).
        filas.push([e, c(partidos[i % 3]!), 1000 + i, 1, 1, 1], [e, c(partidos[(i + 1) % 3]!), 900, 0, 1, 1], [e, c(partidos[(i + 2) % 3]!), 300, 0, 1, 1]);
      });
      filas.push([583897, c(partidos[0]!), 2100, 1, 2, 1], [583897, c(partidos[1]!), 1900, 0, 2, 1]);
      for (const [e, k] of [[BRETANA, 10], [583897, 3], [583933, 2]] as const) {
        filas.push([e, c(partidos[0]!), 700 * k, 3, 1, 2], [e, c(partidos[1]!), 650 * k, 2, 1, 2], [e, c(partidos[2]!), 100 * k, 1, 1, 2]);
      }
      await tx`
        INSERT INTO elections.resultado (eleccion_id, entidad_id, candidatura_id, votos, escanos, vuelta, tier)
        SELECT ${ID}, f.e::bigint, f.c::int, f.v::bigint, f.s::smallint, f.vu::smallint, f.t::smallint
          FROM (VALUES ${tx(filas)}) f(e, c, v, s, vu, t)`;

      // 1. Lo que declara el catálogo y cómo se mira.
      const js = await periodos("FR-AN");
      const cat = await import("../catalogo");
      cat.registrarCatalogoElectoral({ periodos: js, vocabulario: {} });
      const niveles = js.find((j) => j.id === "FR-AN")?.niveles;
      const como = cat.comoSeMiraEleccion(ID);

      // 2. Los colores: los de la BD para su jurisdicción (lo que daba `/api/results`) frente a `/api/datos`.
      const queries = await import("@/lib/queries");
      const celdas = await import("../celdas");
      const circ = await import("../circunscripciones");
      const { servirDatos } = await import("@/lib/datos/servir");
      const { proveedoresDeDatos } = await import("@/lib/dominios/servidor");
      const porSigla = (items: ResultadoAmbito[]) =>
        Object.fromEntries(items.flatMap((f) => (resultadoDe(f)?.partidos ?? []).map((p) => [p.sigla, p.color] as const)));
      const bd = await tx<{ sigla: string; color: string | null; origen: string }[]>`
        SELECT v.sigla, v.color, v.origen_color AS origen FROM elections.v_partido v
         WHERE v.jurisdiccion_id = 'FR-AN' AND v.partido_id IN ${tx(partidos)} ORDER BY v.sigla`;
      const deLaBd = Object.fromEntries(bd.map((f) => [f.sigla, f.color ?? ""]));
      const out: Record<string, { antes: Record<string, string>; despues: Record<string, string> }> = {};
      for (const [vuelta, tier] of [[1, 1], [2, 1], [1, 2]] as const) {
        const resp = await servirDatos(
          celdas.peticionDelResultado({
            jurisdiccion: "FR-AN", vuelta, tier, fecha: "2099-06-11", nivel: "circunscripcion",
            ambito: `id:${FR}`, cartografia: "geoboundaries_cgaz", sinParticipacion: true,
          }),
          { proveedores: proveedoresDeDatos() },
        );
        out[`v${vuelta} t${tier}`] = { antes: deLaBd, despues: porSigla(circ.filasDeCircunscripciones(resp, false)) };
      }

      // 3. La procedencia de la geometría de sus circunscripciones: la ruta frente a la consulta de antes.
      const { GET } = await import("@/app/api/procedencia/route");
      const ruta = await (await GET(new NextRequest(`http://x/api/procedencia?kind=geom&nivel=circunscripcion&eleccion=${ID}`))).text();
      const antes = JSON.stringify({ fuente: await queries.getFuenteGeomCircunscripcion(ID) });
      const sin = await GET(new NextRequest("http://x/api/procedencia?kind=geom&nivel=circunscripcion"));
      return { niveles, como, out, bd, ruta, antes, sin: { estado: sin.status, cuerpo: await sin.json() } };
    });

    expect(r.niveles).toEqual([{ nivel: "circunscripcion", esCircunscripcion: true }]);
    expect(r.como).toEqual({ nivel: "circunscripcion", enSuCartografia: true });
    // Los partidos de la jurisdicción de fuera: el color de la BD para ella.
    for (const [k, { antes, despues }] of Object.entries(r.out)) {
      expect(despues.ZZGRIS, k).toBe(antes.ZZGRIS);
      expect(despues.ZZROJO, k).toBe(antes.ZZROJO);
    }
    expect(r.bd.map((f) => [f.sigla, f.origen])).toEqual([["PSOE", "propio"], ["ZZGRIS", "determinista"], ["ZZROJO", "propio"]]);
    expect(r.out["v1 t1"]!.despues.ZZROJO).toBe("#c0392b");
    expect(r.out["v1 t1"]!.despues.ZZGRIS).not.toBe("#888888");
    // El compartido con el Congreso (no gris): igual. Uno gris compartido tomaría el de su primera
    // jurisdicción por `/api/datos` (`coloresPorPartido`): ver el informe de P9b.
    for (const [k, { antes, despues }] of Object.entries(r.out)) expect(despues.PSOE, k).toBe(antes.PSOE);
    // La procedencia, el mismo texto; sin elección, el 400 de siempre.
    expect(r.ruta).toBe(r.antes);
    // En el PC, las fronteras de esos departamentos son de geoBoundaries, que no está en `raw.raw_sources`:
    // sin fuente que acreditar, como hoy.
    expect(JSON.parse(r.ruta)).toEqual({ fuente: null });
    expect(r.sin).toEqual({ estado: 400, cuerpo: { error: "bad_request", issues: [{ message: "eleccion requerida con nivel=circunscripcion" }] } });
    console.log(`sintética: niveles ${JSON.stringify(r.niveles)}; colores ${JSON.stringify(r.out["v1 t1"])}; procedencia ${r.ruta}`);
  });
});
