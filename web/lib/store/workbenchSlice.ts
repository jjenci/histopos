import type { StateCreator } from "zustand";
import type { AppState, WorkbenchSlice } from "./types";
import {
  ANCHO_MAX_PANEL,
  ANCHO_MIN_PANEL,
  ANCHO_PANEL,
  esPestanaAnalisis,
} from "@/components/workbench/disposicion";

// Chrome del workbench: qué sección del sidebar está abierta, qué enseña el lienzo
// (mapa, mapa + datos, solo datos) y el panel de datos de la derecha. Desde la fase
// 5b se persiste (persist v3).
//
// OJO: cambiar estos valores por defecto NO cambia nada para quien ya ha usado la
// app; su chrome viaja en `localStorage: datamaps-layout`. Todo cambio del arranque
// necesita además subir la `version` del persist con su `migrate` (ver
// `lib/store/index.ts`).

export const createWorkbenchSlice: StateCreator<AppState, [], [], WorkbenchSlice> = (
  set,
  get,
) => ({
  // El sidebar arranca plegado (persist v6): sus decisiones se cambian también desde
  // las fichas de la cabecera y desde el buscador (Ctrl+K).
  wbSeccion: null,
  // Arranque en mapa + datos (persist v7): el panel de la derecha reúne inspector y
  // análisis, y el mapa deja de ser intocable — cada vista se elige en la cabecera.
  wbVista: "dividida",
  wbPanelTab: "inspector",
  wbPanelAncho: ANCHO_PANEL,
  wbAncla: null,

  // Abrir o plegar desde el rail no salta a ningún sitio: un ancla que se hubiera quedado
  // pendiente (la sección no llegó a montarse, p. ej. por debajo de `md`) no puede
  // dispararse luego por sorpresa.
  toggleWbSeccion: (s) => set({ wbSeccion: get().wbSeccion === s ? null : s, wbAncla: null }),
  setWbSeccion: (s, ancla) => set({ wbSeccion: s, wbAncla: ancla ?? null }),
  soltarWbAncla: () => set({ wbAncla: null }),
  setWbVista: (v) => set({ wbVista: v }),
  setWbPanelTab: (t) =>
    set({ wbPanelTab: t, ...(get().wbVista === "mapa" ? { wbVista: "dividida" as const } : {}) }),
  seguirSeleccion: () => {
    if (!esPestanaAnalisis(get().wbPanelTab)) set({ wbPanelTab: "inspector" });
  },
  // El acotado vive AQUÍ y no en quien arrastra: el valor también llega del
  // localStorage, donde puede venir de otra pantalla, de otra versión o corrupto.
  setWbPanelAncho: (px) =>
    set({ wbPanelAncho: Math.round(Math.min(ANCHO_MAX_PANEL, Math.max(ANCHO_MIN_PANEL, px))) }),
});
