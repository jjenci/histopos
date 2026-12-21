"use client";

// ─────────────────────────────────────────────────────────────────────────────
// El contorno EFECTIVO de cada unidad que el escenario toca, unido en el SERVIDOR
// (`GET /api/geom/efectiva`: `geom(unidad) − ∪sin + ∪con`).
//
// Por qué no basta con lo que ya se hace en cliente (`core/reasignacionGeom.ts`): la
// disolución en cliente exige vértices compartidos EXACTOS, y el servidor simplifica cada
// feature por separado y con tolerancia por nivel. Una provincia re-disuelta desde sus
// municipios no casa con sus vecinas, un destino solo puede ANEXAR la pieza (la línea
// vieja entre los dos se sigue viendo) y los ancestros no directos —la provincia que
// pierde una sección, España sin la comunidad que se independiza— no tienen en cliente
// los hijos con los que re-disolverse. PostGIS une sobre la geometría de trabajo y
// simplifica el RESULTADO con la tolerancia del nivel de la unidad, así que el contorno casa
// con las líneas vecinas ya dibujadas.
//
// POR CLAVE (generalización, fase 3, C10). Toda unidad se pide igual, sea un país (España también:
// desde C9a la raíz es el país España por su clave), una subregión, una comunidad, una provincia,
// un municipio o una división de otro país: por su clave (`id:N`; una virtual, `VIR:id` con la
// profundidad declarada de su nivel), con sus piezas por su clave y en la CARTOGRAFÍA con la que se
// dibujaron: la de la raíz para las de su rama (`enLaRamaDeLaRaiz`: España baja a sus
// comunidades con cualquier `fr=`, `CARTOGRAFIA_DE_LA_RAIZ`) y la elegida para las del mundo.
// Ya no hay escalera escrita aquí (qué nivel puede ser padre de cuál, cómo es su código) ni una raíz
// con dos vidas (`nacion:ES` con piezas de la escalera, `pais:ESP` con divisiones): lo que una pieza
// puede ser lo dice la BD.
//
// LA TOLERANCIA, la de la CAPA en la que se dibuja la unidad (fase 3, C11b): la `tolerancia` de la
// colección de `/api/geom` que la trae (`adaptarColeccion` la conserva), que es con la que están
// dibujadas sus hijas y la misma unidad sin escenario. Hasta C11b la ponía el servidor por el nivel
// del dato, y no casaba donde la capa no es la del nivel: España con un escenario a 0,05 (la de los
// países del mundo) junto a la nación sin él a 0,01; las secciones de una provincia, a 0,0006 por su
// encuadre, junto a un contorno a 0,0002. Se busca en las colecciones de geometría de la caché
// (`toleranciasDeCapas`): primero en las que algo está mirando (las de la vista: activas), y entre
// ellas la más fina (la unidad puede estar también en una capa de contexto más gruesa); si no está en
// ninguna activa, en las demás; si en ninguna, no se manda y el servidor pone la de su nivel. Como
// las capas llegan después que el escenario, la búsqueda se repite con cada cambio de la caché
// (`useSyncExternalStore`) y no se pide ningún contorno mientras alguna capa está llegando: cuando
// llegan, cada uno se pide una vez, con la tolerancia de su capa (mientras, el respaldo en cliente).
//
// Lo de cliente sigue siendo el RESPALDO: mientras la respuesta no llega, si falla o si
// no se pide (más de `MAX_PIEZAS` piezas, piezas de las dos cartografías a la vez, una sin clave,
// cartografía histórica).
//
// Este módulo solo decide QUÉ pedir (`peticionesContorno`, pura) y lo pide
// (`useContornoEfectivo`). Dónde se inyecta lo servido lo decide `useTerritoryData`.
// ─────────────────────────────────────────────────────────────────────────────

import { useCallback, useMemo, useSyncExternalStore } from "react";
import { useIsFetching, useQueries, useQueryClient, type QueryClient, type UseQueryResult } from "@tanstack/react-query";
import { cartografiaDe as cartografiaDelCatalogo } from "@/lib/core/cartografia";
import { codigoOficial, esVirtual } from "@/lib/core/ambito";
import { MAX_PIEZAS, esCodigoVirtual } from "@/lib/core/contornoEfectivo";
import type { Hierarchy } from "@/lib/core/hierarchy";
import { esClaveEntidad } from "@/lib/core/clave";
import { enLaRamaDeLaRaiz } from "@/lib/core/raiz";
import { claveUnidad, type Afectados } from "@/lib/core/reasignacion";
import { CARTOGRAFIA_DE_LA_RAIZ } from "@/lib/query/consultasAmbito";
import type { GeoFeatureCollection, Miembro, UbicacionVirtual } from "@/lib/types";
import type { EstadoMovido } from "./useMovidos";
import { pedirConVersionGeo } from "./versionGeo";
import { errorHttp } from "@/lib/query/errorHttp";

/** Una petición de contorno efectivo: los parámetros de `/api/geom/efectiva`. */
export interface PeticionContorno {
  /** El nivel de la unidad en el cliente (para leerla; no viaja). */
  nivel: string;
  /** La unidad por su clave (`id:N`; la raíz, por la suya del mapa) o `VIR:id`. Con ella se guarda lo servido. */
  ubicacion: string;
  /** La cartografía de sus piezas; `null` = la de la ubicación (la de defecto). */
  cartografia: string | null;
  /** Solo con una virtual: la profundidad declarada de su nivel. */
  profundidad?: number;
  /** Lo que sale de su subárbol (hojas movidas, de cualquier profundidad), por su clave, ordenado. */
  sin: Miembro[];
  /** Lo que entra, ordenado. */
  con: Miembro[];
  /** La tolerancia de la capa en la que se dibuja (`toleranciasDeCapas`); ausente = la que ponga el servidor. */
  tolerancia?: number;
}

/** Contornos servidos por la CLAVE de la unidad (`id:N`, `VIR:id`); `null` = el servidor dice que no
 *  queda nada (la unidad se ha vaciado). Ausente = sin respuesta. */
export type GeometriasServidas = ReadonlyMap<string, GeoJSON.MultiPolygon | null>;

export interface ContornosEfectivos {
  geometrias: GeometriasServidas;
  /** Todas las peticiones han respondido (con dato o con error). */
  listo: boolean;
  /** Cuántas han fallado (tras los reintentos): esas se quedan con el respaldo. */
  errores: number;
}

const SIN_GEOMETRIAS: GeometriasServidas = new Map();
const SIN_CONTORNOS: ContornosEfectivos = Object.freeze({ geometrias: SIN_GEOMETRIAS, listo: true, errores: 0 });
const SIN_PETICIONES: PeticionContorno[] = [];

const porCodigo = (a: Miembro, b: Miembro) => (a.codigo < b.codigo ? -1 : a.codigo > b.codigo ? 1 : 0);

const unir = (ms: readonly Miembro[]): string => ms.map((m) => m.codigo).join(",");

/**
 * La clave con la que se pide una unidad: la suya (`id:N`; desde C9a también la raíz, el país España).
 * `null` si no tiene clave (un código de antes): esa no se pide y se queda el respaldo.
 */
function claveDe(m: Miembro): string | null {
  const c = codigoOficial(m.codigo).trim();
  return esClaveEntidad(c) ? c : null;
}

/**
 * La cartografía de unas piezas: la de la raíz si son de su rama (las comunidades y lo de debajo, que
 * se dibujan con ella con cualquier `fr=`), la elegida si son del mundo (países, subregiones,
 * divisiones de otro país). `undefined` si hay de las dos: no hay una cartografía en la que estén
 * todas, y se queda el respaldo.
 */
function cartografiaDe(piezas: readonly Miembro[], base: Hierarchy, fuente: string | null): string | null | undefined {
  const deLaRama = piezas.filter((m) => enLaRamaDeLaRaiz(m.nivel, base)).length;
  if (deLaRama === piezas.length) return CARTOGRAFIA_DE_LA_RAIZ.fuente;
  return deLaRama === 0 ? fuente : undefined;
}

/**
 * Pura: una petición por cada unidad cuyo contenido cambia (`afectados.porNivel`: origen,
 * destino y los ancestros que no comparten) y por cada virtual viva, con `sin`/`con` =
 * las salidas/entradas PROFUNDAS (la hoja movida más externa: nunca se cuenta dos veces).
 *
 * No se pide —y se queda el respaldo en cliente— cuando:
 *  · la cartografía es la histórica (sus lindes son de un año: el endpoint la rechaza);
 *  · la unidad o una pieza no tiene clave, o una virtual no tiene profundidad en la jerarquía o un
 *    código que el endpoint no admite (`esCodigoVirtual`);
 *  · la virtual pierde piezas (no tiene geometría propia de la que restar: el endpoint lo
 *    rechaza);
 *  · hay más de `MAX_PIEZAS` piezas (el endpoint respondería 400);
 *  · hay piezas de la rama de la raíz y del mundo a la vez (dos cartografías);
 *  · no cambia nada (ni entra ni sale ninguna pieza).
 *
 * `base` aporta la rama de cada nivel y la profundidad de una virtual.
 */
export function peticionesContorno(
  afectados: Afectados,
  virtuales: readonly UbicacionVirtual[],
  base: Hierarchy,
  fuenteFronteras: string | null,
): PeticionContorno[] {
  if (afectados.movimientos.length === 0 && afectados.virtualesVivas.length === 0) return SIN_PETICIONES;
  if (cartografiaDelCatalogo(fuenteFronteras)?.conFecha === true) return SIN_PETICIONES;

  // Las unidades a mirar: lo tocado y las virtuales vivas (una viva siempre está en
  // `porNivel`, pero no cuesta nada asegurarlo). Sin repetir.
  const padres: Miembro[] = [];
  const vistos = new Set<string>();
  const anotar = (m: Miembro) => {
    const k = claveUnidad(m);
    if (vistos.has(k)) return;
    vistos.add(k);
    padres.push(m);
  };
  for (const [nivel, codigos] of afectados.porNivel) for (const codigo of codigos) anotar({ nivel, codigo });
  const vivas = new Set(afectados.virtualesVivas.map((v) => v.id));
  for (const v of virtuales) if (vivas.has(v.id)) anotar({ nivel: v.nivel, codigo: `VIR:${v.id}` });

  const out: PeticionContorno[] = [];
  for (const padre of padres) {
    const salen = afectados.salidasProfundasDe(padre);
    const entran = afectados.entradasProfundasDe(padre);
    if (salen.length === 0 && entran.length === 0) continue;
    if (salen.length + entran.length > MAX_PIEZAS) continue;
    const codigo = codigoOficial(padre.codigo).trim();
    const virtual = esVirtual(codigo);
    // Una virtual cuyo código no es el del contrato (`VIR:` y un id alfanumérico, el que da el
    // almacén) no se pide: el endpoint diría 400.
    if (virtual && (salen.length > 0 || !esCodigoVirtual(codigo))) continue;
    const profundidad = virtual ? base.level(padre.nivel)?.profundidad : undefined;
    if (virtual && profundidad === undefined) continue;
    const ubicacion = virtual ? codigo : claveDe(padre);
    if (ubicacion === null) continue;
    const cartografia = cartografiaDe([...salen, ...entran], base, fuenteFronteras);
    if (cartografia === undefined) continue;
    const porClave = (ms: readonly Miembro[]): Miembro[] | null => {
      const r: Miembro[] = [];
      for (const m of ms) {
        const c = claveDe(m);
        if (c === null) return null;
        r.push({ nivel: m.nivel, codigo: c });
      }
      return r.sort(porCodigo);
    };
    const sin = porClave(salen);
    const con = porClave(entran);
    if (!sin || !con) continue;
    out.push({ nivel: padre.nivel, ubicacion, cartografia, ...(virtual ? { profundidad } : {}), sin, con });
  }
  return out.length > 0 ? out : SIN_PETICIONES;
}

/** Clave de caché de una petición: `sin`/`con` ordenados, así que el orden no la cambia.
 *  Empieza por `"geom"`: la invalidan los cambios de versión de los territorios. */
export function claveContorno(p: PeticionContorno): readonly unknown[] {
  return ["geom", "efectiva", p.ubicacion, p.cartografia, p.profundidad ?? null, unir(p.sin), unir(p.con), p.tolerancia ?? null];
}

/** La URL de una petición (con `sin`/`con` ordenados: misma URL, misma caché HTTP). */
export function urlContorno(p: PeticionContorno): string {
  // `sin`/`con` van con `:` y `,` LITERALES: son válidos en una query string y el servidor
  // parte por el primer `:`. `URLSearchParams` los codificaría (`%3A`, `%2C`) y con las
  // piezas de un padre grande la URL pasaba de los 14 KB (431 en Node, 414 en nginx).
  // Las claves son `id:N`, así que no hace falta escapar nada más.
  const qs = new URLSearchParams({ ubicacion: p.ubicacion });
  if (p.cartografia) qs.set("cartografia", p.cartografia);
  if (p.profundidad !== undefined) qs.set("nivel", String(p.profundidad));
  if (p.tolerancia !== undefined) qs.set("tolerancia", String(p.tolerancia));
  const partes = [qs.toString()];
  if (p.sin.length > 0) partes.push(`sin=${unir(p.sin)}`);
  if (p.con.length > 0) partes.push(`con=${unir(p.con)}`);
  return `/api/geom/efectiva?${partes.join("&")}`;
}

/** La geometría de una respuesta: la de su única feature como MultiPolygon, o `null` si
 *  viene vacía (o sin polígono: lo mismo, para pintar, que no quedar nada). */
export function geometriaDeRespuesta(fc: GeoFeatureCollection): GeoJSON.MultiPolygon | null {
  const g = fc.features[0]?.geometry;
  if (!g) return null;
  if (g.type === "MultiPolygon") return g.coordinates.length > 0 ? g : null;
  if (g.type === "Polygon") return { type: "MultiPolygon", coordinates: [g.coordinates] };
  return null;
}

async function pedir(p: PeticionContorno): Promise<GeoFeatureCollection> {
  const url = urlContorno(p);
  // `gv=`, como el resto de la geometría: la caché HTTP (1 h) no debe servir un contorno
  // de antes de que /admin/territorios cambiara un territorio (la ruta lo admite).
  const r = await pedirConVersionGeo(url);
  if (!r.ok) throw errorHttp(r.status, url);
  return r.json();
}

interface Combinado {
  datos: Array<GeoFeatureCollection | undefined>;
  listo: boolean;
  errores: number;
}

// A nivel de módulo: con una función estable, React Query solo recombina cuando cambia
// algún resultado, y conserva la identidad de `datos` si no cambia ninguno.
function combinar(rs: UseQueryResult<GeoFeatureCollection>[]): Combinado {
  return {
    datos: rs.map((r) => r.data),
    listo: rs.every((r) => r.data !== undefined || r.isError),
    errores: rs.filter((r) => r.isError && r.data === undefined).length,
  };
}

/** Una consulta de geometría de una capa (no de un contorno efectivo). */
const esCapa = (q: { queryKey: readonly unknown[] }) => q.queryKey[0] === "geom" && q.queryKey[1] !== "efectiva";

/** Las claves de las unidades de una colección, una vez por colección (las colecciones no cambian). */
const clavesPorColeccion = new WeakMap<object, ReadonlySet<string>>();
function clavesDe(fc: GeoFeatureCollection): ReadonlySet<string> {
  let claves = clavesPorColeccion.get(fc);
  if (!claves) {
    claves = new Set(fc.features.map((f) => f.properties.clave));
    clavesPorColeccion.set(fc, claves);
  }
  return claves;
}

/**
 * La tolerancia de la capa en la que se dibuja cada unidad de `claves` (ver la cabecera): la de las
 * colecciones de geometría de la caché que la traen (no las de contorno efectivo), la más fina de las
 * activas o, sin ninguna activa, de las demás. Las que no están en ninguna no salen.
 */
export function toleranciasDeCapas(client: QueryClient, claves: readonly string[]): Map<string, number> {
  const out = new Map<string, number>();
  if (claves.length === 0) return out;
  const activas = new Map<string, number>();
  const otras = new Map<string, number>();
  for (const q of client.getQueryCache().findAll({ predicate: esCapa })) {
    const fc = q.state.data as GeoFeatureCollection | undefined;
    if (!fc || !Array.isArray(fc.features) || typeof fc.tolerancia !== "number") continue;
    const deLaColeccion = clavesDe(fc);
    const donde = q.isActive() ? activas : otras;
    for (const c of claves) {
      if (deLaColeccion.has(c)) donde.set(c, Math.min(donde.get(c) ?? Infinity, fc.tolerancia));
    }
  }
  for (const c of claves) {
    const t = activas.get(c) ?? otras.get(c);
    if (t !== undefined) out.set(c, t);
  }
  return out;
}

/** Las tolerancias de `toleranciasDeCapas` como texto estable (`clave=t;…`), para comparar sin rehacer. */
function firmaTolerancias(client: QueryClient, claves: readonly string[]): string {
  if (claves.length === 0) return "";
  return [...toleranciasDeCapas(client, claves)].map(([c, t]) => `${c}=${t}`).join(";");
}

/** Las peticiones con la tolerancia de su capa (de la firma); las mismas si no hay ninguna. Pura. */
export function conToleranciaDeCapa(peticiones: PeticionContorno[], firma: string): PeticionContorno[] {
  if (firma === "") return peticiones;
  const t = new Map(firma.split(";").map((x) => {
    const i = x.lastIndexOf("=");
    return [x.slice(0, i), Number(x.slice(i + 1))] as const;
  }));
  return peticiones.map((p) => (t.has(p.ubicacion) ? { ...p, tolerancia: t.get(p.ubicacion)! } : p));
}

/**
 * Pide los contornos de `peticiones` (una consulta por petición, caché para siempre: el
 * contorno solo depende de la URL), cada uno con la tolerancia de su capa (ver la cabecera).
 * `geometrias` solo lleva las que han respondido, por la clave de su unidad (`ubicacion`);
 * `SIN_CONTORNOS` (la misma referencia) sin peticiones o deshabilitado.
 */
export function useContornoEfectivo(peticionesSinCapa: PeticionContorno[], habilitado = true): ContornosEfectivos {
  const client = useQueryClient();
  const claves = useMemo(() => peticionesSinCapa.map((p) => p.ubicacion), [peticionesSinCapa]);
  const suscribir = useCallback((avisar: () => void) => client.getQueryCache().subscribe(avisar), [client]);
  const firma = useSyncExternalStore(
    suscribir,
    () => firmaTolerancias(client, claves),
    () => "",
  );
  const peticiones = useMemo(() => conToleranciaDeCapa(peticionesSinCapa, firma), [peticionesSinCapa, firma]);
  // Mientras llegan las capas no se pide nada: con la de los países ya llegada y la de la nación aún en
  // camino, España se pedía a 0,05 y enseguida otra vez a 0,01. Lo que ya se tenía de una unidad se
  // sigue viendo mientras su contorno nuevo espera o llega (`placeholderData`, solo de la misma unidad).
  const capasCargando = useIsFetching({ predicate: esCapa }) > 0;
  const combinado = useQueries({
    queries: peticiones.map((p) => ({
      queryKey: claveContorno(p),
      queryFn: () => pedir(p),
      staleTime: Infinity,
      enabled: habilitado && !capasCargando,
      placeholderData: (previo: GeoFeatureCollection | undefined, consulta?: { queryKey: readonly unknown[] }) =>
        consulta?.queryKey[2] === p.ubicacion ? previo : undefined,
    })),
    combine: combinar,
  });
  const { datos, listo, errores } = combinado;
  return useMemo(() => {
    if (!habilitado || peticiones.length === 0) return SIN_CONTORNOS;
    const geometrias = new Map<string, GeoJSON.MultiPolygon | null>();
    peticiones.forEach((p, i) => {
      const fc = datos[i];
      if (fc) geometrias.set(p.ubicacion, geometriaDeRespuesta(fc));
    });
    return { geometrias: geometrias.size > 0 ? geometrias : SIN_GEOMETRIAS, listo, errores };
  }, [habilitado, peticiones, datos, listo, errores]);
}

/**
 * Lo servido que puede usarse YA: el de las peticiones cuyas piezas de niveles por padre
 * (municipio, sección, división) están todas APLICADAS en la composición de datos. El
 * contorno servido describe el escenario entero; el dato, lo que ha llegado. Si el origen
 * de una pieza aún carga o ha fallado, la pieza sigue en su sitio en las cifras y en los
 * hijos, y el contorno que la diera por movida la pintaría en un sitio y la contaría en
 * otro. Mientras tanto queda el respaldo, que tampoco la mueve. La MISMA colección si no
 * se quita nada.
 */
export function soloAplicadas(
  geometrias: GeometriasServidas,
  peticiones: readonly PeticionContorno[],
  estados: ReadonlyMap<string, EstadoMovido>,
): GeometriasServidas {
  if (geometrias.size === 0 || estados.size === 0) return geometrias;
  let out: Map<string, GeoJSON.MultiPolygon | null> | null = null;
  for (const p of peticiones) {
    if (!geometrias.has(p.ubicacion)) continue;
    const pendiente = [...p.sin, ...p.con].some((m) => {
      const e = estados.get(claveUnidad(m));
      return e !== undefined && e !== "aplicado";
    });
    if (!pendiente) continue;
    out ??= new Map(geometrias);
    out.delete(p.ubicacion);
  }
  return out ?? geometrias;
}
