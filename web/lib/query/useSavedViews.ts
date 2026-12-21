"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { SavedView, SavedViewKind } from "@/lib/types";
import { errorHttp } from "@/lib/query/errorHttp";
import { medidasAGuardar } from "@/lib/core/medida";
import { localeDelDocumento, t } from "@/lib/i18n";

async function fetchJSON<T>(url: string, init?: RequestInit): Promise<T> {
  const r = await fetch(url, {
    ...init,
    headers: { "Content-Type": "application/json", ...(init?.headers ?? {}) },
  });
  if (!r.ok) {
    if (r.status === 401) throw new Error(t("datos.http.sinSesion", undefined, localeDelDocumento()));
    throw errorHttp(r.status, url);
  }
  return r.json();
}

/**
 * Vistas guardadas en BD (queries o grupos) para un `kind` dado, con mutaciones
 * de crear/actualizar/borrar. Invalida la lista tras cada mutación.
 */
export function useSavedViews(kind: SavedViewKind) {
  const qc = useQueryClient();
  const key = ["saved-views", kind] as const;

  const list = useQuery({
    queryKey: key,
    queryFn: () => fetchJSON<SavedView[]>(`/api/saved-views?kind=${kind}`),
    staleTime: 30_000,
  });

  const invalidate = () => qc.invalidateQueries({ queryKey: key });

  const create = useMutation({
    mutationFn: (v: { label: string; payload: unknown }) =>
      fetchJSON<SavedView>("/api/saved-views", {
        method: "POST",
        // Las medidas, en su forma guardada de siempre (las cruzadas con `eleccionId`; fase 5, P8c1).
        body: JSON.stringify({ kind, label: v.label, payload: medidasAGuardar(v.payload) }),
      }),
    onSuccess: invalidate,
  });

  const update = useMutation({
    mutationFn: (v: { id: string; label: string; payload: unknown }) =>
      fetchJSON<SavedView>(`/api/saved-views/${v.id}`, {
        method: "PATCH",
        body: JSON.stringify({ label: v.label, payload: medidasAGuardar(v.payload) }),
      }),
    onSuccess: invalidate,
  });

  const remove = useMutation({
    mutationFn: (id: string) =>
      fetchJSON<{ ok: boolean }>(`/api/saved-views/${id}`, { method: "DELETE" }),
    onSuccess: invalidate,
  });

  return {
    views: list.data ?? [],
    loading: list.isLoading,
    error: list.error as Error | null,
    create,
    update,
    remove,
  };
}
