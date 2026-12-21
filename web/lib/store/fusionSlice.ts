// ─────────────────────────────────────────────────────────────────────────────
// Ubicaciones fusionadas: el CRUD de la primera «funcionalidad de las ubicaciones».
//
// Calcado de `selectionSlice` (ids cortos, paleta cíclica, tope duro), porque una
// fusión se crea con el MISMO gesto que un grupo —la selección del mapa— y no tiene
// sentido que se comporten distinto. Lo que cambia es qué significan: un grupo se
// superpone a las ubicaciones, una fusión las sustituye (ver `lib/core/fusion.ts`).
//
// Este slice solo guarda la INTENCIÓN. Que la fusión llegue a aplicarse depende de si
// todos sus miembros están en lo que se está pintando, y eso lo decide la función pura
// en el momento de componer, no el store.
// ─────────────────────────────────────────────────────────────────────────────

import type { StateCreator } from "zustand";
import { conSeleccion } from "./selectionSlice";
import type { AppState, FusionSlice } from "./types";
import type { UbicacionFusionada } from "@/lib/types";
import { fusionCode } from "@/lib/core/ambito";
import { t } from "@/lib/i18n";

/** Paleta de identidad de las fusiones. Distinta de la de grupos para no confundirlos. */
export const FUSION_COLORS = [
  "#0ea5e9", // sky-500
  "#f43f5e", // rose-500
  "#84cc16", // lime-500
  "#8b5cf6", // violet-500
  "#f59e0b", // amber-500
  "#06b6d4", // cyan-500
] as const;

export const MAX_FUSIONES = FUSION_COLORS.length;

function makeFusionId(): string {
  return Math.random().toString(36).slice(2, 9);
}

function nextColor(fusiones: UbicacionFusionada[]): string {
  return FUSION_COLORS[fusiones.length % FUSION_COLORS.length];
}

/** Etiqueta por defecto: los nombres de los miembros, recortados si son muchos. */
export function etiquetaPorDefecto(nombres: string[]): string {
  if (nombres.length === 0) return t("datos.rotulos.fusion");
  if (nombres.length <= 3) return nombres.join(" + ");
  return `${nombres.slice(0, 2).join(" + ")} +${nombres.length - 2}`;
}

export const createFusionSlice: StateCreator<AppState, [], [], FusionSlice> = (set, get) => ({
  fusiones: [],

  crearFusion: ({ nivel, codigos, label, color }) => {
    const fusiones = get().fusiones;
    // Sin duplicados: fusionar dos veces la misma ubicación contaría su dato dos veces.
    const unicos = [...new Set(codigos)];
    // Y con dos miembros DISTINTOS como poco, la misma regla que el guard: una fusión
    // de una sola ubicación no fusiona nada (y se perdería al recargar).
    if (fusiones.length >= MAX_FUSIONES || unicos.length < 2) return null;
    const id = makeFusionId();
    const nueva: UbicacionFusionada = {
      id,
      label: label?.trim() || t("datos.rotulos.fusionN", { n: fusiones.length + 1 }),
      color: color ?? nextColor(fusiones),
      nivel,
      codigos: unicos,
    };
    set({ fusiones: [...fusiones, nueva] });
    return id;
  },

  borrarFusion: (id) =>
    set((s) => ({
      fusiones: s.fusiones.filter((f) => f.id !== id),
      // Deshacer la fusión mientras se está mirando dejaría el Inspector clavado en una
      // ubicación que ya no existe. Se suelta la selección ENTERA, no sólo su espejo:
      // una fusión borrada tampoco se recupera al volver a este nivel.
      ...(s.selectedCodigo === fusionCode(id)
        ? conSeleccion(null, s)
        : {}),
    })),

  renombrarFusion: (id, label) =>
    set((s) => ({
      fusiones: s.fusiones.map((f) => (f.id === id ? { ...f, label } : f)),
    })),

  setColorFusion: (id, color) =>
    set((s) => ({
      fusiones: s.fusiones.map((f) => (f.id === id ? { ...f, color } : f)),
    })),

  quitarDeFusion: (id, codigo) =>
    set((s) => ({
      fusiones: s.fusiones.flatMap((f) => {
        if (f.id !== id) return [f];
        const codigos = f.codigos.filter((c) => c !== codigo);
        // Una fusión de una sola ubicación no fusiona nada: se deshace.
        return codigos.length >= 2 ? [{ ...f, codigos }] : [];
      }),
    })),
});

/**
 * Guard estructural de una fusión persistida (localStorage o escenario de BD). Se exige
 * `nivel` y al menos DOS miembros distintos: una fusión de una sola ubicación no fusiona
 * nada, y `["01", "01"]` es una sola ubicación. Los repetidos se quitan al sanear
 * (`sanearFusiones`).
 */
export function esUbicacionFusionada(f: unknown): f is UbicacionFusionada {
  if (!f || typeof f !== "object") return false;
  const r = f as Partial<UbicacionFusionada>;
  return (
    typeof r.id === "string" &&
    typeof r.label === "string" &&
    typeof r.color === "string" &&
    typeof r.nivel === "string" &&
    Array.isArray(r.codigos) &&
    r.codigos.every((c) => typeof c === "string") &&
    new Set(r.codigos).size >= 2
  );
}

/** Las fusiones válidas de un payload, con sus miembros sin repetir. */
export function sanearFusiones(raw: readonly unknown[]): UbicacionFusionada[] {
  return raw.filter(esUbicacionFusionada).map((f) =>
    new Set(f.codigos).size === f.codigos.length ? f : { ...f, codigos: [...new Set(f.codigos)] },
  );
}
