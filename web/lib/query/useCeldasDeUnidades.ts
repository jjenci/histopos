"use client";

/**
 * LAS CELDAS DE UNA LENTE QUE PINTA POR UNIDAD (generalización, fase 6, H7; `DescriptorLente.deUnidades`):
 * una medida categórica en unas unidades (sus tokens, `unidadesDeGeom`) y en una fecha, por `/api/datos`
 * con `u=`, `regla=vigente` y, en /en, `lang=en`. Trocea en lotes de `MAX_UBICACIONES` ordenados (el mismo
 * conjunto da las mismas URL y la caché se reutiliza al volver a un año). El ámbito y la cartografía de la petición son los del dato de la vista
 * (`useDondePedir`): las ubicaciones de `u=` no se filtran por ellos.
 */

import { useMemo } from "react";
import { useQueries, type UseQueryResult } from "@tanstack/react-query";
import { MAX_UBICACIONES, urlDatos, type RespuestaDatos } from "@/lib/core/datos";
import type { LenteDeUnidades } from "@/lib/core/medida";
import { celdasDeUnidades, type CeldaDeUnidad } from "@/lib/core/unidadesDeLente";
import { useAppStore } from "@/lib/store";
import { useLocale } from "@/lib/i18n/navegacion";
import { errorHttp } from "@/lib/query/errorHttp";
import { ubicacionesRechazadas, useDondePedir, useNivelDelDato } from "@/lib/query/useIndicadorData";

export interface CeldasDeUnidades {
  /** Por token de unidad. */
  porToken: ReadonlyMap<string, CeldaDeUnidad>;
  cargando: boolean;
  error: Error | null;
}

const SIN_CELDAS: ReadonlyMap<string, CeldaDeUnidad> = new Map();

// A nivel de módulo: con una función estable, React Query solo recombina cuando cambia alguna
// respuesta, y el mapa no recalcula colores en cada render.
function combinar(rs: UseQueryResult<ReadonlyMap<string, CeldaDeUnidad>>[]): CeldasDeUnidades {
  const porToken = new Map<string, CeldaDeUnidad>();
  for (const r of rs) for (const [k, c] of r.data ?? []) porToken.set(k, c);
  return {
    porToken: porToken.size > 0 ? porToken : SIN_CELDAS,
    cargando: rs.some((r) => r.isLoading),
    error: (rs.find((r) => r.error)?.error as Error | undefined) ?? null,
  };
}

/** Lo que hace falta para pedir unas unidades, sin ellas. */
export interface PeticionUnidades {
  indicador: string;
  fecha: string;
  ambito: string;
  cartografia: string;
  lang?: "en";
}

/** La URL de `/api/datos` de unas unidades en una fecha (`AAAA-MM-DD`). */
export function urlDeUnidades(p: PeticionUnidades, tokens: readonly string[]): string {
  return urlDatos({
    medidas: [{ indicador: p.indicador }],
    ambito: p.ambito,
    cartografia: p.cartografia,
    ubicaciones: tokens,
    eje: { tipo: "corte", tiempo: { anio: Number(p.fecha.slice(0, 4)), instante: p.fecha } },
    regla: "vigente",
    ...(p.lang ? { lang: p.lang } : {}),
  });
}

/** Los lotes de unas unidades: ordenadas y de `MAX_UBICACIONES` en `MAX_UBICACIONES`. */
export function lotesDeUnidades(tokens: readonly string[]): string[][] {
  const orden = [...new Set(tokens)].sort();
  const out: string[][] = [];
  for (let i = 0; i < orden.length; i += MAX_UBICACIONES) out.push(orden.slice(i, i + MAX_UBICACIONES));
  return out;
}

/**
 * Las celdas de un lote. Una unidad sin nivel del dato no tumba el lote (el servidor la sirve por entidad
 * si su medida sabe, o la deja sin celda: `sirveSinPosicion`, fase 6, H7). Si aun así el servidor rechaza
 * el lote por alguna unidad (un 400 o un 404 que la nombra: una que no existe), se quitan las nombradas y
 * se pide el resto. Un error que no nombra a ninguna se queda sin celdas.
 */
export async function pedirUnidades(p: PeticionUnidades, lote: readonly string[]): Promise<Map<string, CeldaDeUnidad>> {
  let tokens = [...lote];
  while (tokens.length > 0) {
    const r = await fetch(urlDeUnidades(p, tokens));
    if (r.ok) return celdasDeUnidades((await r.json()) as RespuestaDatos);
    if (r.status !== 400 && r.status !== 404) throw errorHttp(r.status);
    let motivo = "";
    try {
      const j = (await r.json()) as { message?: unknown } | null;
      motivo = typeof j?.message === "string" ? j.message : "";
    } catch {
      motivo = "";
    }
    const malas = ubicacionesRechazadas(motivo, tokens);
    if (malas.length === 0) return new Map();
    tokens = tokens.filter((t) => !malas.includes(t));
  }
  return new Map();
}

/** La medida de la lente en las unidades `tokens` en `fecha`; nada sin lente o sin fecha. */
export function useCeldasDeUnidades(lente: LenteDeUnidades | null, tokens: readonly string[], fecha: string | null): CeldasDeUnidades {
  const locale = useLocale();
  const nivel = useAppStore((s) => s.nivel);
  const dato = useNivelDelDato(nivel);
  const donde = useDondePedir(dato.nivel);
  const pedidas = useMemo(() => {
    if (!lente || !fecha || tokens.length === 0 || !donde || donde === "vieja") return [];
    const p: PeticionUnidades = {
      indicador: lente.indicador,
      fecha,
      ambito: donde.ambito,
      cartografia: donde.cartografia,
      ...(locale === "en" ? { lang: "en" as const } : {}),
    };
    return lotesDeUnidades(tokens).map((lote) => ({ url: urlDeUnidades(p, lote), pedir: () => pedirUnidades(p, lote) }));
  }, [lente, tokens, fecha, donde, locale]);
  return useQueries({
    queries: pedidas.map(({ url, pedir }) => ({
      // Su propia clave: lo guardado son las celdas, no la respuesta de `/api/datos`.
      queryKey: ["celdasDeUnidades", url] as const,
      queryFn: pedir,
      staleTime: Infinity,
      retry: 1,
    })),
    combine: combinar,
  });
}
