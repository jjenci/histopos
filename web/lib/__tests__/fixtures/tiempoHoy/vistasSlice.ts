/* eslint-disable @typescript-eslint/ban-ts-comment -- copia tal cual del código de hoy, sin tipos de su época: ver la línea siguiente */
// @ts-nocheck -- copia TAL CUAL del reductor de hoy (`origin/main` 2c452a46, antes de D8) para la prueba diferencial del tiempo único (`lib/__tests__/tiempoDiferencial.test.ts`); solo cambian las rutas de importación. No se edita.
import type { StateCreator } from "zustand";
import type { AppState, VistasSlice } from "@/lib/store/types";
import { SCHEMA_WORKSPACE } from "./workspaceSlice";
import { inspectorPresets, PRESET_DEFECTO } from "@/lib/core/inspectorFields";
import { itemsDeInspector, vistaAWorkspaceVista } from "@/lib/core/vistas";
import { firmaPreguntaDe } from "./urlVista";

// Aplicar una vista (tarea 15). Una vista sustituye la PREGUNTA —lo mismo que hace un
// enlace corto: lo ausente vuelve a su defecto— y pone los dos muebles que le dan
// sentido (la ficha del Inspector y la pestaña del panel). El ANÁLISIS no se toca:
// grupos, consultas, clasificaciones y simulaciones se quedan donde estaban, y las
// fusiones, reasignaciones y unidades virtuales (que `aplicarWorkspace` vacía por ser
// parte de un escenario) se REPONEN, porque una vista no es un escenario.
//
// No hay diálogo de «tienes trabajo sin guardar»: lo único que se pierde es la pregunta
// anterior, y se puede recuperar al instante con `deshacerVista`.

export const createVistasSlice: StateCreator<AppState, [], [], VistasSlice> = (set, get) => ({
  vistaActiva: null,
  vistaAnterior: null,
  avisosVista: [],

  aplicarVista: (p, opts = {}) => {
    const antes = get();
    const reaplicar = opts.reaplicar === true;
    // Lo que se va a perder si el usuario se arrepiente. En una re-aplicación (la
    // reconciliación con el catálogo) se conserva el «antes» del primer aplicar.
    const anterior = reaplicar
      ? antes.vistaAnterior
      : {
          vista: antes.capturarWorkspace().vista!,
          fusiones: antes.fusiones,
          reasignaciones: antes.reasignaciones,
          virtuales: antes.virtuales,
          anioEje: antes.anioEje,
          inspectorPresetId: antes.inspectorPresetId,
          inspectorPresetManual: antes.inspectorPresetManual,
          inspectorItems: antes.inspectorItems,
          wbPanelTab: antes.wbPanelTab,
          wbVista: antes.wbVista,
          vistaActiva: antes.vistaActiva,
        };

    antes.aplicarWorkspace({ schema: SCHEMA_WORKSPACE, vista: vistaAWorkspaceVista(p) });

    // El Inspector: un preset por su id (manual = true: la regla 1 de `presetSegunDominio`
    // lo respeta aunque el dominio del dato sea otro) o la lista propia de la vista. Al
    // re-aplicar tras contrastar con el catálogo solo se toca la lista propia (la única
    // que pudo cambiar), para no pisar lo que el usuario haya hecho mientras tanto.
    if ("presetId" in p.inspector) {
      if (!reaplicar) get().setInspectorPreset(p.inspector.presetId);
    } else {
      const guardado = get().inspectorPresetId;
      set({
        inspectorPresetId: inspectorPresets().some((x) => x.id === guardado) ? guardado : PRESET_DEFECTO,
        inspectorPresetManual: true,
        inspectorItems: itemsDeInspector(p.inspector).map((it) => ({ ...it })),
      });
    }
    if (!reaplicar) {
      // El lienzo antes que la pestaña: `setWbPanelTab` saca de «solo mapa» al panel.
      if (p.wbVista) get().setWbVista(p.wbVista);
      get().setWbPanelTab(p.panel);
    }

    set({
      // Las fusiones y reasignaciones son del trabajo del usuario, no de la pregunta.
      fusiones: antes.fusiones,
      reasignaciones: antes.reasignaciones,
      virtuales: antes.virtuales,
      // Una vista se abre en el año actual: la cinta del tiempo no se queda donde estaba.
      ...(reaplicar ? {} : { anioEje: null }),
      vistaActiva: {
        origen: opts.origen ?? "defecto",
        id: p.id,
        nombre: p.nombre,
        firma: firmaPreguntaDe(get()),
        paquete: p,
        reconciliada: opts.reconciliada === true,
      },
      vistaAnterior: anterior,
      avisosVista: opts.avisos ?? [],
    });
  },

  deshacerVista: () => {
    const a = get().vistaAnterior;
    if (!a) return;
    get().aplicarWorkspace({ schema: SCHEMA_WORKSPACE, vista: a.vista });
    set({
      fusiones: a.fusiones,
      reasignaciones: a.reasignaciones,
      virtuales: a.virtuales,
      anioEje: a.anioEje,
      inspectorPresetId: a.inspectorPresetId,
      inspectorPresetManual: a.inspectorPresetManual,
      inspectorItems: a.inspectorItems,
      wbPanelTab: a.wbPanelTab,
      wbVista: a.wbVista,
      vistaActiva: a.vistaActiva,
      vistaAnterior: null,
      avisosVista: [],
    });
  },

  descartarAvisoVista: () => set({ vistaAnterior: null }),
});
