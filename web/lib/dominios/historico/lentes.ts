/**
 * Las lentes del dominio histórico: la lente Gobierno, que pinta quién gobierna cada unidad en el
 * año de la cinta. Amplía la unión abierta `Lens` del núcleo (`lib/core/medida.ts`) con
 * `declare module`.
 *
 * Solo tipos: el bundle no lo importa. Lo engancha `lib/store/types.ts` con una reexportación de
 * tipos, para que la ampliación esté en toda compilación que vea `Lens`.
 */

/** Cómo pintar el mapa histórico. */
export type LenteHistorica = { kind: "gobierno" }; // color del partido de quien gobierna cada unidad en el año de la cinta

declare module "@/lib/core/medida" {
  interface LentesDeDominio {
    historico: LenteHistorica;
  }
}
