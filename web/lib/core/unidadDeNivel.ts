/**
 * La unidad de la granularidad de una vista, nombrada con su artículo: «una región», «una comunidad
 * autónoma», «un país», «a province»… (fase 3, C6b). La etiqueta es la que la jerarquía da al nivel
 * (la curada de `geo.nivel_local` para un nivel servido, la del catálogo para la escalera), ya en el
 * idioma de la página. Sin etiqueta curada —un nivel que la jerarquía no conoce, o uno servido que
 * solo tiene la genérica «División (de nivel k)»—, la genérica de una ubicación. Sin ningún nivel por
 * su nombre.
 */
import { t, type Locale } from "@/lib/i18n";
import { conArticuloIndeterminado } from "@/lib/i18n/articulos";
import { PROFUNDIDAD_PAIS, profundidadDeNivel } from "./clave";
import { etiquetaGenericaDivision, type Hierarchy } from "./hierarchy";

/** La etiqueta singular curada de `nivel` en la jerarquía, o `null` si no la tiene. */
export function etiquetaCuradaSingular(nivel: string, hierarchy: Hierarchy, locale: Locale = "es"): string | null {
  const n = hierarchy.level(nivel);
  const etiqueta = n?.labelSing?.trim();
  if (!etiqueta) return null;
  const p = profundidadDeNivel(nivel);
  if (p !== null && p > PROFUNDIDAD_PAIS && etiqueta === etiquetaGenericaDivision(p - PROFUNDIDAD_PAIS, "sing", locale)) {
    return null;
  }
  return etiqueta;
}

/**
 * La etiqueta plural curada de `nivel` en la jerarquía («Regiones», «Provincias»), o `null` si no la
 * tiene o es la genérica de un nivel servido («Divisiones (de nivel k)»). La de «ver …» del Inspector
 * (fase 3, C12b).
 */
export function etiquetaCuradaPlural(nivel: string, hierarchy: Hierarchy, locale: Locale = "es"): string | null {
  const etiqueta = hierarchy.level(nivel)?.labelPlur?.trim();
  if (!etiqueta) return null;
  const p = profundidadDeNivel(nivel);
  if (p !== null && p > PROFUNDIDAD_PAIS && etiqueta === etiquetaGenericaDivision(p - PROFUNDIDAD_PAIS, "plur", locale)) {
    return null;
  }
  return etiqueta;
}

/** «Región» → «región»: las etiquetas vienen capitalizadas y aquí van dentro de una frase. */
export const enMinuscula = (texto: string) => texto.charAt(0).toLowerCase() + texto.slice(1);

/** La unidad de `nivel` con su artículo («una región»), o la genérica («una ubicación»). */
export function unidadConArticulo(nivel: string, hierarchy: Hierarchy, locale: Locale = "es"): string {
  const etiqueta = etiquetaCuradaSingular(nivel, hierarchy, locale);
  return etiqueta
    ? conArticuloIndeterminado(enMinuscula(etiqueta), locale)
    : t("panelesDatos.inspector.vacio.ubicacion", undefined, locale);
}
