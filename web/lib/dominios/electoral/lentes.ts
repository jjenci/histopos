/**
 * Las lentes del dominio electoral: las variantes de `Lens` que pintan el resultado de una
 * elección. El núcleo (`lib/core/medida.ts`) solo conoce `politico` y `query`; este fichero amplía
 * su unión abierta con `declare module`.
 *
 * Solo tipos: el bundle no lo importa. Lo engancha `lib/store/types.ts` con una reexportación de
 * tipos, para que la ampliación esté en toda compilación que vea `Lens`.
 */

/** Cómo pintar el resultado electoral. */
export type LenteElectoral =
  | { kind: "ganador" }
  | { kind: "ganador-gradual" } // color del ganador, intensidad = ventaja sobre el 2º
  | { kind: "participacion" }
  | { kind: "podio"; rank: 1 | 2 | 3 };
// La antigua lente `bloque` se retiró: los Bloques son ahora una TRANSFORMACIÓN global
// (fusión de partidos por clasificación), no una lente. Ver `aplicarClasificacionGlobal`.

declare module "@/lib/core/medida" {
  interface LentesDeDominio {
    electoral: LenteElectoral;
  }
}
