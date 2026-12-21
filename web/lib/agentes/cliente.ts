// Acceso desde el navegador a /api/agentes/**. Sin `lib/db`: es código de cliente.

import type { Locale } from "@/lib/i18n";
import { filtrosAParams, type FiltrosAgentes } from "./filtros";
import type { FichaAgente, PaginaAgentes, PaginaFaceta, TipoAgente, TipoRelacionAgente } from "./tipos";
import { urnAPath } from "./urn";

async function pedir<T>(url: string): Promise<T> {
  const r = await fetch(url);
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw Object.assign(new Error(j.message ?? `HTTP ${r.status}`), { codigo: j.error, status: r.status });
  return j as T;
}

export function getTipos(): Promise<TipoAgente[]> {
  return pedir("/api/agentes/tipos");
}

export function getTiposRelacion(): Promise<TipoRelacionAgente[]> {
  return pedir("/api/agentes/relaciones/tipos");
}

export function getLista(
  tipo: string,
  f: Partial<FiltrosAgentes>,
  cursor?: string | null,
  locale: Locale = "es",
): Promise<PaginaAgentes> {
  const p = filtrosAParams(f);
  p.set("tipo", tipo);
  if (locale === "en") p.set("lang", "en");
  if (cursor) p.set("cursor", cursor);
  return pedir(`/api/agentes?${p}`);
}

/** Del par (nivel, código) con el que el mapa nombra una ubicación al urn de su
 *  agente. Lo usan el puente `/explorador/ir` y la pestaña JSON del panel. */
export function resolverAgente(nivel: string, codigo: string): Promise<{ urn: string }> {
  return pedir(`/api/agentes/resolver?nivel=${encodeURIComponent(nivel)}&codigo=${encodeURIComponent(codigo)}`);
}

export function getFicha(urn: string, f: Partial<FiltrosAgentes>): Promise<FichaAgente> {
  const p = filtrosAParams(f);
  const q = p.toString();
  return pedir(`/api/agentes/${urnAPath(urn)}${q ? `?${q}` : ""}`);
}

export function getFaceta(
  urn: string,
  faceta: string,
  f: Partial<FiltrosAgentes>,
  extra: { cursor?: string | null; serie?: string | null; limite?: number } = {},
): Promise<PaginaFaceta> {
  const p = filtrosAParams(f);
  if (extra.cursor) p.set("cursor", extra.cursor);
  if (extra.serie) p.set("serie", extra.serie);
  if (extra.limite) p.set("limite", String(extra.limite));
  const q = p.toString();
  return pedir(`/api/agentes/${urnAPath(urn)}/${encodeURIComponent(faceta)}${q ? `?${q}` : ""}`);
}

/** URL del GeoJSON de una frontera, para abrirlo o descargarlo. */
export function urlGeometria(urn: string, id: string | number, completa = false): string {
  return `/api/agentes/${urnAPath(urn)}/geometrias?id=${id}${completa ? "&completa=1" : ""}`;
}
