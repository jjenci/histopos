"use client";

/**
 * EL RESOLVEDOR DE LA BASE ELECTORAL (generalización, fase 3, C6b): los resultados de la elección que
 * se mira en el nivel de sus circunscripciones (las provincias de unas generales) y el escenario
 * resuelto sobre ellos, pedidos y compuestos DENTRO del módulo electoral.
 *
 * Hasta C6b el punto único (`useTerritoryData`) pedía siempre, mirando una elección, los resultados
 * por provincias y la baseline, y resolvía con ellos el escenario (`scenProvItems`): el núcleo daba
 * por hecho que había provincias cargadas, y las exportaba en su contrato. Ahora el núcleo pregunta
 * al módulo si la vista usa su base (`activa`) y le pide las filas resueltas; lo que se compone de
 * ellas por encima (las comunidades, la raíz, España en el mundo, un país virtual) se compone por la
 * jerarquía con el agregador del núcleo (`agregarEnSusPadres`, `aggregateNacional`): votos, escaños y
 * participación se suman con la regla de cada medida (`agregarCifras`) y el módulo recompone el bloque
 * (`Dominio.agregar`, `agregar.ts`: porcentajes, ganador, re-reparto; fase 5, P6a3).
 *
 * Qué hace, en orden (lo mismo que hacía el punto único, sin cambiar una cifra):
 *  1. Los resultados del nivel de la base por la clave de cada unidad (`consultaResultadosPorClave`,
 *     el adaptador de C6a: la misma consulta y la misma caché que `useCrossEleccionData`).
 *  2. La base de la simulación de esas mismas filas (`useBaseSimulacion`, fase 5, P7b: ninguna petición
 *     más), AJUSTADA por las piezas que el escenario mueve, solo si hace falta: con una simulación o una
 *     reasignación que toque las circunscripciones.
 *  3. Las filas de las circunscripciones VIRTUALES vivas (identidad y nombre: su bloque se lo da su
 *     circunscripción de 0 escaños al resolverse).
 *  4. La simulación del escenario sobre todas (la operación que el módulo registra en el resolvedor,
 *     `simulacionAjustada`: ediciones, trasvases, swing y reparto con su método y su barrera; en «Real»,
 *     el re-reparto solo de las que cambian).
 *  5. Los partidos de la elección (sigla y color), por sigla.
 *
 * El nivel de la base lo dice el llamante (el de las circunscripciones de una elección de la raíz:
 * `nivelBaseDeLaRaiz`, por la jerarquía): ningún nivel por su nombre.
 */
import { useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import type { Fila } from "@/lib/core/fila";
import type { Afectados } from "@/lib/core/reasignacion";
import type { Partido } from "@/lib/types";
import type { Movidos } from "@/lib/query/useMovidos";
import { conFilasVirtuales } from "@/lib/query/territorio/filasNivel";
import { consultaResultadosPorClave } from "./baseProvincial";
import { baseAfectada, simulacionAjustada, type OperacionSimulacion } from "./simulacion";
import { resultadoDe, type ResultadosResponse } from "./tipos";
import { useBaseSimulacion } from "./useSimulacion";
import { useHierarchy } from "@/lib/query/useHierarchy";

/** Lo que el resolvedor necesita del punto único. */
export interface EntradaBaseElectoral {
  /** ¿Usa la vista la base? Sin ella no se pide nada (ni resultados ni baseline). */
  activa: boolean;
  eleccionId: string;
  /** El nivel de las circunscripciones (`null` = aún no se sabe: la jerarquía no ha llegado). */
  nivel: string | null;
  afectados: Afectados;
  /** Las piezas que mueve el escenario, ya pedidas por el punto único (las mismas para la base). */
  movidos: Movidos;
  /** La simulación del escenario que se resuelve (la operación de `useEscenarioResuelto`); `null` en «Real». */
  operacion: OperacionSimulacion | null;
}

/** La base electoral de la vista. */
export interface BaseElectoral {
  /** ¿Se ha pedido? (`activa` y con nivel). */
  pedida: boolean;
  /** El nivel de sus filas. */
  nivel: string | null;
  /** Las filas REALES (el resultado oficial por la clave de cada unidad) con las virtuales vivas. */
  reales: readonly Fila[];
  /** Las mismas bajo el escenario activo (`=== reales` en «Real» sin reasignaciones). */
  filas: readonly Fila[];
  /** Los partidos de la elección, por sigla. */
  partidos: Partido[];
  /** La respuesta de los resultados (para quien espera a que llegue). */
  datos: ResultadosResponse | undefined;
  error: Error | null;
}

const SIN_FILAS: readonly Fila[] = Object.freeze([]);
const SIN_PARTIDOS: Partido[] = [];

/** Los partidos (sigla y color) de unas filas de resultados, por sigla. Pura. */
export function partidosDeResultados(items: ResultadosResponse["items"] | undefined): Partido[] {
  if (!items || items.length === 0) return SIN_PARTIDOS;
  const seen = new Map<string, Partido>();
  for (const p of items.flatMap((it) => resultadoDe(it)?.partidos ?? [])) {
    if (!seen.has(p.sigla)) seen.set(p.sigla, { sigla: p.sigla, color: p.color });
  }
  return [...seen.values()].sort((a, b) => a.sigla.localeCompare(b.sigla));
}

/** La base electoral de la vista (ver la cabecera). */
export function useBaseElectoral(e: EntradaBaseElectoral): BaseElectoral {
  const pedida = e.activa && e.nivel !== null;
  const res = useQuery({
    ...consultaResultadosPorClave(e.eleccionId, e.nivel ?? ""),
    enabled: pedida,
  });
  // La base de la simulación AJUSTADA por las piezas movidas, con las mismas piezas que el punto único:
  // de las mismas filas (la misma consulta), y solo con algo que simular o que ajustar.
  const { hierarchy } = useHierarchy();
  const necesaria = e.operacion !== null || baseAfectada(e.afectados, hierarchy, e.nivel);
  const base = useBaseSimulacion(pedida && necesaria, { eleccionId: e.eleccionId, nivel: e.nivel, movidos: e.movidos });
  const datos = pedida ? res.data : undefined;

  const reales = useMemo(
    () => conFilasVirtuales(datos?.items ?? SIN_FILAS, e.afectados.virtualesVivas, e.nivel) as Fila[],
    [datos, e.afectados, e.nivel],
  );
  const filas = useMemo<readonly Fila[]>(
    () =>
      simulacionAjustada(
        e.operacion,
        base.data?.circunscripciones ?? [],
        reales as Fila[],
        base.data?.partidos ?? [],
        e.afectados,
        base.cambiadas,
        e.nivel ?? "",
      ),
    [e.operacion, base.data, base.cambiadas, reales, e.afectados, e.nivel],
  );
  const partidos = useMemo(() => partidosDeResultados(datos?.items), [datos]);

  return useMemo(
    () => ({
      pedida,
      nivel: e.nivel,
      reales,
      filas,
      partidos,
      datos,
      error: pedida ? ((res.error as Error | null) ?? null) : null,
    }),
    [pedida, e.nivel, reales, filas, partidos, datos, res.error],
  );
}
