// Capa de ediciones "what-if" sobre el baseline de simulación.
//
// El baseline histórico es INMUTABLE (viene de la API). Las ediciones del
// usuario (votos por unidad, escaños por circunscripción, alta/baja/recoloreado
// de partidos) viven aparte y se aplican como una capa antes del swing y el
// reparto. Así todo es reversible y el dato canónico no se toca.

import type { CircunscripcionBase, Partido } from "@/lib/types";
import { normalizeSigla } from "@/lib/clasificacion/normalize";
import { MEDIDA } from "../celdas";

/** Fusión de partidos: `miembros` se combinan en una sigla `sigla` (con color). */
export type Fusion = {
  sigla: string;
  color: string;
  miembros: string[];
  /** Si `true`, los miembros se comparan por sigla NORMALIZADA (familia canónica), de
   *  modo que la fusión case con las variantes históricas de cada elección. Lo usan los
   *  Bloques (fusión de una clasificación, aplicada globalmente). Las fusiones manuales
   *  del editor usan match EXACTO (flag ausente). */
  normalizado?: boolean;
};

/** ¿Casa la sigla `s` con algún miembro de la fusión (exacto o normalizado)? */
function fusionMatcher(f: Fusion): (s: string) => boolean {
  if (f.normalizado) {
    const canon = new Set(f.miembros.map(normalizeSigla));
    return (s) => canon.has(normalizeSigla(s));
  }
  const exact = new Set(f.miembros);
  return (s) => exact.has(s);
}

/** Override de participación de una unidad (campos opcionales), por campo: como lo lee el motor. */
export type ParticipacionEdit = Partial<{
  censo: number;
  votantes: number;
  validos: number;
  blancos: number;
  nulos: number;
}>;

export type CampoParticipacion = keyof ParticipacionEdit;

/**
 * La medida del catálogo de cada campo de participación (ELL-26, fase 5, P7b): `edits.participacion` se
 * guarda por la clave de la medida (`censo_electoral`, `votos_validos`…), la misma con que la pide
 * `/api/datos`. Lo guardado antes, por el nombre del campo (`censo`, `validos`…), se sigue leyendo
 * (`participacionLeida`); sin subir el schema del workspace.
 */
export function medidaDeCampo(campo: CampoParticipacion): string {
  return MEDIDA[campo];
}

const CAMPOS: readonly CampoParticipacion[] = ["censo", "votantes", "validos", "blancos", "nulos"];

/** La participación de una unidad como se guarda: por la clave de la medida o, si viene de antes, por el campo. */
export type ParticipacionGuardada = Readonly<Record<string, number>>;

/** La participación guardada de una unidad, por campo. La clave de la medida manda sobre la del campo. Pura. */
export function participacionLeida(p: ParticipacionGuardada | undefined): ParticipacionEdit {
  if (!p) return {};
  const out: ParticipacionEdit = {};
  for (const campo of CAMPOS) {
    const v = p[medidaDeCampo(campo)] ?? p[campo];
    if (v !== undefined) out[campo] = v;
  }
  return out;
}

/** La participación guardada con `campo` puesto, por la clave de su medida (la del campo, si la había, fuera). Pura. */
export function conCampoDeParticipacion(p: ParticipacionGuardada | undefined, campo: CampoParticipacion, valor: number): ParticipacionGuardada {
  const out: Record<string, number> = { ...p };
  delete out[campo];
  out[medidaDeCampo(campo)] = valor;
  return out;
}

export type Edits = {
  /** votos[codigoUnidad][sigla] = votos (sustituye el valor del baseline). */
  votos: Record<string, Record<string, number>>;
  /** escanos[codigoUnidad] = escaños asignables (sustituye el baseline). */
  escanos: Record<string, number>;
  /**
   * participacion[codigoUnidad] = overrides de censo/votantes/válidos/blancos/nulos, por la clave de su
   * medida (`medidaDeCampo`; lo de antes, por el campo). Se leen con `participacionLeida`.
   */
  participacion: Record<string, ParticipacionGuardada>;
  /** Partidos nuevos o recoloreados/renombrados: sigla → { color?, nombre? }.
   *  `color` opcional: fijar solo el nombre largo no necesita conocer el color base. */
  partidos: Record<string, { color?: string; nombre?: string }>;
  /** Renombrado de sigla: oldSigla → newSigla (remap de claves, aplicado primero). */
  renames: Record<string, string>;
  /** Siglas ocultas en todo el territorio. */
  removed: string[];
  /** Fusiones aplicadas en orden (las posteriores ven el resultado de las previas). */
  fusiones: Fusion[];
};

export function emptyEdits(): Edits {
  return { votos: {}, escanos: {}, participacion: {}, partidos: {}, renames: {}, removed: [], fusiones: [] };
}

export function hasEdits(e: Edits): boolean {
  return (
    Object.keys(e.votos).length > 0 ||
    Object.keys(e.escanos).length > 0 ||
    Object.keys(e.participacion).length > 0 ||
    Object.keys(e.partidos).length > 0 ||
    Object.keys(e.renames).length > 0 ||
    e.removed.length > 0 ||
    e.fusiones.length > 0
  );
}

/** Resuelve la sigla efectiva tras los renombrados (oldSigla → newSigla). */
function rename(renames: Record<string, string>, sigla: string): string {
  return renames[sigla] ?? sigla;
}

/**
 * Aplica las ediciones a las circunscripciones del baseline y devuelve las
 * efectivas. Recalcula `votos_validos` manteniendo los blancos constantes para
 * que la barrera siga teniendo sentido al editar/añadir votos.
 */
export function applyEdits(
  circunscripciones: CircunscripcionBase[],
  edits: Edits,
): CircunscripcionBase[] {
  const removed = new Set(edits.removed);
  return circunscripciones.map((c) => {
    const votos: Record<string, number> = {};
    // 1) Base con renombrados aplicados (clave efectiva = newSigla), saltando ocultos.
    //    Si dos siglas renombran a la misma destino, se suman (se comporta como fusión).
    for (const [sigla, v] of Object.entries(c.votos_por_partido)) {
      const s = rename(edits.renames, sigla);
      if (removed.has(s)) continue;
      votos[s] = (votos[s] ?? 0) + v;
    }
    // 2) Overrides de votos por unidad (las claves ya son siglas efectivas que ve el usuario).
    const ov = edits.votos[c.clave];
    if (ov) {
      for (const [sigla, v] of Object.entries(ov)) {
        if (removed.has(sigla)) continue;
        votos[sigla] = Math.max(0, v);
      }
    }
    // 3) Fusiones: suma los votos de los miembros en la sigla resultante. Se itera sobre
    //    las siglas presentes para poder casar por familia normalizada (Bloques).
    for (const f of edits.fusiones) {
      const casa = fusionMatcher(f);
      // Un override sobre la sigla de la fusión es el TOTAL que el usuario escribió para
      // el partido fusionado (es la sigla que ve): los miembros ya van dentro de ese
      // número, así que se absorben sin volver a sumarse.
      const totalEditado = ov != null && ov[f.sigla] != null && !removed.has(f.sigla);
      let acc = 0;
      for (const s of Object.keys(votos)) {
        if (s === f.sigla) continue; // el destino (o miembro que reusa su nombre) conserva los suyos
        if (casa(s)) {
          if (!totalEditado) acc += votos[s];
          delete votos[s];
        }
      }
      if (acc > 0 || votos[f.sigla] != null) {
        votos[f.sigla] = (votos[f.sigla] ?? 0) + acc;
      }
    }
    // 4) Participación: blancos/válidos derivan del baseline salvo override explícito.
    const part = edits.participacion[c.clave] ? participacionLeida(edits.participacion[c.clave]) : undefined;
    const baseSum = Object.values(c.votos_por_partido).reduce((s, v) => s + v, 0);
    const blancos = part?.blancos ?? Math.max(0, c.votos_validos - baseSum);
    const sum = Object.values(votos).reduce((s, v) => s + v, 0);
    const validos = part?.validos ?? sum + blancos;
    const escanos = edits.escanos[c.clave] ?? c.escanos;
    return {
      ...c,
      escanos,
      votos_validos: validos,
      votos_por_partido: votos,
      censo: part?.censo ?? c.censo,
      votantes: part?.votantes ?? c.votantes,
      blancos,
      nulos: part?.nulos ?? c.nulos,
    };
  });
}

/** Lista de partidos efectiva (renombrados + eliminados + nuevos/recoloreados + fusiones). */
export function effectivePartidos(partidos: Partido[], edits: Edits): Partido[] {
  const removed = new Set(edits.removed);
  const map = new Map<string, { color: string; nombre?: string }>();
  // Base con renombrados aplicados (la clave efectiva es la sigla destino).
  for (const p of partidos) {
    const s = rename(edits.renames, p.sigla);
    if (removed.has(s)) continue;
    const prev = map.get(s);
    map.set(s, { color: p.color, nombre: prev?.nombre ?? p.nombre });
  }
  // Altas / recoloreado / nombre largo (merge: color y nombre se fijan por separado).
  for (const [sigla, info] of Object.entries(edits.partidos)) {
    if (removed.has(sigla)) continue;
    const prev = map.get(sigla);
    map.set(sigla, {
      color: info.color ?? prev?.color ?? "#888888",
      nombre: info.nombre ?? prev?.nombre,
    });
  }
  // Fusiones: los miembros desaparecen y aparece la sigla resultante.
  for (const f of edits.fusiones) {
    const casa = fusionMatcher(f);
    for (const s of [...map.keys()]) if (s !== f.sigla && casa(s)) map.delete(s);
    const prev = map.get(f.sigla);
    map.set(f.sigla, { color: f.color, nombre: prev?.nombre });
  }
  return [...map.entries()].map(([sigla, info]) => ({ sigla, color: info.color, nombre: info.nombre }));
}
