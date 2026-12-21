/**
 * Qué EXPRESIONES de un indicador publica una fuente (un dataset), y a qué nivel y en
 * qué años. Es la dirección inversa de `fuentesCombinables` (`lib/core/fuentes.ts`),
 * que dice qué fuentes publican la expresión activa.
 *
 * ── Por qué ──────────────────────────────────────────────────────────────────
 * Maddison solo publica la población como «estimación histórica»
 * (`metodo=estimacion_historica`). Elegirlo como fuente preferida con la población
 * a secas no hacía nada: el servidor no lo tiene entre los candidatos de esa
 * expresión y servía otra fuente. Ahora el Gestor enseña qué publica cada fuente y,
 * si una sola de sus expresiones es la más parecida a la activa, salta a ella.
 *
 * Todo sale del catálogo que ya trae `/api/indicadores`: la cobertura (migración 106)
 * da expresión × nivel × años por edición; sin ella (BD anterior), las expresiones de
 * cada edición (`IndicadorFuente.expresiones`) y los niveles del dataset.
 */

import type { IndicadorDisponible, IndicadorExpresion } from "@/lib/types";
import type { DatasetFuente } from "./fuentes";
import { claveEfectiva, type Dimensiones } from "./claveIndicador";
import { expresionCasa, unirRangos } from "./ejeTiempo";
import { expresionActual } from "./facetasExpresion";
import { t, type Locale } from "@/lib/i18n";

type Ficha = Pick<IndicadorDisponible, "codigo" | "expresiones" | "expresionDefecto" | "cobertura">;

/** Una expresión que publica la fuente. */
export interface ExpresionDeFuente {
  /** La del catálogo del indicador (`IndicadorDisponible.expresiones`). */
  expresion: IndicadorExpresion;
  /** Niveles en los que la publica, en el orden en que aparecen. */
  niveles: string[];
  /**
   * Tramos de años con dato: los del nivel activo si la publica en él; si no, los de
   * todos sus niveles. Vacío = el catálogo no lo dice (BD anterior a la 106).
   */
  rangos: [number, number][];
  /** La publica en el nivel activo (siempre, si no hay nivel). */
  enNivel: boolean;
  /** Es la expresión activa: la elegida o, en automática, la de defecto. */
  activa: boolean;
}

/** ¿Es de este dataset (o de una de sus ediciones) una celda de cobertura? */
function deDataset(d: DatasetFuente) {
  const ediciones = new Set(d.ediciones.map((e) => e.sourceId));
  return (c: { dataset: string; sourceId: string }) => c.dataset === d.codigo || ediciones.has(c.sourceId);
}

/**
 * Las expresiones del indicador que publica el dataset `d`, en el orden canónico del
 * catálogo y con las del nivel activo primero. Vacío si el indicador no declara
 * expresiones o el catálogo no dice nada de esta fuente.
 */
export function expresionesDeDataset(
  ficha: Ficha,
  d: DatasetFuente,
  dimensiones: Dimensiones | null | undefined,
  nivel: string | null | undefined,
): ExpresionDeFuente[] {
  if (ficha.expresiones.length === 0) return [];
  const activa = (e: IndicadorExpresion) => expresionCasa(e.dimensiones, dimensiones, ficha.expresionDefecto);
  const out: ExpresionDeFuente[] = [];

  const celdas = (ficha.cobertura ?? []).filter(deDataset(d));
  if ((ficha.cobertura?.length ?? 0) > 0) {
    for (const e of ficha.expresiones) {
      const suyas = celdas.filter((c) => c.expresion === e.clave);
      if (suyas.length === 0) continue;
      const niveles = [...new Set(suyas.map((c) => c.nivel))];
      const enNivel = !nivel || niveles.includes(nivel);
      const delNivel = nivel ? suyas.filter((c) => c.nivel === nivel) : [];
      const base = delNivel.length > 0 ? delNivel : suyas;
      out.push({
        expresion: e,
        niveles,
        rangos: unirRangos(base.flatMap((c) => c.rangos.map(([a, b]) => [a, b] as [number, number]))),
        enNivel,
        activa: activa(e),
      });
    }
  } else {
    // Catálogo sin cobertura: lo que cada edición declara publicar, en los niveles
    // del dataset (no se sabe cuál en cuál).
    const claves = new Set(d.ediciones.flatMap((x) => (x.expresiones ?? []).map((ex) => ex.clave)));
    for (const e of ficha.expresiones) {
      if (!claves.has(claveEfectiva(ficha.codigo, e.dimensiones))) continue;
      out.push({
        expresion: e,
        niveles: [...d.niveles],
        rangos: [],
        enNivel: !nivel || d.niveles.includes(nivel),
        activa: activa(e),
      });
    }
  }
  // Estable: dentro de cada grupo se conserva el orden canónico del catálogo.
  return [...out.filter((x) => x.enNivel), ...out.filter((x) => !x.enNivel)];
}

/**
 * Las claves de las expresiones que publica la fuente en el nivel activo; si no publica
 * ninguna en él, todas las suyas (para anotar el selector de expresión igualmente).
 */
export function clavesPublicadas(lista: readonly ExpresionDeFuente[]): Set<string> {
  const enNivel = lista.filter((x) => x.enNivel);
  return new Set((enNivel.length > 0 ? enNivel : lista).map((x) => x.expresion.clave));
}

/** ¿Publica la fuente la expresión activa en el nivel activo? */
export function publicaActiva(lista: readonly ExpresionDeFuente[]): boolean {
  return lista.some((x) => x.activa && x.enNivel);
}

/**
 * Las dimensiones a las que saltar al elegir una fuente, o `undefined` si no hay que
 * tocar la expresión.
 *
 *   · Si la fuente publica la expresión activa en el nivel activo, nada.
 *   · Si no, entre las que publica en ese nivel, la MÁS PARECIDA a la activa (más ejes
 *     iguales, contando la ausencia compartida como coincidencia: la misma regla que
 *     `elegirExpresion`). Solo si es una: con un empate se avisa y se elige a mano.
 *
 * Así Maddison, que publica la población «estimación histórica» con fronteras actuales
 * y con las de la época, salta a la primera: es la que solo cambia el método.
 */
export function saltoAlElegirFuente(
  ficha: Ficha,
  lista: readonly ExpresionDeFuente[],
  dimensiones: Dimensiones | null | undefined,
): Dimensiones | undefined {
  if (publicaActiva(lista)) return undefined;
  const candidatas = lista.filter((x) => x.enNivel);
  if (candidatas.length === 0) return undefined;
  const desde =
    expresionActual({ expresiones: ficha.expresiones, vocabulario: [], expresionDefecto: ficha.expresionDefecto }, dimensiones)
      ?.dimensiones ?? dimensiones ?? {};
  const ejes = [...new Set(ficha.expresiones.flatMap((e) => Object.keys(e.dimensiones)))];
  const puntos = (e: IndicadorExpresion) =>
    ejes.reduce((n, k) => n + ((desde[k] ?? null) === (e.dimensiones[k] ?? null) ? 1 : 0), 0);
  const puntuadas = candidatas.map((x) => ({ x, p: puntos(x.expresion) }));
  const max = Math.max(...puntuadas.map((y) => y.p));
  const mejores = puntuadas.filter((y) => y.p === max);
  return mejores.length === 1 ? { ...mejores[0].x.expresion.dimensiones } : undefined;
}

/** Un año, con «a. C.» si es negativo. */
function textoAnio(a: number, locale: Locale): string {
  return a < 0 ? t("tiempo.anioAC", { anio: -a }, locale) : String(a);
}

/** «1–2022», «1960–2024, 2030». Vacío sin tramos. */
export function textoRangos(rangos: readonly (readonly [number, number])[], locale: Locale = "es"): string {
  return rangos
    .map(([d, h]) =>
      d === h ? textoAnio(d, locale) : t("fuenteDato.rango", { desde: textoAnio(d, locale), hasta: textoAnio(h, locale) }, locale),
    )
    .join(", ");
}
