// ─────────────────────────────────────────────────────────────────────────────
// Las ubicaciones de un ámbito por niveles, en una cartografía y una fecha: lo que sirve
// `GET /api/ubicaciones` (generalización, fase 3, S2). Nace de `arbol` (`./consulta`), que lo
// hace para la gestión por fuente y sin niveles, y lee lo que materializan las migraciones
// 167-169 de la ingesta: `geo.cartografia`, `geo.ubicacion_nivel`, `geo.nivel_local` y sus
// lecturas (`geo.ubicacion_de`, `geo.cartografia_de`, `geo.niveles_de`, `geo.hijas_de`,
// `geo.profundidad_de`).
//
// NIVEL = la profundidad declarada en la cartografía (país 0, subregión −1, región −2, el
// primer nivel bajo el país 1); su clave en el cliente es esa profundidad como texto. Aquí no
// hay ningún nombre de nivel: etiqueta, zoom y nivel del dato son filas de `geo.nivel_local`.
// De las etiquetas, solo las curadas (las de filas sin fuente, `fuente_id = ''`): las que copió
// la ingesta de una fuente (tipos de geoBoundaries en inglés, «gbOpen»…) se quedan en null y el
// cliente pone la genérica. Limpiarlas en la ingesta queda para otra fase.
// La cartografía es la que le toca al ámbito (`geo.cartografia_de`: la elegida si el ámbito
// la admite; España solo admite la del IGN).
//
// CÓDIGO Y ESQUEMA de cada ubicación. Regla de datos, sin un literal por país ni por nivel:
//   1. el esquema del NIVEL DEL DATO de su nivel (`geo.nivel_local.nivel_dato` →
//      `indicadores.nivel_esquema.esquema`), que es el código con el que se piden sus datos.
//      Con el catálogo de niveles cargado (`niveles-load`): `ine_ccaa`, `ine_provincia`,
//      `ine_municipio` e `ine_seccion` en la cartografía del IGN; `iso_3166_1_alpha3` en los
//      países; el id de `world.admin_area` (el `ADM:` de la app) en las divisiones de CGAZ y
//      Natural Earth;
//   2. si el nivel no lo dice, un código PRIMARIO de un esquema que use algún nivel del dato
//      (`indicadores.nivel_esquema`, por su prioridad). Una entidad tiene un primario por
//      fuente: el de una CCAA es también su id de geoBoundaries, y aquí sale el del INE;
//   3. si no, un código primario del esquema de una fuente de la cartografía o del esqueleto
//      de regiones (`geo.cartografia_fuente.fuente_id`, que es también el esquema de sus
//      códigos, como lee `geo.v_profundidad_fuente`): el shapeID de CGAZ, el M49 de una
//      subregión;
//   4. si no, ninguno (`null`): la ubicación se identifica igual por su clave `id:N`.
//   Dentro de un esquema, el código vigente en la fecha; el primario antes y, a igualdad, el menor.
//
// TOPE. Una lista de más de `TOPE_UBICACIONES` unidades no se sirve: la respuesta es un 413
// con la cuenta, y el cliente pide por padre (`padre=`). Se decide ANTES de leer la lista, con
// el recuento del nivel (en el mundo y en un país es el que materializa la ingesta), así que
// rechazar las 649.707 ADM5 de la India cuesta milisegundos y no los 3-4 s de leerlas. El
// número es el del presupuesto de la geometría (plan de la fase 3, § B.3: más de 20.000
// unidades sin bbox no se dibujan): lo que no se puede listar tampoco se pinta.
//
// IDIOMA. En español sale lo que trae la BD. En otro idioma, del catálogo traducido
// (`meta.traduccion` y los nombres de `world.*`, `asegurarCatalogo`): la etiqueta de un nivel
// por su texto (ámbito `nivel_local`) y el nombre de una ubicación como en el explorador (un
// país por su ISO-3, una región o subregión por su nombre, los topónimos tal cual).
//
// BÚSQUEDA (`q=`, fase 3, S8). Con `q`, `ubicaciones` son las unidades de la cartografía que
// casan, en el ámbito (o bajo `padre`) y en el ámbito mismo, por su NOMBRE (contiene lo escrito,
// sin acentos: `geo.plegar`) o por su CÓDIGO (el de la regla de arriba empieza por lo escrito);
// `nivel` las ciñe a una profundidad. En otro idioma se busca y se ordena por el nombre que se
// enseña (un país por su nombre traducido). Orden: el código exacto, luego lo que EMPIEZA por lo
// escrito, luego de arriba abajo (profundidad) y por nombre. Tope: `limite` (20; 50 como mucho).
// Cada una lleva su `camino`: sus antepasados en la cartografía, de la base de la búsqueda (el
// ámbito o el padre, incluidos) a su padre, con su código, sacados de `ubicacion_nivel.camino`.
// Dos maneras, y las decide el tamaño (el recuento de los niveles que se buscan): hasta
// `TOPE_UBICACIONES` unidades, un índice en memoria del ámbito que construye la BD una vez
// (`./indiceBusqueda`). Sin `nivel`, si todos los niveles no caben, se busca en los de arriba que
// caben (en el mundo, los países y su primer nivel; en España, hasta los municipios, 8.205): la
// búsqueda por defecto va siempre por el índice. Un `nivel` que por sí solo pasa del tope (las
// secciones, los ADM2 del mundo) se busca en la BD (`consultaBusqueda`): lo escrito necesita
// `MINIMO_EN_BD` letras o cifras seguidas (si no, 400), los candidatos se acotan antes de calcular
// nada, la consulta tiene `TIEMPO_BUSQUEDA_BD` de tope (si se agota, 503) y se cancela si quien pide
// se va.
// Lo hallado va por su ENTIDAD CANÓNICA (migración 171; S2b, C12c): ella, su padre y cada antepasado
// de su camino, como el listado y la geometría (un estado de EE. UU. hallado en CGAZ es la entidad de
// Natural Earth); se busca y se recorre por la unidad de la cartografía. Por el código solo se busca
// si es PRIMARIO (el de su fuente: el INE, el ISO-3, el M49), no por un id interno (el de
// `world.admin_area` de una división del mundo). Cada una lleva además la etiqueta de su nivel (la que
// da `niveles` al listar su país, guardada un rato por país) y sus marcas de orden (`exacto`,
// `prefijo`), con las que el buscador mezcla los indicadores.
// LA BÚSQUEDA GENERAL (`q` sin ámbito, padre ni nivel; la del buscador desde C12c): el mundo en su
// cartografía y, además, cada ámbito con cartografía PROPIA (`geo.ambito_cartografia`: hoy España con
// la del IGN) en la suya, como `?ambito=<él>&q=`. Del mundo se quita lo que cuelga de esos ámbitos;
// a igual coincidencia (código exacto, nombre que empieza por lo escrito) van antes los ámbitos
// propios (lo que antes buscaba `/api/buscar`: la raíz y sus tres niveles) y luego el mundo (regiones,
// subregiones, países y su primer nivel). Una entidad que sale en los dos lados (el ámbito mismo),
// una vez.
//
// LA ENTIDAD CANÓNICA (migración 171, fase 3, S2b). Desde la 171, `geo.ubicacion_de` da la entidad
// canónica de un territorio (un estado de EE. UU. de CGAZ es la entidad de Natural Earth, la del
// dato), y `geo.niveles_de` y `geo.hijas_de` la aceptan y la devuelven. Pero `geo.ubicacion_nivel`
// sigue por la entidad de cada cartografía: lo que la lee aquí a mano (si el padre está dentro del
// ámbito, el país y el contorno del ámbito, la base de la búsqueda) va por la unidad de la
// cartografía (`geo.entidad_en_cartografia`, `enLaCartografia`). Sin la 171 (la función no está:
// `canonicaEnBd` de `./canonica`, en la consulta de `leerContexto`) cada entidad es la suya y no se traduce nada: el mismo
// código vale antes y después. Con ella, el ámbito sale con la clave y el código de la canónica y
// el nombre de su unidad en la cartografía, como cada ubicación de `geo.hijas_de`.
// ─────────────────────────────────────────────────────────────────────────────

import { sql } from "@/lib/db";
import { filaUnica, filasEnteras } from "@/lib/errorBd";
import { ESQUEMA_PAIS, nombreDeUbicacion } from "@/lib/agentes/etiquetas";
import { PROFUNDIDAD_PAIS, claveDeEntidad } from "@/lib/core/clave";
import { escaparLike } from "@/lib/core/like";
import { TOPE_UNIDADES } from "@/lib/core/resolucion";
import { etiquetaCatalogo, tablaCatalogo, tablaPaises } from "@/lib/i18n/catalogo";
import { asegurarCatalogo } from "@/lib/i18n/catalogoServidor";
import type { Locale } from "@/lib/i18n/rutas";
import { leerGeoCatalogo } from "@/lib/datos/contexto";
import { canonicaEnBd } from "./canonica";
import { leerEscaleras, unidadDeLaRaiz } from "./escaleraDato";
// Solo funciones, que se llaman después de cargar los dos módulos (el índice usa `codigoDe`).
import { VIGENCIA_INDICE_MS, buscarEnIndice, guardadoUnRato, indiceDe, type Guardado, type Hallada } from "./indiceBusqueda";

/** Unidades por lista como mucho (ver la cabecera): las mismas que dibuja `/api/geom` sin bbox. */
export const TOPE_UBICACIONES = TOPE_UNIDADES;

/** Un nivel bajo el ámbito. */
export interface NivelUbicaciones {
  /** La profundidad declarada, como texto. */
  clave: string;
  /** Singular y plural (`null` = sin nombre en el catálogo: el cliente cae al genérico). */
  etiqueta: string | null;
  etiquetaPlural: string | null;
  nUnidades: number;
  /** Alguna de sus unidades tiene contorno en la cartografía (`null` = no se sabe). */
  conFrontera: boolean | null;
  areaKm2: number | null;
  /** Zoom desde el que se enseña (`null` = el cliente lo deriva). */
  zoomMin: number | null;
  /** Token opaco que el cliente devuelve tal cual a `/api/indicadores` y `/api/results`. */
  nivelDato: string | null;
  /**
   * El esquema del código de sus unidades en su nivel del dato (`indicadores.nivel_esquema`): con él se
   * enseña el código de una fila que llega por su código (las de `/api/results`), sin deducir el
   * esquema de su forma (fase 3, C12a, NIV-35). Opcional en el tipo: las respuestas grabadas antes no
   * lo traen.
   */
  esquema?: string | null;
}

/** Una unidad de un nivel. */
export interface Ubicacion {
  clave: string;
  nombre: string;
  codigo: string | null;
  esquema: string | null;
  /** La clave del padre en la cartografía (`null` = una raíz). */
  padre: string | null;
  nHijos: number;
  profundidad: number;
  /** Solo en una búsqueda (`q=`): sus antepasados, de la base de la búsqueda a su padre. */
  camino?: Antepasado[];
  /**
   * Solo en una búsqueda: la etiqueta (singular) de su nivel, la de `geo.nivel_local` para su país
   * y su profundidad en el idioma (la que da `niveles` al listar su país); `null` si no hay una
   * curada (el cliente pone la genérica).
   */
  etiqueta?: string | null;
  /** Solo en una búsqueda: casa por su código entero / su nombre empieza por lo escrito (el orden). */
  exacto?: boolean;
  prefijo?: boolean;
}

/** Un antepasado de una ubicación hallada, con su código según la regla. */
export interface Antepasado {
  clave: string;
  nombre: string;
  codigo: string | null;
  esquema: string | null;
  profundidad: number;
}

export interface AmbitoUbicaciones {
  clave: string;
  nombre: string;
  codigo: string | null;
  esquema: string | null;
  /** `geo.entidad.clase` (migración 168). */
  clase: string | null;
  /** Su profundidad declarada en la cartografía (`null` = no está en ella). */
  profundidad: number | null;
  /**
   * La clave de su padre en la cartografía (`null` = una raíz, o no está en ella), la misma que el
   * `padre` de su fila en un listado: con ella el cliente sabe de quién cuelga una unidad de un nivel
   * que la jerarquía no enumera (un municipio suelto de un grupo o de un escenario, fase 3, C7) sin
   * cortar su código. Opcional en el tipo: las respuestas grabadas antes de C7 no lo traen.
   */
  padre?: string | null;
  /** `[oeste, sur, este, norte]` de su contorno vigente (`null` = no tiene). */
  bbox: [number, number, number, number] | null;
}

export interface RespuestaUbicaciones {
  /** `null` = el mundo. */
  ambito: AmbitoUbicaciones | null;
  cartografia: { id: string; conFecha: boolean };
  niveles: NivelUbicaciones[];
  /**
   * Las unidades del nivel pedido (por defecto, el primero bajo el ámbito o el padre). Con `campos`,
   * de cada una solo su clave y esos campos (`UbicacionParcial`).
   */
  ubicaciones: Ubicacion[];
  /**
   * Solo en el mundo y solo si se piden (`propios`, sin ámbito, padre ni `q`): los ámbitos con
   * cartografía PROPIA (`geo.ambito_cartografia`, la de defecto de cada uno: hoy España con la del
   * IGN), por su clave, y con `propios=N` lo que servirían sus N primeros niveles (`respuestas`). De
   * ellos cuelga la escalera que el cliente nombra por su nivel del dato (fase 3, C9b: la jerarquía
   * sale solo de aquí, sin `/api/hierarchy`; C9c: en una sola respuesta, sin esperas encadenadas).
   */
  ambitosPropios?: AmbitoPropio[];
}

/**
 * Los campos de una ubicación que se pueden pedir con `campos` (la clave va siempre): una lista sin
 * nombres pesa un tercio y basta para colgar cada unidad de su padre (la jerarquía del cliente).
 */
export const CAMPOS_UBICACION = ["nombre", "codigo", "esquema", "padre", "nHijos", "profundidad"] as const;
export type CampoUbicacion = (typeof CAMPOS_UBICACION)[number];
/** Una ubicación de una respuesta con `campos`: su clave y lo pedido. */
export type UbicacionParcial = Pick<Ubicacion, "clave"> & Partial<Omit<Ubicacion, "clave">>;

/** Niveles de unidades de un ámbito propio que caben en una respuesta del mundo (`propios=N`). */
export const MAX_NIVELES_PROPIOS = 3;

/** Un ámbito con cartografía propia (`geo.ambito_cartografia`, la de defecto). */
export interface AmbitoPropio {
  clave: string;
  cartografia: string;
  /**
   * El ámbito visto como UNA sola unidad (fase 4, D14; `unidadDeLaRaiz` de `escaleraDato.ts`, de lo que
   * declara la BD): `nivel`, con qué nivel se nombra esa vista (la clave de nivel del cliente); y
   * `nivelDato`, con qué nivel del dato se piden sus valores. Sin ellos, el ámbito no tiene esa vista.
   */
  nivel?: string;
  nivelDato?: string;
  /**
   * Con `propios=N` (N ≥ 1): lo que serviría `/api/ubicaciones?ambito=<clave>` en la misma petición
   * (`ambito`: su ficha, sus niveles y las unidades del primero, en el idioma pedido) y, de cada nivel
   * siguiente hasta el N, `?ambito=<clave>&nivel=<p>` (`porNivel`, por su profundidad: sin `lang`, con
   * el nombre de su cartografía, como lo pide el cliente). El cliente las guarda en su caché con la
   * clave de esas consultas: no las vuelve a pedir. Sin ellas si alguna no se pudo leer.
   */
  respuestas?: { ambito: RespuestaUbicaciones; porNivel: Record<string, RespuestaUbicaciones> };
}

/**
 * Los ámbitos con cartografía propia de defecto (`geo.ambito_cartografia`), por su id: los que tienen
 * escalera propia. Sin fecha: la tabla no la tiene.
 */
export function leerAmbitosPropios(): Promise<AmbitoPropio[]> {
  return sql<{ entidad: number; cartografia: string }[]>`
    SELECT ac.ambito_id AS entidad, ac.cartografia_id AS cartografia
      FROM geo.ambito_cartografia ac
     WHERE ac.defecto
     ORDER BY ac.ambito_id`.then((filas) =>
    filasEnteras(filas, "ámbitos propios").map((f) => ({
      clave: claveDeEntidad(Number(f.entidad)),
      cartografia: f.cartografia,
    })),
  );
}

export interface PeticionUbicaciones {
  /** Tokens ya validados con `leerClave` (`null` = el mundo / sin padre). */
  ambito: string | null;
  /** De cada ubicación, solo su clave y estos campos (`null` = todos). Sin `q`. */
  campos?: readonly CampoUbicacion[] | null;
  /**
   * En el mundo: los ámbitos con cartografía propia (`null` = no se piden), y con N ≥ 1 lo que
   * servirían sus N primeros niveles (`AmbitoPropio.respuestas`). Sin ámbito, padre ni `q`.
   */
  propios?: number | null;
  padre: string | null;
  /** La cartografía elegida (`null` = la que le toque al ámbito). */
  cartografia: string | null;
  /** Fecha para Postgres (`fechaPostgres`); `null` = hoy, con los recuentos materializados. */
  fecha: string | null;
  /** Profundidad declarada de las ubicaciones que se piden (`null` = el primer nivel). */
  nivel: number | null;
  locale: Locale;
  /** Lo escrito para buscar (`null` = listar un nivel); ya recortado. Ver la cabecera. */
  q?: string | null;
  /** Ubicaciones halladas como mucho (solo con `q`). */
  limite?: number;
  /** Se aborta si quien pide se va: la búsqueda en la BD se cancela. */
  senal?: AbortSignal;
}

export type ResultadoUbicaciones =
  | { ok: true; respuesta: RespuestaUbicaciones }
  | {
      ok: false;
      estado: 400 | 404 | 413;
      error: string;
      mensaje: string;
      detalle?: Record<string, unknown>;
    };

export interface FilaContexto {
  ambito: number | null;
  padre: number | null;
  cartografia: string | null;
  con_fecha: boolean | null;
  elegida_ok: boolean;
  /** Lo escrito (`q`) plegado por la BD (`geo.plegar`): con él se busca en el índice. */
  q_plegado?: string | null;
  /** ¿Tiene la BD la entidad canónica (migración 171)? Ver la cabecera. */
  canonica?: boolean;
}

export interface FilaNivel {
  profundidad: number;
  label_sing: string | null;
  label_plur: string | null;
  n_unidades: number;
  con_frontera: boolean | null;
  area_km2: number | null;
  zoom_min: number | null;
  nivel_dato: string | null;
  /** El esquema del nivel del dato (`indicadores.nivel_esquema`). */
  esquema: string | null;
  /**
   * ¿Es curada la etiqueta? Lo es si su par de textos es el de una fila de `geo.nivel_local` sin
   * fuente (`fuente_id = ''`): las que trae una fuente («gbOpen», «State», «Arrondissement» en
   * singular y plural…) no se enseñan, y el cliente pone la genérica («Divisiones de nivel k»).
   */
  etiqueta_curada: boolean;
}

interface FilaAmbito {
  id: number;
  nombre: string;
  clase: string | null;
  profundidad: number | null;
  /** Su padre en la cartografía (por su canónica, con la 171). */
  padre_id: number | string | null;
  esquema: string | null;
  codigo: string | null;
  oeste: number | null;
  sur: number | null;
  este: number | null;
  norte: number | null;
  /** Es la entidad del mundo: lo que cuelga de ella es toda la cartografía (solo lo mira `q`). */
  mundo?: boolean;
}

export interface FilaUbicacion {
  entidad_id: number;
  nombre: string;
  padre_id: number | null;
  profundidad: number;
  n_hijos: number;
  esquema: string | null;
  codigo: string | null;
}

/** Un antepasado tal como lo da la búsqueda (JSON de Postgres), por su entidad canónica. */
interface FilaAntepasado {
  id: number;
  nombre: string;
  codigo: string | null;
  esquema: string | null;
  profundidad: number;
}

/**
 * Una ubicación hallada (`consultaBusqueda` y el índice). `entidad_id` y `padre_id` son su unidad y la
 * de su padre en la cartografía (las de `geo.ubicacion_nivel`); `canonica` y `padre_canonica`, sus
 * entidades canónicas (migración 171; sin ella, las mismas), que son las que se sirven.
 */
export interface FilaHallada extends FilaUbicacion {
  /** El nombre que se enseña y por el que se busca y ordena (en otro idioma, el traducido). */
  mostrado: string;
  camino: FilaAntepasado[];
  canonica: number;
  padre_canonica: number | null;
  /** Su país en la cartografía (`ubicacion_nivel.pais_id`): de él sale la etiqueta de su nivel. */
  pais_id: number | null;
  exacto: boolean;
  prefijo: boolean;
  /** En la búsqueda general, la cartografía de su lado si no es la de la búsqueda. */
  cartografia?: string;
}

/** Hoy, si no se pidió fecha. */
export const fechaSql = (fecha: string | null) => sql`coalesce(${fecha}::date, current_date)`;

/**
 * La entidad canónica de una fila de `geo.entidad` (`e`, su alias): la de la 171 si la tiene, y si no
 * ella misma. Por `to_jsonb` para no nombrar `canonica_id` en una BD anterior a la 171 (como
 * `lib/agentes/ficha.ts`): la misma consulta vale con ella y sin ella. Una expresión.
 */
export const canonicaDeFila = (e: ReturnType<typeof sql>) =>
  sql`coalesce((to_jsonb(${e})->>'canonica_id')::bigint, ${e}.id)`;

/**
 * Los esquemas de los pasos 2 y 3 de la regla del código, en su orden: los de los niveles del
 * dato por prioridad y luego los de las fuentes de la cartografía y del esqueleto. Una CTE.
 */
export const reservaEsquemas = (cartografia: string) => sql`
  reserva AS (
    SELECT coalesce(array_agg(x.esquema ORDER BY x.o, x.p, x.esquema), '{}') AS esquemas
      FROM (SELECT ne.esquema, 0 AS o, min(ne.prioridad)::int AS p
              FROM indicadores.nivel_esquema ne
             WHERE ne.esquema IS NOT NULL
             GROUP BY ne.esquema
            UNION ALL
            SELECT cf.fuente_id, 1, min(cf.profundidad_desde)::int
              FROM geo.cartografia_fuente cf
             WHERE cf.cartografia_id = ${cartografia} OR cf.profundidad_hasta < 0
             GROUP BY cf.fuente_id) x
  )`;

/**
 * El código de `entidad` según la regla de la cabecera. `esquemaNivel` es el del paso 1 (una
 * expresión SQL); `reserva` tiene que estar en el FROM. Un LATERAL. Lo usa también la jerarquía
 * vieja como adaptador (`./jerarquiaVieja`), con el esquema del nivel viejo.
 */
export const codigoDe = (entidad: ReturnType<typeof sql>, esquemaNivel: ReturnType<typeof sql>, fecha: string | null) => sql`
  LEFT JOIN LATERAL (
    SELECT k.esquema, k.codigo, k.primario
      FROM geo.entidad_codigo k
     WHERE k.entidad_id = ${entidad} AND k.vigencia @> ${fechaSql(fecha)}
       AND (k.esquema = ${esquemaNivel} OR (k.primario AND k.esquema = ANY (reserva.esquemas)))
     ORDER BY CASE WHEN k.esquema = ${esquemaNivel} THEN 0
                   ELSE 1 + array_position(reserva.esquemas, k.esquema) END,
              k.primario DESC, k.codigo
     LIMIT 1) k ON true`;

/**
 * Las entidades de los tokens (canónicas desde la 171), la cartografía que le toca al ámbito, si la
 * elegida existe y si la BD tiene la entidad canónica.
 */
export async function leerContexto(
  p: Pick<PeticionUbicaciones, "ambito" | "padre" | "cartografia" | "fecha" | "q">,
): Promise<FilaContexto> {
  const filas = await sql<FilaContexto[]>`
    WITH t AS (
      SELECT geo.ubicacion_de(${p.ambito}::text, ${p.fecha}::date) AS ambito,
             geo.ubicacion_de(${p.padre}::text, ${p.fecha}::date) AS padre
    )
    SELECT t.ambito, t.padre, c.id AS cartografia, c.con_fecha,
           (${p.cartografia}::text IS NULL
            OR EXISTS (SELECT 1 FROM geo.cartografia x WHERE x.id = ${p.cartografia}::text)) AS elegida_ok,
           geo.plegar(${p.q ?? null}::text) AS q_plegado,
           ${canonicaEnBd()} AS canonica
      FROM t
      LEFT JOIN geo.cartografia c ON c.id = geo.cartografia_de(t.ambito, ${p.cartografia}::text)`;
  return filaUnica(filas, "contexto");
}

/** Lo que se guarda el contexto del mundo: lo que la marca de la 171 (`./canonica`). */
const VIGENCIA_CONTEXTO_MS = 30_000;
const contextos = new Map<string, Guardado<FilaContexto>>();

/** Solo letras y cifras de ASCII (y signos): `geo.plegar` no les cambia nada más que las mayúsculas. */
const RE_ASCII = /^[\x20-\x7e]*$/;

/**
 * El contexto de una petición sin ámbito ni padre (la búsqueda general, una por tecla): la cartografía
 * del mundo y la marca de la 171, guardados `VIGENCIA_CONTEXTO_MS` por cartografía elegida y fecha, y
 * lo escrito plegado. `geo.plegar` es `translate(lower(t), <letras con tilde>, <sin tilde>)`: a lo
 * escrito en ASCII solo le baja las mayúsculas, y eso se hace aquí sin ir a la BD; lo demás (una tilde,
 * una ñ) lo pliega la BD, como siempre.
 */
async function contextoDelMundo(p: PeticionUbicaciones, q: string): Promise<FilaContexto> {
  const clave = JSON.stringify([p.cartografia, p.fecha]);
  const base = await guardadoUnRato(contextos, clave, VIGENCIA_CONTEXTO_MS, 16, async () =>
    leerContexto({ ambito: null, padre: null, cartografia: p.cartografia, fecha: p.fecha, q: null }),
  );
  const qPlegado = RE_ASCII.test(q)
    ? q.toLowerCase()
    : filaUnica(await sql<{ q: string }[]>`SELECT geo.plegar(${q}::text) AS q`, "plegado").q;
  return { ...base, q_plegado: qPlegado };
}

/** El ámbito y el padre de una petición, como entidades (`null` = el mundo / sin padre). */
export interface EntidadesPeticion {
  ambito: number | null;
  padre: number | null;
}

/**
 * El ámbito y el padre (canónicos) por su unidad en la cartografía, la de su fila de
 * `geo.ubicacion_nivel` (ver la cabecera): con la 171, `geo.entidad_en_cartografia`, y la misma si
 * su clase no tiene unidad en la cartografía; sin ella, los mismos, sin tocar la BD.
 */
export async function enLaCartografia(
  ctx: EntidadesPeticion & Pick<FilaContexto, "canonica">,
  cartografia: string,
  fecha: string | null,
): Promise<EntidadesPeticion> {
  const { ambito, padre } = ctx;
  if (ctx.canonica !== true || (ambito === null && padre === null)) return { ambito, padre };
  const unidad = (id: number | null) =>
    sql`coalesce(geo.entidad_en_cartografia(${id}::bigint, ${cartografia}::text, ${fecha}::date), ${id}::bigint)`;
  return filaUnica(
    await sql<EntidadesPeticion[]>`SELECT ${unidad(ambito)} AS ambito, ${unidad(padre)} AS padre`,
    "unidad en la cartografía",
  );
}

/**
 * Los niveles bajo una entidad (`null` = el mundo), con el esquema de su nivel del dato. Sin
 * cartografía, la que le toque (`geo.cartografia_de`).
 */
export function leerNiveles(entidad: number | null, cartografia: string | null, fecha: string | null): Promise<FilaNivel[]> {
  return sql<FilaNivel[]>`
    SELECT n.profundidad, n.label_sing, n.label_plur, n.n_unidades, n.con_frontera,
           n.area_km2, n.zoom_min, n.nivel_dato, ne.esquema,
           EXISTS (SELECT 1 FROM geo.nivel_local l
                    WHERE l.fuente_id = '' AND l.label_sing = n.label_sing
                      AND l.label_plur = n.label_plur) AS etiqueta_curada
      FROM geo.niveles_de(${entidad}::bigint, ${cartografia}::text, ${fecha}::date) n
      LEFT JOIN indicadores.nivel_esquema ne ON ne.nivel = n.nivel_dato
     ORDER BY n.profundidad`.then((filas) => filasEnteras(filas, "niveles"));
}

/**
 * La ficha del ámbito: nombre, clase, profundidad, código y bbox. El esquema del paso 1 es el
 * del nivel del ámbito entre los de su país (o los del mundo, si está en el país o por encima),
 * con los recuentos materializados: no depende de la fecha. El bbox, el de su contorno en una
 * fuente de la cartografía o, si no, de la de defecto. `propia` es su unidad en la cartografía
 * (`enLaCartografia`; sin la 171, `id`): de ella salen el nombre, el país y el contorno; de `id`
 * (la canónica), la clave, la clase y el código.
 */
async function leerAmbito(
  id: number,
  propia: number,
  cartografia: string,
  fecha: string | null,
  conCanonica: boolean,
): Promise<FilaAmbito | null> {
  const padre = sql`(SELECT u.padre_id FROM geo.ubicacion_nivel u
                       WHERE u.cartografia_id = ${cartografia} AND u.entidad_id = p.id
                         AND u.vigencia @> ${fechaSql(fecha)}
                       LIMIT 1)`;
  const filas = await sql<FilaAmbito[]>`
    WITH a AS (
      SELECT e.id, p.id AS propia, p.nombre, e.clase,
             geo.profundidad_de(e.id, ${cartografia}::text, ${fecha}::date) AS profundidad,
             (SELECT u.pais_id FROM geo.ubicacion_nivel u
               WHERE u.cartografia_id = ${cartografia} AND u.entidad_id = p.id
                 AND u.vigencia @> ${fechaSql(fecha)}
               LIMIT 1) AS pais_id,
             ${conCanonica ? sql`geo.canonica(${padre})` : padre} AS padre_id
        FROM geo.entidad e
        JOIN geo.entidad p ON p.id = ${propia}::bigint
       WHERE e.id = ${id}
    ), nivel AS (
      SELECT ne.esquema
        FROM a
        CROSS JOIN LATERAL geo.niveles_de(CASE WHEN a.profundidad > 0 THEN a.pais_id END,
                                          ${cartografia}::text, NULL) n
        JOIN indicadores.nivel_esquema ne ON ne.nivel = n.nivel_dato
       WHERE n.profundidad = a.profundidad
    ), ${reservaEsquemas(cartografia)}
    SELECT a.id, a.nombre, a.clase, a.profundidad, a.padre_id, k.esquema, k.codigo,
           a.profundidad = geo.profundidad_de(NULL::bigint, NULL::text) AS mundo,
           ST_XMin(b.caja) AS oeste, ST_YMin(b.caja) AS sur, ST_XMax(b.caja) AS este, ST_YMax(b.caja) AS norte
      FROM a CROSS JOIN reserva
      ${codigoDe(sql`a.id`, sql`(SELECT nivel.esquema FROM nivel)`, fecha)}
      LEFT JOIN LATERAL (
        SELECT f.geom::box2d AS caja
          FROM geo.entidad_frontera f
         WHERE f.entidad_id IN (a.propia, a.id) AND f.vigencia @> ${fechaSql(fecha)}
           AND GeometryType(f.geom) IN ('MULTIPOLYGON', 'POLYGON')
         ORDER BY f.fuente_id IN (SELECT cf.fuente_id FROM geo.cartografia_fuente cf
                                   WHERE cf.cartografia_id = ${cartografia}) DESC,
                  f.fuente_id IN (SELECT cf.fuente_id FROM geo.cartografia_fuente cf
                                    JOIN geo.cartografia d ON d.id = cf.cartografia_id
                                   WHERE d.defecto) DESC,
                  f.id
         LIMIT 1) b ON true`;
  return filasEnteras(filas, "ámbito")[0] ?? null;
}

/**
 * ¿Está `padre` en la cartografía, dentro del ámbito (o es el ámbito)? Los dos, por su unidad en la
 * cartografía (`enLaCartografia`): se miran sus filas de `geo.ubicacion_nivel`.
 */
export async function padreDentro(
  padre: number,
  ambito: number | null,
  cartografia: string,
  fecha: string | null,
): Promise<boolean> {
  const filas = await sql<{ dentro: boolean }[]>`
    SELECT EXISTS (
      SELECT 1 FROM geo.ubicacion_nivel u
       WHERE u.cartografia_id = ${cartografia} AND u.entidad_id = ${padre}
         AND u.vigencia @> ${fechaSql(fecha)}
         AND (${ambito}::bigint IS NULL OR u.entidad_id = ${ambito}::bigint
              OR ${ambito}::bigint = ANY (u.camino)
              -- el ámbito es la entidad del mundo: todo está dentro
              OR geo.profundidad_de(${ambito}::bigint, ${cartografia}::text)
                 = geo.profundidad_de(NULL::bigint, NULL::text))) AS dentro`;
  return filaUnica(filas, "padre dentro").dentro;
}

/** Las unidades de una profundidad bajo una entidad, con su código según la regla. */
export function leerHijas(
  base: number | null,
  cartografia: string,
  profundidad: number,
  fecha: string | null,
  esquemaNivel: string | null,
): Promise<FilaUbicacion[]> {
  return sql<FilaUbicacion[]>`
    WITH ${reservaEsquemas(cartografia)}
    SELECT h.entidad_id, h.nombre, h.padre_id, h.profundidad, h.n_hijos, k.esquema, k.codigo
      FROM reserva
      CROSS JOIN LATERAL geo.hijas_de(${base}::bigint, ${cartografia}::text, ${profundidad}::int,
                                      ${fecha}::date) h
      ${codigoDe(sql`h.entidad_id`, sql`${esquemaNivel}::text`, fecha)}
     ORDER BY h.nombre, h.entidad_id`.then((filas) => filasEnteras(filas, "unidades"));
}

// ── Búsqueda (`q=`, ver la cabecera) ─────────────────────────────────────────

/** Un plegado de acentos a mano: `translate(lower(x), de, a)`. Sin él, el de la BD (`geo.plegar`). */
export interface Plegado {
  de: string;
  a: string;
}

/** Los nombres en otro idioma (`nombreDeUbicacion`): un país por su código, una zona por su nombre. */
export interface TraduccionBusqueda {
  /** código del país (esquema `ESQUEMA_PAIS`) → nombre */
  paises: Readonly<Record<string, string>>;
  /** nombre en español de una región o subregión → nombre */
  zonas: Readonly<Record<string, string>>;
}

export interface PeticionBusqueda {
  cartografia: string;
  /** Dónde se busca: el ámbito o el padre, que entra también (`null` = toda la cartografía). */
  base: number | null;
  /** La base es un país: sus unidades se leen por `pais_id`, no por `camino`. */
  basePais: boolean;
  /** Profundidades que se buscan, ambas incluidas (`null` = sin límite por ese lado). */
  desde: number | null;
  hasta: number | null;
  /** El esquema del paso 1 de la regla del código, por profundidad (incluida la de la base). */
  esquemas: ReadonlyArray<{ profundidad: number; esquema: string | null }>;
  fecha: string | null;
  /** Lo escrito, recortado. */
  q: string;
  limite: number;
  traduccion?: TraduccionBusqueda | null;
}

/** Una búsqueda sin lo escrito ni el tope: lo que decide qué unidades entran (su índice). */
export type PlanBusqueda = Omit<PeticionBusqueda, "q" | "limite">;

/** Letras o cifras seguidas que pide la búsqueda en la BD (un nivel por encima del tope). */
export const MINIMO_EN_BD = 4;

/**
 * ¿Se puede buscar `q` en la BD? Con `MINIMO_EN_BD` letras o cifras seguidas da trigramas lo bastante
 * raros para que los nombres que casan sean pocos (con «san», 31.713; sin trigrama, el índice
 * entero).
 */
export const buscableEnBd = (q: string) => new RegExp(`[\\p{L}\\p{N}]{${MINIMO_EN_BD}}`, "u").test(q);

/** Tope de tiempo de la búsqueda en la BD: pasado, 503 (`lib/errorBd.ts`) en vez de retener una conexión. */
export const TIEMPO_BUSQUEDA_BD = "3s";

/** Nombres candidatos que se miran como mucho, además de los empates del último. */
const CANDIDATOS_POR_NOMBRE = 50;

/**
 * La búsqueda en la BD (`consultaBusqueda`) en su transacción, con `TIEMPO_BUSQUEDA_BD` de tope y
 * cancelada si quien pide se va: la ruta es pública y el pool de la web tiene 8 conexiones.
 */
async function buscarEnBd(p: PeticionBusqueda, senal?: AbortSignal): Promise<FilaHallada[]> {
  return sql.begin(async (tx) => {
    await tx`SELECT set_config('statement_timeout', ${TIEMPO_BUSQUEDA_BD}, true)`;
    const consulta = tx<FilaHallada[]>`${consultaBusqueda(p)}`;
    const cancelar = () => void consulta.cancel();
    senal?.addEventListener("abort", cancelar, { once: true });
    try {
      return filasEnteras(await consulta, "búsqueda");
    } finally {
      senal?.removeEventListener("abort", cancelar);
    }
  }) as Promise<FilaHallada[]>;
}

/** Sin acentos ni mayúsculas, de más: para escoger en JS qué traducciones pueden casar. */
const suelto = (t: string) => t.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();

/**
 * La búsqueda en un nivel GRANDE (más de `TOPE_UBICACIONES` unidades, pedido con `nivel`; lo demás va
 * por `./indiceBusqueda`), como fragmento. Filas `FilaHallada`, en su orden. Los nombres que casan,
 * por el índice trigrama de `geo.plegar(nombre)` y ya en el ámbito, ACOTADOS antes de calcular nada
 * más: los primeros `CANDIDATOS_POR_NOMBRE` (y sus empates) por el orden de la búsqueda sin el
 * código (lo que empieza por lo escrito, profundidad, nombre); los códigos, exactos (un prefijo
 * recorrería millones). De esos, el código de la regla, el filtro sobre el nombre que se enseña y el
 * orden entero. Lo escrito tiene que pasar `buscableEnBd`.
 */
export function consultaBusqueda(p: PeticionBusqueda) {
  const c = p.cartografia;
  const f = fechaSql(p.fecha);
  const patron = escaparLike(p.q);
  // Como valores y no como columnas de una CTE, para que el planificador vea el patrón del índice.
  const contiene = sql`geo.plegar(${`%${patron}%`}::text)`;
  const empieza = sql`geo.plegar(${`${patron}%`}::text)`;
  const rango = sql`
    ${p.desde === null ? sql`` : sql`AND u.profundidad >= ${p.desde}::int`}
    ${p.hasta === null ? sql`` : sql`AND u.profundidad <= ${p.hasta}::int`}`;
  // La base misma y lo que cuelga de ella, en la cartografía y la fecha.
  const deLaBase =
    p.base === null
      ? sql`true`
      : p.basePais
        ? sql`(u.entidad_id = ${p.base}::bigint OR u.pais_id = ${p.base}::bigint)`
        : sql`(u.entidad_id = ${p.base}::bigint OR u.camino @> ARRAY[${p.base}::bigint])`;
  const enCartografia = sql`u.cartografia_id = ${c} AND u.vigencia @> ${f} ${rango} AND ${deLaBase}`;
  const columnas = sql`u.entidad_id, u.padre_id, u.profundidad, u.camino, u.pais_id`;
  const esquemas = [...new Set(p.esquemas.flatMap((x) => (x.esquema ? [x.esquema] : [])))];

  const t = p.traduccion ?? null;
  const qs = suelto(p.q);
  const paises = t ? Object.keys(t.paises).filter((k) => suelto(t.paises[k]).includes(qs)) : [];
  const zonas = t ? Object.keys(t.zonas).filter((k) => suelto(t.zonas[k]).includes(qs)) : [];

  return sql`
    WITH ${reservaEsquemas(c)},
    consulta AS (
      -- Lo escrito plegado, para el código exacto y para los LIKE (con los comodines escapados).
      SELECT geo.plegar(${p.q}::text) AS q, geo.plegar(${patron}::text) AS patron
    ),
    esq AS (
      SELECT * FROM unnest(${p.esquemas.map((x) => x.profundidad)}::int[],
                           ${p.esquemas.map((x) => x.esquema)}::text[]) AS x(profundidad, esquema)
    ),
    ${
      t
        ? sql`pais_en AS (
      SELECT * FROM unnest(${Object.keys(t.paises)}::text[], ${Object.values(t.paises)}::text[]) AS x(codigo, nombre)
    ), zona_en AS (
      SELECT * FROM unnest(${Object.keys(t.zonas)}::text[], ${Object.values(t.zonas)}::text[]) AS x(nombre_es, nombre)
    ),`
        : sql``
    }
    candidata AS (
      (SELECT ${columnas}
         FROM geo.entidad e JOIN geo.ubicacion_nivel u ON u.entidad_id = e.id
        WHERE geo.plegar(e.nombre) LIKE ${contiene} ESCAPE '\\' AND ${enCartografia}
        ORDER BY geo.plegar(e.nombre) LIKE ${empieza} ESCAPE '\\' DESC, u.profundidad, e.nombre
        FETCH FIRST (${t ? CANDIDATOS_POR_NOMBRE + Object.keys(t.paises).length : CANDIDATOS_POR_NOMBRE}::int) ROWS WITH TIES)
      UNION
      SELECT ${columnas}
        FROM geo.entidad_codigo k CROSS JOIN reserva
        JOIN geo.ubicacion_nivel u ON u.entidad_id = k.entidad_id
       WHERE k.esquema = ANY (reserva.esquemas || ${esquemas}::text[]) AND k.primario
         AND k.codigo = ANY (ARRAY[${p.q}::text, lower(${p.q}::text), upper(${p.q}::text)])
         AND ${enCartografia}
      ${
        paises.length > 0
          ? sql`UNION
      SELECT ${columnas}
        FROM geo.entidad_codigo k JOIN geo.ubicacion_nivel u ON u.entidad_id = k.entidad_id
       WHERE k.esquema = ${ESQUEMA_PAIS} AND k.codigo = ANY (${paises}::text[]) AND ${enCartografia}`
          : sql``
      }
      ${
        zonas.length > 0
          ? sql`UNION
      SELECT ${columnas}
        FROM geo.ubicacion_nivel u JOIN geo.entidad e ON e.id = u.entidad_id
       WHERE u.profundidad <= 0 AND e.nombre = ANY (${zonas}::text[]) AND ${enCartografia}`
          : sql``
      }
    ),
    fila AS (
      SELECT d.entidad_id, d.padre_id, d.profundidad, d.camino, d.pais_id, e.nombre, k.esquema, k.codigo,
             -- Se busca por el código solo si es primario (el de su fuente): no por un id interno.
             coalesce(k.primario, false) AS codigo_primario,
             ${canonicaDeFila(sql`e`)} AS canonica,
             CASE WHEN ep.id IS NOT NULL THEN ${canonicaDeFila(sql`ep`)} END AS padre_canonica,
             ${
               t
                 ? sql`CASE WHEN k.esquema = ${ESQUEMA_PAIS} AND k.codigo IS NOT NULL THEN coalesce(pe.nombre, e.nombre)
                            ELSE coalesce(ze.nombre, e.nombre) END`
                 : sql`e.nombre`
             } AS mostrado
        FROM candidata d
        JOIN geo.entidad e ON e.id = d.entidad_id
        LEFT JOIN geo.entidad ep ON ep.id = d.padre_id
        CROSS JOIN reserva
        LEFT JOIN esq ON esq.profundidad = d.profundidad
        ${codigoDe(sql`d.entidad_id`, sql`esq.esquema`, p.fecha)}
        ${
          t
            ? sql`LEFT JOIN pais_en pe ON k.esquema = ${ESQUEMA_PAIS} AND pe.codigo = k.codigo
        LEFT JOIN zona_en ze ON ze.nombre_es = e.nombre`
            : sql``
        }
    ),
    hallada AS (
      SELECT x.*, row_number() OVER (ORDER BY x.exacto DESC, x.prefijo DESC, x.profundidad, x.mostrado,
                                              x.codigo, x.entidad_id)::int AS orden
        FROM (SELECT f.*, coalesce(f.codigo_primario AND lower(f.codigo) = q.q, false) AS exacto,
                     geo.plegar(f.mostrado) LIKE q.patron || '%' ESCAPE '\\' AS prefijo
                FROM fila f CROSS JOIN consulta q
               WHERE geo.plegar(f.mostrado) LIKE '%' || q.patron || '%' ESCAPE '\\'
                  OR (f.codigo_primario AND lower(f.codigo) LIKE q.patron || '%' ESCAPE '\\')) x
    )
    SELECT h.entidad_id, h.nombre, h.mostrado, h.padre_id, h.profundidad, h.esquema, h.codigo,
           h.canonica, h.padre_canonica, h.pais_id, h.exacto, h.prefijo, h.orden,
           (SELECT count(*)::int FROM geo.ubicacion_nivel u
             WHERE u.cartografia_id = ${c} AND u.padre_id = h.entidad_id AND u.vigencia @> ${f}) AS n_hijos,
           (SELECT coalesce(json_agg(json_build_object('id', ${canonicaDeFila(sql`e`)}, 'nombre', e.nombre, 'codigo', k.codigo,
                                                       'esquema', k.esquema, 'profundidad', u.profundidad)
                                     ORDER BY x.i), '[]'::json)
              FROM unnest(h.camino) WITH ORDINALITY AS x(id, i)
              JOIN geo.ubicacion_nivel u ON u.cartografia_id = ${c} AND u.entidad_id = x.id AND u.vigencia @> ${f}
              JOIN geo.entidad e ON e.id = x.id
              CROSS JOIN reserva
              LEFT JOIN esq ON esq.profundidad = u.profundidad
              ${codigoDe(sql`x.id`, sql`esq.esquema`, p.fecha)}
             -- De la base de la búsqueda (incluida) hacia abajo.
             WHERE ${p.base === null ? sql`true` : sql`x.i >= array_position(h.camino, ${p.base}::bigint)`}) AS camino
      FROM hallada h
     WHERE h.orden <= ${p.limite}::int
     ORDER BY h.orden`;
}

const redondear = (x: number) => Math.round(x * 1e5) / 1e5;

function bboxDe(f: FilaAmbito): AmbitoUbicaciones["bbox"] {
  const { oeste, sur, este, norte } = f;
  if (oeste == null || sur == null || este == null || norte == null) return null;
  return [redondear(oeste), redondear(sur), redondear(este), redondear(norte)];
}

/** La etiqueta de un nivel en el idioma: la clave de `nivel_local` es el propio texto. */
export function etiquetaNivelLocal(texto: string | null, locale: Locale): string | null {
  return texto == null ? null : etiquetaCatalogo("nivel_local", texto, "etiqueta", texto, locale);
}

const fallo = (
  estado: 400 | 404 | 413,
  error: string,
  mensaje: string,
  detalle?: Record<string, unknown>,
): ResultadoUbicaciones => ({ ok: false, estado, error, mensaje, ...(detalle ? { detalle } : {}) });

/** La respuesta de `/api/ubicaciones`, o por qué no la hay. */
export async function leerUbicaciones(p: PeticionUbicaciones): Promise<ResultadoUbicaciones> {
  const catalogo = p.locale === "es" ? null : asegurarCatalogo(p.locale);
  // Sin ámbito ni padre (el buscador, con cada tecla), el contexto del mundo guardado un rato.
  const ctx = p.ambito === null && p.padre === null && p.q ? await contextoDelMundo(p, p.q) : await leerContexto(p);
  if (!ctx.elegida_ok) return fallo(400, "bad_request", `cartografía desconocida: ${p.cartografia}`);
  if (p.ambito !== null && ctx.ambito === null) return fallo(404, "not_found", `ámbito no encontrado: ${p.ambito}`);
  if (p.padre !== null && ctx.padre === null) return fallo(404, "not_found", `padre no encontrado: ${p.padre}`);
  if (ctx.cartografia === null) return fallo(404, "not_found", "no hay ninguna cartografía");
  const c = ctx.cartografia;
  const { ambito: idAmbito, padre: idPadre } = ctx;

  // Lo que lee `geo.ubicacion_nivel` a mano, por la unidad de la cartografía (ver la cabecera); lo
  // que pasa por las funciones de la 169, por la canónica.
  const propias = enLaCartografia(ctx, c, p.fecha);
  const [niveles, ambito, base, enCartografia, propiosLeidos] = await Promise.all([
    // Una búsqueda pregunta con cada tecla: sus niveles (los del ámbito), los guardados un rato.
    p.q ? nivelesGuardadosDe(idAmbito, c, p.fecha) : leerNiveles(idAmbito, c, p.fecha),
    idAmbito === null ? null : propias.then((x) => leerAmbito(idAmbito, x.ambito ?? idAmbito, c, p.fecha, ctx.canonica === true)),
    idPadre === null
      ? null
      : Promise.all([
          propias.then((x) => padreDentro(x.padre ?? idPadre, x.ambito, c, p.fecha)),
          leerNiveles(idPadre, c, p.fecha),
        ]),
    propias,
    // En el mundo, si se piden, los ámbitos con cartografía propia (de ellos cuelga la escalera del
    // cliente) y lo que servirían sus primeros niveles.
    p.propios != null && p.ambito === null && p.padre === null && !p.q ? leerPropiosConRespuestas(p) : null,
  ]);
  if (base && !base[0]) {
    return fallo(400, "bad_request", `el padre ${p.padre} no está dentro del ámbito en la cartografía ${c}`);
  }

  // El nivel de la lista y su recuento: de los niveles del padre si lo hay, si no del ámbito.
  const nivelesBase = base ? base[1] : niveles;
  let filas: FilaUbicacion[] = [];
  let halladas: FilaHallada[] | null = null;
  let etiquetas: (string | null)[] = [];
  if (p.q) {
    // Con el catálogo ya cargado: en otro idioma se busca por el nombre traducido.
    await catalogo;
    // La base de la búsqueda, por su unidad en la cartografía: se busca en `ubicacion_nivel.camino`.
    const { recorrer, ...plan } = planBusqueda(p, { ...enCartografia, cartografia: c }, niveles, nivelesBase, ambito);
    const q = p.q;
    const limite = p.limite ?? LIMITE_BUSQUEDA;
    if (!recorrer && !buscableEnBd(q)) {
      return fallo(
        400,
        "bad_request",
        `más de ${TOPE_UBICACIONES} ubicaciones en lo pedido: q necesita al menos ${MINIMO_EN_BD} letras o cifras seguidas (o ciñe con padre)`,
      );
    }
    const qPlegado = ctx.q_plegado ?? q;
    if (!recorrer) halladas = await buscarEnBd({ ...plan, q, limite }, p.senal);
    else if (p.ambito === null && p.padre === null && p.nivel === null) {
      // La búsqueda general (sin ámbito, padre ni nivel): el mundo y los ámbitos con cartografía propia.
      halladas = await busquedaGeneral(plan, qPlegado, limite, ctx.canonica === true, p);
    } else halladas = buscarEnIndice(await indiceDe(plan), qPlegado, limite).map((h) => deIndice(h));
    etiquetas = await etiquetasDeNivel(halladas, c, p.fecha, p.locale);
  } else {
    const profundidad = p.nivel ?? nivelesBase[0]?.profundidad ?? null;
    const nivel = profundidad === null ? undefined : nivelesBase.find((n) => n.profundidad === profundidad);
    if (nivel && nivel.n_unidades > TOPE_UBICACIONES) {
      return fallo(
        413,
        "demasiadas_ubicaciones",
        `${nivel.n_unidades} ubicaciones en el nivel ${nivel.profundidad}: el tope es ${TOPE_UBICACIONES}; pídelas por padre`,
        { n: nivel.n_unidades, tope: TOPE_UBICACIONES, nivel: String(nivel.profundidad) },
      );
    }
    filas = nivel ? await leerHijas(ctx.padre ?? ctx.ambito, c, nivel.profundidad, p.fecha, nivel.esquema) : [];
  }

  await catalogo;
  const nombre = (n: string, esquema: string | null, codigo: string | null) =>
    p.locale === "es" ? n : nombreDeUbicacion(n, esquema, codigo, p.locale);
  return {
    ok: true,
    respuesta: {
      ambito: ambito && {
        clave: claveDeEntidad(ambito.id),
        nombre: nombre(ambito.nombre, ambito.esquema, ambito.codigo),
        codigo: ambito.codigo,
        esquema: ambito.esquema,
        clase: ambito.clase,
        profundidad: ambito.profundidad,
        padre: ambito.padre_id == null ? null : claveDeEntidad(Number(ambito.padre_id)),
        bbox: bboxDe(ambito),
      },
      cartografia: { id: c, conFecha: ctx.con_fecha === true },
      ...(propiosLeidos ? { ambitosPropios: propiosLeidos } : {}),
      niveles: niveles.map((n) => ({
        clave: String(n.profundidad),
        etiqueta: n.etiqueta_curada ? etiquetaNivelLocal(n.label_sing, p.locale) : null,
        etiquetaPlural: n.etiqueta_curada ? etiquetaNivelLocal(n.label_plur, p.locale) : null,
        nUnidades: n.n_unidades,
        conFrontera: n.con_frontera,
        areaKm2: n.area_km2,
        zoomMin: n.zoom_min,
        nivelDato: n.nivel_dato,
        esquema: n.esquema,
      })),
      ubicaciones: halladas
        ? halladas.map((f, i) => ({
            // Por su entidad canónica, ella, su padre y su camino (S2b): como el listado y la geometría.
            clave: claveDeEntidad(Number(f.canonica)),
            // Lo hallado trae ya el nombre que se enseña (por él se buscó y se ordenó).
            nombre: f.mostrado,
            codigo: f.codigo,
            esquema: f.esquema,
            padre: f.padre_canonica == null ? null : claveDeEntidad(Number(f.padre_canonica)),
            nHijos: f.n_hijos,
            profundidad: f.profundidad,
            camino: f.camino.map((a) => ({
              clave: claveDeEntidad(Number(a.id)),
              nombre: nombre(a.nombre, a.esquema, a.codigo),
              codigo: a.codigo,
              esquema: a.esquema,
              profundidad: a.profundidad,
            })),
            etiqueta: etiquetas[i] ?? null,
            exacto: f.exacto === true,
            prefijo: f.prefijo === true,
          }))
        : proyectar(p.campos, filas.map((f) => ({
            clave: claveDeEntidad(f.entidad_id),
            nombre: nombre(f.nombre, f.esquema, f.codigo),
            codigo: f.codigo,
            esquema: f.esquema,
            padre: f.padre_id === null ? null : claveDeEntidad(f.padre_id),
            nHijos: f.n_hijos,
            profundidad: f.profundidad,
          }))),
    },
  };
}

/**
 * Las ubicaciones con solo su clave y los `campos` pedidos (`null` = enteras, LA MISMA lista). El
 * tipo sigue siendo `Ubicacion[]` (la forma de la respuesta), pero quien pide `campos` lee
 * `UbicacionParcial`.
 */
function proyectar(campos: readonly CampoUbicacion[] | null | undefined, lista: Ubicacion[]): Ubicacion[] {
  if (!campos) return lista;
  return lista.map((u) => {
    const out: UbicacionParcial = { clave: u.clave };
    for (const c of campos) (out as Record<string, unknown>)[c] = u[c];
    return out as Ubicacion;
  });
}

/** Una unidad hallada en un índice, como las de la búsqueda en la BD (`FilaHallada`). */
function deIndice(h: Hallada, cartografia?: string): FilaHallada {
  return {
    entidad_id: h.id,
    canonica: h.canonica,
    nombre: h.nombre,
    mostrado: h.mostrado,
    padre_id: h.padre,
    padre_canonica: h.padreCanonica,
    pais_id: h.paisId,
    profundidad: h.profundidad,
    n_hijos: h.nHijos,
    esquema: h.esquema,
    codigo: h.codigo,
    camino: h.antepasados,
    exacto: h.exacto,
    prefijo: h.prefijo,
    ...(cartografia ? { cartografia } : {}),
  };
}

// ── La búsqueda general (sin ámbito, padre ni nivel) ─────────────────────────

/**
 * Un ámbito con cartografía propia en la búsqueda general: su búsqueda (su índice) y su unidad en la
 * cartografía del mundo. (No es el `AmbitoPropio` de la respuesta del mundo, el de la jerarquía.)
 */
interface PropioDeBusqueda {
  cartografia: string;
  plan: PlanBusqueda;
  /** Su unidad en la cartografía del mundo: lo que cuelga de ella no se busca en el mundo. */
  enMundo: number;
}

const propiosGuardados = new Map<string, Guardado<PropioDeBusqueda[]>>();

/**
 * Los ámbitos con cartografía PROPIA (`geo.ambito_cartografia`, la de defecto de cada uno: hoy España
 * con la del IGN) cuya cartografía no es la del mundo de la búsqueda, cada uno con el plan de su
 * búsqueda (el mismo que `?ambito=<él>&q=`: sus niveles de arriba que caben en el tope). Cambian con
 * una carga, no con el uso: se guardan lo que el índice (`VIGENCIA_INDICE_MS`).
 */
function ambitosPropios(c: string, p: PeticionUbicaciones, canonica: boolean): Promise<PropioDeBusqueda[]> {
  const clave = JSON.stringify([c, p.cartografia, p.fecha, p.locale, canonica]);
  return guardadoUnRato(propiosGuardados, clave, VIGENCIA_INDICE_MS, 8, async () => {
    const filas = filasEnteras(
      await sql<{ ambito: number | string; cartografia: string | null }[]>`
        SELECT ac.ambito_id AS ambito, geo.cartografia_de(ac.ambito_id, ${p.cartografia}::text) AS cartografia
          FROM geo.ambito_cartografia ac
         WHERE ac.defecto
         ORDER BY ac.ambito_id`,
      "ámbitos propios de la búsqueda",
    );
    const out: PropioDeBusqueda[] = [];
    for (const f of filas) {
      const id = Number(f.ambito);
      const propia = f.cartografia;
      if (!propia || propia === c) continue;
      const [enSuya, enMundo, niveles] = await Promise.all([
        enLaCartografia({ ambito: id, padre: null, canonica }, propia, p.fecha),
        enLaCartografia({ ambito: id, padre: null, canonica }, c, p.fecha),
        leerNiveles(id, propia, p.fecha),
      ]);
      const ficha = await leerAmbito(id, enSuya.ambito ?? id, propia, p.fecha, canonica);
      if (!ficha) continue;
      const { recorrer, ...plan } = planBusqueda(
        { ...p, ambito: claveDeEntidad(id), padre: null, cartografia: propia, nivel: null },
        { ambito: enSuya.ambito ?? id, padre: null, cartografia: propia },
        niveles,
        niveles,
        ficha,
      );
      if (recorrer) out.push({ cartografia: propia, plan, enMundo: enMundo.ambito ?? id });
    }
    return out;
  });
}

/**
 * Los ámbitos con cartografía propia y, con `propios=N`, lo que servirían sus N primeros niveles
 * (`AmbitoPropio.respuestas`): la respuesta del ámbito (el primero) y la de cada nivel siguiente, como
 * las pediría el cliente (en la cartografía de defecto; la del ámbito, en el idioma pedido; las de
 * los niveles, sin él). Una que no se pueda leer deja al ámbito sin `respuestas`: el cliente las pide.
 */
function leerPropiosConRespuestas(p: PeticionUbicaciones): Promise<AmbitoPropio[]> {
  const n = Math.min(p.propios ?? 0, MAX_NIVELES_PROPIOS);
  // Va en la petición de la jerarquía, la primera de cada visita, a la vez que las demás: son una
  // docena de lecturas que, con el aterrizaje entero pidiendo, esperaban turno en el pool de la BD.
  // Cambian con una carga, no con el uso: se guardan lo que el índice (`VIGENCIA_INDICE_MS`), como los
  // ámbitos propios de la búsqueda general.
  return guardadoUnRato(propiosConRespuestas, JSON.stringify([n, p.locale, p.fecha]), VIGENCIA_INDICE_MS, 8, async () => {
    const propios = await conSuUnidad(await leerAmbitosPropios());
    if (n < 1) return propios;
    return Promise.all(
      propios.map(async (a): Promise<AmbitoPropio> => {
        const pedir = (nivel: number | null, locale: Locale) =>
          leerUbicaciones({ ambito: a.clave, padre: null, cartografia: null, fecha: p.fecha, nivel, locale });
        const ambito = await pedir(null, p.locale);
        if (!ambito.ok) return a;
        const desde = ambito.respuesta.ambito?.profundidad ?? null;
        if (desde === null) return a;
        // Los niveles siguientes, a la vez.
        const siguientes = await Promise.all(
          Array.from({ length: n - 1 }, (_, i) => desde + 2 + i).map(async (prof) => [prof, await pedir(prof, "es")] as const),
        );
        const porNivel: Record<string, RespuestaUbicaciones> = {};
        for (const [prof, r] of siguientes) {
          if (!r.ok) return a;
          porNivel[String(prof)] = r.respuesta;
        }
        return { ...a, respuestas: { ambito: ambito.respuesta, porNivel } };
      }),
    );
  });
}

const propiosConRespuestas = new Map<string, Guardado<AmbitoPropio[]>>();

/**
 * Cada ámbito propio con su vista como una sola unidad (`AmbitoPropio.nivel`/`nivelDato`): la de su
 * escalera (`unidadDeLaRaiz`). Un ámbito sin escalera, tal cual.
 */
async function conSuUnidad(propios: AmbitoPropio[]): Promise<AmbitoPropio[]> {
  const [escaleras, geo] = await Promise.all([leerEscaleras(), leerGeoCatalogo()]);
  return propios.map((a) => {
    const e = escaleras.find((x) => claveDeEntidad(x.ambito) === a.clave && x.cartografia === a.cartografia);
    const u = e ? unidadDeLaRaiz(e.propios, geo.niveles) : null;
    return u ? { ...a, nivel: u.nivel, nivelDato: u.nivelDato } : a;
  });
}

/**
 * La búsqueda general: la del mundo en su cartografía (`planMundo`) y, en cada ámbito con cartografía
 * propia, la suya (ver la cabecera). Del mundo se quita lo que cuelga de esos ámbitos (lo busca su
 * cartografía); lo de los dos lados se mezcla por (código exacto, nombre que empieza por lo escrito,
 * lado: primero los ámbitos propios) y, dentro de cada lado, en su orden; una entidad que salga en los
 * dos (el ámbito mismo), una vez, y como mucho `limite`.
 */
async function busquedaGeneral(
  planMundo: PlanBusqueda,
  qPlegado: string,
  limite: number,
  canonica: boolean,
  p: PeticionUbicaciones,
): Promise<FilaHallada[]> {
  const propios = await ambitosPropios(planMundo.cartografia, p, canonica);
  const fuera = new Set(propios.map((a) => a.enMundo));
  const grupos = await Promise.all([
    ...propios.map(async (a) =>
      buscarEnIndice(await indiceDe(a.plan), qPlegado, limite).map((h) => deIndice(h, a.cartografia)),
    ),
    indiceDe(planMundo).then((ix) => buscarEnIndice(ix, qPlegado, limite, fuera).map((h) => deIndice(h))),
  ]);
  return mezclarHalladas(grupos, limite);
}

/**
 * Varias listas de lo hallado, ya ordenadas, en una: por (código exacto, nombre que empieza por lo
 * escrito) y, a igualdad, la lista que va antes y su orden dentro de ella. Sin repetir entidad
 * (canónica): sale en el sitio de la primera y con el camino más largo de las dos (el ámbito propio,
 * base de su búsqueda, no tiene camino en ella; en la del mundo lleva el suyo, su región y su
 * subregión, y sin él no se sabría dónde abrirlo). Como mucho `limite`. Pura.
 */
export function mezclarHalladas<
  T extends { canonica: number; exacto: boolean; prefijo: boolean; camino: readonly unknown[] },
>(listas: readonly (readonly T[])[], limite: number): T[] {
  const peso = (f: T) => (f.exacto ? 0 : 2) + (f.prefijo ? 0 : 1);
  const todas = listas.flatMap((l, i) => l.map((f, j) => ({ f, i, j })));
  todas.sort((a, b) => peso(a.f) - peso(b.f) || a.i - b.i || a.j - b.j);
  const vistas = new Map<number, number>();
  const out: T[] = [];
  for (const { f } of todas) {
    const ya = vistas.get(Number(f.canonica));
    if (ya !== undefined) {
      if (f.camino.length > out[ya].camino.length) out[ya] = { ...out[ya], camino: f.camino };
      continue;
    }
    if (out.length >= limite) continue;
    vistas.set(Number(f.canonica), out.length);
    out.push(f);
  }
  return out;
}

// ── La etiqueta del nivel de lo hallado ──────────────────────────────────────

const nivelesGuardados = new Map<string, Guardado<FilaNivel[]>>();

/** Los niveles bajo `entidad` (`null` = el mundo) en `cartografia`, guardados un rato. */
function nivelesGuardadosDe(entidad: number | null, cartografia: string, fecha: string | null): Promise<FilaNivel[]> {
  return guardadoUnRato(nivelesGuardados, `${entidad}|${cartografia}|${fecha}`, VIGENCIA_INDICE_MS, 512, async () =>
    leerNiveles(entidad, cartografia, fecha),
  );
}

/** Olvida los ámbitos propios (los de la búsqueda y los de la jerarquía) y los niveles guardados (tests). */
export function olvidarBusquedaGeneral(): void {
  propiosGuardados.clear();
  propiosConRespuestas.clear();
  nivelesGuardados.clear();
  contextos.clear();
}

/**
 * La etiqueta del nivel de cada unidad hallada, la misma que da `niveles` al listar: hasta el país, la
 * de los niveles del mundo; por debajo, la de los niveles de su país (`pais_id`) en su cartografía (la
 * de la búsqueda o, en la general, la de su lado). Solo las curadas; en el idioma. Los niveles de cada
 * país se guardan un rato (`nivelesGuardadosDe`): los pide cada búsqueda que encuentra algo suyo.
 */
async function etiquetasDeNivel(
  halladas: readonly FilaHallada[],
  c: string,
  fecha: string | null,
  locale: Locale,
): Promise<(string | null)[]> {
  const deQuien = (f: FilaHallada) =>
    f.profundidad <= PROFUNDIDAD_PAIS || f.pais_id == null
      ? { entidad: null, cartografia: c }
      : { entidad: Number(f.pais_id), cartografia: f.cartografia ?? c };
  const niveles = await Promise.all(
    halladas.map((f) => {
      const d = deQuien(f);
      return nivelesGuardadosDe(d.entidad, d.cartografia, fecha);
    }),
  );
  return halladas.map((f, i) => {
    const n = niveles[i].find((x) => x.profundidad === f.profundidad);
    return n?.etiqueta_curada ? etiquetaNivelLocal(n.label_sing, locale) : null;
  });
}

/** Ubicaciones halladas como mucho, si no se pide otra cosa. */
export const LIMITE_BUSQUEDA = 20;

/**
 * La búsqueda de una petición con `q`: la base (el padre o el ámbito), las profundidades, el
 * esquema del código de cada una (el del listado: los niveles de la base, y el del ámbito para el
 * ámbito mismo), el idioma y si se recorren todas las unidades de la base (ver la cabecera).
 */
function planBusqueda(
  p: PeticionUbicaciones,
  ctx: { ambito: number | null; padre: number | null; cartografia: string },
  niveles: FilaNivel[],
  nivelesBase: FilaNivel[],
  ambito: FilaAmbito | null,
): PlanBusqueda & { recorrer: boolean } {
  const esquemas = new Map<number, string | null>();
  for (const n of [...niveles, ...nivelesBase]) esquemas.set(n.profundidad, n.esquema);
  if (ambito && ambito.profundidad !== null) esquemas.set(ambito.profundidad, ambito.esquema);
  // Cuántas unidades hay en lo que se busca: los niveles de la base en las profundidades pedidas.
  // Sin `nivel`, si no caben todas en el tope, solo los niveles de arriba que caben (en el mundo,
  // los países y su primer nivel; en España, hasta los municipios): los de abajo, con `nivel` o
  // `padre`. Así la búsqueda por defecto siempre va por el índice.
  let hasta = p.nivel;
  let unidades = nivelesBase
    .filter((n) => p.nivel === null || n.profundidad === p.nivel)
    .reduce((s, n) => s + n.n_unidades, 1);
  if (p.nivel === null && unidades > TOPE_UBICACIONES) {
    let suma = 1;
    for (const n of [...nivelesBase].sort((a, b) => a.profundidad - b.profundidad)) {
      if (suma + n.n_unidades > TOPE_UBICACIONES) break;
      suma += n.n_unidades;
      hasta = n.profundidad;
    }
    if (hasta !== null) unidades = suma;
  }
  return {
    cartografia: ctx.cartografia,
    base: ctx.padre ?? (ambito?.mundo ? null : ctx.ambito),
    basePais: ctx.padre === null && ambito?.profundidad === 0,
    desde: p.nivel,
    hasta,
    esquemas: [...esquemas].map(([profundidad, esquema]) => ({ profundidad, esquema })),
    fecha: p.fecha,
    recorrer: unidades <= TOPE_UBICACIONES,
    traduccion:
      p.locale === "es" ? null : { paises: tablaPaises(p.locale), zonas: tablaCatalogo("region", "nombre", p.locale) },
  };
}
