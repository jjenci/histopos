// @vitest-environment node
/**
 * El lector de la cartografía electoral (`servidor/cartografia.ts`, fase 3, C13) contra una BD real,
 * OPT-IN. Lo que se llama es la función de la app, no SQL copiado.
 *
 *  - `DATABASE_URL_CIRCUNSCRIPCIONES_TEST` (el rol de la web, `app_web`; solo lee): la consulta corre
 *    con sus permisos sobre las generales de 2023, que desde la migración 178 (fase 5) tienen sus 52
 *    circunscripciones genéricas en el tier 1 (las provincias, ninguna dentro de otra: sin
 *    contenedoras), con los colores del mapa político de la geometría de antes; sobre una elección sin
 *    circunscripciones genéricas, si la BD tiene alguna (se busca por consulta: una colección vacía), y
 *    sobre una que no existe (404).
 *  - `DATABASE_URL_CIRCUNSCRIPCIONES_ESCRITURA_TEST` (un rol que pueda escribir
 *    `elections.circunscripcion`): dentro de una transacción que acaba SIEMPRE en ROLLBACK (con
 *    `statement_timeout` y `lock_timeout` cortos), quita las circunscripciones de las generales de 2023
 *    y les da unas de prueba con entidades reales —Burgos y León en el tier 1; Castilla y León y Burgos
 *    en el tier 2— y comprueba quién contiene a quién: el padre servido de cada unidad, que las que
 *    contienen a otras del mismo tier no son unidades de la vista y el nivel de las contenedoras con
 *    cuántas contiene. (Comprobaba además que `/api/results` dejaba fuera las mismas: la ruta se borró
 *    en la fase 5, P11; el resultado por circunscripción va por `/api/datos`.) Y, con las 52 provincias de España en el tier 1 y
 *    en el tier 2 junto con sus comunidades (que las contienen), los COLORES del mapa político por
 *    feature y en los dos temas: los de la geometría de antes (`getGeomCircunscripciones`, quitadas
 *    las que agrupan, como hacía el punto único) frente a los de la cartografía del dominio tal como
 *    la lee el cliente (`adaptarColeccion`). No deja nada. La de antes se fue con su rama de
 *    `/api/geom` en la fase 3, C14a: aquí va su SQL copiada (`geomCircunscripcionesDeAntes`), como el
 *    contorno efectivo viejo en `contornoEfectivoBd.test.ts`.
 *
 * Receta en el PC: `docker run --rm --user 1001:1001 --network datamaps_net --env-file
 * <repo>/.env [--env-file <repo>/.env.web-prod] -e HOME=/tmp -v <checkout>:/repo
 * -w /repo/web node:22-alpine sh -c 'DATABASE_URL_CIRCUNSCRIPCIONES_TEST="$DATABASE_URL"
 * node_modules/.bin/vitest run lib/dominios/electoral/__tests__/cartografiaElectoralBd.test.ts'`.
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

const urlLectura = process.env.DATABASE_URL_CIRCUNSCRIPCIONES_TEST;
const urlEscritura = process.env.DATABASE_URL_CIRCUNSCRIPCIONES_ESCRITURA_TEST;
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

const ES = "generales-2023-07-23";
const ESP = "id:281531";
const BURGOS = 283101;
const LEON = 283121;
const CYL = 283077;

import type { GeoFeatureCollection } from "@/lib/types";

/**
 * La geometría de las circunscripciones de una elección como la servía `/api/geom?nivel=circunscripcion`
 * hasta la fase 3, C14a (`getGeomCircunscripciones` de `lib/queries.ts`, con su CTE de relaciones),
 * copiada tal cual: la referencia de los colores de antes.
 */
async function geomCircunscripcionesDeAntes(tx: Sql, eleccionId: string, tier: number, tolerance: number): Promise<string> {
  const [row] = await tx<[{ fc: string }]>`
    WITH rel AS (
      SELECT ci.entidad_id,
        EXISTS (
          SELECT 1 FROM geo.entidad_jerarquia j
          JOIN elections.circunscripcion h
            ON h.entidad_id = j.hijo_id AND h.eleccion_id = ci.eleccion_id AND h.tier = ci.tier
          WHERE j.padre_id = ci.entidad_id AND j.tipo = 'contiene'
        ) AS agrupa,
        (
          SELECT COALESCE(pc.codigo, p.entidad_id::text)
          FROM geo.entidad_jerarquia j
          JOIN elections.circunscripcion p
            ON p.entidad_id = j.padre_id AND p.eleccion_id = ci.eleccion_id
          LEFT JOIN LATERAL (
            SELECT c.codigo FROM geo.entidad_codigo c
            WHERE c.entidad_id = p.entidad_id AND c.esquema = p.esquema
            ORDER BY c.primario DESC LIMIT 1
          ) pc ON true
          WHERE j.hijo_id = ci.entidad_id AND j.tipo = 'contiene'
          ORDER BY p.tier DESC
          LIMIT 1
        ) AS padre
      FROM elections.circunscripcion ci
      WHERE ci.eleccion_id = ${eleccionId} AND ci.tier = ${tier}
    )
    SELECT json_build_object(
      'type', 'FeatureCollection',
      'features', COALESCE(json_agg(json_build_object(
        'type', 'Feature',
        'id', COALESCE(cod.codigo, ci.entidad_id::text),
        'properties', json_build_object(
          'clave', COALESCE(cod.codigo, ci.entidad_id::text),
          'nombre', en.nombre,
          'entidad_id', ci.entidad_id,
          'escanos_circunscripcion', ci.escanos,
          'fuente_id', f.fuente_id,
          'agrupa', COALESCE(rel.agrupa, false),
          'padre', rel.padre
        ),
        'geometry', ST_AsGeoJSON(
          ST_SimplifyPreserveTopology(COALESCE(f.geom_simple, f.geom), ${tolerance}::float), 6
        )::json
      )), '[]'::json)
    )::text AS fc
    FROM elections.circunscripcion ci
    JOIN elections.eleccion e ON e.id = ci.eleccion_id
    JOIN geo.entidad en ON en.id = ci.entidad_id
    JOIN LATERAL (
      SELECT fr.fuente_id, fr.geom, fr.geom_simple
      FROM geo.entidad_frontera fr
      WHERE fr.entidad_id = ci.entidad_id
        AND fr.vigencia @> e.fecha
        AND GeometryType(fr.geom) = 'MULTIPOLYGON'
      ORDER BY (fr.origen_modelo = 'elections.circunscripcion') DESC, fr.id DESC
      LIMIT 1
    ) f ON true
    LEFT JOIN LATERAL (
      SELECT c.codigo FROM geo.entidad_codigo c
      WHERE c.entidad_id = ci.entidad_id AND c.esquema = ci.esquema
      ORDER BY c.primario DESC LIMIT 1
    ) cod ON true
    LEFT JOIN rel ON rel.entidad_id = ci.entidad_id
    WHERE ci.eleccion_id = ${eleccionId} AND ci.tier = ${tier}
      AND e.deleted_at IS NULL
  `;
  return row.fc;
}

interface Coleccion {
  nivel: string;
  features: Array<{ id: number; properties: { clave: string; padre: string | null; nHijos: number; profundidad: null } }>;
}

describe.skipIf(!url)("cartografía electoral contra la BD", { timeout: 60_000 }, () => {
  let lector: typeof import("../servidor/cartografia");

  beforeAll(async () => {
    vi.stubEnv("DATABASE_URL", url!);
    vi.resetModules();
    globalThis._sql = undefined;
    lector = await import("../servidor/cartografia");
  });

  afterAll(async () => {
    await (enlace.real as Sql | null)?.end?.({ timeout: 5 });
    vi.unstubAllEnvs();
  });

  const pedir = (tier: number, nivel: number) =>
    lector.leerCartografiaCircunscripciones({
      cartografia: `electoral:${ES}:${tier}`, ambito: ESP, padre: null, fecha: null, nivel, bbox: null, locale: "es",
    });

  it("las generales de 2023: sus 52 circunscripciones del tier 1, ninguna dentro de otra", async () => {
    const r = await pedir(1, 2);
    if (!r.ok) throw new Error(r.mensaje);
    const fc = JSON.parse(r.fc) as Coleccion;
    expect(r.vacia).toBe(false);
    expect(fc.features).toHaveLength(52);
    expect(new Set(fc.features.map((f) => f.properties.clave)).size).toBe(52);
    expect(fc.features.every((f) => f.properties.nHijos === 0 && f.properties.padre === null && f.properties.profundidad === null)).toBe(true);
    // Sin contenedoras: el nivel de encima sale vacío.
    const c = await pedir(1, 1);
    expect(c.ok && (JSON.parse(c.fc) as Coleccion).features).toEqual([]);
  });

  it("los colores del mapa político de las 52, por feature y en los dos temas, como los de la geometría de antes", async () => {
    const { coloreadoPolitico } = await import("@/lib/core/coloreadoPolitico");
    const { adaptarColeccion } = await import("@/lib/query/territorio/nivelServido");
    const viejo = JSON.parse(await geomCircunscripcionesDeAntes(enlace.real as Sql, ES, 1, 0.002)) as GeoFeatureCollection;
    const r = await pedir(1, 2);
    if (!r.ok) throw new Error(r.mensaje);
    const nuevo = adaptarColeccion(JSON.parse(r.fc));
    expect(nuevo.features.map((f) => f.properties.clave).sort()).toEqual(viejo.features.map((f) => f.properties.clave).sort());
    for (const tema of ["claro", "oscuro"] as const) {
      const porCodigo = (fc: GeoFeatureCollection) =>
        Object.fromEntries(coloreadoPolitico(fc, { tema }).colores.map((c) => [c.clave, c.color]));
      expect(porCodigo(nuevo)).toEqual(porCodigo(viejo));
    }
  });

  it("una elección sin circunscripciones genéricas (si la BD tiene alguna): colección vacía; una que no existe: 404", async () => {
    const sin = await (enlace.real as Sql)<{ id: string }[]>`
      SELECT e.id FROM elections.eleccion e
       WHERE e.deleted_at IS NULL
         AND NOT EXISTS (SELECT 1 FROM elections.circunscripcion c WHERE c.eleccion_id = e.id)
       ORDER BY e.fecha DESC, e.id LIMIT 1`;
    if (sin[0]) {
      const r = await lector.leerCartografiaCircunscripciones({
        cartografia: `electoral:${sin[0].id}:1`, ambito: null, padre: null, fecha: null, nivel: 2, bbox: null, locale: "es",
      });
      expect(r.ok && r.vacia).toBe(true);
      expect(r.ok && (JSON.parse(r.fc) as Coleccion).features).toEqual([]);
    }
    const no = await lector.leerCartografiaCircunscripciones({
      cartografia: "electoral:no-existe-2099-01-01:1", ambito: null, padre: null, fecha: null, nivel: 2, bbox: null, locale: "es",
    });
    expect(no).toMatchObject({ ok: false, estado: 404 });
  });

  it.skipIf(!urlEscritura)("quién contiene a quién, con entidades reales (ROLLBACK)", async () => {
    const r = await enTransaccion(async (tx) => {
      await tx`DELETE FROM elections.circunscripcion WHERE eleccion_id = ${ES}`;
      await tx`
        INSERT INTO elections.circunscripcion (eleccion_id, entidad_id, tier, escanos, esquema) VALUES
          (${ES}, ${BURGOS}, 1, 4, 'ine_provincia'), (${ES}, ${LEON}, 1, 4, 'ine_provincia'),
          (${ES}, ${CYL}, 2, 31, 'ine_ccaa'), (${ES}, ${BURGOS}, 2, 0, 'ine_provincia')`;
      const t1 = await pedir(1, 2);
      const c1 = await pedir(1, 1);
      const t2 = await pedir(2, 2);
      const c2 = await pedir(2, 1);
      return { t1, c1, t2, c2 };
    });
    const fc = (x: Awaited<ReturnType<typeof pedir>>) => {
      if (!x.ok) throw new Error(x.mensaje);
      return JSON.parse(x.fc) as Coleccion;
    };
    const resumen = (x: Coleccion) => x.features.map((f) => [f.id, f.properties.clave, f.properties.padre, f.properties.nHijos]);
    // Tier 1: Burgos y León, contenidas por Castilla y León (del tier 2), su padre por su código.
    expect(resumen(fc(r.t1))).toEqual([
      [BURGOS, "09", "07", 0],
      [LEON, "24", "07", 0],
    ]);
    expect(fc(r.t1).features.every((f) => f.properties.profundidad === null)).toBe(true);
    // Sus contenedoras: Castilla y León, con las dos.
    expect(resumen(fc(r.c1))).toEqual([[CYL, "07", null, 2]]);
    // Tier 2: Castilla y León contiene a Burgos (del mismo tier): no es unidad de la vista.
    expect(resumen(fc(r.t2))).toEqual([[BURGOS, "09", "07", 0]]);
    expect(resumen(fc(r.c2))).toEqual([[CYL, "07", null, 1]]);
  });

  it.skipIf(!urlEscritura)("los colores del mapa político, por feature y en los dos temas, como antes (ROLLBACK)", async () => {
    const { coloreadoPolitico } = await import("@/lib/core/coloreadoPolitico");
    const { adaptarColeccion } = await import("@/lib/query/territorio/nivelServido");
    const r = await enTransaccion(async (tx) => {
      await tx`DELETE FROM elections.circunscripcion WHERE eleccion_id = ${ES}`;
      await tx`
        INSERT INTO elections.circunscripcion (eleccion_id, entidad_id, tier, escanos, esquema)
        SELECT ${ES}, c.entidad_id, t.tier, 1, c.esquema
          FROM (SELECT DISTINCT entidad_id, esquema FROM geo.entidad_codigo
                 WHERE esquema IN ('ine_provincia') OR (esquema = 'ine_ccaa' AND codigo <> '20')) c
          CROSS JOIN (VALUES (1), (2)) t(tier)
         WHERE c.esquema = 'ine_provincia' OR t.tier = 2`;
      const salida: Record<number, { viejo: GeoFeatureCollection; nuevo: GeoFeatureCollection }> = {};
      for (const tier of [1, 2]) {
        const viejo = JSON.parse(await geomCircunscripcionesDeAntes(tx, ES, tier, 0.002)) as GeoFeatureCollection;
        const nuevo = await pedir(tier, 2);
        if (!nuevo.ok) throw new Error(nuevo.mensaje);
        salida[tier] = {
          viejo: { ...viejo, features: viejo.features.filter((f) => f.properties.agrupa !== true) },
          nuevo: adaptarColeccion(JSON.parse(nuevo.fc)),
        };
      }
      return salida;
    });
    for (const tier of [1, 2]) {
      const { viejo, nuevo } = r[tier]!;
      expect(nuevo.features.length).toBe(52);
      expect(nuevo.features.map((f) => f.properties.clave).sort()).toEqual(viejo.features.map((f) => f.properties.clave).sort());
      for (const tema of ["claro", "oscuro"] as const) {
        const porCodigo = (fc: GeoFeatureCollection) =>
          Object.fromEntries(coloreadoPolitico(fc, { tema }).colores.map((c) => [c.clave, c.color]));
        expect(porCodigo(nuevo)).toEqual(porCodigo(viejo));
      }
    }
  });
});
