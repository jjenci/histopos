"use client";

import { useMemo } from "react";
import { useAppStore } from "@/lib/store";
import { CARTOGRAFIA_ELECTORAL } from "./cartografia";
import { useVersionesResueltas, type VersionesResueltas } from "@/lib/query/useVersionesResueltas";
import { useResultadoActivo } from "./useResultadoActivo";
import { operacionSimulacion, type OperacionSimulacion } from "./simulacion";

/**
 * El escenario que se resuelve sobre lo que se mira, la cadena de la que cuelga y la SIMULACIÓN como
 * operación (`operacion`, fase 5, P7b): lo que el módulo registra en el resolvedor general
 * (`useEscenarioResuelto`) y leen todos los lectores. `null` = nada que simular.
 */
export type EscenarioEfectivo = Pick<VersionesResueltas, "activeVersion" | "versionsById"> & {
  operacion: OperacionSimulacion | null;
};

/**
 * El escenario que se RESUELVE sobre lo que se mira (ELL-98): el activo, con su cadena
 * (`useVersionesResueltas`, el punto único de la cadena), solo si se mira el resultado de una
 * elección (`useResultadoActivo`) y en la escalera de la vista española. Si no, `activeVersion`
 * es `null` (y la operación, `null`): lo que se pinta se queda en el dato real.
 *
 *  · Fuera del electoral no hay simulación que resolver: el desglose o un ámbito no pueden
 *    contar algo simulado bajo la coropleta de un indicador.
 *  · En las circunscripciones de una elección de fuera tampoco: sin regla de reparto modelada no
 *    hay simulación, y una global (swing, trasvases) no se aplica a siglas de otro país.
 *
 * Es el criterio ÚNICO: antes lo copiaban el punto único (`useTerritoryData`), el desglose
 * (`useUbicacionesInferiores`) y los miembros de fuera del nivel (`useMiembrosExternos`), cada uno
 * a su manera (el desglose y los miembros no miraban las circunscripciones, y podían aplicar una
 * simulación que el mapa no aplicaba).
 *
 * `nivel`: el de la coordenada que se resuelve (la B de una comparación por ubicación tiene el
 * suyo); por defecto, el de la vista.
 */
export function useEscenarioEfectivo(nivel?: string): EscenarioEfectivo {
  const resultado = useResultadoActivo();
  const nivelVista = useAppStore((s) => s.nivel);
  const { activeVersion, versionsById } = useVersionesResueltas();
  const aplica = resultado && (nivel ?? nivelVista) !== CARTOGRAFIA_ELECTORAL.nivel;
  const version = aplica ? activeVersion : null;
  const operacion = useMemo(() => operacionSimulacion(version, versionsById), [version, versionsById]);
  return { activeVersion: version, versionsById, operacion };
}
