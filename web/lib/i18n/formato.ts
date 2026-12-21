/**
 * Números y fechas por idioma, sobre `Intl`. Sin estado global: el locale es parámetro, con
 * español por defecto. Es el único sitio que sabe de separadores: nada de `.replace(".", ",")`
 * ni de `toLocaleString("es")` fuera de aquí (lo exige el lint).
 *
 * Las diferencias entre idiomas que importan: el decimal (`12,5` / `12.5`), los miles (`1.234,5` /
 * `1,234.5`) y el espacio del tanto por ciento (`12,5 %` / `12.5%`).
 */
import type { Locale } from "./rutas";

export function formatearNumero(
  n: number,
  opts?: Intl.NumberFormatOptions,
  locale: string = "es",
): string {
  return n.toLocaleString(locale, opts);
}

export function formatearFecha(
  d: Date | number,
  opts?: Intl.DateTimeFormatOptions,
  locale: string = "es",
): string {
  return (typeof d === "number" ? new Date(d) : d).toLocaleDateString(locale, opts);
}

/** Fecha y hora. */
export function formatearFechaHora(
  d: Date | number,
  opts?: Intl.DateTimeFormatOptions,
  locale: string = "es",
): string {
  return (typeof d === "number" ? new Date(d) : d).toLocaleString(locale, opts);
}

/** Con `decimales` fijos y sin separador de miles, redondeado como `toFixed`: `12,5` / `12.5`. */
export function formatearFijo(n: number, decimales: number, locale: Locale = "es"): string {
  const texto = n.toFixed(decimales);
  return locale === "es" ? texto.replace(".", ",") : texto;
}

/** Una cifra ya en puntos porcentuales con su signo: `12,5 %` / `12.5%`. */
export function conPorcentaje(cifra: string, locale: Locale = "es"): string {
  return locale === "es" ? `${cifra} %` : `${cifra}%`;
}

/** Una fracción (`0.125`) como porcentaje con un decimal por defecto: `12,5 %` / `12.5%`. */
export function formatearPorcentaje(fraccion: number, locale: Locale = "es", decimales = 1): string {
  return conPorcentaje(formatearFijo(fraccion * 100, decimales, locale), locale);
}

/** El orden alfabético del idioma. */
export function compararTexto(a: string, b: string, locale: Locale = "es"): number {
  return a.localeCompare(b, locale);
}

/**
 * Un número tecleado por alguien, sea cual sea su costumbre. `null` si no lo es.
 *
 * Con los dos separadores no hay duda: el último es el decimal. Con uno solo seguido de exactamente
 * tres cifras (`1.234`, `1,234`) sí la hay, y decide el idioma: es lo único que cambia entre ellos.
 */
export function parsearNumero(texto: string, locale: Locale = "es"): number | null {
  const t = texto.replace(/[\s  ]/g, "");
  if (t === "") return null;
  const miles = locale === "es" ? "." : ",";
  const decimal = locale === "es" ? "," : ".";
  const conMiles = new RegExp(`^[-+]?\\d{1,3}(\\${miles}\\d{3})+(\\${decimal}\\d+)?$`);
  const alReves = new RegExp(`^[-+]?\\d{1,3}(\\${decimal}\\d{3})+\\${miles}\\d+$`);
  let normal: string;
  if (conMiles.test(t)) normal = t.split(miles).join("").replace(decimal, ".");
  else if (alReves.test(t)) normal = t.split(decimal).join("").replace(miles, ".");
  else if (/^[-+]?(\d+([.,]\d*)?|[.,]\d+)$/.test(t)) normal = t.replace(",", ".");
  else return null;
  const v = Number(normal);
  return Number.isFinite(v) ? v : null;
}
