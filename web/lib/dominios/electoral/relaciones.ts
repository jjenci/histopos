/**
 * Los campos electorales editables y sus identidades, que el dominio aporta al solver del
 * núcleo (`lib/core/relaciones.ts`). Antes estaban mezclados con las de los indicadores.
 *
 * Las claves de campo son las de las medidas (`claveMedida`): el `kind` de una medida sin
 * parámetros (`censo`, `votantes`…).
 */
import type { MetaCampo, Relacion } from "@/lib/core/relaciones";
import { t } from "@/lib/i18n";
import type { MedidaElectoral } from "./medidas";

/** Recuentos: no bajan de cero. */
const RECUENTO = { min: 0 } as const;

/**
 * Los campos electorales que pueden entrar en una relación y editarse, con su rótulo y sus
 * valores admisibles. Todos son recuentos que no bajan de cero, y la participación es además
 * una proporción (`votantes ≤ censo` es esa misma cota vista desde la identidad
 * `participacion`). La participación no tiene almacenamiento propio: el pipeline la recompone
 * siempre desde votantes/censo (`resolveScenario`), así que el solver la mueve pero no hay nada
 * que escribir.
 */
export const CAMPOS_ELECTORALES: Readonly<Partial<Record<MedidaElectoral["kind"], MetaCampo>>> = {
  censo: { claveRotulo: "nucleo.relaciones.campo.censo", ...RECUENTO },
  votantes: { claveRotulo: "nucleo.relaciones.campo.votantes", ...RECUENTO },
  validos: { claveRotulo: "nucleo.relaciones.campo.validos", ...RECUENTO },
  blancos: { claveRotulo: "nucleo.relaciones.campo.blancos", ...RECUENTO },
  nulos: { claveRotulo: "nucleo.relaciones.campo.nulos", ...RECUENTO },
  participacion: { claveRotulo: "nucleo.relaciones.campo.participacion", min: 0, max: 1, almacenable: false },
};

/** Las identidades electorales: votantes = censo × participación y votantes = válidos + nulos. */
export const RELACIONES_ELECTORALES: readonly Relacion[] = [
  {
    id: "participacion",
    label: t("nucleo.relaciones.relacion.participacion"),
    claveEtiqueta: "nucleo.relaciones.relacion.participacion",
    resultado: "votantes",
    op: "producto",
    operandos: ["censo", "participacion"],
    // La participación va primero: no se almacena, así que absorber en ella es gratis.
    prioridad: ["participacion", "votantes", "censo"],
    factorEsperado: 1,
  },
  {
    id: "escrutinio",
    label: t("nucleo.relaciones.relacion.escrutinio"),
    claveEtiqueta: "nucleo.relaciones.relacion.escrutinio",
    resultado: "votantes",
    op: "suma",
    operandos: ["validos", "nulos"],
    prioridad: ["validos", "votantes", "nulos"],
    factorEsperado: 0,
  },
];
