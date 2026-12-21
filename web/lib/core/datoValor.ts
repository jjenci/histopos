import type { QueryMetric } from "@/lib/store/types";
import type { Formula } from "./formula";
import { catalogo } from "./medida";

/**
 * Traducción entre el DATO ACTIVO y el valor de un `<select>`. Vive aquí y no en el
 * panel porque desde la fase 1 hay DOS vistas del mismo estado —el gestor de la
 * sección «Datos activos» y la ficha «Dato» de la barra de la vista— y las dos
 * tienen que leer y escribir exactamente lo mismo. Duplicarlo era garantizar que
 * un día una ofreciera una opción que la otra no supiera leer.
 *
 * `""` = escenario (resultado electoral), que es la ausencia de métrica.
 */

export const VALOR_ESCENARIO = "";

/** Prefijo del valor de una medida de dominio: `met:<kind>`. */
const PREFIJO_MEDIDA = "met:";

/** El valor de `<select>` que corresponde a la métrica activa. */
export function valorDeMetrica(m: QueryMetric | null): string {
  if (!m) return VALOR_ESCENARIO;
  if (m.kind === "formula") return `fx:${m.formula.id}`;
  return m.kind === "indicador" ? `ind:${m.codigo}` : `${PREFIJO_MEDIDA}${m.kind}`;
}

/**
 * La métrica que corresponde a un valor de `<select>`; `null` = escenario. Una medida de
 * dominio (`met:<kind>`) solo si el selector de dato la ofrece; nace con los parámetros
 * por defecto de su descriptor (la primera de `partidos`, si los lleva).
 */
export function metricaDeValor(
  v: string,
  partidos: { sigla: string }[],
  /** El catálogo de fórmulas del workspace (`fx:<id>`). */
  formulas: readonly Formula[] = [],
): QueryMetric | null {
  if (!v) return null;
  if (v.startsWith("fx:")) {
    const formula = formulas.find((f) => f.id === v.slice(3));
    return formula ? { kind: "formula", formula } : null;
  }
  if (v.startsWith("ind:")) return { kind: "indicador", codigo: v.slice(4) };
  if (v.startsWith(PREFIJO_MEDIDA)) {
    const d = catalogo().medida(v.slice(PREFIJO_MEDIDA.length));
    if (!d || d.dominio === null || !d.ofrecidaEn.has("dato")) return null;
    return d.crear(null, partidos.map((p) => p.sigla));
  }
  return null;
}

/**
 * ¿Puede esta métrica ser un DATO (algo que el selector de dato ofrece y el mapa
 * pinta como coropleta)? Las que su descriptor ofrece en el selector de dato: son
 * exactamente las que `metricaDeValor` sabe producir.
 */
export function esMetricaDeDato(m: QueryMetric): boolean {
  return catalogo().medida(m.kind)?.ofrecidaEn.has("dato") ?? false;
}
