import type { QueryCondition, QueryDef, QueryMetric, QueryNode, QueryOperator } from "@/lib/store/types";
import { escalaDe, isCross } from "@/lib/core/metrics";
import { catalogo, type ContextoLectura } from "@/lib/core/medida";
import { valorDe, type Fila } from "@/lib/core/fila";
import { pesosRequeridos } from "@/lib/core/indicadores";
import { claveEfectiva } from "@/lib/core/claveIndicador";
import { claveOperando, hojasDato } from "@/lib/core/formula";
import {
  RAMPA_DIVERGENTE,
  dominioDivergente,
  dominioDivergenteFijado,
  dominioFijado,
  dominioRobusto,
  escalaDivergenteDe,
  interpolador,
  posicionDivergente,
  posicionEnDominio,
  rampaDeColor,
  type DominioRobusto,
} from "@/lib/map/rampas";
import type { TemaMapa } from "@/lib/map/tokensMapa";
import type { ResultadoAmbito } from "@/lib/dominios/electoral/tipos";

/**
 * Contexto cross-elección: datos de OTRAS elecciones indexados por su periodo
 * (el id de la elección) `→ (clave → ResultadoAmbito)`. Lo consumen las métricas
 * `ganador_en`, `delta_pct_votos` y `delta_participacion`. Las métricas que no
 * son cross-elección lo ignoran, por lo que es opcional en toda la API.
 */
export type CrossContext = Map<string, Map<string, ResultadoAmbito>>;

// ─── metric extraction ────────────────────────────────────────────────────────

/**
 * El valor de una métrica en un territorio: el lector único de la fila (`valorDe`,
 * `lib/core/fila.ts`), que pregunta al descriptor de su `kind`. El contexto cruzado (otras
 * elecciones) es del dominio de la medida que lo lee, y solo se le pasa a una medida cruzada.
 * Un `kind` que nadie registra (su dominio está apagado) no tiene valor.
 */
export function getMetricValue(item: Fila, metric: QueryMetric, ctx?: CrossContext): number | string | null {
  return valorDe(item, metric, lecturaCruzada(metric, ctx));
}

/**
 * El contexto de lectura de una medida (`ContextoLectura`) con las filas de otras elecciones:
 * solo para una medida cruzada, bajo su dominio. Sin `ctx`, o si no es cruzada, ninguno. Es el
 * que pasa `getMetricValue` a `valorDe`; con él, `celdaDe` lee la misma celda.
 */
export function lecturaCruzada(metric: QueryMetric, ctx?: CrossContext): ContextoLectura | undefined {
  if (!ctx) return undefined;
  const d = catalogo().medida(metric.kind);
  return d?.cruzada && d.dominio !== null ? { [d.dominio]: ctx } : undefined;
}

// ─── elecciones referenciadas (para saber qué cargar) ──────────────────────────

/** Devuelve los periodos (las elecciones) que un conjunto de métricas cruzadas necesita. */
export function eleccionesDeMetricas(metrics: QueryMetric[]): string[] {
  const out = new Set<string>();
  for (const m of metrics) for (const id of eleccionesDeMetrica(m)) out.add(id);
  return [...out];
}

/** Devuelve el periodo (la elección) que una métrica cruzada necesita, si lo hay: lo dice su descriptor. */
function eleccionesDeMetrica(m: QueryMetric): string[] {
  if (!isCross(m.kind)) return [];
  const id = catalogo().medida(m.kind)?.periodoCruzado?.(m);
  return id ? [id] : [];
}

/** Petición de datos de un indicador (lo que un visor necesita enriquecer). */
export type IndicadorReq = {
  codigo: string;
  variante?: Record<string, string>;
  /**
   * Expresión controlada pedida (`fuente_serie.dimensiones`, migración 084).
   * Ortogonal a `variante`, que es el recorte de metadata CRUDA del proveedor.
   */
  dimensiones?: Record<string, string>;
  periodo?: string;
  /** Fuente (source_id) escogida; omitida = la que el backend resuelve por defecto. */
  fuente?: string;
  /** Dataset (`indicadores.dataset.codigo`): se sirve su edición vigente. */
  dataset?: string;
  /**
   * RANURA de un operando de fórmula (`claveOperando`): la clave bajo la que el valor
   * se pega al item en vez de la clave efectiva. Ausente en todo lo que no es fórmula.
   */
  slot?: string;
  /** El periodo es el FIJADO en la fórmula: la cinta no lo reescribe (`conPeriodoCinta`). */
  periodoFijo?: boolean;
  /** Fórmula a la que pertenece la ranura (para darle su periodo común). */
  formulaId?: string;
};

/**
 * Clave con la que una petición se pega al item: la ranura si es un operando de
 * fórmula, si no la clave efectiva. Sustituye al `claveEfectiva(r.codigo, r.dimensiones)`
 * de quien indexa respuestas, para que el PIB de 2008 de un rebase no pise al de la cinta.
 */
export function claveDato(r: Pick<IndicadorReq, "codigo" | "dimensiones" | "slot">): string {
  return r.slot ?? claveEfectiva(r.codigo, r.dimensiones);
}

/** La petición en el periodo de la cinta, salvo que su periodo esté fijado. */
export function conPeriodoCinta(r: IndicadorReq, periodo: string | undefined): IndicadorReq {
  return periodo && !r.periodoFijo ? { ...r, periodo } : r;
}

/** Indicadores referenciados por un conjunto de métricas (para saber qué cargar). */
export function indicadoresDeMetricas(metrics: QueryMetric[]): IndicadorReq[] {
  const out = new Map<string, IndicadorReq>();
  for (const m of metrics) {
    if (m.kind === "formula") {
      // Cada operando de dato, en su ranura. Dos fórmulas con el mismo operando lo
      // comparten (misma ranura), y la caché de React Query comparte la petición con
      // el dato del mapa si coincide (la ranura no entra en `claveDeReq`).
      for (const op of hojasDato(m.formula.raiz)) {
        const slot = claveOperando(op);
        if (out.has(slot)) continue;
        out.set(slot, {
          codigo: op.codigo,
          ...(op.variante ? { variante: op.variante } : {}),
          ...(op.dimensiones ? { dimensiones: op.dimensiones } : {}),
          ...(op.periodo ? { periodo: op.periodo, periodoFijo: true } : {}),
          ...(op.fuente ? { fuente: op.fuente } : op.dataset ? { dataset: op.dataset } : {}),
          slot,
          formulaId: m.formula.id,
        });
      }
      continue;
    }
    if (m.kind !== "indicador") continue;
    const key = `${claveEfectiva(m.codigo, m.dimensiones)}|${JSON.stringify(m.variante ?? {})}|${m.periodo ?? ""}|${m.fuente ?? ""}|${m.dataset ?? ""}`;
    if (!out.has(key)) out.set(key, { codigo: m.codigo, variante: m.variante, dimensiones: m.dimensiones, periodo: m.periodo, fuente: m.fuente, dataset: m.dataset });
  }
  return [...out.values()];
}

/**
 * Como `indicadoresDeMetricas`, pero además incluye los indicadores de PESO que
 * necesitan las métricas intensivas (per-cápita/tasas) para poder AGREGARSE como media
 * ponderada (ver `lib/core/indicadores.ts`). `periodo` (opcional) fuerza el mismo periodo
 * en indicador y peso —imprescindible para que la media ponderada sea coherente— y se usa
 * p. ej. con el año del Timeline en la vista mundial. Lo consumen los visores que agregan
 * territorios (grupo/ámbito, inspector), no el mapa (que pinta por territorio, sin agregar).
 */
export function indicadoresConPeso(metrics: QueryMetric[], periodo?: string): IndicadorReq[] {
  const base = indicadoresDeMetricas(metrics).map((r) => conPeriodoCinta(r, periodo));
  const presentes = new Set(base.map((r) => claveDato(r)));
  for (const peso of pesosRequeridos(base)) {
    const clave = claveEfectiva(peso.codigo, peso.dimensiones);
    if (presentes.has(clave)) continue;
    base.push({ codigo: peso.codigo, dimensiones: peso.dimensiones, periodo });
    presentes.add(clave);
  }
  return base;
}

/**
 * Todas las métricas BASE que una consulta lee: las de cada condición del árbol y,
 * si pinta en gradiente, la del gradiente. Es lo que hay que cargar para evaluarla
 * (indicadores) y lo que decide de qué dominio es (`dominioDeConsulta`).
 */
export function metricasDeConsulta(query: QueryDef): QueryMetric[] {
  const out: QueryMetric[] = [];
  const walk = (node: QueryNode): void => {
    if (node.kind === "leaf") out.push(node.condition.metric);
    else if (node.kind === "not") walk(node.child);
    else for (const c of node.children) walk(c);
  };
  walk(query.root);
  if (query.gradientMetric) out.push(query.gradientMetric);
  return out;
}

/** Recorre el árbol de una query y junta todas las elecciones cross referenciadas. */
export function collectReferencedElecciones(query: QueryDef): string[] {
  const out = new Set<string>();
  const walk = (node: QueryNode): void => {
    if (node.kind === "leaf") {
      for (const id of eleccionesDeMetrica(node.condition.metric)) out.add(id);
    } else if (node.kind === "not") {
      walk(node.child);
    } else {
      for (const c of node.children) walk(c);
    }
  };
  walk(query.root);
  if (query.gradientMetric) {
    for (const id of eleccionesDeMetrica(query.gradientMetric)) out.add(id);
  }
  return [...out];
}

// ─── operator evaluation ──────────────────────────────────────────────────────

function applyOperator(actual: number | string, op: QueryOperator, target: QueryCondition["value"]): boolean {
  // Pertenencia a un conjunto (una medida categórica: su valor, no su etiqueta). Un solo valor
  // vale como un conjunto de uno.
  if (op === "en") {
    const v = String(actual);
    return typeof target === "object" ? target.some((x) => String(x) === v) : String(target) === v;
  }
  // Un conjunto solo se compara con `en`.
  if (typeof target === "object") return false;
  if (typeof actual === "string" || typeof target === "string") {
    if (op === "eq")  return String(actual) === String(target);
    if (op === "neq") return String(actual) !== String(target);
    return false;
  }
  switch (op) {
    case "gt":  return actual >  target;
    case "gte": return actual >= target;
    case "lt":  return actual <  target;
    case "lte": return actual <= target;
    case "eq":  return actual === target;
    case "neq": return actual !== target;
  }
}

// ─── condition ────────────────────────────────────────────────────────────────

function evaluateCondition(item: Fila, cond: QueryCondition, ctx?: CrossContext): boolean {
  const actual = getMetricValue(item, cond.metric, ctx);
  if (actual === null) return false;
  return applyOperator(actual, cond.operator, cond.value);
}

// ─── node tree ────────────────────────────────────────────────────────────────

export function evaluateNode(item: Fila, node: QueryNode, ctx?: CrossContext): boolean {
  switch (node.kind) {
    case "leaf":
      return evaluateCondition(item, node.condition, ctx);
    case "and":
      return node.children.length === 0 || node.children.every((c) => evaluateNode(item, c, ctx));
    case "or":
      return node.children.length > 0 && node.children.some((c) => evaluateNode(item, c, ctx));
    case "not":
      return !evaluateNode(item, node.child, ctx);
  }
}

// ─── public API ───────────────────────────────────────────────────────────────

export function evaluateQuery<T extends Fila>(
  items: readonly T[],
  query: QueryDef,
  ctx?: CrossContext,
): T[] {
  return items.filter((item) => evaluateNode(item, query.root, ctx));
}

// ─── gradient coloring ────────────────────────────────────────────────────────

/** Los valores numéricos de la métrica, por código (lo que no es número no entra en la escala). */
function valoresDe(
  matches: readonly Fila[],
  metrica: QueryMetric,
  ctx?: CrossContext,
): Array<{ clave: string; value: number }> {
  const pairs: Array<{ clave: string; value: number }> = [];
  for (const item of matches) {
    const v = getMetricValue(item, metrica, ctx);
    if (typeof v === "number" && Number.isFinite(v)) pairs.push({ clave: item.clave, value: v });
  }
  return pairs;
}

/**
 * La escala de la coropleta de `metrica` sobre `matches`: la robusta (p2–p98, `dominioRobusto`)
 * o, con `dominio`, la fijada (la común de una comparación), con la mediana y lo que queda
 * fuera. Es la MISMA que usa `computeGradientColors`: la leyenda la pide aquí para que sus
 * cifras sean las del color. `null` si ningún valor es numérico.
 *
 * Con una métrica de escala divergente (un Δ) es la divergente (`DominioDivergente`), simétrica
 * alrededor del 0: `dominio`, si llega, es ya simétrico (`escalaComun` la hace así).
 */
export function dominioGradiente(
  matches: readonly Fila[],
  metrica: QueryMetric,
  ctx?: CrossContext,
  dominio?: readonly [number, number] | null,
): DominioRobusto | null {
  const valores = valoresDe(matches, metrica, ctx).map((p) => p.value);
  if (escalaDe(metrica) === "divergente") {
    return dominio ? dominioDivergenteFijado(valores, dominio) : dominioDivergente(valores);
  }
  return dominio ? dominioFijado(valores, dominio) : dominioRobusto(valores);
}

/**
 * El color de cada territorio con valor numérico de `gradientMetric`, en una rampa secuencial
 * perceptual (`lib/map/rampas.ts`, §4.2): del primer paso (p2 o menos) al último (p98 o más),
 * interpolando en OKLab.
 *
 * - `highlightColor`: con un color propio (el de la consulta, el del dato o el del partido),
 *   la rampa de un tono de ese color con la curva de la teal (`rampaDesdeTono`). `null`: la
 *   rampa por defecto, `opts.pasos` (los `--seq-*` vigentes, de `useTokensMapa`) o la del tema.
 * - `opts.tema`: el tema vigente; la rampa va de claro a oscuro en claro y al revés en oscuro.
 *   Sin él, claro.
 * - `opts.dominio` fija el [min, max] de la escala en vez de derivarlo de `matches`. Es lo
 *   que permite pintar DOS mapas (la A y la B de una comparación) con la misma escala: sin
 *   él cada uno normaliza por su cuenta y el mismo valor sale de dos colores distintos.
 *
 * Una métrica de escala divergente (`escala: "divergente"`, los Δ) no es magnitud: va en la
 * rampa divergente (`opts.div`, los `--div-*` vigentes, o la del tema), simétrica alrededor del
 * 0, que lleva el gris neutro (`posicionDivergente`). Ahí no cuenta `highlightColor`: un tono
 * solo no puede decir «sube» y «baja».
 */
export function computeGradientColors(
  matches: readonly Fila[],
  gradientMetric: QueryMetric,
  highlightColor: string | null,
  ctx?: CrossContext,
  opts?: {
    dominio?: readonly [number, number] | null;
    pasos?: readonly string[];
    /** Los pasos divergentes vigentes (`useTokensMapa().div`), para las métricas Δ. */
    div?: readonly string[];
    tema?: TemaMapa;
  },
): Array<{ clave: string; color: string }> {
  const pairs = valoresDe(matches, gradientMetric, ctx);
  if (pairs.length === 0) return [];
  if (escalaDe(gradientMetric) === "divergente") {
    const escala = opts?.dominio
      ? escalaDivergenteDe(opts.dominio)
      : dominioDivergente(pairs.map((p) => p.value))!;
    const color = interpolador(opts?.div ?? RAMPA_DIVERGENTE[opts?.tema ?? "claro"]);
    return pairs.map(({ clave, value }) => ({ clave, color: color(posicionDivergente(value, escala)) }));
  }
  const robusto = opts?.dominio ? null : dominioRobusto(pairs.map((p) => p.value));
  const escala: readonly [number, number] = opts?.dominio ?? [robusto!.min, robusto!.max];
  const color = interpolador(rampaDeColor(highlightColor, opts?.tema ?? "claro", opts?.pasos));
  return pairs.map(({ clave, value }) => ({ clave, color: color(posicionEnDominio(value, escala)) }));
}
