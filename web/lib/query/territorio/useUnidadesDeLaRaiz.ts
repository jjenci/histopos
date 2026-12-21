"use client";

// ─────────────────────────────────────────────────────────────────────────────
// Las unidades del primer nivel bajo la raíz de la jerarquía (hoy, las comunidades de España) con
// su nombre, para listarlas y nombrarlas sin dibujarlas (generalización, fase 3, C5b). Sustituye a
// `/api/ccaa` y `useComunidades`: nada de una lista propia por nivel con la pertenencia dentro
// (`Comunidad.provincias`), sino el camino general, como las subregiones (`useUnidadesMundo`, C4).
//
//  - QUIÉNES son, de las aristas: las unidades de ese nivel en la jerarquía EFECTIVA
//    (`Hierarchy.unidadesDe`), con las reasignaciones del escenario ya aplicadas: una que se queda
//    sin hijas no está, una virtual viva sí, una que se va a un país virtual sigue estando. Sus
//    hijas, también de las aristas (`childrenOf`): ninguna lista de pertenencia aparte.
//  - CÓMO se llaman, de `/api/ubicaciones?ambito=<la raíz>` (su cartografía de defecto): la consulta
//    con la que la jerarquía ya rotula los niveles de la raíz (`useHierarchy`, una sola petición);
//    las virtuales, por su rótulo.
//  - EN QUÉ ORDEN, el de la base (el de su código, como lo daba `/api/ccaa`) con las virtuales
//    detrás: que una comunidad se vaya a un país virtual no la mueve de sitio en una lista.
//
// Nivel ninguno por su nombre: el de las unidades es el que cuelga de la raíz por su rama.
// ─────────────────────────────────────────────────────────────────────────────

import { useMemo } from "react";
import { codigoOficial, virtualCode } from "@/lib/core/ambito";
import type { Hierarchy } from "@/lib/core/hierarchy";
import { nivelBajoLaRaiz } from "@/lib/core/raiz";
import type { OpcionAmbito } from "@/lib/core/pasosAmbito";
import { useHierarchy } from "@/lib/query/useHierarchy";
import type { Ubicacion } from "@/lib/territorios/ubicaciones";
import type { UbicacionVirtual } from "@/lib/types";

export interface UnidadesDeLaRaiz {
  /** La clave del primer nivel bajo la raíz en la jerarquía (`null` = no hay raíz). */
  nivel: string | null;
  /**
   * Sus unidades en la jerarquía EFECTIVA, con su nombre, en el orden de la base y las virtuales
   * detrás. Vacía mientras llegan sus nombres: una unidad sin nombre no se lista (nunca su clave).
   */
  unidades: OpcionAmbito[];
  /** Todas las de la cartografía, también las que el escenario deja sin hijas, sin virtuales. */
  servidas: OpcionAmbito[];
  /** El nombre de una (servida o virtual viva) por su clave; `undefined` si no se sabe. */
  nombreDe: (codigo: string) => string | undefined;
  /** Sus nombres aún no han llegado. */
  cargando: boolean;
}

const SIN_OPCIONES: OpcionAmbito[] = [];

/** El primer nivel bajo la raíz (`lib/core/raiz.ts`; se reexporta aquí, donde lo buscan sus llamantes). */
export { nivelBajoLaRaiz };

/**
 * Las unidades de `nivel` en la jerarquía efectiva (`efectiva`), nombradas por `servidas` y por las
 * virtuales vivas, en el orden de `base` y las demás detrás. Pura.
 */
export function unidadesNombradas(
  efectiva: Hierarchy,
  base: Hierarchy,
  nivel: string | null,
  servidas: readonly Ubicacion[] | null,
  virtualesVivas: readonly UbicacionVirtual[],
): { unidades: OpcionAmbito[]; servidas: OpcionAmbito[]; nombres: ReadonlyMap<string, string> } {
  const nombres = new Map<string, string>();
  for (const u of servidas ?? []) nombres.set(u.clave, u.nombre);
  const deLaBd = (servidas ?? []).map((u) => ({ codigo: u.clave, nombre: u.nombre }));
  for (const v of virtualesVivas) if (v.nivel === nivel) nombres.set(virtualCode(v.id), v.label);
  if (!nivel || !servidas) return { unidades: SIN_OPCIONES, servidas: deLaBd, nombres };
  const orden = new Map(base.unidadesDe(nivel).map((c, i) => [c, i] as const));
  const fuera = orden.size;
  const unidades = efectiva
    .unidadesDe(nivel)
    .map((codigo, i) => ({ codigo, i: orden.get(codigo) ?? fuera + i }))
    .sort((a, b) => a.i - b.i)
    .flatMap(({ codigo }) => {
      const nombre = nombres.get(codigo);
      return nombre === undefined ? [] : [{ codigo, nombre }];
    });
  return { unidades: unidades.length > 0 ? unidades : SIN_OPCIONES, servidas: deLaBd, nombres };
}

/** Las unidades del primer nivel bajo la raíz, con su nombre (ver la cabecera). */
export function useUnidadesDeLaRaiz(): UnidadesDeLaRaiz {
  const { hierarchy, base, afectados, ubicacionesRaiz, cargandoRaiz } = useHierarchy();
  const nivel = nivelBajoLaRaiz(hierarchy);
  // `?? null`/`?? false`: los tests que doblan `useHierarchy` con un objeto parcial no los traen.
  const servidasRaiz = ubicacionesRaiz ?? null;
  const { unidades, servidas, nombres } = useMemo(
    () => unidadesNombradas(hierarchy, base ?? hierarchy, nivel, servidasRaiz, afectados?.virtualesVivas ?? []),
    [hierarchy, base, nivel, servidasRaiz, afectados],
  );
  const nombreDe = useMemo(() => (codigo: string) => nombres.get(codigoOficial(codigo).trim()), [nombres]);
  const cargando = cargandoRaiz ?? false;
  return useMemo(
    () => ({ nivel, unidades, servidas, nombreDe, cargando }),
    [nivel, unidades, servidas, nombreDe, cargando],
  );
}
