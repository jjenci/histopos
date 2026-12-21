/**
 * Las cifras de la portada (`/inicio`): estáticas A PROPÓSITO.
 *
 * La portada se prerenderiza sin base de datos (como `/`, ver `docs/seo.md`), así que no
 * puede contarlas en cada petición. Se actualizan a mano junto con la tabla «Qué hay dentro
 * hoy» del `README.md`; `lib/__tests__/portadaCifras.test.ts` comprueba que las dos digan lo
 * mismo, para que no se desincronicen en silencio.
 */
import { formatearNumero } from "@/lib/i18n/formato";

export const CIFRAS = {
  indicadores: 29,
  series: 52_408,
  observaciones: 554_155,
  municipios: 8_119,
  secciones: 36_446,
  paises: 249,
  regionesAdm1: 3_224,
  fuentes: 22,
  elecciones: 10,
  eleccionesDesde: 1996,
  eleccionesHasta: 2023,
  seriesDesde: 1950,
  seriesHasta: 2031,
  /** La línea temporal del mapa histórico: años negativos son a. C. */
  lineaDesde: -3000,
  lineaHasta: 2031,
} as const;

/**
 * Una cifra de la portada en el idioma de la página. Siempre con separador de miles: en
 * español `Intl` no agrupa los de cuatro dígitos («8119») y el README escribe «8.119».
 */
export function formatearCifra(n: number, locale: string): string {
  return formatearNumero(n, { useGrouping: "always" }, locale);
}

/** Fecha del recuento (ISO), la que se enseña al pie de las cifras. */
export const FECHA_RECUENTO = "2026-11-04";

/** Repositorio del código: la portada enlaza a él en «Código abierto» y en el pie. */
export const URL_REPOSITORIO = "https://github.com/jjenci/histopos";
/** El nombre del servicio, tal cual: no se traduce. */
export const NOMBRE_FORJA = "GitHub";
