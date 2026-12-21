// ─────────────────────────────────────────────────────────────────────────────
// El eje del tiempo de un indicador: qué periodos publica (según el catálogo) y qué
// ventana de ellos se enseña. Puro; lo consumen las Series del dominio de datos.
// ─────────────────────────────────────────────────────────────────────────────

import type { IndicadorDisponible, IndicadorNivel, IndicadorVariante } from "@/lib/types";
import { anioParaOrdenar, ordenarConAnio, partesParaRotulo, type EtiquetaConAnio } from "./etiquetaPeriodo";
import { aniosDeTramos } from "./aniosDelCatalogo";
import { t as traducir, type Locale } from "@/lib/i18n";

/** Clave canónica de una variante (mismo criterio que `IndicadorVariante.clave`). */
export function claveDeVariante(v: Record<string, string> | null | undefined): string {
  if (!v) return "{}";
  return JSON.stringify(Object.fromEntries(Object.entries(v).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))));
}

/** La variante de la ficha que corresponde al recorte activo; sin él, la primera. */
export function varianteDe(
  ficha: IndicadorDisponible | null | undefined,
  variante: Record<string, string> | null | undefined,
): IndicadorVariante | null {
  if (!ficha || ficha.variantes.length === 0) return null;
  if (variante) {
    const clave = claveDeVariante(variante);
    const exacta = ficha.variantes.find((v) => v.clave === clave || claveDeVariante(v.metadata) === clave);
    if (exacta) return exacta;
  }
  return ficha.variantes[0];
}

/**
 * Una lista de periodos del catálogo con el año de cada uno: el que da el servidor (`anios`, del primer
 * día del periodo); con un catálogo que no lo trae (un servidor anterior), la reserva de la gramática.
 */
function conAnio(n: IndicadorNivel | undefined): EtiquetaConAnio[] {
  if (!n) return [];
  const anios = aniosDeTramos(n.anios, n.periodos.length);
  return n.periodos.map((periodo, i) => ({ periodo, anio: anios ? anios[i]! : anioParaOrdenar(periodo) }));
}

/**
 * LA RESERVA DEL EJE DE LAS SERIES: el nivel cuyos periodos recorre una Serie cuando el nivel que se mira
 * no publica el dato (muchas series solo se publican por países). Es una regla de la interfaz, no del dato:
 * la fase 4 (D7) la iba a cambiar por la cobertura de cada nivel con la señal «no publica a este nivel»,
 * pero quitarla cambia el eje de vistas reales (un dato de países mirado por comunidades enseña hoy su
 * eje, sin valores), y se conserva tal cual. Declarada solo aquí.
 */
const NIVEL_RESERVA_SERIE = "pais";

/** La lista de un nivel; si el nivel no tiene serie propia, la del de reserva (`NIVEL_RESERVA_SERIE`). */
function nivelOPais(v: IndicadorVariante, nivel: string): IndicadorNivel | undefined {
  return v.niveles.find((n) => n.nivel === nivel) ?? v.niveles.find((n) => n.nivel === NIVEL_RESERVA_SERIE);
}

/**
 * Periodos que publica un indicador (para su variante) al nivel dado, ordenados (por su año y, a igual
 * año, por la etiqueta). Si el nivel no tiene serie propia se cae al de reserva (`NIVEL_RESERVA_SERIE`),
 * que es el eje que recorren las Series.
 */
export function periodosDe(
  ficha: IndicadorDisponible | null | undefined,
  variante: Record<string, string> | null | undefined,
  nivel: string,
): string[] {
  const v = varianteDe(ficha, variante);
  if (!v) return [];
  return ordenarConAnio(conAnio(nivelOPais(v, nivel)));
}

/**
 * Periodos de un nivel CONCRETO, sin caer al nivel país. Es lo que necesita el nivel
 * `mundo`: un indicador que solo se publica para el mundo (el Brent) no tiene periodos
 * en el nivel que pinta el mapa, y los del mundo no deben colarse en otro nivel.
 */
export function periodosDeNivel(
  ficha: IndicadorDisponible | null | undefined,
  variante: Record<string, string> | null | undefined,
  nivel: string,
): string[] {
  const v = varianteDe(ficha, variante);
  return ordenarConAnio(conAnio(v?.niveles.find((n) => n.nivel === nivel)));
}

/** Los periodos del eje de una Serie, con su año, sin ordenar: los del nivel y, si los hay, los del mundo. */
function ejeConAnios(v: IndicadorVariante, nivel: string, nivelMundo: string | null): EtiquetaConAnio[] {
  const delNivel = conAnio(nivelOPais(v, nivel));
  return nivelMundo === null ? delNivel : [...delNivel, ...conAnio(v.niveles.find((n) => n.nivel === nivelMundo))];
}

/**
 * El eje de una Serie: los periodos del nivel (`periodosDe`) y, con un sujeto «Mundo» a la vista, también
 * los del nivel del mundo, fundidos en un solo eje ordenado.
 */
export function periodosDeLaSerie(
  ficha: IndicadorDisponible | null | undefined,
  variante: Record<string, string> | null | undefined,
  nivel: string,
  nivelMundo: string | null,
): string[] {
  const v = varianteDe(ficha, variante);
  return v ? ordenarConAnio(ejeConAnios(v, nivel, nivelMundo)) : [];
}

/** El año de cada periodo de un eje (el del catálogo; `null` si no lo tiene). */
export type AniosDelEje = ReadonlyMap<string, number | null>;

/**
 * El año de cada periodo del eje de una Serie (`periodosDeLaSerie`): el que da el catálogo
 * (`IndicadorNivel.anios`) o, con un catálogo que no lo trae, la reserva de la gramática. Es lo que
 * convierte la ventana en el rango de años que se pide (fase 4, D7).
 */
export function aniosDeLaSerie(
  ficha: IndicadorDisponible | null | undefined,
  variante: Record<string, string> | null | undefined,
  nivel: string,
  nivelMundo: string | null,
): AniosDelEje {
  const v = varianteDe(ficha, variante);
  const out = new Map<string, number | null>();
  if (v) for (const p of ejeConAnios(v, nivel, nivelMundo)) if (!out.has(p.periodo)) out.set(p.periodo, p.anio);
  return out;
}

/**
 * Las etiquetas de periodo entre las que se puede ELEGIR el dato en un selector: las
 * del nivel que se mira, para la variante activa. Un dato que solo existe para el
 * mundo (un precio internacional) no tiene periodos en el nivel del mapa: se enseñan
 * los suyos, que son los que recorre su Serie.
 *
 * La línea temporal habla en años y no necesita esto (`coberturaDe`); es para los
 * selectores que dejan bajar al mes o al trimestre. El chip «Tiempo» y el Gestor
 * calculaban esta lista cada uno a su manera —uno con la primera variante, otro con
 * la elegida— y podían ofrecer periodos distintos del mismo dato.
 */
export function periodosElegibles(
  ficha: IndicadorDisponible | null | undefined,
  variante: Record<string, string> | null | undefined,
  nivel: string,
  nivelMundo: string,
): string[] {
  return periodosDeNivel(ficha, variante, soloEnNivel(ficha, nivelMundo) ? nivelMundo : nivel);
}

/** ¿Publica el indicador (alguna de sus variantes) a ese nivel? */
export function publicaEnNivel(ficha: IndicadorDisponible | null | undefined, nivel: string): boolean {
  return !!ficha?.variantes.some((v) => v.niveles.some((n) => n.nivel === nivel && n.periodos.length > 0));
}

/** ¿Solo se publica a ese nivel? (un precio mundial: no hay nada que pintar en el mapa) */
export function soloEnNivel(ficha: IndicadorDisponible | null | undefined, nivel: string): boolean {
  if (!ficha || ficha.variantes.length === 0) return false;
  return ficha.variantes.every((v) => v.niveles.every((n) => n.nivel === nivel || n.periodos.length === 0))
    && publicaEnNivel(ficha, nivel);
}

/**
 * Tope de periodos de una serie, también con «todos». La ventana entera es UNA petición con
 * todos los territorios del nivel (8.100 filas por periodo a nivel municipio) y se queda en
 * la caché: un indicador mensual desde los noventa son cientos de periodos, y «todos»
 * llenaría el navegador de filas que el gráfico ni siquiera distingue. 60 son cinco años de
 * una serie mensual o sesenta de una anual.
 */
export const MAX_PERIODOS_SERIE = 60;

/**
 * Los años que pide la ventana de una Serie (fase 4, D7): la petición es un RANGO de años enteros (el
 * contrato no corta dentro del año), del de su primer periodo al de su último (`anios`, los del catálogo).
 * `null` sin periodos o si alguno de los extremos no tiene año.
 */
export function aniosDeVentana(periodos: readonly string[], anios: AniosDelEje): { desde: number; hasta: number } | null {
  if (periodos.length === 0) return null;
  const desde = anios.get(periodos[0]!) ?? null;
  const hasta = anios.get(periodos[periodos.length - 1]!) ?? null;
  return desde === null || hasta === null ? null : { desde, hasta };
}

/** Cuántos de `todos` caen en los años `desde`..`hasta` (los que sirve el rango). */
export function periodosEnAnios(todos: readonly string[], desde: number, hasta: number, anios: AniosDelEje): number {
  let n = 0;
  for (const p of todos) {
    const a = anios.get(p) ?? null;
    if (a !== null && a >= desde && a <= hasta) n++;
  }
  return n;
}

/** Los periodos de una ventana desde el año `desde` (los que trae una ventana recortada). */
export function ventanaDesde(ventana: readonly string[], desde: number, anios: AniosDelEje): string[] {
  return ventana.filter((p) => (anios.get(p) ?? -Infinity) >= desde);
}

/**
 * La ventana que cabe en el presupuesto de celdas del servidor cuando el primero que la pidió entera dijo
 * que no cabía (400 `demasiadas_celdas`, con sus `estimadas` y su `maximo`): las celdas de un periodo son
 * las estimadas entre los periodos de esos años, y la ventana pierde sus periodos más ANTIGUOS (por años
 * enteros, como se piden) hasta que cabe. Vacía si ni el último año cabe. Pura.
 */
export function ventanaEnPresupuesto(
  ventana: readonly string[],
  todos: readonly string[],
  estimadas: number,
  maximo: number,
  anios: AniosDelEje,
): string[] {
  const rango = aniosDeVentana(ventana, anios);
  if (!rango) return [...ventana];
  const porPeriodo = estimadas / Math.max(1, periodosEnAnios(todos, rango.desde, rango.hasta, anios));
  let desde = rango.desde;
  while (desde <= rango.hasta && periodosEnAnios(todos, desde, rango.hasta, anios) * porPeriodo > maximo) desde++;
  return ventanaDesde(ventana, desde, anios);
}

/** Periodos que enseña una serie al abrirse. */
export const VENTANA_SERIE = 12;
/** Los que enseña con muchas ubicaciones a la vista, o mientras no se sabe cuántas hay. */
export const VENTANA_SERIE_CORTA = 6;
/** Desde cuántas ubicaciones a la vista una serie abre con la ventana corta. */
export const UBICACIONES_VENTANA_CORTA = 1000;

/**
 * La ventana con que abre una serie según cuántas ubicaciones se ven: cada periodo trae el
 * nivel entero, así que con miles (los municipios de España) abre con menos periodos. Sin
 * ubicaciones aún (la vista cargando), la corta: crecer después pide pocos periodos de un
 * nivel pequeño; encoger, muchos de uno grande que ya no se enseñan.
 */
export function ventanaPorDefecto(ubicaciones: number): number {
  return ubicaciones === 0 || ubicaciones >= UBICACIONES_VENTANA_CORTA ? VENTANA_SERIE_CORTA : VENTANA_SERIE;
}

/** Fin (exclusivo) de la ventana: justo después de `hasta` si está; si no, el final. */
function finDeVentana(periodos: string[], hasta?: string | null): number {
  return hasta && periodos.includes(hasta) ? periodos.indexOf(hasta) + 1 : periodos.length;
}

/** Cuántos periodos pide de verdad una ventana de `n` (nulo = todos), ya con el tope. */
function tamanoDeVentana(n: number | null): number {
  return n === null || n <= 0 ? MAX_PERIODOS_SERIE : Math.min(n, MAX_PERIODOS_SERIE);
}

/**
 * Los últimos `n` periodos que terminan en `hasta` (si está en la lista; si no, en el
 * último). `n` nulo = todos, hasta `MAX_PERIODOS_SERIE` (los más recientes). Es lo que
 * acota la petición de una serie: a nivel municipio cada periodo son 8.100 filas.
 */
export function ventana(periodos: string[], n: number | null, hasta?: string | null): string[] {
  if (periodos.length === 0) return [];
  const fin = finDeVentana(periodos, hasta);
  return periodos.slice(Math.max(0, fin - tamanoDeVentana(n)), fin);
}

/** ¿El tope `MAX_PERIODOS_SERIE` dejó fuera periodos que la ventana pedida incluía? */
export function ventanaRecortada(periodos: string[], n: number | null, hasta?: string | null): boolean {
  const pedidos = n === null || n <= 0 ? finDeVentana(periodos, hasta) : Math.min(n, finDeVentana(periodos, hasta));
  return pedidos > tamanoDeVentana(n);
}

/**
 * La etiqueta en español, con la firma de un solo argumento que admite `lista.map(etiquetaPeriodo)`.
 * @deprecated usa etiquetaPeriodoEn(p, locale)
 */
export function etiquetaPeriodo(p: string): string {
  return etiquetaPeriodoEn(p);
}

/** Etiqueta corta de un periodo para el eje X (`2024-M12` → `12/24`; `2024-S2` → `S2 '24`; `2026-09-28` → `28/09/26`; `2024` → `2024`). */
export function etiquetaPeriodoEn(p: string, locale: Locale = "es"): string {
  const x = partesParaRotulo(p);
  if (!x) return p;
  const aa = x.anio.slice(2);
  switch (x.tipo) {
    case "mes":
      return `${x.mes}/${aa}`;
    case "trimestre":
      return traducir("nucleo.serie.trimestre", { t: x.n, a: aa }, locale);
    case "semestre":
      return traducir("nucleo.serie.semestre", { s: x.n, a: aa }, locale);
    case "dia":
      // Semanal (Oil Bulletin, fechado el lunes) y diario (BdE): `2026-09-28` → `28/09/26`.
      return traducir("nucleo.serie.dia", { d: x.dia, m: x.mes, a: aa }, locale);
  }
}
