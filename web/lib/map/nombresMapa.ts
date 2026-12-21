/**
 * Los nombres que el mapa pinta, en el idioma de la página.
 *
 * El de cada unidad llega ya en ese idioma con su geometría (`/api/geom` y `/api/ubicaciones` con
 * `lang`: el servidor nombra un país por su código y una zona del mundo por su nombre, fase 3, C4),
 * así que el mapa pinta el de la feature tal cual y ya no traduce nada por su código. Aquí quedan
 * las etiquetas de los niveles (del catálogo de niveles) y los textos de MapLibre.
 */
import type { ExpressionSpecification } from "maplibre-gl";
import { etiquetaNivelDeFeature, nivelDeFeature } from "@/lib/core/menuUbicacion";
import type { Hierarchy } from "@/lib/core/hierarchy";
import { t, type Locale } from "@/lib/i18n";
import { etiquetaCatalogo } from "@/lib/i18n/catalogo";

/** El `text-field` de las capas de nombres: el de la feature, que ya viene en el idioma. */
export const NOMBRE_DE_LA_FEATURE: ExpressionSpecification = ["get", "nombre"];

/** La etiqueta de un nivel, singular o plural, sobre la que trae la jerarquía. */
export function etiquetaNivel(
  nivel: string | null | undefined,
  espanol: string,
  numero: "sing" | "plur",
  locale: Locale,
): string {
  return etiquetaCatalogo("nivel", nivel, numero === "plur" ? "label_plur" : "label_sing", espanol, locale);
}

/** `etiquetaNivelDeFeature` del núcleo, en el idioma de la página. */
export function etiquetaNivelFeature(
  codigo: string,
  props: Record<string, unknown> | null | undefined,
  nivel: string,
  hierarchy: Hierarchy,
  locale: Locale,
): string | undefined {
  const espanol = etiquetaNivelDeFeature(codigo, props, nivel, hierarchy);
  return espanol === undefined
    ? undefined
    : etiquetaNivel(nivelDeFeature(codigo, props, nivel, hierarchy), espanol, "sing", locale);
}

/** Los textos de los controles que este mapa enseña (`new Map({ locale })`); los demás no salen nunca. */
export function localeMapLibre(locale: Locale): Record<string, string> {
  return {
    "Map.Title": t("mapa.maplibre.mapa", undefined, locale),
    "LogoControl.Title": t("mapa.maplibre.logo", undefined, locale),
    "AttributionControl.ToggleAttribution": t("mapa.maplibre.atribucion", undefined, locale),
    "AttributionControl.MapFeedback": t("mapa.maplibre.sugerencias", undefined, locale),
    "NavigationControl.ZoomIn": t("mapa.maplibre.acercar", undefined, locale),
    "NavigationControl.ZoomOut": t("mapa.maplibre.alejar", undefined, locale),
    "NavigationControl.ResetBearing": t("mapa.maplibre.norte", undefined, locale),
    "Popup.Close": t("mapa.maplibre.cerrarPopup", undefined, locale),
  };
}
