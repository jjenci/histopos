"use client";

/**
 * EL ESCENARIO RESUELTO (generalización, fase 3, § B.1, pieza 3): todo lo que el escenario activo
 * le hace a una vista, resuelto una vez para el punto único y repartido a las otras dos piezas
 * (`useCargadorNivel`, `useCeldas`) y a lo que aún se pide por su camino:
 *
 *  - la jerarquía EFECTIVA y la de la BD (`useHierarchy`), con lo que tocan las reasignaciones
 *    vigentes (`afectados`) y las ubicaciones virtuales del escenario;
 *  - las piezas MOVIDAS por padre (`useMovidos`) y los contornos SERVIDOS de los padres que
 *    pierden o ganan piezas (`useContornoEfectivo`), indexados por la unidad con que los buscan los
 *    consumidores (su clave) y solo los de padres cuyas piezas ya están aplicadas
 *    (`soloAplicadas`): contorno y cifra cambian a la vez;
 *  - qué reasignaciones se aplican de verdad y por qué no las demás;
 *  - las fusiones que se pintan;
 *  - las EDICIONES y operaciones de dominio: la versión activa y su cadena, tal como las resuelve
 *    el dominio activo sobre lo que se mira (`ediciones`; hoy el electoral, `useEscenarioEfectivo`),
 *    y la OPERACIÓN que el dominio registra sobre las filas (`operacion`; la simulación electoral desde
 *    la fase 5, P7b): todos los lectores la toman de aquí, así que todos miran la misma.
 *    La pieza no pregunta qué dominio hay: recibe lo que el dominio dice.
 *
 * Nada aquí depende del nivel de la vista: es el mismo escenario para cualquier nivel.
 */

import { useMemo } from "react";
import { useAppStore } from "@/lib/store";
import { useHierarchy } from "@/lib/query/useHierarchy";
import { claveUnidad, type Afectados } from "@/lib/core/reasignacion";
import type { Hierarchy } from "@/lib/core/hierarchy";
import {
  esNivelPorPadre,
  useMovidos,
  type EstadoMovido,
  type Movidos,
} from "@/lib/query/useMovidos";
import {
  peticionesContorno,
  soloAplicadas,
  useContornoEfectivo,
  type GeometriasServidas,
} from "@/lib/query/useContornoEfectivo";
import type { VersionesResueltas } from "@/lib/query/useVersionesResueltas";
import type { Fila } from "@/lib/core/fila";
import type { Partido, UbicacionFusionada, UbicacionVirtual } from "@/lib/types";
import type { Cartografia } from "./red";

/**
 * Una operación que el dominio activo registra en el escenario sobre las filas que se miran (la
 * simulación electoral, `OperacionSimulacion`). Lo general que todo lector sabe pedir: las filas de un
 * nivel con la operación aplicada (`partidos`: los de lo que se mira, para sus colores). Lo propio del
 * dominio (el reparto de sus circunscripciones, la base de sus paneles) va en su tipo.
 */
export interface OperacionEscenario {
  sobreFilas<T extends Fila>(filas: T[], partidos: Partido[]): T[];
}

/**
 * Las ediciones que el dominio activo resuelve sobre lo que se mira: la versión activa, su cadena y la
 * operación que registra (`null` = ninguna que aplicar).
 */
export type Ediciones<O extends OperacionEscenario = OperacionEscenario> = Pick<VersionesResueltas, "activeVersion" | "versionsById"> & {
  operacion: O | null;
};

export interface OpcionesEscenario<O extends OperacionEscenario = OperacionEscenario> {
  /** La elección de los resultados de las piezas movidas (si el dominio los pide). */
  eleccionId: string;
  /** La cartografía de las piezas movidas y de los contornos servidos. */
  cartografia: Cartografia;
  /**
   * El arranque aún no ha aplicado la vista (navegador + enlace): no se pide ni se resuelve nada
   * del escenario, que aún es el del aterrizaje.
   */
  pendiente: boolean;
  /** Las piezas movidas llevan además el resultado del dominio activo (`/api/results` de su origen). */
  conResultados: boolean;
  /** Lo que el dominio activo resuelve del escenario (ver la cabecera). */
  ediciones: Ediciones<O>;
  fusiones: readonly UbicacionFusionada[];
  fusionesVisibles: boolean;
}

export interface EscenarioResuelto<O extends OperacionEscenario = OperacionEscenario> {
  /** La jerarquía EFECTIVA: con las reasignaciones vigentes aplicadas. */
  hierarchy: Hierarchy;
  /** La de la BD, sin reasignar: como responde el servidor. */
  hierarchyBase: Hierarchy;
  /** Lo que tocan las reasignaciones vigentes. */
  afectados: Afectados;
  /**
   * La jerarquía o la vista del enlace aún no han llegado: sin ellas una virtual «no existe» y un
   * ámbito virtual daría una colección vacía «ya cargada».
   */
  esperando: boolean;
  /**
   * Los niveles servidos del contexto aún viajan (`useHierarchy().clavesNivel` es null): un paso
   * del drill por uno de ellos todavía no tiene profundidad en la jerarquía.
   */
  nivelesPendientes: boolean;
  /**
   * Alguna unidad que nombra el escenario, un grupo o el camino de drill espera su padre servido
   * (`useHierarchy().padresPendientes`): una reasignación suya aún no rige. La vista espera.
   */
  padresServidosPendientes: boolean;
  /** Las virtuales del escenario (vivas o no). */
  virtuales: readonly UbicacionVirtual[];
  movidos: Movidos;
  /** Contornos servidos de los padres afectados, por unidad (`nivel:codigo`). */
  servidas: GeometriasServidas;
  activeVersion: Ediciones["activeVersion"];
  versionsById: Ediciones["versionsById"];
  /** La operación del dominio sobre las filas (`null` = ninguna: mientras el arranque no aplica la vista, tampoco). */
  operacion: O | null;
  /** Ids de las reasignaciones que se aplican de verdad (las que la tarjeta no tacha). */
  reasignacionesAplicadas: readonly string[];
  /** Id de reasignación vigente de nivel por padre pero sin aplicar → por qué. */
  reasignacionesPendientes: ReadonlyMap<string, EstadoMovido>;
  /** Las fusiones que se pintan (ninguna si están ocultas). */
  fusiones: readonly UbicacionFusionada[];
}

/**
 * ¿Se piden ya los contornos servidos? No mientras el arranque no ha aplicado la vista (`pendiente`) ni
 * mientras alguna unidad del escenario espera su padre servido (`padresPendientes`): con la cadena de
 * ancestros de un origen a medias, todos los ancestros del destino darían por recibida la pieza y se
 * pedirían sus contornos (fase 3, C10). Pura.
 */
export function contornosHabilitados(pendiente: boolean, padresPendientes: boolean): boolean {
  return !pendiente && !padresPendientes;
}

/** Identidad estable: una lista vacía nueva por render invalidaría memos ajenos. */
const SIN_VIRTUALES: UbicacionVirtual[] = [];
const SIN_FUSIONES: UbicacionFusionada[] = [];
const SIN_REASIGNACIONES: string[] = [];
const SIN_PENDIENTES: Map<string, EstadoMovido> = new Map();

export function useEscenarioResuelto<O extends OperacionEscenario = OperacionEscenario>(
  o: OpcionesEscenario<O>,
): EscenarioResuelto<O> {
  const { hierarchy, base: hierarchyBase, afectados, isLoading: cargandoJerarquia, clavesNivel, padresPendientes } =
    useHierarchy();
  const nivelesPendientes = clavesNivel === null;
  // Las virtuales del escenario (vivas o no): las pide el plan de peticiones por ámbito para
  // distinguir una virtual que no existe de una que aún no tiene piezas.
  const virtuales = useAppStore((s) => s.virtuales) ?? SIN_VIRTUALES;
  const { fuente, asOf } = o.cartografia;

  // Las piezas que el escenario cambia de padre cuando el padre se pide POR PADRE (municipio →
  // otra provincia, división → otro país): se piden en su ámbito de ORIGEN con las mismas claves
  // que el drill (ver `useMovidos`). Alimentan los hijos efectivos de cada padre, sus contornos, el
  // delta de su dato y la baseline de un dominio que la tenga (que reutiliza estas mismas).
  const movidos = useMovidos(afectados, {
    habilitado: !o.pendiente, eleccionId: o.eleccionId, electoral: o.conResultados, fuenteFronteras: fuente, asOf,
  });

  // Contornos SERVIDOS de todo padre que el escenario toca (origen, destino, ancestros no directos
  // y virtuales vivas), unidos en PostGIS (ver `useContornoEfectivo`). Mandan sobre el respaldo en
  // cliente allí donde se componen contornos. Indexados por la clave de la unidad (la raíz también:
  // desde C9a es el país España por su clave). No se piden mientras alguna
  // unidad del escenario espera su padre servido (`padresPendientes`): con la cadena de ancestros de
  // un origen a medias, las dos cadenas no comparten nada y TODOS los ancestros del destino darían
  // por recibida la pieza (una sección de Burgos a Abajas pedía el contorno de su provincia, de
  // Castilla y León y de España).
  const peticiones = useMemo(
    () => peticionesContorno(afectados, virtuales, hierarchyBase, fuente),
    [afectados, virtuales, hierarchyBase, fuente],
  );
  const contornos = useContornoEfectivo(peticiones, contornosHabilitados(o.pendiente, padresPendientes));
  const servidas = useMemo(
    () => soloAplicadas(contornos.geometrias, peticiones, movidos.estados),
    [contornos.geometrias, peticiones, movidos.estados],
  );

  // Las que se están aplicando DE VERDAD: las de niveles siempre cargados, que aplica la jerarquía
  // en cuanto son vigentes, y las de niveles por padre cuyo origen ya ha respondido
  // (`movidos.movimientos`). Una vigente cuyo origen aún carga, o ha fallado, no está en ningún
  // sitio del mapa: la tarjeta la tacha.
  const reasignacionesAplicadas = useMemo(() => {
    if (afectados.movimientos.length === 0) return SIN_REASIGNACIONES;
    const porPadre = new Set(movidos.movimientos.map((m) => claveUnidad(m.hijo)));
    const ids = afectados.movimientos
      .filter((m) => !esNivelPorPadre(m.r.hijo.nivel, hierarchyBase) || porPadre.has(claveUnidad(m.r.hijo)))
      .map((m) => m.r.id);
    return ids.length > 0 ? ids : SIN_REASIGNACIONES;
  }, [afectados, movidos, hierarchyBase]);
  // Por qué NO se aplican las vigentes de niveles por padre que no están aplicadas: la tarjeta
  // distingue «aún carga» (se arregla sola) de «su origen ha fallado» o «espera a otra unidad
  // movida» (no). Solo las que la jerarquía acepta; las demás, por fechas o inválidas, las explica
  // la tarjeta por sí misma.
  const reasignacionesPendientes = useMemo(() => {
    if (afectados.movimientos.length === 0 || movidos.estados.size === 0) return SIN_PENDIENTES;
    const out = new Map<string, EstadoMovido>();
    for (const m of afectados.movimientos) {
      if (!esNivelPorPadre(m.r.hijo.nivel, hierarchyBase)) continue;
      const e = movidos.estados.get(claveUnidad(m.r.hijo));
      if (e && e !== "aplicado") out.set(m.r.id, e);
    }
    return out.size > 0 ? out : SIN_PENDIENTES;
  }, [afectados, movidos, hierarchyBase]);

  // Mientras el arranque no ha aplicado la vista, ninguna edición: aún es la del aterrizaje.
  const activeVersion = o.pendiente ? null : o.ediciones.activeVersion;
  const operacion = o.pendiente ? null : o.ediciones.operacion;
  const fusiones = o.fusionesVisibles && o.fusiones.length > 0 ? o.fusiones : SIN_FUSIONES;
  const esperando = cargandoJerarquia || o.pendiente;
  // Hay unidades del escenario (o de un grupo) esperando su padre servido: su reasignación aún no rige.
  const padresServidosPendientes = padresPendientes && !o.pendiente;

  return useMemo(
    () => ({
      hierarchy, hierarchyBase, afectados, esperando, nivelesPendientes, padresServidosPendientes, virtuales, movidos,
      servidas, activeVersion, versionsById: o.ediciones.versionsById, operacion,
      reasignacionesAplicadas, reasignacionesPendientes, fusiones,
    }),
    [
      hierarchy, hierarchyBase, afectados, esperando, nivelesPendientes, padresServidosPendientes, virtuales, movidos,
      servidas, activeVersion, o.ediciones.versionsById, operacion, reasignacionesAplicadas, reasignacionesPendientes, fusiones,
    ],
  );
}
