/**
 * Las medidas del dominio electoral: las variantes de `QueryMetric` que leen el resultado de una
 * elección (votos, escaños, grupos, participación, ganador y comparaciones con otra elección).
 * El núcleo (`lib/core/medida.ts`) solo conoce `indicador` y `formula`; este fichero amplía su
 * unión abierta con `declare module`.
 *
 * Solo tipos: el bundle no lo importa. Lo engancha `lib/store/types.ts` con una reexportación de
 * tipos, para que la ampliación esté en toda compilación que vea `QueryMetric`.
 */
import type { Tier, Vuelta } from "@/lib/core/eleccion";

/** Qué medir del resultado electoral en cada territorio. */
export type MedidaElectoral =
  // ─ El resultado entero de la elección activa: lo pintan las lentes electorales (`resultado.ts`).
  //   Lleva su jurisdicción, su vuelta y su nivel de lista (fase 5, P8a2); lo que no dice es el valor
  //   por defecto de hoy: la jurisdicción de la elección que se ve, la 1.ª vuelta y el tier 1. ─
  | { kind: "resultado"; jurisdiccion?: string; vuelta?: Vuelta; tier?: Tier }
  | { kind: "pct_votos";      sigla: string }    // % de votos de un partido (0..1)
  | { kind: "votos_abs";      sigla: string }    // votos absolutos
  | { kind: "escanos";        sigla: string }    // escaños de un partido
  | { kind: "coalicion_pct";  siglas: string[] } // suma de % de votos de varias siglas (por familia normalizada)
  // ─ Grupos/bloques: como coalicion_pct pero match por sigla NORMALIZADa (casa el histórico) ─
  | { kind: "grupo_votos";    siglas: string[] } // suma de votos absolutos del grupo
  | { kind: "grupo_pct";      siglas: string[] } // suma de % de votos válidos del grupo (0..1)
  | { kind: "grupo_escanos";  siglas: string[] } // suma de escaños del grupo
  // ─ Ganador de bloque: el grupo más votado de una clasificación (grupos embebidos) ─
  | { kind: "ganador_bloque"; grupos: Array<{ label: string; color: string; siglas: string[] }> }
  | { kind: "escanos_total" }                    // total escaños de la circunscripción
  | { kind: "participacion" }                    // % de participación (0..1)
  | { kind: "censo" }                            // censo electoral
  // ─ Desglose de la participación (los mismos campos que ya mostraba el Inspector,
  //   ahora métricas de 1ª clase para poder elegirlos/quitarlos como cualquier otro dato) ─
  | { kind: "votantes" }                         // votantes (participación absoluta)
  | { kind: "validos" }                          // votos válidos
  | { kind: "blancos" }                          // votos en blanco
  | { kind: "nulos" }                            // votos nulos
  | { kind: "ganador" }                          // sigla del partido ganador (comparación de texto)
  // ─ Cruzadas: leen otro PERIODO del dominio —otra elección— para el mismo territorio. El periodo es
  //   el id de la elección (fase 5, P8c1); lo guardado antes lo decía en `eleccionId` y se lee igual
  //   (`periodoDeCruzada`, `comparacion.ts`). ─
  | { kind: "ganador_en";          periodo: string }                // sigla ganadora en otra elección (texto)
  | { kind: "delta_pct_votos";     sigla: string; periodo: string } // pct_actual − pct_en(periodo), en puntos (0..1)
  | { kind: "delta_participacion"; periodo: string }                // participacion_actual − participacion_en(periodo)
  | { kind: "flip_vs";             periodo: string };               // 1 si el ganador cambió vs esa elección, 0 si no

declare module "@/lib/core/medida" {
  interface MedidasDeDominio {
    electoral: MedidaElectoral;
  }
}
