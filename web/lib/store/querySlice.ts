import type { StateCreator } from "zustand";
import type { AppState, QuerySlice, QueryDef, QueryNode } from "./types";
import { t } from "@/lib/i18n";
import { lenteDelDato } from "@/lib/core/datoActivo";

/**
 * El periodo de una consulta leída de fuera (fase 5, P8a2, ELL-12): el suyo o, en lo guardado antes
 * (schema 20 y 21 de un escenario, las consultas de la BD), su `eleccionId` (la elección es el periodo
 * del dominio electoral). Ni uno ni otro = `null`, el de la vista, como siempre.
 */
export function periodoDeConsulta(q: { periodo?: unknown; eleccionId?: unknown }): string | null {
  if (typeof q.periodo === "string" && q.periodo) return q.periodo;
  if (q.periodo === undefined && typeof q.eleccionId === "string" && q.eleccionId) return q.eleccionId;
  return null;
}

function uid() { return Math.random().toString(36).slice(2, 10); }

const DEFAULT_ROOT: QueryNode = { kind: "and", children: [] };

export const createQuerySlice: StateCreator<AppState, [], [], QuerySlice> = (set) => ({
  savedQueries: [],
  activeQueryId: null,

  createQuery: (partial = {}) => {
    const id = uid();
    const query: QueryDef = {
      id,
      label:          partial.label          ?? t("datos.rotulos.nuevaConsulta"),
      root:           partial.root           ?? DEFAULT_ROOT,
      // Una consulta guardada antes (las de la BD) trae `eleccionId`: se lee como su periodo.
      periodo:        periodoDeConsulta(partial),
      nivel:          partial.nivel          ?? null,
      highlightColor: partial.highlightColor ?? "#f59e0b",
      mode:           partial.mode           ?? "match",
      gradientMetric: partial.gradientMetric ?? null,
    };
    set((s) => ({ savedQueries: [...s.savedQueries, query], activeQueryId: id }));
    return id;
  },

  deleteQuery: (id) =>
    set((s) => ({
      savedQueries:  s.savedQueries.filter((q) => q.id !== id),
      activeQueryId: s.activeQueryId === id ? null : s.activeQueryId,
      // Si la lente era esta consulta, vuelve a la del dato (el ganador con el resultado
      // electoral; el mapa político sin dato o con una coropleta).
      lens: s.lens.kind === "query" && s.lens.queryId === id ? lenteDelDato(s.dato?.metrica ?? null) : s.lens,
    })),

  updateQuery: (id, patch) =>
    set((s) => ({
      savedQueries: s.savedQueries.map((q) => (q.id === id ? { ...q, ...patch } : q)),
    })),

  setActiveQuery: (id) => set({ activeQueryId: id }),
});
