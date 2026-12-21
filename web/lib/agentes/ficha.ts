// La ficha de un agente: su fila, sus códigos y niveles (entidades), y cuántas
// filas tiene cada faceta con los filtros puestos, para pintar el desplegable
// sin traer nada.

import { sql } from "@/lib/db";
import { PROFUNDIDAD_PAIS, claveDeEntidad, nivelDeProfundidad } from "@/lib/core/clave";
import { mapaHistDeEntidad } from "@/lib/territorios/fronterasEn";
import { enLaCartografia, leerContexto } from "@/lib/territorios/ubicaciones";
import { leerEscaleraVieja, leerRaizVieja, nivelesPorClave } from "@/lib/territorios/jerarquiaVieja";
import { modoDePeticion } from "@/lib/core/resolucion";
import { cartografiaDelModelo } from "@/lib/core/cartografias";
import { asegurarCartografias } from "@/lib/catalogo/metaDatoServidor";
import type { FiltrosAgentes } from "./filtros";
import { contarFaceta } from "./facetas";
import { sqlEtiquetaCurada, sqlEtiquetaCuradaPlural } from "./nivelCurado";
import { TIPO_ENTIDAD, columnasFicha, origenTipo, publico, tipoClave, type AgenteResuelto } from "./registro";
import type { CodigoAgente, FichaAgente, NivelAgente } from "./tipos";

export async function fichaAgente(a: AgenteResuelto, f: FiltrosAgentes): Promise<FichaAgente> {
  // Solo la clave, la etiqueta y los campos públicos (`meta.campo.publico`, migración 185; fase 7,
  // A5): una columna nueva de la tabla no se publica sola. Sin geometrías (megabytes por fila).
  const columnas = columnasFicha(a.tipo);
  // La clave se compara con SU tipo, convirtiendo el parámetro y no la columna: `pk::text = $1`
  // recorría `geo.entidad` entera (~95 ms por ficha); así usa el índice de la clave (R27).
  const tipoPk = tipoClave(a.tipo);
  const porClave = tipoPk
    ? sql`${sql(a.tipo.pk)} = ${String(a.pk)}::${sql.unsafe(tipoPk)}`
    : sql`${sql(a.tipo.pk)}::text = ${String(a.pk)}`;
  const [fila] = await sql<Record<string, unknown>[]>`
    SELECT ${sql(columnas.length > 0 ? columnas : [a.tipo.pk])}
      FROM ${sql.unsafe(origenTipo(a.tipo))} WHERE ${porClave} LIMIT 1
  `;
  const campos: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(fila ?? {})) {
    campos[k] = v instanceof Date ? v.toISOString().slice(0, 10) : v;
  }

  let codigos: CodigoAgente[] = [];
  let niveles: NivelAgente[] = [];
  let mapa: FichaAgente["mapa"] = null;
  let mapaHist: FichaAgente["mapaHist"] = null;
  if (a.tipo.clave === TIPO_ENTIDAD) {
    const id = a.pk as number;
    const [cods, nivs, enlaces] = await Promise.all([
      sql<Record<string, unknown>[]>`
        SELECT esquema, codigo, primario, vigencia::text AS vigencia
          FROM geo.entidad_codigo WHERE entidad_id = ${id}
         ORDER BY primario DESC, esquema, codigo
      `,
      // Con la etiqueta curada (la que copió la ingesta de una fuente, no: NIV-73).
      sql<Record<string, unknown>[]>`
        SELECT n.fuente_id, n.profundidad, ${sqlEtiquetaCurada()} AS label_sing, ${sqlEtiquetaCuradaPlural()} AS label_plur
          FROM geo.etiqueta_nivel(${id}, NULL) n ORDER BY n.fuente_id
      `,
      enlacesDeEntidad(id),
    ]);
    ({ mapa, mapaHist } = enlaces);
    codigos = cods.map((r) => ({
      esquema: String(r.esquema),
      codigo: String(r.codigo),
      primario: Boolean(r.primario),
      vigencia: String(r.vigencia),
    }));
    niveles = nivs.map((r) => ({
      fuente_id: String(r.fuente_id),
      profundidad: Number(r.profundidad),
      label: (r.label_sing as string) ?? null,
      label_plur: (r.label_plur as string) ?? null,
    }));
  }

  // En el orden de las facetas, no en el de llegada de las consultas.
  const cuentas = await Promise.all(a.tipo.facetas.map((fac) => contarFaceta(a, fac, f)));
  const conteos: Record<string, number> = Object.fromEntries(a.tipo.facetas.map((fac, i) => [fac.clave, cuentas[i]]));

  const etiqueta = a.tipo.campo_etiqueta ?? a.tipo.pk;
  return {
    urn: a.urnCanonico,
    tipo: publico(a.tipo),
    nombre: String(campos[etiqueta] ?? a.pk),
    campos,
    codigos,
    niveles,
    conteos,
    mapa,
    mapaHist,
    entidadId: a.tipo.clave === TIPO_ENTIDAD ? (a.pk as number) : null,
  };
}

/**
 * Con qué abren el mapa y el mapa histórico la ficha de una entidad (`mapa`, `mapaHist`): la regla
 * de dentro, abajo. Exportada para comprobar los enlaces de todas las fichas sin la ficha entera.
 */
export async function enlacesDeEntidad(id: number): Promise<Pick<FichaAgente, "mapa" | "mapaHist">> {
  let mapa: FichaAgente["mapa"] = null;
  let mapaHist: FichaAgente["mapaHist"] = null;
  await asegurarCartografias();
  const [[m], [pais], h] = await Promise.all([
    // El mismo diccionario nivel→esquema con el que la ingesta cuelga cada
    // observación de su entidad, leído al revés: por eso el mapa y el explorador
    // no pueden discrepar sobre quién es «ES». `compartido`: el esquema lo usan varios
    // niveles (sin contar los que son otro nombre de uno, `alias_de`), así que el código
    // no dice en cuál de ellos está la entidad; lo dice su posición (abajo).
    sql<{ nivel: string; codigo: string; compartido: boolean }[]>`
      SELECT ne.nivel, k.codigo,
             (SELECT count(*) FROM indicadores.nivel_esquema o
               WHERE o.esquema = ne.esquema AND to_jsonb(o) ->> 'alias_de' IS NULL) > 1 AS compartido
        FROM geo.entidad_codigo k
        JOIN indicadores.nivel_esquema ne ON ne.esquema = k.esquema
       WHERE k.entidad_id = ${id} AND k.vigencia @> current_date
       ORDER BY ne.prioridad, k.codigo
       LIMIT 1
    `,
    // ¿Es un país del mundo? Lo es la unidad de la profundidad del país en la jerarquía de la
    // cartografía de defecto (`geo.ubicacion_nivel`): el mapa la nombra por su clave (`id:N`,
    // fase 3, C3), también a España, en el nivel del dato de esa profundidad (`nivel`). El
    // diccionario no lo dice: para un país con ISO-2 da antes su par de la nación (`nacion`, FR).
    sql<{ nivel: string | null; es_pais: boolean }[]>`
      SELECT (${nivelDePaises()}) AS nivel,
             EXISTS (SELECT 1 FROM geo.ubicacion_nivel u
                      WHERE u.cartografia_id = geo.cartografia_de(NULL::bigint, NULL::text)
                        AND u.pais_id = ${id}::bigint AND u.entidad_id = ${id}::bigint
                        AND u.profundidad = ${PROFUNDIDAD_PAIS}::int
                        AND u.vigencia @> current_date) AS es_pais
    `,
    mapaHistDeEntidad(id),
  ]);
  // EL ENLACE AL MAPA SALE DE LA POSICIÓN de la entidad (fase 4, D5), no del par (esquema del
  // código, nivel) del diccionario: un nivel nuevo en `indicadores.nivel_esquema` (con un esquema
  // propio que case con códigos, o que comparta el de otro) no mueve ningún enlace de una entidad que
  // tiene sitio en una jerarquía. En orden:
  //   1. un país del mundo (la unidad de la profundidad del país en la cartografía de defecto) → el
  //      mapa por países, por su clave;
  //   2. una unidad de la escalera bajo la raíz que el mapa nombra por su clave (comunidades,
  //      provincias, municipios y secciones: `nivelesPorClave`), por su PROFUNDIDAD en la cartografía
  //      de la raíz (`mapaPorClave`);
  //   3. algo que cuelga de un país en la jerarquía de su cartografía (`geo.ubicacion_nivel`) → su
  //      nivel servido y el camino hasta ella (`mapaDeDivision`);
  //   4. sin posición: el mapa HISTÓRICO, si la dibuja;
  //   5. y si no, el par del diccionario, como antes de D5: es lo que abre hoy las mesas, los
  //      asentamientos y el Mundo (que no tienen fila en ninguna jerarquía). Un código cuyo esquema
  //      comparten varios niveles no dice en cuál está la entidad: sin posición, sin enlace.
  if (pais?.es_pais && pais.nivel) mapa = { nivel: pais.nivel, codigo: claveDeEntidad(id) };
  else mapa = (await mapaPorClave(id)) ?? (await mapaDeDivision(id));
  // Cómo la nombra el mapa HISTÓRICO (`geo.fronteras_en`: la clave de su entidad) y una
  // fecha en que la dibuja. Sin posición hoy, esa es además la única forma de enseñarla:
  // Yugoslavia, Prusia, la Capitanía General de Cuba. Se abre en el nivel de los países del
  // mundo, que es el que dibuja el mapa histórico, con la cartografía con fecha que dibuja la
  // interpretación por defecto (`cartografiaDelModelo`, declarada en la BD).
  const cartografiaHist = cartografiaDelModelo();
  if (h && pais?.nivel && cartografiaHist !== null) {
    mapaHist = { nivel: pais.nivel, codigo: h.codigo, fuente: cartografiaHist };
    if (!mapa) mapa = { ...mapaHist, asOf: h.asOf };
  }
  if (!mapa && m && !m.compartido) {
    mapa = (await nombradoPorClave(m.nivel))
      ? { nivel: m.nivel, codigo: claveDeEntidad(id), ...(await ambitoSiNoCabe(id, m.nivel)) }
      : { nivel: m.nivel, codigo: m.codigo };
  }
  return { mapa, mapaHist };
}

/**
 * Con qué abre el mapa una unidad de la escalera bajo la raíz que nombra por su clave (las de
 * `nivelesPorClave`), por su POSICIÓN: su profundidad en la cartografía de la raíz, colgando de la
 * raíz, da el nivel de la escalera. Si su nivel no cabe entero bajo la raíz, dentro de su padre
 * (`ambitoSiNoCabe`). `null` si no está en esa escalera o su nivel no se nombra por clave.
 */
async function mapaPorClave(entidad: number): Promise<FichaAgente["mapa"]> {
  const raiz = await leerRaizVieja().catch(() => null);
  if (!raiz) return null;
  const [[f], { pasos }, porClave] = await Promise.all([
    sql<{ profundidad: number }[]>`
      SELECT u.profundidad::int AS profundidad
        FROM geo.ubicacion_nivel u
       WHERE u.cartografia_id = ${raiz.cartografia} AND u.entidad_id = ${entidad}::bigint
         AND ${raiz.entidad}::bigint = ANY (u.camino) AND u.vigencia @> current_date
       ORDER BY u.profundidad
       LIMIT 1`,
    leerEscaleraVieja(raiz),
    nivelesPorClave(raiz),
  ]);
  const nivel = f ? pasos.find((p) => p.profundidad === f.profundidad)?.escalera ?? null : null;
  if (!nivel || !porClave.includes(nivel)) return null;
  return { nivel, codigo: claveDeEntidad(entidad), ...(await ambitoSiNoCabe(entidad, nivel)) };
}

/**
 * El nivel del dato de los países del mundo (el de la profundidad del país en la cartografía de
 * defecto, `geo.niveles_de`): un dato de la BD, no un nombre escrito aquí. Una subconsulta.
 */
const nivelDePaises = () => sql`
  SELECT n.nivel_dato FROM geo.niveles_de(NULL::bigint, NULL::text, NULL::date) n
   WHERE n.profundidad = ${PROFUNDIDAD_PAIS}::int`;

/** La entidad canónica de `x` (una expresión SQL); `to_jsonb` para no nombrar `canonica_id` en una BD anterior a la 171. */
const canonicaDe = (x: ReturnType<typeof sql>) => sql`(
  SELECT coalesce((to_jsonb(ce)->>'canonica_id')::bigint, ce.id) FROM geo.entidad ce WHERE ce.id = ${x})`;

/** La fila de una división en la jerarquía de su cartografía, con su país y sus antepasados. */
interface FilaDivision {
  profundidad: number;
  /** El nivel del dato de los países en la cartografía (el `nivel` del primer paso del ámbito). */
  nivel_pais: string | null;
  /** Su país (canónico), si cuelga de uno. */
  pais: number | null;
  /** Las divisiones por encima de ella (canónicas), de arriba abajo. */
  ancestros: Array<{ profundidad: number; entidad: number }>;
}

/**
 * Con qué abre el mapa una división del mundo (fase 3, C2b y C3): su nivel servido (su profundidad
 * declarada en la cartografía de defecto de su ámbito, `geo.cartografia_de`), su clave (`id:N`, la
 * entidad canónica, como la nombra la geometría del camino general) y el camino hasta ella: su país
 * por su clave en el nivel de los países y, debajo, sus divisiones ancestras de arriba abajo por su
 * clave, que es lo que `/?n=2&a=pais:id:281571/1:id:564216` necesita para pedir ESE nivel de ESE
 * sitio. Todo de la jerarquía de la cartografía (`geo.ubicacion_nivel`: su fila y su `camino`), por
 * la unidad de la cartografía de la entidad (`enLaCartografia`).
 *
 * `null` si el mapa no puede abrirla: una que no está en la jerarquía de su cartografía (una ADM1
 * sin país: Kosovo y las zonas disputadas no tienen fila), o una sin país ni divisiones por encima.
 */
/** ¿Nombra el mapa por su clave las unidades de `nivel` (los de `nivelesPorClave` bajo la raíz)? */
async function nombradoPorClave(nivel: string): Promise<boolean> {
  const raiz = await leerRaizVieja().catch(() => null);
  return raiz !== null && (await nivelesPorClave(raiz)).includes(nivel);
}

/**
 * El ámbito con el que el mapa abre una unidad de la escalera bajo la raíz si su nivel no cabe entero
 * bajo ella (`modoDePeticion` con las unidades de `geo.niveles_de` de la raíz): su padre en la
 * cartografía de la raíz, por su clave y con el nivel de la escalera de su profundidad. Vacío si cabe,
 * o si no se sabe.
 */
async function ambitoSiNoCabe(entidad: number, nivel: string): Promise<{ ambito?: Array<{ nivel: string; codigo: string }> }> {
  const raiz = await leerRaizVieja().catch(() => null);
  if (!raiz) return {};
  const [[f], { pasos }] = await Promise.all([
    sql<{ n_raiz: number | null; padre: number | null; profundidad: number | null }[]>`
      SELECT (SELECT n.n_unidades FROM geo.niveles_de(${raiz.entidad}::bigint, ${raiz.cartografia}::text, NULL::date) n
               WHERE n.nivel_dato = ${nivel} LIMIT 1) AS n_raiz,
             x.padre_id AS padre, x.profundidad::int AS profundidad
        FROM geo.ubicacion_nivel x
       WHERE x.cartografia_id = ${raiz.cartografia} AND x.entidad_id = ${entidad}::bigint
         AND x.vigencia @> current_date
       LIMIT 1`,
    leerEscaleraVieja(raiz),
  ]);
  if (!f || f.padre === null || f.profundidad === null || modoDePeticion(f.n_raiz) === "entera") return {};
  const nivelPadre = pasos.find((p) => p.profundidad === f.profundidad! - 1)?.escalera;
  return nivelPadre ? { ambito: [{ nivel: nivelPadre, codigo: claveDeEntidad(Number(f.padre)) }] } : {};
}

async function mapaDeDivision(entidad: number): Promise<FichaAgente["mapa"]> {
  const ctx = await leerContexto({ ambito: claveDeEntidad(entidad), padre: null, cartografia: null, fecha: null, q: null });
  if (ctx.ambito === null || ctx.cartografia === null || ctx.con_fecha) return null;
  const { ambito: propia } = await enLaCartografia({ ambito: ctx.ambito, padre: null, canonica: ctx.canonica }, ctx.cartografia, null);
  const [d] = await sql<FilaDivision[]>`
    SELECT u.profundidad::int AS profundidad,
           (SELECT n.nivel_dato FROM geo.niveles_de(NULL::bigint, ${ctx.cartografia}::text, NULL::date) n
             WHERE n.profundidad = ${PROFUNDIDAD_PAIS}::int) AS nivel_pais,
           CASE WHEN u.pais_id IS NOT NULL THEN ${canonicaDe(sql`u.pais_id`)} END AS pais,
           coalesce((SELECT json_agg(json_build_object('profundidad', a.profundidad, 'entidad', ${canonicaDe(sql`a.entidad_id`)})
                                     ORDER BY a.profundidad)
                       FROM geo.ubicacion_nivel a
                      WHERE a.cartografia_id = u.cartografia_id AND a.entidad_id = ANY (u.camino)
                        AND a.profundidad > ${PROFUNDIDAD_PAIS}::int AND a.vigencia @> current_date), '[]'::json) AS ancestros
      FROM geo.ubicacion_nivel u
     WHERE u.cartografia_id = ${ctx.cartografia} AND u.entidad_id = ${propia}::bigint
       AND u.profundidad > ${PROFUNDIDAD_PAIS}::int AND u.vigencia @> current_date
     LIMIT 1`;
  if (!d) return null;
  const ambito: Array<{ nivel: string; codigo: string }> = [
    ...(d.pais !== null && d.nivel_pais ? [{ nivel: d.nivel_pais, codigo: claveDeEntidad(Number(d.pais)) }] : []),
    ...d.ancestros.map((x) => ({ nivel: nivelDeProfundidad(x.profundidad), codigo: claveDeEntidad(Number(x.entidad)) })),
  ];
  if (ambito.length === 0) return null;
  return { nivel: nivelDeProfundidad(d.profundidad), codigo: claveDeEntidad(ctx.ambito), ambito };
}
