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
import { periodoDeCruzada } from "./comparacion";
import { manifiestoElectoral } from "./manifiesto";
import type { MedidaElectoral } from "./medidas";
import { resultadoDe, type BloqueElectoral, type ResultadoAmbito } from "./tipos";

/**
 * Valor por-partido (votos/escanos) sumando las variantes históricas de la misma
 * familia (sigla normalizada: PSOE = P.S.O.E. = PSOE-PROGR.; IU = I.U. = IU-LV…).
 * Devuelve null si la familia NO aparece en el item, para que la serie temporal
 * deje hueco solo cuando realmente no hay datos.
 */
function valorPartido(item: BloqueElectoral, sigla: string, campo: "votos" | "escanos"): number | null {
  const target = normalizeSigla(sigla);
  let total = 0;
  let found = false;
  for (const p of item.partidos) {
    if (normalizeSigla(p.sigla) === target) { total += p[campo]; found = true; }
  }
  return found ? total : null;
}

/** % de votos (0..1) de una familia de partido en un item, o null si no aparece. */
function pctDe(item: BloqueElectoral, sigla: string): number | null {
  const validos = item.participacion?.validos;
  if (!validos) return null;
  const v = valorPartido(item, sigla, "votos");
  return v === null ? null : v / validos;
}

/**
 * Suma `votos` o `escanos` de los partidos del item cuya sigla normalizada
 * pertenece al grupo (lista de siglas canónicas). Tolera las variantes históricas.
 */
function sumaGrupo(item: BloqueElectoral, siglas: string[], campo: "votos" | "escanos"): number {
  const objetivo = new Set(siglas.map(normalizeSigla));
  let total = 0;
  for (const p of item.partidos) {
    if (objetivo.has(normalizeSigla(p.sigla))) total += p[campo];
  }
  return total;
}

/** El bloque de la misma ubicación (`clave`) en otra elección (las medidas cruzadas); `null` sin él. */
function bloqueEnOtra(ctx: CrossContext | undefined, eleccionId: string, clave: string): BloqueElectoral | null {
  const f = ctx?.get(eleccionId)?.get(clave);
  return f ? resultadoDe(f) : null;
}

/**
 * El valor de una medida electoral en una fila. `ctx`: las filas de OTRAS elecciones, por
 * periodo (el id de la elección) → clave (las medidas cruzadas; el resto lo ignora).
 */
export function valorElectoral(
  item: ResultadoAmbito,
  metric: MedidaElectoral,
  ctx?: CrossContext,
): number | string | null {
  const b = resultadoDe(item);
  if (!b) return null;
  switch (metric.kind) {
    // El resultado entero: lo que se ve de él en una ubicación es su ganador.
    case "resultado":
      return b.ganador?.sigla ?? null;
    // Métricas por-partido: por familia normalizada (casa variantes históricas).
    case "pct_votos":
      return pctDe(b, metric.sigla);
    case "votos_abs":
      return valorPartido(b, metric.sigla, "votos");
    case "escanos":
      return valorPartido(b, metric.sigla, "escanos");
    case "coalicion_pct": {
      if (metric.siglas.length === 0) return null;
      const validos = b.participacion?.validos;
      if (!validos) return null;
      return sumaGrupo(b, metric.siglas, "votos") / validos;
    }
    // ─ Grupos/bloques: suma por sigla normalizada (casa variantes históricas) ─
    case "grupo_votos":
      return sumaGrupo(b, metric.siglas, "votos");
    case "grupo_escanos":
      return sumaGrupo(b, metric.siglas, "escanos");
    case "grupo_pct": {
      if (metric.siglas.length === 0) return null;
      const validos = b.participacion?.validos;
      if (!validos) return null;
      return sumaGrupo(b, metric.siglas, "votos") / validos;
    }
    case "ganador_bloque": {
      // Grupo más votado de la clasificación embebida (votos sumados por sigla
      // normalizada). Devuelve la etiqueta del grupo o null si no hay grupos/datos.
      if (metric.grupos.length === 0) return null;
      let best: { label: string; votos: number } | null = null;
      for (const g of metric.grupos) {
        const votos = sumaGrupo(b, g.siglas, "votos");
        if (votos > 0 && (!best || votos > best.votos)) best = { label: g.label, votos };
      }
      return best?.label ?? null;
    }
    case "escanos_total":
      return b.escanos_circunscripcion ?? null;
    case "participacion":
      return b.participacion?.pct ?? null;
    case "censo":
      return b.participacion?.censo ?? null;
    case "votantes":
      return b.participacion?.votantes ?? null;
    case "validos":
      return b.participacion?.validos ?? null;
    case "blancos":
      return b.participacion?.blancos ?? null;
    case "nulos":
      return b.participacion?.nulos ?? null;
    case "ganador":
      return b.ganador?.sigla ?? null;
    // ─ Cross-elección: requieren ctx con la elección de referencia ─
    case "ganador_en": {
      const other = bloqueEnOtra(ctx, periodoDeCruzada(metric), item.clave);
      return other?.ganador?.sigla ?? null;
    }
    // Cross-elección = comparación en el eje TIEMPO (Fase 5): el mismo valor en
    // dos elecciones, contrastado por el operador `comparar()` según su tipo.
    case "delta_pct_votos": {
      const other = bloqueEnOtra(ctx, periodoDeCruzada(metric), item.clave);
      if (!other) return null;
      return comparar(pctDe(b, metric.sigla), pctDe(other, metric.sigla), "porcentaje").diff;
    }
    case "delta_participacion": {
      const other = bloqueEnOtra(ctx, periodoDeCruzada(metric), item.clave);
      return comparar(
        b.participacion?.pct ?? null,
        other?.participacion?.pct ?? null,
        "porcentaje",
      ).diff;
    }
    case "flip_vs": {
      const other = bloqueEnOtra(ctx, periodoDeCruzada(metric), item.clave);
      const { flip } = comparar(b.ganador?.sigla ?? null, other?.ganador?.sigla ?? null, "texto");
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
  return valorElectoral(fila, m, ctx?.[manifiestoElectoral.id] as CrossContext | undefined);
}

/** El `origen` de los descriptores electorales: el del resultado (reconstruido en un agregado). */
export function origenElectoral(fila: Fila): Procedencia | undefined {
  return resultadoDe(fila)?.procedencia;
}
