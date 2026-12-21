// @vitest-environment node
/**
 * La raíz de la jerarquía vieja (`leerRaizVieja`, fase 3, S5) contra una BD real: qué ámbito
 * sale cuando otros ámbitos o cartografías también tienen niveles del dato de la escalera vieja
 * (`geo.nivel`). La raíz es la de la cartografía de DEFECTO de su ámbito y, entre varias, la que
 * cubre más pasos; sin ninguna, o con un empate exacto, no hay (las rutas viejas que la usan dan 503;
 * `/api/ccaa` se fue en la fase 3, C5b, y `/api/hierarchy`, que la servía, en C9b). Con ella, los
 * niveles de su escalera que se nombran por su clave (`nivelesPorClave`, los de la ficha de los
 * agentes). Lo que se llama son las funciones de la app, no SQL copiado.
 *
 * OPT-IN: necesita una BD con la 169 y los niveles del dato cargados (`niveles-load`), y un rol
 * que pueda escribir `geo.nivel_local`. Corre con `DATABASE_URL_JERARQUIA_TEST=postgres://…`;
 * sin la variable (la suite normal, el CI) se salta.
 *
 * NO DEJA NADA: cada caso abre una transacción (con `statement_timeout` y `lock_timeout` cortos)
 * que acaba SIEMPRE en ROLLBACK, y toda consulta de la app va a esa transacción (el `sql` de
 * `@/lib/db` está doblado). Por eso se puede apuntar a la BD del PC. Las filas que toca son las de
 * `geo.nivel_local`, unos segundos.
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

const url = process.env.DATABASE_URL_JERARQUIA_TEST;

type Sql = (typeof import("@/lib/db"))["sql"];

const enlace = vi.hoisted(() => ({ real: null as unknown, tx: null as unknown }));

vi.mock("@/lib/db", async (importOriginal) => {
  const real = await importOriginal<typeof import("@/lib/db")>();
  enlace.real = real.sql;
  // Dentro de un caso, a su transacción. Fuera, al cliente de verdad: solo para los fragmentos que
  // los módulos montan al importarse (`queries.ts`), que no se ejecutan solos; los casos solo
  // consultan dentro de `enTransaccion`.
  const sql = (...a: unknown[]) => ((enlace.tx ?? real.sql) as unknown as (...x: unknown[]) => unknown)(...a);
  return { ...real, sql };
});

class Deshacer extends Error {}

/** `fn` dentro de una transacción que se deshace siempre; devuelve lo que devuelva `fn`. */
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

/** Da a (ámbito, cartografía, profundidad bajo el ámbito) un nivel del dato. */
async function nivelDato(tx: Sql, ambito: string, cartografia: string, rel: number, nivel: string) {
  await tx`
    INSERT INTO geo.nivel_local (ambito_id, cartografia_id, profundidad_rel, fuente_id, nivel_dato)
    VALUES (geo.ubicacion_de(${ambito}), ${cartografia}, ${rel}, '', ${nivel})
    ON CONFLICT (ambito_id, cartografia_id, profundidad_rel) DO UPDATE SET nivel_dato = EXCLUDED.nivel_dato`;
}

const ESP = "iso_3166_1_alpha3:ESP";
const FRA = "iso_3166_1_alpha3:FRA";
const MUNDO = "un_m49:001";

describe.skipIf(!url)("raíz de la jerarquía vieja (BD real, siempre ROLLBACK)", { timeout: 60_000 }, () => {
  let jv: typeof import("@/lib/territorios/jerarquiaVieja");

  beforeAll(async () => {
    vi.stubEnv("DATABASE_URL", url!);
    vi.resetModules();
    globalThis._sql = undefined;
    jv = await import("@/lib/territorios/jerarquiaVieja");
  });

  afterAll(async () => {
    await (enlace.real as Sql | null)?.end();
    globalThis._sql = undefined;
    vi.unstubAllEnvs();
  });

  /** La raíz y los niveles de su escalera por su clave, con lo que haga `preparar` antes. */
  const leer = (preparar: (tx: Sql) => Promise<void> = async () => {}) =>
    enTransaccion(async (tx) => {
      await preparar(tx);
      // La raíz se guarda en el proceso (`VIGENCIA_RAIZ_MS`): cada caso la lee con lo que ha preparado.
      jv.olvidarRaizVieja();
      const [{ esp }] = await tx<{ esp: number }[]>`SELECT geo.ubicacion_de(${ESP}) AS esp`;
      const raiz = await jv.leerRaizVieja();
      const porClave = raiz ? await jv.nivelesPorClave(raiz) : null;
      return { esp, raiz, porClave };
    });

  let hoy: Awaited<ReturnType<typeof leer>>;

  it("hoy: España con la cartografía del IGN, desfase 1", async () => {
    hoy = await leer();
    expect(hoy.raiz).toEqual({ entidad: hoy.esp, cartografia: "ign_es", profundidad: 0, desfase: 1 });
    // El de la raíz y los cuatro de su escalera bajo ella.
    expect(hoy.porClave).toHaveLength(5);
  });

  it("el segundo país (enmienda 5): España con Natural Earth y un nivel del dato no la mueve", async () => {
    const r = await leer((tx) => nivelDato(tx, ESP, "natural_earth", 1, "provincia"));
    expect(r.raiz).toEqual(hoy.raiz);
    expect(r.porClave).toEqual(hoy.porClave);
  });

  it("ni aunque Natural Earth tenga los cuatro pasos de España: no es su cartografía de defecto", async () => {
    const r = await leer(async (tx) => {
      for (const [rel, nivel] of [[1, "ccaa"], [2, "provincia"], [3, "municipio"], [4, "seccion"]] as const) {
        await nivelDato(tx, ESP, "natural_earth", rel, nivel);
      }
    });
    expect(r.raiz).toEqual(hoy.raiz);
    expect(r.porClave).toEqual(hoy.porClave);
  });

  it("otro país con niveles de la escalera en su cartografía de defecto, con menos pasos, no la mueve", async () => {
    const r = await leer(async (tx) => {
      await nivelDato(tx, FRA, "geoboundaries_cgaz", 1, "provincia");
      await nivelDato(tx, FRA, "geoboundaries_cgaz", 2, "municipio");
    });
    expect(r.raiz).toEqual(hoy.raiz);
    expect(r.porClave).toEqual(hoy.porClave);
  });

  it("el mundo con un nivel de la escalera en otra cartografía que la suya no la mueve", async () => {
    // El nivel del dato de los países del mundo pasa a ser otro (es dato); lo que no cambia es la raíz.
    const r = await leer((tx) => nivelDato(tx, MUNDO, "un_m49", 3, "nacion"));
    expect(r.raiz).toEqual(hoy.raiz);
  });

  it("un empate exacto en pasos (otro país con los cuatro de España) deja sin raíz", async () => {
    const r = await leer(async (tx) => {
      for (const [rel, nivel] of [[1, "ccaa"], [2, "provincia"], [3, "municipio"], [4, "seccion"]] as const) {
        await nivelDato(tx, FRA, "geoboundaries_cgaz", rel, nivel);
      }
    });
    expect(r.raiz).toBeNull();
  });

  it("sin niveles del dato (BD sin niveles-load) no hay raíz", async () => {
    const r = await leer(async (tx) => {
      await tx`UPDATE geo.nivel_local SET nivel_dato = NULL WHERE nivel_dato IS NOT NULL`;
    });
    expect(r.raiz).toBeNull();
  });

  it("nada de lo anterior ha quedado en la BD", async () => {
    expect(await leer()).toEqual(hoy);
  });
});
