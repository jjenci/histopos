// ─────────────────────────────────────────────────────────────────────────────
// Proyecciones (Fase 6, paso 1) — un visor = una PROYECCIÓN de las filas de la vista:
// declara qué medidas pide y recibe la tabla ya resuelta; no va a buscar sus datos.
// Este módulo aporta la PROYECCIÓN PURA sobre las ubicaciones (`proyectarAmbito`), que
// `useSlice` cablea a la vista activa.
// ─────────────────────────────────────────────────────────────────────────────

import { celdaDe, claveDeRanura, marcaDeFila, type Fila } from "@/lib/core/fila";
import { isBaseMetric, resolveExpr, type MetricExpr, type MetricRegistry } from "@/lib/core/expr";
import type { CrossContext } from "@/lib/query/evaluateQuery";
import type { Procedencia } from "@/lib/core/procedencia";
import type { Sujeto } from "@/lib/core/sujeto";
import { claveEfectiva } from "@/lib/core/claveIndicador";
import { categoriaEn, esMedidaCategorica, type Categoria } from "@/lib/core/categoria";
import type { ClaveI18n } from "@/lib/i18n";

/** Una fila resuelta de una proyección sobre el eje Ámbito (un territorio). Los
 *  `valores` van alineados al orden de las métricas pedidas. */
export interface FilaAmbito {
  clave: string;
  nombre: string;
  /**
   * Color y rótulo con que se señala la fila (chip, punto): los que le da el dominio cuyo bloque
   * trae (`marcaDeFila`; con un resultado electoral, el color y la sigla del ganador). `null` en
   * una fila neutra.
   */
  color: string | null;
  etiqueta: string | null;
  /** Cómo se lee la marca (`MarcaFila.claveRotulo`); ausente o `null` = la etiqueta sola. */
  claveMarca?: ClaveI18n | null;
  valores: Array<number | string | null>;
  /**
   * Procedencia de cada valor, alineada con `valores`: presente solo cuando el
   * valor NO es observación propia del territorio sino agregación de sus
   * ubicaciones inferiores (ver `lib/core/procedencia.ts`). null = observado o no
   * aplica (métricas electorales).
   */
  procedencias?: Array<Procedencia | null>;
  /**
   * La categoría de cada valor de una medida CATEGÓRICA, alineada con `valores` (fase 6, H5): con
   * ella la Tabla escribe su etiqueta con una muestra de su color y la exportación la etiqueta.
   * `null` donde la medida no es categórica o el valor no tiene categoría. Ausente = ninguna
   * medida pedida es categórica (lo de siempre).
   */
  categorias?: Array<Categoria | null>;
  /**
   * De qué es la fila: una ubicación, un grupo, una fusión o el total del ámbito
   * (ver `lib/core/sujeto.ts`). Lo pone quien sabe de sujetos (`useAmbitoSlice`); los
   * visores que no lo necesitan lo ignoran.
   */
  sujeto?: Sujeto;
}

export interface ProyectarOpts {
  registry: MetricRegistry;
  ctx?: CrossContext;
}

/**
 * Proyecta un conjunto de territorios sobre N métricas: una fila por territorio,
 * con los valores resueltos por `resolveExpr` (base + ref + combinadores) alineados
 * al orden de `metricas`. Pura: el `slice` (qué territorios, qué `ctx`) lo decide
 * `useSlice`; aquí solo se resuelve. Sin métricas, las filas llevan `valores: []`.
 */
/** Código del indicador que una métrica lee directamente, si lo es. */
/** Clave EFECTIVA del indicador de una métrica: la que indexa `item.indicadores*`. */
function codigoIndicadorDe(m: MetricExpr): string | null {
  const base = (m as { kind?: string; codigo?: string; dimensiones?: Record<string, string> });
  return base.kind === "indicador" && typeof base.codigo === "string"
    ? claveEfectiva(base.codigo, base.dimensiones)
    : null;
}

export function proyectarAmbito(
  items: readonly Fila[],
  metricas: MetricExpr[],
  opts: ProyectarOpts,
): FilaAmbito[] {
  const { registry, ctx } = opts;
  // Las medidas categóricas, por su posición (solo las de base: un combinador da una cifra).
  const categoricas = metricas.map((m) => (isBaseMetric(m) && esMedidaCategorica(m) ? m : null));
  const conCategorias = categoricas.some((m) => m !== null);
  return items.map((it) => {
    const marca = marcaDeFila(it);
    return {
      clave: it.clave,
      nombre: it.nombre,
      color: marca?.color ?? null,
      etiqueta: marca?.etiqueta ?? null,
      claveMarca: marca?.claveRotulo ?? null,
      valores: metricas.map((m) => resolveExpr(it, m, { registry, ctx })),
      // Solo los indicadores tienen procedencia: son los únicos que se autocompletan.
      procedencias: metricas.map((m) => {
        const cod = codigoIndicadorDe(m);
        return cod ? (celdaDe(it, claveDeRanura(cod))?.origen ?? null) : null;
      }),
      ...(conCategorias
        ? { categorias: categoricas.map((m) => (m ? (categoriaEn(it, m)?.categoria ?? null) : null)) }
        : {}),
    };
  });
}
