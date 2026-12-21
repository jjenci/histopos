/**
 * La regla de agregación de UN indicador tal como se escribe en `/admin` (columnas `magnitud`,
 * `agregacion`, `peso_indicador`, `peso_dimensiones`, `peso_hereda` de `indicadores.indicador`,
 * migración 161 de la ingesta), y sus restricciones.
 *
 * Las restricciones son las de los `CHECK` de la 161, repetidas aquí para que el formulario y
 * la ruta digan qué falla antes de que lo diga la BD:
 *   · hay peso si y solo si la regla es media ponderada; sin ella, ni expresión del peso ni
 *     ejes heredados;
 *   · una medida no se pondera por sí misma;
 *   · media ponderada ⇒ magnitud intensiva;
 *   · índice ⇒ no agregable.
 * El vocabulario de los ejes (que `peso_dimensiones` y `peso_hereda` usen ejes y valores que
 * existen) lo comprueban los triggers de la 161. Que el peso sea una medida que se suma lo
 * comprueba la ruta contra la BD.
 *
 * Puro: lo usan el formulario (cliente) y el esquema zod de la ruta (servidor).
 */
import type { Magnitud, ModoAgregacion } from "./metaDato";

export type ReglaIndicadorAdmin = {
  magnitud: Magnitud;
  agregacion: ModoAgregacion;
  /** La medida por la que se pondera. Solo con media ponderada. */
  peso_indicador: string | null;
  /** La expresión del peso (eje → valor). Vacía = el peso a secas. */
  peso_dimensiones: Readonly<Record<string, string>>;
  /** Ejes de la expresión pedida que se copian a la del peso. */
  peso_hereda: readonly string[];
};

/** Lo que puede fallar en una regla, con el campo al que se achaca. */
export type FalloRegla =
  | "peso_falta"
  | "peso_sobra"
  | "peso_propio"
  | "media_no_intensiva"
  | "indice_agregable";

export const CAMPO_DEL_FALLO: Readonly<Record<FalloRegla, keyof ReglaIndicadorAdmin>> = {
  peso_falta: "peso_indicador",
  peso_sobra: "peso_indicador",
  peso_propio: "peso_indicador",
  media_no_intensiva: "agregacion",
  indice_agregable: "agregacion",
};

/** Las restricciones de la 161 que incumple la regla (vacío = válida). `codigo`: el del indicador. */
export function fallosRegla(r: ReglaIndicadorAdmin, codigo?: string): FalloRegla[] {
  const fallos: FalloRegla[] = [];
  const media = r.agregacion === "media_ponderada";
  if (media && !r.peso_indicador) fallos.push("peso_falta");
  if (
    !media &&
    (r.peso_indicador !== null || Object.keys(r.peso_dimensiones).length > 0 || r.peso_hereda.length > 0)
  ) {
    fallos.push("peso_sobra");
  }
  if (r.peso_indicador && codigo !== undefined && r.peso_indicador === codigo) fallos.push("peso_propio");
  if (media && r.magnitud !== "intensiva") fallos.push("media_no_intensiva");
  if (r.magnitud === "indice" && r.agregacion !== "no_agregable") fallos.push("indice_agregable");
  return fallos;
}
