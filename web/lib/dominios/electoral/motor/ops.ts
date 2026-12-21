/**
 * Las operaciones electorales de una versión del escenario (`ops.electoral`, ELL-15): leerlas,
 * crearlas y saber qué tocan. Puro.
 *
 * Una versión sin `ops.electoral` (la que solo edita indicadores, o una local tras cambiar de
 * elección) se resuelve como una recién creada: sin swing, trasvases ni ediciones y con la regla
 * de reparto por defecto (`opsEfectivas`), que es lo que llevaba toda simulación nueva.
 */
import { conOperaciones, type VersionEscenario } from "@/lib/core/escenario";
import type { OpsElectorales } from "../opsEscenario";
import { BARRERA_POR_DEFECTO } from "../reglas";
import { DEFAULT_METHOD } from "./apportion";
import { emptyEdits, type Edits } from "./edits";
import type { Deltas, Transferencia } from "./swing";

/** Operaciones sin nada: lo que lleva una simulación nueva hecha en `eleccionId`. */
export function opsVacias(eleccionId: string): OpsElectorales {
  return {
    eleccionId,
    deltas: {},
    transferencias: [],
    method: DEFAULT_METHOD,
    umbralPct: BARRERA_POR_DEFECTO,
    edits: emptyEdits(),
  };
}

/** Las de una versión vacía, compartidas para leer (nadie las escribe: se reemplazan enteras). */
const VACIAS: OpsElectorales = opsVacias("");

/** Las operaciones electorales de la versión, si las tiene. */
export function opsDe(v: VersionEscenario | null | undefined): OpsElectorales | null {
  return v?.ops.electoral ?? null;
}

/** Las operaciones con que se resuelve la versión: las suyas o, si no tiene, las vacías. */
export function opsEfectivas(v: VersionEscenario | null | undefined): OpsElectorales {
  return v?.ops.electoral ?? VACIAS;
}

/**
 * La versión con sus operaciones electorales cambiadas por `f`. Si aún no tiene, `f` parte de
 * las vacías de `eleccionId` (la elección que se mira al hacer la primera).
 */
export function conOpsElectorales(
  v: VersionEscenario,
  eleccionId: string,
  f: (o: OpsElectorales) => OpsElectorales,
): VersionEscenario {
  return conOperaciones(v, "electoral", f(v.ops.electoral ?? opsVacias(eleccionId)));
}

/** ¿Hay algún swing activo? */
export function haySwing(deltas: Deltas): boolean {
  return Object.values(deltas).some((pp) => !!pp);
}

/** ¿Hay algún trasvase de voto (partido→partido) activo? */
export function hayTrasvase(transferencias: readonly Transferencia[]): boolean {
  return transferencias.some((t) => !!t.pct && t.desde !== t.hacia);
}

/**
 * Edición global que cambia la composición de TODOS los territorios: ocultar una sigla o
 * fusionar partidos. (Los colores/altas de `edits.partidos` no cambian valores por sí solos, así
 * que no cuentan como procedencia.)
 */
export function hayEditGlobal(edits: Edits): boolean {
  return edits.removed.length > 0 || edits.fusiones.length > 0;
}

/** ¿Tiene este territorio una edición puntual (votos por sigla o escaños)? */
export function territorioTieneEdit(edits: Edits, codigo: string): boolean {
  const votos = edits.votos[codigo];
  if (votos && Object.keys(votos).length > 0) return true;
  return codigo in edits.escanos;
}

/** ¿Tiene este territorio algún campo de participación editado? */
export function participacionEditada(edits: Edits, codigo: string): boolean {
  const part = edits.participacion[codigo];
  return !!part && Object.keys(part).length > 0;
}
