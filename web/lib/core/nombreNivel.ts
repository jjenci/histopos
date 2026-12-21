// ─────────────────────────────────────────────────────────────────────────────
// EL NOMBRE DE UN NIVEL, de un solo sitio (generalización, fase 4, D14; NIV-73). Todo texto que enseña
// al usuario un nivel por su código (el de una fuente, el de una vista del explorador, el del enlace al
// mapa de una ficha) sale de aquí, en el idioma de la página, de lo que declara la BD y por este orden:
//
//   1. la etiqueta CURADA que trae quien llama (`geo.nivel_local`, la de una ficha), traducida por su
//      texto (`nivel_local` de `meta.traduccion`);
//   2. la que sirve la jerarquía cargada, por la clave del nivel o por su nivel del dato
//      (`etiquetaServidaDeNivel`: los niveles de `/api/ubicaciones` y la raíz como una sola unidad);
//   3. el mundo como una sola unidad (`NIVEL_MUNDO` del núcleo): su nombre, el del sujeto «Mundo»;
//   4. la del catálogo de niveles en otro idioma (`nivel` de `meta.traduccion`, por su clave).
//
// Si nadie lo nombra, `null`: quien pinta decide si lo calla (una lista entre paréntesis) o dice otra
// cosa; un código con mayúscula («Pais», «Adm1») no es un nombre y no se inventa aquí.
//
// Aquí no se nombra ningún nivel (el del mundo es la constante del núcleo). Pura.
// ─────────────────────────────────────────────────────────────────────────────

import { t, type Locale } from "@/lib/i18n";
import { etiquetaCatalogo } from "@/lib/i18n/catalogo";
import { etiquetaServidaDeNivel, type Hierarchy } from "./hierarchy";
import { NIVEL_MUNDO } from "./sujeto";

export interface OpcionesNombreNivel {
  numero?: "sing" | "plur";
  locale?: Locale;
  /** La jerarquía cargada, si quien llama la tiene. */
  hierarchy?: Hierarchy | null;
  /** La etiqueta curada que trae la respuesta (`geo.nivel_local`), si la trae. */
  curada?: string | null;
}

/** El nombre DECLARADO de un nivel (ver la cabecera), o `null` si nadie lo nombra. Nunca lanza. */
export function nombreDeNivel(nivel: string, opciones: OpcionesNombreNivel = {}): string | null {
  const { numero = "sing", locale = "es", hierarchy, curada } = opciones;
  const suya = curada?.trim();
  if (suya) return etiquetaCatalogo("nivel_local", suya, "etiqueta", suya, locale);
  const servida = hierarchy ? etiquetaServidaDeNivel(hierarchy, nivel, numero) : null;
  if (servida) return servida;
  if (nivel === NIVEL_MUNDO) return t("nucleo.sujeto.mundo", undefined, locale);
  if (locale === "es") return null;
  const traducida = etiquetaCatalogo("nivel", nivel, numero === "plur" ? "label_plur" : "label_sing", "", locale);
  return traducida || null;
}

/** Los nombres declarados de unos niveles, en lista («País, Provincia»); los que nadie nombra, fuera. */
export function listaDeNiveles(niveles: readonly string[], opciones: OpcionesNombreNivel = {}): string {
  return [...new Set(niveles.map((n) => nombreDeNivel(n, opciones)).filter((x): x is string => !!x))].join(", ");
}
