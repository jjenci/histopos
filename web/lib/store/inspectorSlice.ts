import type { StateCreator } from "zustand";
import type { AppState, InspectorSlice } from "./types";
import {
  PRESET_DEFECTO,
  itemsDePreset,
  mismoItem,
  coincideConPreset,
  inspectorPresets,
  seleccionEfectiva,
} from "@/lib/core/inspectorFields";

// Qué campos y relaciones muestra el Inspector. `inspectorPresetId` es la selección
// predeterminada de partida e `inspectorItems` la selección efectiva (arranca como copia
// del preset). En cuanto el usuario añade o quita algo, la selección deja de coincidir
// con el preset y la UI lo marca como «personalizada»; volver a pulsar el preset la
// restaura. Se persiste en el navegador (persist del store), no en BD.
//
// Editar (añadir, quitar, restaurar) parte de la selección que se VE (`seleccionEfectiva`: la
// del dominio activo si nadie eligió una a mano ni editó la suya), no de la guardada: mirando
// una elección sin haber tocado nada, lo guardado es la de partida («Economía y demografía»)
// y se ve «Elecciones». Al editar, el preset guardado pasa a ser el que se veía, así que la
// selección editada se lee como «Elecciones*» y restaurar vuelve a él.

export const createInspectorSlice: StateCreator<AppState, [], [], InspectorSlice> = (
  set,
  get,
) => ({
  inspectorPresetId: PRESET_DEFECTO,
  inspectorPresetManual: false,
  inspectorItems: itemsDePreset(PRESET_DEFECTO),
  inspectorFocoGrupoId: null,

  setInspectorFocoGrupo: (id) => set({ inspectorFocoGrupoId: id }),

  // Elegir un preset a mano DESACTIVA el seguimiento del dominio: a partir de aquí
  // el Inspector enseña lo que el usuario pidió, mire lo que mire.
  setInspectorPreset: (id) =>
    set({
      inspectorPresetId: inspectorPresets().some((p) => p.id === id) ? id : PRESET_DEFECTO,
      inspectorPresetManual: true,
      inspectorItems: itemsDePreset(id),
    }),

  addInspectorItem: (item) =>
    set((s) => {
      const { presetId, items } = seleccionEfectiva(s);
      return items.some((it) => mismoItem(it, item))
        ? {}
        : { inspectorPresetId: presetId, inspectorItems: [...items, item] };
    }),

  // `index` es la posición en la selección que se ve (la que pinta el Inspector).
  removeInspectorItem: (index) =>
    set((s) => {
      const { presetId, items } = seleccionEfectiva(s);
      return { inspectorPresetId: presetId, inspectorItems: items.filter((_, i) => i !== index) };
    }),

  resetInspectorItems: () =>
    set((s) => {
      const { presetId } = seleccionEfectiva(s);
      return { inspectorPresetId: presetId, inspectorItems: itemsDePreset(presetId) };
    }),

  /** ¿La selección actual está tal cual la dejó el preset activo? */
  inspectorEsPreset: () => coincideConPreset(get().inspectorItems, get().inspectorPresetId),
});
