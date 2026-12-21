// ─────────────────────────────────────────────────────────────────────────────
// Backlog de huecos de las fronteras históricas de OHM (`hist.huecos_ohm()`, 154):
// tipos, textos y enlaces para /admin/huecos-ohm. El orden y la puntuación son de
// SQL; aquí solo se presenta.
// ─────────────────────────────────────────────────────────────────────────────

import { cartografiaDelModelo } from "@/lib/core/cartografias";
import { parseVigencia } from "@/lib/core/territorios";
import { memoPorIdioma } from "@/lib/core/porIdioma";
import { t, type Locale } from "@/lib/i18n";

export const TIPOS_HUECO = ["rechazo", "cronologia", "sin_linde", "nombre_repetido"] as const;
export type TipoHueco = (typeof TIPOS_HUECO)[number];

export const LIMITE_HUECOS_DEFECTO = 200;
export const LIMITE_HUECOS_MAX = 500;

export function esTipoHueco(v: string | null | undefined): v is TipoHueco {
  return !!v && (TIPOS_HUECO as readonly string[]).includes(v);
}

export const etiquetasTipoHueco = memoPorIdioma((locale): Record<TipoHueco, string> => ({
  rechazo: t("nucleo.huecosOhm.etiqueta.rechazo", undefined, locale),
  cronologia: t("nucleo.huecosOhm.etiqueta.cronologia", undefined, locale),
  sin_linde: t("nucleo.huecosOhm.etiqueta.sinLinde", undefined, locale),
  nombre_repetido: t("nucleo.huecosOhm.etiqueta.nombreRepetido", undefined, locale),
}));

export const ayudasTipoHueco = memoPorIdioma((locale): Record<TipoHueco, string> => ({
  rechazo: t("nucleo.huecosOhm.ayuda.rechazo", undefined, locale),
  cronologia: t("nucleo.huecosOhm.ayuda.cronologia", undefined, locale),
  sin_linde: t("nucleo.huecosOhm.ayuda.sinLinde", undefined, locale),
  nombre_repetido: t("nucleo.huecosOhm.ayuda.nombreRepetido", undefined, locale),
}));

/** Una fila del backlog, tal como la sirve `/api/admin/hist/huecos`. */
export interface Hueco {
  tipo: string;
  /** `linde` (se corrige con una linde editorial) o `identidad` (catálogo de alias). */
  accion: string;
  nombre: string | null;
  ref: string | null;
  relation_id: number | null;
  /** `daterange` en texto: lo que sigue sin linde. */
  vigencia: string | null;
  anios: number | null;
  km2: number | null;
  km2_fuente: string | null;
  zoom_min: number | null;
  vecinas: number | null;
  cubierta_por: string | null;
  puntos: number | null;
  facilidad: number | null;
  motivo: string | null;
  fixme: string | null;
  polity_id: string | null;
}

export type RespuestaHuecos =
  | { disponible: false; motivo: string }
  | { disponible: true; totales: Record<string, number>; total: number; huecos: Hueco[]; calculadoEn: string; cache: boolean };

export function etiquetaTipoHueco(tipo: string, locale: Locale = "es"): string {
  return esTipoHueco(tipo) ? etiquetasTipoHueco(locale)[tipo] : tipo;
}

/**
 * El año al que abrir el mapa histórico para ver el hueco: el primero de su
 * vigencia (o el último, si no tiene inicio). `null` si la vigencia no se entiende
 * (p. ej. años antes de Cristo, que `parseVigencia` no lee).
 */
export function anioDeHueco(vigencia: string | null): number | null {
  const v = parseVigencia(vigencia);
  if (!v) return null;
  const fecha = v.desde ?? v.hasta;
  if (!fecha) return null;
  const y = Number.parseInt(fecha.slice(0, 4), 10);
  return Number.isFinite(y) ? y : null;
}

/**
 * Enlace al mapa histórico en el año del hueco, o `null` si no hay año (o ninguna cartografía con
 * fecha dibuja la interpretación por defecto, que es donde están los huecos).
 */
export function enlaceMapaHueco(vigencia: string | null): string | null {
  const y = anioDeHueco(vigencia);
  const cartografia = cartografiaDelModelo();
  return y === null || cartografia === null ? null : `/?n=pais&fr=${cartografia}&as=${y}`;
}
