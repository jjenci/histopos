// ─────────────────────────────────────────────────────────────────────────────
// Bloque como TRANSFORMACIÓN de datos (no como lente de render).
//
// Un Bloque (grupo de una `Clasificacion`) es equivalente a FUSIONAR los partidos
// agrupados: PP+VOX → "Derecha", PSOE+SUMAR+… → "Izquierda". Esta transformación se
// aplica GLOBALMENTE (sobre todas las elecciones) instalando las fusiones resultantes
// en el escenario global. Al fusionar ANTES del reparto, el mapa muestra nativamente
// "¿y si el bloque concurriese como un único partido?".
//
// Las fusiones se marcan `normalizado` para casar por familia canónica (ver
// `normalizeSigla`), de modo que un mismo bloque funcione con las variantes históricas
// de sigla de cada elección.
// ─────────────────────────────────────────────────────────────────────────────

import type { Clasificacion } from "@/lib/clasificacion";
import type { Fusion } from "./edits";

/**
 * Convierte una clasificación en el conjunto de fusiones que la materializan: un
 * `Fusion` por grupo NO vacío (sigla = etiqueta del grupo, color del grupo, miembros =
 * sus siglas, comparadas normalizadas). Los partidos sin grupo no se tocan (se conservan
 * tal cual, como en `agruparAmbito`).
 */
export function clasificacionAFusiones(clasif: Clasificacion): Fusion[] {
  return clasif.grupos
    .filter((g) => g.siglas.length > 0)
    .map((g) => ({
      sigla: g.label,
      color: g.color,
      miembros: [...g.siglas],
      normalizado: true,
    }));
}
