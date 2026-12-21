// ─────────────────────────────────────────────────────────────────────────────
// Qué serie sirve de PROXY para aproximar el dato de una pieza que cambia de país en
// el escenario (`lib/core/aproximacion.ts`).
//
// ── Por qué está en la app y no en la BD ─────────────────────────────────────
// La ingesta declara sus proxies en `catalogs/hist_reparto_proxies.csv` (149), pero
// el CSV no llega a la BD: de él solo se guarda el rótulo, dentro de
// `observacion_reparto.proxy`. Sin una migración no hay de dónde servirlo, así que
// esto es una copia DELIBERADA, y además distinta: el proxy de la ingesta reparte
// hacia polities históricas (`uso=reparto`) y este aproxima piezas de hoy
// (`uso=reasignacion`). Si un día la ingesta siembra `indicadores.proxy_reparto`, se
// sirve con los metadatos del dato (`lib/core/metaDato.ts`) y este fichero se borra,
// como se borró la copia de los alias en la fase 1.
// ─────────────────────────────────────────────────────────────────────────────

import { expresionDefectoDe, partirClaveEfectiva, type Dimensiones } from "./claveIndicador";
import type { ReglaPeriodo } from "./repartoProxy";
import { memoPorIdioma } from "./porIdioma";
import { t, type Locale } from "@/lib/i18n";

export interface ProxyReasignacion {
  clave: string;
  /** El proxy: indicador y expresión EXACTA, y la fuente que la publica por pieza. */
  indicador: string;
  dimensiones: Record<string, string>;
  fuente: string;
  /** Niveles de las piezas que cubre (los que publica la fuente). */
  niveles: readonly string[];
  /** Países (ISO-3, el código del mapa) cuyas piezas cubre. */
  paises: readonly string[];
  /** Qué año del proxy se usa para el año que se mira (`eligePeriodo`). */
  periodo: ReglaPeriodo;
  /** «PIB regional de 2020 (Eurostat)»: lo que dice la ficha. */
  rotulo: (anio: number) => string;
  /** El anacronismo o la salvedad que se declara. */
  nota: string;
}

/** Los proxies de las reasignaciones, por indicador del país. v1: solo España. */
const proxies = memoPorIdioma((locale): Readonly<Record<string, ProxyReasignacion>> => ({
  pib: {
    clave: "pib_eurostat_ccaa",
    indicador: "pib",
    dimensiones: { normalizacion: "total", conversion: "ninguna", precios: "corrientes", moneda: "EUR" },
    fuente: "eurostat_dissemination",
    niveles: ["ccaa", "provincia"],
    paises: ["ESP"],
    periodo: ["cercano", 3],
    rotulo: (anio) => t("nucleo.proxies.pibRotulo", { anio }, locale),
    nota: t("nucleo.proxies.pibNota", undefined, locale),
  },
  poblacion: {
    clave: "pob_eurostat_ccaa",
    indicador: "poblacion",
    dimensiones: { normalizacion: "total" },
    fuente: "eurostat_dissemination",
    niveles: ["ccaa", "provincia"],
    paises: ["ESP"],
    periodo: ["cercano", 3],
    rotulo: (anio) => t("nucleo.proxies.poblacionRotulo", { anio }, locale),
    nota: t("nucleo.proxies.poblacionNota", undefined, locale),
  },
}));

/**
 * El proxy que aproxima el indicador de clave efectiva `clave` en una reasignación, o
 * `null`. Solo magnitudes EXTENSIVAS (`normalizacion=total`) y anuales: el per cápita
 * y los porcentajes no se prorratean (se derivarían del cociente de dos aproximadas,
 * que queda para después), y una serie trimestral no casa con la cuota anual.
 */
export function proxyParaReasignacion(clave: string, locale: Locale = "es"): ProxyReasignacion | null {
  const { codigo, dimensiones } = partirClaveEfectiva(clave);
  const p = proxies(locale)[codigo];
  if (!p) return null;
  const defecto = expresionDefectoDe(codigo) ?? {};
  const dims: Dimensiones = dimensiones ?? {};
  const normalizacion = dims.normalizacion ?? defecto.normalizacion ?? null;
  if (normalizacion !== "total") return null;
  if (dims.frecuencia) return null;
  // Las series repartidas a las fronteras de la época no son de hoy: no casan con el proxy.
  if (dims.referencia === "epoca") return null;
  return p;
}
