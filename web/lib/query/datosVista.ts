/**
 * DÓNDE PIDE EL PUNTO ÚNICO EL DATO DE UN NIVEL (generalización, fase 4, D6a). Desde D6a el punto
 * único (`useIndicadorData`) pide `/api/datos`, que necesita el ámbito (un token de ubicación) y la
 * cartografía, además del nivel del dato. La pregunta de hoy no los tenía: `/api/indicadores` servía el
 * nivel ENTERO (sin ámbito) y su adaptador elegía la cartografía por el nombre del nivel.
 *
 * Aquí se piden con los de la ESCALERA DE LA VISTA a la que pertenece el nivel, tal como los sirve
 * `/api/ubicaciones` (la respuesta del mundo, la que pide `useHierarchy`):
 *   · un nivel de un ámbito con cartografía propia (sus niveles, y el de la raíz como una sola unidad
 *     de la jerarquía que se compone con ellos: la escalera de España), en ese ámbito y su cartografía;
 *   · cualquier otro (el mundo como una unidad, sus regiones y subregiones, los países, las divisiones
 *     de cualquier país, las cartografías con fecha), en el mundo (el token del nivel y el código con
 *     los que el mundo existe en el dato, `NIVEL_MUNDO`/`CODIGO_MUNDO`: la raíz, que no filtra) y la
 *     cartografía de la vista (la elegida, o la del mundo por defecto).
 * Es lo que sirve hoy la ruta vieja en cada nivel: con el ámbito de la escalera de la raíz no se
 * filtra nada que hoy se sirva (D6a lo demuestra nivel a nivel). El ámbito MÁS ESTRECHO de una vista
 * (el país en el que se ha entrado, la comunidad del drill) recortaría lo servido: es una decisión
 * pendiente, no de este paso.
 *
 * `null` = no se sabe aún (sin la respuesta del mundo, o con un ámbito propio sin sus niveles): quien
 * pide espera o, si la jerarquía ha fallado, pide por la ruta vieja como siempre. Pura.
 */
import { CODIGO_MUNDO, NIVEL_MUNDO } from "@/lib/core/sujeto";
import type { DondePedir } from "@/lib/core/respuestaIndicadores";
import type { RespuestaUbicaciones } from "@/lib/territorios/ubicaciones";

/** El token del mundo en el dato (la raíz): su nivel y su código, los del núcleo. */
export const TOKEN_MUNDO = `${NIVEL_MUNDO}:${CODIGO_MUNDO}`;

/** Por respuesta del mundo (la de la caché): los niveles del dato de cada ámbito propio. */
const PROPIOS = new WeakMap<RespuestaUbicaciones, { clave: string; cartografia: string; niveles: ReadonlySet<string> }[] | null>();

function propiosDe(mundo: RespuestaUbicaciones): { clave: string; cartografia: string; niveles: ReadonlySet<string> }[] | null {
  let out = PROPIOS.get(mundo);
  if (out !== undefined) return out;
  out = [];
  for (const a of mundo.ambitosPropios ?? []) {
    if (!a.respuestas) {
      out = null;
      break;
    }
    const niveles = new Set<string>();
    for (const n of a.respuestas.ambito.niveles) if (n.nivelDato) niveles.add(n.nivelDato);
    // La raíz como una sola unidad: su nivel del dato, el que declara el mundo para el ámbito (D14).
    if (a.nivelDato) niveles.add(a.nivelDato);
    out.push({ clave: a.clave, cartografia: a.cartografia, niveles });
  }
  PROPIOS.set(mundo, out);
  return out;
}

/**
 * Dónde se pide el dato del nivel `nivelDato` (ver la cabecera): con la respuesta del mundo de
 * `/api/ubicaciones` y la cartografía elegida para la vista (`fuenteFronteras`; `null` = la de defecto).
 */
export function dondeDeLaVista(
  nivelDato: string,
  mundo: RespuestaUbicaciones | null | undefined,
  cartografiaVista: string | null,
): DondePedir | null {
  if (!mundo) return null;
  const propios = propiosDe(mundo);
  if (!propios) return null;
  for (const a of propios) {
    if (a.niveles.has(nivelDato)) return { ambito: a.clave, cartografia: a.cartografia, nivel: nivelDato };
  }
  return { ambito: TOKEN_MUNDO, cartografia: cartografiaVista ?? mundo.cartografia.id, nivel: nivelDato };
}
