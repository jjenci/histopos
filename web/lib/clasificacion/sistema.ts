import { t } from "@/lib/i18n";
import type { Clasificacion } from "./types";

// Clasificación ideológica POR DEFECTO ("del sistema"), en 3 bloques.
//
// AVISO: el eje izquierda/centro/derecha es opinable, sobre todo para los partidos
// nacionalistas/regionalistas. Con 3 buckets se toma una decisión pragmática
// (los nacionalistas conservadores caen en "centro"). Es una semilla refinable y
// el usuario puede sobrescribirla con su propia clasificación (ver classificationSlice).
//
// Las siglas son claves canónicas de familia (ver normalizeSigla): casan con las
// variantes históricas (PSOE = P.S.O.E. = PSOE-PROGR.; IU = I.U. = IU-LV; etc.).

const IZQUIERDA = [
  "PSOE", "SUMAR", "PODEMOS", "IU", "ECP", "ENMAREA",
  "ERC", "BNG", "BILDU", "CUP", "COMPROMIS", "MASPAIS",
  "CHA", "EQUO", "EA", "UPYD",
];

const CENTRO = ["PRC", "PA"];

const DERECHA = ["PP", "VOX", "UPN", "NA+", "FAC", "PAR", "CS", "PNV", "CIU", "CC", "CDS"];

export const ID_CLASIF_SISTEMA = "sistema-izq-centro-der";

export function buildClasificacionSistema(): Clasificacion {
  return {
    id: ID_CLASIF_SISTEMA,
    label: t("datos.clasificacion.espectro"),
    fuente: "sistema",
    editable: false,
    grupos: [
      { id: "izquierda", label: t("datos.clasificacion.izquierda"), color: "#e11d48", siglas: IZQUIERDA },
      { id: "centro",    label: t("datos.clasificacion.centro"), color: "#f59e0b", siglas: CENTRO },
      { id: "derecha",   label: t("datos.clasificacion.derecha"), color: "#2563eb", siglas: DERECHA },
    ],
  };
}
