/**
 * ¿Reproduce la regla los escaños publicados? (generalización, fase 5, P4; decisión 9 del dueño: la
 * simulación solo se enciende en las jurisdicciones cuya regla reproduce lo publicado).
 *
 * Con lo publicado de una elección —votos por candidatura y circunscripción, válidos (y emitidos si
 * la barrera los usa), magnitudes y escaños— y su regla, reparte con el mismo motor que simula
 * (`repartir`, `reparto.ts`) y compara circunscripción a circunscripción. Quedan fuera de la
 * comparación, y se dicen, las circunscripciones «fijas»: método que el motor no implementa, sin
 * magnitud, vacantes (se publicaron menos escaños de los que reparte) o último escaño por sorteo.
 * Cualquier otra diferencia es «no reproduce».
 *
 * Puro, sin red: lo publicado lo lee quien llama (el servidor del módulo, o los fixtures de los tests).
 */
import type { Reparto } from "./apportion";
import {
  repartir,
  type CircunscripcionFija,
  type CircunscripcionReparto,
  type MotivoNoSoportada,
  type ReglaReparto,
} from "./reparto";

/** Una circunscripción con lo publicado: sus votos y sus escaños por candidatura. */
export interface CircunscripcionPublicada extends CircunscripcionReparto {
  escanos: Readonly<Reparto>;
}

/** Lo publicado de una elección y su regla. */
export interface EleccionPublicada {
  regla: ReglaReparto | null;
  circunscripciones: readonly CircunscripcionPublicada[];
}

export interface DiferenciaReparto {
  clave: string;
  /** Escaños publicados (solo los que sacan alguno). */
  publicado: Reparto;
  /** Escaños calculados (ídem). */
  calculado: Reparto;
}

export type Veredicto = "reproduce" | "no_reproduce" | "no_soportada";

export interface VeredictoRegla {
  veredicto: Veredicto;
  /** Con `no_soportada`, por qué. */
  motivo: MotivoNoSoportada | null;
  /** Circunscripciones comparadas (todas menos las fijas). */
  comparadas: number;
  diferencias: DiferenciaReparto[];
  fijas: CircunscripcionFija[];
}

export interface OpcionesVerificar {
  /**
   * Agrupa las candidaturas antes de repartir (por ejemplo, por partido canónico): los votos y los
   * escaños publicados de las de un mismo grupo se suman y compiten juntas. Sin ella, por candidatura.
   */
  agrupar?: (candidatura: string) => string;
}

/** Suma por grupo. */
function agrupado(xs: Readonly<Record<string, number>>, grupo: (k: string) => string): Record<string, number> {
  const out: Record<string, number> = {};
  for (const [k, v] of Object.entries(xs)) out[grupo(k)] = (out[grupo(k)] ?? 0) + v;
  return out;
}

/** Solo los que sacan escaño, en orden de clave (para comparar y para enseñar). */
function conEscanos(r: Readonly<Reparto>): Reparto {
  return Object.fromEntries(
    Object.entries(r)
      .filter(([, e]) => e > 0)
      .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)),
  );
}

const iguales = (a: Reparto, b: Reparto) => JSON.stringify(a) === JSON.stringify(b);

/**
 * Reparte lo publicado con su regla y dice si da los escaños publicados y, si no, dónde.
 */
export function verificarRegla(eleccion: EleccionPublicada, opts: OpcionesVerificar = {}): VeredictoRegla {
  const grupo = opts.agrupar;
  const circunscripciones = grupo
    ? eleccion.circunscripciones.map((c) => ({ ...c, votos: agrupado(c.votos, grupo), escanos: agrupado(c.escanos, grupo) }))
    : eleccion.circunscripciones;

  const r = repartir(eleccion.regla, circunscripciones);
  if (r.noSoportada) {
    return { veredicto: "no_soportada", motivo: r.noSoportada, comparadas: 0, diferencias: [], fijas: [] };
  }

  const fijas: CircunscripcionFija[] = [...r.fijas];
  for (const c of circunscripciones) {
    const publicados = Object.values(c.escanos).reduce((s, e) => s + e, 0);
    if (c.magnitud !== null && publicados < c.magnitud && !fijas.some((f) => f.clave === c.clave)) {
      fijas.push({ clave: c.clave, motivo: "vacantes" });
    }
  }
  const excluidas = new Set(fijas.map((f) => f.clave));

  const diferencias: DiferenciaReparto[] = [];
  let comparadas = 0;
  for (const c of circunscripciones) {
    if (excluidas.has(c.clave)) continue;
    comparadas += 1;
    const publicado = conEscanos(c.escanos);
    const calculado = conEscanos(r.porCircunscripcion[c.clave] ?? {});
    if (!iguales(publicado, calculado)) diferencias.push({ clave: c.clave, publicado, calculado });
  }
  if (comparadas === 0) {
    return { veredicto: "no_soportada", motivo: "nada_que_comparar", comparadas, diferencias, fijas };
  }
  return {
    veredicto: diferencias.length === 0 ? "reproduce" : "no_reproduce",
    motivo: null,
    comparadas,
    diferencias,
    fijas,
  };
}
