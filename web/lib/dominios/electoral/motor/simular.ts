/**
 * La simulación con la regla como dato (generalización, fase 5, P4 y P7a): TODAS las operaciones del
 * escenario electoral de hoy —ediciones de votos, de escaños y de participación de una
 * circunscripción, partidos ocultos o renombrados, trasvases, swing y la regla (método y barrera)
 * elegida por el usuario— sobre los votos POR CANDIDATURA de cada circunscripción, repartidos con
 * la regla (`repartir`, `reparto.ts`) y presentados por partido canónico.
 *
 * Las operaciones se expresan por partido, como hoy, y se aplican en el orden de hoy
 * (`resolveScenario.ts`): por cada escenario de la cadena, del más lejano al propio, ediciones →
 * trasvases → swing; y la regla, la del propio. Son las mismas funciones del motor de hoy
 * (`applyEdits`, `applyTransfers`, `applySwing`) sobre los votos de cada partido.
 *
 * Dos modos (`ModoSimulacion`, que decide `conservar.ts`):
 *  - por partido (`porCandidatura: false`, lo de hoy): las candidaturas que comparten partido
 *    canónico se suman antes de repartir. Da lo mismo que `resolveScenario`, Navarra incluida.
 *  - por candidatura (`true`): el cambio de un partido se reparte entre sus candidaturas en
 *    proporción a sus votos, y se reparte con las candidaturas tal como compitieron: sin cambios da
 *    los escaños publicados aunque dos candidaturas compartan partido. Un partido que gana votos
 *    donde no tenía candidatura compite con una propia (su clave de partido).
 *
 * Lo que es del territorio y no del voto (reasignaciones, distrito único, el re-reparto por bloques de
 * `grupos.ts`) no está aquí. Las fusiones de partidos de `Edits` (los Bloques) se aplican como hoy, por
 * partido; por candidatura, el partido fusionado compite con una candidatura propia.
 *
 * Lo consume la operación del escenario (`../simulacion.ts`, fase 5, P7b): las circunscripciones con su
 * reparto (`simularConRegla`) y lo que no reparte —municipios, secciones, el Editor— solo con el voto
 * (`simularVotos`). Puro.
 */
import type { CircunscripcionBase } from "@/lib/types";
import type { Reparto, Votos } from "./apportion";
import { applyEdits, emptyEdits, type Edits } from "./edits";
import { repartir, type CircunscripcionReparto, type CircunscripcionFija, type MotivoNoSoportada, type ReglaReparto } from "./reparto";
import { applySwing, applyTransfers, type Deltas, type Transferencia } from "./swing";

/** Una circunscripción con sus votos por candidatura y, si la trae, su participación. */
export interface CircunscripcionSimulable extends CircunscripcionReparto {
  censo?: number | null;
  votantes?: number | null;
  blancos?: number | null;
  nulos?: number | null;
}

/** Una elección lista para simular: su regla, sus circunscripciones y de qué partido es cada candidatura. */
export interface EleccionSimulable {
  regla: ReglaReparto | null;
  circunscripciones: readonly CircunscripcionSimulable[];
  /** Candidatura → partido canónico. Una candidatura sin partido es su propio partido. */
  partidoDe: Readonly<Record<string, string>>;
}

/** Lo que cambia un escenario, por partido (las mismas operaciones que `OpsElectorales` de hoy). */
export interface OpsSimulacion {
  /**
   * Ediciones por partido y por circunscripción (con la `clave` de las circunscripciones de la
   * elección): votos, escaños y participación de una circunscripción; partidos ocultos, renombrados
   * o fusionados. Se aplican antes de los trasvases.
   */
  edits?: Edits;
  /** Trasvases entre partidos, aplicados tras las ediciones y antes del swing. */
  transferencias?: readonly Transferencia[];
  /** Partido → puntos porcentuales sobre los válidos de cada circunscripción. */
  deltas?: Deltas;
  /** La regla elegida en el escenario (`reglaElegida`); sin ella, la de la elección. */
  regla?: ReglaReparto;
}

/**
 * Las operaciones de un escenario, o las de toda su cadena de derivación: la del escenario más lejano
 * primero y la del propio al final. Cada una se aplica sobre el voto que deja la anterior; la regla es
 * la del propio.
 */
export type CadenaOps = OpsSimulacion | readonly OpsSimulacion[];

/** Cómo se reparte: por candidatura o sumando antes las candidaturas de un mismo partido. */
export interface ModoSimulacion {
  porCandidatura: boolean;
}

/** El voto de una circunscripción tras la simulación, por partido. */
export interface VotoSimulado {
  /** Escaños que reparte (con la edición de escaños); `null` si no se sabe. */
  magnitud: number | null;
  /** Votos por partido. */
  votos: Record<string, number>;
  validos: number;
  censo?: number | null;
  votantes?: number | null;
  blancos?: number | null;
  nulos?: number | null;
}

export interface ResultadoSimulado {
  /** `null` si se ha repartido; si no, por qué no. */
  noSoportada: MotivoNoSoportada | null;
  /** Escaños por circunscripción y partido. */
  porCircunscripcion: Record<string, Reparto>;
  /** Escaños por partido en toda la elección. */
  totales: Reparto;
  /** Votos por partido en toda la elección tras la simulación. */
  total: Record<string, number>;
  /** El voto de cada circunscripción tras la simulación (votos por partido y participación). */
  circunscripciones: Record<string, VotoSimulado>;
  /** Las circunscripciones que el motor no puede dar por buenas (`repartir`). */
  fijas: CircunscripcionFija[];
}

/**
 * La regla que elige el usuario en el editor (método y barrera, `OpsElectorales.method` y
 * `umbralPct`) como regla del motor: dónde se mide la barrera y sobre qué votos, los de la regla de la
 * elección (por circunscripción y sobre los válidos si la elección no tiene regla, como hoy).
 */
export function reglaElegida(metodo: string, umbralPct: number, deLaEleccion: ReglaReparto | null): ReglaReparto {
  return {
    metodo,
    umbralPct,
    umbralAmbito: umbralPct ? (deLaEleccion?.umbralAmbito ?? "cada_circunscripcion") : null,
    umbralBase: deLaEleccion?.umbralBase ?? "validos",
  };
}

/** Suma por partido unos números por candidatura. */
function porPartido(xs: Readonly<Record<string, number>>, partidoDe: (k: string) => string): Record<string, number> {
  const out: Record<string, number> = {};
  for (const [k, v] of Object.entries(xs)) {
    const p = partidoDe(k);
    out[p] = (out[p] ?? 0) + v;
  }
  return out;
}

const SIN_EDICIONES: Edits = emptyEdits();

/** La circunscripción por partido tras la cadena de operaciones (ediciones → trasvases → swing en cada una). */
function votoPorPartido(c: CircunscripcionSimulable, antes: Record<string, number>, cadena: readonly OpsSimulacion[]): CircunscripcionBase {
  let b: CircunscripcionBase = {
    clave: c.clave,
    nombre: c.clave,
    escanos: c.magnitud ?? 0,
    votos_validos: c.validos,
    votos_por_partido: antes,
    censo: c.censo ?? undefined,
    votantes: c.votantes ?? undefined,
    blancos: c.blancos ?? undefined,
    nulos: c.nulos ?? undefined,
  };
  for (const ops of cadena) {
    [b] = applyEdits([b], ops.edits ?? SIN_EDICIONES);
    const trasvasado = applyTransfers(b.votos_por_partido, [...(ops.transferencias ?? [])]);
    b = { ...b, votos_por_partido: applySwing({ ...b, votos_por_partido: trasvasado }, ops.deltas ?? {}) };
  }
  return b;
}

/** Los votos por candidatura tras mover los de sus partidos (`antes` → `despues`), en proporción. */
function repartirEntreCandidaturas(
  votos: Readonly<Votos>,
  partidoDe: (k: string) => string,
  antes: Record<string, number>,
  despues: Record<string, number>,
): Votos {
  const out: Votos = {};
  for (const [k, v] of Object.entries(votos)) {
    const p = partidoDe(k);
    const [a, d] = [antes[p] ?? 0, despues[p] ?? 0];
    // Sin cambio, los votos tal cual (ni una multiplicación que redondee).
    out[k] = d === a ? v : a > 0 ? (v * d) / a : 0;
  }
  // Un partido que no tenía candidatura aquí y ahora tiene votos compite con la suya.
  for (const [p, d] of Object.entries(despues)) {
    if (d > 0 && !(antes[p] > 0)) out[p] = (out[p] ?? 0) + d;
  }
  return out;
}

/** Los votos emitidos tras editar la participación: válidos y nulos si se saben, o los de antes movidos con los válidos. */
function emitidosTras(c: CircunscripcionSimulable, b: CircunscripcionBase): number | null {
  if (c.emitidos == null) return null;
  if (b.nulos != null) return b.votos_validos + b.nulos;
  return c.emitidos + (b.votos_validos - c.validos);
}

const comoCadena = (ops: CadenaOps): readonly OpsSimulacion[] => (Array.isArray(ops) ? ops : [ops as OpsSimulacion]);

/**
 * El voto de cada circunscripción tras la cadena de operaciones, por partido y SIN repartir (lo que no
 * reparte escaños: los municipios y las secciones bajo un escenario, la base de la que parte el Editor).
 * Los mismos números que `simularConRegla` da en `circunscripciones` (por partido).
 */
export function simularVotos(circunscripciones: readonly CircunscripcionSimulable[], ops: CadenaOps): Record<string, VotoSimulado> {
  const cadena = comoCadena(ops);
  const out: Record<string, VotoSimulado> = {};
  for (const c of circunscripciones) {
    const b = votoPorPartido(c, porPartido(c.votos, (k) => k), cadena);
    out[c.clave] = votoSimulado(c, b, b.votos_por_partido, cadena);
  }
  return out;
}

/** El voto simulado de `c`, con la magnitud editada si alguna capa la edita. */
function votoSimulado(c: CircunscripcionSimulable, b: CircunscripcionBase, votos: Record<string, number>, cadena: readonly OpsSimulacion[]): VotoSimulado {
  const escanosEditados = cadena.some((o) => o.edits?.escanos[c.clave] != null);
  return {
    magnitud: escanosEditados ? b.escanos : c.magnitud,
    votos,
    validos: b.votos_validos,
    censo: b.censo,
    votantes: b.votantes,
    blancos: b.blancos,
    nulos: b.nulos,
  };
}

/**
 * Simula la elección: aplica la cadena de operaciones por partido, reparte los escaños con la regla
 * (la elegida en el escenario o, sin ella, la de la elección) por candidatura o por partido según
 * `modo`, y lo presenta por partido.
 */
export function simularConRegla(eleccion: EleccionSimulable, ops: CadenaOps, modo: ModoSimulacion): ResultadoSimulado {
  const cadena = comoCadena(ops);
  const partidoDeCandidatura = (k: string) => eleccion.partidoDe[k] ?? k;
  // Por partido, las «candidaturas» que se reparten ya son los partidos.
  const partidoDe = modo.porCandidatura ? partidoDeCandidatura : (k: string) => k;

  const circunscripciones: CircunscripcionReparto[] = [];
  const voto: Record<string, VotoSimulado> = {};
  for (const c of eleccion.circunscripciones) {
    const antes = porPartido(c.votos, partidoDeCandidatura);
    const b = votoPorPartido(c, antes, cadena);
    const votos = modo.porCandidatura
      ? repartirEntreCandidaturas(c.votos, partidoDeCandidatura, antes, b.votos_por_partido)
      : b.votos_por_partido;
    const v = votoSimulado(c, b, modo.porCandidatura ? porPartido(votos, partidoDe) : votos, cadena);
    circunscripciones.push({
      clave: c.clave,
      magnitud: v.magnitud,
      metodo: c.metodo,
      validos: b.votos_validos,
      emitidos: emitidosTras(c, b),
      votos,
    });
    voto[c.clave] = v;
  }

  const r = repartir(cadena.at(-1)?.regla ?? eleccion.regla, circunscripciones);
  const total: Record<string, number> = {};
  for (const v of Object.values(voto)) {
    for (const [p, n] of Object.entries(v.votos)) total[p] = (total[p] ?? 0) + n;
  }
  const porCircunscripcion: Record<string, Reparto> = {};
  for (const [clave, reparto] of Object.entries(r.porCircunscripcion)) {
    porCircunscripcion[clave] = porPartido(reparto, partidoDe);
  }
  return {
    noSoportada: r.noSoportada,
    porCircunscripcion,
    totales: porPartido(r.totales, partidoDe),
    total,
    circunscripciones: voto,
    fijas: r.fijas,
  };
}
