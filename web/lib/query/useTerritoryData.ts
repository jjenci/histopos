"use client";

import { createContext, useContext, useMemo } from "react";
import { useQuery, useQueries } from "@tanstack/react-query";
import { useAppStore } from "@/lib/store";
import { cartografiaDe } from "@/lib/core/cartografia";
import { selectAmbito } from "@/lib/store/selectors";
import { PROFUNDIDAD_PAIS, profundidadDeNivel } from "@/lib/core/clave";
import {
  aggCode,
  agregar,
  agregarPorPadre,
  codigoOficial,
  esAgregado,
  esVirtual,
  virtualCode,
} from "@/lib/core/ambito";
import type { Hierarchy } from "@/lib/core/hierarchy";
import {
  ajustarPorReasignacion,
  claveUnidad,
  bajoLaRaiz,
  conIndicadoresDe,
  SIN_AFECTADOS,
  type Afectados,
} from "@/lib/core/reasignacion";
import { planPeticionesAmbito, PLAN_SIN_AMBITO, type PlanPeticion } from "@/lib/core/ambitoEfectivo";
import { featureVirtual, geometriaEfectiva, type CambioPadre } from "@/lib/core/reasignacionGeom";
import {
  codigosDelModoLibre,
  componerFrontera,
  conPropiedades,
  componerLibre,
  expandirDescendientes,
  fronteraOpera,
  inyectarDelEncuadre,
  leerAncestros,
  padreAgrupable,
  partirClaveProfunda,
  type ExpansionProfunda,
  type FronteraOutput,
} from "@/lib/core/frontera";
import { nivelPorBbox } from "@/lib/core/zoomNav";
import { fusionarUbicaciones } from "@/lib/core/fusion";
import { filasSimuladas } from "@/lib/dominios/electoral/simulacion";
import {
  ajustarPadresObservados,
  aplicarServidas,
  coleccionPadresEfectiva,
  destinoDentroDe,
  esNivelPorPadre,
  featuresHijosEfectivos,
  itemsHijosEfectivos,
  padresVirtualesEfectivos,
  SIN_MOVIDOS,
  type Movido,
  type Movidos,
  servidaDe,
} from "@/lib/query/useMovidos";
import {
  CARTOGRAFIA_DE_LA_RAIZ,
  consultaGeomDeAmbito,
  consultaResultadosDeAmbito,
  consultaResultadosEnBbox,
  nivelPedido,
} from "@/lib/query/consultasAmbito";
import type { GeometriasServidas } from "@/lib/query/useContornoEfectivo";
import { filaDeFeature, itemsDesdeGeom } from "@/lib/core/itemsDesdeGeom";

import { aggregateNacional } from "@/lib/query/aggregateNacional";
import { useProxyReasignacion } from "@/lib/query/useProxyReasignacion";
import { aproximador, completarConAproximados, type Aproximar } from "@/lib/core/aproximacion";
import { claveEfectiva } from "@/lib/core/claveIndicador";
import { tieneValores, type Fila } from "@/lib/core/fila";
import type {
  GeoFeatureCollection,
  Miembro,
  Partido,
  SelectionGroup,
  UbicacionFusionada,
} from "@/lib/types";
import type { DrillStep, Nivel } from "@/lib/store/types";
import type { BBox } from "@/lib/core/bbox";
import type { AmbitoRef } from "@/lib/core/ambitoPeticion";
import { useLocale } from "@/lib/i18n/navegacion";
import { extensionesElectorales } from "@/lib/dominios/electoral/vista";
import { agregarEnSusPadres } from "@/lib/core/padres";
import { useResultadoActivo } from "@/lib/dominios/electoral/useResultadoActivo";
import { useEscenarioEfectivo } from "@/lib/dominios/electoral/useEscenarioEfectivo";
import type { TerritoryData } from "@/lib/query/contratoVista";
import type { ResultadoAmbito, ResultadosResponse } from "@/lib/dominios/electoral/tipos";
import { partidosDeResultados, useBaseElectoral } from "@/lib/dominios/electoral/baseElectoral";
import { consultaResultadosCircunscripciones } from "@/lib/dominios/electoral/circunscripciones";
import { REGISTRO } from "@/lib/dominios/registro";
import { COLECCION_VACIA, piezasDelPlan, planTrivial } from "@/lib/query/territorio/plan";
import type { Cartografia } from "@/lib/query/territorio/red";
import { useEscenarioResuelto, type EscenarioResuelto } from "@/lib/query/territorio/useEscenarioResuelto";
import { useCargadorNivel, type DespliegueNivel } from "@/lib/query/territorio/useCargadorNivel";
import {
  consultaGeomEnBbox,
  consultaGeomMundo,
  consultaGeomNivel,
  consultaGeomPaises,
  consultaUbicacionesDeNivel,
  filasDeUbicaciones,
  tokenDeAmbito,
} from "@/lib/query/territorio/nivelServido";
import { useCeldas } from "@/lib/query/territorio/useCeldas";
import { useUnidadesDeLaRaiz } from "@/lib/query/territorio/useUnidadesDeLaRaiz";
import {
  conFilasVirtuales,
  filaVirtual,
  filasPorNivel,
  type EntradaFilasNivel,
} from "@/lib/query/territorio/filasNivel";
import { enLaRamaDeLaRaiz, sobreLaRaiz } from "@/lib/core/raiz";
import { useEleccionVista } from "@/lib/dominios/electoral/useEleccionVista";

export type { TerritoryData } from "@/lib/query/contratoVista";

type GeoFeature = GeoFeatureCollection["features"][number];

/** Identidad estable: una lista vacía nueva por render invalidaría memos ajenos. */
const SIN_FUSIONES: string[] = [];
const SIN_DESPLIEGUES: DespliegueNivel[] = [];
const SIN_MIEMBROS: Miembro[] = [];

/**
 * Lo que da la vía por la que se pinta el nivel de la vista (fase 3, C9d; NIV-59): como el resultado del
 * cargador genérico (`NivelCargado`), activa cuando la vista le pide su nivel.
 */
interface NivelDeLaVista {
  activo: boolean;
  /** Lo que se pinta (antes del modo libre y de las fusiones). */
  geom: GeoFeatureCollection | undefined;
  /** Sus filas. */
  items: Fila[];
  cargando: boolean;
  error: Error | null;
  /** La capa de fronteras superiores: las features efectivas del nivel padre; `null` sin ella. */
  padres: GeoFeatureCollection | null;
}

/** Una vía a la que la vista no le pide su nivel. */
const VIA_INACTIVA: NivelDeLaVista = { activo: false, geom: undefined, items: [], cargando: false, error: null, padres: null };

/** El código de una feature sin prefijo de agregado ni espacios (como se nombra un ámbito). */
const codigoOficialDe = (f: GeoFeature) => codigoOficial(f.properties.clave).trim();

/**
 * Lo que pinta la vista de los países: la frontera del mundo (un país desplegado, una subregión agrupada)
 * tiene precedencia sobre el recorte a la subregión en la que se ha entrado, como la de la rama de la raíz
 * sobre su render homogéneo; sin frontera, los países de esa subregión; sin ninguna de las dos, todos.
 * Puras: las fija `geomDelMundo.test.ts`.
 */
export function geomDelMundo(
  paises: GeoFeatureCollection | undefined,
  frontera: FronteraOutput<Fila> | null,
  enSubregion: ((codigo: string) => boolean) | null,
): GeoFeatureCollection | undefined {
  if (!paises) return paises;
  if (frontera) return { ...paises, features: frontera.features };
  if (enSubregion) return { ...paises, features: paises.features.filter((f) => enSubregion(f.properties.clave)) };
  return paises;
}

/** Las filas de la vista de los países, con la misma precedencia que `geomDelMundo`. */
export function filasDelMundo(
  filas: Fila[],
  frontera: FronteraOutput<Fila> | null,
  enSubregion: ((codigo: string) => boolean) | null,
): Fila[] {
  if (frontera) return frontera.items;
  return enSubregion ? filas.filter((it) => enSubregion(it.clave)) : filas;
}

/** Un número por feature, para firmar una colección por la identidad de las suyas. */
const ID_FEATURE = new WeakMap<object, number>();
let ultimoIdFeature = 0;
function idDeFeature(f: object): number {
  let id = ID_FEATURE.get(f);
  if (id === undefined) ID_FEATURE.set(f, (id = ++ultimoIdFeature));
  return id;
}

/**
 * La firma de una colección: sus features por su identidad, en su orden, y lo demás que lleve (su
 * tolerancia, su ámbito). Dos colecciones con la misma firma pintan lo mismo (fase 3, C9g).
 */
export function firmaColeccion(fc: GeoFeatureCollection | null | undefined): string {
  if (!fc) return String(fc);
  const { features, ...resto } = fc;
  return `${features.map(idDeFeature).join(",")}|${JSON.stringify(resto)}`;
}

/** `fc` con solo las features `dentro`; la MISMA colección si no sobra ninguna, `null` sin ella. */
function filtrarColeccion(
  fc: GeoFeatureCollection | undefined,
  dentro: (f: GeoFeature) => boolean,
): GeoFeatureCollection | null {
  if (!fc) return null;
  const features = fc.features.filter(dentro);
  return features.length === fc.features.length ? fc : { ...fc, features };
}

/**
 * Las unidades de un nivel de padres que se pintan AGRUPADOS entre sus hijos (las subregiones M49 en
 * el mapa mundial, fase 3, C4; las comunidades en la vista por provincias, C5a), que llegan por su
 * clave (`id:N`) o son virtuales (`VIR:x`), con el código con que el mapa nombra un agregado de ese
 * nivel (`aggCode`: el prefijo `AGG:<nivel>:` delante de su clave): así casan con el agregado de sus
 * hijos, con la frontera de detalle que las colapsa y con el gesto que las despliega, que reconocen
 * un padre colapsado por ese prefijo. Su identidad sigue siendo la clave (`codigoOficial`): la del
 * ámbito, la del enlace (`co=`), la de las aristas y la del contorno efectivo. Las que ya llevan su
 * código de agregado no cambian. La MISMA colección mientras no cambie la respuesta.
 */
const AGREGADOS = new WeakMap<GeoFeatureCollection, GeoFeatureCollection>();
function comoAgregados(fc: GeoFeatureCollection | undefined, nivel: string): GeoFeatureCollection | undefined {
  if (!fc || !fc.features.some((f) => !esAgregado(f.properties.clave))) return fc;
  let out = AGREGADOS.get(fc);
  if (!out) {
    out = {
      ...fc,
      features: fc.features.map((f) => {
        if (esAgregado(f.properties.clave)) return f;
        const codigo = aggCode(nivel, f.properties.clave);
        return { ...f, id: codigo, properties: { ...f.properties, clave: codigo } };
      }),
    };
    AGREGADOS.set(fc, out);
  }
  return out;
}

/**
 * El padre de una unidad de un nivel servido según su feature: su `padre`, la clave que da el
 * servidor (también el país de las hijas directas de uno: los países se nombran por su clave, C3).
 */
function padreDeServida(f: GeoFeature): string | null {
  const p = f.properties.padre;
  return typeof p === "string" ? p : null;
}

/**
 * Contornos EFECTIVOS de un nivel de padres compuestos en cliente (CCAA, subregión) bajo
 * las reasignaciones del escenario (ver `core/reasignacionGeom.ts`). El servidor sirve el
 * contorno de la pertenencia de la BD; aquí cada padre afectado lleva el contorno SERVIDO
 * (`servidas`, unido en PostGIS: casa con las vecinas y no deja costuras) y, mientras no
 * llega, el respaldo: se RE-DISUELVE desde sus hijos efectivos (los hijos de este nivel
 * están siempre enteros en la colección: las 52 provincias, todos los países), se QUITA
 * si se queda vacío —como hace el servidor— y se añaden las virtuales vivas del nivel.
 * Una sola feature por padre: nunca una segunda con el código del destino (rompería
 * `promoteId` y los mapas por código).
 *
 * `comoAgregado`: las unidades salen con su código de agregado (`comoAgregados`), las de un
 * nivel que solo se pinta agrupado (las subregiones); sin él, con su clave, las de un nivel que
 * es también la base de una vista (las comunidades, fase 3, C5a: la vista por comunidades las
 * pinta como unidades; agrupadas entre provincias, `comoAgregados` sobre estas).
 *
 * Devuelve la MISMA colección si nada del nivel está afectado, o si los hijos aún no han
 * llegado y tampoco hay contorno servido (mientras tanto se ve el contorno de la BD;
 * mejor eso que un hueco).
 */
function contornosEfectivos(
  servidos: GeoFeatureCollection | undefined,
  hijos: GeoFeature[] | undefined,
  o: {
    nivelPadre: string;
    nivelHijo: string;
    afectados: Afectados;
    hierarchy: Hierarchy;
    servidas: GeometriasServidas;
    comoAgregado: boolean;
  },
): GeoFeatureCollection | undefined {
  // Los padres que llegan por su clave, con su código de agregado si se pintan agrupados.
  const padres = o.comoAgregado ? comoAgregados(servidos, o.nivelPadre) : servidos;
  const codigoDe = (c: string) => (o.comoAgregado ? aggCode(o.nivelPadre, c) : c);
  const tocados = o.afectados.porNivel.get(o.nivelPadre);
  if (!padres || !tocados || tocados.size === 0) return padres;
  // `parentOf` EFECTIVO: es la misma pregunta que se hacen el agregado y la frontera, así
  // que contorno y cifra no pueden discrepar sobre quién está dentro.
  const hijosDe = (padre: string) =>
    (hijos ?? SIN_FEATURES).filter((f) => o.hierarchy.parentOf(f.properties.clave, o.nivelHijo) === padre);
  const cambios = new Map<string, CambioPadre>();
  for (const c of tocados) {
    if (esVirtual(c)) continue; // las virtuales no tienen feature de servidor: van en `extras`
    const servida = servidaDe(o.servidas, o.nivelPadre, c);
    if (servida !== undefined) {
      cambios.set(codigoDe(c), { geometria: servida });
      continue;
    }
    if (!hijos) continue; // sin hijos aún, el contorno de la BD
    const suyos = hijosDe(c);
    cambios.set(codigoDe(c), suyos.length > 0 ? { redisolverCon: suyos } : { quitar: true });
  }
  const extras: GeoFeature[] = [];
  for (const v of o.afectados.virtualesVivas) {
    if (v.nivel !== o.nivelPadre) continue;
    const codigo = virtualCode(v.id);
    const servida = servidaDe(o.servidas, o.nivelPadre, codigo);
    if (servida === undefined && !hijos) continue;
    const f = featureVirtual(v, codigoDe(codigo), servida === undefined ? hijosDe(codigo) : SIN_FEATURES, servida);
    if (f) extras.push(f);
  }
  const features = geometriaEfectiva(padres.features, cambios, extras);
  return features === padres.features ? padres : { ...padres, features };
}

/**
 * Las unidades del primer nivel bajo la raíz (las comunidades) tal como las lee el resto del
 * cliente mientras su nivel tenga nombre (hasta C9): las del camino general sin la profundidad que
 * declaran. Con ella, el menú y el gesto las tomarían por las de un nivel servido (`"1"`, el de las
 * regiones de Francia en el mapa mundial) en vez de por las del suyo; el grosor de su frontera sale
 * igual de la profundidad de su nivel. Conservan su clave, su nombre, su padre, su `codigo` INE (el
 * que se enseña: `codigoMostrar`) y su entidad. La MISMA colección mientras no cambie la respuesta.
 *
 * Con su `codigo` y su `esquema` el mapa político las colorea como cuando se nombraban por su código
 * (`semillaDe`, `core/coloreadoPolitico.ts`).
 */
const DE_LA_ESCALERA = new WeakMap<GeoFeatureCollection, GeoFeatureCollection>();
function comoUnidadesDeLaEscalera(fc: GeoFeatureCollection | undefined): GeoFeatureCollection | undefined {
  if (!fc || !fc.features.some((f) => "profundidad" in f.properties)) return fc;
  let out = DE_LA_ESCALERA.get(fc);
  if (!out) {
    out = { ...fc, features: fc.features.map(featureDeLaEscalera) };
    DE_LA_ESCALERA.set(fc, out);
  }
  return out;
}

/** Una feature como la lee la escalera (sin la profundidad que declara): la MISMA si no la trae. */
const FEATURE_ESCALERA = new WeakMap<GeoFeature, GeoFeature>();
function featureDeLaEscalera(f: GeoFeature): GeoFeature {
  if (!("profundidad" in f.properties)) return f;
  let out = FEATURE_ESCALERA.get(f);
  if (!out) {
    const { profundidad: _sin, ...resto } = f.properties as Record<string, unknown>;
    void _sin;
    out = { ...f, properties: resto as typeof f.properties };
    FEATURE_ESCALERA.set(f, out);
  }
  return out;
}

/**
 * `featureDeLaEscalera` en una lista (las unidades de un nivel por padre de la rama de la raíz: los
 * municipios del camino general, fase 3, C7, y las piezas movidas que les entran): la MISMA lista si
 * ninguna declara su profundidad.
 */
function unidadesDeLaEscalera(fs: GeoFeature[]): GeoFeature[] {
  return fs.some((f) => "profundidad" in f.properties) ? fs.map(featureDeLaEscalera) : fs;
}

/** Respuesta vacía ESTABLE: lo que «pide» un ámbito sin nada que pedir (una provincia
 *  virtual: todo lo suyo son piezas movidas, que trae `useMovidos`). */
const RESPUESTA_VACIA = Object.freeze({ items: [] }) as unknown as ResultadosResponse;
const SIN_CODIGOS: string[] = [];
const SIN_FEATURES: GeoFeature[] = [];
const SIN_ITEMS_CIRC: Fila[] = [];
/** Lo que el escenario del núcleo hace a un nivel que aporta la cartografía de un dominio: nada. */
const SIN_SERVIDAS_DOMINIO: GeometriasServidas = new Map();
const SIN_VIRTUALES_DOMINIO: EscenarioResuelto["virtuales"] = [];
const SIN_AMBITO_DOMINIO: AmbitoRef = { nivel: "", codigo: "" };

/** Lo que `geomDelPlan` (`territorio/plan.ts`) hace con la geometría, para los resultados
 *  (`/api/results`). La cabecera, de la primera respuesta. */
function resultadosDelPlan(
  plan: PlanPeticion,
  base: { ref: AmbitoRef | null; datos: ResultadosResponse | undefined } | null,
  porHijo: ReadonlyArray<ResultadosResponse | undefined>,
  ancestrosBaseDe: (it: ResultadoAmbito) => readonly Miembro[],
): ResultadosResponse | undefined {
  if (base && planTrivial(plan)) return base.datos;
  if (!base && plan.porHijo.length === 0) return RESPUESTA_VACIA;
  const items = piezasDelPlan(
    plan,
    base ? { ref: base.ref, datos: base.datos?.items } : null,
    porHijo.map((r) => r?.items),
    ancestrosBaseDe,
  );
  if (!items) return undefined;
  const primera = base?.datos ?? porHijo[0]!;
  // Varias respuestas ya no son «los municipios de UNA provincia».
  return { ...primera, provincia_codigo: undefined, items };
}

/**
 * El dato de las unidades VIRTUALES de `items` (nivel `nivel`) cuyas piezas se piden por
 * padre —una provincia virtual de municipios, un municipio virtual de secciones, un país
 * virtual de divisiones—: el agregado (`agregar`, las mismas reglas que una CCAA) de lo
 * que les ENTRA a cualquier profundidad de `nivelesHijos`, menos lo que vuelve a salir
 * (una sección de un municipio que entró y que se fue a otro sitio). Solo lo APLICADO y
 * con item, como el delta de los padres reales (`ajustarPadresObservados`).
 *
 * `soloIndicadores`: los votos ya vienen por otra vía (la provincia virtual es una
 * circunscripción de la baseline); de las piezas solo se toman los indicadores. Puede ser
 * una función del código del item cuando eso solo vale para algunas: una provincia virtual
 * FUERA de la raíz no es circunscripción de nadie y sus votos hay que sumarlos de sus
 * piezas. La marca `reasignacion` que traiga el item se conserva. La MISMA lista si no hay
 * nada que componer.
 */
function conDatoDeVirtuales(
  items: Fila[],
  o: {
    nivel: string;
    nivelesHijos: readonly string[];
    movidos: Movidos;
    afectados: Afectados;
    soloIndicadores: boolean | ((codigoIne: string) => boolean);
  },
): Fila[] {
  if (o.movidos.movimientos.length === 0 || !items.some((it) => esVirtual(codigoOficial(it.clave)))) return items;
  const aplicados = new Set(
    o.movidos.movimientos.filter((m) => o.nivelesHijos.includes(m.hijo.nivel)).map((m) => claveUnidad(m.hijo)),
  );
  if (aplicados.size === 0) return items;
  const nivelDe = new Map<string, string>();
  const piezas = (hs: Miembro[]) =>
    hs.flatMap((h) => {
      const it = aplicados.has(claveUnidad(h)) ? o.movidos.items.get(h.codigo) : undefined;
      if (!it) return [];
      nivelDe.set(it.clave, h.nivel);
      return [it];
    });
  let cambiado = false;
  const out = items.map((it) => {
    const codigo = codigoOficial(it.clave);
    if (!esVirtual(codigo)) return it;
    const yo = { nivel: o.nivel, codigo };
    const entran = piezas(o.afectados.entradasProfundasDe(yo));
    if (entran.length === 0) return it;
    const niveles = new Set(entran.map((e) => nivelDe.get(e.clave)));
    const agg = agregar(entran, {
      id: it.id,
      clave: it.clave,
      nombre: it.nombre,
      nivelMiembros: niveles.size === 1 ? [...niveles][0]! : null,
    });
    if (!agg) return it;
    const salen = piezas(o.afectados.salidasProfundasDe(yo));
    const neto =
      salen.length === 0
        ? agg
        : ajustarPorReasignacion(agg, salen, [], {
            nivelHijos: o.nivelesHijos[0],
            nivelDe: (p) => nivelDe.get(p.clave) ?? o.nivelesHijos[0],
          });
    const soloIndicadores =
      typeof o.soloIndicadores === "function" ? o.soloIndicadores(it.clave) : o.soloIndicadores;
    if (soloIndicadores && !tieneValores(agg)) return it;
    cambiado = true;
    const conMarca = <T extends Fila>(x: T): T => (it.reasignacion ? { ...x, reasignacion: it.reasignacion } : x);
    if (!soloIndicadores) return conMarca({ ...neto, id: it.id });
    return conMarca({ ...conIndicadoresDe(it, neto) });
  });
  return cambiado ? out : items;
}

/**
 * LA COORDENADA de una vista: todo lo que este hook leía del store para decidir qué
 * geometría y qué items pedir. Existe para que el MISMO pipeline resuelva también OTRA
 * coordenada —la B del eje ubicación de una comparación—, sin duplicarlo.
 *
 * Lo que NO va aquí, a propósito: el dato activo, el escenario activo y la base de la
 * simulación, que `useDatoActivo`/`useVersionesResueltas`/`useBaseSimulacion`
 * siguen leyendo del store dentro del hook. Son los mismos para la A y para la B en el
 * eje ubicación (se compara el mismo dato en dos sitios). Si algún día se quisiera
 * resolver por aquí OTRA elección u OTRO periodo, habría que sacarlos también.
 */
export interface CoordenadaVista {
  eleccionId: string;
  nivel: Nivel;
  drillPath: DrillStep[];
  expandidas: string[];
  colapsadas: string[];
  viewportBbox: BBox | null;
  modoLibre: boolean;
  fuenteFronteras: string | null;
  /** Año del mapa histórico; `null` = hoy. Parte de la coordenada, como la fuente. */
  asOf: string | null;
  selectionGroups: SelectionGroup[];
  autocompletar: boolean;
  fusiones: UbicacionFusionada[];
  fusionesVisibles: boolean;
  vistaUrlPendiente: boolean;
  /**
   * Vuelta y tier de la elección (tarea 12). Solo los mira la vista por
   * circunscripciones de una elección de fuera; en España son 1 y 1 y no cambian nada.
   * Opcionales: una coordenada construida a mano (tests, la B) que no los diga es 1 y 1.
   */
  vuelta?: number;
  tier?: number;
}

/** La coordenada activa, leída del store (lo que `useTerritoryData()` resuelve). */
export function useCoordenadaActiva(): CoordenadaVista {
  const eleccionId = useEleccionVista();
  const nivel = useAppStore((s) => s.nivel);
  const drillPath = useAppStore((s) => s.drillPath);
  const expandidas = useAppStore((s) => s.expandidas);
  const colapsadas = useAppStore((s) => s.colapsadas);
  const viewportBbox = useAppStore((s) => s.viewportBbox);
  const modoLibre = useAppStore((s) => s.modoLibre);
  const fuenteFronteras = useAppStore((s) => s.fuenteFronteras);
  const asOf = useAppStore((s) => s.asOf);
  const selectionGroups = useAppStore((s) => s.selectionGroups);
  const autocompletar = useAppStore((s) => s.autocompletar);
  const fusiones = useAppStore((s) => s.fusiones);
  const fusionesVisibles = useAppStore((s) => s.fusionesVisibles);
  const vistaUrlPendiente = useAppStore((s) => s.vistaUrlPendiente);
  const vuelta = useAppStore((s) => s.vuelta) ?? 1;
  const tier = useAppStore((s) => s.tier) ?? 1;
  return useMemo(
    () => ({
      eleccionId, nivel, drillPath, expandidas, colapsadas, viewportBbox, modoLibre,
      fuenteFronteras, asOf, selectionGroups, autocompletar, fusiones, fusionesVisibles,
      vistaUrlPendiente, vuelta, tier,
    }),
    [
      eleccionId, nivel, drillPath, expandidas, colapsadas, viewportBbox, modoLibre,
      fuenteFronteras, asOf, selectionGroups, autocompletar, fusiones, fusionesVisibles,
      vistaUrlPendiente, vuelta, tier,
    ],
  );
}

/**
 * La coordenada de la B en el eje UBICACIÓN, derivada de la A: se entra en el ámbito
 * pedido (un paso de drill) y se mira al nivel que cuelga de él, sin frontera de
 * detalle, sin modo libre y sin grupos (son de la A). Todo lo demás —elección, fuente
 * de fronteras, autocompletado, fusiones— se hereda.
 */
export function coordenadaDeAmbito(
  a: CoordenadaVista,
  ambito: { nivel: string; codigo: string },
  childLevel: (nivel: string, codigo: string) => string | null,
): CoordenadaVista {
  const nivel = (childLevel(ambito.nivel, ambito.codigo) ?? a.nivel) as Nivel;
  return {
    ...a,
    nivel,
    drillPath: [{ nivel: ambito.nivel, codigo: ambito.codigo }],
    expandidas: [],
    colapsadas: [],
    viewportBbox: null,
    modoLibre: false,
    selectionGroups: [],
  };
}

/**
 * Estado de servidor (geom + resultados) desacoplado del estado de UI: lee qué
 * mirar del store (elección/nivel/provincia) y lo resuelve contra React Query.
 * Las provincias se cachean para siempre; los municipios on-demand al drill-down.
 *
 * Se llama desde ~25 sitios (mapa, paneles, leyenda, fichas, exportar…) y cada llamada
 * recorría el pipeline entero: con un escenario activo, cada una construía SU copia de
 * todos los items de municipios y secciones. Dentro de `TerritoryDataProvider` (montado
 * en el Workbench) se lee el resultado único del contexto; fuera de él —tests,
 * componentes sueltos— se calcula aquí mismo, como siempre.
 */
export function useTerritoryData(): TerritoryData {
  const compartido = useContext(TerritoryDataContext);
  // La rama no cambia durante la vida de un componente: estar o no bajo el provider es
  // la forma del árbol, y cambiarla lo remonta. Por eso el hook condicional es seguro.
  if (compartido) return compartido;
  // eslint-disable-next-line react-hooks/rules-of-hooks
  return useTerritoryDataDe(useCoordenadaActiva());
}

/**
 * El resultado de `useTerritoryData()` compartido por todo lo que cuelga del provider.
 * `null` = sin provider (cada llamada calcula el suyo). Solo la coordenada ACTIVA: la B
 * de la comparación (`useTerritoryDataDe(coordB)`) sigue siendo su propio cálculo.
 */
export const TerritoryDataContext = createContext<TerritoryData | null>(null);

/**
 * El mismo pipeline, para una coordenada CUALQUIERA (ver `CoordenadaVista`). Es lo que
 * pinta la B del eje ubicación en el segundo mapa con exactamente las mismas reglas que
 * la A: si divergieran, la comparación mentiría.
 */
export function useTerritoryDataDe(coord: CoordenadaVista): TerritoryData {
  const locale = useLocale();
  const {
    eleccionId, nivel, fuenteFronteras, asOf, drillPath, expandidas, colapsadas,
    viewportBbox, modoLibre, selectionGroups, autocompletar, fusiones, fusionesVisibles,
  } = coord;
  // La pertenencia sale EFECTIVA (con las reasignaciones del escenario) de las aristas, la única
  // vía: los países de una subregión (fase 3, C4) y las provincias de una comunidad (C5b) son los que
  // la jerarquía efectiva cuelga de ellas. Los nombres de las comunidades, de `/api/ubicaciones` de la
  // raíz (`useUnidadesDeLaRaiz`; ya no hay `/api/ccaa`).
  const unidadesRaiz = useUnidadesDeLaRaiz();

  // ¿Se mira el resultado de una elección? Lo dice el módulo electoral
  // (`useResultadoActivo`: el dominio activo es el suyo). Fuera de él, este hook deja de pedir
  // resultados de la elección activa y de resolver el escenario: hasta ahora
  // `/api/results?nivel=provincia` y el reparto D'Hondt completo se ejecutaban
  // SIEMPRE —era la única query del hook sin `enabled`—, aunque el mapa estuviera
  // pintando el PIB del FMI y nadie fuera a mirar un escaño.
  //
  // Y se espera a que el ARRANQUE haya aplicado la vista (rehidratación del navegador
  // + enlace compartido): eso ocurre en un efecto, así que en los primeros renders el
  // store lleva todavía el dato de aterrizaje y abrir en frío la coropleta de un
  // indicador pedía igualmente los resultados de la elección por defecto y el
  // baseline. De paso, un enlace a OTRA elección deja de pedir antes la de por defecto.
  const vistaPendiente = coord.vistaUrlPendiente;
  const esElectoral = useResultadoActivo() && !vistaPendiente;
  // ── Un nivel que aporta la CARTOGRAFÍA DE UN DOMINIO (fase 3, C13) ─────────────────────
  // Las circunscripciones de una elección de fuera (tarea 12): sus unidades son las de ESA elección y
  // ese tier (la cartografía que aporta el módulo electoral, `Dominio.cartografia`), y nada de la
  // escalera española —provincias, municipios, secciones, la baseline del simulador— tiene que
  // pedirse ni resolverse. `escaleraEspanola` es la guarda de todo eso: fuera de ese nivel es siempre
  // `true` y el pipeline es el de siempre. El núcleo no sabe de qué es: lo dice el registro (con el
  // dominio apagado, ningún nivel es de una cartografía de dominio).
  const cartografiaDominio = REGISTRO.cartografiaDeNivel(nivel);
  const enCartografiaDominio = cartografiaDominio !== null;
  // La cartografía de la coordenada (la de su elección y su tier), como la diga el dominio.
  const idCartografiaDominio =
    useAppStore((s) =>
      cartografiaDominio
        ? cartografiaDominio.id({ ...s, nivel, drillPath, eleccionId, tier: (coord.tier as typeof s.tier | undefined) ?? s.tier ?? 1 })
        : null,
    ) ?? null;
  const escaleraEspanola = !enCartografiaDominio;
  const resultadosEspanoles = esElectoral && escaleraEspanola;
  const vuelta = coord.vuelta ?? 1;
  const tier = coord.tier ?? 1;
  const cartografia = useMemo<Cartografia>(() => ({ fuente: fuenteFronteras, asOf }), [fuenteFronteras, asOf]);

  // EL ESCENARIO RESUELTO (`territorio/useEscenarioResuelto.ts`): la jerarquía efectiva, las
  // piezas movidas por padre, los contornos servidos, las reasignaciones que se aplican, las
  // fusiones y las ediciones. Es la fuente ÚNICA de la que penden todas las superficies (mapa,
  // tabla, scatter, query, inspector): aquí se resuelve a TODOS los niveles —provincias con
  // reparto (las filas de la base, que resuelve el módulo electoral: `useBaseElectoral`), CCAA como
  // agregado de las provincias simuladas, y municipios con la operación del escenario
  // (`operacion.sobreFilas`)— para que ninguna superficie mire datos distintos. Qué se resuelve lo
  // dice el módulo electoral, que registra la simulación como operación (`useEscenarioEfectivo`,
  // ELL-98: mirando una elección y fuera de las circunscripciones de una de fuera; fase 5, P7b); si
  // no, la operación es `null` y todo el pipeline se queda en el dato real. Mientras el arranque no
  // ha aplicado la vista, tampoco.
  const ediciones = useEscenarioEfectivo(nivel);
  const escenario = useEscenarioResuelto({
    eleccionId, cartografia, pendiente: vistaPendiente, conResultados: resultadosEspanoles, ediciones,
    fusiones, fusionesVisibles,
  });
  const { hierarchy, hierarchyBase, afectados, movidos, servidas, operacion } = escenario;
  // Lo que el escenario les hace a las GEOMETRÍAS: las mismas piezas movidas, sin cambiar de identidad
  // cuando solo cambian sus filas (el dato activo las enriquece en `useMovidos`). Ninguna geometría lee
  // esas filas; con `movidos` entero, cada cambio de indicador rehacía los contornos efectivos y el mapa
  // los volvía a subir (fase 3, C9f; lo fija el test de identidad con un escenario). Las filas siguen
  // leyendo `movidos`.
  const movidosGeom = useMemo(
    () => movidos,
    // Solo lo que cambia la geometría: las piezas, sus movimientos y lo que queda de cada origen.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [movidos.features, movidos.movimientos, movidos.restantesDe, movidos.todos, movidos.listo, movidos.estados],
  );
  // El escenario que leen los cargadores genéricos: solo geometría (sus filas son de identidad).
  const escenarioGeom = useMemo(() => ({ ...escenario, movidos: movidosGeom }), [escenario, movidosGeom]);
  // ¿Hay alguna subregión cuyo contenido cambia? Entonces su contorno y su agregado se
  // componen desde los países, que hay que tener cargados también en la vista Subregiones.
  const subregionAfectada = (afectados.porNivel.get("subregion")?.size ?? 0) > 0;
  const ambito = useMemo<AmbitoRef | null>(
    () => selectAmbito({ drillPath }, hierarchy),
    [drillPath, hierarchy],
  );
  // Su nivel y su código, como valores: los memos de geometría que lo recortan dependen de ellos y no de
  // la identidad del ámbito, que cambia con la jerarquía aunque sea el mismo (C9d, ronda 1).
  const nivelAmbito = ambito?.nivel ?? null;
  const codigoAmbito = ambito ? codigoOficial(ambito.codigo).trim() : null;
  // El nivel de las comunidades: el que cuelga de la raíz por su rama (`childLevel` con la clave de
  // la raíz: desde «Países», España baja a sus comunidades), y el de debajo. Su clave sigue siendo un
  // nombre hasta C9b; aquí no se escribe (fase 3, C5a). La raíz tiene UNA clave (`id:N`): la nación es
  // el país España, un país más (C9a).
  const raizMapa = hierarchy.raiz?.codigo.trim() || null;
  const nivelComunidades = raizMapa && hierarchy.raiz ? hierarchy.childLevel(hierarchy.raiz.nivel, raizMapa) : null;
  const nivelBajoComunidades = nivelComunidades ? hierarchy.childLevel(nivelComunidades) : null;
  // Las provincias (el nivel que cuelga de las comunidades: la base de composición) y lo que cuelga de
  // ellas (los municipios), por la jerarquía; sus claves siguen siendo nombres hasta C9 y aquí no se
  // escriben (fase 3, C6a y C7).
  const nivelProvincias = nivelBajoComunidades;
  const nivelBajoProvincias = nivelProvincias ? hierarchy.childLevel(nivelProvincias) : null;
  const enProvincias = nivelProvincias !== null && nivel === nivelProvincias;

  // Las líneas del nivel superior encima del mapa (`padresGeom`): con ellas encendidas
  // hacen falta capas que la vista no pediría por sí misma (las CCAA en la vista de
  // provincias, la subregión en la que se ha entrado en la de países, la nación en la de
  // comunidades).
  const fronterasSuperiores = useAppStore((s) => s.fronterasSuperiores);
  // ¿Cambia algún país (una ADM1 que cruza, una comunidad que se va a un país virtual)?
  // Entonces la capa de contexto mundial tiene que pintar los países EFECTIVOS
  // (`paisGeomEf`), y para eso hay que tenerlos cargados aunque la vista sea otra.
  const paisAfectado =
    (afectados.porNivel.get("pais")?.size ?? 0) > 0 || afectados.virtualesVivas.some((v) => v.nivel === "pais");
  // ¿Toca algún movido (como hijo, origen o destino) el nivel `n`? Solo entonces su
  // carga cuenta como «cargando» de la vista que lo pinta.
  const movidosTocan = (n: string) =>
    movidos.todos.some((m) => m.hijo.nivel === n || m.origen.nivel === n || m.destino.nivel === n);
  // ¿Está dentro del ámbito de la vista el destino efectivo de un movido? Sin ámbito,
  // todo está dentro.
  const dentroDelAmbito = useMemo<(m: Movido) => boolean>(
    () => (ambito ? destinoDentroDe(ambito, hierarchy) : () => true),
    [ambito, hierarchy],
  );

  // La frontera de detalle (niveles mixtos) opera en cualquier vista cuyo nivel tenga hijas que la
  // vista sepa componer (`fronteraOpera`, fase 3, C11): las comunidades, las provincias y los municipios
  // de la rama de la raíz, con ámbito o sin él; las divisiones de un país (con su ámbito); los países del
  // mapa mundial. En el resto de vistas, las listas efectivas son vacías.
  // La fuente HISTÓRICA no tiene frontera de detalle que operar, y no por falta de
  // ganas: sus entidades son polities de `hist.*`, que no están en `world.country`, así
  // que no tienen ni divisiones ADM1 ni subregión ONU a la que colapsar
  // (`getHierarchyEdges` lee `world.country`). Con ella, desglosar y agrupar se APAGAN
  // —no se rompen— y la interfaz lo dice; dejarlas encendidas pediría divisiones que la
  // API rechaza con un 400 y dibujaría agregados vacíos.
  const fuenteSinJerarquia = cartografiaDe(fuenteFronteras)?.conFecha === true;
  // La vista por un nivel SERVIDO (las divisiones de un país; su clave es su profundidad) tiene
  // SIEMPRE ámbito —el país o la división en la que se ha entrado— y la frontera opera igual
  // sobre ella: una división se despliega en sus hijas. Es un escalón por gesto, como en España;
  // para bajar dos se entra (drill) en la división.
  const enDivisiones = profundidadDeNivel(nivel) !== null;
  // ── Modo libre (opción C): el mapa muestra SOLO los miembros de los grupos de selección que son del
  // nivel de la vista (yuxtapuestos, con huecos), en cualquier nivel (fase 3, C11: antes, solo las
  // provincias). Tiene precedencia sobre la frontera: con él la vista es homogénea y se recorta al final
  // (`geom`, `items`).
  const libreCodigos = useMemo<string[]>(
    () => (modoLibre ? codigosDelModoLibre(selectionGroups, nivel) : SIN_CODIGOS),
    [modoLibre, selectionGroups, nivel],
  );
  const libreActivo = libreCodigos.length > 0;
  const baseFrontera = !fuenteSinJerarquia && !libreActivo && fronteraOpera(nivel, ambito, hierarchy);
  // Memoizadas y no derivadas al vuelo: son dependencias de varios memos, y un array
  // nuevo en cada render los recalcularía todos sin que hubiera cambiado nada.
  // `expandidas` mezcla las expansiones del nivel base (código a secas) con las que
  // bajan desde un hijo ya pintado (`nivel:codigo`, ver `claveProfunda`). Solo las
  // primeras las compone `componerFrontera`; las segundas se aplican después.
  const expandidasActivas = useMemo(
    () => (baseFrontera ? expandidas.filter((c) => partirClaveProfunda(c) === null) : []),
    [baseFrontera, expandidas],
  );
  const profundas = useMemo(
    () =>
      (baseFrontera ? expandidas : [])
        .map((clave) => partirClaveProfunda(clave))
        .filter((e): e is { nivel: string; codigo: string } => e !== null)
        // De arriba abajo: una expansión solo puede aplicarse si su padre ya está pintado.
        // El orden lo da la profundidad del nivel en la jerarquía, que vale para las dos
        // escaleras (comunidad → provincia → municipio y adm1 → adm2 → …).
        .sort(
          (a, b) =>
            (hierarchy.level(a.nivel)?.depth ?? -Infinity) - (hierarchy.level(b.nivel)?.depth ?? -Infinity),
        ),
    [baseFrontera, expandidas, hierarchy],
  );
  // Solo se agrupa en un padre que la vista sabe componer de sus hijas (`padreAgrupable`: las comunidades
  // en la vista entera de las provincias, las subregiones en la de los países); con ámbito, el padre es
  // el ámbito mismo y no hay nada que agrupar.
  const colapsadasActivas = useMemo(
    () => (baseFrontera && padreAgrupable(nivel, ambito, hierarchy) !== null ? colapsadas : []),
    [baseFrontera, nivel, ambito, hierarchy, colapsadas],
  );

  // La vista de la raíz como UNA SOLA UNIDAD (la nación: España entera). Su clave de nivel es la de la
  // raíz en su escalera (`raiz.nivelComoUnidad`, un dato de la jerarquía; hasta C9b, distinta de la de
  // los países del mapa mundial), no un literal (fase 3, C9a).
  const enNacion = hierarchy.raiz?.nivelComoUnidad != null && nivel === hierarchy.raiz.nivelComoUnidad;

  // Vista mundial: las unidades del mundo de la profundidad del país en la cartografía activa,
  // por el camino general (`consultaGeomPaises`, fase 3, C3): cada país con su clave (`id:N`),
  // España también. Sin resultados electorales a este nivel; los `items` son un stub por país
  // que `MapCanvas` colorea con el indicador activo (enriquecerConIndicadores), pedido por la
  // entidad de cada fila. Geometría estática → caché para siempre.
  // La cartografía entra en la CLAVE de caché, no solo en la URL: dos cartografías son dos
  // mapas distintos y cachearlos bajo la misma clave enseñaría el anterior al cambiar de una a
  // otra.
  const paisGeom = useQuery({
    // También con el ámbito puesto en un país aunque se esté viendo otro nivel: es de
    // donde sale su NOMBRE, y sin él la cabecera no sabría decir en qué país se está.
    // Y en la vista Subregiones con alguna reasignada: su contorno se re-disuelve desde
    // los países y su agregado se compone con ellos (riesgo 8 del plan).
    // Y con algún país afectado: la capa de contexto del mapa pinta los efectivos.
    enabled:
      nivel === "pais" || ambito?.nivel === "pais" || (nivel === "subregion" && subregionAfectada) || paisAfectado,
    // El AÑO entra en la clave junto con la fuente. Sin él, `staleTime: Infinity`
    // serviría el mapa del año anterior para siempre y sin ningún error visible:
    // mover la cinta cambiaría el rótulo y no las fronteras.
    // Clave y URL compartidas con la capa de contexto del mapa: con la misma cartografía es la
    // misma descarga y la misma entrada de caché.
    ...consultaGeomPaises(cartografia, locale),
  });
  // Contornos efectivos de los países que el escenario cambia: el SERVIDO si lo hay (también
  // España sin las comunidades que se van a un país virtual); si no, el respaldo de las
  // ADM1 movidas (origen re-disuelto desde sus ADM1 restantes, destino con las piezas
  // anexadas). Sustituye a la geometría
  // del servidor en TODOS sus usos: base del mapa mundial, contorno de las subregiones,
  // items de país y frontera del mundo.
  // Sin los países VIRTUALES, que se añaden más abajo (`paisGeomEf`): el de comunidades se
  // disuelve de las CCAA, cuya carga depende a su vez de lo que se despliegue aquí.
  const paisGeomReal = useMemo(
    () => coleccionPadresEfectiva(paisGeom.data, "pais", movidosGeom, servidas),
    [paisGeom.data, movidosGeom, servidas],
  );

  // ── El mapa mundial hacia abajo y hacia arriba ─────────────────────────────
  // El país que ES la raíz de la jerarquía electoral (España) es un país más del mapa mundial, con su
  // clave (`id:N`, C3), la de la raíz (un dato de `/api/ubicaciones` desde C9b, no un literal): desde C9a la
  // nación ES ese país, con una sola identidad. Se despliega como cualquier país (abajo,
  // `desplieguesPaises`), y la jerarquía dice que sus hijas son sus comunidades.

  // Los países VIRTUALES vivos (una «Independencia» de comunidades o de divisiones). Los
  // de comunidades bajan por la rama de la raíz (`ramaRaiz`: `childLevel` dice `ccaa`):
  // su contorno y su dato salen de sus comunidades, que hay que tener cargadas.
  // El mundo sobre la raíz (los países, las subregiones): ahí lo que sale de ella cambia un país.
  const enMundoSobreLaRaiz = sobreLaRaiz(nivel, hierarchy);
  const paisesVirtuales = useMemo(
    () => afectados.virtualesVivas.filter((v) => v.nivel === "pais"),
    [afectados],
  );
  const esPaisDeComunidades = (codigo: string) =>
    nivelComunidades !== null && hierarchy.childLevel("pais", codigo) === nivelComunidades;
  const hayPaisVirtualDeComunidades =
    enMundoSobreLaRaiz &&
    paisesVirtuales.some((v) => esPaisDeComunidades(virtualCode(v.id)));

  // Lo que el escenario hace con la base provincial, que decide si hacen falta las provincias (abajo)
  // aunque la vista sea otra: las comunidades y provincias que salen de la raíz hacia otro país
  // (`salidasDeLaRaiz`), el mundo cuyos países se componen de provincias (`mundoConProvincias`: un
  // país virtual de comunidades o España cuando alguna se va) y las comunidades cuyo contenido
  // cambia (`comunidadesRecompuestas`: Burgos a La Rioja, León en su comunidad virtual).
  const raizGrafo = hierarchy.raiz;
  const salidasDeLaRaiz = useMemo<Miembro[]>(
    () =>
      raizGrafo
        ? afectados
            .salidasProfundasDe({ nivel: raizGrafo.nivel, codigo: raizGrafo.codigo })
            .filter((h) => h.nivel === nivelComunidades || h.nivel === nivelBajoComunidades)
        : [],
    [afectados, raizGrafo, nivelComunidades, nivelBajoComunidades],
  );
  const mundoConProvincias =
    enMundoSobreLaRaiz &&
    (salidasDeLaRaiz.length > 0 || paisesVirtuales.some((v) => esPaisDeComunidades(virtualCode(v.id))));
  const comunidadesRecompuestas =
    nivelComunidades !== null && (afectados.porNivel.get(nivelComunidades)?.size ?? 0) > 0;

  // ── Peticiones por ámbito: lo que se pide POR PADRE en la rama de la raíz (los municipios y las
  // secciones: los niveles que la jerarquía no enumera, `esNivelPorPadre`; las divisiones de otro
  // país, en el cargador genérico) dentro de un ámbito que el escenario ha cambiado (ver
  // `core/ambitoEfectivo.ts`). Un ámbito VIRTUAL no se manda nunca (sería un 400): se pide por
  // las unidades reales que han entrado en él. Uno real que ha GANADO unidades intermedias (La
  // Rioja con Burgos, pidiendo municipios) se pide además por cada una, y de todas las
  // respuestas se caen las piezas de las que ha PERDIDO. Las claves son las del drill a cada
  // unidad: entrar luego en Burgos no vuelve a pedir nada. Sin reasignaciones, el plan es la
  // petición de siempre.
  //
  // Todas se nombran por su clave (los municipios desde la fase 3, C7; las secciones desde C8): se
  // dibujan con el CARGADOR GENÉRICO (abajo, `cargadorRaiz`: `/api/geom?ambito=<token>&nivel=<su
  // profundidad>`, que hace su propio plan) y sus resultados se piden por entidad con el plan de aquí
  // (`nivelPedido`, `consultaResultadosDeAmbito`). Ya no hay ruta propia de las secciones.
  const pedidoVista = useMemo(() => nivelPedido(nivel, hierarchy), [nivel, hierarchy]);
  const vistaPorPadre = enLaRamaDeLaRaiz(nivel, hierarchy) && esNivelPorPadre(nivel, hierarchyBase);
  const nivelPorAmbito = vistaPorPadre ? nivel : null;
  const plan = useMemo<PlanPeticion>(
    () =>
      nivelPorAmbito
        ? planPeticionesAmbito(ambito, nivelPorAmbito, hierarchy, afectados, escenario.virtuales)
        : PLAN_SIN_AMBITO,
    [nivelPorAmbito, ambito, hierarchy, afectados, escenario.virtuales],
  );
  const ambitoVirtual = ambito != null && esVirtual(codigoOficial(ambito.codigo));
  // La petición por el propio ámbito: sin ámbito (todo) o con uno real.
  const pideAmbito = !ambitoVirtual;
  // Los resultados de cada unidad que ha ENTRADO (lista vacía si no toca). Cualquier ámbito vale: lo
  // que no cabe de una vez lo pide la consulta por padres (el tope del servidor, fase 3, C8).
  const porHijoRes = useQueries({
    queries: plan.porHijo.map((ref) => ({
      ...consultaResultadosDeAmbito(pedidoVista, eleccionId, ref),
      enabled: esElectoral,
    })),
  });
  // `useQueries` devuelve un array nuevo en cada render: el avance se sigue por
  // `dataUpdatedAt`, como en las expansiones.
  const porHijoKey = porHijoRes.map((q) => q.dataUpdatedAt).join(",");
  const porHijoError = porHijoRes.find((q) => q.error)?.error ?? null;

  // ── Los niveles servidos, por el CARGADOR GENÉRICO (`territorio/useCargadorNivel.ts`) ──
  // Como nivel BASE de la vista (una profundidad): el ámbito es el país o la división en la que
  // se ha entrado y lo que se pinta son sus unidades del nivel pedido, con su frontera de
  // detalle. Y como HIJAS de lo que se despliega: desde «Países», cada país desplegado → el
  // nivel que la jerarquía cuelga de él (Francia, sus regiones; España, sus comunidades: el mismo
  // camino, fase 3, C9a, NIV-51); y, en las dos vistas, cualquier división ya pintada como hija que se
  // despliega a su vez (`profundas`, clave `nivel:codigo`). Mismo endpoint y la misma clave de caché
  // en todos los casos, así que entrar en Francia después de haberla desplegado no vuelve a pedir
  // nada, y desplegar España pide sus comunidades con la petición de su vista.
  const enPaises = nivel === "pais";
  const enVistaSubregiones = nivel === "subregion";
  const desplieguesPaises = useMemo<DespliegueNivel[]>(() => {
    if (!enPaises) return SIN_DESPLIEGUES;
    // El nivel de las hijas lo dice la jerarquía; sin él (los niveles servidos del país aún no han
    // llegado), se espera.
    const out: DespliegueNivel[] = [];
    for (const c of expandidasActivas) {
      const nivelHijos = hierarchy.childLevel(nivel, c);
      if (nivelHijos) out.push({ padre: { nivel, codigo: c }, nivelHijos, profundo: false });
    }
    return out.length > 0 ? out : SIN_DESPLIEGUES;
  }, [enPaises, nivel, expandidasActivas, hierarchy]);
  // ¿Se despliega desde el mundo algún país en sus comunidades (España, un país virtual hecho de ellas)?
  // Entonces sus filas (el agregado de la base: su resultado) son las hijas, como en su vista.
  const despliegaComunidades = nivelComunidades !== null && desplieguesPaises.some((d) => d.nivelHijos === nivelComunidades);
  // Los desplegados cuyas hijas son de un nivel que la jerarquía ENUMERA (las comunidades: sus aristas
  // dicen de quién es cada una), con ese nivel.
  const desplieguesEnumerados = useMemo(() => {
    const out = new Map<string, string>();
    for (const d of desplieguesPaises) if (hierarchy.unidadesDe(d.nivelHijos).length > 0) out.set(d.padre.codigo, d.nivelHijos);
    return out;
  }, [desplieguesPaises, hierarchy]);
  const profundasDivisiones = useMemo(
    () => (enPaises || enDivisiones ? profundas.filter((e) => profundidadDeNivel(e.nivel) !== null) : SIN_MIEMBROS),
    [enPaises, enDivisiones, profundas],
  );

  // Geometría de las subregiones ONU: el nivel superior del mapa mundial, por el camino general
  // (fase 3, C4): `/api/geom?nivel=<su profundidad declarada>` en la cartografía de la vista, cada
  // una por su clave (`id:N`) y con su nombre en el idioma de la página. Hace falta para verlas
  // enteras (`verNivel("subregion")`), para agrupar un país en su subregión sin salir del nivel país
  // y para enmarcar los países de la subregión en la que se ha entrado (sus fronteras superiores).
  //
  // En la vista de países es AUXILIAR y no se pide con una cartografía con fecha: sus polities no
  // están en el esqueleto M49, así que no hay subregión a la que agrupar. En la vista de
  // subregiones se pide siempre: si la cartografía no las sirve, el error se enseña (`error`,
  // abajo) en vez de esperar para siempre.
  const subregionAuxiliar =
    nivel === "pais" && (colapsadasActivas.length > 0 || (fronterasSuperiores && ambito?.nivel === "subregion"));
  const subregionGeom = useQuery({
    // Su profundidad declarada: la de encima del país (§ 0.2 del plan: la subregión, −1).
    ...consultaGeomMundo(PROFUNDIDAD_PAIS - 1, cartografia, locale),
    enabled: nivel === "subregion" || (subregionAuxiliar && !fuenteSinJerarquia),
  });

  // ── Las comunidades autónomas, por el CARGADOR GENÉRICO (fase 3, C5a) ──────────────────
  // El primer nivel bajo la raíz se nombra por su clave (`id:N`, como las divisiones de un país) y
  // se pide por el camino general: `/api/geom?ambito=<la raíz>&nivel=<su profundidad>`, todas sus
  // unidades (sin ámbito: `raiz`), con la raíz nombrada por su `/api/ubicaciones` (la consulta con la
  // que la jerarquía rotula el nivel). Sustituye a `/api/geom?nivel=ccaa`, que las nombraba con un
  // prefijo de agregado. Su nivel es el que cuelga de la raíz por su rama (`childLevel` con la clave
  // de la raíz: desde el mapa mundial, España baja a sus comunidades); su clave de nivel sigue siendo
  // un nombre hasta C9.
  //
  // Se necesitan en su vista, al agrupar alguna comunidad, en el mundo con un país virtual de
  // comunidades (su contorno se disuelve de ellas, y desplegado son sus hijas) y en la vista de
  // provincias con las fronteras superiores (son su padre). España desplegada DESDE EL MAPA MUNDIAL ya
  // no las pide aquí: sus hijas las trae el cargador genérico, como las de cualquier país (C9a), con la
  // misma petición que esta (`/api/geom?ambito=<raíz>&nivel=1`).
  const comunidadesNecesarias =
    nivelComunidades !== null &&
    (nivel === nivelComunidades ||
      (nivel === nivelBajoComunidades && fronterasSuperiores) ||
      (nivel !== "pais" && colapsadasActivas.length > 0) ||
      hayPaisVirtualDeComunidades);
  const raizRef = useMemo<AmbitoRef | null>(
    () => (raizMapa && hierarchy.raiz ? { nivel: hierarchy.raiz.nivel, codigo: raizMapa } : null),
    [raizMapa, hierarchy.raiz],
  );
  const cargadorComunidades = useCargadorNivel({
    nivel: comunidadesNecesarias ? nivelComunidades : null,
    ambito: null,
    raiz: raizRef,
    cartografia: CARTOGRAFIA_DE_LA_RAIZ,
    expandidas: SIN_CODIGOS,
    profundas: SIN_MIEMBROS,
    desplieguesDeFuera: SIN_DESPLIEGUES,
    padreDe: padreDeServida,
    contornoAmbito: null,
    escenario: escenarioGeom,
  });
  const ccaaGeom = useMemo(
    () => ({ data: comoUnidadesDeLaEscalera(cargadorComunidades.geom), error: cargadorComunidades.error }),
    [cargadorComunidades.geom, cargadorComunidades.error],
  );

  // ── La raíz como UNA SOLA UNIDAD, por el CARGADOR GENÉRICO (fase 3, C9a, API-62, NIV-48) ──────────
  // España entera, la de su propia cartografía: su vista como una sola unidad y, en la de sus
  // comunidades con las fronteras superiores, su padre. Es la raíz por su clave al nivel de su propia
  // profundidad (`/api/geom?ambito=<raíz>&nivel=0`: el ámbito mismo), con su contorno EFECTIVO (sin
  // las comunidades o provincias que el escenario saca de ella hacia un país virtual: el contorno
  // servido). Sustituye a `/api/geom?nivel=nacion`, que la daba como una feature con su ISO-2 (`ES`).
  const raizUnidadNecesaria = enNacion || (nivel === nivelComunidades && fronterasSuperiores);
  const cargadorRaizUnidad = useCargadorNivel({
    nivel: raizUnidadNecesaria && hierarchy.raiz ? hierarchy.raiz.nivel : null,
    ambito: null,
    raiz: raizRef,
    cartografia: CARTOGRAFIA_DE_LA_RAIZ,
    expandidas: SIN_CODIGOS,
    profundas: SIN_MIEMBROS,
    desplieguesDeFuera: SIN_DESPLIEGUES,
    padreDe: padreDeServida,
    contornoAmbito: null,
    escenario: escenarioGeom,
    // Se nombra con la jerarquía (`raiz.nombre`, en el idioma de la página).
    nombrarAmbito: false,
  });
  const raizUnidadGeom = raizUnidadNecesaria ? cargadorRaizUnidad.geom : undefined;

  // ── Las provincias, por el CARGADOR GENÉRICO y BAJO DEMANDA (fase 3, C6a) ──────────────────────
  // El nivel que cuelga de las comunidades (su clave sigue siendo un nombre hasta C9) se nombra por su
  // clave (`id:N`), como ellas, y se pide por el camino general: `/api/geom?ambito=<la raíz>&nivel=<su
  // profundidad>`, todas (también dentro de una comunidad: pedidas por ella, el servidor elige otra
  // tolerancia según el ámbito —0,01 en Aragón, 0,003 en Canarias— y el dibujo cambiaría; todas, con
  // la de siempre, y la misma caché al entrar y salir). Sustituye a `/api/geom?nivel=provincia`, que
  // se pedía SIEMPRE, también en el mapa mundial y en la vista por comunidades, que no las dibujan
  // (NIV-49). Ahora, solo donde se dibujan:
  //  · su vista (dentro de una comunidad, en el modo libre, con la frontera de detalle);
  //  · una comunidad desplegada en ellas (en la vista por comunidades o desde el mapa mundial);
  //  · el respaldo del contorno de las comunidades que el escenario cambia (Burgos a La Rioja: se
  //    re-disuelve de ellas mientras llega el servido);
  //  · la capa de fronteras superiores de los municipios.
  // Sus FILAS (identidad y nombre, sin geometría) son otra cosa: las lee lo que compone de la base
  // provincial (el agregado de España del Inspector, los grupos, la ficha «Ámbito») y salen, fuera
  // del electoral, de `/api/ubicaciones` del nivel (unos KB: `baseUbicaciones`, abajo).
  const provinciasNecesarias =
    escaleraEspanola &&
    nivelProvincias !== null &&
    (enProvincias ||
      (nivel === nivelComunidades && (expandidasActivas.length > 0 || comunidadesRecompuestas)) ||
      (comunidadesNecesarias && comunidadesRecompuestas) ||
      profundas.some((e) => e.nivel === nivelComunidades) ||
      (nivel === nivelBajoProvincias && fronterasSuperiores));
  const cargadorProvincias = useCargadorNivel({
    nivel: provinciasNecesarias ? nivelProvincias : null,
    ambito: null,
    raiz: raizRef,
    cartografia: CARTOGRAFIA_DE_LA_RAIZ,
    expandidas: SIN_CODIGOS,
    profundas: SIN_MIEMBROS,
    desplieguesDeFuera: SIN_DESPLIEGUES,
    padreDe: padreDeServida,
    contornoAmbito: null,
    escenario: escenarioGeom,
  });
  // Ya con los contornos efectivos de las que pierden o ganan municipios (el cargador: la de origen
  // se re-disuelve desde sus municipios restantes, la de destino anexa las piezas que le entran, o
  // el contorno servido de cada una; ver `core/reasignacionGeom.ts`), y como las lee la escalera
  // (`comoUnidadesDeLaEscalera`). Sustituye a la geometría del servidor en TODOS sus usos —vista
  // base, contorno de las CCAA, frontera, modo libre, secciones, drill dentro de una CCAA, carga—:
  // que uno se quedase con la del servidor pintaría Treviño dentro de Burgos y de Álava a la vez.
  const provGeom = useMemo(
    () => ({ data: comoUnidadesDeLaEscalera(cargadorProvincias.geom), error: cargadorProvincias.error }),
    [cargadorProvincias.geom, cargadorProvincias.error],
  );
  //
  // Las provincias VIRTUALES vivas (municipios «independizados») van detrás, disueltas de
  // sus piezas aplicadas (`padresVirtualesEfectivos`); una cuyas piezas aún cargan no se
  // pinta (un hueco que se llena al llegar, no un polígono vacío).
  const provVirtualesGeom = useMemo(
    () =>
      nivelProvincias
        ? padresVirtualesEfectivos(afectados.virtualesVivas, nivelProvincias, movidosGeom, (v) => virtualCode(v.id), servidas)
        : SIN_FEATURES,
    [afectados, movidosGeom, servidas, nivelProvincias],
  );
  const provGeomEf = useMemo(() => {
    const fc = provGeom.data;
    if (!fc || provVirtualesGeom.length === 0) return fc;
    return { ...fc, features: [...fc.features, ...provVirtualesGeom] };
  }, [provGeom.data, provVirtualesGeom]);
  // Contornos efectivos (reasignaciones). Sustituyen a `ccaaGeom.data`/`subregionGeom.data`
  // en TODOS sus usos —vista base, padres de la frontera, despliegue de España en el
  // mundo, estado de carga—: que uno se quedase con el contorno de la BD bastaría para
  // dibujar a Burgos dentro de dos comunidades a la vez. Las comunidades, con su clave (son
  // las unidades de su vista y las hijas de España en el mundo); agrupadas entre provincias,
  // con su código de agregado (`ccaaGeomAgrupadas`).
  const ccaaGeomEf = useMemo(
    () =>
      nivelComunidades && nivelBajoComunidades
        ? contornosEfectivos(ccaaGeom.data, provGeomEf?.features, {
            nivelPadre: nivelComunidades, nivelHijo: nivelBajoComunidades, afectados, hierarchy, servidas,
            comoAgregado: false,
          })
        : undefined,
    [ccaaGeom.data, provGeomEf, nivelComunidades, nivelBajoComunidades, afectados, hierarchy, servidas],
  );
  const ccaaGeomAgrupadas = useMemo(
    () => (nivelComunidades ? comoAgregados(ccaaGeomEf, nivelComunidades) : undefined),
    [ccaaGeomEf, nivelComunidades],
  );
  // Los países EFECTIVOS: los del servidor con sus divisiones movidas (`paisGeomReal`) y,
  // detrás, los VIRTUALES vivos: el de comunidades disuelto de sus CCAA efectivas (las que
  // cuelgan de él en la jerarquía del escenario), el de divisiones de sus piezas aplicadas.
  // Sustituye a la geometría del servidor en TODOS sus usos (base del mapa mundial,
  // contorno de las subregiones, items de país, frontera del mundo). El contorno de
  // España sin las comunidades que salen lleva el contorno servido (`paisGeomReal`); hasta
  // que llega, el del servidor. Un país virtual con contorno servido (de comunidades o de
  // divisiones) lo lleva también (`padresVirtualesEfectivos`); si no, el respaldo.
  const paisesVirtualesGeom = useMemo<GeoFeature[]>(() => {
    if (paisesVirtuales.length === 0) return SIN_FEATURES;
    const deDivisiones = padresVirtualesEfectivos(afectados.virtualesVivas, "pais", movidosGeom, (v) => virtualCode(v.id), servidas);
    const porCodigo = new Map(deDivisiones.map((f) => [f.properties.clave, f]));
    const out: GeoFeature[] = [];
    for (const v of paisesVirtuales) {
      const codigo = virtualCode(v.id);
      const deDivision = porCodigo.get(codigo);
      if (deDivision) {
        out.push(deDivision);
        continue;
      }
      const ccaas = (ccaaGeomEf?.features ?? []).filter(
        (f) => nivelComunidades !== null && hierarchy.parentOf(codigoOficial(f.properties.clave), nivelComunidades) === codigo,
      );
      const f = ccaas.length > 0 ? featureVirtual(v, codigo, ccaas) : null;
      if (f) out.push(f);
    }
    return out.length > 0 ? out : SIN_FEATURES;
  }, [paisesVirtuales, afectados, movidosGeom, ccaaGeomEf, nivelComunidades, hierarchy, servidas]);
  const paisGeomEf = useMemo(
    () =>
      paisGeomReal && paisesVirtualesGeom.length > 0
        ? { ...paisGeomReal, features: [...paisGeomReal.features, ...paisesVirtualesGeom] }
        : paisGeomReal,
    [paisGeomReal, paisesVirtualesGeom],
  );
  const subregionGeomEf = useMemo(
    () =>
      contornosEfectivos(subregionGeom.data, paisGeomEf?.features, {
        nivelPadre: "subregion", nivelHijo: "pais", afectados, hierarchy, servidas, comoAgregado: true,
      }),
    [subregionGeom.data, paisGeomEf, afectados, hierarchy, servidas],
  );

  // El contorno del país en el que se ha entrado, para la capa de padres de sus divisiones: su
  // feature del mundo, por su clave (la del paso del drill, C3).
  const contornoPais = useMemo<GeoFeatureCollection | null>(() => {
    if (!enDivisiones || nivelAmbito !== "pais") return null;
    return filtrarColeccion(paisGeomEf, (f) => codigoOficialDe(f) === codigoAmbito);
  }, [enDivisiones, nivelAmbito, codigoAmbito, paisGeomEf]);
  // Mientras viajan los niveles servidos del contexto, un paso del drill por uno de ellos no tiene
  // profundidad en la jerarquía y `selectAmbito` cae en el país: se pediría el nivel entero de él
  // (al abrir `/?n=5&a=pais:FRA/1:id:…`, las comunas de toda Francia por padres, para nada). Se
  // espera a saberlo; un paso que la cartografía no sirve (ya sabido) sigue como antes.
  const ambitoPorResolver =
    escenario.nivelesPendientes && drillPath.some((d) => profundidadDeNivel(d.nivel) !== null && !hierarchy.level(d.nivel));
  const cargador = useCargadorNivel({
    nivel: enDivisiones && !ambitoPorResolver ? nivel : null,
    ambito,
    cartografia,
    expandidas: enDivisiones ? expandidasActivas : SIN_CODIGOS,
    profundas: profundasDivisiones,
    desplieguesDeFuera: desplieguesPaises,
    padreDe: padreDeServida,
    contornoAmbito: contornoPais,
    escenario: escenarioGeom,
    // Un nivel que no cabe ni por padres (las aldeas de la India) se pinta por el encuadre: el que fija la
    // navegación por zoom desde el zoom del nivel (fase 3, C9g).
    encuadre: viewportBbox,
  });

  // ── LA BASE DE COMPOSICIÓN (fase 3, C6b) ────────────────────────────────────────────────────────
  // El nivel de las hijas de las unidades bajo la raíz (`nivelBaseDeLaRaiz`, por la jerarquía: las
  // provincias de España). Con sus filas se compone lo que el cliente compone por encima (las
  // comunidades que cambia el escenario, la raíz por defecto del Inspector, un país virtual de
  // comunidades) y es el de las circunscripciones de una elección de la raíz. Sus filas:
  //  · mirando una elección, las del RESOLVEDOR DEL MÓDULO ELECTORAL (`useBaseElectoral`): pide los
  //    resultados por su clave y la baseline y resuelve el escenario dentro del módulo, solo en las
  //    vistas que la usan (NIV-49): la raíz y su rama, el mundo sobre ella y donde algo la nombra o la
  //    dibuja; no en las divisiones de otro país;
  //  · fuera, las de identidad de `/api/ubicaciones` del nivel (unos KB), donde algo las lee.
  // Donde algo nombra una unidad de la base o de su padre (el escenario la mueve, una virtual, un
  // grupo o una fusión la tienen): es de sus filas de donde sale su nombre (`useNombreDeMiembro`),
  // nunca su clave. Un grupo o una fusión de comunidades se compone de ellas (`GruposPanel`, el
  // Inspector).
  const nivelBase = nivelProvincias;
  const deLaBase = (n: string) => n === nivelBase || n === nivelComunidades;
  const nombraBase =
    nivelBase !== null &&
    (afectados.movimientos.some((m) => m.r.hijo.nivel === nivelBase || m.destino.nivel === nivelBase) ||
      afectados.virtualesVivas.some((v) => v.nivel === nivelBase) ||
      selectionGroups.some((g) => g.miembros.some((m) => deLaBase(m.nivel))) ||
      fusiones.some((f) => deLaBase(f.nivel)));
  // La raíz y su rama (las comunidades y lo de debajo): el Inspector enseña la raíz por defecto (o el
  // ámbito del drill) compuesta de la base.
  const enRamaDeLaRaiz = enLaRamaDeLaRaiz(nivel, hierarchy);
  const filasBaseNecesarias =
    provinciasNecesarias ||
    (escaleraEspanola &&
      nivelBase !== null &&
      (enRamaDeLaRaiz || mundoConProvincias || despliegaComunidades || nombraBase));
  // Mirando una elección, además el mundo sobre la raíz (España en el mapa mundial lleva su resultado)
  // y la vista de la raíz entera.
  const usaBaseElectoral =
    resultadosEspanoles && nivelBase !== null && (filasBaseNecesarias || enNacion || sobreLaRaiz(nivel, hierarchy));
  const baseElectoral = useBaseElectoral({
    activa: usaBaseElectoral, eleccionId, nivel: nivelBase, afectados, movidos, operacion,
  });
  const profundidadBase = nivelBase ? (hierarchy.level(nivelBase)?.profundidad ?? null) : null;
  const tokenRaiz = raizRef ? tokenDeAmbito(raizRef) : null;
  const baseUbicaciones = useQuery({
    ...consultaUbicacionesDeNivel(tokenRaiz ?? "", profundidadBase ?? 0, null),
    enabled: filasBaseNecesarias && !usaBaseElectoral && !vistaPendiente && tokenRaiz !== null && profundidadBase !== null,
  });
  const filasBaseUbicaciones = useMemo(() => filasDeUbicaciones(baseUbicaciones.data?.ubicaciones), [baseUbicaciones.data]);
  const filasBaseLlegando =
    filasBaseNecesarias && !usaBaseElectoral && !baseUbicaciones.data && !baseUbicaciones.error;
  // La base electoral aún sin llegar (en las vistas que la usan).
  const baseElectoralLlegando = baseElectoral.pedida && !baseElectoral.datos;

  // ── La vista por un nivel de la rama de la raíz que se pide POR PADRE (los municipios, las
  // secciones), por el CARGADOR GENÉRICO (`useCargadorNivel`): `/api/geom?ambito=<el ámbito o, sin él,
  // la raíz>&nivel=<su profundidad>`, con el plan, las piezas movidas y los contornos servidos (lo que
  // hacían aquí `muniGeomQ` hasta C7 y `seccionGeomQ` hasta C8). Qué ámbito los acota lo decide el
  // tope del servidor, no el nombre del nivel (`AMBITO_MINIMO_NIVEL`, NIV-15): si son más que su tope,
  // el cargador los pide por padres (`consultaGeomNivel`) y, si ni así caben, avisa. Los municipios de
  // España (8.132) caben en una petición; las secciones de una comunidad también; las de toda España
  // (36.446), por comunidades.
  const cargadorRaiz = useCargadorNivel({
    nivel: nivelPorAmbito,
    ambito,
    raiz: raizRef,
    cartografia: CARTOGRAFIA_DE_LA_RAIZ,
    expandidas: SIN_CODIGOS,
    profundas: SIN_MIEMBROS,
    desplieguesDeFuera: SIN_DESPLIEGUES,
    padreDe: padreDeServida,
    contornoAmbito: null,
    escenario: escenarioGeom,
    // Su ámbito lo nombra la jerarquía (la provincia, la comunidad): sin pedir la lista de sus unidades.
    nombrarAmbito: false,
  });
  // Los resultados, de la vista y de cada unidad que ha entrado: por la entidad de cada fila y
  // re-clavados (`consultaResultadosDeAmbito`).
  const baseResQ = useQuery({
    // Sin ámbito, los de toda la raíz; si no caben de una vez, por sus unidades (`raizRef`).
    ...consultaResultadosDeAmbito(pedidoVista, eleccionId, ambito, raizRef),
    enabled: nivelPorAmbito !== null && esElectoral && pideAmbito,
  });
  // La geometría del cargador, ya con lo que el escenario les hace a sus unidades, como la lee la
  // escalera (sin la profundidad que declara: `comoUnidadesDeLaEscalera`, como las comunidades y las
  // provincias). La MISMA respuesta de la caché si el ámbito no está afectado.
  const geomCargadorRaiz = useMemo(() => comoUnidadesDeLaEscalera(cargadorRaiz.geom), [cargadorRaiz.geom]);
  const geomPlan = nivelPorAmbito === null ? undefined : geomCargadorRaiz;
  // Los resultados del plan: los de las unidades que dibuja el cargador (son las mismas, una fila por
  // unidad: lo que el escenario saca del ámbito ya no está en su geometría).
  const resPlan = useMemo(() => {
    if (nivelPorAmbito === null || !geomCargadorRaiz) return undefined;
    const delPlan = resultadosDelPlan(plan, pideAmbito ? { ref: ambito, datos: baseResQ.data } : null, porHijoRes.map((q) => q.data), () => SIN_MIEMBROS);
    if (!delPlan) return undefined;
    const dibujadas = new Set(geomCargadorRaiz.features.map((f) => f.properties.clave));
    const items = delPlan.items.filter((it) => dibujadas.has(it.clave));
    return items.length === delPlan.items.length ? delPlan : { ...delPlan, items };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [nivelPorAmbito, geomCargadorRaiz, plan, pideAmbito, ambito, baseResQ.data, porHijoKey]);
  const errorPlanGeom = (nivelPorAmbito === null ? null : cargadorRaiz.error) as Error | null;
  const errorPlanRes = (nivelPorAmbito === null ? null : (baseResQ.error ?? porHijoError)) as Error | null;

  // Los municipios VIRTUALES vivos (secciones «independizadas»), disueltos de sus piezas y
  // con la provincia de la que cuelgan (`padre`), como un municipio servido: es lo que leen
  // «provincias visibles» y la interacción para saber de quién es hijo.
  const muniVirtualesGeom = useMemo(() => {
    if (!nivelBajoProvincias) return SIN_FEATURES;
    const fs = padresVirtualesEfectivos(afectados.virtualesVivas, nivelBajoProvincias, movidosGeom, (v) => virtualCode(v.id), servidas);
    if (fs.length === 0) return SIN_FEATURES;
    return fs.map((f) => {
      const prov = hierarchy.parentOf(f.properties.clave, nivelBajoProvincias);
      return prov ? { ...f, properties: { ...f.properties, padre: prov } } : f;
    });
  }, [afectados, movidosGeom, hierarchy, servidas, nivelBajoProvincias]);
  // Las unidades de un nivel por padre de un padre (o ámbito) EFECTIVAS: las del servidor − salidas +
  // entradas y, en el de los municipios, los virtuales que cuelgan de él. Los que pierden o ganan
  // piezas llevan el contorno SERVIDO; sin él, el del servidor (no hay respaldo en cliente: re-disolver
  // un municipio de sus secciones no casa con sus vecinos). La MISMA lista si nada cambia. Las de un
  // nivel sin piezas debajo (las secciones) no cambian de contorno.
  const unidadesEfectivas = (features: GeoFeature[], nivelU: string, dentro: (m: Movido) => boolean): GeoFeature[] => {
    // Como las lee la escalera: sin la profundidad que declara el camino general (con ella, el menú y
    // el gesto las tomarían por las de un nivel servido; ver `comoUnidadesDeLaEscalera`).
    const hijos = unidadesDeLaEscalera(
      aplicarServidas(featuresHijosEfectivos(features, nivelU, dentro, movidosGeom), nivelU, servidas),
    );
    if (nivelU !== nivelBajoProvincias || muniVirtualesGeom.length === 0) return hijos;
    const extra = muniVirtualesGeom.filter((f) => {
      const m = { nivel: nivelU, codigo: f.properties.clave };
      return dentro({ hijo: m, origen: m, destino: m });
    });
    return extra.length > 0 ? [...hijos, ...extra] : hijos;
  };
  // Y sus filas: las del servidor compuestas igual, una por cada virtual pintada y el DELTA de las
  // piezas que cruzan de una a otra (un municipio publica su dato: se le resta lo que sale y se le
  // suma lo que entra, votos incluidos, porque los municipios no pasan por la baseline). Fuera del
  // electoral es autocompletado: lo gobierna el mismo interruptor que el delta de las provincias. Un
  // nivel sin nada debajo (las secciones), sin delta.
  const itemsEfectivos = (
    items: Fila[],
    features: GeoFeature[],
    nivelU: string,
    dentro: (m: Movido) => boolean,
  ): Fila[] => {
    let out = itemsHijosEfectivos(items, nivelU, dentro, movidos);
    const virtuales = features.filter((f) => esVirtual(f.properties.clave));
    if (virtuales.length > 0) {
      out = [...out, ...virtuales.map((f, k) => filaVirtual(f.properties.clave, f.properties.nombre, -100 - k))];
    }
    const debajo = hierarchy.childLevel(nivelU);
    if ((!esElectoral && !autocompletar) || !debajo) return out;
    const o = { nivelesHijos: [debajo], movidos, afectados };
    out = ajustarPadresObservados(out, { ...o, nivelPadre: nivelU, sinVotos: false });
    return conDatoDeVirtuales(out, { ...o, nivel: nivelU, soloIndicadores: false });
  };

  // Las unidades EFECTIVAS del ámbito: las del cargador (ya sin las que el escenario ha sacado de él y
  // con las que ha metido: Treviño aparece al entrar en Álava y no al entrar en Burgos; dentro de una
  // provincia virtual, solo las movidas) y, en el de los municipios, los virtuales que cuelgan de él.
  const porPadreGeomEf = useMemo(() => {
    const fc = geomPlan;
    if (!fc || nivelPorAmbito === null) return fc;
    if (nivelPorAmbito !== nivelBajoProvincias || muniVirtualesGeom.length === 0) return fc;
    const extra = muniVirtualesGeom.filter((f) => {
      const m = { nivel: nivelPorAmbito, codigo: f.properties.clave };
      return dentroDelAmbito({ hijo: m, origen: m, destino: m });
    });
    return extra.length > 0 ? { ...fc, features: [...fc.features, ...extra] } : fc;
  }, [geomPlan, nivelPorAmbito, dentroDelAmbito, muniVirtualesGeom, nivelBajoProvincias]);
  const porPadreItemsServidor = useMemo(
    () =>
      resPlan && porPadreGeomEf && nivelPorAmbito !== null
        ? itemsEfectivos(resPlan.items, porPadreGeomEf.features, nivelPorAmbito, dentroDelAmbito)
        : undefined,
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [resPlan, porPadreGeomEf, nivelPorAmbito, dentroDelAmbito, movidos, afectados, esElectoral, autocompletar, hierarchy],
  );

  // Las hijas de cada unidad DESPLEGADA del nivel de la vista cuando se piden POR PADRE en la rama de la
  // raíz (las provincias en sus municipios, los municipios en sus secciones; fase 3, C11: antes solo las
  // provincias), por el cargador genérico (abajo, `cargadorDespliegues`, fase 3, C9g) con la consulta del
  // drill a cada una (por el camino general y su clave, fase 3, C7), así que desplegar una unidad
  // ya visitada no vuelve a pedir nada. Sus resultados, aquí. Las de un nivel que la jerarquía enumera (comunidad →
  // provincias) ya están cargadas; las de un nivel servido las trae el cargador genérico. Una unidad
  // VIRTUAL no se pide: sus hijas son piezas movidas (`useMovidos`).
  const nivelHijasVista = hierarchy.childLevel(nivel);
  const hijasVistaPorPadre =
    !enDivisiones &&
    nivelHijasVista !== null &&
    enLaRamaDeLaRaiz(nivelHijasVista, hierarchy) &&
    esNivelPorPadre(nivelHijasVista, hierarchyBase);
  const expandPorPadre = hijasVistaPorPadre ? expandidasActivas : SIN_CODIGOS;
  const pedidoHijasVista = useMemo(() => nivelPedido(nivelHijasVista, hierarchy), [nivelHijasVista, hierarchy]);
  const unidadVistaRef = (codigo: string): AmbitoRef => ({ nivel, codigo });
  const expRes = useQueries({
    queries: expandPorPadre.map((c) => ({
      ...consultaResultadosDeAmbito(pedidoHijasVista, eleccionId, unidadVistaRef(c)),
      enabled: esElectoral && !esVirtual(c) && pedidoHijasVista !== null,
    })),
  });

  // Expansiones por debajo del nivel base. Las hijas de un nivel que la jerarquía enumera
  // (comunidad→provincias) no se piden (ya están cargadas); las de uno que se pide POR PADRE en la
  // rama de la raíz (provincia→municipios, municipio→secciones) comparten consulta y clave con el
  // drill y con las desplegadas de la vista, así que bajar a un sitio ya visitado no vuelve a pedir. El nivel de las
  // hijas lo dice la jerarquía (`childLevel` con el código: la rama), sin respaldo por nombre
  // (NIV-56), y una unidad virtual no se pide nunca (sus hijas son piezas movidas). Las de un nivel
  // servido las trae el cargador genérico.
  const profundaAmbito = (e: { nivel: string; codigo: string }) => ({
    nivel: e.nivel,
    codigo: codigoOficial(e.codigo),
  });
  const nivelHijoDe = (e: { nivel: string; codigo: string }) => hierarchy.childLevel(e.nivel, codigoOficial(e.codigo));
  const hijasPorPadre = (e: { nivel: string; codigo: string }) => {
    const hijas = nivelHijoDe(e);
    return (
      hijas !== null &&
      profundidadDeNivel(e.nivel) === null &&
      enLaRamaDeLaRaiz(hijas, hierarchy) &&
      esNivelPorPadre(hijas, hierarchyBase)
    );
  };
  const pideProfunda = (e: { nivel: string; codigo: string }) => hijasPorPadre(e) && !esVirtual(codigoOficial(e.codigo));
  // Las hijas de las dos (las de cada unidad desplegada de la vista y las de cada expansión profunda que
  // se piden por padre) las pide el CARGADOR GENÉRICO, como las de cualquier unidad desplegada (fase 3,
  // C9g; NIV-48): `/api/geom?ambito=<la unidad>&nivel=<su profundidad>`, la misma consulta y la misma
  // clave que entrar en ella. Lo que la rama de la raíz hace con ellas (sus unidades efectivas con las
  // virtuales, sus filas con el resultado) sigue aquí, sobre lo que sirve tal cual (`hijas.respuestas`).
  // Una unidad virtual no se pide: sus hijas son piezas movidas. Un nivel sin profundidad declarada, tampoco.
  const desplieguesRaiz = useMemo<DespliegueNivel[]>(() => {
    const out: DespliegueNivel[] = [];
    if (nivelHijasVista && pedidoHijasVista?.profundidad != null) {
      for (const c of expandPorPadre) {
        if (!esVirtual(c)) out.push({ padre: { nivel, codigo: c }, nivelHijos: nivelHijasVista, profundo: false });
      }
    }
    for (const e of profundas) {
      const nivelHijos = nivelHijoDe(e);
      if (nivelHijos && pideProfunda(e) && nivelPedido(nivelHijos, hierarchy)?.profundidad != null) {
        out.push({ padre: profundaAmbito(e), nivelHijos, profundo: true });
      }
    }
    return out.length > 0 ? out : SIN_DESPLIEGUES;
    // `nivelHijoDe`, `pideProfunda` y `profundaAmbito` solo leen lo que ya está en las deps.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [nivelHijasVista, pedidoHijasVista, expandPorPadre, nivel, profundas, hierarchy, hierarchyBase]);
  const cargadorDespliegues = useCargadorNivel({
    nivel: null,
    ambito: null,
    cartografia: CARTOGRAFIA_DE_LA_RAIZ,
    expandidas: SIN_CODIGOS,
    profundas: SIN_MIEMBROS,
    desplieguesDeFuera: desplieguesRaiz,
    padreDe: padreDeServida,
    contornoAmbito: null,
    escenario: escenarioGeom,
  });
  const hijasServidas = cargadorDespliegues.hijas.respuestas;
  const profRes = useQueries({
    queries: profundas.map((e) => ({
      ...consultaResultadosDeAmbito(nivelPedido(nivelHijoDe(e), hierarchy), eleccionId, profundaAmbito(e)),
      enabled: esElectoral && pideProfunda(e),
    })),
  });

  // La capa del ENCUADRE (navegación por zoom, fase 3, C8 y C11): el nivel de las hijas o de las nietas de
  // la vista que pasa del tope de una petición (`nivelPorBbox`: en España por provincias, las secciones;
  // en la de municipios, también) no se despliega por padres: sus unidades de la pantalla se piden por el
  // bbox que fija `MapCanvas` en la banda que toca (`viewportBbox`), por el camino general
  // (`/api/geom?ambito=<la raíz o el ámbito>&nivel=<su profundidad>&bbox=`), con sus resultados por
  // entidad con el mismo bbox, cacheados por bbox redondeado: paneos pequeños reusan la caché.
  const nivelNietasVista = nivelHijasVista ? hierarchy.childLevel(nivelHijasVista) : null;
  // Con la vista misma por el encuadre (un nivel que no cabe ni por padres), el encuadre es el suyo.
  const nivelEncuadre = baseFrontera && !cargador.porEncuadre
    ? nivelPorBbox(nivelHijasVista, nivelNietasVista, (n) => hierarchy.level(n)?.nUnidades)
    : null;
  const bboxEncuadre = nivelEncuadre !== null ? viewportBbox : null;
  const pedidoEncuadre = useMemo(() => nivelPedido(nivelEncuadre, hierarchy), [nivelEncuadre, hierarchy]);
  // Por su profundidad: la clave de un nivel servido o la que declara la jerarquía de uno con nombre.
  const profundidadEncuadre =
    nivelEncuadre === null ? null : (profundidadDeNivel(nivelEncuadre) ?? pedidoEncuadre?.profundidad ?? null);
  // Bajo qué unidad: en las divisiones de un país, el ámbito de la vista en su cartografía; en la rama de
  // la raíz, la raíz (el bbox es lo que recorta).
  const refEncuadre = enDivisiones ? ambito : raizRef;
  const cartografiaEncuadre = enDivisiones ? cartografia : CARTOGRAFIA_DE_LA_RAIZ;
  const conCapaEncuadre = bboxEncuadre !== null && profundidadEncuadre !== null && refEncuadre != null;
  const encuadreGeom = useQuery({
    ...consultaGeomEnBbox(profundidadEncuadre ?? 0, refEncuadre ?? { nivel: "", codigo: "" }, cartografiaEncuadre, bboxEncuadre),
    enabled: conCapaEncuadre,
  });
  // Las divisiones de otro país no tienen resultados propios (identidad y geometría).
  const encuadreRes = useQuery({
    ...consultaResultadosEnBbox(pedidoEncuadre, eleccionId, bboxEncuadre),
    enabled: conCapaEncuadre && esElectoral && !enDivisiones,
  });

  // ── El nivel de la cartografía de un dominio, por el CARGADOR GENÉRICO (fase 3, C13) ────────────
  // Como cualquier otro nivel: `/api/geom?ambito=<el país>&nivel=<el suyo en la cartografía>
  // &cartografia=<la de la coordenada>` (las circunscripciones de ESA elección y su tier, que el
  // servidor delega en el lector del dominio). Cada unidad llega con su código (el de la elección, el
  // mismo que el de su fila de resultados: geometría y dato casan como en cualquier otro nivel) y con su
  // padre servido: la que la contiene, de cualquier tier (el Land de un Wahlkreis), o ninguno. Las que
  // contienen a otras del mismo tier no son unidades de la vista: no llegan (ELL-61). El escenario del
  // núcleo no las recorta (no son de su árbol: sus reasignaciones no las mueven), como antes.
  const cartoDominio = useMemo<Cartografia>(() => ({ fuente: idCartografiaDominio, asOf: null }), [idCartografiaDominio]);
  const ambitoDominio = useMemo<AmbitoRef | null>(
    () => (enCartografiaDominio ? (ambito ?? drillPath[drillPath.length - 1] ?? null) : null),
    [enCartografiaDominio, ambito, drillPath],
  );
  const escenarioDominio = useMemo(
    () => ({
      ...escenario,
      afectados: SIN_AFECTADOS,
      virtuales: SIN_VIRTUALES_DOMINIO,
      movidos: SIN_MOVIDOS,
      servidas: SIN_SERVIDAS_DOMINIO,
    }),
    // Solo lee del escenario la jerarquía y la espera.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [escenario.hierarchy, escenario.hierarchyBase, escenario.esperando],
  );
  // El contorno del país: la frontera superior de una vista sin circunscripciones que contengan a otras.
  const contornoPaisDominio = useMemo<GeoFeatureCollection | null>(() => {
    if (!ambitoDominio) return null;
    const c = codigoOficial(ambitoDominio.codigo).trim();
    return filtrarColeccion(paisGeomEf, (f) => codigoOficial(f.properties.clave).trim() === c);
  }, [ambitoDominio, paisGeomEf]);
  const cargadorDominio = useCargadorNivel({
    nivel: enCartografiaDominio && !vistaPendiente && idCartografiaDominio !== null ? nivel : null,
    ambito: ambitoDominio,
    cartografia: cartoDominio,
    expandidas: SIN_CODIGOS,
    profundas: SIN_MIEMBROS,
    desplieguesDeFuera: SIN_DESPLIEGUES,
    padreDe: padreDeServida,
    contornoAmbito: contornoPaisDominio,
    escenario: escenarioDominio,
    // El país lo nombra la jerarquía.
    nombrarAmbito: false,
  });
  // Sus celdas: los resultados de su vuelta y su tier (los del módulo electoral).
  const circRes = useQuery({
    ...consultaResultadosCircunscripciones(eleccionId, vuelta, tier),
    enabled: enCartografiaDominio && esElectoral,
  });
  const circItems = useMemo<Fila[]>(() => {
    if (!enCartografiaDominio) return SIN_ITEMS_CIRC;
    return circRes.data?.items ?? cargadorDominio.items;
  }, [enCartografiaDominio, circRes.data, cargadorDominio.items]);
  // La frontera superior: las unidades que contienen a las de la vista (los Länder sobre los
  // Wahlkreise, los plurinominali sobre los uninominali), el nivel de las contenedoras de la
  // cartografía, pedido solo si alguna unidad dice tener padre; sin ninguna, el contorno del país.
  const nivelContenedoras = enCartografiaDominio ? (hierarchy.level(nivel)?.cartografia?.contenedoras ?? null) : null;
  const conContenedoras = useMemo(
    () => (cargadorDominio.geom?.features ?? []).some((f) => typeof f.properties.padre === "string" && f.properties.padre !== ""),
    [cargadorDominio.geom],
  );
  const contenedorasQ = useQuery({
    ...consultaGeomNivel(nivelContenedoras ?? "", ambitoDominio ?? SIN_AMBITO_DOMINIO, cartoDominio),
    enabled:
      fronterasSuperiores && conContenedoras && nivelContenedoras !== null && ambitoDominio !== null && idCartografiaDominio !== null,
  });
  const padresDominio = conContenedoras ? (contenedorasQ.data ?? null) : cargadorDominio.padres;

  // Los partidos de la elección: los de sus circunscripciones (una de fuera) o los de la base electoral.
  const partidos: Partido[] = useMemo(
    () => (enCartografiaDominio ? partidosDeResultados(circRes.data?.items) : baseElectoral.partidos),
    [enCartografiaDominio, circRes.data, baseElectoral.partidos],
  );

  // Las filas REALES de la base, con una por cada unidad VIRTUAL viva de su nivel (identidad y
  // nombre, sin dato: ningún servidor lo publica; es lo que deja que el escenario la resuelva como una
  // más —una provincia virtual: su circunscripción de 0 escaños la inyecta la baseline—, que la vista,
  // sus padres, la frontera y el selector del Editor la vean y que su dato se componga de sus piezas).
  // Mirando una elección, las del resolvedor del módulo electoral (el resultado oficial de cada una);
  // fuera, las de identidad de `/api/ubicaciones`: reasignar no cambia la identidad de las reales.
  const filasBaseReales = useMemo<readonly Fila[]>(
    () =>
      baseElectoral.pedida
        ? baseElectoral.reales
        : conFilasVirtuales(filasBaseUbicaciones, afectados.virtualesVivas, nivelBase),
    [baseElectoral.pedida, baseElectoral.reales, filasBaseUbicaciones, afectados, nivelBase],
  );
  // Las mismas bajo el escenario activo: las resueltas por el módulo electoral (ediciones, trasvases,
  // swing y reparto; en «Real», el re-reparto de las que cambian). Fuera de una elección no hay
  // escenario que resolver sobre ellas: las mismas.
  const filasBaseEscenario = baseElectoral.pedida ? baseElectoral.filas : filasBaseReales;

  // EL DATO AL NIVEL DE LA BASE (`nivelPiezas` de las celdas): solo donde la vista compone algo de
  // las filas de la base con su dato, que es autocompletar de abajo arriba (lo gobierna el mismo
  // interruptor; apagado, no se pide y lo compuesto queda sin indicador: «solo datos observados»):
  //  · su propia vista (el delta de las que ganan o pierden piezas, las virtuales y las comunidades
  //    agrupadas entre ellas);
  //  · la vista de los padres de la base con alguno que el escenario cambia (`comunidadesRecompuestas`:
  //    el valor del servidor es el de la pertenencia de la BD, y se recomponen de sus hijas) o con
  //    alguno desplegado en ellas, que enseñan el suyo;
  //  · el mundo con algún país que se compone de ellas (un país virtual de comunidades, o la raíz
  //    cuando alguna sale hacia otro país).
  // Ya no la nación ni los padres que el escenario no toca (fase 3, C6b; NIV-60, ELL-90): su dato lo
  // sirve el servidor por la entidad de cada uno, autocompletado con la regla de la BD (S7).
  const enComunidadesConProvincias =
    nivel === nivelComunidades && (comunidadesRecompuestas || expandidasActivas.length > 0 || profundas.length > 0);
  const nivelDatoBase =
    autocompletar && (enComunidadesConProvincias || enProvincias || mundoConProvincias) ? nivelBase : null;
  // En la vista Subregiones con alguna reasignada, el agregado de las afectadas se
  // recompone desde sus países —el valor del servidor ya no vale: su rollup usa la
  // pertenencia de la BD—, y para eso hace falta el dato a NIVEL PAÍS. Es la misma vía
  // `nivelOtro` que usa el desglose y el mismo interruptor `autocompletar` que la capa
  // de la base: recomponer desde abajo es autocompletar.
  const recomponeSubregiones = autocompletar && nivel === "subregion" && subregionAfectada;
  // LAS CELDAS de la vista (`territorio/useCeldas.ts`): las medidas que se miran y los
  // enriquecedores del dato activo que las ponen en las filas.
  const { enriquecerPiezas, enriquecerOtro, enriquecer, metrica, periodoActivo, medidas } = useCeldas({
    fuente: fuenteFronteras,
    nivelPiezas: nivelDatoBase,
    nivelOtro: recomponeSubregiones ? "pais" : null,
  });
  // Fase 3 del reparto: el proxy con que se APROXIMA el dato (el PIB del FMI) de lo que
  // sale de la raíz hacia otro país. Sin piezas que salgan, `null` y ninguna petición.
  const proxyReasig = useProxyReasignacion({
    clave: metrica?.kind === "indicador" ? claveEfectiva(metrica.codigo, metrica.dimensiones) : null,
    periodo: periodoActivo, piezas: salidasDeLaRaiz, origen: raizGrafo?.codigo ?? null,
    origenPais: raizGrafo?.codigoPais ?? null, nivelOrigen: raizGrafo?.nivel ?? null,
    activo: autocompletar && mundoConProvincias && !esElectoral,
    nombres: unidadesRaiz.unidades, nivelNombres: nivelComunidades,
  });
  const filasBaseFuente = useMemo(
    () => enriquecerPiezas(filasBaseEscenario),
    [filasBaseEscenario, enriquecerPiezas],
  );
  // Los niveles de debajo de la base, de arriba abajo (los municipios y las secciones): las piezas
  // que el escenario mueve de una unidad de la base a otra.
  const nivelesBajoLaBase = useMemo(() => {
    const out: string[] = [];
    for (let n = nivelBase ? hierarchy.childLevel(nivelBase) : null; n && !out.includes(n); n = hierarchy.childLevel(n)) {
      out.push(n);
    }
    return out;
  }, [nivelBase, hierarchy]);
  // Delta del dato OBSERVADO de las unidades de la base con piezas movidas:
  // `valor − Σ salidas + Σ entradas` (ver `ajustarPorReasignacion`). Es autocompletado
  // —recompone desde abajo—, así que lo gobierna el mismo interruptor; con él apagado la
  // unidad queda como la publica la fuente y el Inspector lo explica. Los VOTOS no
  // entran aquí en el electoral: ya los ajustó la base de la simulación (`useBaseSimulacion`), y
  // sumarlos otra vez los contaría dos veces. Alimenta sus padres, la raíz, la frontera y la
  // vista de la base. Sin movidos, la MISMA lista.
  //
  // Una unidad VIRTUAL no tiene valor publicado que ajustar: su dato es el agregado de
  // lo que le entra (`conDatoDeVirtuales`; en el electoral, si cuelga de la raíz, solo los
  // indicadores: los votos ya son los de su circunscripción). Una virtual FUERA de la raíz
  // (llevada a un país virtual) no es circunscripción —`circunscripcionesVirtuales` no la
  // inyecta— y la baseline ya le ha quitado sus votos al origen: se agregan también los
  // votos y la participación de sus piezas, o no los contaría nadie (ni ella, ni su país).
  const filasBaseAjustadas = useMemo<readonly Fila[]>(() => {
    if (!autocompletar || !nivelBase) return filasBaseFuente;
    const o = { nivelesHijos: nivelesBajoLaBase, movidos, afectados };
    const ajustadas = ajustarPadresObservados(filasBaseFuente as Fila[], { ...o, nivelPadre: nivelBase, sinVotos: esElectoral });
    const virtuales = filasBaseFuente.filter((it) => esVirtual(codigoOficial(it.clave))).map((it) => it.clave);
    const circunscripciones = esElectoral && virtuales.length > 0 ? bajoLaRaiz(virtuales, nivelBase, hierarchy) : null;
    return conDatoDeVirtuales(ajustadas, {
      ...o,
      nivel: nivelBase,
      soloIndicadores: circunscripciones ? (codigo) => circunscripciones.has(codigo) : esElectoral,
    });
  }, [autocompletar, nivelBase, filasBaseFuente, nivelesBajoLaBase, movidos, afectados, esElectoral, hierarchy]);
  // Las de la base que cuentan para la RAÍZ (la suma nacional, España en el mundo): las que siguen
  // colgando de ella. León llevado a un país virtual ya no es España. La MISMA lista si no sale
  // ninguna.
  const filasBaseRaiz = useMemo<readonly Fila[]>(() => {
    if (afectados.movimientos.length === 0 || nivelBase === null) return filasBaseAjustadas;
    const bajo = bajoLaRaiz(filasBaseAjustadas.map((it) => it.clave), nivelBase, hierarchy);
    return bajo.size === filasBaseAjustadas.length ? filasBaseAjustadas : filasBaseAjustadas.filter((it) => bajo.has(it.clave));
  }, [filasBaseAjustadas, afectados, hierarchy, nivelBase]);
  // Las que pinta la vista de la base (y el modo libre): sin ajuste, las del escenario como siempre
  // (sin enriquecer: cada visor lo hace); con él, las ajustadas.
  const filasBaseVista = filasBaseAjustadas === filasBaseFuente ? filasBaseEscenario : filasBaseAjustadas;

  // Provincias de la comunidad en la que se ha entrado (drill comunidad→provincia): sus hijas en la
  // jerarquía EFECTIVA (fase 3, C5b: ya no hay lista propia, `Comunidad.provincias`). null = toda
  // España. Acota geom e items a ese subconjunto. Con la jerarquía ya cargada (hay nivel de las
  // comunidades), una comunidad sin hijas es una que no existe (el escenario la ha vaciado, o el
  // ámbito es viejo): un conjunto vacío pinta nada y termina de cargar.
  const provinciasDeCCAA = useMemo<Set<string> | null>(() => {
    if (nivel !== nivelBajoComunidades || !nivelComunidades || ambito?.nivel !== nivelComunidades) return null;
    return new Set(hierarchy.childrenOf(codigoOficial(ambito.codigo).trim(), nivelComunidades));
  }, [nivel, ambito, hierarchy, nivelComunidades, nivelBajoComunidades]);

  // Agregados de CCAA (modo suma; preservan la Σ de escaños). Se necesitan en la vista por
  // comunidades, al colapsar CCAA en la frontera y —desde el mapa mundial— al desplegar España
  // en sus comunidades: son las MISMAS fichas, con su dato, y sin ellas el despliegue se
  // quedaba en nada (el estado decía «desplegada» y el mapa seguía enseñando el país).
  //
  // Es el ADAPTADOR ELECTORAL de las comunidades (fase 3, C5a; desde C5b en el módulo electoral,
  // `agregarEnSusPadres`): el resultado por comunidades (votos, escaños, participación) sigue
  // componiéndose de sus provincias, la base electoral hasta C6b, por la jerarquía EFECTIVA (el padre
  // de cada provincia, sin lista propia de comunidades), y cada agregado lleva la clave de su
  // comunidad (`id:N`, la de las aristas y la de su feature), no un código sintético, su nombre (el
  // de su feature o el de `/api/ubicaciones`) y el código para mostrar de su feature (el INE). Su
  // DATO no sale de aquí: lo sirve el servidor por la entidad de cada una, autocompletado (S7), y el
  // visor lo pega encima (`useCeldas`); solo las comunidades que cambia el escenario se recomponen de
  // sus provincias, como antes, porque el valor del servidor es el de la pertenencia de la BD
  // (`usaAgregadoProv`).
  const conAgregadosComunidades =
    nivel === nivelComunidades || colapsadasActivas.length > 0 || despliegaComunidades;
  const nombreDeRaiz = unidadesRaiz.nombreDe;
  const ccaaAgg = useMemo<Map<string, Fila>>(() => {
    if (!conAgregadosComunidades || !nivelComunidades) return new Map();
    const features = ccaaGeomEf?.features ?? SIN_FEATURES;
    const nombreDeFeature = new Map(features.map((f) => [f.properties.clave, f.properties.nombre] as const));
    const aggs = agregarEnSusPadres(filasBaseAjustadas, hierarchy, {
      nivelPadre: nivelComunidades,
      nombreDe: (codigo) => nombreDeFeature.get(codigo) ?? nombreDeRaiz(codigo),
    });
    features.forEach((f, i) => {
      const agg = aggs.get(f.properties.clave);
      const { codigoMostrar } = filaDeFeature(f, i);
      if (agg && codigoMostrar) aggs.set(f.properties.clave, { ...agg, codigoMostrar });
    });
    return aggs;
  }, [conAgregadosComunidades, nivelComunidades, filasBaseAjustadas, hierarchy, nombreDeRaiz, ccaaGeomEf]);
  // Las filas de las comunidades: su agregado y, una que la cartografía sirva sin provincias, su fila
  // de identidad, como cualquier unidad servida; el dato lo ponen las celdas por la entidad de cada una.
  const ccaaFilas = useMemo<Fila[]>(() => {
    if (!conAgregadosComunidades) return SIN_ITEMS_CIRC;
    const out = [...ccaaAgg.values()];
    (ccaaGeomEf?.features ?? []).forEach((f, i) => {
      if (!ccaaAgg.has(f.properties.clave)) out.push(filaDeFeature(f, -1000 - i));
    });
    return out;
  }, [conAgregadosComunidades, ccaaAgg, ccaaGeomEf]);

  // LAS FILAS POR NIVEL que la vista conoce además de las suyas (`filasNivel`, fase 3, C6b): las de
  // la base de composición (bajo el escenario; las reales aparte, con las virtuales vivas) y, donde se
  // componen, las de sus padres. Sustituyen a `provItems`/`provItemsEf`/`scenProvItems`/
  // `scenProvAjustado`: quien las lee pide el nivel que le interesa, y una vista que no las tiene da
  // ninguna (el núcleo no da por hecho que haya provincias cargadas).
  const filasPorNivelVista = useMemo(() => {
    const entradas: EntradaFilasNivel[] = [];
    if (nivelBase) entradas.push({ nivel: nivelBase, filas: filasBaseVista, reales: filasBaseReales });
    if (nivelComunidades) entradas.push({ nivel: nivelComunidades, filas: ccaaFilas });
    return filasPorNivel(entradas);
  }, [nivelBase, filasBaseVista, filasBaseReales, nivelComunidades, ccaaFilas]);

  // ── Frontera de detalle (niveles mixtos) ─────────────────────────────────────
  const hayFrontera = expandidasActivas.length > 0 || colapsadasActivas.length > 0;

  // Las filas de la vista por un nivel por padre (los municipios, las secciones): las del servidor bajo el
  // escenario activo (la operación aplica solo swing/edits: no tienen reparto de escaños) o, sin
  // resultados (fuera del electoral), su identidad.
  const porPadreItemsVista = useMemo<Fila[]>(
    () =>
      nivelPorAmbito === null
        ? SIN_ITEMS_CIRC
        : porPadreItemsServidor
          ? filasSimuladas(operacion, porPadreItemsServidor, partidos)
          : itemsDesdeGeom(porPadreGeomEf?.features),
    [nivelPorAmbito, porPadreItemsServidor, porPadreGeomEf, operacion, partidos],
  );
  // La vista ENTERA de un nivel cuyas hijas se piden por padre, base de su frontera de detalle y de la capa
  // del encuadre (fase 3, C11): las provincias (las de la comunidad en la que se ha entrado, si se ha
  // entrado en una) o las unidades de un nivel por padre (los municipios). `null` en las demás vistas o
  // mientras llega.
  const baseVistaPorPadre = useMemo<FronteraOutput<Fila> | null>(() => {
    if (!hijasVistaPorPadre) return null;
    if (enProvincias) {
      if (!provGeomEf) return null;
      if (!provinciasDeCCAA) return { features: provGeomEf.features, items: filasBaseAjustadas as Fila[] };
      return {
        features: provGeomEf.features.filter((f) => provinciasDeCCAA.has(f.properties.clave)),
        items: (filasBaseAjustadas as Fila[]).filter((it) => provinciasDeCCAA.has(it.clave)),
      };
    }
    if (nivelPorAmbito !== null && porPadreGeomEf) return { features: porPadreGeomEf.features, items: porPadreItemsVista };
    return null;
  }, [hijasVistaPorPadre, enProvincias, provGeomEf, provinciasDeCCAA, filasBaseAjustadas, nivelPorAmbito, porPadreGeomEf, porPadreItemsVista]);

  // Las hijas cargadas de cada unidad desplegada. Una cuyos geom+items aún no están listos se considera
  // "no desplegada" todavía (sigue como polígono), para no dejar un hueco mientras carga.
  const expReadyKey = expRes.map((q) => q.dataUpdatedAt).join(",");
  const fronteraSinProfundas = useMemo(() => {
    if (!baseFrontera || !hayFrontera) return null;
    // Si hay colapso a CCAA pero su geometría/agregado aún no están cargados, NO compongas:
    // devolver null mantiene las provincias (coloreadas) en vez de un mapa en blanco
    // mientras carga (evita el "sin color hasta mover" al aterrizar en banda CCAA).
    if (colapsadasActivas.length > 0 && (!ccaaGeomAgrupadas || ccaaAgg.size === 0)) return null;

    // Composición común a los niveles base, parametrizada por la jerarquía.
    const childFeaturesByParent = new Map<string, GeoFeature[]>();
    const childItemsByParent = new Map<string, Fila[]>();
    const expandidasListas: string[] = [];

    if (hijasVistaPorPadre) {
      // base = las unidades de la vista (las provincias, los municipios); hijas = las del nivel de debajo,
      // pedidas por cada unidad desplegada. Solo cuentan las de la base: la frontera se recuerda por nivel
      // y una desplegada fuera del ámbito no tiene que aparecer en éste.
      const base = baseVistaPorPadre;
      if (!base || !nivelHijasVista) return null;
      const enLaBase = new Set(base.features.map((f) => f.properties.clave));
      expandPorPadre.forEach((c, i) => {
        if (!enLaBase.has(c)) return;
        // Una unidad VIRTUAL no se pide: sus hijas son todas piezas movidas.
        const virtual = esVirtual(c);
        const fc = virtual ? COLECCION_VACIA : hijasServidas.get(c);
        const res = virtual ? (esElectoral ? RESPUESTA_VACIA : undefined) : expRes[i]?.data;
        if (!fc || (esElectoral && !res)) return; // aún cargando → se queda como estaba
        // Las hijas EFECTIVAS de la unidad: sin las que salieron, con las que entraron (pedidas en su
        // origen por `useMovidos`) y con sus virtuales.
        const dentro = destinoDentroDe(unidadVistaRef(c), hierarchy);
        const features = unidadesEfectivas(fc.features, nivelHijasVista, dentro);
        // Sin ninguna (las piezas de una virtual aún cargan) se queda como estaba.
        if (features.length === 0) return;
        childFeaturesByParent.set(c, features);
        // Las hijas reflejan la fuente activa (real o simulación): swing+trasvases+edits.
        // Fuera del dominio electoral no hay resultados que resolver: basta su identidad,
        // que el dato activo enriquece después (si no, desplegar una unidad mirando un
        // indicador dejaría de funcionar).
        childItemsByParent.set(
          c,
          res
            ? filasSimuladas(operacion, itemsEfectivos(res.items, features, nivelHijasVista, dentro), partidos)
            : itemsDesdeGeom(features),
        );
        expandidasListas.push(c);
      });
      // Las comunidades AGRUPADAS entre provincias: con su código de agregado (`aggCode`), feature y
      // fila, para que la frontera, el gesto y el menú las reconozcan como padre colapsado.
      const parentFeatures = new Map<string, GeoFeature>(
        (ccaaGeomAgrupadas?.features ?? []).map((f) => [f.properties.clave, f]),
      );
      const parentItems = new Map<string, Fila>();
      if (nivelComunidades) {
        for (const [c, it] of ccaaAgg) {
          const codigo = aggCode(nivelComunidades, c);
          parentItems.set(codigo, { ...it, clave: codigo });
        }
      }
      return componerFrontera({
        hierarchy,
        baseNivel: nivel,
        baseFeatures: base.features,
        baseItems: base.items,
        childFeaturesByParent,
        childItemsByParent,
        parentFeatures,
        parentItems,
        expandidas: expandidasListas,
        colapsadas: colapsadasActivas,
      });
    }

    // Las demás vistas con frontera tienen su composición aparte (las divisiones, en el cargador; los
    // países, la del mapa mundial), salvo la de las comunidades.
    if (nivel !== nivelComunidades || !provGeomEf) return null;
    // base = ccaa; hijos = provincias (su geometría la pide el cargador en cuanto hay una comunidad
    // desplegada, `provinciasNecesarias`; sus filas, las de la base). La CCAA no tiene padre que
    // colapsar, así que solo opera la expansión.
    if (!ccaaGeomEf || !nivelComunidades) return null;
    const provByCode = new Map<string, GeoFeature>(
      provGeomEf.features.map((f) => [f.properties.clave, f]),
    );
    const provItemByCode = new Map<string, Fila>(
      filasBaseAjustadas.map((it) => [it.clave, it]),
    );
    for (const ccaa of expandidasActivas) {
      const hijos = hierarchy.childrenOf(ccaa, nivelComunidades);
      if (hijos.length === 0) continue;
      childFeaturesByParent.set(
        ccaa,
        hijos.map((c) => provByCode.get(c)).filter((f): f is GeoFeature => !!f),
      );
      childItemsByParent.set(
        ccaa,
        hijos.map((c) => provItemByCode.get(c)).filter((it): it is Fila => !!it),
      );
      expandidasListas.push(ccaa);
    }
    return componerFrontera({
      hierarchy,
      baseNivel: nivelComunidades,
      baseFeatures: ccaaGeomEf.features,
      baseItems: ccaaFilas,
      childFeaturesByParent,
      childItemsByParent,
      parentFeatures: new Map(),
      parentItems: new Map(),
      expandidas: expandidasListas,
      colapsadas: [],
    });
    // expReadyKey captura el avance de las queries dinámicas (array nuevo cada render).
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    baseFrontera, nivel, hayFrontera, provGeomEf, filasBaseAjustadas, ccaaGeomEf, ccaaGeomAgrupadas, ccaaAgg, ccaaFilas,
    nivelComunidades, hierarchy, expandidasActivas, colapsadasActivas, expReadyKey, hijasServidas, hijasVistaPorPadre, baseVistaPorPadre,
    nivelHijasVista, expandPorPadre,
    operacion, esElectoral, partidos, movidos, muniVirtualesGeom, afectados, autocompletar, servidas,
  ]);

  // Expansiones profundas: una pieza cuyos datos aún cargan se omite (el hijo sigue
  // pintado como estaba) en vez de dejar un hueco.
  const profReadyKey = profRes.map((q) => q.dataUpdatedAt).join(",");
  const aplicarProfundas = (base: FronteraOutput<Fila> | null): FronteraOutput<Fila> | null => {
    if (!base || profundas.length === 0) return base;
    const provByCode = new Map((provGeomEf?.features ?? []).map((f) => [f.properties.clave, f]));
    const provItemByCode = new Map(filasBaseAjustadas.map((it) => [it.clave, it]));
    const expansiones: ExpansionProfunda<Fila>[] = [];
    profundas.forEach((e, i) => {
      // Una unidad de un nivel servido desplegada desde una hija ya pintada: sus hijas las trae
      // el cargador genérico, con la misma clave de caché que al entrar en ella.
      if (profundidadDeNivel(e.nivel) !== null) {
        const features = cargador.hijas.childFeaturesByParent.get(e.codigo);
        if (!features) return;
        expansiones.push({
          ...e,
          features,
          items: cargador.hijas.childItemsByParent.get(e.codigo) ?? [],
        });
        return;
      }
      if (e.nivel === nivelComunidades) {
        const hijos = hierarchy.childrenOf(codigoOficial(e.codigo), nivelComunidades);
        const features = hijos.map((c) => provByCode.get(c)).filter((f): f is GeoFeature => !!f);
        if (features.length === 0) return;
        const items = hijos.map((c) => provItemByCode.get(c)).filter((it): it is Fila => !!it);
        expansiones.push({ ...e, features, items });
        return;
      }
      // Una unidad VIRTUAL (provincia de municipios, municipio de secciones) no se pide:
      // sus hijas son todas piezas movidas.
      const virtual = esVirtual(codigoOficial(e.codigo));
      const nivelHijos = nivelHijoDe(e);
      if (!nivelHijos || !hijasPorPadre(e)) return;
      const fc = virtual ? COLECCION_VACIA : hijasServidas.get(codigoOficial(e.codigo));
      const res = virtual ? (esElectoral ? RESPUESTA_VACIA : undefined) : profRes[i]?.data;
      if (!fc || (esElectoral && !res)) return;
      // Las hijas EFECTIVAS del padre desplegado, como en la frontera de nivel base
      // provincia: municipios de una provincia (con sus virtuales y el delta de sus
      // secciones) o secciones de un municipio.
      const dentro = destinoDentroDe({ nivel: e.nivel, codigo: codigoOficial(e.codigo) }, hierarchy);
      const features = unidadesEfectivas(fc.features, nivelHijos, dentro);
      if (features.length === 0) return;
      const resItems = res ? itemsEfectivos(res.items, features, nivelHijos, dentro) : undefined;
      expansiones.push({
        ...e,
        features,
        items: resItems
          ? filasSimuladas(operacion, resItems, partidos)
          : itemsDesdeGeom(features),
      });
    });
    return expansiones.length > 0 ? expandirDescendientes(base, expansiones, hierarchy) : base;
  };
  const frontera = useMemo(
    () => aplicarProfundas(fronteraSinProfundas),
    // profReadyKey captura el avance de las queries dinámicas (array nuevo cada render).
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [fronteraSinProfundas, profundas, profReadyKey, hijasServidas, provGeomEf, filasBaseAjustadas, hierarchy, operacion, esElectoral, partidos, cargador.hijas, movidos, muniVirtualesGeom, afectados, autocompletar, servidas, nivelComunidades],
  );

  // ── La capa del ENCUADRE (zoom LOD): sobre lo compuesto, las unidades de la pantalla del nivel que va por
  // bbox (`nivelEncuadre`) sustituyen a su padre. Segunda capa porque `componerFrontera` solo compone un
  // nivel base y sus hijos. Lo compuesto: la frontera (las hijas desplegadas, cuando la capa es la de las
  // nietas: las secciones de España por provincias) o, si la capa es la de las hijas (las secciones de la
  // vista de municipios), la vista entera; en las divisiones de un país, lo que pinta el cargador.
  const encuadreKey = `${encuadreGeom.dataUpdatedAt}|${encuadreRes.dataUpdatedAt}`;
  const compuestaEncuadre = useMemo<FronteraOutput<Fila> | null>(() => {
    if (nivelEncuadre === null) return null;
    if (cargador.activo) return cargador.geom ? { features: cargador.geom.features, items: cargador.items } : null;
    return nivelEncuadre === nivelHijasVista ? (frontera ?? baseVistaPorPadre) : frontera;
  }, [nivelEncuadre, cargador.activo, cargador.geom, cargador.items, nivelHijasVista, frontera, baseVistaPorPadre]);
  const capaEncuadre = useMemo(() => {
    // Como las lee la escalera (sin la profundidad que declara el camino general: con ella, el menú las
    // tomaría por las de un nivel servido); las de un nivel servido, tal cual.
    const encuadreColeccion = enDivisiones ? encuadreGeom.data : comoUnidadesDeLaEscalera(encuadreGeom.data);
    if (!compuestaEncuadre || !bboxEncuadre || !encuadreColeccion || !nivelEncuadre) return null;
    if (esElectoral && !enDivisiones && !encuadreRes.data) return null;
    if (encuadreColeccion.features.length === 0) return null;
    // Una unidad movida (y aplicada) se agrupa bajo su padre EFECTIVO: la pieza reescrita de
    // `useMovidos` lleva ya su `padre` (el destino, por su clave). Cada unidad dice su padre por su
    // clave (`padre`, que pone el servidor; fase 3, C7), la misma con que lo nombra la frontera. Solo
    // se reescribe si ese padre tiene YA otra unidad (no movida) en el recorte: `inyectarDelEncuadre`
    // sustituye el padre ENTERO por las unidades que tenga aquí, y con la movida como única acabaría
    // dibujando un padre con una sola unidad (y sin su item). Si no tiene ninguna, se queda bajo su padre
    // de origen —donde la trae el servidor— hasta que el zoom cargue las del destino; sus cifras son las
    // mismas, solo cambia a qué padre se agrupa en el dibujo. Tampoco se añaden las de fuera del
    // recorte: sustituirían su padre por una sola unidad.
    const encuadreMovidas = new Set(
      movidosGeom.movimientos.filter((m) => m.hijo.nivel === nivelEncuadre).map((m) => m.hijo.codigo),
    );
    const padresConUnidadPropia = new Set<string>();
    if (encuadreMovidas.size > 0) {
      for (const f of encuadreColeccion.features) {
        if (encuadreMovidas.has(codigoOficial(f.properties.clave).trim())) continue;
        const padre = padreDeServida(f);
        if (padre) padresConUnidadPropia.add(padre);
      }
    }
    const encuadreFeatures =
      encuadreMovidas.size > 0
        ? encuadreColeccion.features.map((f) => {
            if (!encuadreMovidas.has(codigoOficial(f.properties.clave).trim())) return f;
            const movida = movidosGeom.features.get(f.properties.clave);
            const destino = movida ? padreDeServida(movida) : null;
            if (!movida || !destino || !padresConUnidadPropia.has(destino)) return f;
            return enDivisiones ? movida : featureDeLaEscalera(movida);
          })
        : encuadreColeccion.features;
    // Agrupa las features por su padre (las claves son las unidades que se sustituyen en
    // `inyectarDelEncuadre`); los items van como un único bloque. Cada una lleva su nivel (`nivel_hijo`,
    // como las hijas que pinta la composición: el menú, el gesto y el mapa la reconocen por él) y su
    // cadena de antepasados (`ancestros`: su padre y los que éste lleva, hasta la unidad de la vista): con
    // ella el menú sabe de quién cuelga su padre («Independizar») y el mapa, qué unidad de la vista está
    // mirando, sin cortar su código (fase 3, C7 y C11).
    const nivelPadreEncuadre = hierarchy.parentLevel(nivelEncuadre);
    const pintada = new Map(compuestaEncuadre.features.map((f) => [f.properties.clave, f] as const));
    const featuresByPadre = new Map<string, GeoFeature[]>();
    for (const f of encuadreFeatures) {
      const padre = padreDeServida(f);
      if (!padre) continue;
      const fPadre = pintada.get(padre);
      const cadena =
        fPadre && nivelPadreEncuadre
          ? [{ nivel: nivelPadreEncuadre, codigo: padre }, ...leerAncestros(fPadre.properties)]
          : null;
      // La MISMA feature cada vez (`conPropiedades`): la capa se rehace con el dato.
      const ancestros = cadena ? JSON.stringify(cadena) : null;
      const conCadena = conPropiedades(f, `${nivelEncuadre}\u0000${ancestros ?? ""}`, () => ({
        nivel_hijo: nivelEncuadre,
        ...(ancestros ? { ancestros } : {}),
      }));
      const arr = featuresByPadre.get(padre);
      if (arr) arr.push(conCadena);
      else featuresByPadre.set(padre, [conCadena]);
    }
    // Reflejan la fuente activa (swing/edits; sin reparto, como los municipios).
    const encuadreItems = encuadreRes.data && !enDivisiones
      ? filasSimuladas(operacion, encuadreRes.data.items, partidos)
      : itemsDesdeGeom(encuadreFeatures);
    return inyectarDelEncuadre(compuestaEncuadre, featuresByPadre, new Map([["bbox", encuadreItems]]));
    // encuadreKey captura el avance de las consultas de la capa.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [compuestaEncuadre, bboxEncuadre, encuadreKey, operacion, esElectoral, enDivisiones, partidos, movidosGeom, nivelEncuadre, hierarchy]);

  // Filas del nivel país (mundo): una por país (clave = su clave, `id:N`), neutras:
  // identidad y nada más, sin campos de ningún dominio (ni siquiera vacíos). El color lo aporta
  // el indicador activo, que `MapCanvas` fusiona por clave con `enriquecerConIndicadores`.
  // EXCEPCIÓN: en el electoral, el país que es la raíz de la jerarquía (España: su clave es la de la
  // raíz, un dato) lleva su AGREGADO ELECTORAL nacional (bajo el escenario activo), con su clave de
  // país, para que con la fuente = escenario el mapa la coloree por ganador y el Inspector muestre su
  // detalle. Es un resultado de verdad (el de sus provincias), no un bloque vacío (NIV-50: sin el
  // literal `ES`).
  //
  // Los países VIRTUALES llevan también su fila: el de comunidades, el agregado de las
  // provincias que cuelgan de él (como España, solo en el electoral; con un indicador lo
  // pone `paisesConDato`); el de divisiones, su identidad, que compone `paisesConDato`. Si
  // su contorno aún no ha llegado, la fila va igual (la Tabla y el Inspector lo nombran).
  const aggPaisesVirtuales = useMemo<Map<string, Fila>>(() => {
    const out = new Map<string, Fila>();
    if (!raizGrafo || !mundoConProvincias || !nivelBase) return out;
    const nombres = new Map(paisesVirtuales.map((v) => [virtualCode(v.id), v.label]));
    const porPais = new Map<string, Fila[]>();
    for (const it of filasBaseAjustadas) {
      const pais = hierarchy
        .ancestros(codigoOficial(it.clave).trim(), nivelBase)
        .find((a) => a.nivel === raizGrafo.nivel);
      const c = pais ? codigoOficial(pais.codigo).trim() : null;
      if (!c || !nombres.has(c)) continue;
      (porPais.get(c) ?? porPais.set(c, []).get(c)!).push(it);
    }
    for (const [c, provs] of porPais) {
      const agg = agregar(provs, {
        id: -2, clave: c, nombre: nombres.get(c)!, nivelMiembros: nivelBase,
      });
      if (agg) out.set(c, agg);
    }
    return out;
  }, [raizGrafo, mundoConProvincias, nivelBase, paisesVirtuales, filasBaseAjustadas, hierarchy]);
  const paisItems = useMemo<Fila[]>(() => {
    // También con el ámbito en un país: es de donde sale su nombre para la cabecera,
    // aunque lo que se esté pintando sean sus divisiones.
    // Y en la vista Subregiones con alguna reasignada: son los hijos con los que se
    // recompone su agregado (`subregionAgg`).
    const conPaises = nivel === "pais" || ambito?.nivel === "pais" || (nivel === "subregion" && subregionAfectada);
    if (!conPaises || !paisGeomEf) return [];
    const feats = paisGeomEf.features;
    const claveDeLaRaiz = hierarchy.raiz?.codigo.trim();
    const esCodigo = claveDeLaRaiz ? feats.find((f) => f.properties.clave === claveDeLaRaiz)?.properties.clave : undefined;
    // Con un indicador activo España es un país más: su valor lo pone el dato (por su
    // entidad), no su agregado electoral. Solo con las provincias que siguen en ella.
    const espanaAgg =
      esCodigo && esElectoral ? aggregateNacional(filasBaseRaiz, hierarchy.raiz, locale) : null;
    const out = feats.map((f, i): Fila => {
      if (espanaAgg && f.properties.clave === esCodigo) {
        const { codigoMostrar } = filaDeFeature(f, i);
        return { ...espanaAgg, id: i, clave: esCodigo, ...(codigoMostrar ? { codigoMostrar } : {}) };
      }
      const virtual = esElectoral ? aggPaisesVirtuales.get(f.properties.clave) : undefined;
      if (virtual) return { ...virtual, id: i };
      // En el mapa histórico la polity se nombra por su clave (`id:N`) y casa con el dato de su
      // entidad, también con las series repartidas a las fronteras de la época. Una unidad de una
      // interpretación se nombra por su código en la fuente: no casa con nada, y si casara por la
      // entidad a la que EQUIVALE pintaría sobre las lindes de Cliopatria un valor repartido a
      // las de OHM. Estas capas salen sin dato, y lo dice la interfaz.
      return filaDeFeature(f, i);
    });
    const ya = new Set(out.map((it) => it.clave));
    const sinContorno = paisesVirtuales.filter((v) => !ya.has(virtualCode(v.id)));
    if (sinContorno.length === 0) return out;
    return [
      ...out,
      ...sinContorno.map((v, k) => {
        const codigo = virtualCode(v.id);
        const agg = esElectoral ? aggPaisesVirtuales.get(codigo) : undefined;
        return agg ? { ...agg, id: out.length + k } : filaVirtual(codigo, v.label, out.length + k);
      }),
    ];
  }, [
    nivel, ambito?.nivel, subregionAfectada, paisGeomEf, filasBaseRaiz, esElectoral, hierarchy.raiz, locale,
    aggPaisesVirtuales, paisesVirtuales,
  ]);

  // Agregado de cada subregión ONU a partir de sus países: lo que se ve al agrupar, y
  // lo que colorea el nivel Subregiones. Reutiliza `agregarPorPadre`, el mismo núcleo
  // que compone las CCAA desde sus provincias, así que los indicadores extensivos suman
  // y los intensivos se promedian ponderados por su denominador — no hay una segunda
  // manera de agregar que pueda divergir.
  //
  // `nMiembrosTotal` son los países que la cartografía activa DIBUJA en esa subregión (los de
  // `paisItems`, también los virtuales, bajo ella en la jerarquía efectiva), no cuántos traían
  // dato: es lo que convierte el rótulo en «12 de 18» en vez de un «18 de 18» que sería mentira.
  // El nombre, el de su feature, ya en el idioma de la página (fase 3, C4: antes, la lista de
  // `/api/subregiones`); y su código para mostrar, el de su feature (el M49, `codigoMostrar`): el
  // agregado se nombra por su clave, que no se enseña nunca (ficha, Inspector, exportación).
  //
  // Los países con divisiones ADM1 movidas entran con el DELTA de su dato observado
  // (`ajustarPadresObservados`, nivel de los hijos `adm1`), igual que las provincias con
  // municipios movidos y con el mismo interruptor `autocompletar`. El delta va DESPUÉS
  // de enriquecer: el valor que se ajusta es el que publica la fuente para el país.
  //
  // Los países que se componen de PROVINCIAS en el escenario (`mundoConProvincias`): el
  // virtual de comunidades vale el agregado de las suyas (`aggPaisesVirtuales`, ya con el
  // dato provincial), y España pierde el de las comunidades y provincias que se van a
  // otro país (delta, como cualquier padre observado). En el electoral el voto de España
  // ya es la suma de las provincias que le quedan: ahí solo se compone el virtual.
  const conPaisesDeProvincias = (items: Fila[], aproximar?: Aproximar): Fila[] => {
    if (!mundoConProvincias) return items;
    const raizMapa = raizGrafo?.codigo.trim() ?? null;
    const provPorCodigo = new Map(filasBaseAjustadas.map((it) => [codigoOficial(it.clave).trim(), it]));
    const piezas = (hs: Miembro[]): Fila[] =>
      hs.flatMap((h) => {
        if (h.nivel === nivelBase) {
          const it = provPorCodigo.get(h.codigo);
          return it ? [it] : [];
        }
        const provs = filasBaseAjustadas.filter(
          (p) => nivelBase !== null && hierarchy.parentOf(codigoOficial(p.clave).trim(), nivelBase) === h.codigo,
        );
        const agg = agregar(provs, { id: -2, clave: h.codigo, nombre: h.codigo });
        return agg ? [agg] : [];
      });
    const salidas = () => piezas(salidasDeLaRaiz);
    let cambiado = false;
    const out = items.map((it) => {
      const c = codigoOficial(it.clave).trim();
      const agg = aggPaisesVirtuales.get(c);
      if (agg) {
        cambiado = true;
        const v = { ...agg, id: it.id, ...(it.reasignacion ? { reasignacion: it.reasignacion } : {}) };
        if (!aproximar || !proxyReasig || !raizGrafo) return v;
        // Sin el dato a nivel de sus piezas (el FMI), el virtual vale lo aproximado de lo que le entra.
        const entran = afectados
          .entradasProfundasDe({ nivel: raizGrafo.nivel, codigo: c })
          .filter((h) => h.nivel === nivelComunidades || h.nivel === nivelBajoComunidades)
          .flatMap((miembro) => piezas([miembro]).map((item) => ({ miembro, item })));
        return completarConAproximados(v, entran, proxyReasig.clave, aproximar);
      }
      if (!esElectoral && raizMapa && c === raizMapa && salidasDeLaRaiz.length > 0) {
        const s = salidas();
        if (s.length === 0) return it;
        cambiado = true;
        const nivelDe = new Map(salidasDeLaRaiz.map((h) => [h.codigo, h.nivel]));
        return ajustarPorReasignacion(it, s, [], {
          nivelHijos: nivelComunidades ?? "",
          nivelDe: (p) => nivelDe.get(codigoOficial(p.clave).trim()) ?? nivelComunidades ?? "",
          aproximar,
        });
      }
      return it;
    });
    return cambiado ? out : items;
  };
  const paisesConDato = useMemo(() => {
    if (nivel !== "pais" && nivel !== "subregion") return { conDato: paisItems, vista: paisItems };
    // En la vista por países el dato activo YA está a nivel país; en la de subregiones
    // el nivel activo es la subregión y los países solo traen dato por `nivelOtro`.
    const enriquecidos = nivel === "subregion" ? enriquecerOtro(paisItems) : enriquecer(paisItems);
    let conDato = enriquecidos;
    if (autocompletar) {
      // Lo que sale de la raíz se aproxima con el valor de los países ANTES de ajustar.
      const aproximar = proxyReasig
        ? aproximador({ ...proxyReasig, origenes: new Map(enriquecidos.map((it) => [codigoOficial(it.clave).trim(), it])) })
        : undefined;
      // Las piezas por padre que cruzan de país a cualquier profundidad (una ADM1, un
      // municipio que se va con su provincia virtual a otro país). Sus votos, en el
      // electoral, ya los cuenta el agregado de provincias de España.
      // Las divisiones de un país son el primer nivel servido bajo la raíz (fase 3, C2b).
      const nivelDivisiones = raizGrafo
        ? hierarchy.childLevels(raizGrafo.nivel).find((n) => profundidadDeNivel(n) !== null)
        : undefined;
      const divisiones = nivelDivisiones ? [nivelDivisiones] : [];
      // Y las de debajo de la base de la raíz (municipios y secciones), por la jerarquía.
      const o = { nivelesHijos: [...divisiones, ...nivelesBajoLaBase], movidos, afectados };
      conDato = ajustarPadresObservados(conDato, { ...o, nivelPadre: "pais", sinVotos: esElectoral, aproximar });
      // Un país virtual de divisiones: el agregado de lo que le entra.
      if (divisiones.length > 0) {
        conDato = conDatoDeVirtuales(conDato, { ...o, nivelesHijos: divisiones, nivel: "pais", soloIndicadores: false });
      }
      conDato = conPaisesDeProvincias(conDato, aproximar);
    }
    // La vista pinta los países sin enriquecer (cada visor lo hace), salvo los ajustados,
    // que llevan ya su valor recompuesto.
    const vista =
      conDato === enriquecidos ? paisItems : paisItems.map((it, i) => (conDato[i] !== enriquecidos[i] ? conDato[i] : it));
    return { conDato, vista };
    // `conPaisesDeProvincias` solo lee lo que ya está en las deps.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [nivel, paisItems, autocompletar, movidos, afectados, enriquecer, enriquecerOtro, esElectoral, aggPaisesVirtuales, salidasDeLaRaiz, filasBaseAjustadas, nivelBase, nivelesBajoLaBase, hierarchy, proxyReasig]);
  const paisVista = paisesConDato.vista;
  const subregionAgg = useMemo<Map<string, Fila>>(() => {
    if (nivel !== "pais" && nivel !== "subregion") return new Map();
    if (paisItems.length === 0 || !subregionGeomEf) return new Map();
    const padreDe = (codigo: string) => hierarchy.parentOf(codigoOficial(codigo).trim(), "pais");
    const porCodigo = new Map(subregionGeomEf.features.map((f) => [codigoOficial(f.properties.clave).trim(), f]));
    const total = new Map<string, number>();
    for (const it of paisItems) {
      const p = padreDe(it.clave);
      if (p) total.set(p, (total.get(p) ?? 0) + 1);
    }
    const aggs = agregarPorPadre(paisesConDato.conDato, {
      nivelPadre: "subregion",
      nivelHijos: "pais",
      padreDe,
      nombreDe: (cod) => porCodigo.get(cod)?.properties.nombre ?? cod,
      totalHijos: (cod) => total.get(cod) ?? 0,
    });
    for (const [codigo, agg] of aggs) {
      const f = porCodigo.get(codigoOficial(codigo).trim());
      const mostrar = f ? filaDeFeature(f, agg.id).codigoMostrar : undefined;
      if (mostrar) aggs.set(codigo, { ...agg, codigoMostrar: mostrar });
    }
    return aggs;
  }, [nivel, paisItems, paisesConDato, subregionGeomEf, hierarchy]);

  // ── Frontera de detalle del MAPA MUNDIAL ───────────────────────────────────
  // Memo propio, y no una rama del de arriba, porque sus piezas (items de país,
  // agregado por subregión, divisiones ADM1) se calculan más abajo. El COMPOSITOR es el
  // mismo `componerFrontera`: es genérico sobre el nivel base, así que el mundo no
  // necesita una segunda implementación de "expandir aquí / agrupar allí" que pudiera
  // divergir de la española.
  //
  // Los hijos de un país se resuelven igual para TODOS (fase 3, C9a, NIV-51): los del nivel que la
  // jerarquía cuelga de él, pedidos por el cargador genérico (`desplieguesPaises`): España baja a sus
  // comunidades por el mismo camino que Francia a sus regiones. Lo que distingue a unas hijas de otras
  // lo dicen la jerarquía y la vista, no el país:
  //   · un nivel que la jerarquía ENUMERA (las comunidades) cuelga de quien dicen las aristas
  //     EFECTIVAS (una comunidad que se va a un país virtual se despliega en él y no en España), y sus
  //     filas son las que la vista conoce de ese nivel (el agregado de la base: su resultado);
  //   · uno servido (las regiones de Francia) trae su identidad y su geometría, y el dato sale «—»
  //     mientras no lo publique nadie, que es la verdad.
  const fronteraMundoSinProfundas = useMemo(() => {
    if (nivel !== "pais" || !baseFrontera || !hayFrontera || !paisGeomEf) return null;
    // Si se ha pedido agrupar pero la geometría o el agregado de la subregión aún no
    // están, NO compongas: devolver null mantiene los países coloreados en vez de
    // enseñar un hueco blanco mientras carga (la misma cautela que en la vista española).
    if (colapsadasActivas.length > 0 && (!subregionGeomEf || subregionAgg.size === 0)) {
      return null;
    }

    const childFeaturesByParent = new Map(cargador.hijas.childFeaturesByParent);
    const childItemsByParent = new Map(cargador.hijas.childItemsByParent);
    const expandidasListas = cargador.hijas.expandidasListas.filter((c) => !desplieguesEnumerados.has(c));

    // Las hijas de un nivel que la jerarquía enumera: las de la unidad desplegada en la jerarquía
    // EFECTIVA, de las que trae el cargador (un país real) o, de un país virtual (no existe en la BD),
    // de las unidades de ese nivel que la vista ya tiene; con su padre efectivo (`padre`: es lo que
    // deshace el despliegue al pulsarlas) y, un nivel con nombre, como las lee la escalera (sin la
    // profundidad que declaran: no son las de un nivel servido). Sus filas, las que la vista conoce de
    // ese nivel en su orden (las de su vista); sin ellas aún, se espera (sigue el país entero).
    for (const [c, nivelHijos] of desplieguesEnumerados) {
      const conocidas = filasPorNivelVista.filasNivel(nivelHijos);
      if (conocidas.length === 0) continue;
      const cargadas =
        cargador.hijas.childFeaturesByParent.get(c) ?? (nivelHijos === nivelComunidades ? ccaaGeomEf?.features : undefined);
      const suya = (codigo: string) => {
        const padre = hierarchy.parentOf(codigoOficial(codigo).trim(), nivelHijos);
        // Sin arista (un dato incompleto), de quien las sirve como sus hijas (un país real).
        return padre === c || (padre === null && !esVirtual(c) && cargador.hijas.childFeaturesByParent.has(c));
      };
      const suyas = (cargadas ?? SIN_FEATURES).filter((f) => suya(f.properties.clave));
      if (suyas.length === 0) continue;
      const comoEscalera = profundidadDeNivel(nivelHijos) === null;
      childFeaturesByParent.set(
        c,
        // La MISMA feature cada vez (`conPropiedades`): lo compuesto se rehace con el dato.
        suyas.map((f) => conPropiedades(comoEscalera ? featureDeLaEscalera(f) : f, `padre\u0000${c}`, () => ({ padre: c }))),
      );
      // El código para mostrar de cada una, el de su feature si su fila no lo trae (el INE de una
      // comunidad: su fila es el agregado de sus provincias).
      const mostrarDe = new Map(suyas.map((f, i) => [f.properties.clave, filaDeFeature(f, i).codigoMostrar] as const));
      const filas = conocidas.flatMap((it) => {
        if (!mostrarDe.has(it.clave)) return [];
        const mostrar = mostrarDe.get(it.clave);
        return [it.codigoMostrar || !mostrar ? it : { ...it, codigoMostrar: mostrar }];
      });
      const conFila = new Set(filas.map((it) => it.clave));
      childItemsByParent.set(c, [
        ...filas,
        ...suyas.flatMap((f, i) => (conFila.has(f.properties.clave) ? [] : [filaDeFeature(f, -1000 - i)])),
      ]);
      expandidasListas.push(c);
    }

    const parentFeatures = new Map<string, GeoFeature>(
      (subregionGeomEf?.features ?? []).map((f) => [f.properties.clave, f]),
    );

    return componerFrontera({
      hierarchy,
      baseNivel: "pais",
      baseFeatures: paisGeomEf.features,
      baseItems: paisVista,
      childFeaturesByParent,
      childItemsByParent,
      parentFeatures,
      parentItems: subregionAgg,
      expandidas: expandidasListas,
      colapsadas: colapsadasActivas,
    });
  }, [
    nivel, baseFrontera, hayFrontera, paisGeomEf, paisVista, hierarchy,
    desplieguesEnumerados, filasPorNivelVista, ccaaGeomEf, nivelComunidades, cargador.hijas,
    subregionGeomEf, subregionAgg, colapsadasActivas,
  ]);

  const fronteraMundo = useMemo(
    () => aplicarProfundas(fronteraMundoSinProfundas),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [fronteraMundoSinProfundas, profundas, profReadyKey, hijasServidas, provGeomEf, filasBaseAjustadas, hierarchy, operacion, esElectoral, partidos, cargador.hijas, movidos, muniVirtualesGeom, afectados, autocompletar, servidas, nivelComunidades],
  );

  // Países de la subregión en la que se ha entrado (ficha Ámbito o drill desde el nivel
  // Subregiones): los que cuelgan de ella en la jerarquía efectiva (fase 3, C4). Sin esto el
  // ámbito quedaba apuntado pero el mapa seguía pintando el mundo entero: el drill
  // subregión→país no recortaba nada.
  const enSubregion = useMemo<((codigo: string) => boolean) | null>(() => {
    if (nivel !== "pais" || ambito?.nivel !== "subregion") return null;
    const sr = codigoOficial(ambito.codigo).trim();
    return (codigo) => hierarchy.parentOf(codigoOficial(codigo).trim(), nivel) === sr;
  }, [nivel, ambito, hierarchy]);

  // ── Fronteras del nivel SUPERIOR (`padresGeom`) ───────────────────────────────
  // En la vista de un nivel por padre cuyo padre también se pide por padre (las secciones: sus
  // municipios), el padre son las unidades de ese nivel del ámbito: las de su abuelo (la provincia de
  // la FK, con la consulta del drill: entrar luego en ella no vuelve a pedir nada), o solo la unidad en
  // la que se ha entrado (su abuelo, el de su padre servido: `hierarchyBase.parentOf` con la arista
  // suelta de `useHierarchy`; ya no se corta su código). Una unidad virtual no se pide: sus hijas son
  // piezas movidas. Más arriba (toda una CCAA) serían miles de polígonos para una línea: no se piden.
  const nivelPadreVista = nivelPorAmbito !== null ? hierarchy.parentLevel(nivelPorAmbito) : null;
  const padresPorPadre =
    nivelPadreVista !== null && enLaRamaDeLaRaiz(nivelPadreVista, hierarchy) && esNivelPorPadre(nivelPadreVista, hierarchyBase);
  const nivelAbueloVista = padresPorPadre && nivelPadreVista ? hierarchy.parentLevel(nivelPadreVista) : null;
  const abueloDePadres = useMemo<AmbitoRef | null>(() => {
    if (!padresPorPadre || !fronterasSuperiores || !ambito || !nivelPadreVista || !nivelAbueloVista) return null;
    const c = codigoOficial(ambito.codigo).trim();
    if (ambito.nivel === nivelAbueloVista) return { nivel: nivelAbueloVista, codigo: c };
    if (ambito.nivel === nivelPadreVista && !esVirtual(c)) {
      const p = hierarchyBase.parentOf(c, nivelPadreVista);
      return p ? { nivel: nivelAbueloVista, codigo: p } : null;
    }
    return null;
  }, [padresPorPadre, fronterasSuperiores, ambito, nivelPadreVista, nivelAbueloVista, hierarchyBase]);
  const padresDeLaVistaQ = useQuery({
    ...consultaGeomDeAmbito(nivelPedido(nivelPadreVista, hierarchy), abueloDePadres),
    enabled: abueloDePadres !== null && !esVirtual(abueloDePadres.codigo),
  });
  const padresPorPadreGeom = useMemo<GeoFeatureCollection | null>(() => {
    if (!padresPorPadre || !fronterasSuperiores || !ambito || !nivelPadreVista) return null;
    const c = codigoOficial(ambito.codigo).trim();
    if (ambito.nivel === nivelPadreVista) {
      // La unidad entrada: la virtual, compuesta de sus piezas; la real, de la lista de su abuelo
      // base, con su contorno servido si pierde o gana piezas.
      if (esVirtual(c)) {
        const f = muniVirtualesGeom.find((x) => x.properties.clave === c);
        return f ? { type: "FeatureCollection", features: [f] } : null;
      }
      const fc = padresDeLaVistaQ.data;
      if (!fc) return null;
      const suyas = fc.features.filter((f) => codigoOficial(f.properties.clave).trim() === c);
      return { ...fc, features: unidadesDeLaEscalera(aplicarServidas(suyas, nivelPadreVista, servidas)) };
    }
    if (ambito.nivel !== nivelAbueloVista) return null;
    const base = esVirtual(c) ? COLECCION_VACIA : padresDeLaVistaQ.data;
    if (!base) return null;
    const features = unidadesEfectivas(base.features, nivelPadreVista, destinoDentroDe({ nivel: ambito.nivel, codigo: c }, hierarchy));
    return features === base.features ? base : { ...base, features };
    // `unidadesEfectivas` solo lee lo que ya está en las deps.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [padresPorPadre, fronterasSuperiores, ambito, nivelPadreVista, nivelAbueloVista, padresDeLaVistaQ.data, muniVirtualesGeom, servidas, movidosGeom, hierarchy]);

  // ── EL NIVEL PEDIDO de la vista (fase 3, C9d; NIV-59 y NIV-58) ───────────────────────────────────
  // Cada vía por la que se pinta un nivel da UN resultado —lo que se pinta, sus filas, si carga, su
  // fallo y la capa de sus padres (`NivelDeLaVista`)—, como el cargador genérico (`NivelCargado`), y
  // está activa cuando la vista le pide su nivel (el `nivel` del cargador, no `null`). `geom`, `items`,
  // `loading`, `error` y `padresGeom` son los de la vía activa: ya no salen de cuatro cadenas paralelas
  // de `if (nivel === …)` y un `switch` que había que mantener alineados (un nivel que faltaba en la de
  // `loading` o en la de `error` se quedaba «Cargando…» para siempre). Las vías no se solapan; el orden
  // de la lista es la precedencia que tenían las cadenas.
  //
  // La geometría y los padres de cada vía son memos aparte que solo dependen de geometría: cambiar el
  // dato (otro indicador, el resultado) cambia las filas y no la identidad de lo que se pinta, que el
  // mapa vuelve a subir entero (`setData`) cada vez que cambia (ronda 1 de C9d; lo fija
  // `identidadGeometria.test.tsx`).
  //
  // Las divisiones de un país: el cargador genérico, con su frontera ya compuesta y la capa del encuadre
  // encima.
  const geomDivisiones = useMemo(
    () => (capaEncuadre && cargador.geom ? { ...cargador.geom, features: capaEncuadre.features } : cargador.geom),
    [capaEncuadre, cargador.geom],
  );
  const viaDivisiones: NivelDeLaVista = cargador.activo
    ? {
        activo: true,
        geom: geomDivisiones,
        items: capaEncuadre ? capaEncuadre.items : cargador.items,
        cargando: cargador.cargando,
        error: cargador.error,
        padres: cargador.padres,
      }
    : VIA_INACTIVA;
  // Los países del mapa mundial: la frontera del mundo tiene precedencia sobre el render homogéneo (como la
  // de la rama de la raíz sobre el suyo) y, dentro de una subregión, sus países. Sus padres, la subregión en
  // la que se ha entrado: en el mundo entero, o en un país, las subregiones no son lo que se mira y su
  // línea gruesa sobraría (fase 3, C4).
  const geomMundo = useMemo(
    () => (enPaises ? geomDelMundo(paisGeomEf, fronteraMundo, enSubregion) : paisGeomEf),
    [enPaises, paisGeomEf, fronteraMundo, enSubregion],
  );
  const filasMundo = useMemo(
    () => (enPaises ? filasDelMundo(paisVista, fronteraMundo, enSubregion) : SIN_ITEMS_CIRC),
    [enPaises, fronteraMundo, enSubregion, paisVista],
  );
  const padresMundo = useMemo(
    () =>
      enPaises && nivelAmbito === "subregion"
        ? filtrarColeccion(subregionGeomEf, (f) => codigoOficialDe(f) === codigoAmbito)
        : null,
    [enPaises, nivelAmbito, codigoAmbito, subregionGeomEf],
  );
  const viaMundo: NivelDeLaVista = enPaises
    ? { activo: true, geom: geomMundo, items: filasMundo, cargando: !paisGeomEf, error: paisGeom.error ?? null, padres: padresMundo }
    : VIA_INACTIVA;
  // Las subregiones: su contorno efectivo y el agregado de sus países.
  const filasSubregiones = useMemo(
    () => (enVistaSubregiones ? [...subregionAgg.values()] : SIN_ITEMS_CIRC),
    [enVistaSubregiones, subregionAgg],
  );
  const viaSubregiones: NivelDeLaVista = enVistaSubregiones
    ? {
        activo: true,
        geom: subregionGeomEf,
        items: filasSubregiones,
        cargando: !subregionGeomEf || (subregionAfectada && !paisGeomEf),
        error: subregionGeom.error ?? null,
        padres: null,
      }
    : VIA_INACTIVA;
  // El nivel de la cartografía de un dominio (fase 3, C13): su cargador, sus celdas (que solo se esperan
  // mirando una elección) y, como padres, sus contenedoras o el contorno del país.
  const viaDominio: NivelDeLaVista = enCartografiaDominio
    ? {
        activo: true,
        geom: cargadorDominio.geom,
        items: circItems,
        cargando: cargadorDominio.cargando || !cargadorDominio.geom || (esElectoral && !circRes.data),
        error: cargadorDominio.error ?? circRes.error ?? null,
        padres: padresDominio,
      }
    : VIA_INACTIVA;
  // La rama de la raíz: la capa del encuadre y la frontera de detalle (niveles mixtos) tienen precedencia
  // sobre el render homogéneo de cualquiera de sus niveles (el modo libre recorta al final, `geom`), sin
  // el envoltorio de la colección.
  const capaRama = capaEncuadre ?? frontera;
  const geomCapaRama = useMemo<GeoFeatureCollection | null>(
    () => (capaRama ? { type: "FeatureCollection", features: capaRama.features } : null),
    [capaRama],
  );
  // La raíz como una sola unidad (la nación: España entera), por su clave (la de España como país, fase 3,
  // C9a). Mirando una elección, su fila es el agregado de la base resuelta (solo con las circunscripciones
  // que siguen colgando de ella); fuera, su fila de identidad: su dato lo sirve el servidor a su nivel
  // (autocompletado, S7) por su entidad, sin la capa de la base (fase 3, C6b; NIV-60, ELL-90). El nombre
  // viene de la jerarquía, no de un literal; el código para mostrar, el de su feature (su ISO-3, como en el
  // mapa mundial). Sin padres que dibujar.
  const filasNacion = useMemo<Fila[]>(() => {
    const r = hierarchy.raiz;
    if (!enNacion || !r) return SIN_ITEMS_CIRC;
    const f = raizUnidadGeom?.features[0];
    const mostrar = f ? filaDeFeature(f, 0).codigoMostrar : undefined;
    const conMostrar = <T extends Fila>(it: T): T => (mostrar && !it.codigoMostrar ? { ...it, codigoMostrar: mostrar } : it);
    if (baseElectoral.pedida) {
      const es = aggregateNacional(filasBaseRaiz, r, locale);
      return es ? [conMostrar(es)] : [];
    }
    return [conMostrar({ id: 0, clave: r.codigo.trim(), nombre: r.nombre })];
  }, [enNacion, hierarchy.raiz, raizUnidadGeom, baseElectoral.pedida, filasBaseRaiz, locale]);
  const viaNacion: NivelDeLaVista = enNacion
    ? {
        activo: true,
        geom: geomCapaRama ?? raizUnidadGeom,
        items: capaRama ? capaRama.items : filasNacion,
        cargando: cargadorRaizUnidad.cargando || baseElectoralLlegando,
        error: cargadorRaizUnidad.error ?? baseElectoral.error ?? null,
        padres: null,
      }
    : VIA_INACTIVA;
  // Las comunidades: su contorno efectivo y su agregado; sus padres, la nación.
  const viaComunidades: NivelDeLaVista =
    nivel === nivelComunidades
      ? {
          activo: true,
          geom: geomCapaRama ?? ccaaGeomEf,
          items: capaRama ? capaRama.items : ccaaFilas,
          cargando: !ccaaGeomEf || baseElectoralLlegando,
          error: ccaaGeom.error ?? baseElectoral.error ?? null,
          padres: raizUnidadGeom ?? null,
        }
      : VIA_INACTIVA;
  // Un nivel por padre de la rama de la raíz (los municipios, las secciones; por el cargador): sus filas
  // reflejan la fuente activa (real o simulación; sin reparto de escaños, la operación del escenario aplica
  // solo swing y ediciones) o, sin resultados (fuera del electoral), su identidad. Un ámbito virtual con la
  // jerarquía (o el escenario del enlace) aún sin llegar se espera: sin ellos la virtual «no existe», su
  // plan no pide nada y la unión es una colección vacía «ya cargada» (restaurar un enlace dentro de una
  // virtual parpadeaba un mapa vacío sin spinner). Lo cuenta el cargador en su `cargando` (el mismo
  // término estaba también aquí, repetido: C9f lo quita y un test lo fija). Sus padres: los de los municipios, las provincias del
  // ámbito (la suya, las de su comunidad o todas); los de las secciones, los municipios (`padresPorPadre`).
  const padresPorPadreVista = useMemo<GeoFeatureCollection | null>(() => {
    if (nivelPorAmbito === null) return null;
    if (nivelBajoProvincias !== null && nivel === nivelBajoProvincias && nivelProvincias) {
      if (nivelAmbito === nivelProvincias) return filtrarColeccion(provGeomEf, (f) => codigoOficialDe(f) === codigoAmbito);
      if (nivelAmbito === nivelComunidades) {
        return filtrarColeccion(provGeomEf, (f) => hierarchy.parentOf(codigoOficialDe(f), nivelProvincias) === codigoAmbito);
      }
      return nivelAmbito ? null : (provGeomEf ?? null);
    }
    return padresPorPadre ? padresPorPadreGeom : null;
  }, [nivelPorAmbito, nivel, nivelBajoProvincias, nivelProvincias, nivelComunidades, nivelAmbito, codigoAmbito, provGeomEf, hierarchy, padresPorPadre, padresPorPadreGeom]);
  const viaPorPadre: NivelDeLaVista =
    nivelPorAmbito !== null
      ? {
          activo: true,
          geom: geomCapaRama ?? porPadreGeomEf,
          items: capaRama ? capaRama.items : porPadreItemsVista,
          cargando: cargadorRaiz.cargando || (esElectoral && !resPlan),
          error: errorPlanGeom ?? errorPlanRes ?? null,
          padres: padresPorPadreVista,
        }
      : VIA_INACTIVA;
  // Las provincias (y la vía por defecto de un nivel que ninguna otra pinta). Dentro de una comunidad,
  // hasta saber qué provincias son las suyas NO se devuelve toda España: el mapa encuadra la cámara con la
  // primera geometría que recibe y no vuelve a hacerlo hasta que se navega, así que en una carga en frío
  // con drill aterrizaba encuadrado en toda la península con la comunidad pintada arriba a la derecha. Sus
  // padres, las comunidades (la del ámbito, o todas).
  const geomProvincias = useMemo(() => {
    if (geomCapaRama) return geomCapaRama;
    if (enProvincias && nivelAmbito === nivelComunidades && !provinciasDeCCAA) return undefined;
    if (!provinciasDeCCAA || !provGeomEf) return provGeomEf;
    return { ...provGeomEf, features: provGeomEf.features.filter((f) => provinciasDeCCAA.has(f.properties.clave)) };
  }, [geomCapaRama, enProvincias, nivelAmbito, nivelComunidades, provinciasDeCCAA, provGeomEf]);
  const filasProvincias = useMemo<Fila[]>(
    () =>
      capaRama
        ? capaRama.items
        : provinciasDeCCAA
          ? filasBaseVista.filter((it) => provinciasDeCCAA.has(it.clave))
          : (filasBaseVista as Fila[]),
    [capaRama, provinciasDeCCAA, filasBaseVista],
  );
  const padresProvincias = useMemo(
    () =>
      !enProvincias
        ? null
        : nivelAmbito === nivelComunidades
          ? filtrarColeccion(ccaaGeomEf, (f) => codigoOficialDe(f) === codigoAmbito)
          : (ccaaGeomEf ?? null),
    [enProvincias, nivelAmbito, nivelComunidades, codigoAmbito, ccaaGeomEf],
  );
  const viaProvincias: NivelDeLaVista = {
    activo: enProvincias,
    geom: geomProvincias,
    items: filasProvincias,
    cargando:
      !provGeomEf || baseElectoralLlegando || filasBaseLlegando || (nivelAmbito === nivelComunidades && !provinciasDeCCAA),
    error: provGeom.error ?? baseElectoral.error ?? baseUbicaciones.error ?? null,
    padres: padresProvincias,
  };
  const vias = [viaDivisiones, viaMundo, viaSubregiones, viaDominio, viaNacion, viaComunidades, viaPorPadre, viaProvincias];
  const viaVista = vias.find((v) => v.activo) ?? viaProvincias;
  const geomSinLibre = viaVista.geom;
  const itemsSinLibre = viaVista.items;
  // Las features EFECTIVAS del nivel PADRE de la vista, para dibujar sus líneas encima (la capa
  // `padres-line` del mapa): las de la vía activa. Salen de las MISMAS colecciones efectivas que el resto
  // (contorno servido, o el respaldo), así que la línea gruesa abraza lo que el escenario ha movido. `null`
  // donde no hay padre que dibujar (nación, subregión, divisiones de una división) o mientras no ha llegado.
  const padresGeom = viaVista.padres;


  // El modo libre: la vista recortada a los miembros de los grupos de su nivel (`libreCodigos`), sea cual
  // sea el nivel y la vía por la que se pintan (fase 3, C11).
  const libre = useMemo(
    () =>
      libreActivo && geomSinLibre
        ? componerLibre({ baseFeatures: geomSinLibre.features, baseItems: itemsSinLibre, codigos: libreCodigos })
        : null,
    [libreActivo, geomSinLibre, itemsSinLibre, libreCodigos],
  );
  const geom = useMemo(
    () => (libre && geomSinLibre ? { ...geomSinLibre, features: libre.features } : geomSinLibre),
    [libre, geomSinLibre],
  );
  const items = libre ? libre.items : itemsSinLibre;

  // ── Ubicaciones fusionadas ───────────────────────────────────────────────────
  // Última capa de composición, DESPUÉS de la precedencia de niveles y de la frontera
  // de detalle: una fusión sustituye a sus miembros sea cual sea la vía por la que se
  // pintaron. Los miembros se enriquecen con el dato activo ANTES de agregar, porque
  // `agregar()` compone los indicadores que traigan los items; la pasada de
  // enriquecido que hace después cada visor es idempotente y no pisa el agregado
  // (`enriquecerConIndicadores` conserva lo que el item ya trae si no hay observación
  // propia, y `FUS:` no casa con ningún código de la BD).
  const fusion = useMemo(() => {
    if (escenario.fusiones.length === 0) return null;
    const r = fusionarUbicaciones(
      { features: geom?.features ?? [], items: enriquecer(items) },
      escenario.fusiones,
    );
    return r.aplicadas.length > 0 ? r : null;
  }, [escenario.fusiones, geom, items, enriquecer]);

  const loading =
    // Lo que espera la vía activa (`NivelDeLaVista.cargando`; arriba).
    vias.some((v) => v.activo && v.cargando) ||
    // La jerarquía (o la vista del enlace) aún sin llegar y nada que pintar: una vista de la escalera
    // pide sus niveles (las comunidades, las provincias) por su profundidad, que dice la jerarquía
    // (fase 3, C5a y C6a). Sin esto, en un enlace en frío se veía «sin datos» hasta que llegaba.
    (escenario.esperando && geom === undefined && !enCartografiaDominio) ||
    // El ámbito de una vista por un nivel servido, aún sin resolver (arriba): se espera, no está vacía.
    (enDivisiones && ambitoPorResolver) ||
    // Piezas movidas por padre aún en camino: solo cuenta si la vista pinta un nivel que
    // tocan (como hijo, origen o destino). Mientras tanto se ve la geometría del servidor.
    (!movidos.listo && movidosTocan(nivel)) ||
    // Unidades del escenario o del camino de drill aún sin su padre servido (fase 3, C7): una
    // reasignación suya todavía no rige y la vista cambiaría al llegar.
    escenario.padresServidosPendientes;

  /**
   * El fallo de la consulta que gobierna este nivel (el de la vía activa).
   *
   * Hace falta porque `loading` se deriva de `!data`: cuando una consulta FALLA su
   * `data` sigue sin existir, así que `loading` se queda en `true` y la vista
   * mostraba «Cargando datos del mapa…» para siempre. Un error no es una espera, y
   * con enlaces compartidos el receptor no tiene forma de distinguirlos. Los resultados
   * solo se esperan (y su fallo solo cuenta) en el dominio ELECTORAL: con un indicador
   * activo esas consultas están apagadas.
   */
  const error = vias.find((v) => v.activo && v.error)?.error ?? null;


  // Memoizado: con `TerritoryDataProvider` este objeto es el VALOR de un contexto que
  // leen ~25 componentes, y un objeto nuevo en cada render del provider los
  // re-renderizaría todos aunque no hubiera cambiado nada.
  const geomCompuesta = useMemo(
    () => (fusion && geom ? { ...geom, features: fusion.features } : geom),
    [fusion, geom],
  );
  // LO QUE SE PINTA, la MISMA colección mientras sus features sean las mismas, una a una (fase 3, C9g). Lo
  // compuesto (la frontera de detalle con algo desplegado, la del mundo, la capa del encuadre) se rehace
  // cuando cambia el dato, porque lleva las filas; sus features no cambian (las hijas marcadas son siempre
  // las mismas: `conPropiedades`), pero la colección era otra y el mapa la volvía a subir entera
  // (`setData`) en cada cambio de indicador.
  const firmaGeom = useMemo(() => firmaColeccion(geomCompuesta), [geomCompuesta]);
  // Solo la firma: con la misma, la colección de la primera vez.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const geomVista = useMemo(() => geomCompuesta, [firmaGeom]);
  // Lo que lleva cada dominio con la vista: el electoral, los partidos de la elección
  // (`usePartidosEleccion`). El contrato ya no los trae como campo propio (ELL-88).
  const extensiones = useMemo(() => extensionesElectorales(partidos), [partidos]);
  // El contrato DECLARADO (`TerritoryData`, `lib/query/contratoVista.ts`). El `satisfies` del
  // final es lo que hace que un campo sin declarar no compile: la anotación de `useMemo` (o la
  // del hook) no comprueba los campos de más del objeto que devuelve una flecha.
  return useMemo<TerritoryData>(() => ({
    geom: geomVista,
    items: fusion ? fusion.items : items,
    error,
    /**
     * Los items SIN fusionar. Los necesitan las superficies que enriquecen por su
     * cuenta con otras métricas (Tabla/Series/Dispersión, vía `useAmbitoSlice`) y el
     * desglose de una fusión en sus miembros, que ya no están en `items`.
     */
    itemsBase: items,
    /** Ids de las fusiones que se están aplicando a esta vista. */
    fusionesAplicadas: fusion?.aplicadas ?? SIN_FUSIONES,
    /** Ids de las reasignaciones vigentes y válidas en esta vista (las que la tarjeta no
     *  tacha). Paridad con `fusionesAplicadas`. */
    reasignacionesAplicadas: escenario.reasignacionesAplicadas,
    /** Id de reasignación vigente de nivel por padre pero SIN aplicar → por qué (ver
     *  `EstadoMovido`). Vacío si todas se aplican. */
    reasignacionesPendientes: escenario.reasignacionesPendientes,
    medidas,
    extensiones,
    loading,
    /** Las filas que la vista conoce de cada nivel que no es el suyo (ver el memo). */
    filasNivel: filasPorNivelVista.filasNivel,
    /** Los niveles de los que `filasNivel` tiene filas. */
    nivelesConFilas: filasPorNivelVista.niveles,
    /** Items a nivel país del dataset mundial: nombran un ámbito que no está en la rama de la raíz. */
    paisItems,
    /** El ámbito de la vista por divisiones, nombrado; `null` en el resto de vistas. */
    ambitoDivision: cargador.ambitoNombrado,
    /**
     * Los países EFECTIVOS (divisiones movidas, virtuales vivos), `undefined` mientras no han
     * llegado o si la vista no los pide: la capa de contexto mundial del mapa.
     */
    paisGeomEf,
    /**
     * Las features EFECTIVAS del nivel padre de la vista (ver el memo): lo que dibuja la
     * capa de fronteras superiores. `null` donde no aplica o mientras carga.
     */
    padresGeom,
    /** Hay países que cambian (o virtuales de nivel país vivos): la capa de contexto
     *  mundial debe pintar `paisGeomEf` en vez de la cartografía cruda. */
    paisAfectado,
  } satisfies TerritoryData), [
    geomVista, fusion, items, error, medidas, extensiones, loading, filasPorNivelVista, paisItems,
    cargador.ambitoNombrado, escenario.reasignacionesAplicadas, escenario.reasignacionesPendientes, paisGeomEf,
    padresGeom, paisAfectado,
  ]);
}
