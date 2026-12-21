"use client";

// ─────────────────────────────────────────────────────────────────────────────
// Modo de reparto del ámbito de un grupo, resuelto en un solo sitio. El conmutador
// (Suma / Distrito único) vive en la pestaña Grupos, pero la ficha agregada que
// obedece a ese modo se pinta en el INSPECTOR: si cada uno derivase su reparto
// por su cuenta divergirían, que es exactamente lo que pasaba antes (el Inspector
// pasaba `reparto: undefined` y mostraba otros escaños que el panel).
//
// Desde la fase 5 (P7c) el «distrito único» es una OPERACIÓN del escenario sobre el
// agregado (`OperacionAgregado`) que construye el módulo electoral
// (`operacionDistritoUnico`) con la regla del escenario activo; la aplican, sin saber
// qué es, quienes componen grupos y fusiones. En «suma», ninguna.
// ─────────────────────────────────────────────────────────────────────────────

import { useMemo } from "react";
import { useAppStore } from "@/lib/store";
import { useVersionesResueltas } from "@/lib/query/useVersionesResueltas";
import type { OperacionAgregado } from "@/lib/core/agregado";
import { opsDe } from "@/lib/dominios/electoral/escenario";
import { operacionDistritoUnico } from "@/lib/dominios/electoral/rereparto";

/** La operación del reparto de los grupos con las reglas (método + umbral) del escenario activo; `null` = suma. */
export function useRepartoGrupo(): OperacionAgregado | null {
  const modo = useAppStore((s) => s.grupoReparto);
  const { activeVersion } = useVersionesResueltas();
  const ops = opsDe(activeVersion);
  const method = ops?.method;
  const umbralPct = ops?.umbralPct;
  return useMemo(
    () => (modo === "distrito_unico" ? operacionDistritoUnico(method, umbralPct) : null),
    [modo, method, umbralPct],
  );
}
