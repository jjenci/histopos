/**
 * El reparto de escaños con la regla como DATO (generalización, fase 5, P4): la regla de la
 * jurisdicción vigente en la fecha de la elección (`elections.regla_reparto`) y, por cada
 * circunscripción, su magnitud y, si lo tiene, su método propio (`elections.v_regla_circunscripcion`).
 * Reparte POR CANDIDATURA: las claves de `votos` son las candidaturas tal como se presentaron en
 * cada circunscripción (quien quiera otra agrupación, por ejemplo el partido canónico, agrupa antes).
 *
 * Sin regla no se reparte: el motor no tiene método ni barrera por defecto. Lo que no sabe hacer lo
 * dice en vez de inventarlo:
 *  - toda la elección `noSoportada`: sin regla, con un método que no implementa, barrera regional
 *    (aún no modelada) o una barrera cuyo ámbito o base no entiende;
 *  - una circunscripción `fija`: su método no está en el motor (`APPORTION_METHODS`), no tiene
 *    magnitud, o su último escaño se decide por sorteo (empate exacto en cociente y en votos). Se
 *    reparte igual cuando se puede, pero quien compare con lo publicado la deja fuera.
 *
 * Puro, sin red. Ni ids de jurisdicción, ni siglas, ni países: todo lo que distingue a una elección
 * llega en la entrada.
 */
import {
  APPORTION_METHODS,
  apportion,
  empateEnElUltimoEscano,
  type ApportionMethod,
  type Reparto,
  type Votos,
} from "./apportion";

/**
 * Dónde se mide la barrera, en las palabras del motor: en cada circunscripción sobre sus votos, sobre
 * el total de la elección (la suma de todas sus circunscripciones) o por región (no soportada). Quien
 * lee la BD traduce `regla_reparto.umbral_ambito` (`circunscripcion`, `nacional`, `regional`): ver
 * `scripts/electoral/volcar-reparto.mjs`.
 */
export type AmbitoBarrera = "cada_circunscripcion" | "total" | "regional";

/** Sobre qué votos se mide la barrera (`regla_reparto.umbral_base`). */
export type BaseBarrera = "validos" | "emitidos";

/** La regla de reparto de una elección (`regla_reparto` vigente en su fecha). */
export interface ReglaReparto {
  /** Código del método en la BD; el motor reparte los de `APPORTION_METHODS`. */
  metodo: string;
  /** Barrera como fracción (0,05 = 5 %); `null` o 0 = sin barrera. */
  umbralPct: number | null;
  /** Dónde se mide la barrera; `null` sin barrera. */
  umbralAmbito: AmbitoBarrera | null;
  umbralBase: BaseBarrera;
}

/** Una circunscripción con sus votos por candidatura. */
export interface CircunscripcionReparto {
  /** Identidad de la circunscripción (la entidad). */
  clave: string;
  /** Escaños que reparte; `null` si la BD no la sabe. */
  magnitud: number | null;
  /**
   * Su método, si difiere del de la regla (`v_regla_circunscripcion`): entonces la barrera de la
   * regla no se le aplica, como en la vista.
   */
  metodo?: string | null;
  /** Votos válidos (candidaturas y blancos). */
  validos: number;
  /** Votos emitidos (válidos y nulos), si la barrera se mide sobre ellos. */
  emitidos?: number | null;
  /** Votos por candidatura. */
  votos: Readonly<Votos>;
}

/** Por qué no se reparte una elección entera. */
export type MotivoNoSoportada =
  | "sin_regla"
  | "metodo_no_implementado"
  | "barrera_regional"
  | "barrera_sin_ambito"
  | "barrera_sin_base"
  /** Solo en `verificarRegla`: todas las circunscripciones son fijas, no hay nada que comparar. */
  | "nada_que_comparar";

/** Por qué una circunscripción no se puede comparar con lo publicado. */
export type MotivoFija = "metodo_no_implementado" | "sin_magnitud" | "empate" | "vacantes";

export interface CircunscripcionFija {
  clave: string;
  motivo: MotivoFija;
}

export interface ResultadoReparto {
  /** `null` si se ha repartido; si no, por qué no (y lo demás va vacío). */
  noSoportada: MotivoNoSoportada | null;
  /** Escaños por circunscripción y candidatura (solo las candidaturas con votos, con 0 si no sacan). */
  porCircunscripcion: Record<string, Reparto>;
  /** Escaños por candidatura en toda la elección. */
  totales: Reparto;
  /** Las circunscripciones que el motor no puede dar por buenas, con su motivo. */
  fijas: CircunscripcionFija[];
}

/** ¿Implementa el motor este método? */
export function metodoImplementado(metodo: string | null | undefined): metodo is ApportionMethod {
  return typeof metodo === "string" && Object.hasOwn(APPORTION_METHODS, metodo);
}

const vacio = (noSoportada: MotivoNoSoportada): ResultadoReparto => ({
  noSoportada,
  porCircunscripcion: {},
  totales: {},
  fijas: [],
});

/** La base de la barrera de una circunscripción, o `null` si no la trae. */
function baseDe(c: CircunscripcionReparto, base: BaseBarrera): number | null {
  if (base === "validos") return c.validos;
  if (base === "emitidos") return c.emitidos ?? null;
  return null;
}

/**
 * Por qué no se puede repartir la elección con esta regla, o `null` si se puede. La barrera se
 * entiende si es por circunscripción o sobre el total, y su base está en todas las circunscripciones.
 */
function soporte(regla: ReglaReparto | null, circs: readonly CircunscripcionReparto[]): MotivoNoSoportada | null {
  if (!regla) return "sin_regla";
  // El método de la regla (el voto limitado, una segunda vuelta…): las circunscripciones con
  // método propio que el motor sí sepa no bastan para dar la elección por repartida.
  if (!metodoImplementado(regla.metodo)) return "metodo_no_implementado";
  if (!regla.umbralPct) return null;
  if (regla.umbralAmbito === "regional") return "barrera_regional";
  if (regla.umbralAmbito !== "cada_circunscripcion" && regla.umbralAmbito !== "total") return "barrera_sin_ambito";
  // La base solo hace falta donde la barrera se aplica: las de método propio no la llevan.
  const conBarrera = circs.filter((c) => !c.metodo || c.metodo === regla.metodo);
  if (conBarrera.some((c) => baseDe(c, regla.umbralBase) === null)) return "barrera_sin_base";
  return null;
}

/**
 * Las candidaturas que pasan la barrera sobre el total: sus votos en todas las circunscripciones
 * frente a la fracción de la suma de las bases. `null` si la barrera no es sobre el total.
 */
function pasanBarreraTotal(regla: ReglaReparto, circs: readonly CircunscripcionReparto[]): Set<string> | null {
  if (!regla.umbralPct || regla.umbralAmbito !== "total") return null;
  const suma: Votos = {};
  let base = 0;
  for (const c of circs) {
    base += baseDe(c, regla.umbralBase) ?? 0;
    for (const [k, v] of Object.entries(c.votos)) suma[k] = (suma[k] ?? 0) + v;
  }
  const umbral = regla.umbralPct * base;
  return new Set(Object.keys(suma).filter((k) => suma[k] >= umbral));
}

/**
 * Reparte los escaños de cada circunscripción con la regla. Devuelve los escaños por candidatura,
 * en cada circunscripción y en total, y lo que no ha podido dar por bueno.
 */
export function repartir(
  regla: ReglaReparto | null,
  circunscripciones: readonly CircunscripcionReparto[],
): ResultadoReparto {
  const motivo = soporte(regla, circunscripciones);
  if (motivo || !regla) return vacio(motivo ?? "sin_regla");

  const totalPasan = pasanBarreraTotal(regla, circunscripciones);
  const porCircunscripcion: Record<string, Reparto> = {};
  const totales: Reparto = {};
  const fijas: CircunscripcionFija[] = [];

  for (const c of circunscripciones) {
    const metodo = c.metodo ?? regla.metodo;
    const propio = metodo !== regla.metodo;
    const ceros: Reparto = Object.fromEntries(Object.keys(c.votos).map((k) => [k, 0]));
    if (!metodoImplementado(metodo)) {
      fijas.push({ clave: c.clave, motivo: "metodo_no_implementado" });
      porCircunscripcion[c.clave] = ceros;
      continue;
    }
    if (c.magnitud === null || !Number.isFinite(c.magnitud)) {
      fijas.push({ clave: c.clave, motivo: "sin_magnitud" });
      porCircunscripcion[c.clave] = ceros;
      continue;
    }

    // La barrera de la regla (no la lleva una circunscripción con método propio). La comparación
    // es la de `apportion`: pasa quien llega al umbral.
    let candidatas = Object.keys(c.votos);
    if (!propio && regla.umbralPct) {
      if (totalPasan) {
        candidatas = candidatas.filter((k) => totalPasan.has(k));
      } else {
        const umbral = regla.umbralPct * (baseDe(c, regla.umbralBase) ?? 0);
        candidatas = candidatas.filter((k) => c.votos[k] >= umbral);
      }
    }
    const elegibles: Votos = Object.fromEntries(candidatas.map((k) => [k, c.votos[k]]));
    const reparto = { ...ceros, ...apportion(elegibles, c.magnitud, c.validos, metodo, 0) };
    if (empateEnElUltimoEscano(elegibles, c.magnitud, c.validos, metodo)) {
      fijas.push({ clave: c.clave, motivo: "empate" });
    }
    porCircunscripcion[c.clave] = reparto;
    for (const [k, e] of Object.entries(reparto)) if (e) totales[k] = (totales[k] ?? 0) + e;
  }
  return { noSoportada: null, porCircunscripcion, totales, fijas };
}
