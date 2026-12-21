"use client";

// Datos de /admin/territorios en el cliente: lecturas con React Query (clave raíz
// "territorios", que toda escritura invalida) y la selección en la URL.

import { useCallback, useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import { useSearchParams } from "next/navigation";
import { usePathname, useRouter } from "@/lib/i18n/navegacion";
import { hoy, type Cartografia } from "@/lib/core/territorios";
import { mensajeDeError } from "@/lib/adminErroresCliente";
import type { FichaGestion, NodoArbol, ResultadoBusquedaEntidad, FuenteJerarquia } from "@/lib/territorios/consulta";

export async function getJSON<T>(url: string): Promise<T> {
  const r = await fetch(url);
  if (!r.ok) {
    const j = await r.json().catch(() => ({}));
    throw new Error(mensajeDeError(j, r.status));
  }
  return r.json();
}

export async function enviar<T>(url: string, method: string, body?: unknown): Promise<T> {
  const r = await fetch(url, {
    method,
    headers: body !== undefined ? { "Content-Type": "application/json" } : undefined,
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(mensajeDeError(j, r.status));
  return j as T;
}

export const API = "/api/admin/territorios";

export function useFicha(id: number | null, fecha: string) {
  return useQuery({
    queryKey: ["territorios", "ficha", id, fecha],
    queryFn: () => getJSON<FichaGestion>(`${API}/entidades/${id}?fecha=${fecha}`),
    enabled: id != null,
  });
}

export interface Fuentes {
  jerarquia: FuenteJerarquia[];
  frontera: string[];
  /** El catálogo de cartografías (`geo.cartografia`): nombre y orden de las fuentes. */
  cartografias: Cartografia[];
  disponible: boolean;
}

export function useFuentes(fecha: string) {
  return useQuery({
    queryKey: ["territorios", "fuentes", fecha],
    queryFn: () => getJSON<Fuentes>(`${API}/fuentes?fecha=${fecha}`),
    staleTime: 5 * 60 * 1000,
  });
}

export function useArbol(padre: number | null, fuente: string | null, fecha: string, enabled = true) {
  return useQuery({
    queryKey: ["territorios", "arbol", padre, fuente, fecha],
    queryFn: () =>
      getJSON<{ nodos: NodoArbol[]; truncado: boolean }>(
        `${API}/arbol?fuente=${encodeURIComponent(fuente!)}&fecha=${fecha}${padre != null ? `&padre=${padre}` : ""}`,
      ),
    enabled: enabled && !!fuente,
  });
}

export function useBuscar(q: string) {
  const t = q.trim();
  return useQuery({
    queryKey: ["territorios", "buscar", t],
    queryFn: () => getJSON<ResultadoBusquedaEntidad[]>(`${API}/buscar?q=${encodeURIComponent(t)}&limite=30`),
    enabled: t.length >= 2,
    staleTime: 30_000,
  });
}

// ── Selección en la URL ─────────────────────────────────────────────────────

export interface Seleccion {
  /** Entidad seleccionada (`?e=`). */
  entidad: number | null;
  /** Fuente de jerarquía pedida (`?f=`); la efectiva depende de la entidad. */
  fuente: string | null;
  /** Fecha de consulta (`?d=`), hoy por defecto. */
  fecha: string;
  /** Ubicación del mapa por abrir (`?nivel=&codigo=`, el enlace del clic derecho): se resuelve a su entidad. */
  ir: { nivel: string; codigo: string } | null;
  seleccionar: (id: number | null) => void;
  setFuente: (f: string) => void;
  setFecha: (d: string) => void;
  /** Query string actual (para conservar la selección al cambiar de pestaña). */
  qs: string;
}

/**
 * La entidad, la fuente y la fecha viven en la URL: una ficha se puede enlazar y
 * las pestañas Entidades/Fronteras comparten selección sin estado global.
 */
export function useSeleccion(): Seleccion {
  const sp = useSearchParams();
  const router = useRouter();
  const pathname = usePathname();
  const e = Number(sp.get("e"));
  const entidad = Number.isInteger(e) && e > 0 ? e : null;
  const fuente = sp.get("f");
  const irNivel = sp.get("nivel");
  const irCodigo = sp.get("codigo");
  const d = sp.get("d");
  const fecha = d && /^\d{4}-\d{2}-\d{2}$/.test(d) ? d : hoy();

  const poner = useCallback(
    (cambios: Record<string, string | null>) => {
      const p = new URLSearchParams(sp.toString());
      for (const [k, v] of Object.entries(cambios)) {
        if (v == null || v === "") p.delete(k);
        else p.set(k, v);
      }
      const s = p.toString();
      router.replace(s ? `${pathname}?${s}` : pathname, { scroll: false });
    },
    [sp, router, pathname],
  );

  return useMemo(
    () => ({
      entidad,
      fuente,
      fecha,
      ir: irNivel && irCodigo ? { nivel: irNivel, codigo: irCodigo } : null,
      seleccionar: (id) => poner({ e: id == null ? null : String(id), nueva: null, nivel: null, codigo: null }),
      setFuente: (f) => poner({ f }),
      setFecha: (dd) => poner({ d: dd === hoy() ? null : dd }),
      qs: sp.toString(),
    }),
    [entidad, fuente, fecha, irNivel, irCodigo, poner, sp],
  );
}
