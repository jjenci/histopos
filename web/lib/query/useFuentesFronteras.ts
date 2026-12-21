"use client";

import { useQuery } from "@tanstack/react-query";
import { useAppStore } from "@/lib/store";
import { profundidadDeNivel } from "@/lib/core/clave";
import type { Hierarchy } from "@/lib/core/hierarchy";
import { errorHttp } from "@/lib/query/errorHttp";
import type { CamposFuenteHistorica } from "@/lib/core/asOf";

async function fetchJSON<T>(url: string): Promise<T> {
  const r = await fetch(url);
  if (!r.ok) throw errorHttp(r.status, url);
  return r.json();
}

/** Una fuente entre las que se puede elegir para dibujar las fronteras del nivel. */
export interface FuenteFronteras extends CamposFuenteHistorica {
  sourceId: string;
  nombre: string;
  proveedor: string | null;
  licencia: string;
  licenciaUrl: string | null;
  atribucion: string;
  urlOficial: string | null;
  version: string | null;
  /** Cuántas ubicaciones dibuja esta fuente en este nivel; `null` si no aplica. */
  cobertura: number | null;
  /**
   * Cuántas divisiones internas de primer nivel publica en todo el mundo; 0 si ninguna. Es del
   * catálogo de `/api/geom/fuentes`: la interfaz ya no lo lee (lo que hay bajo cada país lo dicen
   * sus niveles servidos).
   */
  coberturaAdm1: number | null;
  /** Hasta qué profundidad baja en todo el mundo (del catálogo; la interfaz ya no lo lee). */
  profundidadMax: number | null;
  notas: string | null;
}

interface Respuesta {
  fuentes: FuenteFronteras[];
  porDefecto: string | null;
}

/**
 * El nivel cuyo catálogo de fronteras vale para `nivel`: él mismo o, si es un nivel SERVIDO (las
 * divisiones de un país, fase 3 C2b), el primero no servido por encima en la jerarquía (el de los
 * países): todos los niveles que cuelgan de él se dibujan con la misma cartografía, y así
 * comparten la entrada de caché. `null` si la jerarquía aún no conoce el nivel. Pura.
 */
export function nivelDelCatalogo(nivel: string, hierarchy: Hierarchy): string | null {
  let n: string | null = nivel;
  for (let i = 0; n !== null && profundidadDeNivel(n) !== null && i <= hierarchy.levels.length; i++) {
    n = hierarchy.parentLevel(n);
  }
  return n;
}

/**
 * Lo que la cartografía activa sirve bajo los países en el contexto de la vista, leído de la
 * jerarquía (los niveles servidos que `useHierarchy` cuelga de la raíz): que hay alguno (`hay`) y
 * la profundidad del más hondo (`profundidad`). `undefined` mientras la jerarquía no tiene ninguno
 * (no han llegado, o la vista no los pide): el menú no apaga nada por no saber, y sin nivel por
 * debajo ya lo dice `childLevel`. Pura.
 */
export function divisionesServidas(hierarchy: Hierarchy): { hay: true | undefined; profundidad: number | undefined } {
  const profundidades = hierarchy.levels
    .map((l) => profundidadDeNivel(l.key))
    .filter((p): p is number => p !== null && p > 0);
  return profundidades.length > 0
    ? { hay: true, profundidad: Math.max(...profundidades) }
    : { hay: undefined, profundidad: undefined };
}

/**
 * El catálogo de fronteras del nivel actual y cuál está activa.
 *
 * Se pide aparte de la geometría (`/api/geom/fuentes`, unos cientos de bytes) para que
 * el selector pueda decidir si tiene algo que ofrecer sin esperar a que el mapa cargue
 * megabytes de polígonos.
 *
 * `activa` es el `source_id` que se está dibujando DE VERDAD: si el usuario no ha
 * elegido nada vale el defecto del servidor, y si eligió una fuente que ya no está
 * cargada, la lista no la contiene y se cae al defecto —el mismo criterio que aplica
 * `resolverFuenteFronteras` en el servidor, para que la interfaz no marque como activa
 * una opción que el mapa no está usando.
 */
export function useFuentesFronteras() {
  const nivel = useAppStore((s) => s.nivel);
  const elegida = useAppStore((s) => s.fuenteFronteras);
  // La jerarquía del store (la efectiva, la que pone el mapa): sin pedir nada por su cuenta.
  const hierarchy = useAppStore((s) => s.hierarchy);
  // Los niveles servidos eligen entre las mismas fuentes que el nivel del que cuelgan (los
  // países): se pide con su clave para que compartan la misma entrada de caché.
  const nivelCatalogo = nivelDelCatalogo(nivel, hierarchy);

  const { data, isLoading } = useQuery({
    enabled: nivelCatalogo !== null,
    queryKey: ["geom", "fuentes", nivelCatalogo],
    queryFn: () =>
      fetchJSON<Respuesta>(`/api/geom/fuentes?nivel=${encodeURIComponent(nivelCatalogo ?? "")}`),
    staleTime: 5 * 60_000,
  });
  const divisiones = divisionesServidas(hierarchy);

  const fuentes = data?.fuentes ?? [];
  const existe = elegida != null && fuentes.some((f) => f.sourceId === elegida);
  const activa = existe ? elegida : data?.porDefecto ?? null;

  return {
    fuentes,
    activa,
    /**
     * ¿Sirve la cartografía activa algún nivel bajo los países, en el contexto de la vista (los
     * del país del drill o los del mundo)? Gobierna «ver sus unidades inferiores» en el mapa
     * mundial: con una fuente que solo trae países, abrir uno no enseñaría nada, y un país que se
     * abre y sale vacío parece un país sin divisiones. `undefined` mientras no se sabe.
     */
    hayDivisiones: divisiones.hay,
    /**
     * La profundidad del nivel servido más hondo (0 = ninguno). `undefined` mientras no se sabe:
     * el menú no apaga nada por no saber.
     */
    profundidadDivisiones: divisiones.profundidad,
    /** La que serviría el servidor si nadie eligiera nada. */
    porDefecto: data?.porDefecto ?? null,
    /** Solo hay algo que elegir cuando el nivel ofrece más de una fuente. */
    hayEleccion: fuentes.length > 1,
    cargando: isLoading,
    /** El catálogo ha contestado: distingue «no está en la lista» de «aún no hay lista». */
    listo: data !== undefined,
  };
}
