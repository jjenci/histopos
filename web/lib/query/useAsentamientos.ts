"use client";

import { useState } from "react";
import { keepPreviousData, useQuery, useQueryClient, type QueryClient } from "@tanstack/react-query";
import { bboxKey, type BBox } from "@/lib/core/bbox";
import { anioDeAsOf, esAsOfValido } from "@/lib/core/asOf";
import { MAX_UBICACIONES, ubicacionDeFila, urlDatos, type RespuestaDatos } from "@/lib/core/datos";
import { claveDeEntidad } from "@/lib/core/clave";
import type { DondePedir } from "@/lib/core/respuestaIndicadores";
import { tiempoDeAnio } from "@/lib/core/tiempo";
import {
  bboxDePuntos,
  MARGEN_POBLACION_POSTERIOR,
  MEDIDA_POBLACION_PROPIA,
  NIVEL_DATO_PUNTOS,
  poblacionPunto,
  zoomDePuntos,
  type PoblacionPunto,
  type PuntosFC,
} from "@/lib/core/puntos";
import type { PropsPuntoServido } from "@/lib/queries";
import { useLocale } from "@/lib/i18n/navegacion";
import type { Locale } from "@/lib/i18n";
import { errorHttp } from "@/lib/query/errorHttp";
import { dondeDeLaVista } from "@/lib/query/datosVista";
import { consultaJerarquiaMundo } from "@/lib/query/territorio/nivelServido";
import { esperaIndicador, fetchJSON as pedirJSON, reintentarIndicador } from "@/lib/query/useIndicadorData";

async function fetchJSON<T>(url: string): Promise<T> {
  const r = await fetch(url);
  if (!r.ok) throw errorHttp(r.status, url);
  return r.json();
}

/** Lo que el mapa reporta tras cada movimiento: dónde mira y a qué zoom. */
export interface VistaPuntos {
  bounds: BBox;
  zoom: number;
}

/** Lo que sirve `/api/asentamientos`: los puntos sin la población de su serie (`PropsPuntoServido`). */
export type PuntosServidosFC = PuntosFC<PropsPuntoServido>;

/**
 * La clave de caché de una petición de asentamientos. Función y no literal por la
 * trampa de `claveGeom` (`lib/core/asOf.ts`): con `staleTime: Infinity`, una clave a la
 * que le falte el año serviría los asentamientos de otro año para siempre y sin error.
 * Aquí el año va SIEMPRE, sea cual sea la fuente de fronteras: un punto tiene fecha
 * propia, no la toma prestada de la cartografía. La cartografía pintada va cuando la hay
 * (`cartografia`, la de las fronteras elegidas; sin ella, la de defecto): de ella salen los
 * contenedores de cada punto (fase 6, H10).
 */
export function claveAsentamientos(
  vista: VistaPuntos,
  asOf: string | null | undefined,
  locale: Locale = "es",
  cartografia: string | null = null,
): (string | number | null)[] {
  return [
    "asentamientos",
    bboxKey(bboxDePuntos(vista.bounds, vista.zoom)),
    zoomDePuntos(vista.zoom),
    esAsOfValido(asOf) ? asOf : null,
    // El nombre de cada punto se elige en la consulta, por idioma.
    ...(locale === "en" ? ["en"] : []),
    ...(cartografia ? [`cartografia:${cartografia}`] : []),
  ];
}

/** La URL de la misma petición. */
export function urlAsentamientos(
  vista: VistaPuntos,
  asOf: string | null | undefined,
  locale: Locale = "es",
  cartografia: string | null = null,
): string {
  const qs = new URLSearchParams({
    bbox: bboxKey(bboxDePuntos(vista.bounds, vista.zoom)),
    zoom: String(zoomDePuntos(vista.zoom)),
  });
  if (esAsOfValido(asOf)) qs.set("asOf", asOf);
  if (locale === "en") qs.set("lang", "en");
  if (cartografia) qs.set("cartografia", cartografia);
  return `/api/asentamientos?${qs}`;
}

// ── La población de los puntos: un dato de `/api/datos` (fase 4, D13b) ──────

/** El año más antiguo que guarda la BD: el día del mapa se acota ahí (`fechaPostgres`). */
const ANIO_MAS_ANTIGUO = -4700;

/**
 * El año con el que se busca la población de los puntos: el del mapa (el de `asOf`, con los años antes
 * de Cristo acotados como los acota la consulta de los puntos, `fechaPostgres`) o, sin un `asOf` que
 * valga, el de hoy (`anioDeHoy`: la consulta de los puntos pregunta entonces por `current_date`). Pura.
 */
export function anioDeLosPuntos(asOf: string | null | undefined, anioDeHoy: number): number {
  if (!esAsOfValido(asOf)) return anioDeHoy;
  return Math.max(ANIO_MAS_ANTIGUO, anioDeAsOf(asOf)!);
}

/**
 * La petición de la población de los asentamientos en un año: la medida de la población propia de los
 * puntos, en el ámbito y la cartografía donde se pide su nivel (`dondeDeLaVista`: el mundo entero, que
 * no filtra), con `regla=vigente` y `margen` (cada asentamiento su último año hasta el del mapa y, si no
 * tiene ninguno, su primera cifra si llega como mucho `MARGEN_POBLACION_POSTERIOR` años después: la
 * convención de los puntos, IND-34; el margen lo pide solo esta petición). Sin `entidades`, la de TODOS (el nivel entero); con ellas, solo esas
 * (`u=`, como mucho `MAX_UBICACIONES`, sin el nivel).
 */
export function urlPoblacionPuntos(
  donde: Pick<DondePedir, "ambito" | "cartografia" | "nivel">,
  anio: number,
  entidades?: readonly number[],
): string {
  return urlDatos({
    medidas: [MEDIDA_POBLACION_PROPIA],
    ambito: donde.ambito,
    cartografia: donde.cartografia,
    ...(entidades ? { ubicaciones: entidades.map(claveDeEntidad) } : { nivel: donde.nivel }),
    eje: { tipo: "corte", tiempo: tiempoDeAnio(anio) },
    regla: "vigente",
    margen: MARGEN_POBLACION_POSTERIOR,
  });
}

/** Lo que se sabe de la población de cada asentamiento en un año: su cifra, o `null` si no tiene ninguna. */
export type PoblacionesConocidas = ReadonlyMap<number, PoblacionServida | null>;

/** Cómo se pide la población que falta (ver `planPoblacion`). */
export type PlanPoblacion =
  | { tipo: "nada" }
  | { tipo: "entidades"; entidades: number[] }
  | { tipo: "todas" };

/**
 * Qué población hay que pedir para los puntos de un encuadre: NADA si ningún punto tiene serie, si la de
 * todos los asentamientos de ese año ya está en la caché o si ya se sabe la de todos los que la tienen
 * (de una petición anterior de ese año); la de esas ENTIDADES (`u=`) si las que faltan caben en una
 * petición (`MAX_UBICACIONES`); y si no, la de TODAS las de ese año (una petición por año, que vale para
 * cualquier encuadre). Las entidades, ordenadas: la misma petición para el mismo conjunto. Pura.
 */
export function planPoblacion(
  conSerie: readonly number[],
  conocidas: PoblacionesConocidas | undefined,
  todasEnCache: boolean,
): PlanPoblacion {
  if (todasEnCache) return { tipo: "nada" };
  const faltan = [...new Set(conSerie)].filter((e) => !conocidas?.has(e)).sort((a, b) => a - b);
  if (faltan.length === 0) return { tipo: "nada" };
  return faltan.length <= MAX_UBICACIONES ? { tipo: "entidades", entidades: faltan } : { tipo: "todas" };
}

/** La cifra de un asentamiento en `/api/datos`: su valor y el año de su periodo. */
export interface PoblacionServida {
  valor: number;
  anio: number;
}

const POBLACIONES = new WeakMap<RespuestaDatos, ReadonlyMap<number, PoblacionServida>>();

/** Las cifras de una respuesta de `/api/datos`, por entidad (la primera fila de cada una). Pura y con memoria. */
export function poblacionesDe(r: RespuestaDatos): ReadonlyMap<number, PoblacionServida> {
  const hecho = POBLACIONES.get(r);
  if (hecho) return hecho;
  const out = new Map<number, PoblacionServida>();
  const { filas } = r;
  for (let i = 0; i < filas.v.length; i++) {
    const u = r.ubicaciones[ubicacionDeFila(filas, i)];
    const p = r.periodos[filas.p[i]!];
    const v = filas.v[i];
    if (!u || !p || typeof v !== "number" || out.has(u.entidad)) continue;
    out.set(u.entidad, { valor: v, anio: p.anio });
  }
  POBLACIONES.set(r, out);
  return out;
}

/**
 * La población de un punto (la regla de hoy, la que daba la consulta de los puntos hasta D13b): la de
 * su serie servida por `/api/datos` con su año; si tiene serie y `/api/datos` no trae nada (su primera
 * cifra llega más tarde que el margen), ninguna; sin serie, la única cifra de su fuente con su año si
 * lo sabe. `servida` ausente = sin fila para él. Pura.
 */
export function poblacionDePunto(
  p: Pick<PropsPuntoServido, "con_serie" | "poblacion_ref" | "poblacion_ref_anyo">,
  servida: PoblacionServida | undefined,
): PoblacionPunto {
  if (servida) return poblacionPunto(servida.valor, servida.anio);
  if (p.con_serie) return poblacionPunto(null, null);
  return poblacionPunto(p.poblacion_ref, p.poblacion_ref_anyo);
}

/**
 * Los puntos del mapa: los de `/api/asentamientos` con la población casada por su ENTIDAD
 * (`poblacionDePunto`) y en la forma de siempre (`PropsPunto`: sin lo que solo servía para casarla).
 * `poblaciones = null`: no se pudo pedir la población (sin la respuesta del mundo): los que tienen serie
 * quedan sin población, nunca con la cifra de su fuente. Pura.
 */
export function puntosConPoblacion(
  fc: PuntosServidosFC,
  poblaciones: ReadonlyMap<number, PoblacionServida | null> | null,
): PuntosFC {
  return {
    ...fc,
    features: fc.features.map((f) => {
      const { entidad, poblacion_ref, poblacion_ref_anyo, con_serie, ...resto } = f.properties;
      return {
        ...f,
        properties: {
          ...resto,
          ...poblacionDePunto({ con_serie, poblacion_ref, poblacion_ref_anyo }, poblaciones?.get(entidad) ?? undefined),
        },
      };
    }),
  };
}

/**
 * Pide la población de los puntos. TODO lo que no es 2xx lanza (`ErrorHttp`), también un 400 o un 404:
 * un error no se guarda como «no hay dato» (los puntos con serie se quedarían sin cifra y sin reintento);
 * se reintenta como un 503 y, si sigue fallando, los puntos salen sin ella y se vuelve a intentar.
 */
function pedirPoblacion(url: string): Promise<RespuestaDatos> {
  return pedirJSON<RespuestaDatos>(url);
}

/** La consulta de una petición de población de los puntos (en la caché de `/api/datos`, por su URL). */
function consultaPoblacion(url: string) {
  return {
    queryKey: ["datos", url] as const,
    queryFn: () => pedirPoblacion(url),
    staleTime: Infinity,
    retry: reintentarIndicador,
    retryDelay: esperaIndicador,
  };
}

/** Dónde guarda la caché lo que se sabe de la población de los asentamientos en un año (por su petición «de todos»). */
const claveConocidas = (todas: string) => ["asentamientos", "conocidas", todas] as const;

/**
 * Cuánto se espera a la población antes de pintar los puntos sin ella. Si `/api/datos` tarda más (o
 * falla), los puntos salen ya, con su nombre, los que tienen serie sin población y los demás con la cifra
 * de su fuente; cuando llega, se completan.
 */
export const ESPERA_POBLACION_MS = 3000;

/** Lo que guarda la consulta de los puntos: los puntos y si llevan ya la población de su serie. */
interface PuntosConEstado {
  puntos: PuntosFC;
  /** `false`: la población no ha llegado (tarda o ha fallado): los que tienen serie van sin ella. */
  completo: boolean;
  /** El fallo de la población, si ha fallado. */
  errorPoblacion: Error | null;
}

/**
 * La población de los puntos con serie de un encuadre (`conSerie`) en un año: lo que ya se sabe de ese
 * año, más lo que falte, pedido según `planPoblacion` (nada, sus entidades o todas). Lo pedido por
 * entidades se apunta en la caché de ese año (también las que no tienen cifra): un paneo o un zoom con
 * los mismos puntos ya no pide nada.
 */
async function poblacionDe(
  queryClient: QueryClient,
  donde: DondePedir,
  anio: number,
  conSerie: readonly number[],
): Promise<PoblacionesConocidas> {
  const todas = urlPoblacionPuntos(donde, anio);
  const enCache = queryClient.getQueryData<RespuestaDatos>(["datos", todas]);
  if (enCache) return poblacionesDe(enCache);
  const conocidas = queryClient.getQueryData<PoblacionesConocidas>(claveConocidas(todas));
  const plan = planPoblacion(conSerie, conocidas, false);
  if (plan.tipo === "nada") return conocidas ?? new Map();
  if (plan.tipo === "todas") return poblacionesDe(await queryClient.fetchQuery(consultaPoblacion(todas)));
  const servidas = poblacionesDe(await queryClient.fetchQuery(consultaPoblacion(urlPoblacionPuntos(donde, anio, plan.entidades))));
  // Lo de otra petición de ese año que haya llegado mientras tanto, más lo de esta.
  const nuevas = new Map(queryClient.getQueryData<PoblacionesConocidas>(claveConocidas(todas)) ?? []);
  for (const e of plan.entidades) nuevas.set(e, servidas.get(e) ?? null);
  queryClient.setQueryData(claveConocidas(todas), nuevas);
  return nuevas;
}

/**
 * Los asentamientos del encuadre, al zoom y en el año del mapa.
 *
 * Con `activo = false` (el mapa se dibuja por áreas) no se pide nada. Al moverse, la
 * respuesta anterior se queda pintada hasta que llega la nueva (`keepPreviousData`):
 * vaciar el mapa en cada paneo para volver a llenarlo es parpadeo, no información.
 *
 * La población de la serie de cada punto es un dato (D13b): la sirve `/api/datos` y aquí se casa con
 * los puntos del encuadre por su entidad. Las dos piezas van en una sola consulta (la de los puntos, que
 * pide las suyas a la caché): el mapa recibe los puntos con su población a la vez, una referencia por
 * (encuadre, zoom, año), como antes. Solo se pide la población que hace falta (`planPoblacion`): ninguna
 * si ningún punto del encuadre tiene serie; la de sus entidades si caben en una petición; la de todos
 * los asentamientos de ese año si no. Si tarda más de `ESPERA_POBLACION_MS` o falla, los puntos salen
 * sin ella (nunca con la de otro año) y se completan cuando llega.
 */
export function useAsentamientos(
  vista: VistaPuntos | null,
  asOf: string | null | undefined,
  activo: boolean,
  /** La cartografía que pinta el mapa (la de las fronteras elegidas); `null` = la de defecto. */
  cartografia: string | null = null,
) {
  const locale = useLocale();
  const queryClient = useQueryClient();
  // El año de hoy, una vez por montaje (el mapa sin `asOf` es el de hoy).
  const [anioDeHoy] = useState(() => new Date().getFullYear());
  const anio = anioDeLosPuntos(asOf, anioDeHoy);
  // Dónde se pide el nivel de los puntos: con la respuesta del mundo de la caché (la que pide
  // `useHierarchy`; esta no la pide). Sin ella no se sabe la cartografía: se espera; si falló, los
  // puntos salen sin la población de su serie.
  const { data: mundo, isError: mundoFallido } = useQuery({ ...consultaJerarquiaMundo(locale), enabled: false });
  const donde = dondeDeLaVista(NIVEL_DATO_PUNTOS, mundo, null);
  const urlTodas = donde ? urlPoblacionPuntos(donde, anio) : null;
  const sinPoblacion = !donde && (mundoFallido || !!mundo);
  // Lo que se sabe de la población del año a la vista se queda en la caché mientras se mire (un
  // observador sin petición propia): desplazarse durante más de cinco minutos no la vuelve a pedir.
  useQuery({ queryKey: claveConocidas(urlTodas ?? ""), queryFn: () => new Map(), enabled: false, staleTime: Infinity });
  useQuery({ ...consultaPoblacion(urlTodas ?? ""), enabled: false });
  const clave = vista ? [...claveAsentamientos(vista, asOf, locale, cartografia), "dato", urlTodas] : ["asentamientos", null];
  const { data, isFetching, error } = useQuery({
    enabled: activo && vista !== null && (urlTodas !== null || sinPoblacion),
    queryKey: clave,
    queryFn: async (): Promise<PuntosConEstado> => {
      const fc = await queryClient.fetchQuery({
        queryKey: claveAsentamientos(vista!, asOf, locale, cartografia),
        queryFn: () => fetchJSON<PuntosServidosFC>(urlAsentamientos(vista!, asOf, locale, cartografia)),
        // Los asentamientos solo cambian con una ingesta.
        staleTime: Infinity,
      });
      const conSerie = fc.features.filter((f) => f.properties.con_serie).map((f) => f.properties.entidad);
      if (!donde || conSerie.length === 0) {
        return { puntos: puntosConPoblacion(fc, donde ? new Map() : null), completo: true, errorPoblacion: null };
      }
      const pedida = poblacionDe(queryClient, donde, anio, conSerie);
      const aTiempo = await Promise.race([
        pedida.then((p) => ({ p }), (e: unknown) => ({ e })),
        new Promise<null>((ok) => setTimeout(() => ok(null), ESPERA_POBLACION_MS)),
      ]);
      if (aTiempo && "p" in aTiempo) return { puntos: puntosConPoblacion(fc, aTiempo.p), completo: true, errorPoblacion: null };
      const sinElla: PuntosConEstado = {
        puntos: puntosConPoblacion(fc, null),
        completo: false,
        errorPoblacion: aTiempo && "e" in aTiempo ? (aTiempo.e as Error) : null,
      };
      // Tarda: los puntos salen ya, y se completan cuando llegue (si llega).
      if (!aTiempo) {
        pedida.then(
          (p) => queryClient.setQueryData<PuntosConEstado>(clave, { puntos: puntosConPoblacion(fc, p), completo: true, errorPoblacion: null }),
          (e: unknown) => queryClient.setQueryData<PuntosConEstado>(clave, { ...sinElla, errorPoblacion: e as Error }),
        );
      }
      return sinElla;
    },
    // Sin la población (tarda o falló) no se da por buena para siempre: se vuelve a intentar.
    staleTime: (q) => (q.state.data?.completo === false ? 0 : Infinity),
    refetchInterval: (q) => (q.state.data?.errorPoblacion ? 30_000 : false),
    placeholderData: keepPreviousData,
  });
  return {
    puntos: activo ? (data?.puntos ?? null) : null,
    cargando: activo && (isFetching || (data?.completo === false && !data.errorPoblacion)),
    truncado: activo && (data?.puntos.meta?.truncado ?? false),
    error: (error ?? data?.errorPoblacion ?? null) as Error | null,
  };
}
