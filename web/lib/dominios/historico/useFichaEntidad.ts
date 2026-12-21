"use client";

import { useQuery } from "@tanstack/react-query";
import { useLocale } from "@/lib/i18n/navegacion";
import type { Locale } from "@/lib/i18n";
import { errorHttp } from "@/lib/query/errorHttp";
import type { PaginaFaceta } from "@/lib/agentes/tipos";
import { fichaDesdeFacetas, urlResolverHist, urlsFichaEntidad, urnDeClave, type FichaEntidadHist } from "./fichaEntidad";

/** Lo que no es de ninguna entidad: un 404 no es un error que reintentar. */
const NO_HAY = Symbol("no-hay");

async function pedir<T>(url: string, fetchFn: typeof fetch): Promise<T | typeof NO_HAY> {
  const r = await fetchFn(url);
  if (r.status === 404) return NO_HAY;
  if (!r.ok) throw errorHttp(r.status);
  return r.json() as Promise<T>;
}

/**
 * La ficha de una entidad para el Inspector, de la ficha única de agentes: el urn de su entidad (la
 * clave `id:N` del mapa tal cual; un ISO-3 o una grafía vieja, `Q…`, `ohm:…`, por
 * `/api/agentes/resolver` en la fecha del mapa) y sus tres facetas en esa fecha. `null` si el código
 * no es de ninguna entidad o la entidad no tiene nada en `hist.*`.
 */
export async function cargarFichaEntidad(
  codigo: string,
  asOf: string | null,
  locale: Locale = "es",
  fetchFn: typeof fetch = fetch,
): Promise<FichaEntidadHist | null> {
  let urn = urnDeClave(codigo);
  if (!urn) {
    const r = await pedir<{ urn?: string }>(urlResolverHist(codigo, asOf), fetchFn);
    if (r === NO_HAY || !r.urn) return null;
    urn = r.urn;
  }
  const urls = urlsFichaEntidad(urn, asOf, locale);
  const [ficha, cronologia, relaciones] = await Promise.all([
    pedir<PaginaFaceta>(urls.ficha, fetchFn),
    pedir<PaginaFaceta>(urls.cronologia, fetchFn),
    pedir<PaginaFaceta>(urls.relaciones, fetchFn),
  ]);
  if (ficha === NO_HAY || cronologia === NO_HAY || relaciones === NO_HAY) return null;
  return fichaDesdeFacetas(ficha.filas, cronologia.filas, relaciones.filas);
}

/**
 * La ficha de una entidad, pedida solo cuando alguien la mira.
 *
 * `enabled` la ata a que quien la pide esté activo (la cartografía histórica con una ubicación
 * enfocada, o un país enfocado): sin eso no hay ficha que pedir, y el mapa mundial pasa el cursor
 * por doscientos países en un gesto.
 *
 * `asOf` es el año del mapa: con él la ficha trae de quién dependía la entidad, qué dependía de ella
 * y sus alianzas en esa fecha, y se desempata un código que fue de dos entidades (`YUG`).
 */
export function useFichaEntidad(codigo: string | null, activo: boolean, asOf: string | null = null) {
  const locale = useLocale();
  const { data, isLoading } = useQuery({
    enabled: activo && !!codigo,
    // El año va en la clave: las relaciones políticas de la ficha son las de esa fecha.
    queryKey: ["hist", "ficha-entidad", codigo, asOf, locale],
    queryFn: () => cargarFichaEntidad(codigo as string, asOf, locale),
    staleTime: Infinity,
    retry: false,
  });
  return { ficha: data ?? null, cargando: isLoading };
}
