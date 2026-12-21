/**
 * Los créditos del dominio electoral (`InterfazDominio.creditos`): mirando una elección, la
 * fuente de sus resultados (si su licencia exige citarla) y, en las de fuera de España, el índice
 * de Poliwave por el que se llegó a ella (119). Van en la misma lista que los demás créditos de lo
 * que hay en pantalla (`componerCreditos`, `lib/core/linaje.ts`), detrás de la geometría. Con la
 * misma consulta, de dónde sale un campo electoral en la ficha de linaje (`procedenciaCampo`).
 *
 * Puro: dice qué pedir (la procedencia de la elección por `/api/datos`, `procedencia.ts`, la misma
 * consulta que la de `useFuenteEleccion`, con la que comparte la caché) y qué citar con la respuesta;
 * la petición la hace `useCreditos`.
 */
import { nombreFuente } from "@/lib/core/linaje";
import { t, type Locale } from "@/lib/i18n";
import type { CreditoDominio, CreditosDominio } from "@/lib/dominios/tipos";
import { consultaProcedenciaEleccion, procedenciaCampoElectoral, type FuenteEleccion } from "./procedencia";

/** Lo que se cita de una elección, con la respuesta de su consulta. */
export function creditosEleccion(respuesta: FuenteEleccion | null | undefined, locale: Locale): CreditoDominio[] {
  const out: CreditoDominio[] = [];
  const fuente = respuesta?.fuente ?? null;
  if (fuente) {
    out.push({
      linea: fuente.licencia.requerida
        ? t("nucleo.linaje.creditoResultados", { fuente: nombreFuente(fuente) }, locale)
        : null,
      fuente,
      claveTitulo: "procedencia.ficha.resultadosElectorales",
    });
  }
  // El índice no es un dato, pero de él salió el enlace a la fuente primaria: se cita detrás de
  // los resultados, sin ficha propia en el popover.
  const indice = respuesta?.indice ?? null;
  if (indice) {
    out.push({
      linea: t("nucleo.linaje.creditoIndice", { fuente: nombreFuente(indice) }, locale),
      fuente: null,
      claveTitulo: "procedencia.ficha.resultadosElectorales",
    });
  }
  return out;
}

export const CREDITOS_ELECTORALES: CreditosDominio = {
  consulta: ({ eleccionId }) => (eleccionId ? consultaProcedenciaEleccion(eleccionId) : null),
  creditos: (respuesta, locale) => creditosEleccion(respuesta as FuenteEleccion | null, locale),
  procedenciaCampo: (respuesta) => procedenciaCampoElectoral(respuesta as FuenteEleccion | null | undefined),
};
