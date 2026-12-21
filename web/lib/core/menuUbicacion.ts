// ─────────────────────────────────────────────────────────────────────────────
// Qué ofrece el menú contextual (clic derecho) sobre una ubicación del mapa.
//
// Las ACCIONES ya existen (`useTerritoryInteraction.gestoDetalle` y
// `toggleInActiveGroup`); lo que no existía es el texto honesto de cada una. No es
// cosmética: `toggleExpandida`/`toggleColapsada` son *toggles*, así que la misma
// llamada significa cosas opuestas según dónde se pulse. Sobre un municipio de una
// provincia ya desplegada, «ver sus unidades inferiores» NO despliega nada: deshace
// el despliegue de su provincia. Un menú que dijera lo primero mentiría.
//
// Por eso el mapeo caso→etiqueta vive aquí, puro y testeado, y no dentro del
// componente: es la misma tabla que consultan el menú y la barra de acciones, de
// modo que no puedan divergir. Espeja EXACTAMENTE las ramas de `gestoDetalle`; si
// aquella cambia, esta tiene que cambiar con ella (los tests lo fijan).
//
// Dos de las cinco entradas cambian de PADRE a una ubicación, y ninguna escribe la base
// de datos: son ESTADO DE LA VISTA, como fusionar o agrupar. Viven en el workspace, se
// deshacen con una × y no tocan nada del servidor. Cambiar de verdad a qué pertenece una
// entidad se hace en /admin/territorios, no desde el mapa.
//
//  - `reasignar` («Cambiar de … (solo en este escenario)») saca la ubicación de su
//    unidad superior y la cuelga de otra del mismo nivel. Vale para CUALQUIER nivel que
//    tenga uno por encima en el catálogo (sección, municipio, provincia, comunidad, país,
//    divisiones…) y también para una unidad virtual (se mueve con `moverVirtual`).
//  - `independizar` («Independizar: crear … solo con esta ubicación») crea una unidad VIRTUAL
//    intermedia con la ubicación como único hijo (León sale de Castilla y León y pasa a
//    ser su propia comunidad). La ubicación no cambia de nivel —una provincia sigue siendo
//    provincia—; lo que aparece es su padre nuevo.
//
// Lo que no se puede hacer se dice por una razón ESTRUCTURAL (no hay nivel por encima,
// es una fusión, ya es virtual…), nunca porque «llegue en una fase posterior»: no hay
// listas de niveles permitidos que mantener.
//
// Ver `docs/ux-workbench.md`.
// ─────────────────────────────────────────────────────────────────────────────

import { codigoOficial, esAgregado, esFusion, esVirtual, nivelDeAgregado } from "./ambito";
import { anioDeAsOf, asOfDeAnio, esFuenteHistInterpretacion } from "./asOf";
import { claveProfunda, leerAncestros, padreAgrupable } from "./frontera";
import { PROFUNDIDAD_PAIS, nivelDeProfundidad, profundidadDeNivel } from "./clave";
import type { Hierarchy } from "./hierarchy";
import { nivelConFrontera } from "./raiz";
import { enMinuscula } from "./unidadDeNivel";
import { ambitoATexto } from "@/lib/vista/urlVista";
import { urnAPath } from "@/lib/agentes/urn";
import type { Miembro } from "@/lib/types";
import type { AmbitoRef } from "./ambitoPeticion";
import { t, type ClaveI18n, type Locale, type ParamsI18n } from "@/lib/i18n";

export type AccionMenuId = "inferiores" | "superior" | "grupo" | "reasignar" | "independizar";

export interface AccionMenu {
  id: AccionMenuId;
  /** Texto de la entrada, ya redactado para ESTE clic. */
  etiqueta: string;
  deshabilitada: boolean;
  /** Por qué no se puede. Se PINTA (no es solo un tooltip): sin él, una entrada
   *  apagada es un callejón sin salida. */
  motivo?: string;
}

export interface ContextoMenuUbicacion {
  /** Código de la feature pulsada, tal cual viaja en el mapa (`id:N`, `AGG:ccaa:id:N`, `FUS:…`, …). */
  codigo: string;
  /** Propiedades de la feature: su `padre` (el que da el servidor) y su `nivel_hijo` delatan a una
   *  hija desplegada (también a una sección de la capa del zoom, desde la fase 3, C8). */
  props?: Record<string, unknown> | null;
  /** Nivel base de la vista. */
  nivel: string;
  hierarchy: Hierarchy;
  /** ¿Opera la frontera de detalle en esta vista? (`gestoDetallePosible`). */
  gestoDetallePosible: boolean;
  /** Unidades base ya desplegadas (para no ofrecer desplegar lo desplegado). */
  expandidas: string[];
  /** ¿Está ya esta ubicación en el grupo activo? */
  enGrupoActivo: boolean;
  /** No hay grupo activo y ya se llegó al tope de grupos: no habría dónde meterla. */
  topeGruposAlcanzado: boolean;
  /**
   * ¿Sirve la cartografía activa algún nivel bajo los países, en el ámbito que se mira (los
   * niveles servidos de `/api/ubicaciones`)? Solo lo mira el mapa mundial. `undefined` = no se
   * sabe o no aplica (los niveles españoles salen del IGN).
   */
  hayDivisiones?: boolean;
  /**
   * La profundidad del nivel servido más hondo (0 = ninguno). `undefined` = no se sabe o no
   * aplica. Lo miran las vistas por niveles servidos para no ofrecer «ver sus divisiones» en el
   * último nivel cuando la feature no trae su `n_hijos` (la barra de acciones opera sobre la
   * selección, sin propiedades).
   */
  profundidadDivisiones?: number;
  /**
   * ¿Tiene ya esta unidad alguna reasignación en el escenario (vigente o no)? Lo mira
   * `independizar`: la reasignación nueva rige siempre, así que chocaría con cualquiera
   * del mismo hijo. `undefined` = no se sabe; la entrada se ofrece y el slice decide.
   */
  tieneReasignacion?: (m: Miembro) => boolean;
  /**
   * El camino de drill de la vista (de lo general a lo particular): cada paso es el padre
   * del siguiente. Lo mira `independizar` para saber de quién cuelga la unidad cuando la
   * jerarquía calla (divisiones del mundo profundas: una ADM3 solo sabe su `padre`, y su
   * abuelo está en el camino por el que se ha bajado). `undefined` = no se sabe.
   */
  drillPath?: readonly AmbitoRef[];
}

/** `n_hijos` de una unidad de un nivel servido, si la feature lo trae (el cargador genérico). */
function nHijosDeProps(props: Record<string, unknown> | null | undefined): number | null {
  const n = props?.n_hijos;
  return typeof n === "number" && Number.isInteger(n) && n >= 0 ? n : null;
}

/**
 * El nivel de una feature de un nivel SERVIDO, leído de la profundidad que declara (la estampa el
 * cargador genérico desde `/api/geom`): su clave de nivel es esa profundidad. `null` si la
 * feature no la declara (los niveles que aún no son servidos) o si la suya no es la de un nivel
 * servido: un país (`/api/geom?nivel=0`, C3) declara la profundidad del país, y su nivel sigue
 * siendo el de la jerarquía (el que tiene nombre, hasta C9), no «0».
 */
export function nivelDeclaradoDeProps(props: Record<string, unknown> | null | undefined): string | null {
  const p = props?.profundidad;
  return typeof p === "number" && Number.isInteger(p) && p > PROFUNDIDAD_PAIS ? nivelDeProfundidad(p) : null;
}

/** El `padre` que dice una feature (el que da el servidor, por su clave), o `null`. */
function padreDeProps(props: Record<string, unknown> | null | undefined): string | null {
  const p = props?.padre;
  return typeof p === "string" && p !== "" ? p : null;
}

/**
 * Si la feature pulsada es un HIJO ya pintado dentro de una unidad desplegada,
 * devuelve el código de esa unidad; si no, `null`. Una unidad del nivel
 * de debajo cuyas aristas trae la jerarquía (una provincia en la vista por comunidades), que la
 * jerarquía le conozca padre: las unidades base de la vista son las del nivel de encima, por su
 * clave; y una hija desplegada (`nivel_hijo`) que la jerarquía no enumera (un municipio dentro de
 * su provincia, una sección de la capa del zoom dentro de su municipio), el `padre` que dice ella (el
 * que da el servidor, reescrito por el escenario si se mueve; fase 3, C7 y C8: ya no su
 * `provincia_codigo_ine` ni su `municipio_codigo_ine`).
 *
 * Una unidad de un nivel servido lo delata su NIVEL (su profundidad), no su padre: toda una
 * sabe de quién cuelga (`padre`), también las que son la base de la vista. Es hija desplegada
 * sólo la que está en otro nivel que el base; entonces su padre es el que ella misma dice.
 */
export function padreDeHijoDesplegado(
  oficial: string,
  props: Record<string, unknown> | null | undefined,
  nivel: string,
  hierarchy: Hierarchy,
): string | null {
  const declarado = nivelDeclaradoDeProps(props);
  if (declarado) {
    if (declarado === nivel) return null;
    return padreDeProps(props);
  }
  // Una unidad del nivel de debajo de la vista que la jerarquía cuelga de una de la vista.
  const debajo = hierarchy.childLevel(nivel);
  const porArista = debajo ? hierarchy.parentOf(oficial, debajo) : null;
  if (porArista) return porArista;
  // Una hija desplegada de un nivel sin aristas: la que dice ella.
  return typeof props?.nivel_hijo === "string" && props.nivel_hijo !== nivel ? padreDeProps(props) : null;
}

/**
 * Nivel al que pertenece la feature pulsada, que NO siempre es el nivel base de la
 * vista: con niveles mixtos conviven unidades base, hijos desplegados y agregados.
 * Es lo que titula el menú.
 */
export function nivelDeFeature(
  codigo: string,
  props: Record<string, unknown> | null | undefined,
  nivel: string,
  hierarchy: Hierarchy,
): string | null {
  if (esFusion(codigo)) return null;
  // Una unidad de un nivel servido dice su nivel ella misma: con niveles mixtos conviven las
  // de la base y sus hijas, y el nivel de la vista no distingue a unas de otras.
  const declarado = nivelDeclaradoDeProps(props);
  if (declarado) return declarado;
  if (esAgregado(codigo) && esPadreColapsado(codigo, nivel, hierarchy)) {
    return hierarchy.parentLevel(nivel);
  }
  // Un hijo pintado por `componerFrontera`/`expandirDescendientes` (o una sección de la capa del zoom,
  // fase 3, C8) dice él mismo su nivel.
  if (typeof props?.nivel_hijo === "string") return props.nivel_hijo;
  const padre = padreDeHijoDesplegado(codigoOficial(codigo), props, nivel, hierarchy);
  if (padre) {
    // La hija de un país es o una comunidad de España o una división del dataset mundial. Ya no
    // hace falta cablearlo: la jerarquía sabe de qué unidad se está bajando, y el código del PADRE
    // es el que elige la rama.
    return nivelDeAgregado(codigo) ?? hierarchy.childLevel(nivel, padre);
  }
  return nivel;
}

/**
 * De quién cuelga la feature pulsada según SUS PROPIEDADES, para los niveles cuyas aristas
 * no viajan en la jerarquía (los que no enumera): su `padre`, el que da el servidor por su clave
 * (los niveles servidos, desde C2b; los municipios y las secciones, desde C7: ya no su
 * `provincia_codigo_ine` ni su `municipio_codigo_ine`). Es lo que `planNuevaVirtual` recibe como
 * `padresDeclarados`: sin él, «Independizar» una división o una sección no sabría de qué unidad
 * sacarla. Un nivel que la jerarquía enumera (una provincia) no se declara: su padre efectivo (con
 * el escenario) lo dicen las aristas, no la feature.
 *
 * Las claves son `nivel:codigo` y los valores el padre como `Miembro`: el salto de su padre y,
 * en una hija pintada por una expansión, los de su cadena de antepasados (`ancestros`, que
 * estampa la composición: una división desplegada desde el mundo hasta el país). El resto lo pone
 * el camino de drill (`padresDeclaradosDeFeature`). `undefined` si la feature no dice nada (o no
 * hay nivel por encima).
 */
export function padresDeclaradosDeProps(
  codigo: string,
  nivelUnidad: string | null,
  props: Record<string, unknown> | null | undefined,
  hierarchy: Hierarchy,
): ReadonlyMap<string, Miembro> | undefined {
  const nivelPadre = nivelUnidad != null ? hierarchy.parentLevel(nivelUnidad) : null;
  if (nivelUnidad == null || nivelPadre == null) return undefined;
  const servido = profundidadDeNivel(nivelUnidad) !== null;
  if (!servido && hierarchy.unidadesDe(nivelUnidad).length > 0) return undefined;
  const padre = padreDeProps(props);
  if (padre === null) return undefined;
  const declarados = new Map<string, Miembro>([
    [`${nivelUnidad}:${codigoOficial(codigo)}`, { nivel: nivelPadre, codigo: padre }],
  ]);
  // La cadena que estampó la composición en una hija pintada (`leerAncestros`): del padre hacia
  // arriba, con su nivel. Una división desplegada desde el mundo no tiene otra (NIV-43), ni una sección
  // de la capa del zoom el padre de su municipio (fase 3, C7). Los niveles que la jerarquía enumera ya
  // salieron arriba: sus aristas mandan.
  const ancestros = leerAncestros(props);
  for (let i = 0; i + 1 < ancestros.length; i++) {
    const k = `${ancestros[i].nivel}:${codigoOficial(ancestros[i].codigo)}`;
    if (!declarados.has(k)) declarados.set(k, { nivel: ancestros[i + 1].nivel, codigo: codigoOficial(ancestros[i + 1].codigo) });
  }
  return declarados;
}

/**
 * Los padres que dice el CAMINO DE DRILL de la vista: cada paso es el padre del siguiente
 * (`[pais FRA, adm1 A, adm2 B]`: B cuelga de A y A de FRA), y el ámbito actual cuelga del
 * último. Completa a `padresDeclaradosDeProps`, que solo sabe un salto (el `padre` de la
 * feature): una ADM3 conoce a su ADM2 pero la cadena hasta el país solo está aquí. Claves
 * `nivel:codigo`, como las de `planNuevaVirtual`. Puro; sin camino, vacío.
 */
export function padresDeclaradosDeDrill(
  drillPath: readonly AmbitoRef[],
  ambito: AmbitoRef | null,
): Map<string, Miembro> {
  const cadena = [...drillPath];
  const ultimo = cadena[cadena.length - 1];
  // El ámbito suele ser el último paso (`selectAmbito`); si viniera aparte, cuelga de él.
  if (ambito && (!ultimo || ultimo.nivel !== ambito.nivel || ultimo.codigo !== ambito.codigo)) {
    cadena.push(ambito);
  }
  const declarados = new Map<string, Miembro>();
  for (let i = 1; i < cadena.length; i++) {
    const padre = cadena[i - 1];
    declarados.set(`${cadena[i].nivel}:${codigoOficial(cadena[i].codigo)}`, {
      nivel: padre.nivel,
      codigo: codigoOficial(padre.codigo),
    });
  }
  return declarados;
}

/**
 * Los padres declarados de una feature: los de sus propiedades (que mandan) más los del
 * camino de drill. `undefined` si no hay ninguno.
 */
export function padresDeclaradosDeFeature(
  codigo: string,
  nivelUnidad: string | null,
  props: Record<string, unknown> | null | undefined,
  hierarchy: Hierarchy,
  drillPath: readonly AmbitoRef[] | undefined,
): ReadonlyMap<string, Miembro> | undefined {
  const deProps = padresDeclaradosDeProps(codigo, nivelUnidad, props, hierarchy);
  if (!drillPath || drillPath.length === 0) return deProps;
  const unidos = padresDeclaradosDeDrill(drillPath, null);
  for (const [k, v] of deProps ?? []) unidos.set(k, v);
  // El padre que dicen las propiedades cuelga del ámbito si su nivel es el hijo del nivel del
  // ámbito: «ver por» departamentos desde Francia, el departamento dice su región y la región
  // es de Francia. Es el salto que antes cubría el país estampado en la feature.
  const ambito = drillPath[drillPath.length - 1];
  for (const p of deProps?.values() ?? []) {
    const k = `${p.nivel}:${codigoOficial(p.codigo)}`;
    if (!unidos.has(k) && hierarchy.parentLevel(p.nivel) === ambito.nivel && p.codigo !== ambito.codigo) {
      unidos.set(k, { nivel: ambito.nivel, codigo: codigoOficial(ambito.codigo) });
    }
  }
  return unidos.size > 0 ? unidos : undefined;
}

/**
 * El rótulo de nivel que se pinta bajo el nombre en la cabecera del menú. Vive aquí, y
 * no en el componente, por lo mismo que las etiquetas de las acciones: es un mapeo
 * caso→texto y tenerlo dos veces es tenerlo mal. Sin él, una región francesa se
 * anunciaba como «Comunidad autónoma».
 */
export function etiquetaNivelDeFeature(
  codigo: string,
  props: Record<string, unknown> | null | undefined,
  nivel: string,
  hierarchy: Hierarchy,
): string | undefined {
  const key = nivelDeFeature(codigo, props, nivel, hierarchy);
  // Ya no hace falta un caso aparte para las divisiones del mundo: son un nivel de la
  // jerarquía y traen su propia etiqueta. Sin esto, una región francesa se anunciaba
  // como «Comunidad autónoma».
  return hierarchy.level(key ?? "")?.labelSing ?? undefined;
}

/**
 * La ruta del explorador de agentes para la feature pulsada, o null si no es una
 * ubicación con nombre (fusiones y agregados no tienen agente). El par (nivel,
 * código) lo traduce el servidor con el mismo diccionario que usa la ingesta.
 *
 * Una feature que ya sabe su entidad (`entidad_id`, la del mapa histórico) va directa
 * a su urn: no hay nada que traducir, y el par (nivel, código) no basta para las
 * entidades sin ISO-3 ni para un ISO-3 que fue de dos entidades (`YUG`).
 *
 * `asOf` es el año del mapa HISTÓRICO (`asOfEfectivo`: null con una fuente moderna).
 * Viaja como `anyo=`, el filtro de tiempo del explorador: quien mira Cuba en 1850 y
 * salta a su ficha ve sus relaciones de 1850, no las de todos los siglos.
 */
export function enlaceExploradorDeFeature(
  codigo: string,
  props: Record<string, unknown> | null | undefined,
  nivel: string,
  hierarchy: Hierarchy,
  asOf: string | null = null,
): string | null {
  // Una unidad virtual (`VIR:x`) solo existe en el escenario: no hay agente al que ir.
  if (esFusion(codigo) || esAgregado(codigo) || esVirtual(codigo)) return null;
  // Número en el GeoJSON; se admite también como texto por si llega serializado.
  const bruto = props?.entidad_id;
  const entidadId =
    typeof bruto === "number" ? bruto : typeof bruto === "string" && /^\d{1,15}$/.test(bruto) ? Number(bruto) : NaN;
  const anio = anioDeAsOf(asOf);
  const anyo = anio === null ? "" : `anyo=${anio}`;
  if (Number.isSafeInteger(entidadId) && entidadId > 0) {
    return `/explorador/${urnAPath(`entidad:id:${entidadId}`)}${anyo ? `?${anyo}` : ""}`;
  }
  // Una unidad de una interpretación sin entidad equivalente no es ningún agente: su código
  // es de la fuente, y traducir el par (nivel, código) daría un 404 o, peor, otra cosa.
  if (esFuenteHistInterpretacion(props?.fuente as string | undefined)) return null;
  const key = nivelDeFeature(codigo, props, nivel, hierarchy);
  if (!key) return null;
  // Una unidad de un nivel servido llega con su `entidad_id` (arriba); si no, su clave (`id:N`)
  // la resuelve el servidor como cualquier código.
  const oficial = codigoOficial(codigo);
  return `/explorador/ir?nivel=${encodeURIComponent(key)}&codigo=${encodeURIComponent(oficial)}${
    anyo ? `&${anyo}` : ""
  }`;
}

/**
 * El camino de vuelta: la URL del mapa para la ubicación de un agente, o null si el
 * mapa no la conoce.
 *
 * Con un AÑO (el explorador filtrado a un solo año) y lo que dice la ficha del mapa histórico
 * (`mapaHist`: nivel, código y cartografía con fecha), abre ese mapa en ese año con la entidad
 * seleccionada por su clave (`id:N`). Sin año, o si la entidad no es histórica, el mapa de
 * siempre con su par (nivel, código).
 *
 * Una división del mundo trae además su `ambito` (país y divisiones por encima): el
 * mapa no sabe pedir «las del nivel 2» sin decir de qué, así que el enlace lleva el camino en
 * `a=` con el mismo formato con el que `paramsAVista` lo lee.
 */
export function enlaceMapaDeAgente(
  mapa: {
    nivel: string;
    codigo: string;
    ambito?: Array<{ nivel: string; codigo: string }>;
    fuente?: string;
    asOf?: string;
  } | null,
  mapaHist: { nivel: string; codigo: string; fuente: string } | null,
  anio: number | null,
): string | null {
  if (anio !== null && mapaHist) {
    return `/?n=${encodeURIComponent(mapaHist.nivel)}&sel=${encodeURIComponent(mapaHist.codigo)}&fr=${encodeURIComponent(mapaHist.fuente)}&as=${encodeURIComponent(asOfDeAnio(anio))}`;
  }
  if (!mapa) return null;
  const ambito =
    mapa.ambito && mapa.ambito.length > 0 ? `&a=${encodeURIComponent(ambitoATexto(mapa.ambito))}` : "";
  // Una entidad que solo existe en el mapa histórico (sin código vigente hoy) trae la
  // fuente y una fecha en que se dibuja: sin ellas el mapa abriría el de hoy, donde no
  // está. El año puede llevar signo (`-0044-03-15`).
  const fuente = mapa.fuente ? `&fr=${encodeURIComponent(mapa.fuente)}` : "";
  const asOf = mapa.asOf ? `&as=${encodeURIComponent(mapa.asOf)}` : "";
  return `/?n=${encodeURIComponent(mapa.nivel)}${ambito}&sel=${encodeURIComponent(mapa.codigo)}${fuente}${asOf}`;
}

/**
 * ¿Este agregado es el PADRE COLAPSADO de la vista, o un HIJO ya desplegado?
 *
 * Con niveles mixtos los dos se pintan a la vez y el gesto significa lo contrario en
 * cada uno. Se decide por el NIVEL del agregado: en el mapa mundial `AGG:subregion:id:N` es
 * una subregión agrupada (el padre); en la vista por provincias, `AGG:ccaa:id:N` es una
 * comunidad agrupada. La vista por comunidades ya no tiene agregados: sus unidades son las
 * comunidades por su clave (fase 3, C5a).
 */
export function esPadreColapsado(codigo: string, nivel: string, hierarchy: Hierarchy): boolean {
  return nivelDeAgregado(codigo) === hierarchy.parentLevel(nivel);
}

/**
 * ¿Es `codigo` la unidad raíz de la jerarquía, por su clave (una sola desde la fase 3, C9a)? Lo que
 * cuelga de ella (las comunidades) no se agrupa en ella.
 */
export function esCodigoDeLaRaiz(codigo: string, hierarchy: Hierarchy): boolean {
  const r = hierarchy.raiz;
  return r != null && codigoOficial(codigo).trim() === r.codigo.trim();
}

function plural(hierarchy: Hierarchy, nivel: string | null, porDefecto: string): string {
  return enMinuscula(hierarchy.level(nivel ?? "")?.labelPlur ?? porDefecto);
}

function singular(hierarchy: Hierarchy, nivel: string | null, porDefecto: string): string {
  return enMinuscula(hierarchy.level(nivel ?? "")?.labelSing ?? porDefecto);
}

/**
 * Los niveles de la jerarquía cuya vista entera opera la frontera de detalle (`nivelConFrontera`: el de
 * la raíz cuando es el de los países, y los de su rama con que se componen sus agregados), en plural y
 * en una lista («países, comunidades autónomas o provincias»). Es lo que dice por qué el gesto no opera
 * en otra vista, sin una lista escrita a mano (fase 3, C12a, NIV-41). `null` si no hay ninguno.
 */
function nivelesConFrontera(hierarchy: Hierarchy, locale: Locale): string | null {
  const niveles = hierarchy.levels.filter((l) => nivelConFrontera(l.key, hierarchy)).map((l) => enMinuscula(l.labelPlur));
  if (niveles.length === 0) return null;
  return new Intl.ListFormat(locale, { type: "disjunction" }).format(niveles);
}

/** Las circunscripciones de una elección de fuera (tarea 12) no se mueven de padre ni se
 *  independizan: su recorte lo fija la elección, no la jerarquía. */
export function motivoCircunscripcion(locale: Locale = "es"): string {
  return t("nucleo.menu.circunscripcion", undefined, locale);
}

/** @deprecated usa motivoCircunscripcion(locale) */
export const MOTIVO_CIRCUNSCRIPCION = motivoCircunscripcion("es");

/**
 * Las cinco entradas del menú, en orden fijo: desglosar, agrupar hacia arriba, grupo,
 * mover de padre en el escenario e independizar. El orden no cambia nunca aunque cambie
 * el texto — un menú cuyas entradas bailan de sitio no se aprende.
 *
 * Devuelve SIEMPRE las cinco: fuera de la vista donde la frontera opera, las dos de
 * nivel salen deshabilitadas con su motivo, nunca ausentes en silencio.
 */
export function accionesMenuUbicacion(ctx: ContextoMenuUbicacion, locale: Locale = "es"): AccionMenu[] {
  const { codigo, props, nivel, hierarchy, gestoDetallePosible, expandidas } = ctx;
  const L = (clave: ClaveI18n, params?: ParamsI18n) => t(clave, params, locale);
  // Lo que el catálogo no nombra se dice en genérico.
  const unidades = () => L("nucleo.menu.unidades");
  const unidad = () => L("nucleo.menu.unidad");
  const unidadSuperior = () => L("nucleo.menu.unidadSuperior");
  const nivelSuperior = () => L("nucleo.menu.nivelSuperior");
  const motivoFusion = () => L("nucleo.menu.fusionNoCuelga");

  const grupo: AccionMenu = {
    id: "grupo",
    etiqueta: L(ctx.enGrupoActivo ? "nucleo.menu.quitarDelGrupo" : "nucleo.menu.anadirAGrupo"),
    deshabilitada: ctx.topeGruposAlcanzado,
    motivo: ctx.topeGruposAlcanzado
      ? L("nucleo.menu.topeGrupos")
      : undefined,
    // (el tope solo muerde sin grupo activo: con uno activo siempre hay destino)
  };

  // Mover de padre SOLO EN EL ESCENARIO. No depende de `gestoDetallePosible` (eso apaga
  // el gesto de frontera, no la jerarquía) y se decide por el nivel REAL de la feature
  // pulsada, no por el de la vista: con niveles mixtos conviven unidades de varios.
  const nivelUnidad = nivelDeFeature(codigo, props, nivel, hierarchy);
  // `AGG:<nivel>:VIR:x` agrupada en el mapa, `VIR:x` a secas como unidad de su vista.
  const virtual = esVirtual(codigoOficial(codigo));
  const nivelPadreUnidad = nivelUnidad != null ? hierarchy.parentLevel(nivelUnidad) : null;
  // Un nivel que aporta la cartografía de un dominio (las circunscripciones de una elección, fase 3,
  // C13: `NivelDesc.cartografia`): su recorte lo fija el dominio, no la jerarquía. Sin nombrarlo.
  const deUnDominio = nivelUnidad != null && hierarchy.level(nivelUnidad)?.cartografia !== undefined;
  // Los motivos van por orden de «más fundamental»: si es una unidad de la jerarquía y,
  // luego, si hay un nivel por encima. Son los únicos: lo que tenga nivel superior se
  // mueve, sea cual sea su nivel (una virtual también: se mueve con `moverVirtual`).
  const motivoReasignar = esFusion(codigo)
    ? motivoFusion()
    : deUnDominio
      ? motivoCircunscripcion(locale)
      : nivelUnidad == null
      ? L("nucleo.menu.nivelDesconocido")
      : nivelPadreUnidad == null
        ? L("nucleo.menu.nivelMasAlto")
        : undefined;
  const reasignar: AccionMenu = {
    id: "reasignar",
    // Sin artículo ni adjetivo («otra», «nueva», «esta»): el género no viaja en `geo.nivel` y
    // «otra municipio» o «nueva país» no se dicen. «Cambiar de X» vale para cualquier nivel.
    etiqueta: L("nucleo.menu.reasignar", { nivel: singular(hierarchy, nivelPadreUnidad, unidadSuperior()) }),
    deshabilitada: motivoReasignar !== undefined,
    motivo: motivoReasignar,
  };

  // Independizar: la misma familia que `reasignar` (estado del escenario, sin atajo). Cada
  // «no» dice qué falta: no es lo mismo «esto ya es una unidad virtual» que «ya es lo más
  // alto». «No se sabe a qué unidad superior pertenece» solo cuando la nueva unidad TENDRÍA
  // un padre (si el nivel de arriba es la cima, la virtual nace sin padre y no hace falta)
  // y ni la jerarquía, ni las propiedades de la feature, ni el camino del drill resuelven
  // la cadena hasta el nivel ABUELO (la unidad nueva cuelga de él): es la misma cuenta que
  // hace `planNuevaVirtual`, para no ofrecer lo que luego se rechaza.
  const sinPadreConocido = (() => {
    if (nivelUnidad == null || nivelPadreUnidad == null) return false;
    if (hierarchy.parentLevel(nivelPadreUnidad) == null) return false;
    const oficial = codigoOficial(codigo);
    const declarados = padresDeclaradosDeFeature(codigo, nivelUnidad, props, hierarchy, ctx.drillPath);
    const padreU = hierarchy.parentOf(oficial, nivelUnidad) ?? declarados?.get(`${nivelUnidad}:${oficial}`)?.codigo;
    if (!padreU) return true;
    const abuelo = hierarchy.parentOf(padreU, nivelPadreUnidad) ?? declarados?.get(`${nivelPadreUnidad}:${padreU}`)?.codigo;
    return !abuelo;
  })();
  const motivoIndependizar = esFusion(codigo)
    ? motivoFusion()
    : deUnDominio
      ? motivoCircunscripcion(locale)
      : virtual
      ? L("nucleo.menu.virtualNoIndependiza")
      : nivelUnidad == null
        ? L("nucleo.menu.nivelDesconocido")
        : nivelPadreUnidad == null
          ? L("nucleo.menu.nivelMasAlto")
          : ctx.tieneReasignacion?.({ nivel: nivelUnidad, codigo: codigoOficial(codigo) })
            ? L("secciones.unidades.yaReasignada")
            : sinPadreConocido
              ? L("nucleo.menu.padreDesconocido")
              : undefined;
  const independizar: AccionMenu = {
    id: "independizar",
    // El texto concreto en cuanto se sabe el nivel de arriba; el genérico evita inventar
    // nombres de nivel que no se conocen. «esta ubicación» (femenino fijo) en vez de «esta
    // provincia/municipio», que concordaría mal según el nivel.
    etiqueta:
      nivelPadreUnidad != null
        ? L("nucleo.menu.independizar", { nivel: singular(hierarchy, nivelPadreUnidad, unidadSuperior()) })
        : L("nucleo.menu.independizarGenerico"),
    deshabilitada: motivoIndependizar !== undefined,
    motivo: motivoIndependizar,
  };

  const apagadas = (motivo: string): AccionMenu[] => [
    { id: "inferiores", etiqueta: L("nucleo.menu.verInferiores"), deshabilitada: true, motivo },
    { id: "superior", etiqueta: L("nucleo.menu.agruparSuperior"), deshabilitada: true, motivo },
    grupo,
    reasignar,
    independizar,
  ];

  if (!gestoDetallePosible) {
    // Dónde sí: las vistas enteras de los niveles en que opera, nombrados por la jerarquía.
    const donde = nivelesConFrontera(hierarchy, locale);
    return apagadas(donde ? L("nucleo.menu.fueraDeVista", { niveles: donde }) : L("nucleo.menu.fueraDeVistaGenerico"));
  }

  // Una ubicación fusionada no es una unidad de la jerarquía: no tiene hijos que
  // enseñar ni padre con el que fundirse (`parentOf` la ignora a propósito).
  if (esFusion(codigo)) {
    return apagadas(L("nucleo.menu.fusionNoDesglosa"));
  }

  const oficial = codigoOficial(codigo);
  const nivelPadre = hierarchy.parentLevel(nivel);

  // El nivel de los hijos sale de la jerarquía, y ya sin excepción para el mapa mundial:
  // desde "Países", España baja a sus comunidades y cualquier otro país a sus divisiones,
  // que es la rama que `childLevel` elige con el código. Antes esto estaba cableado aquí
  // porque la jerarquía era una escalera y no sabía representar dos hijos.
  const nivelHijo = hierarchy.childLevel(nivel, oficial);
  const nombreHijos = () => plural(hierarchy, nivelHijo, unidades());
  // Sin cartografía de divisiones no hay nada que desplegar (lo dice quien llama, en la vista que lo
  // mira: `hayDivisiones`; ya no el nivel de los países por su nombre).
  const sinDivisiones = ctx.hayDivisiones === false;

  // ── Agregado (`AGG:ccaa:id:N`, `AGG:subregion:id:N`) ─────────────────────────
  if (esAgregado(codigo) && esPadreColapsado(codigo, nivel, hierarchy)) {
    // Vista por provincias: un agregado es una comunidad AGRUPADA. Las dos vías del
    // gesto deshacen esa agrupación, así que solo se ofrece una, y en el eje que de
    // verdad describe lo que pasa (vuelven a verse sus provincias).
    return [
      {
        id: "inferiores",
        etiqueta: L("nucleo.menu.deshacerAgrupacion", { unidades: plural(hierarchy, nivel, unidades()) }),
        deshabilitada: false,
      },
      {
        id: "superior",
        etiqueta: L("nucleo.menu.agruparCon", { nivel: singular(hierarchy, nivelPadre, nivelSuperior()) }),
        deshabilitada: true,
        motivo: L("nucleo.menu.yaAgrupada", { nivel: singular(hierarchy, nivelPadre, nivelSuperior()) }),
      },
      grupo,
      reasignar,
      independizar,
    ];
  }

  // ── Hijo pintado por una expansión: se puede seguir bajando ──────────────────
  // Cada hijo trae su nivel y la expansión que lo pintó, así que "Ver sus divisiones"
  // vale a cualquier profundidad hasta que el nivel no tenga hijos.
  const nivelHijoPintado = typeof props?.nivel_hijo === "string" ? props.nivel_hijo : null;
  if (nivelHijoPintado) {
    const nivelNieto = hierarchy.childLevel(nivelHijoPintado, oficial);
    const abierto = expandidas.includes(claveProfunda(nivelHijoPintado, codigo));
    const nivelEncima = hierarchy.parentLevel(nivelHijoPintado);
    // Una unidad de un nivel servido sabe si tiene hijas (`n_hijos`): el nivel de debajo existe
    // en la jerarquía para todas, pero la cartografía no llega igual de hondo en todas.
    const sinHijas = nivelDeclaradoDeProps(props) != null && nHijosDeProps(props) === 0;
    return [
      {
        id: "inferiores",
        etiqueta: L(abierto ? "nucleo.menu.ocultarHijos" : "nucleo.menu.verHijos", {
          unidades: plural(hierarchy, nivelNieto, unidades()),
        }),
        deshabilitada: nivelNieto == null || sinHijas,
        motivo:
          nivelNieto == null
            ? L("nucleo.menu.sinNivelInferior")
            : sinHijas
              ? L("nucleo.menu.sinDivisionesFinas")
              : undefined,
      },
      {
        id: "superior",
        etiqueta: L("nucleo.menu.volverAVer", { unidad: singular(hierarchy, nivelEncima, unidad()) }),
        deshabilitada: false,
      },
      grupo,
      reasignar,
      independizar,
    ];
  }

  // ── Hijo ya pintado dentro de una unidad desplegada ─────────────────────────
  // Un municipio dentro de su provincia desplegada (o, en la vista por comunidades,
  // una provincia dentro de su comunidad). El gesto aquí deshace el despliegue del
  // padre: eso es SUBIR, así que va en la entrada de nivel superior.
  const padreDelHijo = padreDeHijoDesplegado(oficial, props, nivel, hierarchy);

  if (padreDelHijo) {
    const nivelDelPadre = nivel;
    // Por qué no se puede seguir bajando aquí, dicho en cada vista con lo que de verdad
    // pasa: `componerFrontera` compone un nivel base y sus hijos directos, no una
    // cadena, así que un hijo ya desplegado es el fondo de esta vista. Una división
    // hija que tiene hijos (`n_hijos`) se desglosa ENTRANDO en su padre; la que no los
    // tiene es el fondo de la cartografía, y es lo único que se dice «no hay más fino».
    const nHijos = nHijosDeProps(props);
    // Una hija que cuelga de su unidad por las aristas de la jerarquía (una provincia en la vista
    // por comunidades) y no por lo que dice su feature (un municipio en la de provincias, una
    // división): se desglosa en la vista de su propio nivel.
    const nivelHija = typeof props?.nivel_hijo === "string" ? props.nivel_hijo : null;
    // Las comunidades de España desplegada desde el mundo también: se despliegan como las regiones de
    // cualquier país (fase 3, C9a, NIV-51) y su padre lo dice su `padre`, pero de quién son lo dicen
    // las aristas.
    const hijaPorAristas =
      nivelDeclaradoDeProps(props) == null &&
      (nivelHija !== null ? hierarchy.unidadesDe(nivelHija).length > 0 : padreDeProps(props) === null);
    // Cada motivo, con el nombre del nivel que toca (NIV-41): la vista por el nivel de la hija, la de
    // su padre, o las hijas de la hija, que salen con el zoom.
    const motivoHijo =
      hijaPorAristas
        ? L("nucleo.menu.cambiaVistaDe", { unidades: plural(hierarchy, nivelUnidad, unidades()) })
        : nivelDeclaradoDeProps(props) != null
          ? nHijos === 0
            ? L("nucleo.menu.sinDivisionesFinas")
            : L("nucleo.menu.entraEnUnidad", { unidad: singular(hierarchy, nivelDelPadre, unidad()) })
          : L("nucleo.menu.hijasConZoom", {
              unidades: plural(hierarchy, nivelUnidad ? hierarchy.childLevel(nivelUnidad, oficial) : null, unidades()),
            });
    return [
      {
        id: "inferiores",
        etiqueta: L("nucleo.menu.verInferiores"),
        deshabilitada: true,
        motivo: motivoHijo,
      },
      {
        id: "superior",
        // Sin concordancia de género: la etiqueta se compone con el nombre del nivel,
        // que sale del catálogo `geo.nivel` y no dice si es masculino o femenino. Decía
        // «entera», que valía para «provincia» y «comunidad» y se rompió en cuanto el
        // mapa mundial trajo «país». Meter el género en el catálogo sería pagar mucho
        // por una `a`; una frase que no lo necesite sale gratis y no vuelve a fallar.
        etiqueta: L("nucleo.menu.volverAVer", { unidad: singular(hierarchy, nivelDelPadre, unidad()) }),
        deshabilitada: false,
      },
      grupo,
      reasignar,
      independizar,
    ];
  }

  // ── Unidad base normal ──────────────────────────────────────────────────────
  const yaAbierta = expandidas.includes(oficial);
  // Una unidad que cuelga de la raíz (una comunidad) no tiene con quién agruparse: su padre es el
  // país entero, que no se pinta agrupado en la frontera.
  // Sin arista (un municipio: la jerarquía no enumera su nivel), el que dice su feature. Los niveles
  // servidos (las divisiones), como siempre: su padre es el ámbito en el que ya se está.
  const padreBase =
    hierarchy.parentOf(oficial, nivel) ??
    (profundidadDeNivel(nivel) === null && hierarchy.unidadesDe(nivel).length === 0 ? padreDeProps(props) : null);
  const padreEsRaiz = padreBase != null && esCodigoDeLaRaiz(padreBase, hierarchy);
  const tienePadre = padreBase != null && !padreEsRaiz;
  // Agrupar solo donde la frontera agrupa (`padreAgrupable`, C11): sin ámbito y en un padre que el
  // cliente sabe componer de sus hijas (las comunidades de sus provincias, las subregiones de sus
  // países). Un municipio no se agrupa en su provincia: el gesto no haría nada (C12a ronda 2).
  const ambitoMenu = ctx.drillPath?.at(-1) ?? null;
  const seAgrupa = padreAgrupable(nivel, ambitoMenu, hierarchy) !== null;
  // En el mundo SIEMPRE hay un nivel por debajo (las divisiones del dataset mundial), y
  // ahora la jerarquía sabe nombrarlo; lo que puede faltar es que la cartografía elegida
  // las publique, que es lo que mira `sinDivisiones`.
  const sinNivelInferior = nivelHijo == null;
  // Una unidad base de un nivel servido se desglosa en sus hijas si las tiene: lo dice ella
  // (`n_hijos`) o, sin propiedades, la profundidad del nivel servido más hondo.
  const profundidad = profundidadDeNivel(nivel);
  const enDivisiones = profundidad !== null;
  const nHijos = nHijosDeProps(props);
  const divisionAgotada =
    enDivisiones &&
    (nHijos === 0 ||
      (nHijos === null &&
        ctx.profundidadDivisiones !== undefined &&
        profundidad !== null &&
        profundidad >= ctx.profundidadDivisiones));
  return [
    {
      id: "inferiores",
      etiqueta: L(yaAbierta ? "nucleo.menu.ocultarHijos" : "nucleo.menu.verHijos", { unidades: nombreHijos() }),
      deshabilitada: sinNivelInferior || sinDivisiones || divisionAgotada,
      motivo: sinNivelInferior
        ? L("nucleo.menu.sinNivelInferior")
        : sinDivisiones
          ? L("nucleo.menu.sinDivisiones", { unidades: plural(hierarchy, nivel, unidades()) })
          : divisionAgotada
            ? L("nucleo.menu.sinDivisionesFinas")
            : undefined,
    },
    {
      id: "superior",
      etiqueta: L("nucleo.menu.agruparCon", { nivel: singular(hierarchy, nivelPadre, nivelSuperior()) }),
      deshabilitada: !tienePadre || !seAgrupa,
      // En la vista por divisiones el padre es el ámbito en el que ya se está: agrupar
      // en él no enseñaría nada que no se vea subiendo de nivel.
      motivo: tienePadre && seAgrupa
        ? undefined
        : tienePadre
          ? // Dentro de un ámbito, el padre suele ser él; sin él, su nivel no se compone de este.
            ambitoMenu || enDivisiones
            ? L("nucleo.menu.yaDentro", { unidad: singular(hierarchy, nivelPadre, unidadSuperior()) })
            : L("nucleo.menu.noAgrupaPor", { padres: plural(hierarchy, nivelPadre, unidades()) })
        : padreEsRaiz
          ? // La raíz entera no se pinta agrupada: se dice con su nivel y su nombre.
            hierarchy.raiz?.nombre
            ? L("nucleo.menu.padreEsRaiz", {
                nivel: singular(hierarchy, nivelPadre, unidadSuperior()),
                nombre: hierarchy.raiz.nombre,
              })
            : L("nucleo.menu.padreEsRaizGenerico", { nivel: singular(hierarchy, nivelPadre, unidadSuperior()) })
          : enDivisiones
            ? L("nucleo.menu.yaDentro", { unidad: singular(hierarchy, nivelPadre, unidadSuperior()) })
            : L("nucleo.menu.padreDesconocido"),
    },
    grupo,
    reasignar,
    independizar,
  ];
}

/** El gesto que dispara cada entrada de nivel: `collapse` de `gestoDetalle`. */
export function collapseDeAccion(
  id: Exclude<AccionMenuId, "grupo" | "reasignar" | "independizar">,
): boolean {
  return id === "superior";
}
