// ─────────────────────────────────────────────────────────────────────────────
// UBICACIONES INFERIORES de una ubicación: las que la componen un nivel más
// abajo (las provincias de una comunidad, los municipios de una provincia…).
//
// Es el mismo gesto que la pestaña Grupos hace con los miembros de un grupo —un
// grupo es una selección de ubicaciones y aquí la selección la da la JERARQUÍA—,
// así que la lista se pinta con el mismo componente (`ListaUbicaciones`) y el
// desglose no puede contar algo distinto del agregado que ya muestra el Inspector.
//
// Este módulo es PURO: no hace fetching (de eso va `useUbicacionesInferiores`) ni
// conoce React. Resuelve QUIÉNES son los hijos entre los items ya cargados, en qué
// orden se leen y qué hay que hacerle a la vista para entrar en uno de ellos.
// ─────────────────────────────────────────────────────────────────────────────

import { codigoOficial, esFusion, esVirtual } from "./ambito";
import { profundidadDeNivel } from "./clave";
import { etiquetaDeNivel, type Hierarchy } from "./hierarchy";
import { canon, mismaUnidad, type Afectados } from "./reasignacion";
import { sobreLaRaiz } from "./raiz";
import { etiquetaCuradaPlural } from "./unidadDeNivel";
import type { Fila } from "./fila";
import type { Locale } from "@/lib/i18n";
import { compararTexto } from "@/lib/i18n/formato";
import type { NivelUbicaciones, RespuestaUbicaciones, Ubicacion } from "@/lib/territorios/ubicaciones";

/** Ubicación (o agregado) cuyo desglose se pide. */
export interface FocoInferiores {
  codigo: string;
  nivel: string;
}

/**
 * Los hijos DIRECTOS de `foco` entre `items` (que son del nivel `nivelHijos`).
 *
 * El emparejamiento va por `hierarchy.parentOf`, que resuelve por arista del grafo
 * (nación→ccaa, ccaa→provincia, y las del escenario: un municipio movido) y, cuando no la hay,
 * por el padre SERVIDO (`padreServido`): las ~8.100 aristas de municipio se recortan a propósito
 * del payload de la jerarquía, y el padre de una unidad sin arista es el que dice quien la sirvió
 * (los municipios de la respuesta de una provincia son suyos). Nunca su código cortado (fase 3,
 * C7). Los códigos se comparan en su forma OFICIAL porque los agregados llegan prefijados (`AGG:...`).
 */
export function hijosDe<T extends Fila>(
  items: readonly T[],
  foco: FocoInferiores,
  nivelHijos: string,
  hierarchy: Hierarchy,
  padreServido: (codigo: string) => string | null = () => null,
): T[] {
  const padre = codigoOficial(foco.codigo);
  return items.filter((it) => {
    const c = codigoOficial(it.clave);
    return (hierarchy.parentOf(c, nivelHijos) ?? padreServido(c)) === padre;
  });
}

/**
 * Cuántos hijos EXISTEN bajo `foco` según la jerarquía, o `null` si sus aristas no
 * viajan en el payload (municipios, secciones): sirve para la cobertura «N de M».
 * Sin aristas no se puede afirmar el total, y decir «8 de 8» cuando faltan datos
 * sería mentir sobre la cobertura.
 */
export function totalInferiores(foco: FocoInferiores, hierarchy: Hierarchy): number | null {
  const n = hierarchy.childrenOf(codigoOficial(foco.codigo), foco.nivel).length;
  return n > 0 ? n : null;
}

/**
 * El «M» de «N de M» con las reasignaciones del escenario: los hijos que la BASE da al
 * foco, menos los que SALEN y más los que ENTRAN.
 *
 * Se calcula sobre la jerarquía BASE y no sobre la efectiva porque el gate de
 * `childrenOf` (`nivelesEnumerados`) hace que, en los niveles que no viajan en aristas
 * (municipio, sección, ADM), la efectiva devuelva `[]` aunque haya aristas de override:
 * «1 de 1» para una provincia con un solo municipio entrante sería mentir. Por la misma
 * razón, si la base no conoce el total (`null`: municipios de una provincia) el efectivo
 * tampoco: no hay de dónde sacar M, y una entrada no lo crea. Para los niveles
 * enumerados (provincias de una comunidad…) coincide con `totalInferiores` de la efectiva,
 * pero aquí no depende de que el gate se mantenga.
 */
export function totalEfectivo(
  foco: FocoInferiores,
  nivelHijos: string,
  base: Hierarchy,
  afectados: Afectados,
): number | null {
  // La raíz por su código del grafo (`ES`), como la nombran los movimientos y las
  // aristas: el Inspector puede traerla por el del mapa (`ESP`).
  const miembroFoco = canon({ nivel: foco.nivel, codigo: codigoOficial(foco.codigo) }, base.raiz);
  // Las unidades VIRTUALES vivas que cuelgan del foco y son del nivel de los hijos (una
  // provincia virtual bajo una comunidad real, una comunidad virtual bajo España): no
  // vienen de ninguna reasignación a él (su padre es dato de la propia virtual), así que
  // `entradasDe` no las ve y la base no las conoce. Se compara el padre por unidad
  // CANÓNICA, no por texto: la raíz es `ES` en el grafo y `ESP` en el mapa.
  const virtualesHijas = afectados.virtualesVivas.filter(
    (v) => v.nivel === nivelHijos && v.padre !== null && mismaUnidad(v.padre, miembroFoco, base.raiz),
  ).length;
  // Una unidad virtual no existe en la base: sus hijos son EXACTAMENTE los que entran en
  // ella (sus reasignaciones vigentes) y las virtuales que cuelgan de ella. Sin esto la
  // comunidad de León diría «1» sin «de 1».
  if (esVirtual(miembroFoco.codigo)) {
    const n = afectados.entradasDe(miembroFoco).filter((m) => m.nivel === nivelHijos).length + virtualesHijas;
    return n > 0 ? n : null;
  }
  const n = totalInferiores({ ...foco, codigo: miembroFoco.codigo }, base);
  if (n === null) return null;
  const miembro = miembroFoco;
  const salen = afectados.salidasDe(miembro).filter((m) => m.nivel === nivelHijos).length;
  const entran = afectados.entradasDe(miembro).filter((m) => m.nivel === nivelHijos).length;
  return Math.max(0, n - salen + entran + virtualesHijas);
}

/**
 * Orden de lectura del desglose: de mayor a menor valor del dato activo (un desglose
 * es un ranking), las ubicaciones sin dato al final y, a igualdad, por nombre. Sin
 * dato activo (escenario electoral) manda el nombre.
 */
export function ordenarInferiores<T>(
  filas: T[],
  valorDe: (fila: T) => number | string | null,
  nombreDe: (fila: T) => string,
  locale: Locale = "es",
): T[] {
  const numerico = (f: T): number | null => {
    const v = valorDe(f);
    return typeof v === "number" && Number.isFinite(v) ? v : null;
  };
  return [...filas].sort((a, b) => {
    const va = numerico(a);
    const vb = numerico(b);
    if (va === null && vb === null) return compararTexto(nombreDe(a), nombreDe(b), locale);
    if (va === null) return 1;
    if (vb === null) return -1;
    if (va !== vb) return vb - va;
    return compararTexto(nombreDe(a), nombreDe(b), locale);
  });
}

/**
 * De QUÉ ubicación se desglosan las inferiores, a partir del foco del Inspector.
 *
 * El nivel no se puede leer del propio item: la fila (`Fila`) no lo lleva y los
 * códigos colisionan entre niveles (la CCAA "09" es Cataluña y la provincia "09" es
 * Burgos). Lo dice la FUENTE del foco, que ya resuelve `resolverFocoInspector`:
 * una ubicación es del nivel pintado, un ámbito del nivel de su ancestro de drill y
 * la raíz del nivel raíz. Un GRUPO no es una unidad de la jerarquía —es una selección
 * de ubicaciones y ya se desglosa en su propia pestaña—, así que no tiene inferiores;
 * una FUSIÓN sí los tiene, pero son sus miembros y los resuelve `miembrosDeFusion`.
 *
 * Cualquier país del mapa mundial se desglosa como la raíz (fase 3, C12b, NIV-45): qué nivel tiene
 * por debajo lo dice la jerarquía con su código (`childLevel`: España baja a sus comunidades, Francia
 * a sus regiones) y quiénes son sus hijas, `/api/ubicaciones`. Antes solo la raíz tenía desglose en el
 * nivel de los países, por su código (el de su escalera, que en el mundo no casaba con su clave).
 */
export function focoInferioresDe(c: {
  fuente: "grupo" | "ubicacion" | "ambito" | "raiz" | null;
  codigo: string | null;
  nivelActivo: string;
  nivelAmbito: string | null;
  nivelRaiz: string | null;
}): FocoInferiores | null {
  if (!c.codigo || c.fuente === null || c.fuente === "grupo") return null;
  // Una ubicación FUSIONADA sí tiene inferiores, pero no son hijas suyas en la
  // jerarquía: son los miembros que la componen. Ese desglose lo resuelve
  // `miembrosDeFusion` (lib/core/fusion.ts) sobre los items sin fusionar; aquí se
  // corta para no preguntarle a la jerarquía por un código que no es suyo.
  if (esFusion(c.codigo)) return null;
  const nivel =
    c.fuente === "ubicacion" ? c.nivelActivo : c.fuente === "ambito" ? c.nivelAmbito : c.nivelRaiz;
  if (!nivel) return null;
  return { codigo: c.codigo, nivel };
}

/**
 * La profundidad declarada de un nivel (la de su cartografía: el país 0, las comunidades o las
 * regiones 1…): la que dice la jerarquía o, en un nivel servido, su propia clave. `null` si no se sabe.
 * Es la que se pide a `/api/ubicaciones`. Pura.
 */
export function profundidadDelNivel(nivel: string, hierarchy: Pick<Hierarchy, "level">): number | null {
  return hierarchy.level(nivel)?.profundidad ?? profundidadDeNivel(nivel);
}

/**
 * Las hijas de una ubicación en la BD, de su respuesta de `/api/ubicaciones` (las del primer nivel bajo
 * ella), las de la profundidad de `nivelHijos`. `null` si aún no se sabe (sin respuesta, o una que no
 * las trae). Pura.
 */
export function hijasServidas(
  respuesta: Pick<RespuestaUbicaciones, "ubicaciones"> | null | undefined,
  profundidad: number | null,
): readonly Ubicacion[] | null {
  const us = respuesta?.ubicaciones;
  if (!Array.isArray(us) || profundidad === null) return null;
  return us.filter((u) => u.profundidad === profundidad);
}

/**
 * La etiqueta en plural de las hijas de una ubicación, para «ver …» y el rótulo del desglose: la del
 * nivel en la jerarquía si es curada (la de `geo.nivel_local` de la cartografía de la vista, ya en el
 * idioma de la página: «Provincias», «Departamentos»); si es la genérica (un nivel servido de la vista
 * del mundo, que no es de ningún país), la que la cartografía de la propia ubicación da a ese nivel
 * (`servidos`, su `/api/ubicaciones`: Francia desde el mundo, «Regiones»); si no, la genérica. Pura.
 */
export function etiquetaDeHijas(
  nivelHijos: string,
  hierarchy: Hierarchy,
  servidos: readonly NivelUbicaciones[] | null | undefined,
  locale: Locale = "es",
): string {
  const curada = etiquetaCuradaPlural(nivelHijos, hierarchy, locale);
  if (curada) return curada;
  const p = profundidadDelNivel(nivelHijos, hierarchy);
  const servida = p === null ? null : (servidos ?? []).find((n) => profundidadDeNivel(n.clave) === p)?.etiquetaPlural?.trim();
  return servida || etiquetaDeNivel(hierarchy, nivelHijos, "plur", locale);
}

/**
 * ¿Valen para la vista los niveles que el servidor da a una ubicación? En una vista con fecha (el
 * mapa de un año, con una cartografía histórica) solo los de una cartografía con fecha: los de una de
 * hoy (las comunidades de España del IGN, que el servidor da a España con cualquier cartografía) no
 * existían ese año, y bajar a ellos enseñaría el presente con el dato de hoy bajo un mapa de 1900. Sin
 * fecha, valen todos. `null` mientras no hay respuesta (fase 3, C12b, ronda 1). Pura.
 */
export function nivelesValenEnLaVista(
  respuesta: Pick<RespuestaUbicaciones, "cartografia"> | null | undefined,
  fechada: boolean,
): boolean | null {
  if (!respuesta) return null;
  return !fechada || respuesta.cartografia?.conFecha === true;
}

/** `n_hijos` de la feature de una unidad (el camino general lo estampa en cada una), si lo trae. */
export function nHijosDeLaFeature(props: Record<string, unknown> | null | undefined): number | null {
  const n = props?.n_hijos;
  return typeof n === "number" && Number.isInteger(n) && n >= 0 ? n : null;
}

/**
 * El nivel en que se ENTRA desde una ubicación del mapa («ver …» del Inspector, fase 3, C12b, UI-28):
 * el que cuelga de la suya con su código (`childLevel`: la rama la elige la unidad), si lo hay y la
 * unidad no dice que no tiene hijas (`n_hijos` = 0 en su feature: la cartografía no llega más hondo
 * en ella). Antes, en el nivel de los países, solo una unidad con partidos (España mirando una
 * elección): el resultado electoral hacía de «tiene niveles por debajo». `null` = no se entra. Pura.
 */
export function nivelAlEntrar(
  nivel: string,
  codigo: string,
  hierarchy: Pick<Hierarchy, "childLevel">,
  props?: Record<string, unknown> | null,
): string | null {
  if (esFusion(codigo)) return null;
  const hijo = hierarchy.childLevel(nivel, codigoOficial(codigo).trim());
  return hijo !== null && nHijosDeLaFeature(props) !== 0 ? hijo : null;
}

/**
 * El nivel al que SUBE el «volver» del Inspector (`drillUp`, fase 3, C12b, UI-27): con un camino de
 * drill, el del último paso (se sale de la unidad en la que se entró); sin él, el nivel de encima del
 * de la vista, salvo en los que miran desde la raíz hacia arriba (los países, las subregiones del mapa
 * mundial: subir ahí no es volver de ningún sitio). `null` = no hay «volver». Antes, una lista de
 * niveles por su nombre con sus rótulos («volver a España», «volver al municipio»). Pura.
 */
export function nivelAlVolver(
  drillPath: readonly { nivel: string }[],
  nivel: string,
  hierarchy: Hierarchy,
): string | null {
  const ultimo = drillPath[drillPath.length - 1];
  if (ultimo) return ultimo.nivel;
  if (sobreLaRaiz(nivel, hierarchy)) return null;
  return hierarchy.parentLevel(nivel);
}

/**
 * Qué hay que hacerle a la VISTA para pasar a inspeccionar una ubicación inferior.
 *
 *  · `seleccionar` los hijos ya son el nivel pintado → basta con fijar la selección.
 *  · `entrar`      el foco es lo que se está pintando → se entra en él (drillDown),
 *                  que baja al nivel de sus hijos conservando el ámbito.
 *  · `verNivel`    el foco es un ancestro del drill (o la raíz) y sus hijos no son el
 *                  nivel pintado → se salta directo al nivel de los hijos; `verNivel`
 *                  conserva los ancestros por encima, así que el ámbito no se pierde.
 *
 * `drillDown` empuja al `drillPath` el NIVEL ACTIVO, no el del foco: por eso «entrar»
 * solo vale cuando coinciden.
 */
export type AccionInferior =
  | { tipo: "seleccionar" }
  | { tipo: "entrar"; codigo: string }
  | { tipo: "verNivel"; nivel: string };

export function accionVerInferior(c: {
  nivelActivo: string;
  nivelFoco: string;
  nivelHijos: string;
  codigoFoco: string;
}): AccionInferior {
  if (c.nivelHijos === c.nivelActivo) return { tipo: "seleccionar" };
  if (c.nivelFoco === c.nivelActivo) return { tipo: "entrar", codigo: codigoOficial(c.codigoFoco) };
  return { tipo: "verNivel", nivel: c.nivelHijos };
}
