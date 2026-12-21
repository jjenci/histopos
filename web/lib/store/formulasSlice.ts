import type { StateCreator } from "zustand";
import type { AppState, DatoActivo, FormulasSlice } from "./types";
import { MAX_FORMULAS, sanearFormula, type Formula } from "@/lib/core/formula";

/** `d` con la fórmula `f` si su métrica es esa fórmula (por id); si no, el mismo `d`. */
function conFormula(d: DatoActivo, f: Formula): DatoActivo {
  return d.metrica?.kind === "formula" && d.metrica.formula.id === f.id
    ? { ...d, metrica: { kind: "formula", formula: f } }
    : d;
}

/**
 * El catálogo de FÓRMULAS del workspace (tarea 10, schema 18): las que el usuario ha
 * compuesto en «Cálculos». Viaja con el escenario y en localStorage, como las clases
 * de un dato. El dato del mapa y la selección llevan su propia COPIA de la fórmula
 * (`{ kind: "formula", formula }`): guardar aquí una versión nueva la propaga a esas
 * copias por id, y borrarla del catálogo no rompe un dato que la esté pintando.
 */
export const createFormulasSlice: StateCreator<AppState, [], [], FormulasSlice> = (set) => ({
  formulas: [],

  guardarFormula: (raw) => {
    const f = sanearFormula(raw);
    if (!f) return false;
    let guardada = false;
    set((s) => {
      const existe = s.formulas.some((x) => x.id === f.id);
      if (!existe && s.formulas.length >= MAX_FORMULAS) return {};
      guardada = true;
      return {
        formulas: existe ? s.formulas.map((x) => (x.id === f.id ? f : x)) : [...s.formulas, f],
        dato: conFormula(s.dato, f),
        datosSeleccion: s.datosSeleccion.map((d) => conFormula(d, f)),
      };
    });
    return guardada;
  },

  borrarFormula: (id) => set((s) => ({ formulas: s.formulas.filter((f) => f.id !== id) })),
});
