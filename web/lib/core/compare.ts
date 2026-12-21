// ─────────────────────────────────────────────────────────────────────────────
// EL EJE DE COMPARACIÓN (D6 del modelo conceptual, Bloque 3).
//
// Dos piezas, en este orden:
//
// 1. El operador `comparar(a, b, tipo, modo)` de DOS VALORES, dirigido por el `tipo`
//    de la métrica: numérico→resta/ratio, %→puntos, texto→flip (cambió/no), nunca
//    resta de texto. Es lo que quedó cuando se retiró el overlay A⇄B de junio, y lo
//    siguen usando las métricas cross-elección (`delta_pct_votos`,
//    `delta_participacion`, `flip_vs` en `evaluateQuery`). No se toca.
//
// 2. El EJE: `Comparison = { eje, b, modo }`. Fija UNA dimensión del cubo a dos
//    valores y deja que el mapa (y después tabla, series, export) enseñe los dos.
//    La A es IMPLÍCITA: es la coordenada activa —la elección, el periodo, la
//    simulación o el ámbito que ya se está mirando—, que todo el pipeline resuelve
//    ya. Guardarla otra vez sería una segunda fuente de verdad, y la aplicación
//    tiene UNA versión activa por diseño. Solo la B se guarda, y solo UN eje a la
//    vez (D6: nada de comparar en dos dimensiones).
//
//    Lo que hay aquí es puro: opera sobre filas (`Fila[]`) ya resueltas y recibe
//    cómo leer el valor (`valorDe`) en vez de importarlo de `lib/query`, que a su vez
//    importa este fichero. Quién resuelve la B (otra elección, otro periodo, otra
//    simulación, otro ámbito) vive en `lib/query/useItemsB.ts`.
// ─────────────────────────────────────────────────────────────────────────────

import type { MetricEscala, MetricTipo } from "./metrics";
import type { Miembro } from "@/lib/types";
import type { Fila } from "./fila";
import type { FuenteElegida, VersionId } from "@/lib/store/types";
import { idFuente } from "./fuentes";
import type { QueryMetric } from "./medida";
import { t, type Locale } from "@/lib/i18n";
import { formatearFijo, formatearNumero } from "@/lib/i18n/formato";
import { dominioDivergente, dominioRobusto, type DominioRobusto } from "@/lib/map/rampas";

/** Cómo se contrasta A con B. Es el PARÁMETRO del operador `comparar()`. */
export type CompareModo = "delta" | "ratio" | "flip" | "lado_a_lado";

/** Resultado de comparar dos valores resueltos. */
export interface CompareResult {
  modo: CompareModo;
  a: number | string | null;
  b: number | string | null;
  /** Diff numérico (resta o ratio) cuando aplica; null si no comparable o tipo texto. */
  diff: number | null;
  /** Tipo texto/flip: ¿cambió? null si falta alguno de los dos. */
  flip: boolean | null;
}

const asNum = (v: number | string | null): number | null => (typeof v === "number" ? v : null);

/**
 * Compara dos valores resueltos respetando el `tipo` de la métrica. El `modo` por
 * defecto es `delta`; con `tipo: "texto"` o `"categoria"` siempre es flip (jamás se resta
 * texto ni una categoría: se compara su valor, la identidad; con las etiquetas para decirlo,
 * `compararCategorias` de `lib/core/categoria.ts`).
 * Degrada a `diff: null` / `flip: null` cuando falta alguno o no es comparable.
 */
export function comparar(
  a: number | string | null,
  b: number | string | null,
  tipo: MetricTipo,
  modo: CompareModo = "delta",
): CompareResult {
  // Texto, categoría (o modo flip explícito): solo cambió / no cambió. Nunca se resta.
  if (tipo === "texto" || tipo === "categoria" || modo === "flip") {
    const flip = a == null || b == null ? null : a !== b;
    return { modo: "flip", a, b, diff: null, flip };
  }

  const na = asNum(a);
  const nb = asNum(b);
  if (na === null || nb === null) return { modo, a, b, diff: null, flip: null };

  if (modo === "lado_a_lado") return { modo, a, b, diff: null, flip: null };
  if (modo === "ratio") return { modo, a, b, diff: nb !== 0 ? na / nb : null, flip: null };
  // delta (incl. porcentaje: la resta queda en fracción; el formateo la pasa a puntos).
  return { modo: "delta", a, b, diff: na - nb, flip: null };
}

// Por la MAGNITUD: con `n >= 1e6`, un negativo nunca se abreviaba y −5 M salía como
// «-5.000.000» al lado de un «+5 M».
const fmtNum = (n: number, locale: Locale): string =>
  Math.abs(n) >= 1_000_000
    ? `${formatearNumero(n / 1_000_000, { maximumFractionDigits: 1 }, locale)} M`
    : formatearNumero(n, undefined, locale);

/**
 * Formatea un diff (`comparar().diff`) según el tipo: porcentaje → "+X,Y pp";
 * numérico → "+N" (con sufijo M para millones). `null` → guion.
 */
export function formatDelta(diff: number | null, tipo: MetricTipo, locale: Locale = "es"): string {
  if (diff === null) return "—";
  const sign = diff >= 0 ? "+" : "";
  return tipo === "porcentaje"
    ? `${sign}${formatearFijo(diff * 100, 1, locale)} pp`
    : `${sign}${fmtNum(diff, locale)}`;
}

// ─────────────────────────────────────────────────────────────────────────────
// El eje
// ─────────────────────────────────────────────────────────────────────────────

/** La dimensión del cubo que varía entre A y B. */
export type CompareEje = "tiempo" | "escenario" | "ubicacion" | "fuente";

/**
 * La B del eje TIEMPO: otro valor de la coordenada de tiempo, una sola forma para todos los dominios
 * (fase 5, P8c1, ELL-74). Sin `medida`, es otro periodo de la medida activa (un indicador: «2015»). Con
 * `medida`, el periodo es de la línea de tiempo de un DOMINIO —una elección, en el electoral— y `medida` es
 * la medida del dominio que se lee en ese periodo, con sus dimensiones (el resultado, con su vuelta y su
 * nivel de lista). La escribe su dominio, en su forma canónica (lo que vale el defecto no se escribe).
 */
export type BTiempo = { periodo: string; medida?: QueryMetric };

/**
 * La coordenada B: el otro valor de la dimensión que se compara. Una forma por eje. La FUENTE es otra
 * fuente del mismo indicador (`lib/core/fuentes.ts`); con ella, la A es la primaria SOLA.
 */
export type CoordenadaB =
  | BTiempo
  | { versionId: VersionId }
  | { ambito: Miembro }
  | { fuente: FuenteElegida };

/** El eje de comparación activo. `null` en el store = sin comparación. */
export interface Comparison {
  eje: CompareEje;
  b: CoordenadaB;
  modo: CompareModo;
}

/** La B de tiempo de un DOMINIO (la que lleva su medida): la de otra elección. */
export function esBDeDominio(b: CoordenadaB | null | undefined): b is BTiempo & { medida: QueryMetric } {
  return !!b && "periodo" in b && b.medida !== undefined;
}

/** El eje se DERIVA de la forma de la B: no puede quedar desacompasado. */
export function ejeDe(b: CoordenadaB): CompareEje {
  // Una rama por forma, explícita: una B nueva que cayera al final se leería como
  // «tiempo» sin que nadie lo notara.
  if ("versionId" in b) return "escenario";
  if ("ambito" in b) return "ubicacion";
  if ("fuente" in b) return "fuente";
  if ("periodo" in b) return "tiempo";
  const nunca: never = b;
  throw new Error(`Coordenada B desconocida: ${JSON.stringify(nunca)}`);
}

/** Construye la comparación con el eje coherente con su B. */
export function nuevaComparacion(b: CoordenadaB, modo: CompareModo = "lado_a_lado"): Comparison {
  return { eje: ejeDe(b), b, modo };
}

/** Texto estable de una medida (claves ordenadas), para comparar dos por su valor. */
function firmaMedida(m: QueryMetric): string {
  const r = m as Record<string, unknown>;
  return JSON.stringify(Object.keys(r).sort().map((k) => [k, r[k]]));
}

/** Dos B son la misma coordenada (para no re-resolver ni re-pedir por identidad). */
export function mismaB(x: CoordenadaB, y: CoordenadaB): boolean {
  if ("periodo" in x)
    return (
      "periodo" in y &&
      x.periodo === y.periodo &&
      (x.medida === undefined || y.medida === undefined
        ? x.medida === y.medida
        : firmaMedida(x.medida) === firmaMedida(y.medida))
    );
  if ("versionId" in x) return "versionId" in y && x.versionId === y.versionId;
  if ("fuente" in x) return "fuente" in y && idFuente(x.fuente) === idFuente(y.fuente);
  if ("ambito" in x)
    return "ambito" in y && x.ambito.nivel === y.ambito.nivel && x.ambito.codigo === y.ambito.codigo;
  return false;
}

/** ¿La medida de una B no fija ninguna dimensión propia (es la del dominio con su defecto)? */
const sinDimensiones = (m: QueryMetric): boolean => Object.keys(m).every((k) => k === "kind");

/**
 * Qué queda de la comparación al CAMBIAR EL PERIODO DE UN DOMINIO —la elección— (`setTiempo`,
 * `lib/store/tiempoSlice.ts`). Deja solo las versiones del escenario que tienen algo fuera de la
 * elección (`versiones.vivas`, con la activa que queda): una B de escenario que apunta a una que ya no
 * existe, o que compararía la A consigo misma, se va (sin `versiones`, toda B de escenario). Y una B de
 * tiempo es otro valor de la coordenada de tiempo: si pasa a ser el de la A (el mismo periodo, sin
 * dimensiones propias en su medida), compararía una cosa consigo misma y se va. Con su dimensión propia
 * (la 2.ª vuelta, el otro nivel de lista) es otro mapa y se queda. El resto sobrevive.
 */
export function comparacionTrasCambiarEleccion(
  cmp: Comparison | null,
  nuevoPeriodo: string,
  versiones?: { activa: string; vivas: ReadonlySet<string> },
): Comparison | null {
  if (!cmp) return null;
  if ("versionId" in cmp.b) {
    const b = cmp.b.versionId;
    const viva = b === "real" || versiones?.vivas.has(b) === true;
    return versiones && viva && b !== versiones.activa ? cmp : null;
  }
  if (esBDeDominio(cmp.b) && cmp.b.periodo === nuevoPeriodo && sinDimensiones(cmp.b.medida)) return null;
  return cmp;
}

/**
 * Qué queda de la comparación al CAMBIAR EL DATO ACTIVO. Una B de tiempo vale mientras el dato siga
 * en la MISMA línea de tiempo: la de un indicador (sin `medida`), con ese indicador y fuera de los
 * dominios; la de un dominio (con `medida`: una elección), con una medida de dominio (`ctx.electoral`).
 * Una B `{ fuente }` es de un indicador, y si pasa a ser la primaria compararía una fuente consigo
 * misma. Escenario y ámbito no dependen del dato.
 */
export function comparacionTrasCambiarDato(
  cmp: Comparison | null,
  /** `electoral`: el dato nuevo es la medida de un dominio (`dominioDeMedida !== null`). */
  ctx: { mismoIndicador: boolean; electoral: boolean; primaria?: FuenteElegida | null },
): Comparison | null {
  if (!cmp) return null;
  if ("periodo" in cmp.b) {
    const sigue = esBDeDominio(cmp.b) ? ctx.electoral : ctx.mismoIndicador && !ctx.electoral;
    return sigue ? cmp : null;
  }
  if ("fuente" in cmp.b) {
    if (!ctx.mismoIndicador || ctx.electoral) return null;
    return ctx.primaria && idFuente(ctx.primaria) === idFuente(cmp.b.fuente) ? null : cmp;
  }
  return cmp;
}

// ─── La forma guardada de la B (fase 5, P8c1) ────────────────────────────────
//
// Lo guardado (escenarios, vistas) y la URL siguen con la forma de siempre: la B de otra elección se
// guarda como `{ eleccionId, vuelta?, tier? }` y viaja como `t:<id>[:v2][:t2]`, y un build anterior lo
// abre igual. Esa forma es del dominio que tiene la B: la declara él (`instalarFormaGuardadaB`, al
// cargarse), y el núcleo traduce al escribir y al leer sin saber cómo se llama. Las demás B se guardan
// tal cual están en memoria.

/** Una B en su forma guardada: la de memoria, o la de siempre de un dominio. */
export type CoordenadaBGuardada = Readonly<Record<string, unknown>>;

/** Una comparación en su forma guardada (escenarios, vistas). */
export interface ComparacionGuardada {
  eje: CompareEje;
  b: CoordenadaBGuardada;
  modo: CompareModo;
}

/** Lo que un dominio declara de su B de tiempo: cómo se escribe y se lee en su forma guardada. */
export interface FormaGuardadaB {
  /** La B en su forma guardada; `null` si no es de este dominio. */
  escribir(b: BTiempo): CoordenadaBGuardada | null;
  /** La B de su forma guardada (o de la de memoria), si es suya y es válida; `null` si no. */
  leer(raw: CoordenadaBGuardada): BTiempo | null;
}

const formasGuardadas: FormaGuardadaB[] = [];

/** Lo llama el dominio que tiene B de tiempo propias, al cargarse. */
export function instalarFormaGuardadaB(f: FormaGuardadaB): void {
  if (!formasGuardadas.includes(f)) formasGuardadas.push(f);
}

/** La B en su forma guardada (la de su dominio, si es suya; si no, la de memoria). */
export function bAGuardada(b: CoordenadaB): CoordenadaBGuardada {
  if (esBDeDominio(b)) {
    for (const f of formasGuardadas) {
      const g = f.escribir(b);
      if (g) return g;
    }
  }
  return b;
}

/**
 * La B de tiempo de un dominio leída de una forma guardada (la suya de siempre o la de memoria);
 * `null` si ningún dominio la reconoce.
 */
export function bDeGuardada(raw: CoordenadaBGuardada): BTiempo | null {
  for (const f of formasGuardadas) {
    const b = f.leer(raw);
    if (b) return b;
  }
  return null;
}

/** La comparación en su forma guardada, para escribirla en un escenario o en una vista. */
export function comparacionAGuardar(c: Comparison | null): ComparacionGuardada | null {
  return c ? { eje: c.eje, b: bAGuardada(c.b), modo: c.modo } : null;
}

/** Lee el valor de un item ya resuelto (la métrica activa, el ganador, un indicador…). */
export type ValorDe<T extends Fila = Fila> = (item: T) => number | string | null;

/**
 * Compara dos tablas de ubicaciones CELDA A CELDA, casando por `clave`. Sirve
 * para los ejes que comparten geometría (tiempo, escenario): la misma provincia en
 * dos momentos o en dos simulaciones. Una ubicación presente solo en A o solo en B
 * sale con `diff: null` / `flip: null` —nunca con cero—: no tener dato no es valer 0.
 *
 * Para el eje UBICACIÓN los códigos no casan (son dos sitios distintos) y lo que se
 * compara es el agregado de cada ámbito: ver `deltaAgregado`.
 */
export function compararItems<T extends Fila>(
  itemsA: readonly T[],
  itemsB: readonly T[],
  tipo: MetricTipo,
  valorDe: ValorDe<T>,
  modo: CompareModo = "delta",
): Map<string, CompareResult> {
  const porB = new Map(itemsB.map((it) => [it.clave, it]));
  const out = new Map<string, CompareResult>();
  for (const a of itemsA) {
    const b = porB.get(a.clave);
    out.set(a.clave, comparar(valorDe(a), b ? valorDe(b) : null, tipo, modo));
    porB.delete(a.clave);
  }
  // Lo que solo está en B también se lista: la ficha tiene que poder decir «en A no».
  for (const b of porB.values()) out.set(b.clave, comparar(null, valorDe(b), tipo, modo));
  return out;
}

/**
 * Δ entre los agregados de A y de B (el total del ámbito, del grupo o del país).
 * Es lo que rotula la barra de comparación y lo ÚNICO comparable en el eje
 * ubicación, donde las celdas de un lado no existen en el otro.
 */
export function deltaAgregado<T extends Fila>(
  aggA: T | null,
  aggB: T | null,
  tipo: MetricTipo,
  valorDe: ValorDe<T>,
  modo: CompareModo = "delta",
): CompareResult {
  return comparar(aggA ? valorDe(aggA) : null, aggB ? valorDe(aggB) : null, tipo, modo);
}

/**
 * La escala de A y B juntos, para que los dos mapas se pinten con la MISMA. Sin ella cada
 * mapa normalizaría por su cuenta y el mismo valor saldría de dos colores: dos mapas
 * «correctos» que mienten al compararse. Es la robusta (p2–p98, `dominioRobusto`) de todos
 * los valores NUMÉRICOS de los dos, como la de un mapa solo, con la mediana y lo que queda
 * fuera para la leyenda. `null` si no hay ningún valor numérico.
 *
 * Con `escala: "divergente"` (la métrica es un Δ) es la divergente de los dos juntos
 * (`dominioDivergente`): A y B comparten el MISMO centro (0) y el mismo semiancho, así que el
 * 0 es gris en los dos mapas y un +3 pesa lo mismo en uno que en otro.
 */
export function escalaComun<T extends Fila>(
  itemsA: readonly T[],
  itemsB: readonly T[],
  valorDe: ValorDe<T>,
  escala: MetricEscala = "secuencial",
): DominioRobusto | null {
  const valores: number[] = [];
  for (const it of [...itemsA, ...itemsB]) {
    const v = valorDe(it);
    if (typeof v === "number" && Number.isFinite(v)) valores.push(v);
  }
  return escala === "divergente" ? dominioDivergente(valores) : dominioRobusto(valores);
}

/** Los extremos [min, max] de `escalaComun`: el `dominio` de `computeGradientColors`. */
export function dominioComun<T extends Fila>(
  itemsA: readonly T[],
  itemsB: readonly T[],
  valorDe: ValorDe<T>,
  escala: MetricEscala = "secuencial",
): [number, number] | null {
  const comun = escalaComun(itemsA, itemsB, valorDe, escala);
  return comun ? [comun.min, comun.max] : null;
}

/**
 * Texto de un resultado de comparación, según su modo y el tipo de la métrica:
 * delta → "+2,3 pp" / "+1.234"; ratio → "×1,23"; flip → "PSOE → PP" / "igual"; lado a
 * lado → los dos valores. `null` en lo que no se pudo comparar → guion.
 */
export function formatCompareResult(
  r: CompareResult,
  tipo: MetricTipo,
  formatValor: (v: number | string | null) => string = (v) => (v === null ? "—" : String(v)),
  locale: Locale = "es",
): string {
  // Flip: si hay dos textos, se dicen («PSOE → PP» cuenta más que «cambió»).
  if (r.modo === "flip") {
    if (r.flip === null) return "—";
    if (!r.flip) return t("nucleo.compare.igual", undefined, locale);
    return typeof r.a === "string" && typeof r.b === "string" ? `${r.a} → ${r.b}` : t("nucleo.compare.cambio", undefined, locale);
  }
  if (r.modo === "ratio")
    return r.diff === null ? "—" : `×${formatearNumero(r.diff, { maximumFractionDigits: 2 }, locale)}`;
  if (r.modo === "lado_a_lado") return `${formatValor(r.a)} · ${formatValor(r.b)}`;
  return formatDelta(r.diff, tipo, locale);
}

export interface NombresComparacion {
  /** Cómo se llama la coordenada A ("Generales 2023", "2015", "Real", "Cataluña"). */
  a: string;
  /** Cómo se llama la coordenada B. */
  b: string;
  /** Qué se está midiendo ("Participación", "PIB"); opcional. */
  metrica?: string;
}

/**
 * El rótulo de la barra de comparación: «A ⇄ B · Δ métrica +2,3 pp». Sin `delta` (o
 * con uno que no se pudo calcular) se queda en «A ⇄ B». Es lo que hace visible la
 * DIFERENCIA aunque el modo sea lado a lado, que por sí solo no rotula nada.
 */
export function rotuloComparacion(
  nombres: NombresComparacion,
  delta?: CompareResult | null,
  tipo: MetricTipo = "numero",
  locale: Locale = "es",
): string {
  const base = `${nombres.a} ⇄ ${nombres.b}`;
  if (!delta) return base;
  const txt = formatCompareResult(delta, tipo, undefined, locale);
  if (txt === "—") return base;
  const que = nombres.metrica ? `${nombres.metrica} ` : "";
  return `${base} · Δ ${que}${txt}`;
}
