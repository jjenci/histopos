"use client";

// ─────────────────────────────────────────────────────────────────────────────
// Lo que encuentra el buscador universal (generalización, fase 3, C12c): ubicaciones e indicadores.
//
//   - LAS UBICACIONES, de la búsqueda general de `/api/ubicaciones?q=` (sin ámbito: el mundo y los
//     ámbitos con cartografía propia, `lib/territorios/ubicaciones.ts`), cada una con su clave, su
//     nombre, su código, su profundidad, la etiqueta de su nivel y su camino de antepasados por su
//     entidad canónica: con eso se abre (`lib/vista/abrirUbicacion.ts`). Ya ordenadas.
//   - LOS INDICADORES, del catálogo que ya tiene el cliente (`consultaCatalogo`, la misma caché que el
//     gestor de datos): los que casan por su nombre (en otro idioma, también por el traducido) o
//     empiezan por su código.
//   - EL ORDEN, el de siempre: el código exacto, lo que empieza por lo escrito y, a igualdad, las
//     ubicaciones en su orden y después los indicadores por su nombre. Como mucho `LIMITE_BUSCADOR`.
// ─────────────────────────────────────────────────────────────────────────────

import { useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import type { IndicadorDisponible } from "@/lib/types";
import type { Antepasado, RespuestaUbicaciones } from "@/lib/territorios/ubicaciones";
import { etiquetaCatalogo, etiquetaUnidad } from "@/lib/i18n/catalogo";
import type { Locale } from "@/lib/i18n";
import { useLocale } from "@/lib/i18n/navegacion";
import { errorHttp } from "@/lib/query/errorHttp";
import { consultaCatalogo } from "@/lib/query/useIndicadores";
import { PROFUNDIDAD_PAIS, esClaveEntidad } from "@/lib/core/clave";
import { etiquetaGenericaDivision } from "@/lib/core/hierarchy";

/** Resultados como mucho (el tope de siempre). */
export const LIMITE_BUSCADOR = 20;
/** Lo escrito con menos caracteres no consulta (lo mismo exige la ruta). */
export const MINIMO_BUSCADOR = 2;

/** Una ubicación hallada (`/api/ubicaciones?q=`). */
export interface UbicacionHallada {
  tipo: "ubicacion";
  clave: string;
  nombre: string;
  codigo: string | null;
  profundidad: number;
  /** La etiqueta de su nivel servida (`null`: sin una curada). */
  etiqueta: string | null;
  /** Sus antepasados, de arriba abajo, sin ella. */
  camino: Antepasado[];
  exacto: boolean;
  prefijo: boolean;
}

/** Un indicador hallado en el catálogo. */
export interface IndicadorHallado {
  tipo: "indicador";
  codigo: string;
  /** Su nombre en español (se traduce al pintarlo). */
  nombre: string;
  /** Su unidad, en el idioma. */
  detalle: string | null;
  exacto: boolean;
  prefijo: boolean;
}

export type ResultadoBusqueda = UbicacionHallada | IndicadorHallado;

/** Sin acentos ni mayúsculas: la ñ, la ç o la ã se pliegan como en `geo.plegar`. */
export const plegar = (t: string) => t.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();

const COLACION = new Intl.Collator("es");

/**
 * Los indicadores del catálogo que casan con `q`: por su nombre (contiene lo escrito, sin acentos; en
 * otro idioma también el traducido) o porque su código empieza por lo escrito. Ordenados por (código
 * exacto, nombre que empieza por lo escrito, nombre en español). Pura.
 */
export function buscarIndicadores(lista: readonly IndicadorDisponible[], q: string, locale: Locale): IndicadorHallado[] {
  const qp = plegar(q.trim());
  if (!qp) return [];
  const out: IndicadorHallado[] = [];
  for (const i of lista) {
    const nombres = [i.nombre];
    if (locale !== "es") nombres.push(etiquetaCatalogo("indicador", i.codigo, "nombre", i.nombre, locale));
    const plegados = nombres.map(plegar);
    const codigo = i.codigo.toLowerCase();
    if (!plegados.some((n) => n.includes(qp)) && !codigo.startsWith(qp)) continue;
    out.push({
      tipo: "indicador",
      codigo: i.codigo,
      nombre: i.nombre,
      detalle: i.unidad ? etiquetaUnidad(i.unidad, locale) : null,
      exacto: codigo === qp,
      prefijo: plegados.some((n) => n.startsWith(qp)),
    });
  }
  const peso = (r: IndicadorHallado) => (r.exacto ? 0 : 2) + (r.prefijo ? 0 : 1);
  return out.sort((a, b) => peso(a) - peso(b) || COLACION.compare(a.nombre, b.nombre));
}

/** Lo hallado de una respuesta de `/api/ubicaciones?q=`, en su orden. Pura. */
export function ubicacionesHalladas(r: Pick<RespuestaUbicaciones, "ubicaciones">): UbicacionHallada[] {
  return r.ubicaciones.map((u) => ({
    tipo: "ubicacion",
    clave: u.clave,
    nombre: u.nombre,
    codigo: u.codigo,
    profundidad: u.profundidad,
    etiqueta: u.etiqueta ?? null,
    camino: u.camino ?? [],
    exacto: u.exacto === true,
    prefijo: u.prefijo === true,
  }));
}

/**
 * Ubicaciones e indicadores en una lista: por (código exacto, nombre que empieza por lo escrito) y, a
 * igualdad, las ubicaciones en su orden antes que los indicadores en el suyo. Como mucho `limite`. Pura.
 */
export function mezclarResultados(
  ubicaciones: readonly UbicacionHallada[],
  indicadores: readonly IndicadorHallado[],
  limite = LIMITE_BUSCADOR,
): ResultadoBusqueda[] {
  const peso = (r: ResultadoBusqueda) => (r.exacto ? 0 : 2) + (r.prefijo ? 0 : 1);
  const todos = [...ubicaciones, ...indicadores].map((r, i) => ({ r, i }));
  todos.sort((a, b) => peso(a.r) - peso(b.r) || a.i - b.i);
  return todos.slice(0, limite).map((x) => x.r);
}

/**
 * El código que se enseña de un resultado: el suyo (el de un indicador; el de una ubicación según la
 * regla de `/api/ubicaciones`: el INE, el ISO-3), salvo que sea una clave (`id:N`), que nunca se enseña.
 */
export function codigoVisible(r: Pick<ResultadoBusqueda, "codigo">): string | null {
  return r.codigo && !esClaveEntidad(r.codigo) ? r.codigo : null;
}

/**
 * Lo que se dice de una ubicación junto a su nombre: la etiqueta de su nivel (la servida; sin una
 * curada, la genérica de una división, como la jerarquía) y el nombre de su padre.
 */
export function detalleUbicacion(r: Pick<UbicacionHallada, "etiqueta" | "profundidad" | "camino">, locale: Locale): string | null {
  const etiqueta =
    r.etiqueta ??
    (r.profundidad > PROFUNDIDAD_PAIS ? etiquetaGenericaDivision(r.profundidad - PROFUNDIDAD_PAIS, "sing", locale) : null);
  const padre = r.camino.at(-1)?.nombre ?? null;
  return [etiqueta, padre].filter(Boolean).join(" · ") || null;
}

/** La URL de la búsqueda de ubicaciones. */
export function urlBusqueda(termino: string, locale: Locale): string {
  return `/api/ubicaciones?q=${encodeURIComponent(termino)}${locale === "es" ? "" : `&lang=${locale}`}`;
}

/** Resultados del buscador universal. `q` de menos de `MINIMO_BUSCADOR` caracteres no consulta. */
export function useBuscar(q: string): { data: ResultadoBusqueda[] | undefined; isFetching: boolean } {
  const termino = q.trim();
  const locale = useLocale();
  const activa = termino.length >= MINIMO_BUSCADOR;
  const ubicaciones = useQuery({
    queryKey: ["buscar", termino, locale],
    queryFn: async (): Promise<UbicacionHallada[]> => {
      const r = await fetch(urlBusqueda(termino, locale));
      if (!r.ok) throw errorHttp(r.status, "/api/ubicaciones");
      return ubicacionesHalladas((await r.json()) as RespuestaUbicaciones);
    },
    enabled: activa,
    // Como el `Cache-Control` de la ruta: al borrar una letra y volver a escribirla no se pregunta.
    staleTime: 60_000,
  });
  // El catálogo de indicadores: el que ya tiene la página (no se vuelve a pedir si está).
  const catalogo = useQuery({ ...consultaCatalogo, enabled: activa });
  const lista = catalogo.data?.indicadores;
  const data = useMemo(() => {
    if (!activa || !ubicaciones.data) return undefined;
    return mezclarResultados(ubicaciones.data, lista ? buscarIndicadores(lista, termino, locale) : []);
  }, [activa, ubicaciones.data, lista, termino, locale]);
  return { data, isFetching: ubicaciones.isFetching };
}
