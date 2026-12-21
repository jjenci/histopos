// ─────────────────────────────────────────────────────────────────────────────
// El ámbito de un enlace por la CLAVE de una ubicación (generalización, fase 3, § 0.1 y C5a).
//
// Un paso de `a=` es `nivel:codigo` (`pais:id:281571`, `ccaa:id:283077`). Desde C5a también puede
// ser solo el token de la ubicación, sin nivel: `a=id:N` (la clave de España, de una comunidad o,
// desde C6a, de una provincia) o
// `a=iso_3166_1_alpha3:FRA` (Francia por su código), como lo acepta el servidor. Qué nivel es lo
// dice el dato, no el cliente (`nivelDeUbicacion`): la profundidad declarada que sirve
// `/api/ubicaciones` para ese token si es la de un solo nivel (un país, 0; una subregión, −1) y, si
// no, la fila de la ubicación en el listado de la raíz (una hija de España es del nivel que cuelga
// de ella por su rama: las comunidades). El paso se reescribe con su clave canónica.
//
// Con el ámbito en la raíz de la jerarquía (España) o en una unidad de su rama (una comunidad), un
// nivel por su profundidad (`n=1`, `n=2`) es el de esa profundidad bajo ella por su rama: la
// escalera del catálogo (`n=1` son sus comunidades, por el mismo camino que las regiones de
// Francia; `n=2` bajo una comunidad, sus provincias), hasta que la nación sea el país (C9).
//
// Puro: sin React ni store. Lo usan `ResolverAmbitoEnlace` y `ConfirmarNivel`.
// ─────────────────────────────────────────────────────────────────────────────

import { codigoOficial } from "@/lib/core/ambito";
import { PROFUNDIDAD_PAIS, esClaveEntidad, leerClave, nivelDeProfundidad, profundidadDeNivel } from "@/lib/core/clave";
import type { Hierarchy } from "@/lib/core/hierarchy";
import { esCodigoDeLaRaiz } from "@/lib/core/menuUbicacion";
import { enLaRamaDeLaRaiz as enLaRamaDeLaRaizNivel } from "@/lib/core/raiz";
import type { RespuestaUbicaciones } from "@/lib/territorios/ubicaciones";

/** Un paso del camino de un enlace. */
export interface PasoEnlace {
  nivel: string;
  codigo: string;
}

/**
 * ¿Es el paso el token de una ubicación (`id:N`, `<esquema>:<codigo>`) y no un paso de un nivel?
 * Lo es si su «nivel» no es ninguno de los que la jerarquía cargada sabe nombrar (`conocidos`), no
 * es una profundidad (un nivel servido que aún no ha llegado) y, unido a su código, tiene la forma
 * de un token.
 */
export function esPasoPorToken(paso: PasoEnlace, conocidos: ReadonlySet<string>): boolean {
  if (conocidos.has(paso.nivel) || profundidadDeNivel(paso.nivel) !== null) return false;
  return leerClave(tokenDePaso(paso)) !== null;
}

/** El token de un paso por token (`id` + `N` → `id:N`). */
export function tokenDePaso(paso: PasoEnlace): string {
  return `${paso.nivel}:${paso.codigo}`;
}

/**
 * El nivel de la jerarquía de una ubicación por su profundidad declarada: el único con ella (un
 * país, 0; una subregión, −1). `null` si no hay uno solo (bajo los países, las comunidades de España
 * y las regiones de otro país comparten profundidad: eso lo dice el camino, no el token).
 */
export function nivelDeProfundidadDeclarada(hierarchy: Hierarchy, profundidad: number): string | null {
  const niveles = hierarchy.levels.filter((l) => l.profundidad === profundidad);
  return niveles.length === 1 ? niveles[0].key : null;
}

/**
 * El nivel de la jerarquía de la ubicación de un enlace, por lo que dice el dato: el único con su
 * profundidad declarada (`nivelDeProfundidadDeclarada`) o, si la comparten varios, el que cuelga de
 * la raíz por su rama cuando la ubicación es una de sus hijas: su fila está en el listado de la raíz
 * en `/api/ubicaciones` (`raiz`, la misma consulta con la que `useHierarchy` rotula sus niveles),
 * con la raíz por padre; con el listado, una más honda cuyas aristas trae la jerarquía (una provincia
 * por su clave, fase 3, C6a) es del nivel de su profundidad en el que la jerarquía le conoce padre, y
 * una cuyas aristas no trae (un municipio, C7), el de su profundidad bajo el nivel de su padre servido.
 * Y una cuyo padre tampoco viaja en las aristas (una sección, C8: su municipio) pero es de la
 * cartografía de la raíz (`cartografia`, la de su `/api/ubicaciones` y la del listado de la raíz), el
 * de su profundidad en la rama de la raíz, si es uno solo.
 * Una de debajo del país de OTRA cartografía que la de la raíz (una región de Francia, un departamento,
 * un condado de EE. UU.: su `/api/ubicaciones` responde con la suya) nunca es de la rama de la raíz,
 * aunque solo esa tenga un nivel de su profundidad (la jerarquía de una vista sin país es la escalera de
 * la raíz: una región de Francia se tomaba por una comunidad autónoma). Es del nivel de su profundidad
 * que no es de esa rama o, si la jerarquía aún no lo tiene (llega con su país en el camino), del nivel
 * servido de su profundidad: la regla de `nivelesDelCamino` (`abrirUbicacion.ts`, C12c). Sin el listado
 * de la raíz no se sabe cuál es la suya: `null`, y quien llama lo espera (fase 3, C12a, ronda 1).
 * `null` si no se sabe (sin profundidad, una unidad más honda o de otro país, o el listado de la raíz aún no ha
 * llegado): quien llama avisa y no inventa un nivel.
 */
export function nivelDeUbicacion(
  hierarchy: Hierarchy,
  ubicacion: { clave: string; profundidad: number | null; padre?: string | null; cartografia?: string | null },
  raiz: (Pick<RespuestaUbicaciones, "ambito" | "ubicaciones"> & { cartografia?: { id: string } | null }) | null | undefined,
): string | null {
  if (ubicacion.profundidad == null) return null;
  const bajoElPais = ubicacion.profundidad > PROFUNDIDAD_PAIS && !!ubicacion.cartografia && hierarchy.raiz !== null;
  if (bajoElPais) {
    const deLaRaiz = raiz?.cartografia?.id;
    if (!deLaRaiz) return null;
    if (ubicacion.cartografia !== deLaRaiz) {
      const fuera = hierarchy.levels.filter(
        (l) => l.profundidad === ubicacion.profundidad && !enLaRamaDeLaRaizNivel(l.key, hierarchy),
      );
      return fuera.length === 1 ? fuera[0].key : nivelDeProfundidad(ubicacion.profundidad);
    }
  }
  const unico = nivelDeProfundidadDeclarada(hierarchy, ubicacion.profundidad);
  if (unico) return unico;
  const r = hierarchy.raiz;
  const deLaRaiz = raiz?.ambito?.clave;
  if (!r || !deLaRaiz) return null;
  const hija = raiz.ubicaciones.some((u) => u.clave === ubicacion.clave && u.padre === deLaRaiz);
  if (hija) return hierarchy.childLevel(r.nivel, deLaRaiz);
  const conPadre = hierarchy.levels.filter(
    (l) => l.profundidad === ubicacion.profundidad && hierarchy.parentOf(ubicacion.clave, l.key) !== null,
  );
  if (conPadre.length === 1) return conPadre[0].key;
  // Una más honda cuyas aristas no viajan (un municipio, fase 3, C7): por su padre SERVIDO (el `padre`
  // de su ámbito en `/api/ubicaciones`), si la jerarquía lo enumera: el nivel de su profundidad que
  // cuelga del de su padre.
  const padre = ubicacion.padre ?? null;
  if (padre === null) return null;
  const delPadre = hierarchy.levels.filter((l) => hierarchy.unidadesDe(l.key).includes(padre)).map((l) => l.key);
  const porPadre = hierarchy.levels.filter((l) => {
    const arriba = hierarchy.parentLevel(l.key);
    return l.profundidad === ubicacion.profundidad && arriba !== null && delPadre.includes(arriba);
  });
  if (porPadre.length === 1) return porPadre[0].key;
  // Varios de su profundidad cuelgan del nivel de su padre (de «Países», las comunidades de la raíz y
  // las regiones de los demás): el que la jerarquía elige por el código de su padre, su rama (fase 3,
  // C12a: una región de Francia por su clave suelta, sin camino, se abre).
  if (porPadre.length > 1) {
    const arriba = hierarchy.parentLevel(porPadre[0].key);
    const rama = arriba ? hierarchy.childLevel(arriba, padre) : null;
    if (rama && porPadre.some((l) => l.key === rama)) return rama;
  }
  const deSuProfundidad = hierarchy.levels.filter((l) => l.profundidad === ubicacion.profundidad);
  // Su padre tampoco viaja en las aristas (una sección, fase 3, C8): de la cartografía de la raíz, el
  // nivel de su profundidad en la rama de la raíz. (Las de otra cartografía, arriba.)
  const deLaCartografiaRaiz = !!ubicacion.cartografia && ubicacion.cartografia === raiz?.cartografia?.id;
  if (!deLaCartografiaRaiz) return null;
  const enLaRama = deSuProfundidad.filter((l) => enLaRamaDeLaRaizNivel(l.key, hierarchy));
  return enLaRama.length === 1 ? enLaRama[0].key : null;
}

/** El paso de un enlace con el token de una ubicación (`id:283955` → `id` + `283955`): `tokenDePaso` al revés. */
export function pasoDeToken(token: string): PasoEnlace {
  const i = token.indexOf(":");
  return { nivel: token.slice(0, i), codigo: token.slice(i + 1) };
}

/**
 * Los pasos con los que se abre la ubicación de un enlace cuando es del PROPIO nivel de la vista
 * (`a=id:<sección>&n=seccion`, fase 3, C8): dentro de sí misma no hay unidades de su nivel, así que no
 * la acota; se abre dentro de su padre (el último paso de su camino o, si no está, su padre servido) y
 * seleccionada. Un padre servido que la jerarquía no enumera (el municipio de una sección) va como el
 * token de su ubicación (`pasoDeToken`): se resuelve después igual, con su propio padre delante (su
 * provincia, `pasosDeUbicacion`). Si no es del nivel de la vista, los mismos pasos y sin selección. Pura.
 */
export function abrirEnSuPadre(
  hierarchy: Hierarchy,
  pasos: readonly PasoEnlace[],
  padre: string | null | undefined,
  nivelVista: string,
): { pasos: PasoEnlace[]; seleccion: PasoEnlace | null } {
  const ultimo = pasos.at(-1);
  if (!ultimo || ultimo.nivel !== nivelVista) return { pasos: [...pasos], seleccion: null };
  const anteriores = pasos.slice(0, -1);
  const nivelPadre = hierarchy.parentLevel(nivelVista);
  // Su padre ya es el paso anterior, por su nivel o por su token (`pasoDeToken`: un departamento llega
  // con su región por resolver; sin esto la región entraba dos veces, C12a ronda 1).
  const previo = anteriores.at(-1);
  const yaEsSuPadre = !!padre && !!previo && (previo.codigo === padre || tokenDePaso(previo) === padre);
  if (!padre || yaEsSuPadre) return { pasos: anteriores, seleccion: ultimo };
  if (!nivelPadre) {
    // Un nivel servido que la jerarquía aún no tiene: su padre, por su token (como `pasosDeUbicacion`).
    const porToken = profundidadDeNivel(nivelVista) !== null && esClaveEntidad(padre);
    return { pasos: porToken ? [...anteriores, pasoDeToken(padre)] : anteriores, seleccion: ultimo };
  }
  const enumerado = hierarchy.unidadesDe(nivelPadre).includes(padre);
  return { pasos: [...anteriores, enumerado ? { nivel: nivelPadre, codigo: padre } : pasoDeToken(padre)], seleccion: ultimo };
}

/**
 * Los pasos del camino con los que se abre una ubicación resuelta a `nivel`: ella y, si su nivel no lo
 * enumera la jerarquía (un municipio, fase 3, C7; una división), antes su padre: el EFECTIVO si la
 * jerarquía lo conoce (el del escenario: Treviño, reasignado a Álava, se abre en Álava; fase 3, C12a) o
 * el servido. Si la jerarquía enumera a ese padre (su provincia, su país), por su nivel: el camino de
 * siempre (`provincia:…/municipio:…`), con el que la vista sabe su ámbito, su ficha y adónde volver; si
 * no y la ubicación es de un nivel servido (un departamento, con su región), por su token: se resuelve
 * después igual, con su propio padre delante (C12a). Pura.
 */
export function pasosDeUbicacion(
  hierarchy: Hierarchy,
  ubicacion: { clave: string; padre?: string | null },
  nivel: string,
): PasoEnlace[] {
  const propio = { nivel, codigo: ubicacion.clave };
  const nivelPadre = hierarchy.parentLevel(nivel);
  // Un nivel servido que la jerarquía aún no tiene (los de un país llegan con el país en el camino): su
  // padre, por su token, que se resuelve después con el suyo delante (C12a ronda 1).
  if (nivelPadre === null) {
    const padre = ubicacion.padre ?? null;
    return profundidadDeNivel(nivel) !== null && padre !== null && esClaveEntidad(padre) ? [pasoDeToken(padre), propio] : [propio];
  }
  // Un nivel que la jerarquía enumera se abre solo: su camino lo saben sus aristas.
  if (hierarchy.unidadesDe(nivel).length > 0) return [propio];
  const padre = hierarchy.parentOf(ubicacion.clave, nivel) ?? ubicacion.padre ?? null;
  if (padre === null) return [propio];
  if (hierarchy.unidadesDe(nivelPadre).includes(padre)) return [{ nivel: nivelPadre, codigo: padre }, propio];
  return profundidadDeNivel(nivel) !== null && esClaveEntidad(padre) ? [pasoDeToken(padre), propio] : [propio];
}

/** Pasos que se suben, como mucho, buscando la raíz desde una unidad de su rama. */
const ALTURA_MAXIMA = 8;

/**
 * ¿Es el paso la raíz o una unidad de su rama (una comunidad: su padre por las aristas es la
 * raíz)? Por la jerarquía cargada, no por su nivel.
 */
function enLaRamaDeLaRaiz(hierarchy: Hierarchy, paso: PasoEnlace): boolean {
  let nivel: string | null = paso.nivel;
  let codigo: string | null = paso.codigo;
  for (let i = 0; i < ALTURA_MAXIMA && nivel !== null && codigo !== null; i++) {
    if (esCodigoDeLaRaiz(codigo, hierarchy)) return true;
    const padre: string | null = hierarchy.parentOf(codigoOficial(codigo).trim(), nivel);
    nivel = padre !== null ? hierarchy.parentLevel(nivel) : null;
    codigo = padre;
  }
  return false;
}

/**
 * Con el ámbito del enlace en la raíz de la jerarquía (su último paso la nombra, por su clave del
 * mapa o por su código de la escalera) o en una unidad de su rama (una comunidad), el nivel de la
 * profundidad `nivel` (`"1"`, `"2"`…) bajo ella, bajando por su rama (`childLevel` con su código:
 * España baja a sus comunidades; una comunidad, a sus provincias). `null` si `nivel` no es una
 * profundidad, el ámbito no es de la rama de la raíz o la rama no llega tan hondo.
 */
export function nivelBajoLaRaiz(hierarchy: Hierarchy, drillPath: readonly PasoEnlace[], nivel: string): string | null {
  const p = profundidadDeNivel(nivel);
  const ultimo = drillPath.at(-1);
  if (p === null || !ultimo || !enLaRamaDeLaRaiz(hierarchy, ultimo)) return null;
  const desde = hierarchy.level(ultimo.nivel)?.profundidad;
  if (desde == null || p <= desde) return null;
  let actual: string | null = ultimo.nivel;
  for (let k = desde; k < p && actual !== null; k++) {
    actual = hierarchy.childLevel(actual, k === desde ? ultimo.codigo : undefined);
  }
  return actual;
}
