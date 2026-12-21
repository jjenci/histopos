"use client";

// ─────────────────────────────────────────────────────────────────────────────
// Carga de indicadores no electorales (esquema `indicadores`) como DATO POR
// UBICACIÓN. Espeja `useCrossEleccionData`: dado el conjunto de indicadores que
// una proyección referencia (vía sus métricas), pide sus valores al nivel activo
// y devuelve un mapa `codigo → (clave → valor)` con el que enriquecer los
// `ResultadoAmbito` antes de proyectar. Reusa la caché de React Query.
// ─────────────────────────────────────────────────────────────────────────────

import { useMemo } from "react";
import { useQueries, useQuery, useQueryClient, type QueryClient } from "@tanstack/react-query";
import { urlDatos, type MedidaPedida, type PeticionDatos, type RespuestaDatos } from "@/lib/core/datos";
import {
  aRespuestaIndicadores,
  peticionDeIndicadores,
  respuestaDeError,
  respuestaDeFuera,
  sinSerieEnOtroAnio,
  type ConsultaIndicadores,
  type DondePedir,
} from "@/lib/core/respuestaIndicadores";
import { dondeDeLaVista } from "./datosVista";
import { NIVEL_MUNDO } from "@/lib/core/sujeto";
import { useLocale } from "@/lib/i18n/navegacion";
import type { RespuestaUbicaciones } from "@/lib/territorios/ubicaciones";
import { consultaJerarquiaMundo } from "./territorio/nivelServido";
import { useAppStore } from "@/lib/store";
import { codigoOficial, esVirtual } from "@/lib/core/ambito";
import { overridesDeRanuras, overridesDeUbicacion } from "@/lib/core/overrides";
import { OBSERVADO, type Procedencia } from "@/lib/core/procedencia";
import { esPermisiva, type FlagsLicencia } from "@/lib/core/licencias";
import type { LicenciaConsulta, ObservacionUbicacion } from "@/lib/types";
import type { ResolucionFuente, SustitucionReferencia } from "@/lib/core/resolucionFuente";
import { EditorValores, celdaDe, claveDeRanura, conValores, numeroDe, type Celda, type Fila } from "@/lib/core/fila";
import { claveEfectiva, esExpresionDefecto, hayDimensiones } from "@/lib/core/claveIndicador";
import { claveDeEntidad, profundidadDeNivel } from "@/lib/core/clave";
import { JERARQUIA_FALLIDA, buildHierarchy, jerarquiaDeUbicaciones, type Hierarchy } from "@/lib/core/hierarchy";
import { nivelCompuestoEnCliente } from "@/lib/core/raiz";
import type { Afectados } from "@/lib/core/reasignacion";
import { claveDato, type IndicadorReq } from "./evaluateQuery";
import { useHierarchy } from "./useHierarchy";
import { useMiembrosDeFuera } from "./territorio/miembrosDeFuera";
import { useNivelesTerritoriales } from "./consultaCatalogo";
import { textoErrorHttp } from "@/lib/query/errorHttp";

/**
 * Error HTTP con su `status`. Hace falta distinguir un 451 (la licencia de la fuente
 * no deja servir el dato) de un fallo cualquiera: con varias fuentes, el 451 de una
 * se enseña como «bloqueada» y no se reintenta, porque la respuesta no va a cambiar.
 */
export class ErrorHttp extends Error {
  constructor(
    readonly status: number,
    readonly url: string,
    /** Lo que pidió esperar el servidor antes de reintentar (`Retry-After`, en segundos), si lo dijo. */
    readonly reintentarTras: number | null = null,
  ) {
    super(textoErrorHttp(status, url));
    this.name = "ErrorHttp";
  }
}

/** Los segundos de un `Retry-After` (la forma de segundos; la de fecha no la usa nadie aquí), o `null`. */
export function segundosDeRetryAfter(valor: string | null): number | null {
  if (valor === null || !/^\d{1,6}$/.test(valor.trim())) return null;
  return Number(valor.trim());
}

/** El error de una respuesta no 2xx, con su `Retry-After`. */
export function errorDeRespuesta(r: Response, url: string): ErrorHttp {
  return new ErrorHttp(r.status, url, segundosDeRetryAfter(r.headers?.get?.("Retry-After") ?? null));
}

export async function fetchJSON<T>(url: string): Promise<T> {
  const r = await fetch(url);
  if (!r.ok) throw errorDeRespuesta(r, url);
  return r.json();
}

/** `status` de un error de consulta, si fue HTTP. */
export function statusDe(e: unknown): number | null {
  return e instanceof ErrorHttp ? e.status : null;
}

/**
 * Política de reintentos de las peticiones de indicador: la de React Query por
 * defecto (3), salvo un 451, que es una decisión de licencia y no un fallo pasajero.
 */
export function reintentarIndicador(intentos: number, error: unknown): boolean {
  return statusDe(error) !== 451 && intentos < 3;
}

/**
 * Cuánto se espera antes de reintentar una petición de indicador (el `retryDelay` de React Query): lo
 * que pidió el servidor con `Retry-After` (un 503: la BD ocupada, `lib/errorBd.ts`); si no lo dijo, la
 * espera de React Query por defecto (exponencial desde 1 s, hasta 30 s). Hasta D6a se reintentaba a
 * ciegas con la segunda.
 */
export function esperaIndicador(intentos: number, error: unknown): number {
  const tras = error instanceof ErrorHttp ? error.reintentarTras : null;
  return tras !== null ? tras * 1000 : Math.min(1000 * 2 ** intentos, 30_000);
}

export type IndicadorResponse = {
  items: ObservacionUbicacion[];
  licencia?: LicenciaConsulta | null;
  /** Periodo servido, ya resuelto por el servidor cuando la petición no lo fijaba. */
  periodo?: string | null;
  /**
   * Qué fuente sirve el año pedido, a cuál sustituye y cuáles más lo tienen. Solo
   * llega cuando la petición lleva periodo (ver `resolverConsulta`).
   */
  resolucion?: ResolucionFuente | null;
  /**
   * Se pidió `referencia=epoca` y se sirven las fronteras actuales (migración 143). Va
   * también dentro de `resolucion`, que es de donde lo lee la UI; aquí llega aunque
   * la petición no lleve periodo.
   */
  referencia?: SustitucionReferencia | null;
};

export function urlDe(
  req: IndicadorReq,
  nivel: string,
  completar: boolean,
  /** Cada fila con su entidad (`entidad=1`): solo en los niveles servidos (ver `nivelDelDato`). */
  porEntidad = false,
): string {
  const p = new URLSearchParams({ indicador: req.codigo, nivel });
  if (req.variante) p.set("variante", JSON.stringify(req.variante));
  // La EXPRESIÓN (migración 084). Sin ella, «PIB per cápita» y la densidad pedían
  // el indicador a secas y el servidor servía su expresión por defecto.
  if (hayDimensiones(req.dimensiones)) p.set("dim", JSON.stringify(req.dimensiones));
  if (req.periodo) p.set("periodo", req.periodo);
  if (req.fuente) p.set("fuente", req.fuente);
  if (req.dataset) p.set("dataset", req.dataset);
  if (completar) p.set("completar", "1");
  if (porEntidad) p.set("entidad", "1");
  return `/api/indicadores?${p.toString()}`;
}

/**
 * Con qué nivel se pide el dato de un nivel de la vista (fase 3, C2b y C3). Un nivel con nombre se
 * pide por él, como siempre; si sus unidades se nombran por su entidad (`porEntidad`: el de los
 * países, C3), con la entidad de cada fila (`entidad=1`), que es su clave en el mapa (`id:N`). Un
 * nivel SERVIDO (su clave es su profundidad: las divisiones de un país) se pide por su nivel del dato
 * (`nivelDato` de `/api/ubicaciones`, un token opaco: `adm1`) y también por entidad: el dato ya no
 * depende de la cartografía pintada. `nivel: null` = aún no se sabe cómo pedirlo (la jerarquía no ha
 * llegado: pedirlo antes sería pedirlo dos veces, sin y con la entidad) o un nivel servido sin dato
 * que pedir. Si la jerarquía ha FALLADO (`jerarquiaFallida`), un nivel con nombre se pide tal cual,
 * como antes de C3: el dato no depende en silencio de ella (el de los países no casará con su
 * clave, pero se pide y la vista no se queda sin nada que pedir). Pura.
 */
export interface NivelDelDato {
  nivel: string | null;
  porEntidad: boolean;
}

export function nivelDelDato(nivel: string, hierarchy: Hierarchy, jerarquiaFallida = false): NivelDelDato {
  if (profundidadDeNivel(nivel) !== null) return { nivel: hierarchy.level(nivel)?.nivelDato ?? null, porEntidad: true };
  if (hierarchy.levels.length === 0) return jerarquiaFallida ? { nivel, porEntidad: false } : { nivel: null, porEntidad: false };
  // La vista de la raíz como una sola unidad no es un nivel de la jerarquía compuesta, pero su unidad se
  // nombra por su clave como los demás (fase 3, C9a): su dato, con su entidad y con el nivel del dato
  // que le declara `/api/ubicaciones` (fase 4, D14; antes, con el nombre de la vista, que el servidor
  // traducía).
  if (nivel === hierarchy.raiz?.nivelComoUnidad) return { nivel: hierarchy.raiz.nivelDato ?? null, porEntidad: true };
  return { nivel, porEntidad: hierarchy.level(nivel)?.porEntidad === true };
}

/** `nivelDelDato` con la jerarquía cargada; el mismo objeto mientras no cambie. */
export function useNivelDelDato(nivel: string): NivelDelDato {
  const { hierarchy, errorJerarquia } = useHierarchy();
  const { nivel: n, porEntidad } = nivelDelDato(nivel, hierarchy, errorJerarquia);
  return useMemo(() => ({ nivel: n, porEntidad }), [n, porEntidad]);
}

/**
 * El nivel del DATO de la vista: el del store o, si es un nivel servido, su nivel del dato (el que
 * nombran el catálogo, la cobertura y la procedencia: `adm1`…). Sin él (aún no llegan los niveles),
 * el del store. Para lo que pregunta al catálogo por nivel; las peticiones de valores lo resuelven
 * solas (`useNivelDelDato`). Lee la jerarquía del store (la efectiva, la que pone el mapa): quien
 * solo pregunta al catálogo no tiene por qué pedir la jerarquía.
 */
export function useNivelDatoActivo(): string {
  const nivel = useAppStore((s) => s.nivel);
  const hierarchy = useAppStore((s) => s.hierarchy);
  return (hierarchy ? nivelDelCatalogo(nivel, hierarchy) : null) ?? nivel;
}

/**
 * Con qué nivel nombra el CATÁLOGO (`/api/indicadores`: su cobertura, sus fuentes, sus niveles
 * territoriales) el dato de un nivel de la vista: el del dato (`nivelDelDato`), salvo la vista de la
 * raíz como una sola unidad, cuyas series el catálogo enseña aún con la clave de esa vista (la
 * traducción de `lib/queries.ts`, IND-39: se va cuando el cliente pregunte al catálogo con los niveles
 * del dato también ahí, con las claves de nivel del store; fase 4, D14). `null` = aún no se sabe. Pura.
 */
export function nivelDelCatalogo(nivel: string, hierarchy: Hierarchy): string | null {
  return nivel === hierarchy.raiz?.nivelComoUnidad ? nivel : nivelDelDato(nivel, hierarchy).nivel;
}

/**
 * LA ESCALERA DE LA VISTA, en niveles del dato (fase 4, D13a): de qué niveles puede salir la
 * reserva de la cobertura de un dato que el nivel que se mira no publica (`coberturaDe`).
 *
 * DESDE EL CATÁLOGO (D11a): si el catálogo declara los niveles territoriales (`territoriales`, el
 * `nivelesTerritoriales` de `/api/indicadores`, entero o ficha: los peldaños de todas las escaleras de
 * la BD, sus alias y el mundo), la escalera es esa lista. Llega en la MISMA respuesta que la ficha que
 * lee la cinta, así que la cinta no tiene nunca una ficha sin escalera: un nivel ajeno a toda escalera
 * (los asentamientos) no la alarga ni un instante, aunque la respuesta del mundo tarde o falle. Es la
 * misma lista que da la respuesta del mundo con los datos de hoy (los 14 niveles).
 *
 * RESERVA, con un catálogo que no la trae (un servidor anterior) o vacía: los peldaños territoriales de
 * los que cuelga lo que se mira, tal como los sirve `/api/ubicaciones`:
 *  - el mundo como una sola unidad (`NIVEL_MUNDO`: la Serie del mundo y los datos que solo publica
 *    el mundo, como los precios de las materias primas);
 *  - los niveles del mundo (`mundo.niveles`, la respuesta del mundo con sus países: de la región a
 *    las divisiones de los países), cada uno por su nivel del dato;
 *  - los de cada ámbito con cartografía propia que trae esa misma respuesta (`ambitosPropios[].
 *    respuestas`: la escalera de España) y cada uno como una sola unidad (por la clave con que el catálogo
 *    la nombra, `nivelDelCatalogo`), compuestos como
 *    los compone la jerarquía (`jerarquiaDeUbicaciones`);
 *  - y, si ya está, los de la jerarquía de la vista (`hierarchy`: los servidos del drill), por su
 *    nivel del dato (`nivelDelDato`).
 * Basta la respuesta del mundo: no espera a la jerarquía, que llega después (ronda 1: si esperase,
 * en ese rato la reserva sería la de todos los niveles y un nivel ajeno alargaría la cinta).
 * Un nivel que no está en ninguna escalera (uno que la ficha de un indicador gane sin ser territorial)
 * no entra. Ordenada y sin repetidos. Pura.
 *
 * `null` = NO SE SABE (ronda 1): sin la respuesta del mundo (aún no ha llegado o falló), con un ámbito
 * propio sin sus respuestas y sin jerarquía, o con la jerarquía fallida, la escalera estaría
 * incompleta y filtrar con ella quitaría años legítimos de la cinta (un dato que solo publican los
 * países, visto por comunidades). Entonces la reserva es la de siempre, sin filtro (`coberturaDe`):
 * lo de hoy, idéntico a antes de D13a. El precio: en ese rato (o para siempre, con el mundo caído: un
 * modo degradado) un nivel ajeno a la escalera sí alarga la cinta. Nunca es vacía: lleva el mundo.
 */
export function escaleraDeLaVista(
  hierarchy: Hierarchy | null | undefined,
  mundo: RespuestaUbicaciones | null | undefined,
  territoriales?: readonly string[] | null,
): string[] | null {
  if (territoriales && territoriales.length > 0) return [...new Set(territoriales)].sort();
  if (!mundo || hierarchy === JERARQUIA_FALLIDA) return null;
  const conJerarquia = !!hierarchy && hierarchy.levels.length > 0;
  const propios = mundo.ambitosPropios ?? [];
  if (!conJerarquia && propios.some((a) => !a.respuestas)) return null;
  const out = new Set<string>([NIVEL_MUNDO]);
  for (const n of mundo.niveles ?? []) if (n.nivelDato) out.add(n.nivelDato);
  for (const a of propios) {
    if (!a.respuestas) continue;
    const h = buildHierarchy(jerarquiaDeUbicaciones({ mundo, raiz: a.respuestas.ambito }));
    for (const l of h.levels) {
      const d = nivelDelDato(l.key, h).nivel;
      if (d) out.add(d);
    }
    if (h.raiz?.nivelComoUnidad) out.add(h.raiz.nivelComoUnidad);
  }
  if (conJerarquia) {
    for (const l of hierarchy.levels) {
      const d = nivelDelDato(l.key, hierarchy).nivel;
      if (d) out.add(d);
    }
    if (hierarchy.raiz?.nivelComoUnidad) out.add(hierarchy.raiz.nivelComoUnidad);
  }
  return [...out].sort();
}

/**
 * `escaleraDeLaVista` montada: los niveles territoriales del catálogo (`useNivelesTerritoriales`: el
 * entero o la ficha suelta, de la caché) y, de reserva, la jerarquía del store (como
 * `useNivelDatoActivo`) y la respuesta del mundo de la caché (la que pide `useHierarchy`). Ninguna se
 * pide aquí: solo se leen (`enabled: false`). La MISMA lista mientras no cambie su contenido: la
 * jerarquía cambia de identidad a menudo (una reasignación, un drill) sin cambiar de peldaños. `null`
 * mientras no se sabe entera.
 */
export function useEscaleraDeLaVista(): readonly string[] | null {
  const locale = useLocale();
  const territoriales = useNivelesTerritoriales();
  const hierarchy = useAppStore((s) => s.hierarchy);
  const { data: mundo } = useQuery({ ...consultaJerarquiaMundo(locale), enabled: false });
  const clave = useMemo(
    () => escaleraDeLaVista(hierarchy, mundo, territoriales)?.join("\n") ?? null,
    [hierarchy, mundo, territoriales],
  );
  return useMemo(() => (clave === null ? null : clave.split("\n")), [clave]);
}

/** Lo que distingue en la clave de caché la petición por entidad (`null` = la de siempre). */
export const claveEntidad = (d: NivelDelDato): string | null => (d.porEntidad ? "entidad" : null);

/**
 * Clave de caché de una petición (sin nivel ni `completar`, que van aparte en la
 * `queryKey`). Exportada para que las fuentes extra (`useFuentesExtra`, por `planDePeticion`), las Series
 * y el proxy de las reasignaciones generen EXACTAMENTE la misma y compartan la caché con el mapa.
 */
export function claveDeReq(r: IndicadorReq): string {
  // Con la clave EFECTIVA: dos expresiones del mismo código son dos peticiones, no
  // una respuesta compartida en caché.
  return `${claveEfectiva(r.codigo, r.dimensiones)}|${JSON.stringify(r.variante ?? {})}|${r.periodo ?? ""}|${r.fuente ?? ""}|${r.dataset ?? ""}`;
}

export interface IndicadorData {
  /** `codigo de indicador → (clave → valor)`, listo para enriquecer items. */
  byCodigo: Map<string, Map<string, number>>;
  /**
   * `codigo de indicador → (clave → procedencia)` para los valores que NO son
   * observación propia sino reconstrucción desde ubicaciones inferiores o reparto a
   * las fronteras de la época. Solo lleva esas entradas: ausencia = observado.
   */
  procedenciaByCodigo: Map<string, Map<string, Procedencia>>;
  /**
   * `codigo de indicador → licencia efectiva` de la fuente que sirvió la petición,
   * DISPERSO: solo los códigos cuya licencia no es permisiva del todo (no derivable,
   * sin uso comercial, copyleft, sin evidencia…). Ausencia = permisiva. Es lo que
   * `agregar()`, la fusión y el solver obedecen (Bloque 5).
   */
  licenciasByCodigo: Map<string, FlagsLicencia>;
  /**
   * `codigo de indicador → periodo` que se está mostrando de cada uno: el pedido o, si
   * no se pidió, el que el servidor resolvió y ecoa. Es lo que ata cada edición a su
   * periodo (`enriquecerConIndicadores` lee los overrides con él).
   */
  periodoByCodigo: Map<string, string | null>;
  /**
   * `codigo de indicador → resolución de fuente` del año que se está mostrando: la
   * fuente usada, la que se prefería y las alternativas. Ausencia = la petición no
   * llevaba periodo (se sirve «el último» de la fuente de defecto, sin nada que
   * adaptar). Es lo que señalan la línea temporal y la leyenda.
   */
  resolucionByCodigo: Map<string, ResolucionFuente>;
  /**
   * `codigo de indicador → source_id` que sirvió de verdad la petición: la usada de
   * la `resolucion` (puede sustituir a la preferida) o, sin ella, `licencia.fuente`.
   * Es la primaria cuando la elección es automática; `lib/core/fuentes.ts` la traduce
   * a su dataset.
   */
  fuenteResueltaByCodigo?: Map<string, string | null>;
  /**
   * Solo cuando el dato activo combina varias fuentes (`useDatoCombinado`): qué fuente
   * aportó cada territorio de esa clave. `enriquecerConIndicadores` lo pega al item.
   */
  fuentesByCodigo?: Map<string, InfoFuentesClave>;
  /** `codigo de indicador → status HTTP` de las peticiones que fallaron (`null` = no HTTP). */
  errorByCodigo?: Map<string, number | null>;
  /**
   * Los miembros de otro nivel de la vista (fase 4, D6b: `useMiembrosDeFuera`), que vienen en la MISMA
   * petición del nivel de la vista: su valor por su clave (`id:N`), cada uno servido en su nivel. Aparte
   * de `byCodigo` porque no son filas de la vista (ni cuentan en sus recuentos ni en su leyenda): solo
   * los leen los grupos (`enriquecerFuera` de `useDatoActivo`). Vacío en cualquier otro nivel.
   */
  fuera?: DatosDeFuera;
  loading: boolean;
}

/** El dato de los miembros de otro nivel (ver `IndicadorData.fuera`). */
export type DatosDeFuera = Pick<IndicadorData, "byCodigo" | "procedenciaByCodigo" | "licenciasByCodigo" | "periodoByCodigo">;

/** Sin miembros de otro nivel: estable (identidad para los memos). */
export const SIN_DATOS_FUERA: DatosDeFuera = {
  byCodigo: new Map(), procedenciaByCodigo: new Map(), licenciasByCodigo: new Map(), periodoByCodigo: new Map(),
};
const SIN_FUERA: readonly string[] = [];

/** De dónde sale cada territorio de una clave combinada (ver `lib/core/fuentes.ts`). */
export interface InfoFuentesClave {
  /** clave → id de la fuente que aportó el valor. */
  fuente: Map<string, string>;
  /** clave → id → valor, solo donde publican dos o más. */
  alternativas: Map<string, Record<string, number>>;
  /** Licencia de cada fuente (`null` = permisiva o sin respuesta). */
  licencias: Record<string, FlagsLicencia | null>;
}

/**
 * Carga los indicadores `reqs` al nivel activo (o al `nivelOverride` indicado). `reqs`
 * debe venir memoizada por el llamante (su identidad gobierna la recarga). Si dos métricas
 * piden el mismo `codigo` con distinta variante, gana la última (limitación conocida del
 * MVP: una variante por indicador en pantalla).
 *
 * `nivelOverride` sirve para pedir el dato al nivel de los CONSTITUYENTES cuando se va a
 * agregar (p. ej. pedir a nivel provincia para construir el agregado de una CCAA, que no
 * tiene dato propio en BD).
 */
export function useIndicadorData(reqs: IndicadorReq[], nivelOverride?: string): IndicadorData {
  const nivelStore = useAppStore((s) => s.nivel);
  const nivel = nivelOverride ?? nivelStore;
  // El autocompletado se lee AQUÍ, no en cada llamante: así todas las superficies
  // (mapa, tabla, inspector, grupo) heredan el mismo ajuste sin poder olvidarse.
  const completar = useAppStore((s) => s.autocompletar);
  const dato = useNivelDelDato(nivel);
  // Dónde se pide (fase 4, D6a): el ámbito y la cartografía de la escalera de la vista a la que
  // pertenece el nivel del dato (`dondeDeLaVista`), o la ruta vieja si la jerarquía ha fallado.
  const donde = useDondePedir(dato.nivel);
  // Los miembros de otro nivel (D6b) entran en las peticiones del nivel de la VISTA (también en las de
  // quien pide ese mismo nivel con `nivelOverride`: es la misma petición).
  const deFuera = useMiembrosDeFuera();
  const enLaVista = nivel === nivelStore;
  const fuera = enLaVista ? deFuera.claves : SIN_FUERA;
  const fueraListo = !enLaVista || deFuera.listo;
  const qc = useQueryClient();

  // Clave estable y orden determinista para el array de queries.
  const claves = useMemo(() => reqs.map(claveDeReq), [reqs]);
  const clavesKey = claves.join(",");
  // Una petición por clave de caché: el operando de una fórmula y el dato del mapa
  // pueden ser la misma petición pegada en dos sitios del item (`slot`).
  const { unicas, indice } = useMemo(() => peticionesUnicas(reqs, claves), [reqs, claves]);
  // La pregunta de cada petición, como la de `/api/indicadores` (la de `aRespuestaIndicadores`).
  const planes = useMemo(
    () => unicas.map(({ req, clave }) => planDePeticion(req, clave, dato, nivel, completar, donde, fuera, fueraListo)),
    [unicas, dato, nivel, completar, donde, fuera, fueraListo],
  );

  const resultsUnicos = useQueries({
    queries: planes.map((pl) => consultaDelPlan(pl, qc)),
  });
  const results = indice.map((i) => resultsUnicos[i]);

  const updatedKey = results.map((r) => r.dataUpdatedAt).join(",");
  const errorKey = results.map((r) => r.errorUpdatedAt).join(",");
  // Reasignaciones del escenario: el valor del servidor de una CCAA/subregión cuyo
  // contenido ha cambiado es el de la pertenencia de la BD, y aquí se quita (ver
  // `codigosSuprimidos`). El conjunto entra en las deps por su clave, NO en la
  // `queryKey`: la respuesta del servidor es la misma, solo cambia qué se usa de ella.
  const { suprimidos, suprimidosKey } = useCodigosSuprimidos(nivel);
  const datos = useMemo(
    () => suprimirCodigos(
      agruparRespuestas(reqs, results.map((r, i) => aIndicadorResponse(r.data, planes[indice[i]!]!.consulta, fueraDe(r.data, fuera)))),
      suprimidos,
    ),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [clavesKey, updatedKey, completar, dato, suprimidosKey, fuera],
  );
  // Lo de los miembros de otro nivel, de las mismas respuestas.
  const datosFuera = useMemo<DatosDeFuera>(
    () => {
      if (fuera.length === 0) return SIN_DATOS_FUERA;
      const { byCodigo, procedenciaByCodigo, licenciasByCodigo, periodoByCodigo } = agruparRespuestas(
        reqs,
        results.map((r, i) => aIndicadorResponseDeFuera(r.data, planes[indice[i]!]!.consulta, fuera, fueraDe(r.data, fuera))),
      );
      return { byCodigo, procedenciaByCodigo, licenciasByCodigo, periodoByCodigo };
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [clavesKey, updatedKey, completar, dato, fuera],
  );
  const errorByCodigo = useMemo(() => {
    const out = new Map<string, number | null>();
    results.forEach((r, i) => {
      if (r.error && !r.data) out.set(claveDato(reqs[i]), statusDe(r.error));
    });
    return out;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [clavesKey, errorKey, updatedKey]);

  return { ...datos, errorByCodigo, fuera: datosFuera, loading: results.some((r) => r.isLoading) };
}

// ─── El transporte: `/api/datos` (fase 4, D6a) ───────────────────────────────

/**
 * Lo que guarda la caché de `["datos", url]`: la respuesta del contrato, o el error de la petición (400, 404).
 * Un 400 por el presupuesto de celdas (`demasiadas_celdas`) lleva lo que dice (lo lee la ventana de una Serie).
 */
export type EntradaDatos = RespuestaDatos | { error: number; demasiadas?: { maximo: number; estimadas: number } };

/**
 * Pide una URL de `/api/datos`. Un 400 o un 404 (un indicador que no existe, una petición que el
 * contrato no admite) es una RESPUESTA: hoy la ruta vieja contestaba vacío, y se guarda así (sin
 * reintentar). Lo demás que no es 2xx lanza (`ErrorHttp`, con su `Retry-After`).
 */
export async function pedirDatos(url: string): Promise<EntradaDatos> {
  return (await pedirDatosConMotivo(url)).r;
}

/** `pedirDatos`, y de un 400 o un 404 también lo que dice (su `message` y sus `errores`, en texto). */
async function pedirDatosConMotivo(url: string): Promise<{ r: EntradaDatos; motivo: string }> {
  const r = await fetch(url);
  if (r.status === 400 || r.status === 404) {
    const { motivo, demasiadas } = await motivoDe(r);
    return { r: { error: r.status, ...(demasiadas ? { demasiadas } : {}) }, motivo };
  }
  if (!r.ok) throw errorDeRespuesta(r, url);
  return { r: await r.json(), motivo: "" };
}

async function motivoDe(r: Response): Promise<{ motivo: string; demasiadas?: { maximo: number; estimadas: number } }> {
  try {
    const j = (await r.json()) as { message?: unknown; errores?: unknown; error?: unknown; maximo?: unknown; estimadas?: unknown } | null;
    const partes = [j?.message, ...(Array.isArray(j?.errores) ? j.errores : [])];
    const motivo = partes.filter((x) => x !== undefined && x !== null).map((x) => (typeof x === "string" ? x : JSON.stringify(x))).join("\n");
    const demasiadas = j?.error === "demasiadas_celdas" && typeof j.maximo === "number" && typeof j.estimadas === "number"
      ? { maximo: j.maximo, estimadas: j.estimadas }
      : undefined;
    return { motivo, ...(demasiadas ? { demasiadas } : {}) };
  } catch {
    return { motivo: "" };
  }
}

/**
 * De las ubicaciones sueltas `fuera` (`id:N`), las que nombra el motivo de un 400 o un 404 de
 * `/api/datos` («ubicación no encontrada: id:N», «la ubicación id:N no tiene nivel del dato»): las que el
 * servidor no resuelve. Cada clave cuenta entera (`id:12` no es `id:123`). Pura.
 */
export function ubicacionesRechazadas(motivo: string, fuera: readonly string[]): string[] {
  if (!motivo) return [];
  return fuera.filter((c) => {
    const i = motivo.indexOf(c);
    for (let j = i; j >= 0; j = motivo.indexOf(c, j + 1)) {
      const antes = j === 0 ? "" : motivo[j - 1]!;
      const despues = motivo[j + c.length] ?? "";
      if (!/[\w:]/.test(antes) && !/\w/.test(despues)) return true;
    }
    return false;
  });
}

/**
 * La petición con miembros de otro nivel (`u=`). Si el servidor no resuelve alguno (un 400 o un 404 que lo
 * nombra), se quita ESE y se pide el resto: uno que no existe no se lleva el valor de los demás. Si el
 * error no nombra a ninguno, sin ellos (`urlSola`), como hasta ahora. Sin miembros, la petición tal cual.
 */
async function pedirConFuera(datos: Pick<DatosDelPlan, "url" | "fuera" | "sola" | "urlSola">): Promise<EntradaDatos> {
  let fuera = datos.fuera;
  let { r, motivo } = await pedirDatosConMotivo(datos.url);
  // Sin los miembros de otro nivel no cabría más en el presupuesto de celdas: se devuelve tal cual.
  while ("error" in r && !r.demasiadas && fuera.length > 0) {
    const malas = ubicacionesRechazadas(motivo, fuera);
    fuera = malas.length > 0 ? fuera.filter((c) => !malas.includes(c)) : SIN_FUERA;
    ({ r, motivo } = await pedirDatosConMotivo(fuera.length > 0 ? urlDatos({ ...datos.sola, ubicaciones: fuera }) : datos.urlSola!));
  }
  return r;
}

/**
 * La respuesta de la petición de un plan por `/api/datos` (`pedirConFuera`), apuntada con su pregunta y sus
 * miembros (`PEDIDA_CON`). La de quien comparte la clave del punto único (`useCeldasDatos`, con el eje de
 * la vista): la misma respuesta la pida quien la pida.
 */
export async function pedirDatosDelPlan(datos: DatosDelPlan): Promise<EntradaDatos> {
  const r = await pedirConFuera(datos);
  PEDIDA_CON.set(r, { claveSola: datos.claveSola, fuera: datos.fuera });
  apuntarPregunta(datos.claveSola);
  return r;
}

/**
 * La petición de la ventana de una Serie (fase 4, D7: todos sus periodos y sus medidas en UNA), con los
 * miembros de otro nivel como el punto único (`pedirConFuera`) y apuntada con ellos (`fueraDe`). Su pregunta
 * no se apunta: nadie busca reserva de una ventana entre las respuestas del punto único.
 */
export async function pedirVentana(datos: Pick<DatosDelPlan, "url" | "fuera" | "sola" | "urlSola" | "claveSola">): Promise<EntradaDatos> {
  const r = await pedirConFuera(datos);
  PEDIDA_CON.set(r, { claveSola: datos.claveSola, fuera: datos.fuera });
  return r;
}

/**
 * Las preguntas (`claveSola`) de las que se ha pedido alguna respuesta: sin ninguna, no hay reserva que
 * buscar (`reservaDe`), y no se recorre la caché. Es el caso de casi todas las peticiones (un paso del año
 * es otra pregunta), y `placeholderData` se evalúa en cada render mientras la respuesta no llega. Con un
 * tope, por si la sesión es muy larga: se olvidan las más antiguas (su reserva ya no se buscaría).
 */
const PREGUNTAS_PEDIDAS = new Set<string>();
const MAX_PREGUNTAS_PEDIDAS = 5000;

function apuntarPregunta(claveSola: string): void {
  PREGUNTAS_PEDIDAS.delete(claveSola);
  PREGUNTAS_PEDIDAS.add(claveSola);
  if (PREGUNTAS_PEDIDAS.size > MAX_PREGUNTAS_PEDIDAS) {
    PREGUNTAS_PEDIDAS.delete(PREGUNTAS_PEDIDAS.values().next().value!);
  }
}

/**
 * Con qué pregunta (su clave sin `u=`) y qué miembros de otro nivel se pidió cada respuesta de la caché.
 * Así una respuesta se lee con SUS miembros (`fueraDe`) y, al cambiar los miembros, la de la misma
 * pregunta con los de antes sirve de reserva mientras llega la nueva (`reservaDe`).
 */
const PEDIDA_CON = new WeakMap<object, { claveSola: string; fuera: readonly string[] }>();

/** Los miembros de otro nivel con que se pidió `x` (la caché); `fuera` si no consta. */
export function fueraDe(x: unknown, fuera: readonly string[]): readonly string[] {
  return (x && typeof x === "object" ? PEDIDA_CON.get(x)?.fuera : undefined) ?? fuera;
}

/**
 * La reserva de una pregunta con miembros de otro nivel mientras llega su respuesta: una respuesta de la
 * MISMA pregunta con otros miembros (los datos del nivel de la vista no dependen de `u=`), la que más de
 * los miembros de ahora trae y, entre esas, la última. Así quitar o añadir un miembro no deja el mapa ni
 * la leyenda en blanco, y los que siguen conservan su valor. `undefined` si no hay ninguna.
 */
function reservaDe(qc: QueryClient, datos: DatosDelPlan): EntradaDatos | undefined {
  if (!PREGUNTAS_PEDIDAS.has(datos.claveSola)) return undefined;
  let mejor: { data: EntradaDatos; comunes: number; t: number } | undefined;
  for (const q of qc.getQueryCache().findAll({ queryKey: ["datos"] })) {
    const data = q.state.data as EntradaDatos | undefined;
    const pedida = data && !("error" in data) ? PEDIDA_CON.get(data) : undefined;
    if (!data || !pedida || pedida.claveSola !== datos.claveSola) continue;
    const comunes = datos.fuera.filter((c) => pedida.fuera.includes(c)).length;
    const t = q.state.dataUpdatedAt;
    if (!mejor || comunes > mejor.comunes || (comunes === mejor.comunes && t > mejor.t)) mejor = { data, comunes, t };
  }
  return mejor?.data;
}

/** Lo que el punto único deja en la clave vieja (el puente): no la elige él mismo después. */
const SEMBRADAS = new WeakSet<object>();

/** Las conversiones ya hechas, por respuesta (la de la caché) y pregunta: la misma respuesta da el mismo objeto. */
const CONVERTIDAS = new WeakMap<object, Map<string, IndicadorResponse>>();

/**
 * Lo que entra en `agruparRespuestas` desde lo que guarda la caché: la respuesta de la ruta vieja tal
 * cual (el puente de `consultaDelPlan`), o la de `/api/datos` en la forma de hoy
 * (`aRespuestaIndicadores`, la misma función que usa el adaptador de la ruta vieja).
 */
export function aIndicadorResponse(
  x: EntradaDatos | IndicadorResponse | undefined,
  c: ConsultaIndicadores,
  fuera: readonly string[] = SIN_FUERA,
): IndicadorResponse | undefined {
  if (!x) return undefined;
  if ("items" in x) return x;
  const k = `${JSON.stringify(c)}|${fuera.join(",")}`;
  let porConsulta = CONVERTIDAS.get(x);
  if (!porConsulta) CONVERTIDAS.set(x, (porConsulta = new Map()));
  let out = porConsulta.get(k);
  if (!out) {
    out = "error" in x ? respuestaDeError(c, x.error) : aRespuestaIndicadores(x, c, fuera.length > 0 ? { fuera } : {});
    porConsulta.set(k, out);
  }
  return out;
}

/** Las de los miembros de otro nivel (`fuera`), por respuesta y pregunta (`respuestaDeFuera`). */
const CONVERTIDAS_FUERA = new WeakMap<object, Map<string, IndicadorResponse>>();

/**
 * Lo de los miembros de otro nivel de una respuesta de `/api/datos` (`respuestaDeFuera`), en la forma de
 * hoy. `undefined` sin respuesta, con la de la ruta vieja (no los lleva) o con un error.
 */
export function aIndicadorResponseDeFuera(
  x: EntradaDatos | IndicadorResponse | undefined,
  c: ConsultaIndicadores,
  fuera: readonly string[],
  /** Los miembros con que se pidió `x`, si no son `fuera` (la reserva mientras llegan los nuevos). */
  pedidas: readonly string[] = fuera,
): IndicadorResponse | undefined {
  if (!x || "items" in x || "error" in x || fuera.length === 0) return undefined;
  const k = `${JSON.stringify(c)}|${fuera.join(",")}|${pedidas === fuera ? "" : pedidas.join(",")}`;
  let porConsulta = CONVERTIDAS_FUERA.get(x);
  if (!porConsulta) CONVERTIDAS_FUERA.set(x, (porConsulta = new Map()));
  let out = porConsulta.get(k);
  if (!out) {
    out = respuestaDeFuera(x, c, fuera, pedidas);
    porConsulta.set(k, out);
  }
  return out;
}

/** Dónde se piden los datos de un nivel: en `/api/datos` (`DondePedir`), por la ruta vieja, o aún no se sabe. */
export type Donde = DondePedir | "vieja" | null;

/**
 * Dónde pide el punto único el dato de un nivel (`dondeDeLaVista`) con la respuesta del mundo de la
 * caché (la que pide `useHierarchy`; esta no la pide). Si la jerarquía ha fallado y no se sabe, por la
 * ruta vieja, como hasta D6a (el dato no depende en silencio de la jerarquía). La cartografía elegida de
 * la vista (`fuenteFronteras`) NO viaja todavía: hoy el dato no depende de ella (la ruta vieja no la
 * tenía y, con el ámbito de la raíz, ningún nivel del mundo se reconstruye), y mandarla haría que cambiar
 * de cartografía volviera a pedir el dato y dejara el mapa en blanco mientras llega. Entra cuando el año y
 * la cartografía muevan el dato (D9). La misma referencia mientras no cambie.
 */
export function useDondePedir(nivelDato: string | null): Donde {
  const locale = useLocale();
  const { errorJerarquia } = useHierarchy();
  const { data: mundo, isError } = useQuery({ ...consultaJerarquiaMundo(locale), enabled: false });
  const d = nivelDato !== null ? dondeDeLaVista(nivelDato, mundo, null) : null;
  const clave = d ? `${d.ambito}|${d.cartografia}|${d.nivel}` : d;
  // Con el mundo y sin poder decidir (un ámbito propio sin sus niveles), o sin el mundo por un fallo: la ruta vieja.
  const vieja = !d && nivelDato !== null && (errorJerarquia || isError || !!mundo);
  return useMemo(
    () => (vieja ? "vieja" : clave ? { ambito: clave.split("|")[0]!, cartografia: clave.split("|")[1]!, nivel: clave.split("|")[2]! } : null),
    [vieja, clave],
  );
}

/** Lo que se pide por `/api/datos` de un plan (`PlanPeticion.datos`). */
export type DatosDelPlan = NonNullable<PlanPeticion["datos"]>;

/** Una petición del punto único: su pregunta, la de `/api/datos` (o ninguna) y la de la ruta vieja. */
export interface PlanPeticion {
  req: IndicadorReq;
  consulta: ConsultaIndicadores;
  /**
   * La clave `["datos", urlDatos(p)]` (con `p` sin la expresión por defecto: la escrita y la implícita
   * son una sola entrada, como hoy) y la URL que se pide (la pregunta tal cual), o `null` (la ruta vieja,
   * o aún no se sabe dónde); con la medida pedida, el año pedido y la pregunta sin su tiempo
   * (`sinTiempo`: la de «sin serie en este nivel»). Con miembros de otro nivel (`fuera`, D6b), la
   * petición los lleva como ubicaciones sueltas; `sola` es la misma sin ellos y `urlSola` su URL (la que
   * se pide si el servidor no admite ninguno: 400 o 404). `claveSola`: la clave de la caché sin `u=` (la
   * pregunta, sean cuales sean los miembros).
   */
  datos: {
    clave: readonly unknown[];
    url: string;
    medida: MedidaPedida;
    anio: number | null;
    sinTiempo: string;
    fuera: readonly string[];
    sola: PeticionDatos;
    urlSola: string | null;
    claveSola: string;
  } | null;
  /** La clave de caché y la URL de la ruta vieja (las que siguen usando las fuentes extra y el proxy). */
  vieja: { clave: readonly unknown[]; url: string };
  /** Se puede pedir ya. */
  listo: boolean;
}

/**
 * La petición de un `IndicadorReq` en un nivel (ver `PlanPeticion`). Pura. `fuera`: las claves de los
 * miembros de otro nivel de la vista (`useMiembrosDeFuera`), que entran como ubicaciones sueltas (`u=`)
 * en la petición del nivel de la vista; `fueraListo`: si ya se sabe cuáles son (si no, se espera).
 */
export function planDePeticion(
  req: IndicadorReq,
  clave: string,
  dato: NivelDelDato,
  nivel: string,
  completar: boolean,
  donde: Donde,
  fuera: readonly string[] = SIN_FUERA,
  fueraListo = true,
): PlanPeticion {
  const conDims = hayDimensiones(req.dimensiones);
  const consulta: ConsultaIndicadores = {
    indicador: req.codigo,
    ...(conDims ? { dimensiones: req.dimensiones as Record<string, string> } : {}),
    ...(req.variante ? { variante: req.variante } : {}),
    nivel: dato.nivel ?? nivel,
    ...(req.periodo ? { periodo: req.periodo } : {}),
    ...(req.fuente ? { fuente: req.fuente } : {}),
    ...(req.dataset ? { dataset: req.dataset } : {}),
    completar,
    procedencia: false,
    entidad: dato.porEntidad,
  };
  const vieja = {
    // `completar` entra en la clave: conmutar el ajuste refetchea en vez de servir el resultado del
    // otro modo desde la caché.
    clave: ["indicador", dato.nivel, clave, completar, claveEntidad(dato)] as const,
    url: urlDe(req, dato.nivel ?? nivel, completar, dato.porEntidad),
  };
  let datos: PlanPeticion["datos"] = null;
  if (donde && donde !== "vieja" && dato.nivel !== null) {
    try {
      const enDonde = { ...donde, nivel: dato.nivel };
      const conFuera = <P extends PeticionDatos | null>(x: P): P => (x && fuera.length > 0 ? { ...x, ubicaciones: fuera } : x);
      const sola = peticionDeIndicadores(consulta, enDonde);
      const p = conFuera(sola);
      if (p && sola && p.eje.tipo === "corte") {
        const url = urlDatos(p);
        // La expresión por defecto ES el indicador a secas (`claveEfectiva`): la clave de la caché es la
        // de la pregunta sin ella, para que la del mapa (con la expresión escrita) y la del Inspector
        // (sin ella) sigan siendo UNA petición, como hoy. Lo que se pide es lo que pide quien llega
        // primero, tal cual: el servidor no resuelve igual las dos formas (la preferida de la población
        // por países no es la misma), y hoy se servía la forma del primero.
        const { dimensiones: _d, ...sinExpresion } = consulta;
        void _d;
        const plegadaSola = hayDimensiones(req.dimensiones) && esExpresionDefecto(req.codigo, req.dimensiones)
          ? peticionDeIndicadores(sinExpresion, enDonde)
          : sola;
        const plegada = plegadaSola === sola ? p : conFuera(plegadaSola);
        const medida = sinFrecuencia(p.medidas[0]!);
        const anio = p.eje.tiempo.anio;
        // «Sin serie» se apunta por la pregunta tal cual (sin su tiempo): su respuesta de otro año es la
        // de esa misma URL.
        const sinTiempo = `${anio === null ? "ultimo" : "anio"} ${urlDatos({ ...p, medidas: [medida], eje: { tipo: "corte", tiempo: { anio: null, instante: null } } })}`;
        datos = {
          clave: ["datos", urlDatos(plegada ?? p)] as const, url, medida: p.medidas[0]!, anio, sinTiempo,
          fuera: fuera.length > 0 ? fuera : SIN_FUERA,
          sola,
          urlSola: fuera.length > 0 ? urlDatos(sola) : null,
          claveSola: urlDatos(plegadaSola ?? sola),
        };
      }
    } catch {
      datos = null; // una pregunta que el contrato no admite (un código con espacios): la ruta vieja
    }
  }
  // Sin saber aún dónde (la respuesta del mundo no ha llegado), se espera, como sin nivel del dato.
  const listo = !!req.codigo && dato.nivel !== null && donde !== null && fueraListo;
  return { req, consulta, datos, vieja, listo };
}

/**
 * La consulta de React Query de una petición del punto único. Por `/api/datos` con la clave única
 * `["datos", urlDatos(p)]` (§ 6 del plan), salvo un PUENTE con la ruta vieja mientras viva: el proxy de las
 * reasignaciones (`useProxyReasignacion`) y la reserva (esta misma rama sin `datos`, y la de Series) piden
 * `/api/indicadores` con la clave `["indicador", …]` (las Series desde D7 y las fuentes extra del mapa desde
 * D12 ya van por aquí, con esta misma consulta). Si esa clave ya tiene la respuesta, se usa esa y no se
 * pide nada; y lo que se pide por `/api/datos` se deja también en la clave vieja, ya en la forma de hoy.
 * Así ninguna vista pide más que hoy.
 */
export function consultaDelPlan(pl: PlanPeticion, qc: QueryClient) {
  // La clave vieja solo si la llenó OTRO (una fuente extra): lo que deja aquí el punto único no la elige. Y
  // nunca con miembros de otro nivel (D6b): la ruta vieja no los trae.
  const vieja = qc.getQueryData<IndicadorResponse>(pl.vieja.clave);
  const usaVieja = !pl.datos || (pl.datos.fuera.length === 0 && vieja !== undefined && !SEMBRADAS.has(vieja));
  if (usaVieja) {
    return {
      queryKey: pl.vieja.clave as unknown[],
      queryFn: () => fetchJSON<IndicadorResponse>(pl.vieja.url),
      staleTime: Infinity,
      enabled: pl.listo,
      retry: reintentarIndicador,
      retryDelay: esperaIndicador,
    };
  }
  const datos = pl.datos!;
  // Sin serie en el nivel: si otro año de la misma pregunta ya lo dijo, este año es lo mismo (sin pedir).
  const sinSerie = datos.anio !== null ? qc.getQueryData<SinSerie>(claveSinSerie(datos.sinTiempo)) : undefined;
  const yaSabida = sinSerie && datos.anio !== null ? sinSerieEnOtroAnio(sinSerie.respuesta, sinSerie.anio, datos.anio, datos.medida) : null;
  return {
    queryKey: datos.clave as unknown[],
    queryFn: async (): Promise<EntradaDatos | IndicadorResponse> => {
      // Un miembro de otro nivel que el servidor no sabe servir (400, 404) no deja la vista ni a los demás
      // miembros sin su dato: se pide sin él (y ese miembro, sin valor).
      const r = await pedirDatosDelPlan(datos);
      if (qc.getQueryData(pl.vieja.clave) === undefined) {
        // La clave vieja recibe lo del nivel pedido, sin los miembros de otro nivel: lo que da la ruta vieja.
        const convertida = aIndicadorResponse(r, pl.consulta, datos.fuera)!;
        SEMBRADAS.add(convertida);
        qc.setQueryData(pl.vieja.clave, convertida);
      }
      if (datos.anio !== null && !("error" in r) && sinSerieEnOtroAnio(r, datos.anio, datos.anio, datos.medida)) {
        qc.setQueryData<SinSerie>(claveSinSerie(datos.sinTiempo), { anio: datos.anio, respuesta: r });
      }
      return r;
    },
    ...(yaSabida ? { initialData: yaSabida } : {}),
    // Mientras llega, la misma pregunta con los miembros de otro nivel de antes (ver `reservaDe`).
    placeholderData: () => reservaDe(qc, datos),
    staleTime: Infinity,
    enabled: pl.listo,
    retry: reintentarIndicador,
    retryDelay: esperaIndicador,
  };
}

/**
 * Lo que dijo una respuesta «sin serie en el nivel» de una pregunta con año (`sinSerieEnOtroAnio`): la
 * guarda la caché de React Query, con la clave de la pregunta sin su tiempo. Así, al mover el año, lo que
 * no tiene serie en el nivel (los campos del Inspector de un municipio que el municipio no publica) no
 * vuelve a pedirse: la respuesta de ese año sale de la de otro, igual a la que daría el servidor.
 */
interface SinSerie {
  anio: number;
  respuesta: RespuestaDatos;
}
const claveSinSerie = (sinTiempo: string) => ["datos", "sin-serie", sinTiempo] as const;

/** La medida sin la frecuencia pedida (la de la etiqueta). */
function sinFrecuencia(m: MedidaPedida): MedidaPedida {
  const { frecuencia: _f, ...resto } = m;
  void _f;
  return resto;
}

/**
 * Las peticiones distintas (por clave de caché) y, para cada `reqs[i]`, el índice de
 * la suya. `useQueries` avisa de las claves repetidas, y dos ranuras (o una ranura y
 * el dato del mapa) pueden pedir exactamente lo mismo.
 */
export function peticionesUnicas(
  reqs: readonly IndicadorReq[],
  claves: readonly string[],
): { unicas: { req: IndicadorReq; clave: string }[]; indice: number[] } {
  const pos = new Map<string, number>();
  const unicas: { req: IndicadorReq; clave: string }[] = [];
  const indice = claves.map((clave, i) => {
    let j = pos.get(clave);
    if (j === undefined) {
      j = unicas.length;
      pos.set(clave, j);
      unicas.push({ req: reqs[i], clave });
    }
    return j;
  });
  return { unicas, indice };
}

// ─── Reasignaciones: suprimir el valor servidor de los padres compuestos ────────


const SIN_SUPRIMIDOS: ReadonlySet<string> = new Set();

/**
 * Los códigos (pelados, como los sirve la API) cuyo valor de servidor NO vale en esta
 * vista porque una reasignación vigente cambia su contenido: las CCAA/subregiones de
 * origen y destino y cualquier unidad virtual del nivel.
 *
 * Por qué hace falta aquí y no solo en el agregado (riesgo 1 del plan): con
 * `completar=1` el servidor devuelve el rollup de la CCAA hecho con la FK de la BD, y
 * `enriquecerConIndicadores` deja que el dato directo PISE al agregado cliente. Si solo
 * se corrigiera el agregado, La Rioja seguiría sin Burgos en todas las superficies que
 * enriquecen por su cuenta —Tabla (`useSlice`), comparación B (`useItemsB`), Series,
 * desglose (`nivelOtro="ccaa"`)—, no solo en el mapa. Quitándolo en la carga, todas
 * heredan la misma regla. Con `autocompletar` apagado la CCAA afectada queda sin valor:
 * es honesto, no hay observación de la CCAA con ese contenido.
 *
 * Una `VIR:` no existe en la BD y el servidor nunca la sirve; entra igualmente para que
 * ningún valor con ese código (p. ej. un caché viejo) pueda colarse.
 */
export function codigosSuprimidos(afectados: Afectados, nivel: string, hierarchy: Hierarchy): string[] {
  const delNivel = afectados.porNivel.get(nivel);
  if (!delNivel || delNivel.size === 0) return [];
  // Los niveles que se COMPONEN EN EL CLIENTE desde sus hijas con la pertenencia efectiva (las
  // comunidades, las subregiones): los dice la jerarquía (`nivelCompuestoEnCliente`, IND-65, NIV-62),
  // no una lista. Los padres con dato observado (provincia, país) se ajustan por delta (F2).
  const compuesto = nivelCompuestoEnCliente(nivel, hierarchy);
  return [...delNivel].filter((c) => compuesto || esVirtual(c)).sort();
}

/**
 * `codigosSuprimidos` del nivel con la jerarquía efectiva del escenario, como `Set`
 * estable (misma identidad mientras no cambie `suprimidosKey`). Exportado para que los
 * demás cargadores de valores por nivel (fuentes extra, combinaciones) apliquen
 * exactamente el mismo conjunto.
 */
export function useCodigosSuprimidos(nivel: string): {
  suprimidos: ReadonlySet<string>;
  suprimidosKey: string;
} {
  const { afectados, hierarchy } = useHierarchy();
  const lista = useMemo(() => codigosSuprimidos(afectados, nivel, hierarchy), [afectados, nivel, hierarchy]);
  const suprimidosKey = lista.join(",");
  const suprimidos = useMemo(
    () => (suprimidosKey === "" ? SIN_SUPRIMIDOS : new Set(suprimidosKey.split(","))),
    [suprimidosKey],
  );
  return { suprimidos, suprimidosKey };
}

/** `porUbic` sin las claves de `codigos`; el MISMO mapa si no quita nada. */
function sinCodigos<T>(porUbic: Map<string, T>, codigos: ReadonlySet<string>): Map<string, T> {
  let out: Map<string, T> | null = null;
  for (const c of codigos) {
    if (!porUbic.has(c)) continue;
    out ??= new Map(porUbic);
    out.delete(c);
  }
  return out ?? porUbic;
}

/** Aplica `sinCodigos` a cada valor de un mapa por clave de indicador; el MISMO mapa si
 *  ninguno cambia. */
function sinCodigosEnCada<V>(
  porClave: Map<string, V>,
  quitar: (v: V) => V,
): Map<string, V> {
  let out: Map<string, V> | null = null;
  for (const [k, v] of porClave) {
    const nuevo = quitar(v);
    if (nuevo === v) continue;
    out ??= new Map(porClave);
    out.set(k, nuevo);
  }
  return out ?? porClave;
}

/**
 * Quita los `codigos` de todo lo que viaja POR UBICACIÓN en unos datos de indicador:
 * valores, procedencias y, si los hay, fuente y alternativas de las claves combinadas.
 * Es el equivalente, para estos mapas anidados (clave de la ubicación → clave de la medida → …), de
 * `quitarCodigos` de `core/reasignacion.ts`. Devuelve el MISMO objeto si no quita nada:
 * sin reasignaciones (el caso común) no se rompe ninguna identidad aguas abajo.
 */
export function suprimirCodigos<D extends Omit<IndicadorData, "loading">>(
  datos: D,
  codigos: ReadonlySet<string>,
): D {
  if (codigos.size === 0) return datos;
  const byCodigo = sinCodigosEnCada(datos.byCodigo, (m) => sinCodigos(m, codigos));
  const procedenciaByCodigo = sinCodigosEnCada(datos.procedenciaByCodigo, (m) => sinCodigos(m, codigos));
  const fuentesByCodigo = datos.fuentesByCodigo
    ? sinCodigosEnCada(datos.fuentesByCodigo, (info) => {
        const fuente = sinCodigos(info.fuente, codigos);
        const alternativas = sinCodigos(info.alternativas, codigos);
        return fuente === info.fuente && alternativas === info.alternativas
          ? info
          : { ...info, fuente, alternativas };
      })
    : undefined;
  if (
    byCodigo === datos.byCodigo &&
    procedenciaByCodigo === datos.procedenciaByCodigo &&
    fuentesByCodigo === datos.fuentesByCodigo
  ) {
    return datos;
  }
  return {
    ...datos,
    byCodigo,
    procedenciaByCodigo,
    ...(fuentesByCodigo ? { fuentesByCodigo } : {}),
  };
}

/**
 * De las respuestas de N peticiones a los mapas por código de indicador que consumen
 * `enriquecerConIndicadores` y el resto. Pura; la comparten este hook y las Series
 * (`useSerieDato`, que hace lo mismo periodo a periodo).
 */
export function agruparRespuestas(
  reqs: IndicadorReq[],
  respuestas: Array<IndicadorResponse | undefined>,
): Omit<IndicadorData, "loading"> {
  const map = new Map<string, Map<string, number>>();
  const procs = new Map<string, Map<string, Procedencia>>();
  const lics = new Map<string, FlagsLicencia>();
  const periodos = new Map<string, string | null>();
  const resueltas = new Map<string, string | null>();
  const resoluciones = new Map<string, ResolucionFuente>();
  reqs.forEach((req, i) => {
    const data = respuestas[i];
    if (!data) return;
    // Todo se indexa por la clave EFECTIVA (`pib#normalizacion=per_capita,…`): con
    // el código pelado, la densidad y la población que hace de peso —las dos
    // `poblacion`— se pisaban en el mismo item. Sin dimensiones es el código de siempre.
    // Un operando de fórmula va a su RANURA (`claveDato`): el mismo indicador en otro
    // periodo o de otra fuente no pisa al de la cinta.
    const clave = claveDato(req);
    // El periodo SERVIDO manda sobre el pedido: la línea temporal pide un año
    // («2024») y una serie mensual lo sirve con su etiqueta («2024-M12»), que es a la
    // que hay que atar una edición hecha mirando ese dato.
    periodos.set(clave, data.periodo ?? req.periodo ?? null);
    if (data.resolucion) resoluciones.set(clave, data.resolucion);
    resueltas.set(clave, data.resolucion?.usada?.sourceId ?? data.licencia?.fuente ?? null);
    if (data.licencia && !esPermisiva(data.licencia)) {
      const l = data.licencia;
      lics.set(clave, {
        redistribuible: l.redistribuible, derivable: l.derivable, comercial: l.comercial,
        copyleft: l.copyleft, clasificacion: l.clasificacion,
      });
    }
    const porCodigo = new Map<string, number>();
    const porCodigoProc = new Map<string, Procedencia>();
    const poner = (c: string, obs: ObservacionUbicacion) => {
      porCodigo.set(c, obs.valor);
      // Todo lo que no es observación (reconstruido, repartido a las fronteras de la
      // época…) viaja con su procedencia; la observada es la ausencia.
      if (obs.procedencia && obs.procedencia.tipo !== "observado") porCodigoProc.set(c, obs.procedencia);
      else porCodigoProc.delete(c);
    };
    for (const obs of data.items) {
      // Con `entidad=1` (los niveles servidos, los países, las subregiones y las comunidades), SOLO
      // por la clave de su entidad (`id:N`), que es como nombra el mapa a sus unidades: el código
      // guardado (`US-CA`, `ESP`, el `09` de Cataluña) es de la fuente y chocaría con el de otro
      // nivel (la provincia `09` desplegada dentro de su comunidad). Una sola clave por fila
      // (NIV-20, IND-67). Dos filas de la misma entidad (la observada de un país y la repartida a las
      // fronteras de la época, guardada como `entidad:id:N`): gana la observada, como cuando el
      // mapa histórico casaba primero por ISO-3. Sin entidad, por su código, como siempre.
      if (obs.entidad_id == null) {
        poner(obs.clave.trim(), obs);
        continue;
      }
      const clave = claveDeEntidad(obs.entidad_id);
      const observada = !obs.procedencia || obs.procedencia.tipo === "observado";
      if (!porCodigo.has(clave) || (observada && porCodigoProc.has(clave))) poner(clave, obs);
    }
    map.set(clave, porCodigo);
    if (porCodigoProc.size > 0) procs.set(clave, porCodigoProc);
  });
  return {
    byCodigo: map, procedenciaByCodigo: procs, licenciasByCodigo: lics,
    periodoByCodigo: periodos, resolucionByCodigo: resoluciones, fuenteResueltaByCodigo: resueltas,
  };
}

/**
 * Enriquece `items` con los valores de indicador cargados (`byCodigo`, por ranura), poblando la
 * celda de cada uno (`claveDeRanura`, `Fila.valores`). Devuelve los items intactos si no hay
 * indicadores, y cada item intacto si nada de lo suyo cambia (su identidad, para los memos).
 *
 * Un valor casa con su fila por UNA clave: la del mapa (`id:N` de una unidad por su entidad, el
 * código de una que aún no ha migrado). Un agregado pintado entre unidades de otro nivel lleva su
 * prefijo (`AGG:<nivel>:<clave>`, una subregión agrupada) y casa por su clave (`codigoOficial`): la
 * de una entidad, que no choca con la de ningún otro nivel. Las comunidades dejaron de llevar un
 * prefijo propio con un código INE que sí chocaba (`08` de Castilla-La Mancha con el de
 * Barcelona): desde la fase 3 (C5a) se nombran y se piden por su entidad, y ya no hace falta decir
 * a qué nivel se pidieron los datos (NIV-20). El dato DIRECTO pisa así al agregado de sus hijos,
 * igual que en `agregarJerarquico`.
 *
 * `overrides` (clave de la ubicación → clave del campo → valor) son las ediciones de campo del escenario
 * activo (ver `lib/core/relaciones.ts`). Se aplican DESPUÉS del valor observado, así que
 * un campo editado —o recalculado por una relación— pisa al dato de BD en todas las
 * superficies de golpe: todas leen el valor de su celda.
 *
 * En el mapa histórico la polity se nombra por su clave (`id:N`, C3) y el dato de su entidad (el
 * observado o el repartido a las fronteras de la época, migración 143) llega indexado por ella
 * (`agruparRespuestas`): ya no hay un tercer código que probar por item (NIV-21).
 *
 * `periodoByCodigo` dice qué periodo se está mostrando de cada indicador: con él se
 * aplican las ediciones de ESE periodo (`pib@2015`) además de las sin periodo. Sin él
 * solo aplican las sin periodo, que es byte a byte lo que hacía antes.
 */
export function enriquecerConIndicadores<T extends Fila>(
  items: readonly T[],
  byCodigo: Map<string, Map<string, number>>,
  overrides?: Record<string, Record<string, number>>,
  procedenciaByCodigo?: Map<string, Map<string, Procedencia>>,
  /**
   * Licencia efectiva por código (dispersa: solo lo no permisivo). Se pega al item
   * junto al valor para que el núcleo puro decida con ella sin volver a preguntar.
   */
  licenciasByCodigo?: Map<string, FlagsLicencia>,
  periodoByCodigo?: Map<string, string | null>,
  /**
   * Con varias fuentes (`useDatoCombinado`): qué fuente aportó cada territorio de la
   * clave combinada. Se escribe en la `fuente` y el `porFuente` de su celda, y
   * la licencia de la celda pasa a ser la de ESA fuente, no la combinada de todas.
   */
  fuentesByCodigo?: Map<string, InfoFuentesClave>,
): T[] {
  const hayOverrides = !!overrides && Object.keys(overrides).length > 0;
  const periodoDe = periodoByCodigo ? (cod: string) => periodoByCodigo.get(cod) : undefined;
  // Sin nada que pegar, la MISMA lista (identidad estable para los memos; nadie la muta).
  if (byCodigo.size === 0 && !hayOverrides) return items as T[];
  // Lo de cada código, una vez por llamada y no por fila: la clave de su celda (la misma cadena en
  // todas las filas) y sus mapas.
  const entradas = [...byCodigo].map(([cod, porUbic]) => ({
    clave: claveDeRanura(cod),
    porUbic,
    proc: procedenciaByCodigo?.get(cod),
    info: fuentesByCodigo?.get(cod),
    lic: licenciasByCodigo?.get(cod),
  }));
  return items.map((item) => {
    const codigo = item.clave.trim();
    const oficial = codigoOficial(codigo);
    // Las celdas de la fila, copiadas al primer cambio (`EditorValores`). El origen parte del que
    // ya trae el item (p. ej. un agregado de CCAA que `agregar()` marcó) y se pisa con el del dato
    // que llega de BD, para que la regla «el dato directo gana» valga también para la etiqueta.
    const editor = EditorValores.de(item);
    // Un padre AJUSTADO por una reasignación (`item.reasignacion`, ver
    // `ajustarPorReasignacion`) ya lleva sus indicadores recompuestos a partir del valor
    // del servidor; si el visor volviera a aplicar «el dato directo gana», la provincia
    // que recibió un municipio recuperaría su cifra oficial en su propia vista mientras
    // la CCAA de arriba sumaría la ajustada. Las celdas con valor que el item ya trae, y las que
    // el ajuste QUITÓ (`reasignacion.claves`: ya no tienen valor pero tampoco vale el oficial),
    // se respetan; las demás (los `extra` del Inspector) se completan como siempre. Los overrides
    // del escenario siguen mandando después.
    const ajustado = !!item.reasignacion;
    for (const { clave, porUbic, proc, info, lic: licCodigo } of entradas) {
      // Las QUITADAS (`reasignacion.claves`) también: ya no hay valor en el item, pero
      // el oficial tampoco vale para un padre cuyo contenido ha cambiado.
      if (ajustado && (numeroDe(item, clave) !== undefined || item.reasignacion!.claves?.includes(clave))) {
        continue;
      }
      // El código con el que casó: el literal o el oficial.
      let casado: string | null = codigo;
      if (!porUbic.has(casado)) casado = oficial !== codigo && porUbic.has(oficial) ? oficial : null;
      if (casado === null) continue;
      const campos: Partial<Celda> = { v: porUbic.get(casado)!, origen: proc?.get(casado) ?? OBSERVADO };
      const id = info?.fuente.get(casado);
      const lic = info && id ? info.licencias[id] : licCodigo;
      if (lic && !esPermisiva(lic)) campos.licencia = lic;
      // Con varias fuentes, la licencia es la de la que aportó: si es permisiva, la de antes se va.
      else if (info && celdaDe(item, clave)?.licencia) campos.licencia = undefined;
      if (info && id) {
        campos.fuente = id;
        const alt = info.alternativas.get(casado);
        if (alt) campos.porFuente = alt;
      }
      editor.cambiar(clave, campos);
    }
    const ov = overrides?.[codigo] ?? (oficial !== codigo ? overrides?.[oficial] : undefined);
    if (ov) {
      // Las ranuras de las fórmulas leen la edición de SU indicador en SU periodo.
      for (const [ranura, v] of Object.entries(overridesDeRanuras(ov, byCodigo.keys(), periodoDe))) {
        editor.cambiar(claveDeRanura(ranura), { v });
      }
      // Un valor editado ya no es de ninguna fuente: ni su trama ni lo que publican las demás.
      for (const [cod, v] of Object.entries(overridesDeUbicacion(ov, periodoDe))) {
        editor.cambiar(claveDeRanura(cod), { v, fuente: undefined, porFuente: undefined });
      }
    }
    return conValores(item, editor.valores());
  });
}

/**
 * Overrides de campo de una simulación, listos para `enriquecerConIndicadores`. Es el
 * punto ÚNICO que traduce «escenario activo» → ediciones de indicador, para que ninguna
 * superficie se olvide de aplicarlas. Devuelve el mismo objeto vacío estable cuando no
 * hay nada que aplicar (identidad estable = no invalida memos).
 */
const SIN_OVERRIDES: Record<string, Record<string, number>> = {};

export function useOverridesIndicador(): Record<string, Record<string, number>> {
  const activeVersionId = useAppStore((s) => s.activeVersionId);
  const simVersions = useAppStore((s) => s.simVersions);
  return useMemo(() => {
    if (activeVersionId === "real") return SIN_OVERRIDES;
    // `?.`: un store de prueba (o a medio montar) sin el slice de versiones.
    const v = simVersions?.find((x) => x.id === activeVersionId);
    return v && Object.keys(v.indicadores).length > 0 ? v.indicadores : SIN_OVERRIDES;
  }, [activeVersionId, simVersions]);
}
