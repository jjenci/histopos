import type { StateCreator } from "zustand";
import type { AppState, ClassificationSlice } from "./types";
import type { Clasificacion, Grupo } from "@/lib/clasificacion";
import { clasificacionPorDefecto, ID_CLASIF_SISTEMA, normalizeSigla } from "@/lib/clasificacion";
import { REGISTRO } from "@/lib/dominios/registro";
import { t } from "@/lib/i18n";

function uid() { return Math.random().toString(36).slice(2, 10); }

const GRUPO_COLORS = ["#e11d48", "#f59e0b", "#2563eb", "#10b981", "#8b5cf6", "#0ea5e9", "#ec4899"];

/** Aplica `fn` a la clasificación `id` solo si es editable. */
function mapEditable(
  list: Clasificacion[],
  id: string,
  fn: (c: Clasificacion) => Clasificacion,
): Clasificacion[] {
  return list.map((c) => (c.id === id && c.editable ? fn(c) : c));
}

/** Quita una sigla (comparada normalizada) de todos los grupos. */
function quitarDeTodos(grupos: Grupo[], sigla: string): Grupo[] {
  const n = normalizeSigla(sigla);
  return grupos.map((g) => ({ ...g, siglas: g.siglas.filter((s) => normalizeSigla(s) !== n) }));
}

/**
 * Las que siembran los dominios encendidos (`Dominio.clasificaciones`: con el electoral, la de los
 * partidos por espectro y el pactómetro); con la del sistema activa. Sin ninguno, ninguna.
 */
function iniciales(): Pick<ClassificationSlice, "clasificaciones" | "activeClasificacionId"> {
  const clasificaciones = REGISTRO.clasificacionesIniciales();
  return { clasificaciones, activeClasificacionId: clasificacionPorDefecto(clasificaciones) };
}

export const createClassificationSlice: StateCreator<AppState, [], [], ClassificationSlice> = (set) => ({
  ...iniciales(),

  setActiveClasificacion: (id) => set({ activeClasificacionId: id }),

  replaceSistema: (clasif) =>
    set((s) => ({
      clasificaciones: s.clasificaciones.map((c) =>
        c.id === ID_CLASIF_SISTEMA
          ? { ...clasif, id: ID_CLASIF_SISTEMA, fuente: "sistema", editable: false }
          : c,
      ),
    })),

  createClasificacion: (label) => {
    const id = uid();
    const c: Clasificacion = {
      id,
      label: label ?? t("datos.rotulos.miClasificacion"),
      fuente: "usuario",
      editable: true,
      grupos: [],
    };
    set((s) => ({ clasificaciones: [...s.clasificaciones, c], activeClasificacionId: id }));
    return id;
  },

  duplicateClasificacion: (fromId, label) => {
    const id = uid();
    set((s) => {
      const src = s.clasificaciones.find((c) => c.id === fromId);
      const grupos: Grupo[] = (src?.grupos ?? []).map((g) => ({ ...g, id: uid(), siglas: [...g.siglas] }));
      const c: Clasificacion = {
        id,
        label: label ?? t("datos.rotulos.copia", { nombre: src?.label ?? t("datos.rotulos.clasificacion") }),
        fuente: "usuario",
        editable: true,
        grupos,
      };
      return { clasificaciones: [...s.clasificaciones, c], activeClasificacionId: id };
    });
    return id;
  },

  deleteClasificacion: (id) =>
    set((s) => {
      const target = s.clasificaciones.find((c) => c.id === id);
      if (!target || !target.editable) return s; // no se borra la del sistema
      const clasificaciones = s.clasificaciones.filter((c) => c.id !== id);
      const activeClasificacionId =
        s.activeClasificacionId === id ? clasificacionPorDefecto(clasificaciones) : s.activeClasificacionId;
      return { clasificaciones, activeClasificacionId };
    }),

  renameClasificacion: (id, label) =>
    set((s) => ({ clasificaciones: mapEditable(s.clasificaciones, id, (c) => ({ ...c, label })) })),

  addGrupo: (clasifId, label, color) => {
    const gid = uid();
    set((s) => ({
      clasificaciones: mapEditable(s.clasificaciones, clasifId, (c) => ({
        ...c,
        grupos: [
          ...c.grupos,
          { id: gid, label, color: color || GRUPO_COLORS[c.grupos.length % GRUPO_COLORS.length], siglas: [] },
        ],
      })),
    }));
    return gid;
  },

  removeGrupo: (clasifId, grupoId) =>
    set((s) => ({
      clasificaciones: mapEditable(s.clasificaciones, clasifId, (c) => ({
        ...c,
        grupos: c.grupos.filter((g) => g.id !== grupoId),
      })),
    })),

  updateGrupo: (clasifId, grupoId, patch) =>
    set((s) => ({
      clasificaciones: mapEditable(s.clasificaciones, clasifId, (c) => ({
        ...c,
        grupos: c.grupos.map((g) => (g.id === grupoId ? { ...g, ...patch } : g)),
      })),
    })),

  asignarSigla: (clasifId, grupoId, sigla) =>
    set((s) => ({
      clasificaciones: mapEditable(s.clasificaciones, clasifId, (c) => {
        const limpio = quitarDeTodos(c.grupos, sigla);
        return {
          ...c,
          grupos: limpio.map((g) => (g.id === grupoId ? { ...g, siglas: [...g.siglas, sigla] } : g)),
        };
      }),
    })),

  quitarSigla: (clasifId, sigla) =>
    set((s) => ({
      clasificaciones: mapEditable(s.clasificaciones, clasifId, (c) => ({
        ...c,
        grupos: quitarDeTodos(c.grupos, sigla),
      })),
    })),

  setGrupoSiglas: (clasifId, grupoId, siglas) =>
    set((s) => ({
      clasificaciones: mapEditable(s.clasificaciones, clasifId, (c) => ({
        ...c,
        grupos: c.grupos.map((g) => (g.id === grupoId ? { ...g, siglas: [...siglas] } : g)),
      })),
    })),
});
