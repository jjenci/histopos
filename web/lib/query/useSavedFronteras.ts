"use client";

// Vistas de detalle guardadas en BD (frontera de detalle / niveles mixtos — paso 3).
// Capa fina sobre `useSavedViews("frontera")`. La forma del payload (la vieja, con códigos sueltos,
// y la nueva, con la clave de cada ubicación y su nivel) y su traducción a lo que recibe
// `setFrontera` viven en `lib/core/fronteraGuardada.ts` (fase 7, NIV-70); aquí solo se
// persisten/recuperan.

import { useMemo } from "react";
import { useSavedViews } from "./useSavedViews";
import { leerFronteraGuardada, type FronteraGuardada, type FronteraGuardadaV2 } from "@/lib/core/fronteraGuardada";

export interface SavedFrontera {
  id: string;
  label: string;
  payload: FronteraGuardada;
}

export function useSavedFronteras() {
  const sv = useSavedViews("frontera");

  const fronteras: SavedFrontera[] = useMemo(
    () => sv.views.map((v) => ({ id: v.id, label: v.label, payload: leerFronteraGuardada(v.payload) })),
    [sv.views],
  );

  return {
    fronteras,
    loading: sv.loading,
    error: sv.error,
    create: (label: string, payload: FronteraGuardadaV2) => sv.create.mutateAsync({ label, payload }),
    remove: (id: string) => sv.remove.mutateAsync(id),
    saving: sv.create.isPending,
    removing: sv.remove.isPending,
  };
}
