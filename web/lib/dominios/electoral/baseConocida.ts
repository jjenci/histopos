/**
 * Las unidades de la BASE electoral (las circunscripciones: las provincias) que han llegado por su
 * clave (`id:N`, fase 3, C6a). Hasta C6a una provincia se reconocía por llevar su código INE en vez de
 * una clave, y una unidad por su clave (una comunidad desde C5a, un país desde C3) era siempre un
 * agregado: la suma de sus circunscripciones, donde una edición de sus cifras electorales no movería
 * nada (`esAgregadoElectoral`, `./inspector.ts`). Desde C6a las provincias también van por su clave, y
 * lo que las distingue es haber llegado como filas de la base: el adaptador (`./baseProvincial.ts`) las
 * anota aquí al re-clavarlas. El motor casa la circunscripción por esa misma clave, así que una
 * edición en una de ellas sí mueve su reparto.
 *
 * Desde C7 también los municipios, que llegan por su clave con sus resultados (la misma consulta,
 * `consultaResultadosPorClave`): sus cifras son suyas, no la suma de nadie, y se editaban por su
 * código INE.
 *
 * Un registro del módulo, sin React (lo lee el slice de versiones): la clave de una unidad es la de su
 * entidad y no cambia de una elección a otra, así que lo anotado vale para todas.
 */
const CLAVES = new Set<string>();

/** Anota como unidades de la base las filas re-claveadas (las que llevan su entidad). */
export function anotarUnidadesDeLaBase(filas: readonly { clave: string; entidad_id?: number }[]): void {
  for (const f of filas) if (f.entidad_id != null) CLAVES.add(f.clave);
}

/** ¿Es `codigo` la clave de una unidad de la base (una circunscripción)? */
export function esUnidadDeLaBase(codigo: string): boolean {
  return CLAVES.has(codigo);
}
