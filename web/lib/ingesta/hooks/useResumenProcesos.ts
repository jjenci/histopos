"use client";

import { useQuery } from "@tanstack/react-query";
import { mensajeDeError } from "@/lib/adminErroresCliente";
import type { ResumenProcesos } from "../tipos";

export const KEY_RESUMEN = ["ingesta", "procesos", "resumen"] as const;

/** Error con el nombre del problema, para que la UI distinga "faltan
 *  migraciones" de "la BD se cayó" sin parsear mensajes. */
export class ErrorIngesta extends Error {
  constructor(
    public readonly codigo: string,
    message: string,
  ) {
    super(message);
  }
}

async function getResumen(): Promise<ResumenProcesos> {
  const r = await fetch("/api/ingesta/procesos/resumen");
  if (!r.ok) {
    const j = await r.json().catch(() => ({}));
    throw new ErrorIngesta(j.error ?? `http_${r.status}`, mensajeDeError(j, r.status));
  }
  return r.json();
}

/**
 * Estado completo de la pantalla, refrescado solo.
 *
 * 15 s con jobs parados y 3 s cuando hay algo en vuelo: la pantalla tiene que
 * sentirse viva mientras corre una ingesta, y quedarse quieta el resto del
 * tiempo. `refetchIntervalInBackground: false` evita que veinte pestañas
 * olvidadas martilleen la BD toda la noche.
 */
export function useResumenProcesos() {
  return useQuery({
    queryKey: KEY_RESUMEN,
    queryFn: getResumen,
    staleTime: 2_000,
    refetchIntervalInBackground: false,
    refetchInterval: (q) => (q.state.data?.jobs_activos.length ? 3_000 : 15_000),
    retry: (intentos, error) =>
      // Sin migraciones no hay nada que reintentar: el mensaje es la respuesta.
      error instanceof ErrorIngesta && error.codigo === "esquema_pendiente"
        ? false
        : intentos < 2,
  });
}
