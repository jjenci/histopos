/**
 * LA CARTOGRAFÍA QUE APORTA UN DOMINIO (generalización, fase 3, C13): un recorte del territorio que
 * no está en el catálogo de cartografías de la BD (`geo.cartografia`) porque es de una coordenada del
 * dominio (las circunscripciones de UNA elección y UN tier: cada elección trae su recorte), y que la
 * vista pide y pinta por el camino general, como cualquier otra: `/api/geom?ambito=<país>&nivel=<k>
 * &cartografia=<id>`.
 *
 * Su id dice de qué dominio es y con qué parámetro (`<dominio>:<parámetro>`, p. ej. el de una
 * elección y su tier); el servidor la delega en el lector que registra ese dominio
 * (`lib/dominios/servidor.ts`), y con el dominio apagado no existe. El núcleo no sabe qué hay dentro:
 * solo la gramática del id. Pura.
 */

/** Una cartografía del catálogo de la BD: su id (`geo.cartografia.id`). */
export const RE_CARTOGRAFIA_CATALOGO = /^[a-z0-9_]{1,64}$/;

/**
 * Una cartografía de dominio: `<dominio>:<parámetro>`. El parámetro, lo que el dominio quiera dentro
 * de un trozo de URL sin escapes raros (letras, cifras, `_`, `-`, `.` y `:`).
 */
const RE_CARTOGRAFIA_DOMINIO = /^([a-z][a-z0-9_]{0,31}):([A-Za-z0-9_.:-]{1,160})$/;

/** ¿Es un id de cartografía que se puede pedir (del catálogo o de un dominio)? */
export const esIdCartografia = (id: string): boolean =>
  RE_CARTOGRAFIA_CATALOGO.test(id) || RE_CARTOGRAFIA_DOMINIO.test(id);

/** El id de la cartografía de `dominio` con `parametro`. */
export function idCartografiaDeDominio(dominio: string, parametro: string): string {
  const id = `${dominio}:${parametro}`;
  if (!RE_CARTOGRAFIA_DOMINIO.test(id)) throw new Error(`cartografía de dominio inválida: ${id}`);
  return id;
}

/** El dominio y el parámetro de una cartografía de dominio; `null` si es del catálogo (o no es un id). */
export function partirCartografiaDeDominio(id: string | null | undefined): { dominio: string; parametro: string } | null {
  const m = id ? RE_CARTOGRAFIA_DOMINIO.exec(id) : null;
  return m ? { dominio: m[1]!, parametro: m[2]! } : null;
}
