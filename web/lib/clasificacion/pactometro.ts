import { t } from "@/lib/i18n";
import type { Clasificacion, Grupo } from "./types";

// El pactómetro como clasificación reutilizable: tres grupos —A favor / En contra /
// Abstención— cuyos miembros marca el usuario en PactosPanel. Al ser una Clasificacion,
// el panel de series por bloque puede graficar la evolución de cada bloque (votos/%/
// escaños) en el tiempo. Vive en el store (persistido) en vez de en estado local.
//
// Los rótulos se guardan siempre en español, que es su forma de siempre en `localStorage`: se
// traducen al pintarlos (`rotuloClasificacion`, `rotuloGrupoClasificacion`).

export const ID_CLASIF_PACTOMETRO = "pactometro";
export const GRUPO_PACTO_ID = "pacto"; // "A favor" (compat histórica del id)
export const GRUPO_CONTRA_ID = "contra";
export const GRUPO_ABSTENCION_ID = "abstencion";

// Colores de los tres bloques (verde a favor, rojo en contra, gris abstención).
export const COLOR_PACTO = "#10b981";
export const COLOR_CONTRA = "#e11d48";
export const COLOR_ABSTENCION = "#9ca3af";

/** Define los tres grupos del pactómetro, opcionalmente con siglas ya asignadas. */
function gruposPactometro(siglas: {
  pacto?: string[];
  contra?: string[];
  abstencion?: string[];
} = {}): Grupo[] {
  return [
    { id: GRUPO_PACTO_ID, label: t("datos.clasificacion.aFavor"), color: COLOR_PACTO, siglas: siglas.pacto ?? [] },
    { id: GRUPO_CONTRA_ID, label: t("datos.clasificacion.enContra"), color: COLOR_CONTRA, siglas: siglas.contra ?? [] },
    { id: GRUPO_ABSTENCION_ID, label: t("datos.clasificacion.abstencion"), color: COLOR_ABSTENCION, siglas: siglas.abstencion ?? [] },
  ];
}

export function buildClasificacionPactometro(siglas: string[] = []): Clasificacion {
  return {
    id: ID_CLASIF_PACTOMETRO,
    label: t("datos.clasificacion.pactometro"),
    fuente: "pactometro",
    editable: true,
    grupos: gruposPactometro({ pacto: siglas }),
  };
}

/**
 * Migración suave de un pactómetro persistido: garantiza que existan los tres grupos
 * (a favor / en contra / abstención) conservando las siglas ya guardadas en cada uno.
 * Las versiones antiguas solo tenían el grupo "pacto" (a favor). Idempotente.
 */
export function migrarPactometro(c: Clasificacion): Clasificacion {
  if (c.id !== ID_CLASIF_PACTOMETRO) return c;
  const byId = new Map(c.grupos.map((g) => [g.id, g]));
  return {
    ...c,
    label: t("datos.clasificacion.pactometro"),
    grupos: gruposPactometro({
      pacto: byId.get(GRUPO_PACTO_ID)?.siglas,
      contra: byId.get(GRUPO_CONTRA_ID)?.siglas,
      abstencion: byId.get(GRUPO_ABSTENCION_ID)?.siglas,
    }),
  };
}
