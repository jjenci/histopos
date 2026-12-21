// ─────────────────────────────────────────────────────────────────────────────
// Asentamientos como PUNTOS: de dónde sale el color de cada uno, qué trozo del mapa
// se pide y qué cuenta su ficha.
//
// Núcleo puro (sin React ni MapLibre), como `frontera.ts` o `tooltip.ts`: las tres
// decisiones son de producto y se prueban solas.
//
// LA DECISIÓN QUE IMPORTA. Un punto se colorea con el dato activo, igual que un
// polígono. Pero casi ningún dato se publica por asentamiento: el paro es municipal,
// el PIB es de un país. Así que el color se resuelve EN CASCADA —el dato propio del
// asentamiento si existe y, si no, el del territorio más pequeño que lo contenga y que
// el mapa esté pintando— y el punto DICE cuál de las dos cosas es: un valor heredado
// se dibuja como anillo, no como disco. Pintar una aldea con el paro de su municipio
// es una afirmación; lo que no puede ser es pasar por un dato de la aldea.
// ─────────────────────────────────────────────────────────────────────────────

import { roundBbox, type BBox } from "@/lib/core/bbox";
import { codigoOficial, esAgregado } from "@/lib/core/ambito";
import { NO_DATA_GRIS } from "@/lib/colors";
import { interpolador, posicionEnDominio } from "@/lib/map/rampas";
import { getDescriptor } from "@/lib/core/metrics";
import { indicadorAgg } from "@/lib/core/indicadores";
import type { QueryMetric } from "@/lib/store/types";
import type { MedidaPedida } from "@/lib/core/datos";
import type { ContenidoFicha, FilaFicha, VigenciaFicha } from "@/lib/core/tooltip";
import { textoVigencia, labelPrecision } from "@/lib/core/tooltip";
import { EJE_HIST_RESERVA, textoAnio } from "@/lib/core/historico";
import { t, type Locale } from "@/lib/i18n";
import { formatearNumero } from "@/lib/i18n/formato";

/**
 * Desde qué año se pintan los asentamientos SIN fecha de fundación.
 *
 * Un asentamiento del que no se sabe cuándo nació tiene una vigencia que empieza en
 * -infinito y casa con cualquier año: sin un corte, el mapa del año 45 a. C. enseñaba
 * Móstoles. Es el mismo problema que llevó a excluir las lindes sin fecha del mapa
 * histórico (`getGeomPaisesHist`), pero aquí excluirlos siempre vaciaría el mapa de
 * hoy: los 145.818 núcleos del Nomenclátor no tienen fecha y existen.
 *
 * La convención: a partir de 1900 se dan por existentes, marcados como «sin fecha»;
 * antes, no se dibujan. Es una convención declarada, no un dato, y por eso la ficha
 * del punto lo dice.
 */
export const ANIO_DESDE_SIN_FECHA = 1900;

/**
 * Cuántos años DESPUÉS del mapa puede ser la cifra de población de un asentamiento
 * cuando no tiene ninguna anterior.
 *
 * Muchas ciudades solo tienen en Wikidata cifras recientes (Madrid, una de 2024): sin
 * margen, el mapa de 2020 las dejaba sin población mientras sus vecinas con censo de
 * 2020 la tenían. Con él, Madrid sale en 2020 con «dato de 2024»; en 1950 no, porque
 * pintar la cifra de hoy en 1950 sería inventarla. Convención declarada: la ficha
 * siempre dice el año.
 */
export const MARGEN_POBLACION_POSTERIOR = 25;

/**
 * La población PROPIA de un punto como dato (fase 4, D13b): la serie de población total que se
 * publica por asentamiento, en el nivel del dato de los asentamientos. El punto la pide a la ruta
 * general (`/api/datos`, `regla=vigente`) como cualquier otro dato; `esPoblacionTotal` decide con
 * ella si el dato activo es esa misma población.
 */
export const MEDIDA_POBLACION_PROPIA = { indicador: "poblacion", dimensiones: { normalizacion: "total" } } as const satisfies MedidaPedida;
export const NIVEL_DATO_PUNTOS = "asentamiento";

/**
 * Los años de la cinta del tiempo con el mapa por asentamientos.
 *
 * Los asentamientos tienen fecha propia, así que con puntos la cinta mueve el año del
 * mapa aunque las fronteras sean las de hoy. Hasta 1500 va siglo a siglo desde el 3000
 * a. C. (Pleiades y Wikidata fechan por periodos y siglos; un año suelto no añade
 * nada), y después década a década, como el eje de reserva del mapa histórico.
 * Un año negativo es un año antes de Cristo tal cual (`fechaPostgres`, `textoAnio`).
 * Es el mismo eje de reserva, que ya empieza en el 3000 a. C.
 */
export const EJE_ASENTAMIENTOS: readonly number[] = EJE_HIST_RESERVA;

/** Cómo se dibuja el mapa: territorios como áreas o asentamientos como puntos. */
export type Representacion = "areas" | "puntos";

export function esRepresentacion(v: unknown): v is Representacion {
  return v === "areas" || v === "puntos";
}

/**
 * La población de un punto: la de su serie en el año del mapa (un dato de `/api/datos`, D13b) o, sin
 * serie, la única cifra de su fuente (`useAsentamientos`).
 */
export interface PoblacionPunto {
  /** La del año del mapa si la fuente da serie; si no, su única cifra. */
  poblacion: number | null;
  /** Año de `poblacion` (sin año 0: −44 es el 44 a. C.). `null` = la vigente de la fuente. */
  poblacion_anyo: number | null;
}

export function poblacionPunto(poblacion: number | null, anio: number | null): PoblacionPunto {
  return { poblacion, poblacion_anyo: anio };
}

/**
 * Las `properties` de cada punto del mapa (`useAsentamientos`): las de `/api/asentamientos` con la
 * población ya casada (`PoblacionPunto`).
 */
export interface PropsPunto extends PoblacionPunto {
  /** Código canónico del asentamiento (`ine_entidad_poblacion:28079000101`, `wikidata:Q2807`…). */
  clave: string;
  nombre: string;
  clase: string;
  /** La etiqueta de su clase en el idioma pedido (`geo.clase_asentamiento`); `null` = sin clase conocida. */
  clase_etiqueta: string | null;
  /** Zoom mínimo al que aparece: cuanto menor, más importante. */
  rango: number;
  /**
   * Las unidades que lo contienen en la cartografía pintada, por su clave (`id:N`), de la más honda a
   * la raíz (`geo.contenedores_de`, fase 6, H10). Ni nivel ni nombre: solo dónde buscar su color.
   */
  contenedores: string[];
  vigencia_desde: string | null;
  vigencia_hasta: string | null;
  precision: string | null;
  /** No se sabe cuándo se fundó (ver `ANIO_DESDE_SIN_FECHA`). */
  sin_fecha: boolean;
  fuentes: string[];
}

/** Lo que `colorearPuntos` añade para que el mapa pinte sin volver a calcular nada. */
export interface PropsPuntoPintado extends PropsPunto {
  color: string;
  /** Código del que salió el color: el propio o el de un contenedor. `null` = sin dato. */
  origen: string | null;
  /** El color es de un territorio que lo contiene, no del asentamiento. */
  heredado: boolean;
  sin_dato: boolean;
}

export type PuntoFeature<P = PropsPunto> = GeoJSON.Feature<GeoJSON.Point, P>;
export type PuntosFC<P = PropsPunto> = GeoJSON.FeatureCollection<GeoJSON.Point, P> & {
  meta?: MetaPuntos;
};

export interface MetaPuntos {
  /** Había más asentamientos en el encuadre de los que se sirven. */
  truncado: boolean;
  limite: number;
}

/**
 * Los códigos por los que un punto puede encontrar color, del más propio al más lejano: su
 * clave y las de sus contenedores, de la más honda a la raíz (fase 6, H10: sin saber de qué
 * nivel es cada una). Un contenedor que el mapa pinta agrupado lo nombra con su código de
 * agregado, y eso lo resuelve `colorDePunto` con `agrupadosDe`.
 */
export function candidatosDeColor(p: Pick<PropsPunto, "clave" | "contenedores">): string[] {
  return [p.clave, ...p.contenedores];
}

/**
 * El mapa `código → color` que hay dentro de una expresión `match` de MapLibre.
 *
 * Los polígonos se colorean con `["match", ["get","clave"], c1, color1, …, resto]`
 * (ver `lib/colors.ts`), una por modo de mapa. Leer el color de AHÍ, y no volver a
 * calcularlo por modo, es lo que garantiza que un punto y el polígono que lo contiene
 * no puedan salir de dos colores, y que un modo de mapa nuevo coloree también los
 * puntos sin tocar este archivo.
 */
export function coloresDeMatch(expr: unknown): Map<string, string> {
  const m = new Map<string, string>();
  if (!Array.isArray(expr) || expr[0] !== "match") return m;
  // [0] "match", [1] la entrada, pares (etiqueta, salida)…, y el último es el resto.
  for (let i = 2; i + 1 < expr.length; i += 2) {
    const etiqueta = expr[i];
    const salida = expr[i + 1];
    if (typeof salida !== "string") continue;
    if (typeof etiqueta === "string") m.set(etiqueta, salida);
    else if (Array.isArray(etiqueta)) for (const e of etiqueta) if (typeof e === "string") m.set(e, salida);
  }
  return m;
}

/**
 * ¿El dato es un TOTAL de su territorio (población, PIB, votos, censo)?
 *
 * Un total no se hereda: la población de España no es la de Madrid, ni los votos de
 * una provincia los de cada pueblo. Una tasa, un porcentaje o una media sí admiten la
 * aproximación (el paro de un municipio dice algo de sus núcleos), y se heredan
 * diciéndolo. La regla es la misma que decide cómo se agregan al subir de nivel:
 * `indicadorAgg` para los indicadores y la `agregacion` del descriptor electoral.
 */
export function esTotalPorTerritorio(m: QueryMetric | null | undefined): boolean {
  if (!m) return false;
  if (m.kind === "indicador") return indicadorAgg(m.codigo, m.dimensiones).modo === "suma";
  return getDescriptor(m).agregacion === "suma";
}

/**
 * ¿El dato es la población TOTAL? Es el único total que un asentamiento tiene como
 * propio (`poblacion` de la fuente), así que con él cada punto lleva el suyo.
 */
export function esPoblacionTotal(m: QueryMetric | null | undefined): boolean {
  if (!m || m.kind !== "indicador" || m.codigo !== MEDIDA_POBLACION_PROPIA.indicador) return false;
  const norm = m.dimensiones?.normalizacion;
  return !norm || norm === "total";
}

/**
 * Color de la población PROPIA de cada punto, en escala logarítmica, con la rampa
 * secuencial del dato (`pasos`: la por defecto del tema o la de su color, `rampas.ts`).
 *
 * Logarítmica porque los puntos van de aldeas de 50 habitantes a ciudades de 20
 * millones: en lineal, todo lo que no es una metrópoli saldría del mismo color. La
 * escala es la de los puntos del encuadre, no la de los territorios: del más pequeño
 * (primer paso) al más grande (último).
 */
export function coloresPoblacionPropia(fc: PuntosFC, pasos: readonly string[]): Map<string, string> {
  const valores: Array<[string, number]> = [];
  for (const f of fc.features) {
    const v = f.properties.poblacion;
    if (v != null && v > 0) valores.push([f.properties.clave, Math.log10(v)]);
  }
  const m = new Map<string, string>();
  if (valores.length === 0) return m;
  let min = Infinity, max = -Infinity;
  for (const [, v] of valores) { min = Math.min(min, v); max = Math.max(max, v); }
  const color = interpolador(pasos);
  for (const [codigo, v] of valores) m.set(codigo, color(posicionEnDominio(v, [min, max])));
  return m;
}

/**
 * Las unidades que el mapa pinta AGRUPADAS (un padre colapsado: `AGG:<nivel>:<clave>`), por su
 * código oficial: con ellas un punto hereda el color de la comunidad agrupada entre provincias sin
 * saber de qué nivel es.
 */
export function agrupadosDe(colores: ReadonlyMap<string, string>): Map<string, string> {
  const out = new Map<string, string>();
  for (const k of colores.keys()) if (esAgregado(k)) out.set(codigoOficial(k), k);
  return out;
}

/**
 * Resuelve el color de un punto contra los colores de lo que el mapa está pintando.
 * Con `heredar = false` (el dato es un total) solo vale el color PROPIO del punto.
 * `agrupados` (`agrupadosDe`): cada candidato vale también por su unidad agrupada.
 */
export function colorDePunto(
  p: PropsPunto,
  colores: ReadonlyMap<string, string>,
  heredar = true,
  agrupados: ReadonlyMap<string, string> = agrupadosDe(colores),
): Pick<PropsPuntoPintado, "color" | "origen" | "heredado" | "sin_dato"> {
  for (const codigo of heredar ? candidatosDeColor(p) : [p.clave]) {
    const color = colores.get(codigo);
    if (color) {
      return { color, origen: codigo, heredado: codigo !== p.clave, sin_dato: false };
    }
    const agrupada = heredar ? agrupados.get(codigo) : undefined;
    const deLaAgrupada = agrupada ? colores.get(agrupada) : undefined;
    if (agrupada && deLaAgrupada) return { color: deLaAgrupada, origen: agrupada, heredado: true, sin_dato: false };
  }
  return { color: NO_DATA_GRIS, origen: null, heredado: false, sin_dato: true };
}

/** Los puntos con su color ya resuelto, listos para una capa `circle`. */
export function colorearPuntos(
  fc: PuntosFC,
  colores: ReadonlyMap<string, string>,
  heredar = true,
): PuntosFC<PropsPuntoPintado> {
  const agrupados = agrupadosDe(colores);
  return {
    type: "FeatureCollection",
    features: fc.features.map((f) => ({
      ...f,
      properties: { ...f.properties, ...colorDePunto(f.properties, colores, heredar, agrupados) },
    })),
  };
}

/**
 * Las propiedades de un punto tal como las devuelve MapLibre en un evento.
 *
 * No son las que se le dieron: MapLibre serializa listas y objetos a texto JSON (las
 * `fuentes` llegan como `'["ign_cnig_nomenclator"]'`) y puede omitir los nulos. Esto
 * las devuelve a su forma, para que quien reciba el hover no tenga que saberlo.
 */
/** Una lista de textos tal como la devuelve MapLibre: la lista misma o su JSON (un texto suelto, él solo). */
function listaDeTextos(v: unknown): string[] {
  if (Array.isArray(v)) return v.filter((x): x is string => typeof x === "string");
  if (typeof v !== "string") return [];
  try {
    const parsed: unknown = JSON.parse(v);
    if (Array.isArray(parsed)) return parsed.filter((x): x is string => typeof x === "string");
  } catch {
    // No es JSON: un texto suelto.
  }
  return [v];
}

export function propsDeFeaturePunto(raw: Record<string, unknown>): PropsPuntoPintado {
  const txt = (v: unknown): string | null => (typeof v === "string" && v !== "" ? v : null);
  const num = (v: unknown): number | null => (typeof v === "number" && Number.isFinite(v) ? v : null);
  return {
    clave: String(raw.clave ?? ""),
    nombre: txt(raw.nombre) ?? String(raw.clave ?? ""),
    clase: txt(raw.clase) ?? "",
    clase_etiqueta: txt(raw.clase_etiqueta),
    ...poblacionPunto(num(raw.poblacion), num(raw.poblacion_anyo)),
    rango: num(raw.rango) ?? 13,
    contenedores: listaDeTextos(raw.contenedores),
    vigencia_desde: txt(raw.vigencia_desde),
    vigencia_hasta: txt(raw.vigencia_hasta),
    precision: txt(raw.precision),
    sin_fecha: raw.sin_fecha === true,
    fuentes: listaDeTextos(raw.fuentes),
    color: txt(raw.color) ?? NO_DATA_GRIS,
    origen: txt(raw.origen),
    heredado: raw.heredado === true,
    sin_dato: raw.sin_dato === true,
  };
}

// ── Qué trozo del mapa se pide ───────────────────────────────────────────────

/** Zoom entero con el que se pregunta: `rango <= zoom` en el servidor. */
export function zoomDePuntos(zoom: number): number {
  if (!Number.isFinite(zoom)) return 0;
  return Math.max(0, Math.min(22, Math.floor(zoom)));
}

/**
 * Paso de la rejilla a la que se redondea el encuadre, en grados.
 *
 * Se parte por la mitad con cada nivel de zoom, como las teselas: así un paneo
 * pequeño cae en la misma celda y reutiliza la respuesta cacheada, a cualquier
 * escala. Con una rejilla fija (la de las secciones es de 0,05°) el mapa del mundo
 * pediría miles de celdas distintas y el de una calle, siempre la misma.
 */
export function rejillaDeZoom(zoom: number): number {
  return 90 / 2 ** zoomDePuntos(zoom);
}

/** El encuadre que se pide para unos límites de viewport: redondeado y dentro del mundo. */
export function bboxDePuntos(bounds: BBox, zoom: number): BBox {
  const [o, s, e, n] = roundBbox(bounds, rejillaDeZoom(zoom));
  // Un mapa muy alejado enseña más de una vuelta al mundo: se pide una sola.
  if (e - o >= 360) return [-180, Math.max(-90, s), 180, Math.min(90, n)];
  return [Math.max(-180, o), Math.max(-90, s), Math.min(180, e), Math.min(90, n)];
}

// ── La ficha de un punto ─────────────────────────────────────────────────────

/** Prefijo con el que la ficha de hover distingue un punto de un territorio. */
export const PREFIJO_FICHA_PUNTO = "punto:";

/**
 * La etiqueta de la clase de un punto: la que sirve la BD con el punto (`geo.clase_asentamiento`, en su
 * idioma; fase 6, H10) o, sin ella, la genérica «Asentamiento».
 */
export function etiquetaClase(p: Pick<PropsPunto, "clase_etiqueta">, locale: Locale = "es"): string {
  return p.clase_etiqueta ?? t("nucleo.puntos.clase.asentamiento", undefined, locale);
}

function vigenciaDePunto(p: PropsPunto): VigenciaFicha | null {
  if (!p.vigencia_desde && !p.vigencia_hasta) return null;
  return { desde: p.vigencia_desde, hasta: p.vigencia_hasta, precision: p.precision };
}

/**
 * La ficha de un asentamiento.
 *
 * `contenedor` es la ficha —ya construida por quien pinta el mapa— del territorio del
 * que el punto heredó el color. Se REUTILIZAN sus filas en vez de volver a resolver
 * el dato: es la única forma de que la ficha del punto no pueda decir un valor distinto
 * del color que lleva. El aviso dice de quién es ese valor.
 */
export function fichaDePunto(
  p: PropsPuntoPintado,
  contenedor: ContenidoFicha | null,
  opts: {
    /** Etiqueta del dato activo cuando es un TOTAL (no se hereda): lo dice el aviso. */
    datoTotal?: string | null;
    /** El color del punto es su población propia: la fila se destaca. */
    poblacionPropia?: boolean;
  } = {},
  locale: Locale = "es",
): ContenidoFicha {
  const filas: FilaFicha[] = [];
  const vigencia = vigenciaDePunto(p);
  if (vigencia && !p.sin_fecha) {
    filas.push({
      label: t("nucleo.puntos.vigencia", undefined, locale),
      valor: textoVigencia(vigencia, locale),
      nota: vigencia.precision
        ? t("nucleo.puntos.precision", { precision: labelPrecision(vigencia.precision, locale) }, locale)
        : undefined,
    });
  } else if (p.sin_fecha) {
    filas.push({
      label: t("nucleo.puntos.vigencia", undefined, locale),
      valor: vigencia?.hasta ? `? → ${vigencia.hasta}` : t("nucleo.puntos.fundacionDesconocida", undefined, locale),
      nota: t("nucleo.puntos.sinFundacion", { anio: ANIO_DESDE_SIN_FECHA }, locale),
    });
  }
  if (p.poblacion != null) {
    const propia = opts.poblacionPropia && !p.sin_dato;
    filas.push({
      label: t("nucleo.puntos.poblacion", undefined, locale),
      valor: formatearNumero(Math.round(p.poblacion), undefined, locale),
      // De qué año es: con el mapa en 1950, una cifra de 1940 o la de hoy no se leen igual.
      nota:
        p.poblacion_anyo != null
          ? t("nucleo.puntos.datoDe", { anio: textoAnio(p.poblacion_anyo, locale) }, locale)
          : t("nucleo.puntos.cifraActual", undefined, locale),
      ...(propia ? { destacada: true, color: p.color } : {}),
    });
  }
  const extra: FilaFicha[] = [];
  if (contenedor) {
    // Cada fila dice de quién es el valor: sin esto, «Paro registrado: 9.812» bajo el
    // nombre de una aldea se leía como el paro de la aldea.
    const deQuien = (f: FilaFicha): FilaFicha => ({
      ...f,
      nota: f.nota
        ? t("nucleo.puntos.deContenedorNota", { titulo: contenedor.titulo, nota: f.nota }, locale)
        : t("nucleo.puntos.deContenedor", { titulo: contenedor.titulo }, locale),
    });
    filas.push(...contenedor.filas.map(deQuien));
    extra.push(...contenedor.extra.map(deQuien));
  }
  if (p.fuentes.length > 0) extra.push({ label: t("nucleo.puntos.fuentes", undefined, locale), valor: p.fuentes.join(", ") });

  let aviso: string | undefined;
  if (p.sin_dato && opts.datoTotal) {
    aviso = t("nucleo.puntos.avisoTotal", { dato: opts.datoTotal }, locale);
  } else if (p.sin_dato) {
    aviso = t("nucleo.puntos.avisoSinDato", undefined, locale);
  } else if (p.heredado && contenedor) {
    aviso = t("nucleo.puntos.avisoHeredado", { titulo: contenedor.titulo, subtitulo: contenedor.subtitulo }, locale);
  }
  return {
    titulo: p.nombre,
    subtitulo: `${etiquetaClase(p, locale)} · ${p.clave}`,
    filas,
    extra,
    aviso,
  };
}
