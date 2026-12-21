/**
 * Tablas de textos por idioma: una tabla de módulo no llama a `t()` al importarse (salvo la
 * española, que siempre está), sino que se construye al pedirla y se guarda por idioma.
 *
 * El inglés se registra aparte (`lib/i18n/en/registro`), al cargar el árbol `/en`. Una tabla
 * construida antes de eso saldría con el español de reserva: no se guarda, para que la siguiente
 * petición la construya ya con el diccionario bueno.
 *
 * Una tabla que lee además un registro que llega después (las expresiones destacadas de
 * `lib/core/metaDato.ts`) pasa su `version`: si cambia, la tabla se vuelve a construir, en vez de
 * quedarse para siempre con lo que había en la primera petición.
 */
import { DICCIONARIOS, type Locale } from "@/lib/i18n";

export function memoPorIdioma<T>(
  construir: (locale: Locale) => T,
  version: () => number = () => 0,
): (locale?: Locale) => T {
  const tablas = new Map<Locale, { version: number; tabla: T }>();
  return (locale: Locale = "es") => {
    const v = version();
    const guardada = tablas.get(locale);
    if (guardada !== undefined && guardada.version === v) return guardada.tabla;
    const tabla = construir(locale);
    if (DICCIONARIOS[locale]) tablas.set(locale, { version: v, tabla });
    return tabla;
  };
}
