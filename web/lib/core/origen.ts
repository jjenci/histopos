// ─────────────────────────────────────────────────────────────────────────────
// Procedencia (Fase 0, D8) — de dónde viene el valor de un territorio.
//
// Hace explícito "qué es real vs manipulado" para un escenario dado, como FUNCIÓN
// PURA. Los hechos base son inmutables; toda manipulación vive en la versión del
// escenario (`VersionEscenario`). Esta capa no cambia el comportamiento: solo permite
// etiquetar la procedencia.
//
// Lo general (ediciones de indicadores, derivaciones del solver) lo lee el núcleo; lo
// que hacen las operaciones de un dominio (con una elección: swing, trasvases, ediciones
// de votos) se lo pregunta a ese dominio, que lo registra en el catálogo
// (`OperacionesEscenario`, `lib/core/escenario.ts`): el núcleo no las lee (ELL-110).
//
// Granularidad: por territorio. Una operación general afecta a todo el territorio; una
// edición recompone su valor entero → la procedencia honesta es a nivel de unidad.
// ─────────────────────────────────────────────────────────────────────────────

import { padreDe, type VersionEscenario } from "./escenario";
import { catalogo } from "./medida";
import type { Origen } from "./types";
import { tieneOverride } from "./overrides";
import { codigoIndicador, type CampoKey } from "./relaciones";
import { memoPorIdioma } from "./porIdioma";
import { t, type Locale } from "@/lib/i18n";

/** Severidad de la procedencia: a mayor número, más manipulado. */
export const RANGO_ORIGEN: Readonly<Record<Origen, number>> = { real: 0, transformado: 1, edit: 2, derivada: 3 };

/** La más fuerte de dos procedencias. */
export function origenMasFuerte(a: Origen, b: Origen): Origen {
  return RANGO_ORIGEN[b] > RANGO_ORIGEN[a] ? b : a;
}

/**
 * Procedencia del dato de un territorio bajo un escenario:
 * - `real`         Real (sin versión) o simulación que no le afecta.
 * - `transformado` le afecta solo una operación general de un dominio (un swing).
 * - `edit`         edición puntual del territorio (un indicador, o lo que edite un dominio).
 * - `derivada`     algún campo suyo lo recalculó una relación entre campos, sin que el
 *                  usuario lo escribiera (ver `lib/core/relaciones.ts`). Es la procedencia
 *                  más fuerte: implica que además hubo una edición que la provocó.
 */
export function origenDeTerritorio(version: VersionEscenario | null, codigo: string): Origen {
  if (!version) return "real";
  if ((version.derivados[codigo]?.length ?? 0) > 0) return "derivada";
  const ind = version.indicadores[codigo];
  let origen: Origen = ind && Object.keys(ind).length > 0 ? "edit" : "real";
  for (const ops of catalogo().operacionesEscenario()) {
    origen = origenMasFuerte(origen, ops.origenDeTerritorio(version, codigo));
  }
  return origen;
}

/**
 * Procedencia de un territorio **vs Real**, recorriendo toda la cadena de derivación
 * (Fase 3, paso 4): un escenario derivado hereda lo que el padre tocó. Devuelve la
 * procedencia más fuerte encontrada en la cadena. Corta en ciclos. `versionsById`
 * resuelve los padres; sin él, equivale a `origenDeTerritorio`.
 */
export function origenEnCadena(
  version: VersionEscenario | null,
  codigo: string,
  versionsById: Map<string, VersionEscenario> = new Map(),
): Origen {
  let strongest: Origen = "real";
  const seen = new Set<string>();
  let cur: VersionEscenario | null = version;
  while (cur && !seen.has(cur.id)) {
    seen.add(cur.id);
    strongest = origenMasFuerte(strongest, origenDeTerritorio(cur, codigo));
    const padre = padreDe(cur);
    cur = padre !== null ? (versionsById.get(padre) ?? null) : null;
  }
  return strongest;
}

/** Etiqueta legible de cada procedencia, la genérica del núcleo (la UI decide el color). */
export const origenLabels = memoPorIdioma((locale): Record<Origen, string> => ({
  real: t("nucleo.origen.real", undefined, locale),
  transformado: t("nucleo.origen.transformado", undefined, locale),
  edit: t("nucleo.origen.edit", undefined, locale),
  derivada: t("nucleo.origen.derivada", undefined, locale),
}));

/**
 * El rótulo con que se enseña una procedencia. El de `transformado` lo da el dominio cuya
 * operación general mueve el territorio (`OperacionesEscenario.rotuloTransformado`; con una
 * elección, «Swing») si es el único encendido que declara uno: con varios no se sabría cuál fue, y
 * sin ninguno vale el genérico («Transformado»). Los demás, los del núcleo.
 */
export function rotuloDeOrigen(origen: Origen, locale: Locale = "es"): string {
  if (origen === "transformado") {
    const claves = catalogo()
      .operacionesEscenario()
      .flatMap((o) => (o.rotuloTransformado ? [o.rotuloTransformado] : []));
    if (claves.length === 1) return t(claves[0], undefined, locale);
  }
  return origenLabels(locale)[origen];
}

/**
 * ¿Editó el usuario este campo de la ubicación por el canal de las operaciones de algún
 * dominio? `null` si el campo no es de ninguno (un indicador va por `indicadores`).
 */
export function campoEditadoPorDominio(version: VersionEscenario, codigo: string, campo: CampoKey): boolean | null {
  for (const ops of catalogo().operacionesEscenario()) {
    const editado = ops.campoEditado?.(version, codigo, campo);
    if (editado != null) return editado;
  }
  return null;
}

/**
 * Procedencia de UN campo de una ubicación bajo el escenario. Lo propio del campo
 * manda (lo derivó el solver → `derivada`; lo escribió el usuario → `edit`); si no,
 * un campo de dominio hereda lo que el escenario le hizo al TERRITORIO recorriendo la
 * cadena de derivación —un indicador no: marcar como «transformada» la población de
 * una provincia porque hay un swing activo sería falso.
 *
 * `periodo` es el que se está mirando de ese indicador: una edición hecha en 2015 no
 * tiñe la celda de 2016 (ver `lib/core/overrides.ts`).
 */
export function origenDeCampo(
  version: VersionEscenario | null,
  codigo: string,
  campo: CampoKey,
  periodo?: string | null,
  versionsById: Map<string, VersionEscenario> = new Map(),
): Origen {
  if (!version) return "real";
  // Una derivación sin periodo (histórica) afecta a todos; con periodo, solo al suyo.
  // Sin saber qué periodo se mira, solo cuentan las derivaciones sin periodo.
  if (
    version.derivados[codigo]?.some(
      (d) => d.campo === campo && (d.periodo == null || (periodo != null && d.periodo === periodo)),
    )
  )
    return "derivada";
  const cod = codigoIndicador(campo);
  if (cod !== null) {
    return tieneOverride(version.indicadores[codigo], cod, periodo) ? "edit" : "real";
  }
  if (campoEditadoPorDominio(version, codigo, campo)) return "edit";
  return origenEnCadena(version, codigo, versionsById);
}
