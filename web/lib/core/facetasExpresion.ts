/**
 * El selector de EXPRESIÓN por ejes («facetas»): un desplegable por dimensión en vez
 * de una lista plana de combinaciones.
 *
 * ── Por qué ──────────────────────────────────────────────────────────────────
 * El PIB tiene una veintena de expresiones (normalización × conversión × precios ×
 * año base × moneda × frecuencia × referencia) y el selector las listaba todas en un
 * solo `<select>`. Lo que la gente sabe decir es «per cápita, en PPA, a precios
 * constantes»: un valor por eje.
 *
 * ── Las reglas ───────────────────────────────────────────────────────────────
 *   · Se enseñan los ejes que toman al menos dos valores en el indicador, contando la
 *     AUSENCIA de la clave como un valor más («ambos sexos», «sin año base»). Un eje
 *     con un único valor no ofrece nada que elegir y no sale.
 *   · Elegir un valor nunca compone una combinación que no existe: salta a la
 *     expresión EXISTENTE más cercana (`elegirExpresion`). Así no hay callejones sin
 *     salida y toda expresión se alcanza. El precio es que un clic puede mover varios
 *     ejes (no hay «base 2021» a tipo de cambio de mercado: elegirla pasa a PPA); por
 *     eso el selector enseña siempre el rótulo resultante.
 *   · Una opción cuyas expresiones no publican en el nivel activo sale deshabilitada
 *     con su motivo, en el mismo registro que las fuentes (`fuentesCombinables`).
 *   · Con una fuente elegida, una opción que esa fuente no publica lleva una NOTA
 *     («no la publica «Maddison Project»») pero sigue habilitada: la fuente es una
 *     preferencia, no un filtro (`lib/core/expresionesFuente.ts`).
 *
 * Nada de esto toca la CLAVE de un dato: lo que se emite son las `dimensiones`
 * exactas de una expresión del catálogo, como hacía el desplegable plano, así que la
 * URL, los escenarios y `claveEfectiva` no cambian.
 */

import type { IndicadorExpresion, VocabularioDimensiones } from "@/lib/types";
import type { Dimensiones } from "./claveIndicador";
import { claveDimensiones } from "./etiquetaIndicador";
import { expresionCasa } from "./ejeTiempo";
import { indiceVocabulario, nombreAusencia, nombreEje, nombreValor, ordenarEjes } from "./rotuloExpresion";
import { t, type Locale } from "@/lib/i18n";

/**
 * Valor de una opción que significa «la expresión NO lleva esta clave». Nunca sale en
 * unas `dimensiones`; solo vive en el `value` de un `<option>`.
 */
export const AUSENTE = "__sin__";

export interface OpcionFaceta {
  /** Valor crudo de la dimensión, o `AUSENTE`. */
  valor: string;
  etiqueta: string;
  activa: boolean;
  /** Presente = deshabilitada, y por qué. */
  motivo?: string;
  /** Presente = habilitada, pero con algo que saber (la fuente elegida no la publica). */
  nota?: string;
}

export interface Faceta {
  eje: string;
  nombre: string;
  opciones: OpcionFaceta[];
}

export interface EstadoFacetas {
  /** Vacío = no hay nada que elegir (una sola expresión): no se pinta el selector. */
  facetas: Faceta[];
  /** La expresión que se está mirando: la elegida, o la de defecto en automática. */
  actual: IndicadorExpresion | null;
  /** `dimensiones` nulas: el servidor sirve la expresión por defecto. */
  automatica: boolean;
  /** Unas dimensiones que no casan con ninguna expresión del catálogo (un escenario viejo). */
  huerfana: boolean;
}

/** Contexto de una consulta de facetas, el mismo para pintar y para elegir. */
export interface ContextoFacetas {
  expresiones: readonly IndicadorExpresion[];
  vocabulario: VocabularioDimensiones;
  /** Nivel activo; `null` = no se deshabilita nada por cobertura. */
  nivel?: string | null;
  /** El nombre de ese nivel para el texto (D14: el declarado); sin él, la clave, como siempre. */
  nombreNivel?: string | null;
  /** `indicador.expresion_defecto`: para casar unas dimensiones parciales como el servidor. */
  expresionDefecto?: Readonly<Record<string, string | null>> | null;
  /**
   * Claves (`IndicadorExpresion.clave`) de las expresiones que publica la fuente
   * elegida (`clavesPublicadas`). `null`/ausente = fuente automática: no se anota nada.
   */
  publicadas?: ReadonlySet<string> | null;
  /** Nombre de esa fuente, para la nota. */
  nombreFuente?: string | null;
}

/** ¿Hay una fuente elegida con expresiones conocidas? */
const conFuente = (ctx: ContextoFacetas): ctx is ContextoFacetas & { publicadas: ReadonlySet<string> } =>
  !!ctx.publicadas && ctx.publicadas.size > 0;

const valorEn = (dims: Dimensiones | null | undefined, eje: string): string => dims?.[eje] ?? AUSENTE;

function publicaEn(e: IndicadorExpresion, nivel: string | null | undefined): boolean {
  return !!nivel && e.niveles.some((n) => n.nivel === nivel && n.periodos.length > 0);
}

/** Los ejes que se enseñan, en el orden del vocabulario. */
export function ejesFaceta(
  expresiones: readonly IndicadorExpresion[],
  vocabulario: VocabularioDimensiones,
): string[] {
  if (expresiones.length <= 1) return [];
  const claves = new Set(expresiones.flatMap((e) => Object.keys(e.dimensiones)));
  const conEleccion = [...claves].filter(
    (eje) => new Set(expresiones.map((e) => valorEn(e.dimensiones, eje))).size >= 2,
  );
  return ordenarEjes(conEleccion, vocabulario);
}

/**
 * La expresión del catálogo que se está mirando. Exacta si la hay; si no, la que el
 * servidor serviría para esas dimensiones (unas parciales, con el defecto del
 * indicador rellenando el resto: `expresionCasa`, espejo de `condDimensiones`).
 */
export function expresionActual(
  ctx: ContextoFacetas,
  dims: Dimensiones | null | undefined,
): IndicadorExpresion | null {
  const { expresiones } = ctx;
  if (!dims) return expresiones[0] ?? null;
  const clave = claveDimensiones(dims);
  return (
    expresiones.find((e) => claveDimensiones(e.dimensiones) === clave) ??
    expresiones.find((e) => expresionCasa(e.dimensiones, dims, ctx.expresionDefecto)) ??
    null
  );
}

function ordenarValores(eje: string, valores: Set<string>, vocab: VocabularioDimensiones): string[] {
  const porValor = indiceVocabulario(vocab).get(eje)?.porValor;
  const puesto = (v: string) => porValor?.get(v)?.orden ?? Number.MAX_SAFE_INTEGER;
  const presentes = [...valores].filter((v) => v !== AUSENTE);
  presentes.sort((a, b) => puesto(a) - puesto(b) || a.localeCompare(b));
  // La ausencia primero: es la forma «a secas» (ambos sexos, sin año base, principal).
  return valores.has(AUSENTE) ? [AUSENTE, ...presentes] : presentes;
}

/** Qué ejes, qué opciones y cuál está activa, para unas dimensiones dadas. */
export function facetasDe(
  ctx: ContextoFacetas,
  dimsActuales: Dimensiones | null | undefined,
  locale: Locale = "es",
): EstadoFacetas {
  const { expresiones, vocabulario, nivel } = ctx;
  const automatica = !dimsActuales;
  const actual = expresionActual(ctx, dimsActuales);
  const huerfana = !automatica && actual === null;
  const ejes = ejesFaceta(expresiones, vocabulario);
  if (ejes.length === 0) return { facetas: [], actual, automatica, huerfana };

  const mostradas: Dimensiones = actual?.dimensiones ?? dimsActuales ?? {};
  // Si NADA publica en el nivel (un dato que se reconstruye desde abajo) no se
  // deshabilita nada: todas las opciones estarían igual de vacías.
  const hayNivel = !!nivel && expresiones.some((e) => publicaEn(e, nivel));

  const facetas = ejes.map((eje): Faceta => {
    const valores = new Set(expresiones.map((e) => valorEn(e.dimensiones, eje)));
    const activo = valorEn(mostradas, eje);
    const opciones = ordenarValores(eje, valores, vocabulario).map((valor): OpcionFaceta => {
      const activa = valor === activo;
      const sinNivel =
        hayNivel && !activa && !expresiones.some((e) => valorEn(e.dimensiones, eje) === valor && publicaEn(e, nivel));
      const sinFuente =
        !sinNivel && !activa && conFuente(ctx) &&
        !expresiones.some((e) => valorEn(e.dimensiones, eje) === valor && ctx.publicadas.has(e.clave));
      return {
        valor,
        etiqueta: valor === AUSENTE ? nombreAusencia(eje, vocabulario, locale) : nombreValor(eje, valor, vocabulario, locale),
        activa,
        ...(sinNivel ? { motivo: t("nucleo.facetas.noPublicadaNivel", { nivel: ctx.nombreNivel ?? nivel ?? "" }, locale) } : {}),
        ...(sinFuente ? { nota: t("fuenteDato.notaFaceta", { fuente: ctx.nombreFuente ?? "" }, locale) } : {}),
      };
    });
    // Unas dimensiones huérfanas enseñan su valor tal cual, para que se vea qué piden.
    if (!valores.has(activo)) {
      opciones.push({
        valor: activo,
        etiqueta: t(
          "nucleo.facetas.fueraDeCatalogo",
          { etiqueta: activo === AUSENTE ? nombreAusencia(eje, vocabulario, locale) : nombreValor(eje, activo, vocabulario, locale) },
          locale,
        ),
        activa: true,
      });
    }
    return { eje, nombre: nombreEje(eje, vocabulario, locale), opciones };
  });
  return { facetas, actual, automatica, huerfana };
}

/**
 * La expresión EXISTENTE más cercana a `desde` con `eje = valor`.
 *
 *   1. Candidatas: las que tienen ese valor (o carecen de la clave, con `AUSENTE`).
 *   2. Si alguna publica en el nivel activo, solo esas: sin esto, pasar el PIB per
 *      cápita a «sin convertir» a nivel país caería en euros, que solo existe por
 *      región, y el mapa se quedaría vacío teniendo la de moneda local.
 *   2b. Si hay una fuente elegida y alguna de esas la publica, solo esas: elegir
 *      «estimación histórica» con Maddison elegido cae en la de Maddison.
 *   3. Gana la que coincide con `desde` en más ejes del indicador, contando la
 *      AUSENCIA compartida como coincidencia: si no, «estimación histórica» arrastraría
 *      «fronteras de la época» sin pedirlo.
 *   4. Empate: la primera del catálogo, que ya viene ordenado por canonicidad.
 *
 * `null` solo si ninguna expresión tiene ese valor (no se ofrece desde el selector).
 */
export function elegirExpresion(
  ctx: ContextoFacetas,
  desde: Dimensiones | null | undefined,
  eje: string,
  valor: string,
): IndicadorExpresion | null {
  const { expresiones, vocabulario, nivel } = ctx;
  const conValor = expresiones.filter((e) => valorEn(e.dimensiones, eje) === valor);
  if (conValor.length === 0) return null;
  const enNivel = conValor.filter((e) => publicaEn(e, nivel));
  const porNivel = enNivel.length > 0 ? enNivel : conValor;
  const deLaFuente = conFuente(ctx) ? porNivel.filter((e) => ctx.publicadas.has(e.clave)) : [];
  const candidatas = deLaFuente.length > 0 ? deLaFuente : porNivel;
  const ejes = ejesFaceta(expresiones, vocabulario).filter((k) => k !== eje);
  const puntos = (e: IndicadorExpresion) =>
    ejes.reduce((n, k) => n + (valorEn(desde, k) === valorEn(e.dimensiones, k) ? 1 : 0), 0);
  let mejor = candidatas[0];
  let mejorPuntos = puntos(mejor);
  for (const e of candidatas.slice(1)) {
    const p = puntos(e);
    if (p > mejorPuntos) {
      mejor = e;
      mejorPuntos = p;
    }
  }
  return mejor;
}
