// ─────────────────────────────────────────────────────────────────────────────
// Diff de un escenario (Fase 3, paso 4) — "qué cambié" como FUNCIÓN PURA.
//
// Un escenario describe sus cambios con lo que lleva propio APLICADO SOBRE SU BASE:
// por construcción, eso propio ES el diff del escenario frente a su base inmediata
// (los datos reales, o el escenario padre). Aquí está lo general: contra qué se mide y
// las ediciones de indicadores. Lo que cambian las operaciones de un dominio lo
// describe el dominio (con una elección, `cambiosElectorales`,
// `lib/dominios/electoral/escenario.ts`).
//
// No recalcula resultados: solo lee lo ya almacenado.
// ─────────────────────────────────────────────────────────────────────────────

import type { VersionEscenario } from "./escenario";

/** Contra qué se mide el diff: la base inmediata del escenario. */
export type DiffBase =
  | { kind: "real" }
  | { kind: "escenario"; parentId: string };

/** Indicadores con valores editados a mano, con cuántas ubicaciones tocó cada uno. */
export type DatosEditados = Array<{ codigo: string; unidades: number }>;

/** Contra qué se mide el diff de una versión: su base inmediata. */
export function baseDelDiff(version: Pick<VersionEscenario, "base">): DiffBase {
  return version.base.kind === "escenario" ? { kind: "escenario", parentId: version.base.parentId } : { kind: "real" };
}

/**
 * Cuenta, por indicador, las ubicaciones con un valor editado. La clave de un override
 * puede ser `cod` (todos los periodos) o `cod@periodo` (uno solo): se agrupa por `cod`,
 * que es lo que el usuario reconoce como «el dato».
 */
export function datosEditadosDe(indicadores: VersionEscenario["indicadores"]): DatosEditados {
  const ubicaciones = new Map<string, Set<string>>();
  for (const [codigoUbic, porClave] of Object.entries(indicadores ?? {})) {
    for (const clave of Object.keys(porClave ?? {})) {
      const codigo = clave.split("@")[0];
      const set = ubicaciones.get(codigo) ?? new Set<string>();
      set.add(codigoUbic);
      ubicaciones.set(codigo, set);
    }
  }
  return [...ubicaciones.entries()]
    .map(([codigo, set]) => ({ codigo, unidades: set.size }))
    .sort((a, b) => b.unidades - a.unidades || a.codigo.localeCompare(b.codigo));
}
