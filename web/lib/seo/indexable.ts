// ─────────────────────────────────────────────────────────────────────────────
// Qué fichas se indexan. UNA lista, leída por el sitemap (qué incluir), por el
// `robots` de cada ficha (index/noindex) y por el canonical (con qué código se nombra).
//
// No es una lista de niveles escritos a mano en la ficha: es política sobre los
// ESQUEMAS DE CÓDIGO del modelo único de entidades. Una entidad es indexable si tiene
// un código de alguno de estos esquemas y cumple lo que la regla exige. El orden es la
// prioridad: el código canónico es el del primero que la entidad tenga (España tiene
// alpha2 y alpha3, y las polities históricas no tienen código primario).
//
// Fuera, a propósito: secciones, mesas, asentamientos, agrupaciones y las divisiones del
// mundo (`world_admin_area`, ~3.200 de ADM1: segunda tanda, a activar tras mirar la
// cobertura real). Si se quiere cambiar la política sin desplegar, ver «migración
// recomendada» en `docs/seo.md`.
//
// Puro: sin BD. Las consultas arman sus parámetros desde aquí, sin duplicar la lista.
// ─────────────────────────────────────────────────────────────────────────────

export interface ReglaIndexable {
  esquema: string;
  /** El tipo de schema.org con el que se describe en los datos estructurados. */
  schemaOrg: "Country" | "AdministrativeArea" | "Place";
  /** Solo se indexa si la entidad tiene alguna frontera (`geo.entidad_frontera`). */
  exigeFrontera?: boolean;
  /** Solo se indexa si la entidad tiene alguna serie de datos (`catalogo_entidad_serie`). */
  exigeSerie?: boolean;
}

export const POLITICA_INDEXABLE: readonly ReglaIndexable[] = [
  { esquema: "iso_3166_1_alpha3", schemaOrg: "Country" },
  { esquema: "ine_ccaa", schemaOrg: "AdministrativeArea" },
  { esquema: "ine_provincia", schemaOrg: "AdministrativeArea" },
  // `AdministrativeArea` y no `City`: no todo municipio es una ciudad.
  { esquema: "ine_municipio", schemaOrg: "AdministrativeArea", exigeSerie: true },
  // Una polity histórica no es un país de hoy: `Place` no afirma más de lo que se sabe.
  { esquema: "hist_polity", schemaOrg: "Place", exigeFrontera: true },
];

export interface CodigoSimple {
  esquema: string;
  codigo: string;
}

/** Los esquemas de la política, en orden de prioridad. */
export function esquemasIndexables(politica: readonly ReglaIndexable[] = POLITICA_INDEXABLE): string[] {
  return politica.map((r) => r.esquema);
}

export function esquemasQueExigenSerie(politica: readonly ReglaIndexable[] = POLITICA_INDEXABLE): string[] {
  return politica.filter((r) => r.exigeSerie).map((r) => r.esquema);
}

export function esquemasQueExigenFrontera(politica: readonly ReglaIndexable[] = POLITICA_INDEXABLE): string[] {
  return politica.filter((r) => r.exigeFrontera).map((r) => r.esquema);
}

/**
 * El código con el que se nombra la entidad en su URL canónica: el de mayor prioridad de la
 * política, o `null` si no tiene ninguno (entonces la ficha no es indexable).
 */
export function codigoCanonico(
  codigos: readonly CodigoSimple[],
  politica: readonly ReglaIndexable[] = POLITICA_INDEXABLE,
): CodigoSimple | null {
  for (const r of politica) {
    const c = codigos.find((k) => k.esquema === r.esquema);
    if (c) return c;
  }
  return null;
}

/** `entidad:iso_3166_1_alpha3:ESP`, o `null` si la política no la nombra. */
export function urnCanonicoPorPolitica(
  codigos: readonly CodigoSimple[],
  politica: readonly ReglaIndexable[] = POLITICA_INDEXABLE,
): string | null {
  const c = codigoCanonico(codigos, politica);
  return c ? `entidad:${c.esquema}:${c.codigo}` : null;
}

export interface Cobertura {
  tieneSerie: boolean;
  tieneFrontera: boolean;
}

/** ¿La entidad cumple la regla de su código canónico? */
export function esIndexable(
  codigos: readonly CodigoSimple[],
  cobertura: Cobertura,
  politica: readonly ReglaIndexable[] = POLITICA_INDEXABLE,
): boolean {
  const c = codigoCanonico(codigos, politica);
  if (!c) return false;
  const regla = politica.find((r) => r.esquema === c.esquema);
  if (!regla) return false;
  if (regla.exigeSerie && !cobertura.tieneSerie) return false;
  if (regla.exigeFrontera && !cobertura.tieneFrontera) return false;
  return true;
}
