"use client";

import { useEffect, useMemo, useRef } from "react";
import { useQuery } from "@tanstack/react-query";
import type {
  HierarchyData,
  HierarchyEdge,
  Miembro,
  SelectionGroup,
  UbicacionFusionada,
  UbicacionReasignada,
  UbicacionVirtual,
} from "@/lib/types";
import { SIN_ARISTAS_SUELTAS, conAristasSueltas, useAristasSueltas } from "@/lib/query/territorio/padresServidos";
import type { AmbitoUbicaciones, RespuestaUbicaciones, Ubicacion } from "@/lib/territorios/ubicaciones";
import {
  JERARQUIA_FALLIDA,
  buildHierarchy,
  conNivelAportado,
  conNivelesServidos,
  jerarquiaDeUbicaciones,
  raizDeLaVista,
  type Hierarchy,
  type NivelAportado,
  type NivelServido,
} from "@/lib/core/hierarchy";
import { cartografiaDe } from "@/lib/core/cartografia";
import { reintentarSiTransitorio } from "@/lib/query/errorHttp";
import { codigoOficial, esVirtual } from "@/lib/core/ambito";
import { PROFUNDIDAD_PAIS, clavesDeNivel, profundidadDeNivel } from "@/lib/core/clave";
import {
  NIVELES_CON_ARISTAS,
  consultaJerarquiaMundo,
  consultaUbicaciones,
  consultaUbicacionesDeNivel,
  consultaUnidadesMundo,
  tokenDeAmbito,
} from "@/lib/query/territorio/nivelServido";
import { aplicarReasignaciones, SIN_AFECTADOS, type Afectados } from "@/lib/core/reasignacion";
import { useAppStore } from "@/lib/store";
import { useLocale } from "@/lib/i18n/navegacion";
import { t, type Locale } from "@/lib/i18n";
import { REGISTRO } from "@/lib/dominios/registro";
import type { EstadoCartografia } from "@/lib/dominios/tipos";

/** Identidades estables para «aún no ha llegado»: un `[]` nuevo por render invalidaría
 *  los memos de todos los consumidores de las listas. */
const SIN_REASIGNACIONES: UbicacionReasignada[] = [];
const SIN_VIRTUALES: UbicacionVirtual[] = [];

interface Efectiva {
  hierarchy: Hierarchy;
  base: Hierarchy;
  afectados: Afectados;
}



/**
 * Las respuestas de `/api/ubicaciones` de las que sale la jerarquía, ya compuestas
 * (`jerarquiaDeUbicaciones`): por la identidad de cada respuesta (la de la caché de React Query) y el
 * idioma, la MISMA para todas las instancias del hook (`useHierarchy` lo llaman decenas de
 * componentes y los memos del mapa comparan por referencia).
 */
type Piezas = readonly [RespuestaUbicaciones, RespuestaUbicaciones, RespuestaUbicaciones | null, RespuestaUbicaciones | null];
const COMPUESTAS = new WeakMap<RespuestaUbicaciones, Array<{ piezas: Piezas; locale: Locale; data: HierarchyData }>>();

function compuesta(piezas: Piezas, locale: Locale): HierarchyData {
  let lista = COMPUESTAS.get(piezas[0]);
  if (!lista) {
    lista = [];
    COMPUESTAS.set(piezas[0], lista);
  }
  const ya = lista.find((x) => x.locale === locale && x.piezas.every((p, i) => p === piezas[i]));
  if (ya) return ya.data;
  const [mundo, encima, raiz, segundo] = piezas;
  const data = jerarquiaDeUbicaciones({ mundo, encima, raiz, segundo }, locale);
  lista.push({ piezas, locale, data });
  // Unas pocas: cambian con el idioma y, con varios ámbitos con cartografía propia, con la raíz.
  if (lista.length > 4) lista.shift();
  return data;
}

/**
 * Base de cada jerarquía compuesta (clave: su objeto, estable mientras no cambien sus respuestas).
 * Compartida por todas las instancias del hook.
 */
type Base = { mundo: HierarchyData | undefined; base: Hierarchy };
type BaseConPaises = Base & { porPais: Map<string, Base> };
type BaseIdioma = BaseConPaises & { porServidos: WeakMap<readonly NivelServido[], BaseConPaises> };
const BASES = new WeakMap<HierarchyData, Map<string, BaseIdioma>>();

let baseSinDatos: Hierarchy | null = null;

/**
 * `aportados` = los niveles que aportan las cartografías de los dominios a lo que se mira
 * (`nivelesAportados`: las circunscripciones de la elección activa, colgadas de su país), con
 * `clave` su identidad (vacía si ninguno: la base de siempre). `servidos` = los niveles que
 * `/api/ubicaciones` sirve para el país del drill (o el mundo) en la cartografía activa
 * (`conNivelesServidos`); cada lista, su base. Sin aportados ni niveles, la base de siempre, la MISMA
 * referencia. El idioma, por los rótulos genéricos de lo que el cliente compone (las divisiones sin
 * etiqueta, los niveles aportados).
 */
function baseDe(
  data: HierarchyData | undefined,
  aportados: Aportados = SIN_APORTADOS,
  locale: Locale = "es",
  servidos: readonly NivelServido[] | null = null,
): Base {
  if (!data) return { mundo: undefined, base: (baseSinDatos ??= buildHierarchy(undefined)) };
  let porIdioma = BASES.get(data);
  if (!porIdioma) {
    porIdioma = new Map();
    BASES.set(data, porIdioma);
  }
  let bi = porIdioma.get(locale);
  if (!bi) {
    bi = { mundo: data, base: buildHierarchy(data), porPais: new Map(), porServidos: new WeakMap() };
    porIdioma.set(locale, bi);
  }
  let b: BaseConPaises = bi;
  if (servidos) {
    let conServidos = bi.porServidos.get(servidos);
    if (!conServidos) {
      const mundo = conNivelesServidos(bi.mundo, servidos, locale);
      conServidos = mundo === bi.mundo ? bi : { mundo, base: buildHierarchy(mundo), porPais: new Map() };
      bi.porServidos.set(servidos, conServidos);
    }
    b = conServidos;
  }
  if (!aportados.clave) return b;
  let conPais = b.porPais.get(aportados.clave);
  if (!conPais) {
    const mundo = aportados.niveles.reduce<HierarchyData | undefined>((d, n) => conNivelAportado(d, n), b.mundo);
    conPais = mundo === b.mundo ? b : { mundo, base: buildHierarchy(mundo) };
    b.porPais.set(aportados.clave, conPais);
  }
  return conPais;
}

/** Los niveles que aportan las cartografías de los dominios, con su identidad (`clave`). */
interface Aportados {
  clave: string;
  niveles: readonly NivelAportado[];
}
const SIN_APORTADOS: Aportados = { clave: "", niveles: [] };

/**
 * La identidad de los niveles que aportan los dominios encendidos a lo que se mira: por cada
 * cartografía con algún país (`CartografiaDominio.ambitos`), su nivel y sus países. Un texto, para que
 * el selector del store sea estable. Vacío si ninguna (con el electoral apagado, siempre). Pura.
 */
export function claveAportados(estado: EstadoCartografia): string {
  let out = "";
  for (const c of REGISTRO.cartografias) {
    const ambitos = c.ambitos(estado);
    if (ambitos.length > 0) out += `${out ? ";" : ""}${c.nivel}|${ambitos.join(",")}`;
  }
  return out;
}

/** Los niveles aportados de una identidad (`claveAportados`), con sus rótulos en `locale`. Pura. */
function nivelesAportados(clave: string, locale: Locale): Aportados {
  if (!clave) return SIN_APORTADOS;
  const niveles: NivelAportado[] = [];
  for (const trozo of clave.split(";")) {
    const [nivel, cods = ""] = trozo.split("|");
    const c = REGISTRO.cartografiaDeNivel(nivel);
    if (!c) continue;
    niveles.push({
      clave: c.nivel,
      labelSing: t(c.claveEtiqueta, undefined, locale),
      labelPlur: t(c.claveEtiquetaPlural, undefined, locale),
      ambitos: cods.split(","),
      cartografia: { nivel: c.nivelUnidades, contenedoras: c.nivelContenedoras },
    });
  }
  return niveles.length > 0 ? { clave, niveles } : SIN_APORTADOS;
}

/** Última composición (entradas comparadas por referencia). Una sola entrada basta: todas
 *  las instancias leen el MISMO store y la MISMA caché, así que comparten resultado, y de
 *  paso la jerarquía del store (`MapCanvas` → `setHierarchy`) es el mismo objeto que la
 *  que ve cada hook. */
let ultima: { entrada: readonly unknown[]; salida: Efectiva } | null = null;

function componerEfectiva(
  data: HierarchyData | undefined,
  reasignaciones: readonly UbicacionReasignada[],
  virtuales: readonly UbicacionVirtual[],
  anio: number | null,
  aportados: Aportados = SIN_APORTADOS,
  locale: Locale = "es",
  servidos: readonly NivelServido[] | null = null,
  sueltas: readonly HierarchyEdge[] = SIN_ARISTAS_SUELTAS,
): Efectiva {
  const entrada = [data, reasignaciones, virtuales, anio, aportados, locale, servidos, sueltas] as const;
  if (ultima && ultima.entrada.every((x, i) => x === entrada[i])) return ultima.salida;
  const conServidos = baseDe(data, aportados, locale, servidos);
  // Las aristas SUELTAS de los padres servidos de las unidades que nombra el espacio de trabajo (un
  // municipio movido, el municipio de destino de una sección: `./territorio/padresServidos.ts`):
  // la jerarquía de la BD las ve sin enumerar su nivel. Sin ninguna, la base de siempre.
  const mundo = conAristasSueltas(conServidos.mundo, sueltas);
  const base = mundo === conServidos.mundo ? conServidos.base : buildHierarchy(mundo);
  let salida: Efectiva;
  if (!mundo) {
    salida = { hierarchy: base, base, afectados: SIN_AFECTADOS };
  } else {
    const out = aplicarReasignaciones({
      data: mundo, base, reasignaciones, virtuales, anio,
    });
    // Sin nada vigente el núcleo devuelve `mundo` y la base se reutiliza; si no, `out.data` conserva
    // `nivelesEnumerados` y `ramaRaiz`, que son justo lo que hace que `childrenOf` y `childLevel`
    // respeten las reasignaciones.
    salida = {
      hierarchy: out.data === mundo ? base : buildHierarchy(out.data),
      base,
      afectados: out.afectados,
    };
  }
  ultima = { entrada, salida };
  return salida;
}

/**
 * De qué ámbito se piden los niveles SERVIDOS de la vista (`/api/ubicaciones`): el token del país
 * del drill (su clave, `id:N`, desde C3; `nivel:codigo` si un enlace lo nombra de otra forma) o
 * `null` (el mundo) si la vista es la del nivel raíz (el mapa mundial) o la de un nivel servido sin
 * país; `undefined` si la vista no los necesita (la escalera de España, que es la del catálogo, o
 * una cartografía con fecha, que no tiene niveles bajo los países). El país del drill no cuenta si
 * es la raíz (España baja por su escalera) o una virtual (no existe en la BD). Pura.
 */
export function contextoServidos(
  nivel: string,
  drillPath: ReadonlyArray<{ nivel: string; codigo: string }>,
  raizNivel: string | null,
  raiz: { codigo: string } | null,
  conFecha: boolean,
): string | null | undefined {
  if (conFecha || raizNivel === null) return undefined;
  const paso = drillPath.find((d) => d.nivel === raizNivel);
  const pais = paso ? codigoOficial(paso.codigo).trim() : null;
  const esRaiz = pais !== null && raiz !== null && pais === raiz.codigo.trim();
  if (pais !== null && !esRaiz && !esVirtual(pais)) return tokenDeAmbito({ nivel: raizNivel, codigo: pais });
  if (pais !== null) return undefined;
  return nivel === raizNivel || profundidadDeNivel(nivel) !== null ? null : undefined;
}

/** Identidad estable de «sin niveles servidos». */
const SIN_SERVIDOS: readonly NivelServido[] = [];
/** Por respuesta (la de la caché): todas las instancias del hook ven la MISMA lista. */
const BAJO_LA_RAIZ = new WeakMap<readonly NivelServido[], readonly NivelServido[]>();

/**
 * Los niveles de una respuesta de `/api/ubicaciones` que quedan bajo el país (los de profundidad
 * mayor que la suya), la misma lista para la misma respuesta: la composición de la jerarquía se
 * recuerda por identidad y la comparten todas las instancias de `useHierarchy`.
 */
function nivelesBajoLaRaiz(niveles: readonly NivelServido[] | undefined): readonly NivelServido[] | null {
  if (!niveles) return null;
  let debajo = BAJO_LA_RAIZ.get(niveles);
  if (!debajo) {
    const filtrados = niveles.filter((n) => (profundidadDeNivel(n.clave) ?? PROFUNDIDAD_PAIS) > PROFUNDIDAD_PAIS);
    debajo = filtrados.length > 0 ? filtrados : SIN_SERVIDOS;
    BAJO_LA_RAIZ.set(niveles, debajo);
  }
  return debajo;
}

export interface HierarchyEfectiva {
  /** Jerarquía EFECTIVA del escenario: la que ven los consumidores (y el store, vía
   *  `MapCanvas` → `setHierarchy`). Igual a `base` si no rige ninguna reasignación. */
  hierarchy: Hierarchy;
  /** Jerarquía de la BD, sin reasignar: el origen de los movimientos. */
  base: Hierarchy;
  /** Lo que tocan las reasignaciones vigentes (`SIN_AFECTADOS` si nada rige). */
  afectados: Afectados;
  /**
   * Las unidades que cuelgan de la raíz en su cartografía de defecto (`/api/ubicaciones?ambito=<la
   * raíz>`: las comunidades de España, con su clave y su nombre), tal como las sirve la BD, sin el
   * escenario; `null` mientras llegan. Es la misma consulta de la que salen los niveles de la raíz y
   * sus aristas; quién cuelga de quién lo dice la jerarquía efectiva (`useUnidadesDeLaRaiz`).
   */
  ubicacionesRaiz: readonly Ubicacion[] | null;
  /**
   * Las claves de nivel que la jerarquía cargada sabe nombrar (`clavesDeNivel`): las de la jerarquía
   * de `/api/ubicaciones`, las de la compuesta y la de la raíz como una sola unidad. `null` mientras no
   * ha llegado. Contra ellas se confirma el nivel de un enlace (`ConfirmarNivel`).
   */
  clavesNivel: ReadonlySet<string> | null;
  /** La carga de la jerarquía (alguna de sus respuestas de `/api/ubicaciones`) ha fallado: no hay claves que esperar. */
  errorJerarquia: boolean;
  /** La jerarquía aún no ha llegado (sus respuestas de `/api/ubicaciones`). */
  isLoading: boolean;
  /** Las unidades de la raíz (`ubicacionesRaiz`) aún no han llegado. */
  cargandoRaiz: boolean;
  /**
   * Aún viaja el padre servido de alguna unidad suelta que nombra el espacio de trabajo (un municipio
   * de un grupo, de una reasignación: `./territorio/padresServidos.ts`): hasta que llega, la base no
   * sabe de quién cuelga.
   */
  padresPendientes: boolean;
  /**
   * El ámbito del contexto de los niveles servidos (el país del drill que no es la raíz) tal como lo
   * sirve `/api/ubicaciones?ambito=<él>` (con su código: el ISO-3 de un país); `null` en el mundo, en
   * la rama de la raíz y mientras llega.
   */
  ambitoDelContexto: AmbitoUbicaciones | null;
}

/**
 * Jerarquía territorial dirigida por dato, con las reasignaciones del escenario YA aplicadas.
 *
 * SALE SOLO DE `/api/ubicaciones` (fase 3, C9b; fuera `/api/hierarchy`, `getNiveles` y la composición
 * que renombraba la escalera española y le colgaba el mundo), como la de cualquier país:
 *  - el mundo en la cartografía de defecto con sus países y los ámbitos con cartografía propia
 *    (`consultaJerarquiaMundo`: los niveles del esqueleto, cada país con su padre);
 *  - las unidades de encima de los países (`?nivel=<país − 1>`, la misma que lista la ficha «Ámbito»):
 *    su código, para el orden de siempre;
 *  - LA RAÍZ DEL ÁMBITO QUE SE MIRA (`raizDeLaVista`: el ámbito con cartografía propia del camino de
 *    drill o, sin él, el primero, el país implícito): sus niveles y las unidades de sus dos primeros
 *    niveles con su padre (`?ambito=<raíz>`, `…&nivel=<país + 2>`, las mismas que leen la base de las
 *    provincias y el cargador), que llegan DENTRO de la respuesta del mundo y van a la caché con su
 *    clave: las dos primeras peticiones van a la vez, y ninguna espera a otra (C9c).
 * Lo compone `jerarquiaDeUbicaciones` (puro); los niveles servidos del país del drill, como antes
 * (`conNivelesServidos`).
 *
 * Es el ÚNICO punto de inyección de «Reasignar ubicaciones» (ver la cabecera de
 * `core/reasignacion.ts`): la vía por la que el cliente pregunta «de quién es esta ubicación»
 * —las aristas— sale de aquí reescrita. Ningún nivel tiene lista de pertenencia propia: los
 * países de una subregión (fase 3, C4) y las provincias de una comunidad (C5b, adiós a
 * `/api/ccaa`) son los que las aristas efectivas cuelgan de ella.
 *
 * Sin nada vigente se devuelven LOS MISMOS objetos de siempre (el núcleo devuelve su
 * entrada y aquí no se copia nada): la jerarquía viaja al store y a ~10 memos del mapa
 * que comparan por referencia.
 */
export function useHierarchy(): HierarchyEfectiva {
  const locale = useLocale();
  // El mundo con sus países y las unidades de encima, en la cartografía de defecto: la jerarquía no
  // cambia con la cartografía de la vista (sus niveles servidos, sí: `conNivelesServidos`).
  const mundoQ = useQuery(consultaJerarquiaMundo(locale));
  // Un 503 pasajero (la BD ocupada) no es «no hay niveles»: se reintenta (C9c).
  const encimaQ = useQuery({ ...consultaUnidadesMundo(PROFUNDIDAD_PAIS - 1, null, locale), retry: reintentarSiTransitorio });
  const fuenteFronteras = useAppStore((s) => s.fuenteFronteras);
  const propios = mundoQ.data?.ambitosPropios ?? null;
  // `?? SIN_…`: los tests que simulan el store con un estado parcial no traen el slice.
  const drill = useAppStore((s) => s.drillPath) ?? SIN_DRILL;
  // La raíz del ámbito que se mira (ver la cabecera), y de ella sus niveles y sus dos primeros.
  const claveRaiz = useMemo(() => raizDeLaVista(propios, drill), [propios, drill]);
  const raizQ = useQuery({ ...consultaUbicaciones(claveRaiz, null, locale), enabled: claveRaiz !== null });
  const segundoQ = useQuery({
    ...consultaUbicacionesDeNivel(claveRaiz ?? "", PROFUNDIDAD_PAIS + NIVELES_CON_ARISTAS, null),
    enabled: claveRaiz !== null,
  });
  const conRaiz = claveRaiz !== null;
  const errorJerarquia =
    mundoQ.isError || encimaQ.isError || (conRaiz && (raizQ.isError || segundoQ.isError));
  const cargandoJerarquia =
    !errorJerarquia && (mundoQ.isPending || encimaQ.isPending || (conRaiz && (raizQ.isPending || segundoQ.isPending)));
  const data = useMemo(
    () =>
      !mundoQ.data || !encimaQ.data || (conRaiz && (!raizQ.data || !segundoQ.data))
        ? undefined
        : compuesta([mundoQ.data, encimaQ.data, conRaiz ? raizQ.data! : null, conRaiz ? segundoQ.data! : null], locale),
    [mundoQ.data, encimaQ.data, conRaiz, raizQ.data, segundoQ.data, locale],
  );
  const ubicacionesRaiz = raizQ.data?.ubicaciones ?? null;
  const cargandoRaiz = conRaiz && raizQ.isPending;

  // El nivel de los países (el de su profundidad declarada: ningún nivel por su nombre).
  const nivelPaises = useMemo(
    () => data?.niveles.find((n) => n.profundidad === PROFUNDIDAD_PAIS)?.key ?? null,
    [data],
  );
  const reasignaciones = useAppStore((s) => s.reasignaciones) ?? SIN_REASIGNACIONES;
  const virtuales = useAppStore((s) => s.virtuales) ?? SIN_VIRTUALES;
  const anioVigente = useAppStore((s) => s.anioVigente) ?? null;
  // Los niveles que aportan las cartografías de los dominios a lo que se mira (el electoral: las
  // circunscripciones de la elección de fuera activa, bajo su país; fase 3, C13), como texto para que
  // el selector sea estable. El núcleo no sabe de qué son.
  const claveAportada = useAppStore((s) => claveAportados(s)) ?? "";
  const aportados = useMemo(() => nivelesAportados(claveAportada, locale), [claveAportada, locale]);

  // Los niveles SERVIDOS del contexto: los del país del drill o, en el mapa mundial y en las vistas
  // por un nivel servido sin país, los del mundo; en la cartografía activa (fase 3, C2b). Las
  // vistas de la escalera de la raíz no los piden. Los del mundo en la cartografía de defecto son los
  // de la respuesta del mundo con sus países: ninguna petición más.
  const contexto = useAppStore((s) =>
    contextoServidos(s.nivel, s.drillPath ?? [], nivelPaises, data?.raiz ?? null, cartografiaDe(s.fuenteFronteras)?.conFecha === true),
  );
  const delMundo = contexto === null && fuenteFronteras === null;
  // Al entrar en un país se siguen viendo los niveles del mundo hasta que llegan los suyos: los de la
  // vista anterior (`previos`) o, si se venía del mundo en la cartografía de defecto (que no pide esta
  // consulta: sus niveles van con los países), los de la respuesta del mundo de la última vez que se
  // miró. Se guardan al mirarlo y no se sueltan al salir: un repintado mientras viajan los del país no
  // los quita. Un enlace en frío a un país no los ha visto: espera a los suyos, como siempre.
  const mundoVisto = useRef<RespuestaUbicaciones | undefined>(undefined);
  const placeholderMundo = mundoVisto.current;
  useEffect(() => {
    if (delMundo && mundoQ.data) mundoVisto.current = mundoQ.data;
  }, [delMundo, mundoQ.data]);
  const servidosQ = useQuery({
    ...consultaUbicaciones(contexto ?? null, fuenteFronteras, locale),
    enabled: contexto !== undefined && !delMundo,
    placeholderData: (previos: RespuestaUbicaciones | undefined) => previos ?? placeholderMundo,
  });
  // El ámbito del contexto servido (el país del drill, con su código: el ISO-3 para el topo), cuando ya
  // es el suyo.
  const ambitoDelContexto =
    !delMundo && contexto && !servidosQ.isPlaceholderData ? (servidosQ.data?.ambito ?? null) : null;
  const nivelesRespuesta = delMundo ? mundoQ.data?.niveles : contexto !== undefined ? servidosQ.data?.niveles : undefined;
  const servidos = nivelesBajoLaRaiz(nivelesRespuesta);
  // Mientras llegan (o se ven los de otro contexto) no se sabe qué niveles hay: un enlace con un
  // nivel servido espera a confirmarse.
  const servidosPendientes = delMundo
    ? mundoQ.isPending
    : contexto !== undefined && (servidosQ.isLoading || servidosQ.isPlaceholderData);

  // Las unidades sueltas que nombra el espacio de trabajo (las de las reasignaciones, los grupos, las
  // fusiones y el camino de drill: un municipio en el que se ha entrado) cuyo padre la jerarquía no
  // conoce: lo pregunta al servidor (`useAristasSueltas`) contra la base SIN esas aristas, que es la
  // que no lo sabe.
  const grupos = useAppStore((s) => s.selectionGroups) ?? SIN_GRUPOS;
  const fusiones = useAppStore((s) => s.fusiones) ?? SIN_FUSIONES;
  const nombradas = useMemo(
    () => unidadesNombradas(reasignaciones, grupos, fusiones, drill),
    [reasignaciones, grupos, fusiones, drill],
  );
  const baseSinSueltas = useMemo(
    () => baseDe(data, aportados, locale, servidos).base,
    [data, aportados, locale, servidos],
  );
  const { aristas: sueltas, pendientes: padresPendientes, esperando } = useAristasSueltas(nombradas, baseSinSueltas, locale);
  // Una reasignación cuyo hijo espera su padre servido (sin `origen` declarado) aún no se aplica: sin
  // origen, el escenario la daría por salida de ninguna parte y entrada en todos los ancestros de su
  // destino (contornos y deltas de más) hasta que llegara. Se aplica en cuanto se sabe.
  const reasignacionesListas = useMemo(
    () =>
      esperando.size === 0
        ? reasignaciones
        : reasignaciones.filter((r) => r.origen || !esperando.has(`${r.hijo.nivel}:${codigoOficial(r.hijo.codigo).trim()}`)),
    [reasignaciones, esperando],
  );

  const efectiva = useMemo(
    () =>
      componerEfectiva(
        data, reasignacionesListas, virtuales, anioVigente, aportados, locale, servidos, sueltas,
      ),
    [data, reasignacionesListas, virtuales, anioVigente, aportados, locale, servidos, sueltas],
  );
  // Si la carga falló, la vacía de una carga fallida: no la de mientras llega (las fichas no esperan
  // para siempre con «…», C9c).
  const fallida = errorJerarquia && !data;
  const hierarchy = fallida ? JERARQUIA_FALLIDA : efectiva.hierarchy;
  const base = fallida ? JERARQUIA_FALLIDA : efectiva.base;
  const { afectados } = efectiva;
  const clavesNivel = useMemo(
    () => (servidosPendientes ? null : clavesDeNivel(data, hierarchy)),
    [servidosPendientes, data, hierarchy],
  );
  return useMemo(
    () => ({
      hierarchy,
      base,
      afectados,
      ubicacionesRaiz,
      clavesNivel,
      errorJerarquia,
      isLoading: cargandoJerarquia,
      cargandoRaiz,
      padresPendientes,
      ambitoDelContexto,
    }),
    [
      hierarchy, base, afectados, ubicacionesRaiz, clavesNivel, errorJerarquia, cargandoJerarquia, cargandoRaiz,
      padresPendientes, ambitoDelContexto,
    ],
  );
}

/** Identidades estables de «sin grupos» y «sin fusiones» (los tests con un store parcial). */
const SIN_GRUPOS: SelectionGroup[] = [];
const SIN_FUSIONES: UbicacionFusionada[] = [];
const SIN_NOMBRADAS: Miembro[] = [];
const SIN_DRILL: Miembro[] = [];

/**
 * Las unidades que nombra el espacio de trabajo y pueden no estar cargadas: el hijo, el destino y el
 * origen de cada reasignación, los miembros de cada grupo y de cada fusión y los pasos del camino de
 * drill. De ellas, `useAristasSueltas` pregunta el padre de las que la jerarquía no conoce (las de un
 * nivel que no enumera, por su clave). Pura.
 */
export function unidadesNombradas(
  reasignaciones: readonly UbicacionReasignada[],
  grupos: readonly SelectionGroup[],
  fusiones: readonly UbicacionFusionada[],
  drill: readonly Miembro[] = SIN_DRILL,
): Miembro[] {
  const out: Miembro[] = [];
  for (const r of reasignaciones) out.push(r.hijo, r.padre, ...(r.origen ? [r.origen] : []));
  for (const g of grupos) out.push(...g.miembros);
  for (const f of fusiones) for (const codigo of f.codigos) out.push({ nivel: f.nivel, codigo });
  for (const d of drill) out.push({ nivel: d.nivel, codigo: d.codigo });
  return out.length > 0 ? out : SIN_NOMBRADAS;
}
