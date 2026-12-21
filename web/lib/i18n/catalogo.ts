/**
 * Los textos del catálogo de la BD en otro idioma (`meta.traduccion`, `/api/i18n/catalogo`).
 *
 * Se traducen AL MOSTRARLOS, y las consultas no cambian: unidades y metadatos se comparan en la
 * lógica (`lib/core/formula.ts`, la elección de variantes en `lib/queries.ts`), así que el valor
 * en español sigue siendo la identidad y aquí solo se pide su etiqueta. Sin traducción, el español.
 *
 * Es un registro de módulo, y no un parámetro, porque son datos de solo lectura e iguales para
 * todas las peticiones: no hay estado de nadie que se pueda cruzar. Lo que sí es por petición,
 * el idioma, sigue yendo como parámetro.
 *
 * Puro, sin React ni BD. En cliente lo rellena `IdiomaIngles`; en servidor, `asegurarCatalogo`
 * (`./catalogoServidor`).
 */
import type { Locale } from "./rutas";

/** `ambito → campo → clave → texto`. El formato de `clave` por ámbito, en el README de datamaps-ingest. */
export type CatalogoI18n = Record<string, Record<string, Record<string, string>>>;

export type AmbitoCatalogo =
  | "indicador"
  | "unidad"
  | "dimension"
  | "dimension_valor"
  | "expresion_destacada"
  | "metadato"
  | "nivel"
  | "nivel_local"
  | "cartografia"
  | "hist_vocab"
  | "meta_objeto"
  | "meta_faceta"
  | "meta_tipo_relacion"
  | "eleccion"
  // El catálogo electoral (181): rótulo de la cámara, de los tiers y del vocabulario (fase 5, P5).
  | "jurisdiccion"
  | "jurisdiccion_tier"
  | "vocabulario"
  | "bloque"
  | "dataset"
  | "licencia"
  | "comando"
  | "comando_param"
  | "meta_campo"
  | "meta_campo_opcion"
  | typeof AMBITO_PAISES
  | "region";

const CATALOGOS: Partial<Record<Locale, CatalogoI18n>> = {};

let version = 0;
const oyentes = new Set<() => void>();

/** Pone un catálogo a disposición de `etiquetaCatalogo` y avisa a quien esté pintando. */
export function registrarCatalogo(locale: Locale, catalogo: CatalogoI18n): void {
  CATALOGOS[locale] = catalogo;
  version += 1;
  oyentes.forEach((o) => o());
}

export function catalogoRegistrado(locale: Locale): boolean {
  return CATALOGOS[locale] !== undefined;
}

/** Para `useSyncExternalStore`: el catálogo llega después del primer pintado. */
export function suscribirCatalogo(oyente: () => void): () => void {
  oyentes.add(oyente);
  return () => oyentes.delete(oyente);
}
export const versionCatalogo = () => version;

/**
 * La etiqueta de un texto del catálogo. `espanol` es el valor que llega de la consulta: en español
 * o sin traducción, sale tal cual. Nunca lanza.
 */
export function etiquetaCatalogo(
  ambito: AmbitoCatalogo,
  clave: string | null | undefined,
  campo: string,
  espanol: string,
  locale: Locale = "es",
): string {
  if (locale === "es" || clave == null) return espanol;
  return CATALOGOS[locale]?.[ambito]?.[campo]?.[clave] ?? espanol;
}

/** Atajo para unidades: su clave es el propio texto en español. */
export function etiquetaUnidad(unidad: string, locale: Locale = "es"): string {
  return etiquetaCatalogo("unidad", unidad, "etiqueta", unidad, locale);
}

/** Atajo para metadatos de variantes: su clave también es el propio texto. */
export function etiquetaMetadato(valor: string, locale: Locale = "es"): string {
  return etiquetaCatalogo("metadato", valor, "etiqueta", valor, locale);
}

/**
 * Donde están los nombres de los países: por su código ISO 3166-1 alfa-3, y el ámbito se llama como
 * ese esquema (`geo.entidad_codigo`), no como un nivel. Los leen el explorador y el servidor
 * (`lib/agentes/etiquetas.ts`: una ficha, un enlace, una ubicación de `/api/ubicaciones`); el mapa
 * no, que recibe los nombres ya en el idioma de la página (fase 3, C4).
 */
export const AMBITO_PAISES = "iso_3166_1_alpha3";

/** El nombre de un país por su ISO alfa-3. */
export function nombrePais(iso3: string | null | undefined, espanol: string, locale: Locale = "es"): string {
  return etiquetaCatalogo(AMBITO_PAISES, iso3, "nombre", espanol, locale);
}

/** Todos los nombres de país del idioma, `ISO alfa-3 → nombre` (vacío en español). */
export function tablaPaises(locale: Locale): Readonly<Record<string, string>> {
  return CATALOGOS[locale]?.[AMBITO_PAISES]?.nombre ?? {};
}

/** Un campo entero, `clave → texto`: para una expresión del mapa, que no se pide clave a clave. */
export function tablaCatalogo(ambito: AmbitoCatalogo, campo: string, locale: Locale): Readonly<Record<string, string>> {
  return CATALOGOS[locale]?.[ambito]?.[campo] ?? {};
}

/** Un rótulo o ayuda de un campo del metamodelo. El valor editable sigue siendo el original. */
export function textoCampo(
  objeto: string,
  campo: { clave: string; label: string; ayuda?: string | null },
  que: "label" | "ayuda",
  locale: Locale = "es",
): string {
  return etiquetaCatalogo("meta_campo", `${objeto}/${campo.clave}`, que, campo[que] ?? "", locale);
}

/** Vacía el registro. Solo para tests. */
export function vaciarCatalogos(): void {
  for (const k of Object.keys(CATALOGOS) as Locale[]) delete CATALOGOS[k];
}
