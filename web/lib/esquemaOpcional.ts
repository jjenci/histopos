// ─────────────────────────────────────────────────────────────────────────────
// Objetos del esquema que la app sabe usar pero que una BD todavía puede no tener.
//
// La app y la ingesta se despliegan por separado: la web puede llegar antes que las
// migraciones que crean una función o una vista nueva (los gobiernos, 151-153). Esa
// ausencia no es un fallo de la app sino un estado conocido de la BD, y la respuesta
// correcta es decirlo («falta aplicar la 153»), no un 500.
//
// Pero SOLO esa ausencia. Se traga el 42883 (función que no existe) o el 42P01 (tabla o
// vista que no existe) cuyo mensaje nombre, como palabra entera, uno de los objetos que
// el llamante declara opcionales. Cualquier otra cosa se relanza: una columna que falta
// (42703) es una migración a medias, un permiso denegado (42501) es un rol mal
// configurado, y un 42883 de OTRA función es un error de la app (una firma mal tipada).
//
// Mensajes literales de Postgres 16, fijados contra una copia de la BD a la 145:
//   function hist.gobiernos_en(bigint[], date, boolean) does not exist   (42883)
//   relation "hist.posicion_politica" does not exist                      (42P01)
// ─────────────────────────────────────────────────────────────────────────────

const CODIGOS_FALTA = new Set(["42883", "42P01"]);

function escapar(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/**
 * ¿Es `e` el error de Postgres de que falta uno de `nombres` (`esquema.objeto`)? Exige el
 * código (42883 o 42P01) y el nombre entero en el mensaje: `hist.gobierno_en` no casa con
 * `hist.gobierno_entero`.
 */
export function faltaElObjeto(e: unknown, nombres: readonly string[]): boolean {
  if (typeof e !== "object" || e === null) return false;
  const { code, message } = e as { code?: unknown; message?: unknown };
  if (typeof code !== "string" || !CODIGOS_FALTA.has(code)) return false;
  if (typeof message !== "string") return false;
  return nombres.some((n) => new RegExp(`(^|[^\\w.])${escapar(n)}(?![\\w])`).test(message));
}

/**
 * Corre `fn` y, si falla porque falta uno de `nombres`, devuelve `siFalta` en vez del
 * error. Cualquier otro error se relanza tal cual.
 */
export async function conObjetoOpcional<T, F>(
  nombres: readonly string[],
  fn: () => Promise<T>,
  siFalta: F,
): Promise<T | F> {
  try {
    return await fn();
  } catch (e) {
    if (faltaElObjeto(e, nombres)) return siFalta;
    throw e;
  }
}

/** Los objetos de la ingesta de gobiernos (migraciones 151-153 y 188) que lee la app. */
export const OBJETOS_GOBIERNO = [
  "hist.gobierno_celdas",
  "hist.gobiernos_en",
  "hist.gobierno_en",
  "hist.v_mandato",
  "hist.partido_de",
  "hist.party",
  "hist.posicion_politica",
  "hist.v_party_position",
  "hist.v_affiliation",
] as const;

/** Los objetos de las migraciones 167-169 de la ingesta (cartografías y niveles) que lee `/api/ubicaciones`. */
export const OBJETOS_UBICACIONES = [
  "geo.cartografia",
  "geo.cartografia_fuente",
  "geo.ubicacion_nivel",
  "geo.ubicacion_de",
  "geo.cartografia_de",
  "geo.profundidad_de",
  "geo.niveles_de",
  "geo.hijas_de",
] as const;

/** El aviso cuando la BD no tiene todavía las migraciones de cartografías y niveles. */
export const AVISO_SIN_UBICACIONES = "Falta aplicar las migraciones 167-169 de la ingesta (cartografías y niveles)";

/**
 * Lo que lee además `/api/geom` por el camino general (fase 3, S3): la geometría a varias
 * resoluciones de la migración 170 y sus lectoras.
 */
export const OBJETOS_GEOMETRIA = [
  ...OBJETOS_UBICACIONES,
  "geo.resolucion",
  "geo.frontera_resolucion",
  "geo.geometria_resolucion",
  "geo.puntos_resolucion",
] as const;

/** El aviso cuando la BD no tiene todavía la migración de la geometría por resoluciones. */
export const AVISO_SIN_GEOMETRIA =
  "Falta aplicar las migraciones 167-170 de la ingesta (cartografías, niveles y geometría por resoluciones)";
