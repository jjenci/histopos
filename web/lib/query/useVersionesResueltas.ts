"use client";

import { useMemo } from "react";
import { useAppStore } from "@/lib/store";
import type { VersionEscenario, VersionId } from "@/lib/core/escenario";

export interface VersionesResueltas {
  /** Escenario activo, ya colgado del global si lo hay. `null` = Real sin global. */
  activeVersion: VersionEscenario | null;
  /** Escenario GLOBAL activo (raíz bajo toda cadena local), o `null`. */
  globalVersion: VersionEscenario | null;
  /** Todos los escenarios por id, cada local-raíz ya reescrito para colgar del global. */
  versionsById: Map<string, VersionEscenario>;
}

/**
 * Punto ÚNICO de composición de la cadena de escenarios.
 *
 * Un escenario GLOBAL (transformación sobre TODAS las elecciones; un Bloque aplicado es
 * un global cuyas ops son fusiones, ver `aplicarClasificacionGlobal`) se compone como
 * RAÍZ bajo cualquier escenario local. Para que la recursión de `resolveScenario`
 * resuelva `bruto → global → local(padre) → local(hijo)`, cada local que aún se construye
 * sobre los datos reales (la raíz de su cadena) se reescribe para derivar del global.
 *
 * Esta reescritura vivía solo dentro de `useTerritoryData`, así que quien recomponía
 * `versionsById` por su cuenta —mapa, inspector, grupos y el popover de linaje— resolvía
 * una cadena DISTINTA de la que pintó el número en cuanto había un Bloque aplicado.
 * Todos leen de aquí.
 */
export function resolverVersiones(
  simVersions: VersionEscenario[],
  activeVersionId: VersionId,
  activeGlobalVersionId: string | null,
): VersionesResueltas {
  const globalVersion = activeGlobalVersionId
    ? (simVersions.find((v) => v.id === activeGlobalVersionId) ?? null)
    : null;

  // Solo se toca el escenario que se construye sobre los datos reales; los ya derivados y
  // el propio global se dejan intactos.
  const conBaseGlobal = (v: VersionEscenario): VersionEscenario =>
    !globalVersion || v.ambito === "global" || v.base.kind !== "real"
      ? v
      : { ...v, base: { kind: "escenario", parentId: globalVersion.id } };

  // Para Real (`null`) todo es identidad SALVO que haya un global activo: entonces
  // Real = el global (aplicado sobre el bruto de la elección).
  const local = activeVersionId === "real" ? null : (simVersions.find((v) => v.id === activeVersionId) ?? null);

  return {
    activeVersion: local ? conBaseGlobal(local) : globalVersion,
    globalVersion,
    versionsById: new Map(simVersions.map((v) => [v.id, conBaseGlobal(v)])),
  };
}

/** Envoltorio de store de {@link resolverVersiones}. Memoizado por identidad del array. */
export function useVersionesResueltas(): VersionesResueltas {
  const activeVersionId = useAppStore((s) => s.activeVersionId);
  const activeGlobalVersionId = useAppStore((s) => s.activeGlobalVersionId);
  const simVersions = useAppStore((s) => s.simVersions);

  return useMemo(
    () => resolverVersiones(simVersions, activeVersionId, activeGlobalVersionId),
    [simVersions, activeVersionId, activeGlobalVersionId],
  );
}
