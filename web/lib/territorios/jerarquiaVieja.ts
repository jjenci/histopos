// ─────────────────────────────────────────────────────────────────────────────
// La raíz y la escalera de la FORMA VIEJA (generalización, fase 3, S5), leídas de la jerarquía de
// cada cartografía (`geo.ubicacion_nivel`, migración 169) en vez de las tablas por nivel
// (`geo.nacion`, `geo.comunidad_autonoma`, `geo.provincia`, `relationships.belongs_to`). La usan los
// lectores que aún nombran una ubicación por (nivel, código): el ámbito de `/api/results`
// (`./ambitoViejo`, fase 5), el autocompletado de relaciones de la administración
// (`lib/ingesta/queries/territoriosRelaciones.ts`) y la ficha de los agentes (`lib/agentes/ficha.ts`).
// `/api/subregiones` se fue en C4, `/api/ccaa` en C5b, `/api/hierarchy` en C9b y las ramas viejas de
// `/api/geom` (con su lista de subregiones por cartografía) en C14a: el cliente lee la jerarquía de
// `/api/ubicaciones` y la geometría del camino general.
//
// LA FORMA VIEJA nombra cada ubicación por (nivel, código) en la escalera española de `geo.nivel`.
// Aquí no se escribe ningún nivel; todo sale de la BD:
//   - LA RAÍZ es un ámbito cuyos niveles del dato (`geo.nivel_local.nivel_dato`) son niveles de la
//     escalera vieja (`geo.nivel`) en su cartografía de DEFECTO (`geo.cartografia_de(ámbito,
//     NULL)`), y si hay varios, el que cubre más pasos de la escalera: hoy (España, ign_es), con
//     cuatro. Así no la mueve dar niveles del dato a otra cartografía de España (Natural Earth, la
//     prueba del «segundo país») ni a otro país con menos pasos; solo un empate exacto la deja sin
//     raíz. El mismo cruce ancla las dos escaleras: profundidad declarada = `geo.nivel.depth` +
//     desfase (hoy 1: la comunidad autónoma está en la profundidad 1 y en la `depth` 0).
//   - EL NIVEL de una unidad es el nivel del dato de su profundidad: bajo la raíz, el de la raíz
//     (sus filas de `nivel_local`); de ella hacia arriba, el del mundo (`geo.niveles_de`). Donde
//     el dato no dice nada, el de la escalera vieja en esa profundidad: así salen la subregión
//     (que no es un nivel de `indicadores.nivel_esquema`) y la raíz misma.
//   - EL CÓDIGO, el del esquema de ese nivel (`indicadores.nivel_esquema`) con la regla de
//     `/api/ubicaciones` (`codigoDe`): el INE en las provincias.
// ─────────────────────────────────────────────────────────────────────────────

import { sql } from "@/lib/db";
import { reservaEsquemas } from "./ubicaciones";

/**
 * Niveles bajo la raíz cuyas unidades se nombran por su clave (`id:N`): los que el cliente pide por el
 * camino general y casa por entidad (fase 3: las comunidades desde C5a, las provincias desde C6a, los
 * municipios desde C7 y las secciones desde C8). Hoy son todos los de la escalera bajo la raíz; la raíz
 * misma también se nombra por su clave desde C9a (`nivelesPorClave`, que lee la ficha de los agentes).
 */
export const NIVELES_POR_CLAVE = 4;

/** La raíz de la forma vieja y el anclaje de la escalera vieja (ver la cabecera). */
export interface RaizVieja {
  entidad: number;
  cartografia: string;
  /** Su profundidad declarada en la cartografía (la de un país: 0). */
  profundidad: number;
  /** Profundidad declarada menos `geo.nivel.depth`. */
  desfase: number;
}

/**
 * Lo que valen en el proceso la raíz y su escalera (`leerRaizVieja`, `leerEscaleraVieja`) antes de
 * volver a leerlas, como `hayCanonica` (`./canonica`). Solo cambian con `niveles-load` o
 * `niveles-refrescar`; tras ellos, como mucho este tiempo con las de antes. Leer la raíz cuesta
 * unos milisegundos (12 ms en una sesión nueva de psql) y la piden en cada petición los lectores que
 * aún acotan por nivel (`/api/results`, por las escaleras del dato): sin guardarla, los municipios de
 * una provincia por la geometría vieja (S4c, ya fuera) bajaban de 174 a 125 peticiones por segundo con
 * 8 clientes.
 */
export const VIGENCIA_RAIZ_MS = 30_000;

/** Una lectura guardada `VIGENCIA_RAIZ_MS`, compartida por las peticiones que llegan mientras vale. */
interface Guardada<T> {
  valor: Promise<T>;
  hasta: number;
}

/**
 * `leer` guardada en `huecos[clave]` `VIGENCIA_RAIZ_MS`: las peticiones que llegan mientras vale (también
 * las simultáneas) comparten la misma lectura. Un error no se guarda, ni lo que `guardable` rechace:
 * la siguiente vuelve a leer.
 */
function guardada<T>(
  huecos: Map<string, Guardada<T>>,
  clave: string,
  leer: () => Promise<T>,
  guardable: (v: T) => boolean = () => true,
): Promise<T> {
  const ahora = Date.now();
  const ya = huecos.get(clave);
  if (ya && ahora < ya.hasta) return ya.valor;
  const valor = leer();
  const esta = { valor, hasta: ahora + VIGENCIA_RAIZ_MS };
  huecos.set(clave, esta);
  const olvidarEsta = () => {
    if (huecos.get(clave) === esta) huecos.delete(clave);
  };
  valor.then((v) => (guardable(v) ? undefined : olvidarEsta()), olvidarEsta);
  return valor;
}

const raices = new Map<string, Guardada<RaizVieja | null>>();

/**
 * La raíz (ver la cabecera), guardada `VIGENCIA_RAIZ_MS`. `null` si la BD no da una, y eso no se
 * guarda: tras `niveles-load` se ve en la petición siguiente.
 */
export function leerRaizVieja(): Promise<RaizVieja | null> {
  return guardada(raices, "", consultarRaizVieja, (r) => r !== null);
}

/** Olvida la raíz y las escaleras guardadas (tests, y quien acabe de cambiar `geo.nivel_local`). */
export function olvidarRaizVieja(): void {
  raices.clear();
  escaleras.clear();
}

/**
 * La raíz (ver la cabecera): de los (ámbito, cartografía, desfase) con niveles del dato en la
 * escalera vieja, los de la cartografía de defecto del ámbito, y de ellos el que cubre más pasos
 * de la escalera. `null` si no queda ninguno (BD sin `niveles-load`) o los dos primeros empatan.
 */
async function consultarRaizVieja(): Promise<RaizVieja | null> {
  // MATERIALIZED: sin él, Postgres empuja los filtros de `profundidad_de` y `cartografia_de` al
  // recorrido de `nivel_local` y los evalúa en sus ~1.000 filas (65 ms) en vez de en las pocas
  // que quedan.
  const filas = await sql<(RaizVieja & { pasos: number })[]>`
    WITH a AS MATERIALIZED (
      SELECT l.ambito_id AS entidad, l.cartografia_id AS cartografia,
             l.profundidad_rel - g.depth AS desfase, count(DISTINCT g.key)::int AS pasos
        FROM geo.nivel_local l
        JOIN geo.nivel g ON g.key = l.nivel_dato AND g.activo
       GROUP BY l.ambito_id, l.cartografia_id, l.profundidad_rel - g.depth
    )
    SELECT a.entidad, a.cartografia, p.profundidad, a.desfase + p.profundidad AS desfase, a.pasos
      FROM a
      CROSS JOIN LATERAL (SELECT geo.profundidad_de(a.entidad, a.cartografia) AS profundidad,
                                 geo.cartografia_de(a.entidad, NULL::text) AS defecto) p
     WHERE p.profundidad IS NOT NULL AND p.defecto = a.cartografia
     ORDER BY a.pasos DESC
     LIMIT 2`;
  if (filas.length === 0 || (filas.length > 1 && filas[0].pasos === filas[1].pasos)) return null;
  const { entidad, cartografia, profundidad, desfase } = filas[0];
  return { entidad, cartografia, profundidad, desfase };
}

/**
 * CTE `nivel(profundidad, nivel, escalera)`: el nivel viejo de cada profundidad declarada en la
 * cartografía de la raíz. `nivel`, el del dato (bajo la raíz, sus filas de `nivel_local`, las del
 * anclaje; de ella hacia arriba, el del mundo, de `geo.niveles_de`) o, si no hay, el de la
 * escalera vieja; `escalera`, solo el de la escalera (el de la raíz en su propio árbol). Sin
 * `mundo`, solo las profundidades bajo la raíz (y la escalera entera).
 */
export const nivelesViejos = (r: RaizVieja, mundo = true) => sql`
  escalera AS (
    SELECT g.key AS nivel, g.depth + ${r.desfase}::int AS profundidad
      FROM geo.nivel g
     WHERE g.activo
  ), dato AS (
    SELECT ${r.profundidad}::int + l.profundidad_rel AS profundidad, l.nivel_dato
      FROM geo.nivel_local l
     WHERE l.ambito_id = ${r.entidad}::bigint AND l.cartografia_id = ${r.cartografia}
       AND l.profundidad_rel > 0 AND l.nivel_dato IS NOT NULL
    ${
      mundo
        ? sql`UNION ALL
    SELECT n.profundidad, n.nivel_dato
      FROM geo.niveles_de(NULL::bigint, ${r.cartografia}::text, NULL::date) n
     WHERE n.profundidad <= ${r.profundidad}::int`
        : sql``
    }
  ), nivel AS (
    SELECT coalesce(d.profundidad, e.profundidad) AS profundidad,
           coalesce(d.nivel_dato, e.nivel) AS nivel, e.nivel AS escalera
      FROM dato d
      FULL JOIN escalera e ON e.profundidad = d.profundidad
  )`;

/** Un paso de la escalera vieja en la cartografía de la raíz: la fila de `nivelesViejos(r, false)`. */
export interface PasoViejo {
  /** Profundidad declarada. */
  profundidad: number;
  /** El nivel del dato de esa profundidad o, si no hay, el de la escalera. */
  nivel: string | null;
  /** El nivel de la escalera vieja (`geo.nivel`), si lo es. */
  escalera: string | null;
  /** El esquema de los códigos de ese nivel de la escalera (`indicadores.nivel_esquema`). */
  esquema: string | null;
}

/** La escalera vieja bajo una raíz, como la lee `leerEscaleraVieja`. */
export interface EscaleraVieja {
  /** Sus pasos, por profundidad. */
  pasos: PasoViejo[];
  /** Los esquemas de reserva de la regla del código en la cartografía de la raíz (`reservaEsquemas`). */
  reserva: string[];
}

const escaleras = new Map<string, Guardada<EscaleraVieja>>();

/**
 * Los pasos de la escalera vieja bajo la raíz `r` (la CTE de `nivelesViejos(r, false)`, con el
 * esquema de cada uno) y los esquemas de reserva de la regla del código en su cartografía, guardados
 * `VIGENCIA_RAIZ_MS` como la raíz: quien solo los necesita para elegir el paso, nombrar sus
 * antepasados o escribir sus códigos no los vuelve a calcular en cada consulta.
 */
export function leerEscaleraVieja(r: RaizVieja): Promise<EscaleraVieja> {
  return guardada(escaleras, `${r.entidad}|${r.cartografia}|${r.profundidad}|${r.desfase}`, async () => {
    const [f] = await sql<{ pasos: PasoViejo[]; reserva: string[] }[]>`
      WITH ${reservaEsquemas(r.cartografia)}, ${nivelesViejos(r, false)}
      SELECT (SELECT x.esquemas FROM reserva x) AS reserva,
             coalesce(json_agg(json_build_object('profundidad', n.profundidad, 'nivel', n.nivel,
                                                 'escalera', n.escalera, 'esquema', ne.esquema)
                               ORDER BY n.profundidad), '[]') AS pasos
        FROM nivel n
        LEFT JOIN indicadores.nivel_esquema ne ON ne.nivel = n.escalera`;
    return { pasos: f?.pasos ?? [], reserva: f?.reserva ?? [] };
  });
}

/**
 * Los niveles de la escalera vieja cuyas unidades se nombran por su clave, por su clave de nivel
 * (`geo.nivel.key`): el de la raíz (C9a) y los de las profundidades bajo ella hasta
 * `NIVELES_POR_CLAVE`, en su escalera (`leerEscaleraVieja`, guardada). Sin nombres de nivel: los pone
 * la BD.
 */
export async function nivelesPorClave(r: RaizVieja): Promise<string[]> {
  const { pasos } = await leerEscaleraVieja(r);
  return pasos
    .filter((p) => p.escalera !== null && p.profundidad >= r.profundidad && p.profundidad <= r.profundidad + NIVELES_POR_CLAVE)
    .map((p) => p.escalera as string);
}
