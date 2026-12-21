/**
 * Una versión del escenario para los tests, escrita como antes (plana): lo general y las
 * operaciones electorales juntos. Las operaciones van a `ops.electoral` (E18).
 */
import type { VersionEscenario } from "@/lib/core/escenario";
import { DEFAULT_METHOD } from "../motor/apportion";
import { emptyEdits } from "../motor/edits";
import type { OpsElectorales } from "../opsEscenario";

export type VersionPlana = Partial<Omit<VersionEscenario, "ops">> & Partial<OpsElectorales>;

export function versionDePrueba(p: VersionPlana = {}): VersionEscenario {
  const { deltas, transferencias, method, umbralPct, edits, eleccionId, ...general } = p;
  return {
    id: "v1",
    label: "Sim",
    ambito: "local",
    base: { kind: "real" },
    indicadores: {},
    fijados: [],
    derivados: {},
    ...general,
    ops: {
      electoral: {
        eleccionId: eleccionId ?? "e",
        deltas: deltas ?? {},
        transferencias: transferencias ?? [],
        method: method ?? DEFAULT_METHOD,
        umbralPct: umbralPct ?? 0.03,
        edits: edits ?? emptyEdits(),
      },
    },
  };
}
