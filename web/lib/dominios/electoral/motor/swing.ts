// Lógica de "swing nacional" para el simulador.
//
// El usuario ajusta puntos porcentuales para cada partido (Δpp). En cada
// circunscripción aplicamos:
//   * partidos ajustados:   votos' = votos + Δpp · votos_válidos / 100
//   * partidos no ajustados: absorben la diferencia proporcional a su peso.
// Ningún partido baja de 0 y el total de votos a candidaturas se conserva.

import type { CircunscripcionBase } from "@/lib/types";
import { apportion, type ApportionMethod, type Reparto } from "./apportion";

export type Deltas = Record<string, number>; // sigla → Δpp (-100..+100)

/**
 * Trasvase de voto entre dos partidos: una fracción `pct` (0..100) de los votos
 * del partido `desde` pasa al partido `hacia`. Se aplica por circunscripción,
 * proporcional a donde el origen tiene voto, así que nunca deja votos negativos
 * y conserva el total de votos válidos.
 */
export type Transferencia = {
  desde: string; // sigla origen
  hacia: string; // sigla destino
  pct: number; // % de los votos de `desde` que se trasladan (0..100)
};

/**
 * Aplica una lista de transferencias en orden sobre los votos de una
 * circunscripción (las posteriores ven el resultado de las previas). Devuelve un
 * objeto nuevo; no muta la entrada.
 */
export function applyTransfers(
  votosPorPartido: Record<string, number>,
  transferencias: Transferencia[],
): Record<string, number> {
  const v = { ...votosPorPartido };
  for (const t of transferencias) {
    if (!t || !t.pct || t.desde === t.hacia) continue;
    const disponible = v[t.desde] ?? 0;
    if (disponible <= 0) continue;
    const frac = Math.max(0, Math.min(1, t.pct / 100));
    const monto = disponible * frac;
    v[t.desde] = disponible - monto;
    v[t.hacia] = (v[t.hacia] ?? 0) + monto;
  }
  return v;
}

export function applySwing(
  c: CircunscripcionBase,
  deltas: Deltas,
): Record<string, number> {
  const v = { ...c.votos_por_partido };
  if (c.votos_validos <= 0) return v;

  // 1) Aplicar Δpp a los partidos ajustados. El delta que cuenta es el que de verdad
  //    se aplicó: un partido con el 3 % al que se le quitan 10 pp solo puede ceder
  //    su 3 %, y repartir los 10 entre el resto inventaba votos.
  let deltaNeto = 0;
  const ajustados = new Set<string>();
  for (const [sigla, pp] of Object.entries(deltas)) {
    if (!pp) continue;
    const antes = v[sigla] ?? 0;
    const despues = Math.max(0, antes + (pp / 100) * c.votos_validos);
    v[sigla] = despues;
    deltaNeto += despues - antes;
    ajustados.add(sigla);
  }
  if (deltaNeto === 0) return v;

  // 2) Absorber el delta neto entre el resto, proporcionalmente.
  const noAjustados = Object.keys(v).filter((s) => !ajustados.has(s));
  const sumaResto = noAjustados.reduce((s, k) => s + v[k], 0);
  if (sumaResto > 0 && sumaResto >= deltaNeto) {
    const factor = (sumaResto - deltaNeto) / sumaResto;
    for (const k of noAjustados) v[k] *= factor;
    return v;
  }

  // 3) El resto no puede absorberlo (no hay resto, o pide más de lo que tiene): se
  //    queda a 0 y los ajustados se reescalan al total de antes. El swing mueve voto
  //    entre candidaturas, nunca cambia cuánto voto hay.
  for (const k of noAjustados) v[k] = 0;
  const sumaAjustados = [...ajustados].reduce((s, k) => s + v[k], 0);
  if (sumaAjustados > 0) {
    const factor = (sumaAjustados + sumaResto - deltaNeto) / sumaAjustados;
    for (const k of ajustados) v[k] *= factor;
  }
  return v;
}

export type ResultadoSimulacion = {
  /** Escaños totales por sigla a nivel nacional. */
  totales: Reparto;
  /** Escaños por (codigo_ine_provincia, sigla). */
  porProvincia: Record<string, Reparto>;
  /** Votos nacionales por sigla tras el swing (para % y voto perdido). */
  votosNacional: Record<string, number>;
};

/** La regla del reparto la pone quien simula (la de su escenario): el motor no tiene una por defecto. */
export type SimularOpts = {
  method: ApportionMethod;
  umbralPct: number;
  /** Trasvases de voto entre partidos, aplicados antes del swing. */
  transferencias?: Transferencia[];
};

export function simular(
  circunscripciones: CircunscripcionBase[],
  deltas: Deltas,
  opts: SimularOpts,
): ResultadoSimulacion {
  const { method, umbralPct } = opts;
  const transferencias = opts.transferencias ?? [];
  const totales: Reparto = {};
  const porProvincia: Record<string, Reparto> = {};
  const votosNacional: Record<string, number> = {};
  for (const c of circunscripciones) {
    const trasvasado = applyTransfers(c.votos_por_partido, transferencias);
    const votos = applySwing({ ...c, votos_por_partido: trasvasado }, deltas);
    for (const [k, v] of Object.entries(votos)) {
      votosNacional[k] = (votosNacional[k] ?? 0) + v;
    }
    const reparto = apportion(votos, c.escanos, c.votos_validos, method, umbralPct);
    porProvincia[c.clave] = reparto;
    for (const [k, e] of Object.entries(reparto)) {
      if (!e) continue;
      totales[k] = (totales[k] ?? 0) + e;
    }
  }
  return { totales, porProvincia, votosNacional };
}
