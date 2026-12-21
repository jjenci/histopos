"use client";

// Las vistas guardadas por el usuario (tarea 15). Una vista guardada es una fila de
// `analysis.escenario` con `tipo = 'vista'` (migración 165) y un payload
// `{ schema, vistaGuardada }`: reutiliza la API de escenarios (crear, versionar, renombrar,
// borrar) y sus permisos de escritura. Es BD COMPARTIDA, sin propietario; la migración a
// `analysis.saved_view` con usuario es la de la tarea 23 (ver `docs/ux-workbench.md`,
// «Vistas»). Las guardadas antes de la 165 llevan aún la marca de entonces en `descripcion`:
// la descripción de una vista no se enseña.

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { SCHEMA_WORKSPACE } from "@/lib/store/workspaceSlice";
import type { VistaPaquete } from "@/lib/core/vistas";
import type { WorkspacePayload } from "@/lib/store/types";
import type { EscenarioResumen } from "@/lib/types";
import { fetchJSON } from "./useEscenarios";
import { medidasAGuardar } from "@/lib/core/medida";

/**
 * El payload que se guarda de una vista: solo la vista, sin análisis. Sus medidas, en la forma guardada
 * de siempre (las cruzadas con `eleccionId`; fase 5, P8c1).
 */
export function payloadDeVista(p: VistaPaquete): WorkspacePayload {
  return { schema: SCHEMA_WORKSPACE, vistaGuardada: medidasAGuardar(p) };
}

export function useVistasGuardadas() {
  const qc = useQueryClient();
  const key = ["escenarios", "vista"] as const;

  const list = useQuery({
    queryKey: key,
    queryFn: () => fetchJSON<EscenarioResumen[]>("/api/escenarios?tipo=vista"),
    staleTime: 30_000,
  });
  const invalidate = () => qc.invalidateQueries({ queryKey: ["escenarios"] });

  const guardar = useMutation({
    mutationFn: (v: { nombre: string; paquete: VistaPaquete }) =>
      fetchJSON<EscenarioResumen>("/api/escenarios", {
        method: "POST",
        body: JSON.stringify({
          nombre: v.nombre,
          tipo: "vista",
          payload: payloadDeVista({ ...v.paquete, nombre: v.nombre }),
        }),
      }),
    onSuccess: invalidate,
  });

  /** Sustituye el contenido de una vista guardada (una versión nueva de la misma fila). */
  const actualizar = useMutation({
    mutationFn: (v: { id: string; paquete: VistaPaquete }) =>
      fetchJSON<{ numero: number }>(`/api/escenarios/${v.id}/versiones`, {
        method: "POST",
        body: JSON.stringify({ payload: payloadDeVista(v.paquete) }),
      }),
    onSuccess: invalidate,
  });

  const renombrar = useMutation({
    mutationFn: (v: { id: string; nombre: string }) =>
      fetchJSON<EscenarioResumen>(`/api/escenarios/${v.id}`, {
        method: "PATCH",
        body: JSON.stringify({ nombre: v.nombre }),
      }),
    onSuccess: invalidate,
  });

  const borrar = useMutation({
    mutationFn: (id: string) => fetchJSON<{ ok: boolean }>(`/api/escenarios/${id}`, { method: "DELETE" }),
    onSuccess: invalidate,
  });

  return {
    vistas: list.data ?? [],
    cargando: list.isLoading,
    error: list.error as Error | null,
    guardar,
    actualizar,
    renombrar,
    borrar,
  };
}
