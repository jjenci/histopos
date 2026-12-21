// ─────────────────────────────────────────────────────────────────────────────
// Descriptor de métricas (Fase 0 + Fase 2) — la vista de la app sobre el catálogo.
//
// Lo que se sabe de cada `kind` está en su descriptor del catálogo de medidas
// (`DescriptorMedida`, `lib/core/medida.ts`), que aportan el núcleo y los dominios
// registrados. Aquí se expone con la forma de siempre —tipo, parámetro, si es
// cross-elección, cómo se agrega, etiquetas— para el `MetricPicker` compartido y los
// paneles, que la leen en lugar de duplicar `switch`/`metricLabel`/`changeKind`.
// ─────────────────────────────────────────────────────────────────────────────

import type { QueryMetric } from "@/lib/store/types";
import {
  catalogo,
  type AgregacionMedida,
  type CatalogoMedidas,
  type EscalaMedida,
  type TipoMedida,
} from "@/lib/core/medida";
import { memoPorIdioma } from "@/lib/core/porIdioma";
import { t, type Locale } from "@/lib/i18n";
import { formatearNumero, formatearPorcentaje } from "@/lib/i18n/formato";

/** Tipo de dato del valor que produce la métrica. Gobierna formato y comparabilidad. */
export type MetricTipo = TipoMedida;

/** Qué parámetro necesita la métrica (gobierna el editor del picker). */
export type MetricParam = "none" | "sigla" | "siglas" | "eleccion" | "sigla_eleccion" | "indicador" | "formula";

/** Cómo se combina la métrica al agregar varios territorios en uno (ver `AgregacionMedida`). */
export type MetricAgregacion = AgregacionMedida;

/** Con qué rampa se pinta la métrica en una coropleta (ver `EscalaMedida`). */
export type MetricEscala = EscalaMedida;

export interface MetricDescriptor {
  tipo: MetricTipo;
  param: MetricParam;
  /** Lee datos de OTRA elección (requiere CrossContext). */
  cross: boolean;
  agregacion: MetricAgregacion;
  /** Etiqueta legible con sus parámetros (display: ejes, tooltips). */
  label: (m: QueryMetric) => string;
  /** Etiqueta genérica sin parámetros (opción del dropdown del picker). */
  optionLabel: string;
  /** Rampa de la coropleta. Ausente = `secuencial`. */
  escala?: MetricEscala;
}

/** La tabla de un catálogo en un idioma, `kind` → descriptor, en el orden del catálogo. */
function tablaDe(c: CatalogoMedidas, locale: Locale): Record<QueryMetric["kind"], MetricDescriptor> {
  const out = {} as Record<QueryMetric["kind"], MetricDescriptor>;
  for (const d of c.medidas()) {
    out[d.kind] = {
      tipo: d.tipo,
      param: d.param as MetricParam,
      cross: d.cruzada === true,
      agregacion: d.agregacion,
      label: (m) => d.label(m, locale),
      optionLabel: d.optionLabel(locale),
      ...(d.escala ? { escala: d.escala } : {}),
    };
  }
  return out;
}

/** Las tablas del último catálogo pedido, por idioma. */
let tablas: { de: CatalogoMedidas; porIdioma: (locale?: Locale) => Record<QueryMetric["kind"], MetricDescriptor> } | null =
  null;

/**
 * Registro de descriptores, por idioma: los `kind` del catálogo instalado (las medidas del
 * núcleo y las de los dominios encendidos). Se rehace si cambia el catálogo.
 */
export const metricDescriptors = (locale: Locale = "es"): Record<QueryMetric["kind"], MetricDescriptor> => {
  const c = catalogo();
  if (tablas?.de !== c) tablas = { de: c, porIdioma: memoPorIdioma((l) => tablaDe(c, l)) };
  return tablas.porIdioma(locale);
};

/** @deprecated usa metricDescriptors(locale) */
export const METRIC_DESCRIPTORS = metricDescriptors("es");

/**
 * Descriptor de una métrica concreta: el de su `kind`, con el tipo y la regla de agregación
 * de ESA medida cuando su descriptor los concreta (la regla de un indicador es dato del
 * catálogo; una fórmula «% de» es un porcentaje).
 */
export function getDescriptor(m: QueryMetric, locale: Locale = "es"): MetricDescriptor {
  const d = metricDescriptors(locale)[m.kind] ?? descriptorNeutro(m.kind);
  const medida = catalogo().medida(m.kind);
  const tipo = medida?.tipoDe?.(m) ?? d.tipo;
  const agregacion = medida?.agregacionDe?.(m) ?? d.agregacion;
  return tipo === d.tipo && agregacion === d.agregacion ? d : { ...d, tipo, agregacion };
}

/**
 * El descriptor de un `kind` que el catálogo no describe (de un dominio apagado, o persistido por
 * otro build): neutro, rotulado con su `kind`, en vez de lanzar. Los saneadores ya lo cambian por
 * «sin dato»; esto cubre lo que llegue sin pasar por ellos.
 */
function descriptorNeutro(kind: string): MetricDescriptor {
  return { tipo: "numero", param: "none", cross: false, agregacion: "no_agregable", label: () => kind, optionLabel: kind };
}

/** La rampa con que se pinta la métrica (`secuencial` sin métrica o sin declararla). */
export function escalaDe(m: QueryMetric | null | undefined): MetricEscala {
  return (m ? getDescriptor(m).escala : undefined) ?? "secuencial";
}

/** Etiqueta legible de una métrica (sustituye los `metricLabel` por panel). */
export function metricLabel(m: QueryMetric, locale: Locale = "es"): string {
  return getDescriptor(m, locale).label(m);
}

/**
 * Cómo se llama lo que vale la métrica en cada ubicación (la cabecera de su columna al exportar):
 * lo que declara su descriptor (`rotuloValor`: el resultado electoral vale su ganador) o, si no,
 * su etiqueta.
 */
export function rotuloValor(m: QueryMetric, locale: Locale = "es"): string {
  return catalogo().medida(m.kind)?.rotuloValor?.(m, locale) ?? metricLabel(m, locale);
}

/** ¿La métrica lee datos de otra elección? */
export function isCross(kind: QueryMetric["kind"]): boolean {
  return catalogo().medida(kind)?.cruzada === true;
}

/**
 * Cambia el `kind` de una métrica conservando los parámetros compatibles
 * (sigla/siglas/elección): lo decide el descriptor del `kind` nuevo. Unifica los
 * `changeKind`/`changeMetricKind`/`buildMetric` duplicados en los paneles. Si a ese
 * `kind` no se llega así (una fórmula sale del catálogo de cálculos), se queda la que había.
 * Sin métrica previa (el selector enseñaba una fórmula o una guardada), la del `kind` con sus
 * parámetros por defecto, o `null` si no se crea así: ningún `kind` hace de reserva.
 */
export function changeKind(prev: QueryMetric, kind: QueryMetric["kind"]): QueryMetric;
export function changeKind(prev: QueryMetric | null, kind: QueryMetric["kind"]): QueryMetric | null;
export function changeKind(prev: QueryMetric | null, kind: QueryMetric["kind"]): QueryMetric | null {
  return catalogo().medida(kind)?.crear(prev) ?? prev;
}

// ─── Presentación y agregación (compartido por Inspector y pestaña Grupos) ────

/** Valor de una métrica ya formateado según su tipo (espeja `fmtCell` de la Tabla). */
export function formatMetricValue(tipo: MetricTipo, v: number | string | null, locale: Locale = "es"): string {
  if (v === null || v === undefined) return "—";
  if (typeof v === "string") return v;
  if (tipo === "porcentaje") return formatearPorcentaje(v, locale);
  if (tipo === "entero")
    return Math.abs(v) >= 1_000_000
      ? `${formatearNumero(v / 1_000_000, { maximumFractionDigits: 1 }, locale)} M`
      : formatearNumero(v, undefined, locale);
  return formatearNumero(v, { maximumFractionDigits: 2 }, locale);
}

/**
 * Con qué regla se combina la métrica al agregar varias ubicaciones en una (un grupo,
 * una CCAA). Los indicadores usan su regla propia (`indicadorAgg`): los extensivos
 * suman y los intensivos —per-cápita, tasas, índices— se promedian ponderando.
 */
export function reglaDeAgregacion(m: QueryMetric, locale: Locale = "es"): string {
  // La del descriptor si la da (la de un indicador depende de su expresión: el PIB total se
  // suma y el per cápita se promedia); si no, la genérica de su agregación.
  const propia = catalogo().medida(m.kind)?.reglaAgregacion?.(m, locale);
  if (propia !== undefined) return propia;
  const agregacion = getDescriptor(m).agregacion;
  return t(
    agregacion === "suma"
      ? "nucleo.metrics.regla.sumaUbicaciones"
      : agregacion === "heredar"
        ? "nucleo.metrics.regla.heredada"
        : "nucleo.metrics.regla.recompuesto",
    undefined,
    locale,
  );
}
