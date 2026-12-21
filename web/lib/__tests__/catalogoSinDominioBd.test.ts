// @vitest-environment node
/**
 * Las guardas de la migración 180 (generalización, fase 5, P0), contra una BD real, OPT-IN. La 180
 * mete las medidas electorales (votos, escaños, censo…) en `indicadores.indicador` con una columna
 * nueva `dominio`, y cinco ejes nuevos en `indicadores.dimension`. Las consultas de la app que leen
 * esas tablas ENTERAS dejan fuera lo que tenga dominio (`to_jsonb(x) ->> 'dominio' IS NULL`, que vale
 * antes y después de la migración): el panel de indicadores y sus usos como peso
 * (`listIndicadorCatalogo`, `usosComoPeso`), el vocabulario (`getVocabularioDimensiones`, también
 * `/api/admin/dimensiones`), los metadatos del dato (`leerMetaDato`: `?meta=1` y `?meta=js`), el
 * catálogo de traducciones (`leerCatalogo` de i18n) y la foto del catálogo (`foto-catalogo.mjs`).
 *
 *  1. HOY (sin la 180) las guardas no quitan nada: cada función da, byte a byte, lo mismo que su
 *     consulta de antes (copiada aquí) y, con `DM_PROD_BASE`, lo que sirve producción en `?meta=1`,
 *     `?meta=js` y el vocabulario de `/api/indicadores`.
 *  2. Con la 180 SIMULADA dentro de una transacción que acaba SIEMPRE en ROLLBACK (con
 *     `lock_timeout` y `statement_timeout` cortos): la columna `dominio` en las dos tablas, dos
 *     medidas, un eje con un valor, dos reglas por expresión y un alias de un dominio, todo de
 *     mentira. Las funciones dan lo mismo que hoy, byte a byte; el panel no edita ni borra las de
 *     un dominio. (Que lo de mentira está de verdad: una consulta sin guarda sí lo ve.)
 *
 * `DATABASE_URL_CATALOGO_DOMINIO_TEST`: un rol que pueda hacer `ALTER TABLE` en `indicadores` (el
 * propietario). La transacción toma `ACCESS EXCLUSIVE` en `indicador` y `dimension` mientras dura
 * (un par de segundos): mejor contra un Postgres propio; contra la BD del PC, con la máquina quieta.
 *
 * Receta en el PC: `docker run --rm --cpus 4 --user 1001:1001 --network datamaps_net --env-file
 * <repo>/.env -e HOME=/tmp -v <checkout>:/repo -w /repo/web node:22-alpine sh -c
 * 'DATABASE_URL_CATALOGO_DOMINIO_TEST="$DATABASE_URL" DM_PROD_BASE=http://datamaps-web-prod:3000
 * node_modules/.bin/vitest run lib/__tests__/catalogoSinDominioBd.test.ts'`.
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

const url = process.env.DATABASE_URL_CATALOGO_DOMINIO_TEST;
const prod = process.env.DM_PROD_BASE;
if (url) process.env.DATABASE_URL = url;

type Sql = (typeof import("@/lib/db"))["sql"];

const enlace = vi.hoisted(() => ({ real: null as unknown, tx: null as unknown }));

vi.mock("@/lib/db", async (importOriginal) => {
  const real = await importOriginal<typeof import("@/lib/db")>();
  enlace.real = real.sql;
  // La conexión de la transacción si hay una abierta; si no, la real. También sus métodos (`sql.json`).
  const actual = () => (enlace.tx ?? real.sql) as unknown as ((...x: unknown[]) => unknown) & Record<string | symbol, unknown>;
  const sql = new Proxy(function () {}, {
    apply: (_f, _this, a: unknown[]) => actual()(...a),
    get: (_f, p) => actual()[p],
  });
  return { ...real, sql };
});

class Deshacer extends Error {}

async function enTransaccion<T>(fn: (tx: Sql) => Promise<T>): Promise<T> {
  let out: T | undefined;
  try {
    await (enlace.real as Sql).begin(async (tx) => {
      const t = tx as unknown as Sql;
      await t`SET LOCAL statement_timeout = '10s'`;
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

/** Los códigos que alguna regla usa de peso (los que `/admin` pregunta), y uno que no. */
async function pesos(db: Sql): Promise<string[]> {
  const filas = await db<{ c: string }[]>`
    SELECT peso_indicador AS c FROM indicadores.indicador WHERE peso_indicador IS NOT NULL
    UNION SELECT peso_indicador FROM indicadores.dimension_valor WHERE peso_indicador IS NOT NULL
    UNION SELECT peso_indicador FROM indicadores.regla_agregacion_expresion WHERE peso_indicador IS NOT NULL
    ORDER BY 1`;
  return [...filas.map((f) => f.c), "pib"];
}

/** Todo lo que sale de las consultas con guarda, como texto (lo que viajaría). */
async function leerTodo(db: Sql) {
  const q = await import("@/lib/queries");
  const { leerMetaDato } = await import("@/lib/catalogo/metaDatoServidor");
  const { usosComoPeso } = await import("@/lib/catalogo/usosComoPeso");
  const i18n = await import("@/lib/i18n/catalogoServidor");
  const { leerCatalogo: foto } = await import("../../scripts/nucleo/foto-catalogo.mjs");
  const usos: Record<string, string[]> = {};
  for (const c of await pesos(db)) usos[c] = await usosComoPeso(c);
  return {
    panel: JSON.stringify(await q.listIndicadorCatalogo()),
    vocabulario: JSON.stringify(await q.getVocabularioDimensiones()),
    meta: JSON.stringify(await leerMetaDato(db)),
    usos: JSON.stringify(usos),
    i18nEn: JSON.stringify(await i18n.leerCatalogo("en")),
    foto: JSON.stringify(await foto(db)),
  };
}

let hoy: Awaited<ReturnType<typeof leerTodo>>;

describe.skipIf(!url)("guardas de la 180: lo de un dominio no entra en el catálogo del núcleo", () => {
  beforeAll(async () => {
    await import("@/lib/db"); // carga el doble de arriba, que guarda la conexión real en `enlace`
    const t0 = Date.now();
    hoy = await leerTodo(enlace.real as Sql);
    console.log(`leerTodo sin transacción: ${Date.now() - t0} ms`);
  }, 60_000);

  afterAll(async () => {
    await (enlace.real as Sql | null)?.end();
  });

  it("hoy no quitan nada: lo mismo que las consultas de antes, byte a byte", async () => {
    const db = enlace.real as Sql;
    const panelAntes = await db`
      SELECT i.codigo, i.nombre, i.unidad_defecto, i.descripcion,
             (SELECT count(*)::int FROM indicadores.fuente_serie fs WHERE fs.indicador = i.codigo) AS n_series,
             x.j ->> 'magnitud' AS magnitud,
             x.j ->> 'agregacion' AS agregacion,
             x.j ->> 'peso_indicador' AS peso_indicador,
             COALESCE(x.j -> 'peso_dimensiones', '{}'::jsonb) AS peso_dimensiones,
             COALESCE(x.j -> 'peso_hereda', '[]'::jsonb) AS peso_hereda
        FROM indicadores.indicador i
       CROSS JOIN LATERAL (SELECT to_jsonb(i) AS j) x
       ORDER BY i.codigo`;
    expect(hoy.panel).toBe(JSON.stringify(panelAntes));
    const vocabularioAntes = await db`
      SELECT d.clave,
             d.nombre,
             COALESCE(NULLIF(btrim(to_jsonb(d) ->> 'ausencia_abrev'), ''), d.ausencia) AS ausencia,
             d.orden::int AS orden,
             COALESCE(
               (SELECT json_agg(json_build_object(
                         'valor', v.valor, 'nombre', v.nombre, 'abrev', v.abrev, 'orden', v.orden
                       ) ORDER BY v.orden, v.valor)
                  FROM indicadores.dimension_valor v
                 WHERE v.dimension = d.clave),
               '[]'::json) AS valores
        FROM indicadores.dimension d
       ORDER BY d.orden, d.clave`;
    expect(hoy.vocabulario).toBe(JSON.stringify(vocabularioAntes));
    const usosAntes: Record<string, string[]> = {};
    for (const c of await pesos(db)) {
      const filas = await db<{ uso: string }[]>`
        SELECT 'indicador ' || i.codigo AS uso FROM indicadores.indicador i
         WHERE i.peso_indicador = ${c} AND i.codigo <> ${c}
        UNION ALL
        SELECT 'eje ' || v.dimension || '=' || v.valor FROM indicadores.dimension_valor v WHERE v.peso_indicador = ${c}
        UNION ALL
        SELECT 'expresion ' || r.indicador || ' ' || r.cuando::text FROM indicadores.regla_agregacion_expresion r
         WHERE r.peso_indicador = ${c}
         ORDER BY 1`;
      usosAntes[c] = filas.map((f) => f.uso);
    }
    expect(hoy.usos).toBe(JSON.stringify(usosAntes));
    expect(Object.values(usosAntes).some((u) => u.length > 0)).toBe(true);
  }, 60_000);

  it.skipIf(!prod)("hoy, lo mismo que sirve producción: ?meta=1, ?meta=js y el vocabulario del catálogo", async () => {
    const texto = async (ruta: string) => {
      const r = await fetch(`${prod}${ruta}`);
      expect(r.status, ruta).toBe(200);
      return r.text();
    };
    expect(await texto("/api/indicadores?meta=1")).toBe(hoy.meta);
    expect(await texto("/api/indicadores?meta=js")).toBe(`globalThis.__DATAMAPS_META__=${hoy.meta};\n`);
    const catalogo = JSON.parse(await texto("/api/indicadores")) as { vocabulario: unknown };
    expect(JSON.stringify(catalogo.vocabulario)).toBe(hoy.vocabulario);
  }, 60_000);

  it("con la 180 simulada (columna y filas de un dominio, de mentira), lo mismo que hoy", async () => {
    const r = await enTransaccion(async (tx) => {
      const t0 = Date.now();
      await tx`ALTER TABLE indicadores.indicador ADD COLUMN dominio text`;
      await tx`ALTER TABLE indicadores.dimension ADD COLUMN dominio text`;
      await tx`INSERT INTO indicadores.dimension (clave, nombre, orden, dominio) VALUES ('p0_partido', 'Partido (P0)', 1, 'electoral')`;
      await tx`INSERT INTO indicadores.dimension_valor (dimension, valor, nombre, magnitud, agregacion)
               VALUES ('p0_partido', 'x', 'X', 'extensiva', 'suma')`;
      await tx`INSERT INTO indicadores.indicador (codigo, nombre, magnitud, agregacion, dominio)
               VALUES ('p0_votos', 'Votos (P0)', 'extensiva', 'suma', 'electoral')`;
      await tx`INSERT INTO indicadores.indicador (codigo, nombre, magnitud, agregacion, peso_indicador, dominio)
               VALUES ('p0_participacion', 'Participación (P0)', 'intensiva', 'media_ponderada', 'poblacion', 'electoral')`;
      await tx`INSERT INTO indicadores.regla_agregacion_expresion (indicador, cuando, orden, agregacion)
               VALUES ('p0_votos', '{"p0_partido": "x"}', 1, 'no_agregable')`;
      await tx`INSERT INTO indicadores.regla_agregacion_expresion (indicador, cuando, orden, agregacion, peso_indicador)
               VALUES ('p0_participacion', '{"p0_partido": "x"}', 1, 'media_ponderada', 'poblacion')`;
      await tx`INSERT INTO indicadores.indicador_alias (codigo_viejo, codigo, dimensiones) VALUES ('p0_votos_viejo', 'p0_votos', '{}')`;
      // Sin guarda, lo de mentira se ve: la prueba no pasa en falso.
      const [vistos] = await tx<[{ n: number }]>`
        SELECT (SELECT count(*) FROM indicadores.indicador WHERE codigo LIKE 'p0\\_%')
             + (SELECT count(*) FROM indicadores.dimension WHERE clave LIKE 'p0\\_%')
             + (SELECT count(*) FROM indicadores.regla_agregacion_expresion WHERE indicador LIKE 'p0\\_%')
             + (SELECT count(*) FROM indicadores.indicador_alias WHERE codigo LIKE 'p0\\_%') AS n`;
      const con = await leerTodo(tx);
      const q = await import("@/lib/queries");
      const editado = await q.updateIndicador("p0_votos", {
        nombre: "otro", unidad_defecto: "", descripcion: "", magnitud: "extensiva", agregacion: "suma",
        peso_indicador: null, peso_dimensiones: {}, peso_hereda: [],
      });
      const borrado = await q.deleteIndicador("p0_votos");
      const [sigue] = await tx<[{ nombre: string }]>`SELECT nombre FROM indicadores.indicador WHERE codigo = 'p0_votos'`;
      return { vistos: Number(vistos.n), con, editado, borrado, sigue: sigue?.nombre, ms: Date.now() - t0 };
    });
    expect(r.vistos).toBe(6); // 2 medidas, 1 eje, 2 reglas y 1 alias
    expect(r.con).toEqual(hoy);
    expect(r.editado).toBe(false);
    expect(r.borrado).toBe(false);
    expect(r.sigue).toBe("Votos (P0)");
    // La transacción dura poco: retiene `indicador` y `dimension` mientras tanto.
    expect(r.ms).toBeLessThan(8_000);
  }, 60_000);
});
