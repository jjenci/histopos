"use client";

// Ámbitos guardados en BD (Fase 4, paso 4). Unifica la persistencia de cualquier
// `Ambito` con nombre —grupo virtual o CCAA canónica— sobre el MISMO camino
// `saved_view` kind='group' (un grupo es un ámbito virtual). Capa fina sobre
// `useSavedViews('group')` que mapea el payload a `AmbitoPayload` (tolerando el
// formato antiguo `{color, codigos}`).

import { useMemo } from "react";
import { useSavedViews } from "./useSavedViews";
import { readAmbitoPayload, type AmbitoPayload } from "@/lib/core/ambito";

export interface SavedAmbito {
  id: string;
  label: string;
  ambito: AmbitoPayload;
}

export function useSavedAmbitos() {
  const sv = useSavedViews("group");

  const ambitos: SavedAmbito[] = useMemo(
    () =>
      sv.views
        .map((v) => {
          const ambito = readAmbitoPayload(v.payload);
          return ambito ? { id: v.id, label: v.label, ambito } : null;
        })
        .filter((a): a is SavedAmbito => a !== null),
    [sv.views],
  );

  return {
    ambitos,
    loading: sv.loading,
    error: sv.error,
    create: (label: string, payload: AmbitoPayload) => sv.create.mutateAsync({ label, payload }),
    remove: (id: string) => sv.remove.mutateAsync(id),
    saving: sv.create.isPending,
    removing: sv.remove.isPending,
  };
}
