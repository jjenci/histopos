/**
 * El artículo indeterminado de un sustantivo, por idioma: «una región», «un país», «a province»,
 * «an autonomous community». Lo necesitan las frases que nombran una unidad por la etiqueta de su
 * nivel, que llega del catálogo (`geo.nivel`, `geo.nivel_local`) sin género gramatical.
 *
 * - Español: femenino si la primera palabra acaba como acaban casi todos los femeninos de las
 *   unidades territoriales (-a, -ión, -dad, -tad, -ud, -umbre: región, comunidad, provincia, sección,
 *   comuna, circunscripción); masculino si no (país, municipio, departamento, estado, distrito,
 *   condado, cantón, land). Una regla, no una lista de niveles: vale para la etiqueta de un país que
 *   aún no existe.
 * - Inglés: «an» delante de vocal (salvo «u» que suena /ju/: «a unit»), «a» en lo demás.
 *
 * Puro, sin estado: el idioma es parámetro.
 */
import type { Locale } from "./rutas";

const FEMENINO = /(a|ión|dad|tad|ud|umbre)$/;
const U_CONSONANTE = /^u(ni|s|t)/;

/** `sustantivo` con su artículo indeterminado en `locale` (el sustantivo, tal cual). */
export function conArticuloIndeterminado(sustantivo: string, locale: Locale = "es"): string {
  const s = sustantivo.trim();
  const primera = (s.split(/\s+/)[0] ?? "").toLowerCase();
  if (locale === "en") {
    const an = /^[aeiou]/.test(primera) && !U_CONSONANTE.test(primera);
    return `${an ? "an" : "a"} ${s}`;
  }
  return `${FEMENINO.test(primera) ? "una" : "un"} ${s}`;
}
