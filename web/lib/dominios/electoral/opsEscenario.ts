/**
 * Las operaciones de escenario del dominio electoral (generalización, fase 2, E18, ELL-15): lo
 * que una versión del escenario (`VersionEscenario`, `lib/core/escenario.ts`) lleva de una
 * elección. El núcleo solo conoce las ediciones generales; este fichero amplía sus
 * `OperacionesDeDominio` con `declare module`, así que el núcleo no lo importa.
 *
 * Solo tipos: el bundle no lo importa. Lo engancha `lib/store/types.ts` con una reexportación de
 * tipos, para que la ampliación esté en toda compilación que vea `VersionEscenario` (lo exige
 * `lib/dominios/__tests__/unionesAbiertas.test.ts`). Lo que se hace con ellas va en
 * `escenario.ts`.
 */
import type { VersionEscenario } from "@/lib/core/escenario";
import type { ApportionMethod } from "./motor/apportion";
import type { Edits } from "./motor/edits";
import type { Deltas, Transferencia } from "./motor/swing";

/**
 * Lo que un escenario hace con una elección. En un escenario `local` vale solo en la elección en
 * que se hizo (`eleccionId`): cambiar de elección lo vacía (ELL-17). En uno `global`, en todas.
 */
export interface OpsElectorales {
  /** La elección en que se hicieron. */
  eleccionId: string;
  /** Swing por sigla, en puntos. */
  deltas: Deltas;
  /** Trasvases de voto entre partidos, aplicados antes del swing. */
  transferencias: Transferencia[];
  /** La regla de reparto con que se reparten los escaños. */
  method: ApportionMethod;
  umbralPct: number;
  /** Ediciones de votos, escaños, participación y partidos (y las fusiones de los Bloques). */
  edits: Edits;
}

declare module "@/lib/core/escenario" {
  interface OperacionesDeDominio {
    electoral: OpsElectorales;
  }
}

/**
 * El nombre de siempre de una versión del escenario mirando una elección. Es la misma
 * `VersionEscenario`: lo electoral va en `ops.electoral` (`opsElectorales`, `escenario.ts`).
 */
export type SimVersion = VersionEscenario;
