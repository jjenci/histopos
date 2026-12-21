"use client";

// ─────────────────────────────────────────────────────────────────────────────
// Carga perezosa de la procedencia de un dato: qué serie lo sirvió, de qué fuente,
// bajo qué licencia y cuándo se capturó.
//
// Se pide SOLO cuando el usuario abre la ficha de un valor (`enabled`), no al
// pintar. Por eso vive fuera de `useIndicadorData`: la respuesta de valores tiene
// miles de filas y se repite constantemente, y esto es una fila que además no
// cambia entre peticiones (de ahí el `staleTime` largo).
// ─────────────────────────────────────────────────────────────────────────────

import { useQuery } from "@tanstack/react-query";
import { partirClaveEfectiva } from "@/lib/core/claveIndicador";
import type { FuenteDataset, FuenteEnUso, SerieProcedencia } from "@/lib/types";
import { errorHttp } from "@/lib/query/errorHttp";
import { nivelDelDato } from "@/lib/query/useIndicadorData";
import { useAppStore } from "@/lib/store";

/**
 * El nivel del DATO de un nivel de la vista: el de un nivel servido es su `nivelDato` (fase 3, C2b:
 * el `"1"` de las regiones de Francia se pregunta como `adm1`), que es el que conoce la
 * procedencia. `null` si es un nivel servido cuyos niveles aún no han llegado (o sin dato): nada
 * que preguntar todavía.
 */
function useNivelParaProcedencia(nivel: string | null): string | null {
  // La jerarquía del store (la efectiva, la que pone el mapa): sin pedirla por su cuenta.
  const hierarchy = useAppStore((s) => s.hierarchy);
  if (nivel === null) return null;
  // La raíz como una sola unidad se pregunta con la clave de su vista, como el catálogo la nombra
  // (`nivelDelCatalogo`): su geometría y sus fuentes están ahí, no en su nivel del dato (D14).
  if (hierarchy && nivel === hierarchy.raiz?.nivelComoUnidad) return nivel;
  const d = hierarchy ? nivelDelDato(nivel, hierarchy) : { nivel: null, porEntidad: false };
  return d.porEntidad ? d.nivel : nivel;
}

/** La petición con el nivel del dato (`useNivelParaProcedencia`); `null` si aún no se sabe. */
function useConNivelDelDato<R extends { nivel: string }>(req: R | null): R | null {
  const n = useNivelParaProcedencia(req?.nivel ?? null);
  if (!req || n === null) return null;
  return n !== req.nivel ? { ...req, nivel: n } : req;
}

/** La procedencia de una serie no cambia mientras la app está abierta. */
const STALE = 60 * 60 * 1000;

async function fetchJSON<T>(url: string): Promise<T> {
  const r = await fetch(url);
  if (!r.ok) throw errorHttp(r.status, url);
  return r.json();
}

export interface ReqProcedencia {
  /**
   * Código del indicador, o su clave EFECTIVA (`pib#normalizacion=per_capita,…`): un
   * campo del Inspector solo tiene la clave, y es la clave lo que dice qué expresión
   * se está mirando. `params` la parte en código + `dim` antes de pedir.
   */
  indicador: string;
  nivel: string;
  codigo: string;
  variante?: Record<string, string> | null;
  /** Expresión pedida (`dim`); sin ella el servidor describe la de defecto. */
  dimensiones?: Record<string, string> | null;
  periodo?: string | null;
  fuente?: string | null;
  dataset?: string | null;
}

function params(req: Omit<ReqProcedencia, "codigo"> & { codigo?: string }, kind: string) {
  // Sin la expresión, el servidor describe la serie POR DEFECTO del indicador: la
  // ficha del PIB per cápita de Maddison acreditaba al FMI, con otra licencia.
  const { codigo: indicador, dimensiones } = partirClaveEfectiva(req.indicador);
  const p = new URLSearchParams({ kind, indicador, nivel: req.nivel });
  if (dimensiones) p.set("dim", JSON.stringify(dimensiones));
  if (req.codigo) p.set("codigo", req.codigo);
  if (req.variante) p.set("variante", JSON.stringify(req.variante));
  if (req.dimensiones && Object.keys(req.dimensiones).length > 0) {
    p.set("dim", JSON.stringify(req.dimensiones));
  }
  if (req.periodo) p.set("periodo", req.periodo);
  if (req.fuente) p.set("fuente", req.fuente);
  if (req.dataset) p.set("dataset", req.dataset);
  return p.toString();
}

/** Serie que sirvió el dato de una ubicación. `enabled` = la ficha está abierta. */
export function useProcedenciaIndicador(reqVista: ReqProcedencia | null, enabled: boolean) {
  const req = useConNivelDelDato(reqVista);
  const qs = req ? params(req, "indicador") : "";
  return useQuery({
    queryKey: ["procedencia", "indicador", qs],
    queryFn: () => fetchJSON<{ serie: SerieProcedencia | null }>(`/api/procedencia?${qs}`),
    enabled: enabled && !!req,
    staleTime: STALE,
  });
}

/**
 * Fuentes que sirven una consulta, sin fijar ubicación. Es lo que necesita la
 * atribución: a quién hay que acreditar por lo que se está mirando. Van agrupadas
 * por fuente porque un indicador puede venir de decenas de series de la misma (el
 * INE publica la población como una serie por provincia).
 */
export function useFuentesDeConsulta(
  reqVista: Omit<ReqProcedencia, "codigo"> | null,
  enabled = true,
) {
  const req = useConNivelDelDato(reqVista);
  const qs = req ? params(req, "fuentes") : "";
  return useQuery({
    queryKey: ["procedencia", "fuentes", qs],
    queryFn: () => fetchJSON<{ fuentes: FuenteEnUso[] }>(`/api/procedencia?${qs}`),
    enabled: enabled && !!req,
    staleTime: STALE,
  });
}

/**
 * Fuente de las geometrías de un nivel (`geo.nivel.geom_source_id`, o el mundo).
 *
 * `fuenteFronteras` es la que el usuario tenga elegida (`null` = la de defecto): sin
 * ella, la barra de créditos acreditaría a una fuente mientras el mapa dibuja otra.
 */
export function useFuenteGeom(
  nivelVista: string | null,
  fuenteFronteras: string | null = null,
  enabled = true,
  /**
   * La elección cuyas circunscripciones se dibujan: con `nivel=circunscripcion` la ruta
   * la EXIGE (cada elección trae su recorte y puede venir de otra fuente) y sin ella
   * respondía 400. En cualquier otro nivel no se manda ni entra en la clave.
   */
  eleccion: string | null = null,
) {
  // La fuente de la geometría de un nivel servido se pregunta por su nivel del dato (C2b).
  const nivel = useNivelParaProcedencia(nivelVista);
  const conEleccion = nivel === "circunscripcion" && eleccion ? eleccion : null;
  return useQuery({
    queryKey: conEleccion
      ? ["procedencia", "geom", nivel, fuenteFronteras, conEleccion]
      : ["procedencia", "geom", nivel, fuenteFronteras],
    queryFn: () =>
      fetchJSON<{ fuente: FuenteDataset | null }>(
        `/api/procedencia?kind=geom&nivel=${encodeURIComponent(nivel!)}` +
          (fuenteFronteras ? `&fuente=${encodeURIComponent(fuenteFronteras)}` : "") +
          (conEleccion ? `&eleccion=${encodeURIComponent(conEleccion)}` : ""),
      ),
    // Por circunscripciones, sin elección no hay qué acreditar (sería un 400).
    enabled: enabled && !!nivel && (nivel !== "circunscripcion" || !!conEleccion),
    staleTime: STALE,
  });
}
