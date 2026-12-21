/**
 * Cómo se llama una EXPRESIÓN de un indicador, a partir del vocabulario de la BD.
 *
 * ── Por qué aquí y no un diccionario en el código ────────────────────────────
 * El rótulo se armaba con una lista fija de ejes y un diccionario copiado a mano de
 * `indicadores.dimension_valor`. Cada eje nuevo se olvidaba en la copia y SE OMITÍA
 * del rótulo en silencio: con `metodo` (migración 138) la población de Maddison se
 * llamaba «Total», igual que la del INE; con `referencia` (143), dos PIB de Maddison
 * compartían texto. Ahora el vocabulario viaja con el catálogo (`/api/indicadores`) y
 * el rótulo recorre TODAS las claves de la expresión: una clave que el vocabulario no
 * conoce sale cruda, al final, pero sale. Dos expresiones distintas no pueden
 * llamarse igual.
 *
 * El contrato de cada columna está en la migración 145 del repo de ingesta:
 * `dimension_valor.abrev` es el fragmento del rótulo, `nombre` la opción del selector
 * y `dimension.ausencia_abrev` (aquí `ausencia`) la opción «sin la clave».
 */

import type { Dimensiones } from "./claveIndicador";
import type { EjeDimension, ValorDimension, VocabularioDimensiones } from "@/lib/types";
import { t, type Locale } from "@/lib/i18n";
import { catalogoRegistrado, etiquetaCatalogo } from "@/lib/i18n/catalogo";

/** Separador de los fragmentos del rótulo; el mismo de las cabeceras de la Tabla. */
export const SEPARADOR_ROTULO = " · ";

/** Un eje con sus valores indexados. */
export type EjeIndexado = EjeDimension & { porValor: ReadonlyMap<string, ValorDimension> };

const indices = new WeakMap<VocabularioDimensiones, ReadonlyMap<string, EjeIndexado>>();

/** Índice por clave del vocabulario. Se calcula una vez por array (WeakMap). */
export function indiceVocabulario(vocab: VocabularioDimensiones): ReadonlyMap<string, EjeIndexado> {
  let idx = indices.get(vocab);
  if (!idx) {
    idx = new Map(
      vocab.map((e) => [e.clave, { ...e, porValor: new Map(e.valores.map((v) => [v.valor, v])) }]),
    );
    indices.set(vocab, idx);
  }
  return idx;
}

/** Puesto de un eje: el del vocabulario; los que no conoce, detrás de todos. */
const ORDEN_DESCONOCIDO = Number.MAX_SAFE_INTEGER;

/** Ordena claves de eje por `dimension.orden`; las desconocidas al final, alfabéticas. */
export function ordenarEjes(claves: Iterable<string>, vocab: VocabularioDimensiones): string[] {
  const idx = indiceVocabulario(vocab);
  return [...new Set(claves)].sort(
    (a, b) =>
      (idx.get(a)?.orden ?? ORDEN_DESCONOCIDO) - (idx.get(b)?.orden ?? ORDEN_DESCONOCIDO) ||
      a.localeCompare(b),
  );
}

/** Fragmento de un valor en el rótulo compuesto: `abrev`, si no `nombre`, si no el valor. */
export function fragmentoValor(eje: string, valor: string, vocab: VocabularioDimensiones, locale: Locale = "es"): string {
  const v = indiceVocabulario(vocab).get(eje)?.porValor.get(valor);
  const clave = `${eje}/${valor}`;
  return (
    (v?.abrev && etiquetaCatalogo("dimension_valor", clave, "abrev", v.abrev, locale)) ||
    (v?.nombre && etiquetaCatalogo("dimension_valor", clave, "nombre", v.nombre, locale)) ||
    valor
  );
}

/** Nombre de un valor como opción del selector: `nombre`, si no `abrev`, si no el valor. */
export function nombreValor(eje: string, valor: string, vocab: VocabularioDimensiones, locale: Locale = "es"): string {
  const v = indiceVocabulario(vocab).get(eje)?.porValor.get(valor);
  const clave = `${eje}/${valor}`;
  return (
    (v?.nombre && etiquetaCatalogo("dimension_valor", clave, "nombre", v.nombre, locale)) ||
    (v?.abrev && etiquetaCatalogo("dimension_valor", clave, "abrev", v.abrev, locale)) ||
    valor
  );
}

/** Nombre de un eje («Conversión»); la clave cruda si el vocabulario no lo conoce. */
export function nombreEje(eje: string, vocab: VocabularioDimensiones, locale: Locale = "es"): string {
  const nombre = indiceVocabulario(vocab).get(eje)?.nombre;
  return nombre ? etiquetaCatalogo("dimension", eje, "nombre", nombre, locale) : eje;
}

/** Texto de la AUSENCIA de un eje («ambos sexos»). */
export function nombreAusencia(eje: string, vocab: VocabularioDimensiones, locale: Locale = "es"): string {
  const ausencia = indiceVocabulario(vocab).get(eje)?.ausencia;
  return ausencia ? ausenciaTraducida(eje, ausencia, locale) : t("nucleo.facetas.sinEspecificar", undefined, locale);
}

/** `ausencia_abrev` si la hay, como hace la consulta del vocabulario; si no, `ausencia`. */
function ausenciaTraducida(eje: string, espanol: string, locale: Locale): string {
  const abrev = etiquetaCatalogo("dimension", eje, "ausencia_abrev", "", locale);
  return abrev || etiquetaCatalogo("dimension", eje, "ausencia", espanol, locale);
}

/**
 * Rótulo de una expresión: «Per cápita · PPA · precios corrientes · int$». Recorre
 * todas las claves presentes en el orden del vocabulario. Sin claves, cadena vacía.
 */
export function rotuloExpresion(
  dims: Dimensiones | null | undefined,
  vocab: VocabularioDimensiones,
  locale: Locale = "es",
): string {
  const d = dims ?? {};
  return ordenarEjes(Object.keys(d), vocab)
    .filter((eje) => d[eje])
    .map((eje) => fragmentoValor(eje, d[eje], vocab, locale))
    .join(SEPARADOR_ROTULO);
}

/**
 * Los rótulos de TODAS las expresiones de un indicador, en el mismo orden.
 *
 * `sexo` es el único eje cuya ausencia se nombra en el rótulo, y solo cuando el
 * indicador ofrece también expresiones por sexo: sin esto, «Total» y «Total ·
 * mujeres» conviven en la misma columna de la Tabla y el primero se lee como un
 * agregado de otra cosa (migración 093). No se generaliza a los demás ejes con
 * ausencia significativa: «· principal» en los 18 PIB anuales no informa de nada.
 * Primera letra en mayúscula, como siempre.
 */
export function rotulosExpresiones(
  lista: ReadonlyArray<Dimensiones | null | undefined>,
  vocab: VocabularioDimensiones,
  locale: Locale = "es",
): string[] {
  const hayPorSexo = lista.some((d) => !!d?.sexo);
  const ambos = nombreAusencia("sexo", vocab, locale);
  return lista.map((d) => {
    let r = rotuloExpresion(d, vocab, locale);
    if (hayPorSexo && !d?.sexo) r = r ? `${r}${SEPARADOR_ROTULO}${ambos}` : ambos;
    return r ? r.charAt(0).toUpperCase() + r.slice(1) : r;
  });
}

/**
 * El rótulo de una expresión en `locale`, donde no está el vocabulario a mano: `espanol` es el que
 * compuso el servidor (`expresiones[].label`), y aquí se recompone con el catálogo traducido, con
 * las mismas reglas que `rotulosExpresiones` (orden de los ejes, la ausencia de `sexo`, mayúscula
 * inicial). `lista` son las dimensiones de todas las expresiones del indicador.
 *
 * Si falta alguna pieza, o el catálogo todavía no ha llegado, sale `espanol` entero: mejor un
 * rótulo en español que uno a medias con códigos.
 */
export function rotuloExpresionEn(
  dims: Dimensiones | null | undefined,
  lista: ReadonlyArray<Dimensiones | null | undefined>,
  espanol: string,
  locale: Locale = "es",
): string {
  if (locale === "es" || !catalogoRegistrado(locale)) return espanol;
  const d = dims ?? {};
  const orden = (eje: string) => Number(etiquetaCatalogo("dimension", eje, "orden", "999", locale));
  const partes: string[] = [];
  for (const eje of Object.keys(d).filter((e) => d[e]).sort((a, b) => orden(a) - orden(b))) {
    const clave = `${eje}/${d[eje]}`;
    const texto =
      etiquetaCatalogo("dimension_valor", clave, "abrev", "", locale) ||
      etiquetaCatalogo("dimension_valor", clave, "nombre", "", locale);
    if (!texto) return espanol;
    partes.push(texto);
  }
  if (lista.some((x) => !!x?.sexo) && !d.sexo) {
    const ambos = ausenciaTraducida("sexo", "", locale);
    if (!ambos) return espanol;
    partes.push(ambos);
  }
  const r = partes.join(SEPARADOR_ROTULO);
  return r ? r.charAt(0).toUpperCase() + r.slice(1) : r;
}
