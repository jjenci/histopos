// ─────────────────────────────────────────────────────────────────────────────
// Agrupación de partidos por clasificación (bloques) — núcleo puro.
//
// Reagrupa los partidos de un `ResultadoAmbito` en pseudo-partidos por grupo de una
// `Clasificacion` (p. ej. Izquierda/Centro/Derecha, o el pactómetro a favor/contra/
// abstención). Cada grupo presente pasa a ser una candidatura agregada con votos y
// escaños sumados; los partidos sin grupo se conservan tal cual (su propia sigla).
//
// Dos modos de escaños:
//  - "reales": suma de los escaños que cada miembro ya tenía repartidos por
//    circunscripción. Vale a cualquier nivel (preserva la Σ).
//  - "rereparto": la regla que se le pasa (método y barrera) sobre los votos por grupo con
//    la capacidad de la circunscripción → "¿y si el bloque concurriese como un único partido?".
//    Solo es correcto a nivel circunscripción/provincia; los agregados se obtienen
//    sumando los re-repartos por provincia (ver `agruparAgregado`).
//
// El GANADOR (color del mapa) se decide por VOTOS, estable entre ambos modos; los
// escaños cambian con el modo.
// ─────────────────────────────────────────────────────────────────────────────

import type { VotosPartido } from "@/lib/types";
import type { Clasificacion } from "@/lib/clasificacion";
import { grupoDeSigla } from "@/lib/clasificacion";
import { apportion, type ApportionMethod } from "./apportion";
import { agregar } from "@/lib/core/ambito";
import { conBloqueElectoral, resultadoDe, type ResultadoAmbito } from "@/lib/dominios/electoral/tipos";

export type ModoGrupoEscanos = "reales" | "rereparto";

/** El modo de los escaños; el re-reparto, con su regla (método y barrera): no hay una por defecto. */
export type AgruparOpts =
  | { modo: "reales" }
  | { modo: "rereparto"; method: ApportionMethod; umbralPct: number };

// Acumulador interno: un grupo presente o un partido sin clasificar.
type Acc = { key: string; sigla: string; color: string; votos: number; escanos: number };

/**
 * Reagrupa los partidos de un ámbito (circunscripción/provincia) en pseudo-partidos
 * por grupo de `clasif`. Devuelve un nuevo `ResultadoAmbito` con la misma cabecera
 * (id/codigo/nombre/participación/escaños de circunscripción) y `partidos` agrupados.
 */
export function agruparAmbito(
  item: ResultadoAmbito,
  clasif: Clasificacion,
  opts: AgruparOpts,
): ResultadoAmbito {
  // Acumular votos/escaños por grupo (clave = grupo.id) o por partido suelto (clave = sigla).
  const acc = new Map<string, Acc>();
  const r = resultadoDe(item) ?? { ganador: null, partidos: [], participacion: null };
  for (const p of r.partidos) {
    const g = grupoDeSigla(clasif, p.sigla);
    const key = g ? `g:${g.id}` : `p:${p.sigla}`;
    const cur =
      acc.get(key) ??
      ({
        key,
        sigla: g ? g.label : p.sigla,
        color: g ? g.color : p.color,
        votos: 0,
        escanos: 0,
      } satisfies Acc);
    cur.votos += p.votos;
    cur.escanos += p.escanos;
    acc.set(key, cur);
  }

  const entries = [...acc.values()];

  // Modo "rereparto": cada candidatura (grupo o partido suelto) compite con sus votos
  // agregados; se reparte la capacidad de la circunscripción con la regla de `opts`.
  let escanosPorKey: Map<string, number> | null = null;
  if (opts.modo === "rereparto") {
    const escanosCirc = r.escanos_circunscripcion ?? 0;
    const validos = r.participacion?.validos ?? entries.reduce((s, e) => s + e.votos, 0);
    if (escanosCirc > 0 && validos > 0) {
      const votosPorKey = Object.fromEntries(entries.map((e) => [e.key, e.votos]));
      const reparto = apportion(votosPorKey, escanosCirc, validos, opts.method, opts.umbralPct);
      escanosPorKey = new Map(Object.entries(reparto));
    }
  }

  const validos = r.participacion?.validos ?? 0;
  const partidos: VotosPartido[] = entries
    .map((e) => ({
      sigla: e.sigla,
      color: e.color,
      votos: e.votos,
      pct: validos > 0 ? e.votos / validos : 0,
      escanos: escanosPorKey ? (escanosPorKey.get(e.key) ?? 0) : e.escanos,
    }))
    .sort((a, b) => b.votos - a.votos);

  return conBloqueElectoral({ id: item.id, clave: item.clave, nombre: item.nombre }, {
    ganador: partidos[0] ?? null,
    partidos,
    participacion: r.participacion,
    escanos_circunscripcion: r.escanos_circunscripcion,
  });
}

/**
 * Agrega varios ámbitos (p. ej. las provincias de una CCAA o de España) en un único
 * agregado por bloque. Clave para el modo "rereparto": el re-reparto se hace por
 * provincia (donde la barrera y la capacidad tienen sentido) y luego se SUMAN los
 * escaños, en vez de re-repartir sobre votos ya agregados (que sería distrito único).
 *
 * Devuelve null si no hay items.
 */
export function agruparAgregado(
  items: ResultadoAmbito[],
  clasif: Clasificacion,
  opts: AgruparOpts,
  meta: { id?: number; clave: string; nombre: string },
): ResultadoAmbito | null {
  if (items.length === 0) return null;
  const agrupados = items.map((it) => agruparAmbito(it, clasif, opts));
  const sumado = agregar(agrupados, {
    id: meta.id ?? -1,
    clave: meta.clave,
    nombre: meta.nombre,
    conjunto: true,
  });
  return sumado;
}
