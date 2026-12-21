// Los fixtures del reparto con la regla como dato (fase 5, P4): lo publicado de cada elección y su
// regla, volcados de la BD por `scripts/electoral/volcar-reparto.mjs`, y los veredictos anotados.

import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import type { ReglaReparto } from "@/lib/dominios/electoral/motor/reparto";
import type { EleccionSimulable } from "@/lib/dominios/electoral/motor/simular";
import type { EleccionPublicada } from "@/lib/dominios/electoral/motor/verificar";

export const DIR_REPARTO = path.join(__dirname, "fixtures", "reparto");

export interface CircunscripcionVolcada {
  clave: string;
  nombre: string;
  magnitud: number | null;
  metodo?: string;
  censo: number | null;
  votantes: number | null;
  validos: number | null;
  blancos: number | null;
  nulos: number | null;
  votos: Record<string, number>;
  escanos: Record<string, number>;
}

export interface EleccionVolcada {
  eleccion: string;
  jurisdiccion: string;
  fecha: string;
  regla: ReglaReparto | null;
  candidaturas: Record<string, { sigla: string; partido: string }>;
  circunscripciones: CircunscripcionVolcada[];
}

/** Las elecciones volcadas (una por fichero `<eleccion>.json`), en orden. */
export const eleccionesVolcadas = (): string[] =>
  readdirSync(DIR_REPARTO)
    .filter((f) => f.endsWith(".json"))
    .map((f) => f.slice(0, -".json".length))
    .sort();

export const leerVolcada = (eleccion: string): EleccionVolcada =>
  JSON.parse(readFileSync(path.join(DIR_REPARTO, `${eleccion}.json`), "utf8")) as EleccionVolcada;

/** Lo publicado, en la forma de `verificarRegla`. */
export function publicada(e: EleccionVolcada): EleccionPublicada {
  return {
    regla: e.regla,
    circunscripciones: e.circunscripciones.map((c) => ({
      clave: c.clave,
      magnitud: c.magnitud,
      metodo: c.metodo ?? null,
      validos: c.validos ?? 0,
      emitidos: c.validos !== null && c.nulos !== null ? c.validos + c.nulos : null,
      votos: c.votos,
      escanos: c.escanos,
    })),
  };
}

/** La elección lista para `simularConRegla`. */
export function simulable(e: EleccionVolcada): EleccionSimulable {
  const p = publicada(e);
  return {
    regla: p.regla,
    circunscripciones: p.circunscripciones,
    partidoDe: Object.fromEntries(Object.entries(e.candidaturas).map(([id, c]) => [id, c.partido])),
  };
}

/** Candidatura → partido canónico. */
export const partidoCanonico = (e: EleccionVolcada) => (candidatura: string) =>
  e.candidaturas[candidatura]?.partido ?? candidatura;

export interface VeredictoAnotado {
  eleccion: string;
  jurisdiccion: string;
  veredicto: string;
  diferencias: string;
  fijas: string;
}

/** `veredictos.tsv`: lo que una persona anotó de cada elección. */
export function veredictosAnotados(): VeredictoAnotado[] {
  const [cabecera, ...filas] = readFileSync(path.join(DIR_REPARTO, "veredictos.tsv"), "utf8").trim().split("\n");
  const cols = cabecera.split("\t");
  return filas.map((l) => {
    const c = l.split("\t");
    return Object.fromEntries(cols.map((k, i) => [k, c[i] ?? ""])) as unknown as VeredictoAnotado;
  });
}
