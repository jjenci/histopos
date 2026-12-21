// Métodos de reparto de escaños de una circunscripción (D'Hondt y los demás).
//
// Dos familias:
//   * Divisores (medias más altas): D'Hondt, Sainte-Laguë (y mod.), Imperiali,
//     Danés, Adams, Huntington-Hill. Se generan cocientes votos/divisor(s) y se
//     toman los N mayores.
//   * Cuota (resto mayor): Hare, Droop, Hagenbach-Bischoff, Imperiali. Se asigna
//     floor(votos/cuota) y los escaños restantes por mayor resto.
//
// La barrera (umbral) se aplica POR CIRCUNSCRIPCIÓN sobre votos válidos, igual
// que en el Congreso español, antes de repartir.

export type Votos = Record<string, number>;
export type Reparto = Record<string, number>;

export const APPORTION_METHODS = {
  dhondt: { label: "D'Hondt", family: "divisor" },
  sainte_lague: { label: "Sainte-Laguë", family: "divisor" },
  sainte_lague_mod: { label: "Sainte-Laguë mod.", family: "divisor" },
  imperiali: { label: "Imperiali (divisor)", family: "divisor" },
  danish: { label: "Danés", family: "divisor" },
  adams: { label: "Adams", family: "divisor" },
  huntington_hill: { label: "Huntington-Hill", family: "divisor" },
  hare: { label: "Hare (resto mayor)", family: "quota" },
  droop: { label: "Droop", family: "quota" },
  hagenbach_bischoff: { label: "Hagenbach-Bischoff", family: "quota" },
  imperiali_quota: { label: "Imperiali (cuota)", family: "quota" },
} as const;

export type ApportionMethod = keyof typeof APPORTION_METHODS;

/**
 * El método con que nace una simulación del camino de hoy (`opsVacias`, `sanearOpsElectorales`,
 * el re-reparto de «Real» y el de los grupos sin escenario). No es la regla del motor: `apportion`
 * y `repartir` (`reparto.ts`) la reciben siempre. Se va cuando la simulación lea la regla de la
 * elección (fase 5, P7).
 */
export const DEFAULT_METHOD: ApportionMethod = "dhondt";

/** Divisor para el escaño nº s ya asignado (s = 0, 1, 2, …). */
function divisorAt(method: ApportionMethod, s: number): number {
  switch (method) {
    case "dhondt":
      return s + 1; // 1, 2, 3, …
    case "sainte_lague":
      return 2 * s + 1; // 1, 3, 5, …
    case "sainte_lague_mod":
      return s === 0 ? 1.4 : 2 * s + 1; // 1.4, 3, 5, …
    case "imperiali":
      return (s + 2) / 2; // 1, 1.5, 2, …
    case "danish":
      return 3 * s + 1; // 1, 4, 7, …
    case "adams":
      return s; // 0, 1, 2, … (s=0 ⇒ cociente ∞: garantiza 1er escaño)
    case "huntington_hill":
      return Math.sqrt(s * (s + 1)); // 0, √2, √6, …
    default:
      return s + 1;
  }
}

function quotaValue(method: ApportionMethod, validos: number, escanos: number): number {
  switch (method) {
    case "hare":
      return validos / escanos;
    case "droop":
      return Math.floor(validos / (escanos + 1)) + 1;
    case "hagenbach_bischoff":
      return validos / (escanos + 1);
    case "imperiali_quota":
      return validos / (escanos + 2);
    default:
      return validos / escanos;
  }
}

type Cociente = { cand: string; cociente: number };

/** Los cocientes de las `elegibles`, de mayor a menor, en el orden en que se dan los escaños. */
function cocientesOrdenados(
  votos: Votos,
  escanos: number,
  elegibles: string[],
  method: ApportionMethod,
): Cociente[] {
  const cocientes: Cociente[] = [];
  for (const k of elegibles) {
    const v = votos[k];
    for (let s = 0; s < escanos; s++) {
      const d = divisorAt(method, s);
      const cociente = d === 0 ? (v > 0 ? Infinity : 0) : v / d;
      cocientes.push({ cand: k, cociente });
    }
  }
  // A igual cociente, la candidatura con más votos totales (LOREG art. 163.1.d). Y
  // la igualdad se pregunta antes de restar: con Adams y Huntington-Hill el primer
  // divisor es 0 y TODOS los primeros cocientes son ∞ (∞ − ∞ = NaN); sin desempate,
  // esos primeros escaños se daban por orden de clave, no por votos.
  cocientes.sort((a, b) =>
    a.cociente === b.cociente ? votos[b.cand] - votos[a.cand] : b.cociente - a.cociente,
  );
  return cocientes;
}

function apportionDivisor(
  votos: Votos,
  escanos: number,
  elegibles: string[],
  method: ApportionMethod,
): Reparto {
  const out: Reparto = Object.fromEntries(Object.keys(votos).map((k) => [k, 0]));
  for (const { cand } of cocientesOrdenados(votos, escanos, elegibles, method).slice(0, escanos)) out[cand] += 1;
  return out;
}

function apportionQuota(
  votos: Votos,
  escanos: number,
  elegibles: string[],
  method: ApportionMethod,
  validos: number,
): Reparto {
  const out: Reparto = Object.fromEntries(Object.keys(votos).map((k) => [k, 0]));
  const q = quotaValue(method, validos, escanos);
  if (q <= 0) return out;

  const restos: Array<{ cand: string; resto: number }> = [];
  let asignados = 0;
  for (const k of elegibles) {
    const a = Math.floor(votos[k] / q);
    out[k] = a;
    asignados += a;
    restos.push({ cand: k, resto: votos[k] / q - a });
  }

  // Sobreasignación (posible con Droop/Imperiali): quitar al menor resto.
  while (asignados > escanos) {
    const conEscano = restos
      .filter((r) => out[r.cand] > 0)
      .sort((a, b) => a.resto - b.resto);
    if (conEscano.length === 0) break;
    out[conEscano[0].cand] -= 1;
    asignados -= 1;
  }

  // Escaños restantes por mayor resto.
  const porResto = [...restos].sort((a, b) => b.resto - a.resto || votos[b.cand] - votos[a.cand]);
  let i = 0;
  while (asignados < escanos && porResto.length > 0) {
    out[porResto[i % porResto.length].cand] += 1;
    asignados += 1;
    i += 1;
  }
  return out;
}

/**
 * Reparte `escanos` entre las candidaturas de `votos` según `method`, aplicando
 * antes la barrera `umbralPct` sobre `votosValidos`. La regla (método y barrera) la
 * pone siempre quien llama: el motor no tiene una por defecto.
 */
export function apportion(
  votos: Votos,
  escanos: number,
  votosValidos: number,
  method: ApportionMethod,
  umbralPct: number,
): Reparto {
  const out: Reparto = Object.fromEntries(Object.keys(votos).map((k) => [k, 0]));
  if (escanos <= 0 || Object.keys(votos).length === 0) return out;

  const umbral = umbralPct * votosValidos;
  const elegibles = Object.keys(votos).filter((k) => votos[k] >= umbral && votos[k] > 0);
  if (elegibles.length === 0) return out;

  return APPORTION_METHODS[method].family === "quota"
    ? apportionQuota(votos, escanos, elegibles, method, votosValidos)
    : apportionDivisor(votos, escanos, elegibles, method);
}

/**
 * ¿Se decide el último escaño por sorteo? Pasa cuando la última candidatura que entra y la
 * primera que se queda fuera empatan en cociente (o en resto, con los métodos de cuota) y
 * también en votos, el desempate de `apportion`: la ley lo resuelve entonces por sorteo, y
 * el reparto calculado no puede saber a quién le tocó. `votos` son solo las candidaturas
 * que pasan la barrera.
 */
export function empateEnElUltimoEscano(
  votos: Votos,
  escanos: number,
  votosValidos: number,
  method: ApportionMethod,
): boolean {
  const elegibles = Object.keys(votos).filter((k) => votos[k] > 0);
  if (escanos <= 0 || elegibles.length === 0) return false;
  let dentro: Cociente | undefined;
  let fuera: Cociente | undefined;
  if (APPORTION_METHODS[method].family === "quota") {
    const q = quotaValue(method, votosValidos, escanos);
    if (q <= 0) return false;
    let asignados = 0;
    const restos = elegibles.map((k) => {
      const a = Math.floor(votos[k] / q);
      asignados += a;
      return { cand: k, cociente: votos[k] / q - a };
    });
    const quedan = escanos - asignados;
    if (quedan <= 0 || quedan >= restos.length) return false;
    restos.sort((a, b) => b.cociente - a.cociente || votos[b.cand] - votos[a.cand]);
    [dentro, fuera] = [restos[quedan - 1], restos[quedan]];
  } else {
    const cocientes = cocientesOrdenados(votos, escanos, elegibles, method);
    if (cocientes.length <= escanos) return false;
    [dentro, fuera] = [cocientes[escanos - 1], cocientes[escanos]];
  }
  return (
    dentro.cand !== fuera.cand && dentro.cociente === fuera.cociente && votos[dentro.cand] === votos[fuera.cand]
  );
}
