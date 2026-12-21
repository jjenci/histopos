/**
 * LA BASE ELECTORAL por su clave (generalización, fase 3, C6a): los resultados de una elección en el
 * nivel de sus circunscripciones (las provincias) y la baseline del simulador, re-clavados en la
 * frontera con la red a la clave de cada unidad (`id:N`), la misma con la que el mapa, las aristas
 * de la jerarquía y el escenario nombran la provincia desde C6a. Se piden con `entidad=1` (la
 * entidad canónica de cada fila, fase 3, S6) y el código de siempre queda para enseñarlo
 * (`codigoMostrar`, `porSuClave`).
 *
 * Es el adaptador de la base provincial (como `./padres.ts` lo es de lo que se compone de ella): el
 * motor (reparto, ediciones, swing) no sabe de claves ni de códigos, casa la circunscripción con su
 * fila por `clave`, y con las dos re-claveadas igual sigue casando. C6b mueve la base al
 * resolvedor del módulo. Sin nombres de nivel: el de las filas lo dice quien pide.
 *
 * Una sola consulta por (nivel, elección) con su clave de caché de siempre: el punto único
 * (`useTerritoryData`) y las referencias a otra elección (`useCrossEleccionData`) comparten la
 * descarga y la forma.
 */
import type { QueryClient } from "@tanstack/react-query";
import { ambitoKey, type AmbitoRef } from "@/lib/core/ambitoPeticion";
import { bboxKey, type BBox } from "@/lib/core/bbox";
import { VECES_TOPE_POR_PADRES } from "@/lib/core/resolucion";
import { localeDelDocumento } from "@/lib/i18n";
import {
  NivelDemasiadoGrandeError,
  consultaGeomEnBbox,
  consultaGeomNivel,
  consultaUbicaciones,
  consultaUbicacionesDeNivel,
  demasiadasSabidas,
  enTandas,
  tokenDeAmbito,
} from "@/lib/query/territorio/nivelServido";
import type { RespuestaDatos } from "@/lib/core/datos";
import { leerClave, nivelDeProfundidad } from "@/lib/core/clave";
import type { UbicacionFila } from "@/lib/core/fila";
import { codigoServido } from "@/lib/core/identidadUbicacion";
import type { Ubicacion } from "@/lib/territorios/ubicaciones";
import { anotarUnidadesDeLaBase } from "./baseConocida";
import { capacidadesEleccion } from "./capacidades";
import { identidadesDeLaRespuesta, urlDelResultado, filasDeCeldas } from "./celdas";
import { CONSULTA_ELECCIONES } from "./tiempo";
import { errorHttp } from "@/lib/query/errorHttp";
import type { ResultadosResponse } from "./tipos";

/** Lo que dice el 400 de `/api/datos` cuando el nivel tiene bajo el ámbito más unidades que su tope. */
interface Demasiadas {
  n: number;
  tope: number;
}

/** Cuántas peticiones de filas por padres van a la vez: son las más pesadas de la web (fase 3, C8). */
const A_LA_VEZ = 2;

/**
 * Los resultados de `eleccionId` en `nivel` (sin ámbito: todas las unidades del nivel; con él, las de
 * dentro: los municipios de una provincia, fase 3, C7; con `bbox`, las que lo tocan: las secciones de
 * la pantalla, C8), cada fila por su clave. La comparten la base (las provincias, sin ámbito) y todo lo
 * que pide los municipios o las secciones de un ámbito (el punto único, sus despliegues, las piezas
 * movidas, los miembros sueltos, el desglose y la otra elección): la misma clave de caché y la misma
 * forma.
 *
 * Desde la fase 5 (P6a2) se piden a `/api/datos` (`porCeldas`): una petición con todas las medidas del
 * resultado y las filas rehechas con la forma de siempre sobre la identidad que ya tiene el cliente;
 * con `bbox`, también (P6a4: `/api/datos` acota por el encuadre con la regla de la geometría, y la
 * identidad es la de la geometría del mismo encuadre). Si la lista de elecciones o las ubicaciones de
 * la raíz aún no están en la caché, se esperan (P6a4). Lo que no se sabe preguntar (ver `porCeldas`) es
 * un error de la consulta: la ruta vieja (`/api/results`) se borró en P11.
 *
 * Si son más que el tope del servidor (fase 3, C8: las secciones de toda España), se piden por padres,
 * como la geometría (`consultaGeomNivel`): las de cada unidad bajo el ámbito (o bajo `raiz`, sin
 * ámbito), cada una con su clave de caché; las que aún no quepan se parten igual. Que no caben lo dice
 * el 400 del servidor o, sin preguntar, el `nUnidades` del nivel en las `/api/ubicaciones` del ámbito ya
 * pedidas (`demasiadasSabidas`, ronda 1). Más de `VECES_TOPE_POR_PADRES` veces el tope, o con bbox, es
 * el aviso de siempre (`NivelDemasiadoGrandeError`).
 */
export function consultaResultadosPorClave(
  eleccionId: string,
  nivel: string,
  ambito: AmbitoRef | null = null,
  bbox: BBox | null = null,
  raiz: AmbitoRef | null = null,
) {
  const caja = bbox ? bboxKey(bbox) : null;
  const pregunta: Pregunta = { eleccionId, nivel, ambito, bbox, caja, raiz };
  return {
    queryKey: [
      ...(ambito ? ["results", nivel, eleccionId, ambitoKey(ambito)] : ["results", nivel, eleccionId]),
      ...(caja ? ["bbox", caja] : []),
    ],
    queryFn: async (ctx?: { client?: QueryClient }): Promise<ResultadosResponse> => {
      const client = ctx?.client;
      const r = client ? await porCeldas(pregunta, client) : null;
      if (!r) throw new Error(`sin lo necesario para pedir el resultado de ${eleccionId} (${nivel})`);
      return r;
    },
    staleTime: Infinity,
  };
}

/** Lo que pide `consultaResultadosPorClave`. */
interface Pregunta {
  eleccionId: string;
  nivel: string;
  ambito: AmbitoRef | null;
  bbox: BBox | null;
  /** `bbox` como clave (`bboxKey`), o `null`. */
  caja: string | null;
  raiz: AmbitoRef | null;
}

/** Las de una pregunta que no caben de una vez, por las unidades bajo `desde` (cada una, su consulta). */
async function porPadres(q: Pregunta, client: QueryClient, desde: AmbitoRef, d: Demasiadas): Promise<ResultadosResponse> {
  if (d.n > d.tope * VECES_TOPE_POR_PADRES) throw new NivelDemasiadoGrandeError(d.n, d.tope);
  const { ubicaciones } = await client.fetchQuery(consultaUbicaciones(tokenDeAmbito(desde), null, localeDelDocumento()));
  if (ubicaciones.length === 0) throw new NivelDemasiadoGrandeError(d.n, d.tope);
  const partes = await enTandas(
    ubicaciones,
    (u) => client.fetchQuery(consultaResultadosPorClave(q.eleccionId, q.nivel, { nivel: String(u.profundidad), codigo: u.clave })),
    A_LA_VEZ,
  );
  // Varias respuestas ya no son «los municipios de UNA provincia».
  return { ...partes[0]!, provincia_codigo: undefined, items: partes.flatMap((p) => p.items) };
}

// ─── Por `/api/datos` (fase 5, P6a2) ───────────────────────────────────────────

/** La cartografía de la rama de la raíz: la de defecto (la de `CARTOGRAFIA_DE_LA_RAIZ`). */
const CARTOGRAFIA_RAIZ = Object.freeze({ fuente: null, asOf: null });

/** Lo que dice el 400 de `/api/datos` cuando la respuesta pasaría del tope de celdas. */
async function pedirCeldas(url: string): Promise<RespuestaDatos | Demasiadas> {
  const r = await fetch(url);
  if (r.ok) return r.json();
  if (r.status === 400) {
    const cuerpo = (await r.json().catch(() => null)) as { error?: unknown; maximo?: unknown; estimadas?: unknown; tope?: unknown } | null;
    if (cuerpo?.error === "demasiadas_celdas" && typeof cuerpo.maximo === "number" && typeof cuerpo.estimadas === "number") {
      return { n: cuerpo.estimadas, tope: cuerpo.maximo };
    }
    // Un encuadre con más unidades que el tope (`bbox`): las mismas que no pintaría su geometría.
    if (cuerpo?.error === "demasiadas_unidades" && typeof cuerpo.tope === "number") return { n: cuerpo.tope + 1, tope: cuerpo.tope };
  }
  throw errorHttp(r.status, url);
}

/** Lo que hace falta de una ubicación para su fila: su clave (`id:N`), su nombre y su código. */
type Identidad = Pick<Ubicacion, "clave" | "nombre" | "codigo" | "esquema">;

/** La identidad de una unidad de la geometría (sus propiedades). */
function identidadDeFeature(pr: { clave: string; nombre: string; codigo?: unknown; esquema?: unknown }): Identidad {
  return {
    clave: pr.clave,
    nombre: pr.nombre,
    codigo: typeof pr.codigo === "string" ? pr.codigo : null,
    esquema: typeof pr.esquema === "string" ? pr.esquema : null,
  };
}

/** `Promise` de `x` o `null` si falla. */
const oNulo = <T,>(p: Promise<T>): Promise<T | null> => p.catch(() => null);

/**
 * La identidad de las unidades de la profundidad `p` bajo `desde`, la que el cliente ya tiene: la de su
 * geometría si el mapa la ha pedido (la misma consulta que el cargador: ni una petición más), y si no la
 * de `/api/ubicaciones` del nivel (unos KB; las provincias de la raíz llegan con la jerarquía). Mismos
 * nombres y códigos en las dos (lo comprueba el diferencial de P6a2). `null` si no se sabe.
 */
async function identidadesDe(client: QueryClient, desde: AmbitoRef, p: number): Promise<readonly Identidad[] | null> {
  const geom = consultaGeomNivel(nivelDeProfundidad(p), desde, CARTOGRAFIA_RAIZ);
  const estado = client.getQueryState(geom.queryKey);
  if (estado && (estado.status === "success" || estado.fetchStatus === "fetching")) {
    const fc = await oNulo(client.fetchQuery(geom));
    if (fc) {
      return fc.features.map((f) => identidadDeFeature(f.properties));
    }
  }
  const u = await oNulo(client.ensureQueryData(consultaUbicacionesDeNivel(tokenDeAmbito(desde), p, null)));
  return u?.ubicaciones ?? null;
}

/** Las filas de identidad (como las de `porSuClave` de hoy), en el orden de su código. Pura. */
function filasDeIdentidad(us: readonly Identidad[], esquemaNivel: string | null): UbicacionFila[] {
  const out: UbicacionFila[] = [];
  for (const u of us) {
    const c = leerClave(u.clave);
    const entidad = c && "id" in c ? c.id : null;
    if (entidad === null) continue;
    const mostrar = codigoServido(u.codigo, u.esquema ?? esquemaNivel);
    out.push({ id: entidad, entidad_id: entidad, clave: u.clave, nombre: u.nombre, ...(mostrar ? { codigoMostrar: mostrar } : {}) });
  }
  const cod = (f: UbicacionFila) => f.codigoMostrar?.codigo ?? "";
  return out.sort((a, b) => (cod(a) < cod(b) ? -1 : cod(a) > cod(b) ? 1 : a.clave < b.clave ? -1 : a.clave > b.clave ? 1 : 0));
}

/**
 * Lo que hace falta para preguntar a `/api/datos`: la elección (de la lista de elecciones) y las
 * ubicaciones de su raíz (su cartografía y sus niveles). Las piden siempre la app (el selector de
 * elección, la cinta y la jerarquía); si aún no están en la caché, se esperan (las mismas consultas: ni
 * una petición más). `null` si fallan.
 */
export async function loQueHaceFalta(client: QueryClient, eleccionId: string) {
  const elecciones = await oNulo(client.ensureQueryData(CONSULTA_ELECCIONES));
  // Lo que no tiene la forma de una lista (una respuesta que no es la de la ruta) es como no tenerla.
  const eleccion = (Array.isArray(elecciones) ? elecciones : []).find((e) => e.id === eleccionId) ?? null;
  if (!eleccion?.pais_clave) return null;
  const ub = await oNulo(client.ensureQueryData(consultaUbicaciones(eleccion.pais_clave, null, localeDelDocumento())));
  return ub?.cartografia && Array.isArray(ub.niveles) ? { eleccion, raiz: eleccion.pais_clave, ub } : null;
}

/**
 * Por `/api/datos`: el resultado entero en una petición (`urlDelResultado`) y la identidad de las
 * unidades (`identidadesDe`; con `bbox`, la de la geometría del encuadre) a la vez, y las filas de
 * siempre con `filasDeCeldas`. `null` = no se sabe preguntar (ver `consultaResultadosPorClave`): sin la
 * elección o la raíz (si fallan), o sin el nivel en la raíz. Desde P11 también la elección que no se
 * simula (Senado, europeas, municipales y las que su regla no reproduce; ninguna cargada en el PC) va por
 * aquí: su fila (la magnitud, la marca del voto limitado) solo está comprobada con datos sintéticos.
 */
async function porCeldas(q: Pregunta, client: QueryClient): Promise<ResultadosResponse | null> {
  const hace = await loQueHaceFalta(client, q.eleccionId);
  if (!hace) return null;
  const { eleccion, ub } = hace;
  const capacidades = capacidadesEleccion(eleccion);
  const raizEleccion: AmbitoRef = { nivel: "", codigo: hace.raiz };
  const n = ub.niveles.find((x) => x.nivelDato === q.nivel);
  const p = n ? Number(n.clave) : NaN;
  if (!n || !Number.isInteger(p)) return null;
  if (q.bbox) return porEncuadre(q, q.bbox, client, raizEleccion, p, n.esquema ?? null, { eleccion, cartografia: ub.cartografia.id, votosNoAditivos: !capacidades.votosAditivos });
  const desde = q.ambito ?? q.raiz ?? raizEleccion;
  const sabidas = demasiadasSabidas(client, desde, null, (x) => x.nivelDato === q.nivel);
  if (sabidas) return porPadres(q, client, desde, sabidas);
  const url = urlDelResultado({ ...ejesDe(eleccion), nivel: q.nivel, ambito: tokenDeAmbito(desde), cartografia: ub.cartografia.id });
  const [r, identidades] = await Promise.all([pedirCeldas(url), identidadesDe(client, desde, p)]);
  if (!("filas" in r)) return porPadres(q, client, desde, r);
  if (!identidades) return null;
  const items = filasDeCeldas(r, filasDeIdentidad(identidades, n.esquema ?? null), { votosNoAditivos: !capacidades.votosAditivos });
  anotarUnidadesDeLaBase(items);
  return { eleccion, nivel: q.nivel as ResultadosResponse["nivel"], items: items as ResultadosResponse["items"] };
}

/** Lo de la elección con que se pide y se rehace su resultado. */
interface DeLaEleccion {
  eleccion: ResultadosResponse["eleccion"];
  cartografia: string;
  votosNoAditivos: boolean;
}

/** La jurisdicción y la fecha de la elección, como las pregunta `urlDelResultado`. */
const ejesDe = (e: ResultadosResponse["eleccion"]) => ({ jurisdiccion: e.jurisdiccion_id ?? undefined, fecha: e.fecha });

/**
 * Las de un ENCUADRE (las secciones de la pantalla, fase 5, P6a4): `/api/datos` con el mismo `bbox`
 * bajo la raíz (las mismas unidades que su geometría: la misma regla y los mismos topes) y la identidad,
 * la de la geometría del mismo encuadre (`consultaGeomEnBbox`: la consulta que ya pide el mapa para la
 * capa, ni una petición más). Un encuadre con demasiadas unidades es el aviso de siempre.
 */
async function porEncuadre(
  q: Pregunta,
  bbox: BBox,
  client: QueryClient,
  raiz: AmbitoRef,
  p: number,
  esquemaNivel: string | null,
  de: DeLaEleccion,
): Promise<ResultadosResponse | null> {
  const url = urlDelResultado({ ...ejesDe(de.eleccion), nivel: q.nivel, ambito: tokenDeAmbito(raiz), cartografia: de.cartografia, bbox });
  const [r, fc] = await Promise.all([pedirCeldas(url), oNulo(client.fetchQuery(consultaGeomEnBbox(p, raiz, CARTOGRAFIA_RAIZ, bbox)))]);
  if (!("filas" in r)) throw new NivelDemasiadoGrandeError(r.n, r.tope);
  if (!fc) return null;
  const identidades = fc.features.map((f) => identidadDeFeature(f.properties));
  const items = filasDeCeldas(r, filasDeIdentidad(identidades, esquemaNivel), { votosNoAditivos: de.votosNoAditivos });
  anotarUnidadesDeLaBase(items);
  return { eleccion: de.eleccion, nivel: q.nivel as ResultadosResponse["nivel"], items: items as ResultadosResponse["items"] };
}

// ─── Las mesas de una sección (fase 5, P6a4) ────────────────────────────────────

/**
 * Las MESAS (u otro nivel solo-dato) de una unidad, `nivel` bajo `de` (la sección seleccionada, por su
 * clave): lo que lista el Inspector (`MesasSeccion`). Con la clave de caché de siempre. Por `/api/datos`
 * (el resultado entero en una petición, con `nivel=<el de las mesas>` bajo la sección): la identidad de
 * cada mesa la da la misma respuesta (`identidadesDeLaRespuesta`: todas las de la sección, con cifras o
 * sin ellas, por su código), como las servía la ruta vieja. Una sección sin mesas (el 400 de un nivel
 * que no se sirve bajo ella) no tiene ninguna, como hoy. Sin lo necesario para preguntar, un error.
 */
export function consultaMesasDe(eleccionId: string, nivel: string, de: AmbitoRef) {
  return {
    queryKey: ["results", nivel, eleccionId, ambitoKey(de)],
    queryFn: async (ctx?: { client?: QueryClient }): Promise<ResultadosResponse> => {
      const client = ctx?.client;
      const r = client ? await mesasPorCeldas(eleccionId, nivel, de, client) : null;
      if (!r) throw new Error(`sin lo necesario para pedir las mesas de ${eleccionId}`);
      return r;
    },
    staleTime: Infinity,
  };
}

async function mesasPorCeldas(eleccionId: string, nivel: string, de: AmbitoRef, client: QueryClient): Promise<ResultadosResponse | null> {
  const hace = await loQueHaceFalta(client, eleccionId);
  if (!hace) return null;
  const capacidades = capacidadesEleccion(hace.eleccion);
  const url = urlDelResultado({ ...ejesDe(hace.eleccion), nivel, ambito: tokenDeAmbito(de), cartografia: hace.ub.cartografia.id });
  const resp = await fetch(url);
  // La sección sin mesas: el núcleo no sirve el nivel bajo ella (400); hoy, ninguna.
  if (resp.status === 400) return { eleccion: hace.eleccion, nivel: nivel as ResultadosResponse["nivel"], items: [] };
  if (!resp.ok) throw errorHttp(resp.status, url);
  const r = (await resp.json()) as RespuestaDatos;
  const items = filasDeCeldas(r, identidadesDeLaRespuesta(r, nivel), { votosNoAditivos: !capacidades.votosAditivos });
  return { eleccion: hace.eleccion, nivel: nivel as ResultadosResponse["nivel"], items: items as ResultadosResponse["items"] };
}
