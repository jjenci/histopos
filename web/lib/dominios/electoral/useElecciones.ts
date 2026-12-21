"use client";

import { useEffect, useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import { useAppStore } from "@/lib/store";
import { eleccionesDeJurisdiccion, jurisdiccionDe } from "@/lib/core/eleccion";
import type { Eleccion } from "@/lib/types";
import { electoralEncendido } from "./encendido";
import { useResultadoActivo } from "./useResultadoActivo";
import { CONSULTA_ELECCIONES } from "./tiempo";
import { CONSULTA_CATALOGO_ELECTORAL } from "./catalogo";
import { useEleccionVista } from "./useEleccionVista";

const SIN_ELECCIONES: Eleccion[] = [];

/**
 * El catálogo electoral (`/api/catalogo`: periodos con su veredicto y capacidades, y el vocabulario),
 * que la consulta registra al llegar (`catalogo.ts`) para los rótulos y las capacidades. Quien pinta
 * algo que sale de él lo usa para repintar cuando llega.
 */
export function useCatalogoElectoral() {
  return useQuery({ enabled: electoralEncendido(), ...CONSULTA_CATALOGO_ELECTORAL });
}

/**
 * Las elecciones cargadas.
 *
 * `elecciones` son las de la JURISDICCIÓN ACTIVA (la de la elección que se está
 * mirando; `ES-CD` mientras no se sabe): es lo que listan la cinta del tiempo, la ficha
 * «Tiempo», las métricas entre elecciones y la comparación. Antes eran todas, y con el
 * Bundestag cargado mover la cinta a 2025 elegía la elección alemana y pintaba las
 * provincias vacías. `todas` son todas, para el selector de país de la ficha «Dato».
 *
 * Del dominio electoral (fase 2, E17): con él apagado no se pide nada y no hay ninguna elección.
 * Encendido se pide aunque no se mire una elección, porque el selector de elección y la cinta las
 * ofrecen desde cualquier dato.
 *
 * La lista sale del catálogo electoral (fase 5, P11; antes, de `/api/elections`): la misma petición
 * que trae las capacidades y los rótulos de cada elección (P5), así que nada de lo que se pinta con la
 * lista sale primero sin catálogo y cambia después. Si el catálogo falla, no hay lista (como cuando
 * fallaban las dos rutas).
 */
export function useElecciones() {
  const { data, isLoading } = useQuery({
    enabled: electoralEncendido(),
    // La misma consulta que la de las marcas de la cinta (`Dominio.consultaTiempo`).
    queryKey: CONSULTA_ELECCIONES.queryKey,
    queryFn: CONSULTA_ELECCIONES.queryFn,
    staleTime: CONSULTA_ELECCIONES.staleTime,
  });
  const catalogo = useCatalogoElectoral();
  const conCatalogo = catalogo.data !== undefined || catalogo.isError;
  const eleccionId = useEleccionVista();
  const todas = (conCatalogo ? data : undefined) ?? SIN_ELECCIONES;
  const cargando = isLoading || catalogo.isLoading;
  return useMemo(() => {
    const activa = todas.find((e) => e.id === eleccionId) ?? null;
    const jurisdiccion = jurisdiccionDe(activa);
    const elecciones = eleccionesDeJurisdiccion(todas, jurisdiccion);
    return {
      // La misma lista si no hay nada que filtrar (todas son de la jurisdicción).
      elecciones: elecciones.length === todas.length ? todas : elecciones,
      todas,
      activa,
      jurisdiccion,
      isLoading: cargando,
    };
  }, [todas, eleccionId, cargando]);
}

/**
 * Mantiene la vista coherente con la elección activa (tarea 12), montado una vez en el
 * Workbench. Cuando llega la fila de la elección —o cambia la elección—, fija el país de
 * sus circunscripciones y corrige lo que no puede pintar nada: un enlace o un escenario
 * con una elección de fuera y un nivel español, o una española por circunscripciones.
 *
 * Solo mientras se mira una elección (`useResultadoActivo`, ELL-50): con un indicador, la
 * elección que quedó en el estado no manda sobre la vista (con el Bundestag elegido y después un
 * indicador, ir a las provincias de España rebotaba a las circunscripciones alemanas). Al volver
 * a la elección, el efecto corre y la vista se corrige entonces.
 *
 * Espera a que el arranque haya aplicado la vista (`vistaUrlPendiente`): corregir antes
 * pisaría la del enlace que aún no se ha leído. El store es zustand, así que el `set`
 * dentro del efecto no es un estado de React que se realimente.
 */
export function useCoherenciaEleccion() {
  const { activa, isLoading } = useElecciones();
  const resultado = useResultadoActivo();
  const pendiente = useAppStore((s) => s.vistaUrlPendiente);
  const sincronizar = useAppStore((s) => s.sincronizarEleccion);
  // La vista que la corrección mira; con ella en las dependencias, un enlace que se
  // aplica después de que llegue la lista se corrige igual.
  const nivel = useAppStore((s) => s.nivel);
  const drillPath = useAppStore((s) => s.drillPath);
  // Y la jerarquía: qué niveles no son de una elección que se mira en su cartografía lo dice ella (la
  // rama de la raíz, `nivelesDeEleccion`), y llega después (la publica el mapa al montarse).
  const hierarchy = useAppStore((s) => s.hierarchy);
  useEffect(() => {
    if (pendiente || isLoading || !resultado) return;
    sincronizar(activa);
  }, [pendiente, isLoading, resultado, activa, sincronizar, nivel, drillPath, hierarchy]);
}
