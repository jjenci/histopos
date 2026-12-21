/**
 * Las cartografías y lo electoral.
 *
 * 1. Sobre qué cartografías vale lo electoral. Un resultado electoral casa con las circunscripciones
 *    de hoy: sobre fronteras históricas (OpenHistoricalMap y las interpretaciones de `hist.*`) no hay
 *    elección que leer en ningún año, ni el resultado entero ni una medida suya (el % de un
 *    partido, la participación, el ganador en otra elección). Lo declaran TODAS las medidas y lentes
 *    del dominio (por defecto, en `descriptores.ts` y `descriptoresLente.ts`), y la vista cae a «sin
 *    dato» con el mapa político (`vistaParaCartografia`, `lib/core/datoActivo.ts`; la incidencia 51).
 *
 * 2. La cartografía que APORTA el dominio (fase 3, C13; `Dominio.cartografia`): las circunscripciones
 *    de la elección activa en su tier. Su recorte es el de UNA elección (cada elección trae sus
 *    fronteras, vigentes en su fecha) y su país, el de la elección: no es un nivel del árbol del
 *    núcleo ni de `geo.cartografia`. Cuelga del país de la elección de fuera activa (o, mientras no ha
 *    llegado su fila, del país del drill de una vista por circunscripciones: un enlace en frío), y se
 *    pide por el camino general con la cartografía `electoral:<elección>:<tier>`, que sirve el lector
 *    del módulo (`servidor/cartografia.ts`). Dentro de ella hay dos niveles: el de las
 *    circunscripciones de la vista (las del tier que no contienen a otras del mismo tier) y el de las
 *    que las contienen (los Länder sobre los Wahlkreise, los plurinominali sobre los uninominali), su
 *    frontera superior. Quién contiene a quién viaja como el `padre` servido de cada unidad, como en
 *    cualquier otro nivel (ELL-61): ningún consumidor interpreta marcas.
 */
import type { Cartografia } from "@/lib/core/cartografia";
import { idCartografiaDeDominio, partirCartografiaDeDominio } from "@/lib/core/cartografiaDominio";
import { NIVEL_CIRCUNSCRIPCION } from "@/lib/core/eleccion";
import type { CartografiaDominio, EstadoCartografia } from "@/lib/dominios/tipos";
import { manifiestoElectoral } from "./manifiesto";
import { eleccionVistaDe } from "./eleccionVista";

/** Lo electoral vale sobre una cartografía sin fecha (las de hoy, o una que el catálogo no tiene). */
export const admiteCartografiaElectoral = (c: Cartografia | null): boolean => c?.conFecha !== true;

/** El nivel de las circunscripciones de la vista en la cartografía electoral (el país es el 0). */
export const NIVEL_UNIDADES_ELECTORAL = "2";
/** El de las circunscripciones que las contienen (su frontera superior). */
export const NIVEL_CONTENEDORAS_ELECTORAL = "1";

/** El id de la cartografía electoral de una elección y un tier (`electoral:<elección>:<tier>`). */
export function idCartografiaElectoral(eleccionId: string, tier: number): string {
  return idCartografiaDeDominio(manifiestoElectoral.id, `${eleccionId}:${tier}`);
}

/** La elección y el tier de una cartografía electoral; `null` si no es una. */
export function leerCartografiaElectoral(id: string | null | undefined): { eleccionId: string; tier: number } | null {
  const d = partirCartografiaDeDominio(id);
  if (!d || d.dominio !== manifiestoElectoral.id) return null;
  const m = /^(.+):([12])$/.exec(d.parametro);
  return m ? { eleccionId: m[1]!, tier: Number(m[2]) } : null;
}

const SIN_AMBITOS: readonly string[] = Object.freeze([]);

/**
 * De qué países cuelgan las circunscripciones: los códigos del país de la elección de fuera activa
 * (`paisEleccion`, los que fija el slice al conocer la elección) o, mientras no llega la lista de
 * elecciones, el del ámbito de una vista por circunscripciones (un enlace en frío: su drill es el país
 * de la elección, `vistaParaEleccion`). Con una elección que se mira en el árbol, de ninguno.
 */
export function ambitosCircunscripciones(estado: EstadoCartografia): readonly string[] {
  if (estado.paisEleccion && estado.paisEleccion.length > 0) return estado.paisEleccion;
  if (estado.nivel !== CARTOGRAFIA_ELECTORAL.nivel) return SIN_AMBITOS;
  const pais = estado.drillPath?.[estado.drillPath.length - 1]?.codigo;
  return pais ? [pais] : SIN_AMBITOS;
}

/** La cartografía de las circunscripciones de la elección y el tier de la coordenada; sin elección, ninguna. */
export function idCircunscripciones(estado: EstadoCartografia): string | null {
  const eleccionId = eleccionVistaDe(estado);
  return eleccionId ? idCartografiaElectoral(eleccionId, estado.tier ?? 1) : null;
}

/** La cartografía del módulo. Su nivel (`NIVEL_CIRCUNSCRIPCION`) se lee de aquí en todo el cliente. */
export const CARTOGRAFIA_ELECTORAL: CartografiaDominio = {
  nivel: NIVEL_CIRCUNSCRIPCION,
  claveEtiqueta: "dominios.electoral.cartografia.circunscripcion",
  claveEtiquetaPlural: "dominios.electoral.cartografia.circunscripciones",
  nivelUnidades: NIVEL_UNIDADES_ELECTORAL,
  nivelContenedoras: NIVEL_CONTENEDORAS_ELECTORAL,
  ambitos: ambitosCircunscripciones,
  id: idCircunscripciones,
};
