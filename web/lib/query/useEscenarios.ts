"use client";

// Escenarios-workspace en BD: lista + CRUD + versiones sobre
// /api/escenarios. La captura/hidratación del store la hace workspaceSlice
// (capturarWorkspace/aplicarWorkspace); aquí solo viaja el payload.

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { EscenarioConPayload, EscenarioResumen } from "@/lib/types";
import { errorHttp } from "@/lib/query/errorHttp";
import { localeDelDocumento, t } from "@/lib/i18n";

export async function fetchJSON<T>(url: string, init?: RequestInit): Promise<T> {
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
 * Cabecera + payload de una versión concreta de un escenario (o la actual).
 * Fuera del hook porque quien resuelve un enlace `?e=&v=` al arrancar no quiere
 * de paso la lista entera de escenarios.
 */
export function cargarEscenario(id: string, numero?: number) {
  return fetchJSON<EscenarioConPayload>(
    `/api/escenarios/${id}${numero ? `?v=${numero}` : ""}`,
  );
}

export function useEscenarios() {
  const qc = useQueryClient();
  // La lista es la de ESCENARIOS (`tipo = 'escenario'`): las vistas guardadas (tarea 15)
  // viven en la misma tabla pero tienen su propio hook y su propia lista (`useVistasGuardadas`).
  const key = ["escenarios", "escenario"] as const;

  const list = useQuery({
    queryKey: key,
    queryFn: () => fetchJSON<EscenarioResumen[]>("/api/escenarios?tipo=escenario"),
    staleTime: 30_000,
  });

  const invalidate = () => qc.invalidateQueries({ queryKey: ["escenarios"] });

  const create = useMutation({
    mutationFn: (v: { nombre: string; descripcion?: string | null; payload: unknown }) =>
      fetchJSON<EscenarioResumen>("/api/escenarios", {
        method: "POST",
        body: JSON.stringify({ ...v, tipo: "escenario" }),
      }),
    onSuccess: invalidate,
  });

  const saveVersion = useMutation({
    mutationFn: (v: { id: string; payload: unknown }) =>
      fetchJSON<{ numero: number }>(`/api/escenarios/${v.id}/versiones`, {
        method: "POST",
        body: JSON.stringify({ payload: v.payload }),
      }),
    onSuccess: invalidate,
  });

  const rename = useMutation({
    mutationFn: (v: { id: string; nombre: string }) =>
      fetchJSON<EscenarioResumen>(`/api/escenarios/${v.id}`, {
        method: "PATCH",
        body: JSON.stringify({ nombre: v.nombre }),
      }),
    onSuccess: invalidate,
  });

  const remove = useMutation({
    mutationFn: (id: string) =>
      fetchJSON<{ ok: boolean }>(`/api/escenarios/${id}`, { method: "DELETE" }),
    onSuccess: invalidate,
  });

  /** Trae cabecera + payload de una versión concreta (o la actual). */
  const cargar = cargarEscenario;

  return {
    escenarios: list.data ?? [],
    loading: list.isLoading,
    error: list.error as Error | null,
    create,
    saveVersion,
    rename,
    remove,
    cargar,
  };
}
