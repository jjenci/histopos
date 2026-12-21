"use client";

import { useMemo } from "react";
import { useAppStore } from "@/lib/store";
import { useHierarchy } from "@/lib/query/useHierarchy";
import { selectAmbito, selectAncestor } from "@/lib/store/selectors";
import type { AmbitoRef } from "@/lib/core/ambitoPeticion";

/**
 * El ÁMBITO en el que se está: el ancestro más profundo del `drillPath`, con su nivel
 * a cuestas, o `null` en la raíz (se mira todo). Combina el camino de drill (genérico)
 * con la jerarquía data-driven; mientras la jerarquía no haya cargado, el orden por
 * profundidad no resuelve y el ámbito es `null`.
 *
 * Sustituye a `useAncestorScopes`, que lo servía partido en dos roles fijos de España
 * (`clipScope` = la CCAA que recorta, `fetchScope` = la provincia que acota) colgando
 * de una constante `CHOROPLETH_BASE`. `ancestroDe` queda para el chrome que de verdad
 * habla de un nivel concreto y lo dice.
 */
export function useAmbito(): {
  ambito: AmbitoRef | null;
  /** El ancestro del drill a un nivel CONCRETO, pedido por su nombre. */
  ancestroDe: (nivel: string) => string | null;
} {
  const { hierarchy } = useHierarchy();
  const drillPath = useAppStore((s) => s.drillPath);
  return useMemo(
    () => ({
      ambito: selectAmbito({ drillPath }, hierarchy),
      ancestroDe: (nivel: string) => selectAncestor({ drillPath }, nivel),
    }),
    [drillPath, hierarchy],
  );
}
