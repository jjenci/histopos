// ─────────────────────────────────────────────────────────────────────────────
// DÓNDE se sirve una petición de `/api/datos` (generalización, fase 4, D2): el ámbito, la
// cartografía, el nivel del dato pedido y las ubicaciones sueltas de `u=`, cada una con SU nivel del
// dato. Todo sale de la BD; aquí no hay ningún nombre de nivel ni de país:
//
//   · NIVELES DEL DATO: las filas de `indicadores.nivel_esquema` (su esquema de códigos y su alias:
//     `alias_de`, la 172). Un nivel que no está ahí no existe: 400.
//   · PROFUNDIDAD de un nivel en una cartografía: la de `geo.nivel_local` (profundidad del ámbito que
//     la declara + `profundidad_rel`). El esqueleto (profundidad ≤ 0: regiones, subregiones, países)
//     es el mismo en todas las cartografías, así que sus filas valen en cualquiera. Si dos ámbitos
//     declaran la misma profundidad, manda el más hondo de la cadena del ámbito pedido (España en la
//     cartografía del IGN). Un alias está a la profundidad de su nivel (el de las series nacionales
//     de un país, a la de los países).
//   · EL ÁMBITO: `geo.ubicacion_de` (la entidad canónica, 171) y su unidad en la cartografía
//     (`geo.entidad_en_cartografia`), con su camino en `geo.ubicacion_nivel`. El camino que lee el
//     orden de las fuentes (`indicadores.orden_fuentes`, 175) va de la raíz al ámbito, con el propio
//     ámbito dentro: `[raíz] ++ camino ++ [ámbito]` (al revés ganaría el ámbito equivocado). La raíz
//     es el ámbito más alto que declara niveles en `geo.nivel_local`.
//   · CADA UBICACIÓN DE `u=`: su entidad y su nivel del dato. El nivel sale de su POSICIÓN (su
//     profundidad en su propia cartografía, `geo.cartografia_de`); si no tiene posición (el Mundo),
//     del esquema de sus códigos (el nivel de menor prioridad que los usa). Un token `<nivel>:<código>`
//     dice además el nivel que espera: vale si es el de su posición o un alias suyo; si no (con la 175,
//     `subregion:150` resuelve la región Europa), se sirve en el de su posición y la respuesta lo dice.
//     Se aceptan los mismos tokens que `/api/ubicaciones`, en el ámbito y en `u=`.
// ─────────────────────────────────────────────────────────────────────────────

import { sql } from "@/lib/db";
import { filasEnteras } from "@/lib/errorBd";
import { claveDeEntidad, leerClave } from "@/lib/core/clave";
import { memoria } from "./memoria";

/** Un nivel del dato (`indicadores.nivel_esquema`). */
export interface NivelDato {
  nivel: string;
  esquema: string | null;
  /** El nivel del que es otro nombre (172), o `null`. */
  aliasDe: string | null;
  prioridad: number;
  entidadFija: number | null;
}

/** Una fila de `geo.nivel_local` con nivel del dato, con su profundidad ABSOLUTA en la cartografía. */
export interface NivelLocal {
  ambito: number;
  cartografia: string;
  profundidad: number;
  /** Su profundidad bajo el ámbito que la declara (1 = su primer nivel). */
  rel: number;
  nivel: string;
}

/** Lo que se lee una vez (y vale `VIGENCIA_DATOS_MS`) para situar niveles y ubicaciones. */
export interface GeoCatalogo {
  niveles: ReadonlyMap<string, NivelDato>;
  locales: readonly NivelLocal[];
  /** La raíz: el ámbito más alto que declara niveles (el Mundo). `null` sin `nivel_local`. */
  raiz: number | null;
}

const memoriaGeo = memoria<GeoCatalogo>(1);

/** Los niveles del dato y los de cada cartografía, de la BD (con memoria). */
export function leerGeoCatalogo(): Promise<GeoCatalogo> {
  return memoriaGeo.leer("geo", async () => {
    const [niveles, locales] = await Promise.all([
      sql<{ nivel: string; esquema: string | null; alias_de: string | null; prioridad: number; entidad_fija_id: number | null }[]>`
        SELECT ne.nivel, ne.esquema, ne.alias_de, ne.prioridad::int AS prioridad,
               ne.entidad_fija_id::float8 AS entidad_fija_id
          FROM indicadores.nivel_esquema ne`,
      sql<{ ambito: number; cartografia: string; profundidad: number; rel: number; nivel: string }[]>`
        SELECT l.ambito_id::float8 AS ambito, l.cartografia_id AS cartografia, l.profundidad_rel::int AS rel,
               (geo.profundidad_de(l.ambito_id, l.cartografia_id, current_date) + l.profundidad_rel)::int AS profundidad,
               l.nivel_dato AS nivel
          FROM geo.nivel_local l
         WHERE l.nivel_dato IS NOT NULL`,
    ]);
    const mapa = new Map<string, NivelDato>();
    for (const n of filasEnteras(niveles, "niveles del dato")) {
      mapa.set(n.nivel, {
        nivel: n.nivel,
        esquema: n.esquema,
        aliasDe: n.alias_de,
        prioridad: n.prioridad,
        entidadFija: n.entidad_fija_id,
      });
    }
    const ls = filasEnteras(locales, "niveles locales").map((l) => ({ ...l }));
    // La raíz: el ámbito que declara la profundidad más alta (su primer nivel es el más alto).
    const raiz = ls.length === 0
      ? null
      : [...ls].sort((a, b) => a.profundidad - b.profundidad || a.ambito - b.ambito)[0]!.ambito;
    return { niveles: mapa, locales: ls, raiz };
  });
}

const memoriaCanonicas = memoria<boolean>(64);

/**
 * ¿Tiene la cartografía unidades que no son la entidad del dato (su canónica es otra, 171)? Entonces
 * la reconstrucción sube por la canónica (más caro); si no, por la unidad tal cual. Con memoria.
 */
export function cartografiaConCanonicas(cartografia: string): Promise<boolean> {
  return memoriaCanonicas.leer(cartografia, async () => {
    const filas = filasEnteras(
      await sql<{ hay: boolean }[]>`
        SELECT EXISTS (
          SELECT 1 FROM geo.ubicacion_nivel u JOIN geo.entidad e ON e.id = u.entidad_id
           WHERE u.cartografia_id = ${cartografia} AND e.canonica_id IS NOT NULL) AS hay`,
      "canónicas de la cartografía",
    );
    return filas[0]?.hay === true;
  });
}

/** El nivel del que es otro nombre (`nacional` → su nivel), o él mismo. */
export function nivelBase(geo: GeoCatalogo, nivel: string): string {
  return geo.niveles.get(nivel)?.aliasDe ?? nivel;
}

/** Los niveles que son otro nombre de `nivel` (172). */
export function aliasDe(geo: GeoCatalogo, nivel: string): string[] {
  return [...geo.niveles.values()].filter((n) => n.aliasDe === nivel).map((n) => n.nivel);
}

/**
 * Las filas de `nivel_local` que valen en una cartografía (las suyas y las del esqueleto, de
 * cualquiera), ordenadas por quién manda: primero las del ámbito más hondo de `cadena` (de la raíz
 * al ámbito), luego las de ámbitos fuera de la cadena.
 */
function localesEn(geo: GeoCatalogo, cartografia: string, cadena: readonly number[]): NivelLocal[] {
  const peso = (l: NivelLocal) => cadena.lastIndexOf(l.ambito);
  return geo.locales
    .filter((l) => l.cartografia === cartografia || l.profundidad <= 0)
    .sort((a, b) => peso(b) - peso(a) || (geo.niveles.get(a.nivel)?.prioridad ?? 0) - (geo.niveles.get(b.nivel)?.prioridad ?? 0));
}

/** La fila de `nivel_local` que manda a una profundidad de una cartografía (ver la cabecera), o `null`. */
export function localEnProfundidad(
  geo: GeoCatalogo,
  cartografia: string,
  profundidad: number,
  cadena: readonly number[],
): NivelLocal | null {
  return localesEn(geo, cartografia, cadena).find((l) => l.profundidad === profundidad) ?? null;
}

/** El nivel del dato a una profundidad de una cartografía, o `null`. */
export function nivelEnProfundidad(
  geo: GeoCatalogo,
  cartografia: string,
  profundidad: number,
  cadena: readonly number[],
): string | null {
  return localEnProfundidad(geo, cartografia, profundidad, cadena)?.nivel ?? null;
}

/** La profundidad de un nivel del dato (o de su nivel, si es un alias) en una cartografía, o `null`. */
export function profundidadDeNivel(
  geo: GeoCatalogo,
  cartografia: string,
  nivel: string,
  cadena: readonly number[],
): number | null {
  const base = nivelBase(geo, nivel);
  const ls = localesEn(geo, cartografia, cadena);
  // La profundidad donde ese nivel es el que manda, no una cualquiera donde aparece.
  for (const l of ls) {
    if (l.nivel === base && nivelEnProfundidad(geo, cartografia, l.profundidad, cadena) === base) return l.profundidad;
  }
  return null;
}

/** Una ubicación suelta de `u=`, resuelta. */
export interface UbicacionPedida {
  /**
   * La clave con la que se sirve: el token tal cual llegó (ya recortado), salvo si nombra otro nivel
   * que el suyo (`subregion:150` es la región Europa): entonces, por lo que es (`region:150`, o
   * `id:N` si en el esquema de su nivel no tiene código).
   */
  clave: string;
  /** La entidad canónica. */
  entidad: number;
  /** Su nivel del dato. */
  nivel: string;
  /** Su código en el esquema de su nivel (`null` si no tiene). */
  codigo: string | null;
  /** Su cartografía (`geo.cartografia_de`), su unidad en ella y su cadena (de la raíz a ella). */
  cartografia: string | null;
  unidad: number;
  cadena: number[];
}

/** Dónde se sirve: lo que `servirDatos` necesita antes de resolver ninguna medida. */
export interface ContextoDatos {
  geo: GeoCatalogo;
  /** La cartografía que le toca al ámbito (`geo.cartografia_de`). */
  cartografia: string;
  ambito: {
    clave: string;
    entidad: number;
    /** Su unidad en la cartografía (la de `geo.ubicacion_nivel`). */
    unidad: number;
    profundidad: number | null;
    /** De la raíz al ámbito, con él: el `p_camino` de `orden_fuentes`. */
    camino: number[];
    /** ¿Es la raíz? Entonces todo está dentro y no se filtra. */
    raiz: boolean;
  };
  /** El nivel pedido (`nivel=`), o `null`. */
  nivel: string | null;
  ubicaciones: UbicacionPedida[];
}

export type LecturaContexto =
  | { ok: true; contexto: ContextoDatos }
  | { ok: false; estado: 400 | 404; error: string; mensaje: string };

interface FilaToken {
  i: number;
  entidad: number | null;
  unidad: number | null;
  /** La cartografía de la ubicación (la del ámbito, para él). */
  cartografia: string | null;
  cartografia_ok: boolean;
  profundidad: number | null;
  camino: number[] | null;
  /** Esquema → código vigente (el primario antes). */
  codigos: Record<string, string> | null;
}

/**
 * El nivel con que se sirve una ubicación de `u=` sin nivel del dato cuando los proveedores de todas las
 * medidas la saben contestar por entidad (`ProveedorDatos.sirveSinPosicion`, fase 6, H7). No es un nivel
 * del catálogo: dice, en la respuesta, que esa ubicación no tiene nivel.
 */
export const NIVEL_SIN_POSICION = "sin_posicion";

const malo = (mensaje: string): LecturaContexto => ({ ok: false, estado: 400, error: "bad_request", mensaje });
const noEsta = (mensaje: string): LecturaContexto => ({ ok: false, estado: 404, error: "not_found", mensaje });

/**
 * Lee el contexto de una petición: el ámbito y su cartografía, el nivel pedido y las ubicaciones de
 * `u=` con su nivel. Una consulta (más el catálogo de niveles, con memoria). 400 si la cartografía o
 * el nivel no existen o un token nombra un nivel que no es el suyo; 404 si un token no resuelve. Un
 * token sin nivel del dato no es un error (fase 6, H7): ver `sinPosicion`.
 */
export async function leerContexto(p: {
  ambito: string;
  cartografia: string;
  nivel?: string;
  ubicaciones?: readonly string[];
  /** Los niveles que un proveedor de las medidas sirve fuera del catálogo (fase 5, P9): también valen. */
  nivelesFueraDelCatalogo?: readonly string[];
  /**
   * (Fase 6, H7.) Una ubicación de `u=` sin nivel del dato se sirve en `NIVEL_SIN_POSICION` (las medidas
   * la saben contestar por entidad) o, sin esto, se omite. Hasta H7 era un 400 para toda la petición.
   */
  sinPosicion?: boolean;
}): Promise<LecturaContexto> {
  const geo = await leerGeoCatalogo();
  if (p.nivel !== undefined && !geo.niveles.has(p.nivel) && !p.nivelesFueraDelCatalogo?.includes(p.nivel)) {
    return malo(`nivel del dato desconocido: ${p.nivel}`);
  }
  const tokens = [p.ambito, ...(p.ubicaciones ?? [])];
  const filas = filasEnteras(
    await sql<FilaToken[]>`
      WITH pedido AS (
        SELECT x.token, x.i::int AS i FROM unnest(${tokens}::text[]) WITH ORDINALITY AS x(token, i)
      ), r AS (
        SELECT p.i, geo.ubicacion_de(p.token, current_date) AS entidad FROM pedido p
      ), ca AS (
        SELECT geo.cartografia_de((SELECT r.entidad FROM r WHERE r.i = 1), ${p.cartografia}::text) AS id,
               EXISTS (SELECT 1 FROM geo.cartografia c WHERE c.id = ${p.cartografia}::text) AS ok
      )
      SELECT r.i, r.entidad::float8 AS entidad, k.unidad::float8 AS unidad, k.cartografia,
             ca.ok AS cartografia_ok,
             geo.profundidad_de(r.entidad, k.cartografia, current_date)::int AS profundidad,
             (SELECT u.camino::float8[] FROM geo.ubicacion_nivel u
               WHERE u.cartografia_id = k.cartografia AND u.entidad_id = k.unidad
                 AND u.vigencia @> current_date
               LIMIT 1) AS camino,
             (SELECT jsonb_object_agg(c.esquema, c.codigo)
                FROM (SELECT DISTINCT ON (x.esquema) x.esquema, x.codigo
                        FROM geo.entidad_codigo x
                       WHERE x.entidad_id = r.entidad AND x.vigencia @> current_date
                       ORDER BY x.esquema, x.primario DESC, x.codigo) c) AS codigos
        FROM r
        CROSS JOIN ca
        LEFT JOIN LATERAL (
          SELECT c.cartografia,
                 coalesce(geo.entidad_en_cartografia(r.entidad, c.cartografia, current_date), r.entidad) AS unidad
            FROM (SELECT CASE WHEN r.i = 1 THEN ca.id
                              ELSE geo.cartografia_de(r.entidad, ca.id) END AS cartografia) c
        ) k ON r.entidad IS NOT NULL
       ORDER BY r.i`,
    "contexto de datos",
  );
  const ambito = filas[0];
  if (!ambito || !ambito.cartografia_ok) return malo(`cartografía desconocida: ${p.cartografia}`);
  if (ambito.entidad === null || ambito.unidad === null || ambito.cartografia === null) {
    return noEsta(`ámbito no encontrado: ${p.ambito}`);
  }
  const raiz = geo.raiz;
  const esRaiz = raiz !== null && ambito.entidad === raiz;
  const caminoAmbito = esRaiz
    ? [ambito.entidad]
    : [...(raiz !== null ? [raiz] : []), ...(ambito.camino ?? []), ambito.entidad];

  // El ámbito acepta los mismos tokens que `/api/ubicaciones` (la misma `geo.ubicacion_de`): de él
  // solo cuenta la entidad, porque lo que se sirve lo dice `nivel`.

  const ubicaciones: UbicacionPedida[] = [];
  for (let j = 1; j < filas.length; j++) {
    const f = filas[j]!;
    const token = p.ubicaciones![j - 1]!;
    if (f.entidad === null) return noEsta(`ubicación no encontrada: ${token}`);
    const n = nivelDeToken(geo, f, token, raiz);
    if (n.nivel === null) {
      // Sin nivel del dato: por entidad si las medidas lo saben contestar; si no, sin celda (fuera).
      if (p.sinPosicion) {
        ubicaciones.push({
          clave: leerClave(token)?.clave ?? token,
          entidad: f.entidad,
          nivel: NIVEL_SIN_POSICION,
          codigo: null,
          cartografia: f.cartografia,
          unidad: f.unidad ?? f.entidad,
          cadena: n.cadena,
        });
      }
      continue;
    }
    const esquema = geo.niveles.get(n.nivel)?.esquema ?? null;
    ubicaciones.push({
      clave: claveServida(geo, f, token, n),
      entidad: f.entidad,
      nivel: n.nivel,
      codigo: esquema !== null ? (f.codigos?.[esquema] ?? null) : null,
      cartografia: f.cartografia,
      unidad: f.unidad ?? f.entidad,
      cadena: n.cadena,
    });
  }

  return {
    ok: true,
    contexto: {
      geo,
      cartografia: ambito.cartografia,
      ambito: {
        clave: claveServida(geo, ambito, p.ambito, nivelDeToken(geo, ambito, p.ambito, raiz)),
        entidad: ambito.entidad,
        unidad: ambito.unidad,
        profundidad: ambito.profundidad,
        camino: caminoAmbito,
        raiz: esRaiz,
      },
      nivel: p.nivel ?? null,
      ubicaciones,
    },
  };
}

/**
 * El nivel del dato con el que se sirve un token resuelto de `u=`: el de su POSICIÓN (su profundidad
 * en su cartografía) o, sin posición, el de sus códigos. Se aceptan los mismos tokens que
 * `/api/ubicaciones`; si el token dice un nivel (`<nivel>:<código>`), vale ese cuando es el de su
 * posición o un alias suyo (`nacional:ES`, las series nacionales del país); si dice otro
 * (`subregion:150` es la región Europa, `nacion:ES` es el país), se sirve en el de su POSICIÓN, y la
 * respuesta lo dice (`ubicaciones[].nivel`, la clave de `porNivel`): nunca otra cosa en silencio.
 */
function nivelDeToken(
  geo: GeoCatalogo,
  f: FilaToken,
  token: string,
  raiz: number | null,
): { nivel: string | null; cadena: number[]; renombrado: boolean } {
  const cadena = [...(raiz !== null ? [raiz] : []), ...(f.camino ?? []), f.unidad ?? f.entidad!];
  const posicion = f.profundidad !== null && f.cartografia !== null
    ? nivelEnProfundidad(geo, f.cartografia, f.profundidad, cadena)
    : null;
  const leida = leerClave(token);
  const declarado = leida && "prefijo" in leida && geo.niveles.has(leida.prefijo) ? leida.prefijo : null;
  if (posicion !== null) {
    const suyo = declarado !== null && (declarado === posicion || geo.niveles.get(declarado)?.aliasDe === posicion);
    return { nivel: suyo ? declarado : posicion, cadena, renombrado: declarado !== null && !suyo };
  }
  return { nivel: declarado ?? nivelPorCodigos(geo, f.entidad!, f.codigos ?? {}), cadena, renombrado: false };
}

/**
 * La clave con que se sirve un token: el token recortado; si nombra otro nivel que el de su posición,
 * el de su posición con su código en el esquema de ese nivel (`region:150`, `pais:ESP`), o `id:N`.
 */
function claveServida(geo: GeoCatalogo, f: FilaToken, token: string, n: { nivel: string | null; renombrado: boolean }): string {
  const recortado = leerClave(token)?.clave ?? token;
  if (!n.renombrado || n.nivel === null) return recortado;
  const esquema = geo.niveles.get(n.nivel)?.esquema ?? null;
  const codigo = esquema !== null ? f.codigos?.[esquema] : undefined;
  return codigo ? `${n.nivel}:${codigo}` : claveDeEntidad(f.entidad!);
}

/**
 * El nivel de una entidad sin posición en ninguna cartografía (el Mundo): el de menor prioridad
 * entre los que la fijan (`entidad_fija_id`) o usan el esquema de alguno de sus códigos. Un alias no
 * cuenta (es otro nombre de un nivel con posición).
 */
function nivelPorCodigos(geo: GeoCatalogo, entidad: number, codigos: Record<string, string>): string | null {
  const candidatos = [...geo.niveles.values()]
    .filter((n) => n.aliasDe === null && (n.entidadFija === entidad || (n.esquema !== null && n.esquema in codigos)))
    .sort((a, b) => a.prioridad - b.prioridad || (a.nivel < b.nivel ? -1 : a.nivel > b.nivel ? 1 : 0));
  return candidatos[0]?.nivel ?? null;
}
