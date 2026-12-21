/**
 * Lo que se pide de un NIVEL SERVIDO (generalización, fase 3, C2b): un nivel cuya clave es su
 * profundidad declarada y del que todo —qué niveles hay bajo un país, cómo se llaman, sus
 * unidades y su contorno— lo sirve el camino general:
 *
 *  - `/api/ubicaciones?ambito=<token>&cartografia=<id>`: el ámbito con su nombre y sus niveles
 *    (`consultaUbicaciones`). La jerarquía cuelga esos niveles de la raíz (`conNivelesServidos`)
 *    y el cargador nombra con él la unidad en la que se está.
 *  - `/api/geom?ambito=<token>&nivel=<profundidad>&cartografia=<id>`: las unidades del nivel bajo
 *    el ámbito con su contorno (`consultaGeomNivel`). Cada feature llega con `{clave, nombre,
 *    codigo, esquema, padre, nHijos, profundidad}` y aquí se escribe como la lee el cliente
 *    (`adaptarColeccion`): la clave (`id:N`) es su `clave`.
 *
 * Lo comparten el cargador genérico (`useCargadorNivel`), las piezas movidas (`useMovidos`) y el
 * diálogo de reasignar (`useReasignacion`): la MISMA clave de caché y la MISMA forma, así que
 * entrar en una unidad ya desplegada o mover una de sus hijas no vuelve a pedir nada.
 *
 * UN NIVEL POR ENCIMA DEL TOPE (plan § B.3-B.4 y C7: qué se pide por padre lo decide el tope). El
 * servidor no sirve de una vez más unidades que su tope: contesta 400 `demasiadas_unidades` con
 * cuántas son (`n`, el `nUnidades` del nivel bajo el ámbito) y el tope. Entonces se pide por
 * padres: las unidades del primer nivel bajo el ámbito (`/api/ubicaciones`, la misma consulta que
 * la jerarquía) y, por cada una, el nivel bajo ella con su propia clave de caché, que es la de
 * entrar en ella; la que aún no quepa se parte igual, un nivel más abajo. Así cada rama baja hasta
 * la profundidad más alta cuyas tandas caben. Lo que no cabe ni así (más de `VECES_TOPE_POR_PADRES`
 * veces el tope en total, o un nivel que ya es el primero bajo el ámbito) es un aviso
 * (`NivelDemasiadoGrandeError`), no un error crudo; pedirlo por el bbox del encuadre
 * (`consultaGeomEnBbox`) es cosa de quien compone la vista (fase 3, C11b: pendiente en el punto único).
 * Las unidades que no cuelgan de ningún padre del reparto se piden aparte (`consultaGeomSueltas`). Lo
 * mismo hace la consulta de las filas de resultados de un nivel (`consultaResultadosPorClave`, C8).
 * Si cuántas son ya se sabe sin preguntar (el `nUnidades` del nivel en las `/api/ubicaciones` del
 * ámbito, pedidas ya por la jerarquía o por el cargador: `demasiadasSabidas`), se reparte por padres
 * sin el viaje de ida y vuelta del 400 (C8, ronda 1: las secciones de toda España).
 */
import { asOfQS, claveGeom } from "@/lib/core/asOf";
import { acotarBbox, bboxKey, roundBbox, type BBox } from "@/lib/core/bbox";
import { codigoOficial } from "@/lib/core/ambito";
import type { AmbitoRef } from "@/lib/core/ambitoPeticion";
import { PROFUNDIDAD_PAIS, esClaveEntidad, nivelDeProfundidad, profundidadDeNivel } from "@/lib/core/clave";
import { TOPE_UNIDADES, VECES_TOPE_POR_PADRES, ladoNivel } from "@/lib/core/resolucion";
import { ladoMaxBbox, rejillaBbox } from "@/lib/core/zoomNav";
import { formatearNumero, localeDelDocumento, t, type Locale } from "@/lib/i18n";
import { errorHttp, reintentarSiTransitorio } from "@/lib/query/errorHttp";
import { pedirConVersionGeo } from "@/lib/query/versionGeo";
import type { NivelUbicaciones, RespuestaUbicaciones, Ubicacion } from "@/lib/territorios/ubicaciones";
import type { Fila } from "@/lib/core/fila";
import type { GeoFeatureCollection } from "@/lib/types";
import type { QueryClient, QueryFunctionContext } from "@tanstack/react-query";
import { pedirJSON, type Cartografia } from "./red";

/** Una feature del camino general de `/api/geom` (`lib/territorios/geometria.ts`). */
interface FeatureGeneral {
  type: "Feature";
  id: number;
  properties: {
    clave: string;
    nombre: string;
    codigo: string | null;
    esquema: string | null;
    padre: string | null;
    nHijos: number;
    profundidad: number;
    /** El soberano de hoy (alfa-3) de un territorio dependiente, solo en ellos (`lib/territorios/soberania.ts`, fase 6, H11). */
    soberano?: string;
    /** `dependencia`, con `soberano`. */
    relacion?: string | null;
  };
  geometry: GeoFeatureCollection["features"][number]["geometry"];
}

/** La colección del camino general: con su cartografía, su nivel y su tolerancia. */
export interface ColeccionGeneral {
  type: "FeatureCollection";
  features: FeatureGeneral[];
  /** La tolerancia a la que el servidor la simplificó (`lib/core/resolucion.ts`). */
  tolerancia?: number | null;
}

/**
 * El token con el que se pide un ámbito: su clave si ya lo es (`id:N`: un país, desde C3, o una
 * unidad de un nivel servido) o `nivel:codigo` (lo que nombre un enlace escrito a mano o anterior a
 * C3, `pais:FRA`), que el servidor resuelve con `indicadores.nivel_esquema`.
 */
export function tokenDeAmbito(ref: AmbitoRef): string {
  const codigo = codigoOficial(ref.codigo).trim();
  return esClaveEntidad(codigo) ? codigo : `${ref.nivel}:${codigo}`;
}

/** `&cartografia=<id>`; vacío con la de defecto (la del ámbito: `geo.cartografia_de`). */
export function qsCartografiaGeneral(c: Cartografia): string {
  return c.fuente ? `&cartografia=${encodeURIComponent(c.fuente)}` : "";
}

/** La URL de las unidades de `nivel` (una profundidad) bajo `ref`, por el camino general. */
export function urlGeomNivel(nivel: string, ref: AmbitoRef, c: Cartografia): string {
  return `/api/geom?ambito=${encodeURIComponent(tokenDeAmbito(ref))}&nivel=${encodeURIComponent(nivel)}${qsCartografiaGeneral(c)}`;
}

/**
 * Una feature como la lee el cliente: `clave` = la clave (`id:N`), `n_hijos`, la profundidad
 * declarada (de la que salen su nivel y el grosor de su frontera), la entidad (`entidad_id`, la del
 * explorador), su padre por su clave y su `codigo`/`esquema` (el ISO-3 de un país, para mostrarlo y
 * para su color de atlas). Y, en un territorio dependiente, su `soberano` y su `relacion` (fase 6, H11):
 * con ellos el mapa político lo pinta como dependencia (`territorioDe`); sin ellos, Groenlandia salía
 * por grafo. Pura.
 */
function adaptarFeature(f: FeatureGeneral): GeoFeatureCollection["features"][number] {
  const p = f.properties;
  return {
    type: "Feature",
    id: p.clave,
    geometry: f.geometry,
    properties: {
      clave: p.clave,
      nombre: p.nombre,
      padre: p.padre,
      profundidad: p.profundidad,
      n_hijos: p.nHijos,
      entidad_id: f.id,
      codigo: p.codigo,
      esquema: p.esquema,
      ...(p.soberano ? { soberano: p.soberano, relacion: p.relacion ?? null } : {}),
    },
  };
}

/**
 * La colección como la lee el cliente (`adaptarFeature`). Desde C3 el padre de cada unidad es el
 * que dice el servidor, también el de las hijas directas de un país: el país se nombra por su clave
 * como cualquier otra unidad. Conserva la `tolerancia` de la colección: con ella se piden los
 * contornos efectivos de sus unidades (`useContornoEfectivo`, C11b). Pura: depende solo de la
 * respuesta, así que la caché compartida guarda siempre la misma forma.
 */
export function adaptarColeccion(fc: ColeccionGeneral): GeoFeatureCollection {
  return {
    type: "FeatureCollection",
    ...(typeof fc.tolerancia === "number" ? { tolerancia: fc.tolerancia } : {}),
    features: fc.features.map(adaptarFeature),
  };
}

/**
 * Las unidades del mundo de una profundidad (sin ámbito: todas las de la cartografía) en una
 * cartografía y un año, por el camino general: `/api/geom?nivel=<p>[&cartografia=…][&asOf=…]
 * [&lang=en]`. Los países (la profundidad del país, C3: `consultaGeomPaises`) y las subregiones M49
 * (la de encima, C4), cada unidad con su clave (`id:N`). Una cartografía con fecha (OHM y las
 * interpretaciones) la sirven las funciones históricas con sus propiedades de siempre: las de OHM ya
 * nombran cada entidad por su clave (`clave`) y no se tocan; las de una interpretación se
 * nombran por su código en la fuente.
 *
 * El nombre llega en el idioma de la página (`lang`): el servidor nombra un país por su código y
 * una zona del mundo por su nombre (`nombreDeUbicacion`), así que cada idioma es otra entrada de
 * caché y el cliente no traduce nada.
 */
export function consultaGeomMundo(profundidad: number, c: Cartografia, locale: Locale = "es") {
  const nivel = nivelDeProfundidad(profundidad);
  const url =
    `/api/geom?nivel=${nivel}${qsCartografiaGeneral(c)}${asOfQS(c.fuente, c.asOf)}` +
    (locale !== "es" ? `&lang=${locale}` : "");
  return {
    queryKey: [...claveGeom(["geom", nivel, null], c.fuente, c.asOf), ...(locale !== "es" ? [locale] : [])],
    queryFn: async (): Promise<GeoFeatureCollection> => {
      const r = await pedirConVersionGeo(url);
      if (!r.ok) throw errorHttp(r.status, url);
      const fc = (await r.json()) as { features: Array<FeatureGeneral | GeoFeatureCollection["features"][number]> };
      return {
        ...(fc as object),
        type: "FeatureCollection",
        // La forma general (con `nHijos`) se adapta; las de una cartografía con fecha ya llegan como las
        // lee el cliente (las dos nombran su clave igual desde C14b: no se distinguen por ella).
        features: fc.features.map((f) => ("nHijos" in f.properties ? adaptarFeature(f as FeatureGeneral) : (f as GeoFeatureCollection["features"][number]))),
      } as GeoFeatureCollection;
    },
    staleTime: Infinity,
  };
}

/**
 * Los países del mundo (`consultaGeomMundo` a la profundidad del país, fase 3, C3), también España.
 * La comparten el nivel de los países del punto único, la capa de contexto del mapa, la segunda capa
 * histórica, el diálogo de reasignar y la ficha «Ámbito»: una sola descarga por cartografía, año e
 * idioma.
 */
export function consultaGeomPaises(c: Cartografia, locale: Locale = "es") {
  return consultaGeomMundo(PROFUNDIDAD_PAIS, c, locale);
}

/**
 * Un nivel que no se dibuja ni pidiéndolo por padres: demasiadas unidades. Su mensaje es el aviso
 * (del diccionario, en el idioma de la página, como `errorHttp`) y la vista lo enseña como aviso;
 * no se reintenta (`app/providers.tsx`).
 */
export class NivelDemasiadoGrandeError extends Error {
  constructor(
    /** Las unidades del nivel bajo el ámbito, como las cuenta el servidor. */
    readonly n: number,
    /** El tope de una petición, el del servidor. */
    readonly tope: number,
  ) {
    const locale = localeDelDocumento();
    super(t("mapa.lienzo.demasiadasUnidades", { n: formatearNumero(n, undefined, locale) }, locale));
    this.name = "NivelDemasiadoGrandeError";
  }
}

/** Lo que dice el 400 del servidor cuando el nivel tiene más unidades que su tope. */
export interface Demasiadas {
  n: number;
  tope: number;
}

/** La colección de `url` o, si el nivel pasa del tope, cuántas unidades son y cuál es el tope. */
async function pedirColeccion(url: string): Promise<ColeccionGeneral | Demasiadas> {
  const r = await pedirConVersionGeo(url);
  if (r.ok) return r.json();
  if (r.status === 400) {
    const cuerpo = (await r.json().catch(() => null)) as { error?: unknown; n?: unknown; tope?: unknown } | null;
    if (cuerpo?.error === "demasiadas_unidades" && typeof cuerpo.n === "number" && typeof cuerpo.tope === "number") {
      return { n: cuerpo.n, tope: cuerpo.tope };
    }
  }
  throw errorHttp(r.status, url);
}

/** Cuántas peticiones por padres van a la vez. */
const A_LA_VEZ = 4;

/** `f` sobre cada elemento, como mucho `aLaVez` a la vez, en orden. */
export async function enTandas<T, R>(xs: readonly T[], f: (x: T) => Promise<R>, aLaVez = A_LA_VEZ): Promise<R[]> {
  const salida: R[] = new Array(xs.length);
  let siguiente = 0;
  const obrero = async () => {
    while (siguiente < xs.length) {
      const i = siguiente++;
      salida[i] = await f(xs[i]);
    }
  };
  await Promise.all(Array.from({ length: Math.min(aLaVez, xs.length) }, obrero));
  return salida;
}

/**
 * Las unidades de `nivel` bajo `ref`, por padres: las del primer nivel bajo `ref` (de
 * `/api/ubicaciones`) y, por cada una, su consulta de siempre (`consultaGeomNivel`, que se parte a
 * su vez si aún no cabe). Las features son las de cada padre (las mismas, en su caché).
 */
async function porPadres(nivel: string, ref: AmbitoRef, c: Cartografia, client: QueryClient, d: Demasiadas): Promise<GeoFeatureCollection> {
  const profundidad = profundidadDeNivel(nivel);
  if (profundidad === null || d.n > d.tope * VECES_TOPE_POR_PADRES) throw new NivelDemasiadoGrandeError(d.n, d.tope);
  const ubicaciones = await client.fetchQuery(consultaUbicaciones(tokenDeAmbito(ref), c.fuente, localeDelDocumento()));
  const padres = ubicaciones.ubicaciones.filter((u) => u.profundidad < profundidad);
  // El nivel es ya el primero bajo el ámbito (o no hay por dónde partirlo): no hay padres.
  if (padres.length === 0) throw new NivelDemasiadoGrandeError(d.n, d.tope);
  const partes = await enTandas(padres, (u) =>
    client.fetchQuery(consultaGeomNivel(nivel, { nivel: String(u.profundidad), codigo: u.clave }, c)),
  );
  const features = partes.flatMap((p) => p.features);
  // Las que no cuelgan de ningún padre (fase 3, C11b): si los padres no las traen todas, las sueltas
  // (`&fuera=`, una petición más). Las 177 comunas de Francia que cuelgan del país sin región.
  // Si ni ellas caben (el 400 `demasiadas_unidades` de la ruta), se dibuja lo de los padres sin ellas.
  if (features.length < d.n) {
    const profundidadPadres = Math.min(...padres.map((u) => u.profundidad));
    const sueltas = await client.fetchQuery(consultaGeomSueltas(nivel, ref, c, profundidadPadres)).catch((e: unknown) => {
      if ((e as { status?: unknown } | null)?.status === 400) return null;
      throw e;
    });
    if (sueltas) features.push(...sueltas.features);
  }
  return { type: "FeatureCollection", features };
}

/**
 * Las unidades de `nivel` bajo `ref` que no cuelgan de ninguna unidad de la profundidad `fuera` (las que
 * un reparto por esos padres no alcanza): `/api/geom?…&fuera=<p>` (fase 3, C11b).
 */
export function consultaGeomSueltas(nivel: string, ref: AmbitoRef, c: Cartografia, fuera: number) {
  const url = `${urlGeomNivel(nivel, ref, c)}&fuera=${fuera}`;
  return {
    queryKey: [...claveGeom(["geom", nivel, ref.codigo], c.fuente, c.asOf), "fuera", fuera],
    queryFn: async (): Promise<GeoFeatureCollection> => adaptarColeccion(await pedirJSON<ColeccionGeneral>(url)),
    staleTime: Infinity,
  };
}

/**
 * Lo que ya se sabe, sin preguntar al servidor, de si un nivel pasa del tope bajo un ámbito: el
 * `nUnidades` del nivel (`esDelNivel`) en las `/api/ubicaciones` del ámbito, si ya están en la caché
 * (la jerarquía pide las de la raíz antes de que haya niveles que cargar; el cargador, las de la unidad
 * en la que se entra). No se piden ni se esperan: lo que no ha llegado no retrasa la petición. Si pasa
 * del tope, el `{n, tope}` que contestaría el 400 de `/api/geom` o `/api/results`, y quien pide reparte
 * por padres sin ese viaje de ida y vuelta (fase 3, C8, ronda 1). Si cabe, o no se sabe, `null`: se
 * pide entero y decide el servidor.
 */
export function demasiadasSabidas(
  client: QueryClient,
  ref: AmbitoRef,
  fuente: string | null,
  esDelNivel: (n: NivelUbicaciones) => boolean,
): Demasiadas | null {
  const q = consultaUbicaciones(tokenDeAmbito(ref), fuente, localeDelDocumento());
  const n = client.getQueryData<RespuestaUbicaciones>(q.queryKey)?.niveles.find(esDelNivel)?.nUnidades;
  return n !== undefined && n > TOPE_UNIDADES ? { n, tope: TOPE_UNIDADES } : null;
}

/**
 * La consulta de las unidades de `nivel` bajo `ref` (clave de caché y petición compartidas). Si son
 * más que el tope del servidor (lo sabe ya, `demasiadasSabidas`, o lo dice su 400), por padres
 * (`porPadres`, ver la cabecera).
 */
export function consultaGeomNivel(nivel: string, ref: AmbitoRef, c: Cartografia) {
  return {
    queryKey: claveGeom(["geom", nivel, ref.codigo], c.fuente, c.asOf),
    queryFn: async ({ client }: { client: QueryClient }): Promise<GeoFeatureCollection> => {
      const sabidas = demasiadasSabidas(client, ref, c.fuente, (n) => n.clave === nivel);
      if (sabidas) return porPadres(nivel, ref, c, client, sabidas);
      const r = await pedirColeccion(urlGeomNivel(nivel, ref, c));
      return "features" in r ? adaptarColeccion(r) : porPadres(nivel, ref, c, client, r);
    },
    staleTime: Infinity,
  };
}

/**
 * Las unidades de un nivel (una profundidad) bajo `ref` cuyo contorno toca un bbox, por el camino
 * general (`/api/geom?ambito=<token>&nivel=<p>&bbox=o,s,e,n`): la capa del zoom más hondo, las
 * secciones de la pantalla (fase 3, C8; antes, la ruta de siempre por su nombre). Cada bbox redondeado
 * es su entrada de caché. Sin bbox no se pide (`enabled` lo decide quien llama).
 */
export function consultaGeomEnBbox(profundidad: number, ref: AmbitoRef, c: Cartografia, bbox: BBox | null) {
  const nivel = nivelDeProfundidad(profundidad);
  const caja = bbox ? bboxKey(bbox) : "";
  const url = `${urlGeomNivel(nivel, ref, c)}&bbox=${caja}`;
  return {
    queryKey: [...claveGeom(["geom", nivel, ref.codigo], c.fuente, c.asOf), "bbox", caja],
    // Sin el `signal` de React Query a propósito (fase 7, R15 retirado): esta consulta la comparte por
    // `fetchQuery` la base de un dominio, y consumirlo la cancelaría al irse el mapa aunque la esperase.
    queryFn: async (): Promise<GeoFeatureCollection> => adaptarColeccion(await pedirJSON<ColeccionGeneral>(url)),
    staleTime: Infinity,
    // Cada pantalla es su entrada de caché: sin tope, la memoria crecía con cada paneo (63 → 205 MiB,
    // fase 7, R17). La que ya no se mira se suelta a los `GC_PANTALLA_MS`.
    gcTime: GC_PANTALLA_MS,
  };
}

/**
 * Lo que dura en la caché la geometría de una pantalla que ya no se mira (`consultaGeomEnBbox`): lo
 * bastante para volver atrás en un paneo sin pedirla otra vez, y no tanto como para acumular todas.
 */
export const GC_PANTALLA_MS = 30_000;

/**
 * El bbox con el que se pide un nivel que no cabe ni por padres (más de `VECES_TOPE_POR_PADRES` veces el
 * tope: las aldeas de la India, nivel 5, 649.707) en el encuadre `bounds`: recortado a lo que el
 * servidor sirve de una vez (`ladoMaxBbox` del lado del nivel) y redondeado a su rejilla, como la capa
 * del zoom más hondo (`bboxDeLaBanda`, C11). `null` sin lado (sin área o sin recuento). Pura.
 */
export function bboxDelNivelEnEncuadre(bounds: BBox, areaKm2: number | null | undefined, nUnidades: number | null | undefined): BBox | null {
  const lado = ladoNivel(areaKm2, nUnidades);
  return lado === null ? null : roundBbox(acotarBbox(bounds, ladoMaxBbox(lado)), rejillaBbox(lado));
}

/**
 * Un nivel que no cabe ni por padres, por el bbox del encuadre (fase 3, C11b): la consulta de
 * `consultaGeomEnBbox` con `bboxDelNivelEnEncuadre`, en vez del aviso (`NivelDemasiadoGrandeError`).
 * Quien compone la vista la pide con el encuadre del mapa (el `viewportBbox` del store) cuando el nivel
 * de la vista da ese aviso; `null` si no hay encuadre o lado.
 */
export function consultaGeomNivelEnEncuadre(
  profundidad: number,
  ref: AmbitoRef,
  c: Cartografia,
  bounds: BBox | null,
  nivel: Pick<NivelUbicaciones, "areaKm2" | "nUnidades"> | null | undefined,
) {
  const bbox = bounds && nivel ? bboxDelNivelEnEncuadre(bounds, nivel.areaKm2, nivel.nUnidades) : null;
  return bbox ? consultaGeomEnBbox(profundidad, ref, c, bbox) : null;
}

/**
 * La URL de `/api/ubicaciones` de un ámbito (`null` = el mundo) en una cartografía; con `nivel` (una
 * profundidad), solo las unidades de ese nivel.
 */
export function urlUbicaciones(token: string | null, fuente: string | null, locale: Locale, nivel?: number): string {
  const p = new URLSearchParams();
  if (token) p.set("ambito", token);
  if (nivel !== undefined) p.set("nivel", nivelDeProfundidad(nivel));
  if (fuente) p.set("cartografia", fuente);
  if (locale !== "es") p.set("lang", locale);
  const q = p.toString();
  return `/api/ubicaciones${q ? `?${q}` : ""}`;
}

/**
 * La consulta de `/api/ubicaciones` de un ámbito: sus niveles servidos y su nombre. La comparten
 * la jerarquía (el país del drill o, sin él, el mundo) y el cargador (la unidad en la que se
 * está): con el país, una sola petición.
 */
export function consultaUbicaciones(token: string | null, fuente: string | null, locale: Locale) {
  return {
    queryKey: ["ubicaciones", token, fuente, locale] as const,
    queryFn: () => pedirJSON<RespuestaUbicaciones>(urlUbicaciones(token, fuente, locale)),
    staleTime: 60 * 60 * 1000,
  };
}

/**
 * Las unidades de un nivel (una profundidad) bajo un ámbito, sin geometría: su clave, su nombre, su
 * código y su padre (`/api/ubicaciones?ambito=<token>&nivel=<p>[&cartografia=]`, unos KB). Con ella se
 * listan y se nombran las de un nivel que no hace falta dibujar (las provincias de España fuera de
 * las vistas que las pintan, fase 3, C6a: `filasDeUbicaciones`). El nombre, el de su cartografía, como
 * el de su geometría (sin `lang`).
 */
export function consultaUbicacionesDeNivel(token: string, profundidad: number, fuente: string | null) {
  return {
    queryKey: ["ubicaciones", token, "nivel", profundidad, fuente] as const,
    queryFn: () => pedirJSON<RespuestaUbicaciones>(urlUbicaciones(token, fuente, "es", profundidad)),
    staleTime: 60 * 60 * 1000,
  };
}

/**
 * Las filas de identidad de unas ubicaciones (`/api/ubicaciones`), como las de su geometría
 * (`filaDeFeature`): su clave, su nombre y su código para mostrar, en el orden de su código (el de
 * siempre de un nivel de la escalera). Pura; vacía sin ubicaciones.
 */
export function filasDeUbicaciones(ubicaciones: readonly Ubicacion[] | null | undefined): Fila[] {
  if (!ubicaciones || ubicaciones.length === 0) return SIN_FILAS;
  return [...ubicaciones]
    .sort((a, b) => (a.codigo ?? "").localeCompare(b.codigo ?? "") || a.clave.localeCompare(b.clave))
    .map((u, i) => ({
      id: i,
      clave: u.clave,
      nombre: u.nombre,
      ...(u.codigo && u.esquema ? { codigoMostrar: { esquema: u.esquema, codigo: u.codigo } } : {}),
    }));
}
const SIN_FILAS: Fila[] = [];

/**
 * Las unidades del mundo de una profundidad en una cartografía, sin geometría: su clave, su nombre en
 * el idioma de la página y su padre (`/api/ubicaciones?nivel=<p>[&cartografia=][&lang=]`, unos KB).
 * Con ella se listan y se nombran las de un nivel por encima del país (las subregiones M49, fase 3,
 * C4) sin pedir su contorno: la ficha «Ámbito» y el diálogo de reasignar. Una cartografía con fecha
 * no tiene esqueleto: lista vacía.
 */
export function consultaUnidadesMundo(profundidad: number, fuente: string | null, locale: Locale) {
  return {
    queryKey: ["ubicaciones", "nivel", profundidad, fuente, locale] as const,
    queryFn: () => pedirJSON<RespuestaUbicaciones>(urlUbicaciones(null, fuente, locale, profundidad)),
    staleTime: 60 * 60 * 1000,
  };
}

/**
 * La profundidad, bajo la raíz, del último nivel cuyas unidades entran en la jerarquía con su padre
 * (las aristas): el primero llega con la raíz misma (`/api/ubicaciones?ambito=<raíz>`) y el segundo
 * aparte. Los de más abajo los cuelga cada unidad cargada con su `padre` servido (fase 3, C7 y C8).
 */
export const NIVELES_CON_ARISTAS = 2;

/**
 * LA CONSULTA DE LA JERARQUÍA (fase 3, C9c): UNA petición, `/api/ubicaciones?nivel=<país>&campos=padre
 * &propios=<NIVELES_CON_ARISTAS>`: el mundo en la cartografía de defecto con sus niveles y sus países
 * (solo su clave y su padre: la lista sin nombres pesa un tercio), y los ámbitos con cartografía
 * propia con lo que servirían sus dos primeros niveles (`AmbitoPropio.respuestas`: la raíz con sus
 * niveles y las unidades del primero, y las del segundo). Esas respuestas se guardan en la caché con
 * la clave de sus consultas (`consultaUbicaciones`, `consultaUbicacionesDeNivel`, las que leen la
 * jerarquía, la base de las provincias, el cargador y el enlace) ANTES de entregar el mundo: quien
 * las pida al saber la raíz ya las tiene, y nadie las pide. Sin esto la raíz esperaba al mundo y la
 * jerarquía a la raíz (una petición encadenada a otra: la portada pintaba más tarde que con
 * `/api/hierarchy`). Si el servidor no las trae, se piden como siempre.
 */
export function consultaJerarquiaMundo(locale: Locale) {
  return {
    queryKey: ["ubicaciones", "jerarquia", locale] as const,
    queryFn: async ({ client }: QueryFunctionContext) => {
      const url = `${urlUbicaciones(null, null, locale, PROFUNDIDAD_PAIS)}&campos=padre&propios=${NIVELES_CON_ARISTAS}`;
      const r = await pedirJSON<RespuestaUbicaciones>(url);
      for (const a of r.ambitosPropios ?? []) {
        if (!a.respuestas) continue;
        client.setQueryData(consultaUbicaciones(a.clave, null, locale).queryKey, a.respuestas.ambito);
        for (const [p, resp] of Object.entries(a.respuestas.porNivel)) {
          client.setQueryData(consultaUbicacionesDeNivel(a.clave, Number(p), null).queryKey, resp);
        }
      }
      return r;
    },
    // Un 503 pasajero (la BD ocupada) no es «no hay niveles»: se reintenta (`reintentarSiTransitorio`).
    retry: reintentarSiTransitorio,
    staleTime: 60 * 60 * 1000,
  };
}
