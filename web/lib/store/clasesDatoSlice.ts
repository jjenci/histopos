import type { StateCreator } from "zustand";
import type { AppState, ClasesDatoSlice } from "./types";
import { RAMPA_SECUENCIAL, colorDePaso, pasosDeClases } from "@/lib/map/rampas";
import {
  generarClases,
  idClase,
  type ClaseDato,
  type ClasificacionDato,
} from "@/lib/core/clasesDato";
import { localeDelDocumento, t } from "@/lib/i18n";

function uid() { return Math.random().toString(36).slice(2, 10); }

/**
 * Un cambio a una clase. Un color elegido a mano manda sobre el paso de la rampa: si el
 * parche trae `color` y no `paso`, la clase deja de seguir al tema y se queda con ese color.
 */
function aplicarParche(k: ClaseDato, patch: Partial<Omit<ClaseDato, "id">>): ClaseDato {
  const nueva = { ...k, ...patch };
  if (patch.color !== undefined && !("paso" in patch)) delete nueva.paso;
  return nueva;
}

/** Aplica `fn` a la clasificación `id`. */
function mapClasif(
  list: ClasificacionDato[],
  id: string,
  fn: (c: ClasificacionDato) => ClasificacionDato,
): ClasificacionDato[] {
  return list.map((c) => (c.id === id ? fn(c) : c));
}

/**
 * Clases de valor de un indicador (el «Clasificar» del dominio de datos). Varias
 * clasificaciones pueden convivir (cada una pegada a la clave de un indicador); el
 * mapa aplica como mucho UNA, la activa, y solo si es del dato que se está mirando.
 */
export const createClasesDatoSlice: StateCreator<AppState, [], [], ClasesDatoSlice> = (set) => ({
  clasificacionesDato: [],
  clasificacionDatoActivaId: null,

  setClasificacionDatoActiva: (id) => set({ clasificacionDatoActivaId: id }),

  createClasificacionDato: (clave, label, clases) => {
    const id = uid();
    const c: ClasificacionDato = {
      id,
      label: label ?? t("datos.rotulos.misClases"),
      clave,
      clases: clases ?? generarClases([], 3, "iguales", localeDelDocumento()),
    };
    set((s) => ({
      clasificacionesDato: [...s.clasificacionesDato, c],
      clasificacionDatoActivaId: id,
    }));
    return id;
  },

  deleteClasificacionDato: (id) =>
    set((s) => ({
      clasificacionesDato: s.clasificacionesDato.filter((c) => c.id !== id),
      clasificacionDatoActivaId: s.clasificacionDatoActivaId === id ? null : s.clasificacionDatoActivaId,
    })),

  renameClasificacionDato: (id, label) =>
    set((s) => ({ clasificacionesDato: mapClasif(s.clasificacionesDato, id, (c) => ({ ...c, label })) })),

  setClasesDato: (id, clases) =>
    set((s) => ({ clasificacionesDato: mapClasif(s.clasificacionesDato, id, (c) => ({ ...c, clases })) })),

  addClaseDato: (id) => {
    const claseId = idClase();
    set((s) => ({
      clasificacionesDato: mapClasif(s.clasificacionesDato, id, (c) => {
        // La nueva se abre por arriba; la que estaba abierta recibe un límite para
        // que las dos no se solapen (el límite es el máximo conocido, o 0).
        const abiertas = c.clases.filter((k) => k.hasta === null);
        const maxConocido = c.clases.reduce((m, k) => (k.hasta !== null && k.hasta > m ? k.hasta : m), 0);
        const cerradas = c.clases.map((k) =>
          abiertas.includes(k) ? { ...k, hasta: maxConocido } : k,
        );
        // El color de la nueva: el último paso de una paleta de una clase más, que se
        // resuelve con la rampa del tema al pintar (`colorDeClase`).
        const paso = pasosDeClases(cerradas.length + 1).at(-1)!;
        const nueva: ClaseDato = {
          id: claseId,
          label: t("datos.rotulos.claseN", { n: cerradas.length + 1 }),
          color: colorDePaso(paso, RAMPA_SECUENCIAL.claro),
          paso,
          hasta: null,
        };
        return { ...c, clases: [...cerradas, nueva] };
      }),
    }));
    return claseId;
  },

  removeClaseDato: (id, claseId) =>
    set((s) => ({
      clasificacionesDato: mapClasif(s.clasificacionesDato, id, (c) => ({
        ...c,
        clases: c.clases.filter((k) => k.id !== claseId),
      })),
    })),

  updateClaseDato: (id, claseId, patch) =>
    set((s) => ({
      clasificacionesDato: mapClasif(s.clasificacionesDato, id, (c) => ({
        ...c,
        clases: c.clases.map((k) => (k.id === claseId ? aplicarParche(k, patch) : k)),
      })),
    })),
});
