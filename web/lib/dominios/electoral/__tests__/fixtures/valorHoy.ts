/* eslint-disable @typescript-eslint/ban-ts-comment -- copia tal cual del código de hoy: ver la línea siguiente */
// @ts-nocheck -- copia TAL CUAL de `lib/dominios/electoral/valor.ts` antes de P8c1 (fase 5, `e9afa65e`), para la prueba
// diferencial de las medidas cruzadas (`compararPeriodo.test.ts`): la medida cruzada decía su elección en
// `eleccionId`. Solo cambian las rutas de importación. No se edita.
/**
 * Cómo se lee cada medida electoral de una fila (antes, el `switch` de `getMetricValue` en
 * `lib/query/evaluateQuery.ts`). Se lee del bloque electoral de la fila (`tipos.ts`); una fila
 * sin él no tiene valor electoral.
 */
import { normalizeSigla } from "@/lib/clasificacion/normalize";
import { comparar } from "@/lib/core/compare";
import type { Fila } from "@/lib/core/fila";
import type { ContextoLectura } from "@/lib/core/medida";
import type { Procedencia } from "@/lib/core/procedencia";
import type { CrossContext } from "@/lib/query/evaluateQuery";
import { manifiestoElectoral } from "@/lib/dominios/electoral/manifiesto";
import type { MedidaElectoral } from "@/lib/dominios/electoral/medidas";
import { esResultado, type ResultadoAmbito } from "@/lib/dominios/electoral/tipos";

/**
 * Valor por-partido (votos/escanos) sumando las variantes históricas de la misma
 * familia (sigla normalizada: PSOE = P.S.O.E. = PSOE-PROGR.; IU = I.U. = IU-LV…).
 * Devuelve null si la familia NO aparece en el item, para que la serie temporal
 * deje hueco solo cuando realmente no hay datos.
 */
function valorPartido(item: ResultadoAmbito, sigla: string, campo: "votos" | "escanos"): number | null {
  const target = normalizeSigla(sigla);
  let total = 0;
  let found = false;
  for (const p of item.partidos) {
    if (normalizeSigla(p.sigla) === target) { total += p[campo]; found = true; }
  }
  return found ? total : null;
}

/** % de votos (0..1) de una familia de partido en un item, o null si no aparece. */
function pctDe(item: ResultadoAmbito, sigla: string): number | null {
  const validos = item.participacion?.validos;
  if (!validos) return null;
  const v = valorPartido(item, sigla, "votos");
  return v === null ? null : v / validos;
}

/**
 * Suma `votos` o `escanos` de los partidos del item cuya sigla normalizada
 * pertenece al grupo (lista de siglas canónicas). Tolera las variantes históricas.
 */
function sumaGrupo(item: ResultadoAmbito, siglas: string[], campo: "votos" | "escanos"): number {
  const objetivo = new Set(siglas.map(normalizeSigla));
  let total = 0;
  for (const p of item.partidos) {
    if (objetivo.has(normalizeSigla(p.sigla))) total += p[campo];
  }
  return total;
}

/**
 * El valor de una medida electoral en una fila. `ctx`: las filas de OTRAS elecciones, por
 * `eleccionId → clave` (las medidas cruzadas; el resto lo ignora).
 */
export function valorElectoral(
  item: ResultadoAmbito,
  metric: MedidaElectoral,
  ctx?: CrossContext,
): number | string | null {
  switch (metric.kind) {
    // El resultado entero: lo que se ve de él en una ubicación es su ganador.
    case "resultado":
      return item.ganador?.sigla ?? null;
    // Métricas por-partido: por familia normalizada (casa variantes históricas).
    case "pct_votos":
      return pctDe(item, metric.sigla);
    case "votos_abs":
      return valorPartido(item, metric.sigla, "votos");
    case "escanos":
      return valorPartido(item, metric.sigla, "escanos");
    case "coalicion_pct": {
      if (metric.siglas.length === 0) return null;
      const validos = item.participacion?.validos;
      if (!validos) return null;
      return sumaGrupo(item, metric.siglas, "votos") / validos;
    }
    // ─ Grupos/bloques: suma por sigla normalizada (casa variantes históricas) ─
    case "grupo_votos":
      return sumaGrupo(item, metric.siglas, "votos");
    case "grupo_escanos":
      return sumaGrupo(item, metric.siglas, "escanos");
    case "grupo_pct": {
      if (metric.siglas.length === 0) return null;
      const validos = item.participacion?.validos;
      if (!validos) return null;
      return sumaGrupo(item, metric.siglas, "votos") / validos;
    }
    case "ganador_bloque": {
      // Grupo más votado de la clasificación embebida (votos sumados por sigla
      // normalizada). Devuelve la etiqueta del grupo o null si no hay grupos/datos.
      if (metric.grupos.length === 0) return null;
      let best: { label: string; votos: number } | null = null;
      for (const g of metric.grupos) {
        const votos = sumaGrupo(item, g.siglas, "votos");
        if (votos > 0 && (!best || votos > best.votos)) best = { label: g.label, votos };
      }
      return best?.label ?? null;
    }
    case "escanos_total":
      return item.escanos_circunscripcion ?? null;
    case "participacion":
      return item.participacion?.pct ?? null;
    case "censo":
      return item.participacion?.censo ?? null;
    case "votantes":
      return item.participacion?.votantes ?? null;
    case "validos":
      return item.participacion?.validos ?? null;
    case "blancos":
      return item.participacion?.blancos ?? null;
    case "nulos":
      return item.participacion?.nulos ?? null;
    case "ganador":
      return item.ganador?.sigla ?? null;
    // ─ Cross-elección: requieren ctx con la elección de referencia ─
    case "ganador_en": {
      const other = ctx?.get(metric.eleccionId)?.get(item.clave);
      return other?.ganador?.sigla ?? null;
    }
    // Cross-elección = comparación en el eje TIEMPO (Fase 5): el mismo valor en
    // dos elecciones, contrastado por el operador `comparar()` según su tipo.
    case "delta_pct_votos": {
      const other = ctx?.get(metric.eleccionId)?.get(item.clave);
      if (!other) return null;
      return comparar(pctDe(item, metric.sigla), pctDe(other, metric.sigla), "porcentaje").diff;
    }
    case "delta_participacion": {
      const other = ctx?.get(metric.eleccionId)?.get(item.clave);
      return comparar(
        item.participacion?.pct ?? null,
        other?.participacion?.pct ?? null,
        "porcentaje",
      ).diff;
    }
    case "flip_vs": {
      const other = ctx?.get(metric.eleccionId)?.get(item.clave);
      const { flip } = comparar(item.ganador?.sigla ?? null, other?.ganador?.sigla ?? null, "texto");
      return flip === null ? null : flip ? 1 : 0;
    }
  }
}

/**
 * El `leer` de los descriptores electorales: del bloque electoral de la fila, si lo trae. Su parte
 * del contexto es el de otras elecciones.
 */
export function leerElectoral(
  fila: Fila,
  m: MedidaElectoral,
  ctx?: ContextoLectura,
): number | string | null {
  return esResultado(fila)
    ? valorElectoral(fila, m, ctx?.[manifiestoElectoral.id] as CrossContext | undefined)
    : null;
}

/** El `origen` de los descriptores electorales: el del resultado (reconstruido en un agregado). */
export function origenElectoral(fila: Fila): Procedencia | undefined {
  return esResultado(fila) ? fila.procedencia : undefined;
}
