/**
 * COMPARAR CON OTRA ELECCIÓN ES COMPARAR CON OTRO PERIODO (fase 5, P8c1, ELL-74). La elección es el
 * periodo del dominio electoral; su vuelta y su nivel de lista (tier), dimensiones de la medida que se
 * lee en ella (el resultado, `resultado.ts`). Aquí, lo propio de lo electoral de esa idea:
 *
 * - La B del eje tiempo de otra elección es la del núcleo (`BTiempo`, `lib/core/compare.ts`):
 *   `{ periodo: <id de la elección>, medida: <el resultado, con su vuelta y su tier> }`. La escribe
 *   `bDeEleccion`, y la lee `eleccionDeB`.
 * - Su forma GUARDADA no cambia: en un escenario o una vista, `{ eleccionId, vuelta?: 2, tier?: 2 }`; en
 *   la URL, `t:<id>[:v2][:t2]` (`urlVista.ts`). El dominio la declara al núcleo
 *   (`instalarFormaGuardadaB`, abajo), que traduce al escribir y al leer: un build anterior abre lo que
 *   guarda este igual que siempre.
 * - Las medidas cruzadas (`ganador_en`, `delta_pct_votos`, `delta_participacion`, `flip_vs`) llevan el
 *   periodo contra el que leen (`periodo`); lo guardado antes, con `eleccionId`, lo lee `periodoDeCruzada`.
 */
import { instalarFormaGuardadaB, type BTiempo, type CoordenadaB, type CoordenadaBGuardada } from "@/lib/core/compare";
import type { Tier, Vuelta } from "@/lib/core/eleccion";
import {
  esMedidaResultado,
  medidaResultado,
  sanearMedidaResultado,
  tierDeResultado,
  vueltaDeResultado,
  type MedidaResultado,
} from "./resultado";

/** La B de otra elección en su forma de siempre: la que se guarda y la que dice la URL. */
export type BEleccionGuardada = {
  eleccionId: string;
  vuelta?: 2;
  tier?: 2;
};

/**
 * La B de tiempo de otra elección. Lleva además, de solo lectura, `eleccionId` (= `periodo`): la regla
 * del cambio de jurisdicción de `lib/store/eleccionSlice.ts` (fuera de este paso) todavía la reconoce
 * por ese campo. Se va cuando esa regla pregunte `esBDeDominio` (P8a3).
 */
export type BEleccion = BTiempo & { medida: MedidaResultado; readonly eleccionId: string };

/** La B de tiempo de una elección, con su vuelta y su tier (ausentes o 1 = los de por defecto). */
export function bDeEleccion(e: { eleccionId: string; vuelta?: Vuelta | null; tier?: Tier | null }): BEleccion {
  return {
    periodo: e.eleccionId,
    medida: medidaResultado({ vuelta: e.vuelta ?? 1, tier: e.tier ?? 1 }),
    eleccionId: e.eleccionId,
  };
}

/**
 * La elección de una B de tiempo electoral, con la vuelta y el tier que dice (solo si son 2: la forma
 * de siempre). `null` si la B no es de otra elección.
 */
export function eleccionDeB(b: CoordenadaB | null | undefined): BEleccionGuardada | null {
  if (!b || !("periodo" in b) || !b.medida || !esMedidaResultado(b.medida) || !b.periodo) return null;
  const m = b.medida as MedidaResultado;
  return {
    eleccionId: b.periodo,
    ...(vueltaDeResultado(m) === 2 ? { vuelta: 2 as const } : {}),
    ...(tierDeResultado(m) === 2 ? { tier: 2 as const } : {}),
  };
}

/**
 * Una B guardada: la de siempre (`{ eleccionId, vuelta?, tier? }`: solo cuentan los 2, como siempre) o
 * la de memoria (`{ periodo, medida }`). `null` si no es de otra elección.
 */
function leerBEleccion(raw: CoordenadaBGuardada): BTiempo | null {
  if (raw.medida !== undefined) {
    const m = sanearMedidaResultado(raw.medida);
    if (!m || typeof raw.periodo !== "string" || !raw.periodo) return null;
    return bDeEleccion({ eleccionId: raw.periodo, vuelta: vueltaDeResultado(m), tier: tierDeResultado(m) });
  }
  if (typeof raw.eleccionId !== "string" || !raw.eleccionId) return null;
  return bDeEleccion({
    eleccionId: raw.eleccionId,
    vuelta: raw.vuelta === 2 ? 2 : null,
    tier: raw.tier === 2 ? 2 : null,
  });
}

instalarFormaGuardadaB({ escribir: eleccionDeB, leer: leerBEleccion });

// ─── Las medidas cruzadas ────────────────────────────────────────────────────

/**
 * El periodo (la elección) contra el que lee una medida cruzada. Lo guardado antes de P8c1 lo dice en
 * `eleccionId`: las consultas de un escenario o de la BD llegan tal cual se guardaron.
 */
export function periodoDeCruzada(m: unknown): string {
  const r = (m ?? {}) as { periodo?: unknown; eleccionId?: unknown };
  if (typeof r.periodo === "string") return r.periodo;
  return typeof r.eleccionId === "string" ? r.eleccionId : "";
}
