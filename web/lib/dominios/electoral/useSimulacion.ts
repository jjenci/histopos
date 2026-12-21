"use client";

/**
 * LA BASE DE LA SIMULACIÓN, en React (generalización, fase 5, P7b): las circunscripciones de la elección
 * con su voto y su magnitud, sacadas de las filas que el cliente ya pide a `/api/datos` para pintar
 * (`consultaResultadosPorClave` del nivel de la base: la misma consulta y la misma caché que el mapa), no
 * de `/api/simulador-baseline`; y la base de Editar, Reparto y Pactos con las ediciones del escenario.
 *
 * Lo del territorio (el re-reparto, `rereparto.ts`): la base AJUSTADA por las piezas que mueve el escenario
 * (el delta profundo de `ajustarCircunscripciones`, las circunscripciones virtuales de 0 escaños de
 * `circunscripcionesVirtuales`), para que todo lo que reparte vea la circunscripción con su contenido
 * efectivo.
 */
import { useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import { useAppStore } from "@/lib/store";
import { nivelBaseDeLaRaiz } from "@/lib/core/raiz";
import { useHierarchy } from "@/lib/query/useHierarchy";
import { itemsPorUnidad, useMovidos, type Movidos } from "@/lib/query/useMovidos";
import { useVersionesResueltas } from "@/lib/query/useVersionesResueltas";
import type { CircunscripcionBase, Eleccion, Partido, UbicacionVirtual } from "@/lib/types";
import { consultaResultadosPorClave } from "./baseProvincial";
import { capacidadesEleccion } from "./capacidades";
import { electoralEncendido } from "./encendido";
import { ajustarCircunscripciones, circunscripcionesVirtuales } from "./rereparto";
import { baseAfectada, baseDeFilas, operacionSimulacion } from "./simulacion";
import { useEleccionVista } from "./useEleccionVista";
import { eleccionVistaDe } from "./eleccionVista";

/** La base de la simulación de una elección. */
export interface BaseSimulacion {
  eleccion: Eleccion;
  partidos: Partido[];
  circunscripciones: CircunscripcionBase[];
}

export interface BaseSimulacionAjustada {
  /** La base con las circunscripciones ajustadas (y las virtuales inyectadas); la MISMA si nada cambia. */
  data: BaseSimulacion | undefined;
  isLoading: boolean;
  error: Error | null;
  /** Las piezas movidas que se han usado (para quien tenga que componer también los hijos). */
  movidos: Movidos;
  /** Circunscripciones que han cambiado de verdad (con sus piezas ya cargadas), más las virtuales. */
  cambiadas: ReadonlySet<string>;
}

export interface OpcionesBaseSimulacion {
  /** La base (y las piezas movidas) de OTRA elección. */
  eleccionId?: string | null;
  /** El nivel de las circunscripciones; por defecto, el de la base de la raíz (`nivelBaseDeLaRaiz`). */
  nivel?: string | null;
  /** Las piezas ya pedidas por el llamante, de la MISMA elección (para no pedirlas otra vez). */
  movidos?: Movidos;
  /** Nombre de la circunscripción de una virtual (por defecto, su `label`). */
  nombreDeVirtual?: (v: UbicacionVirtual) => string;
}

const NINGUNA: ReadonlySet<string> = new Set();

/**
 * La base de la simulación de la elección activa (o de `opts.eleccionId`), ajustada por las reasignaciones.
 * `habilitado` = hace falta (un escenario, una reasignación que toque las circunscripciones o un panel que
 * reparte): sin él no se pide ni se calcula nada. Solo de una elección que se simula (sus capacidades); con
 * el dominio apagado, nunca.
 */
export function useBaseSimulacion(habilitado = true, opts: OpcionesBaseSimulacion = {}): BaseSimulacionAjustada {
  const eleccionActiva = useEleccionVista();
  const eleccionId = opts.eleccionId === undefined ? eleccionActiva : opts.eleccionId;
  // La activa solo si se simula (ELL-104): mientras no se conoce su fila, simulable, como `capacidadesEleccion`.
  const simulable = useAppStore((s) =>
    capacidadesEleccion(s.eleccionActiva?.id === eleccionVistaDe(s) ? s.eleccionActiva : null).simulable,
  );
  const { afectados, hierarchy } = useHierarchy();
  const nivel = opts.nivel === undefined ? nivelBaseDeLaRaiz(hierarchy) : opts.nivel;
  const q = useQuery({
    ...consultaResultadosPorClave(eleccionId ?? "", nivel ?? ""),
    enabled:
      habilitado && electoralEncendido() && !!eleccionId && nivel !== null && (opts.eleccionId !== undefined || simulable),
  });
  // Solo de una elección que se simula (la que la ruta vieja servía; sin regla que reproduzca lo
  // publicado no hay base, y nada se simula sobre ella).
  const base = useMemo<BaseSimulacion | undefined>(
    () =>
      q.data && capacidadesEleccion(q.data.eleccion).simulable
        ? { eleccion: q.data.eleccion, ...baseDeFilas(q.data.items) }
        : undefined,
    [q.data],
  );

  const activa = baseAfectada(afectados, hierarchy, nivel);
  const propios = useMovidos(afectados, {
    habilitado: habilitado && activa && !opts.movidos,
    eleccionId: opts.eleccionId,
    electoral: true,
    enriquecer: false,
  });
  const movidos = opts.movidos ?? propios;
  const nombreDeVirtual = opts.nombreDeVirtual;

  const items = useMemo(() => itemsPorUnidad(movidos), [movidos]);
  const { data, cambiadas } = useMemo(() => {
    if (!base || !activa || nivel === null) return { data: base, cambiadas: NINGUNA };
    const antes = base.circunscripciones;
    // Las virtuales PRIMERO: así el delta las encuentra y les suma lo que les entra.
    const conVirtuales = circunscripcionesVirtuales(antes, afectados.virtualesVivas, hierarchy, nivel, nombreDeVirtual);
    const circunscripciones = ajustarCircunscripciones(conVirtuales, afectados, items, nivel);
    if (circunscripciones === antes) return { data: base, cambiadas: NINGUNA };
    // `ajustarCircunscripciones` devuelve el MISMO objeto para lo que no toca, y las virtuales van
    // detrás de las de la base (índice sin pareja en `antes`).
    const cambiadas = new Set(circunscripciones.filter((c, i) => c !== antes[i]).map((c) => c.clave));
    return { data: { ...base, circunscripciones }, cambiadas };
  }, [base, activa, afectados, hierarchy, items, nombreDeVirtual, nivel]);

  return useMemo(
    () => ({ data, isLoading: q.isLoading, error: q.error, movidos, cambiadas }),
    [data, q.isLoading, q.error, movidos, cambiadas],
  );
}

/**
 * La base de Editar, Reparto y Pactos: las circunscripciones con las ediciones del escenario activo sobre lo
 * que resuelve su cadena (la misma operación que pinta el mapa, `operacionSimulacion`), ajustadas por las
 * reasignaciones. En «Real», la base sin tocar. `baseCircunscripciones` es la referencia «sin ediciones»
 * (no «sin reasignaciones»).
 */
export function useBaseDeEdicion() {
  const q = useBaseSimulacion();
  const activeVersionId = useAppStore((s) => s.activeVersionId);
  // De `versionsById` y no del store: ahí la raíz de la cadena ya cuelga del escenario global activo.
  const { versionsById } = useVersionesResueltas();
  const activeVersion = activeVersionId === "real" ? null : (versionsById.get(activeVersionId) ?? null);
  const operacion = useMemo(() => operacionSimulacion(activeVersion, versionsById), [activeVersion, versionsById]);

  const { circunscripciones, partidos } = useMemo(
    () =>
      !q.data
        ? { circunscripciones: [], partidos: [] }
        : operacion
          ? operacion.baseDeEdicion(q.data.circunscripciones, q.data.partidos)
          : { circunscripciones: q.data.circunscripciones, partidos: q.data.partidos },
    [q.data, operacion],
  );

  return {
    isLoading: q.isLoading,
    eleccion: q.data?.eleccion,
    circunscripciones,
    partidos,
    baseCircunscripciones: q.data?.circunscripciones ?? [],
  };
}
