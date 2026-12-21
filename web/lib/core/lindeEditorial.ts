// ─────────────────────────────────────────────────────────────────────────────
// Texto de la «linde editorial» (migración 154) en la ficha histórica: una frontera
// corregida a mano, con su confianza y su nota, que prevalece sobre la de OHM
// mientras OHM no traiga la corrección. Lógica pura: la consulta vive en
// `lib/dominios/historico/servidor/lindeEditorial.ts`.
// ─────────────────────────────────────────────────────────────────────────────

import { t, type ClaveI18n, type Locale } from "@/lib/i18n";

/** La linde editorial vigente de una entidad en una fecha. */
export interface LindeEditorialFicha {
  /** `hist.linde_editorial.clave` (lo que va detrás de `editorial:` en `src_ref`). */
  clave: string;
  /** certain | probable | possible | doubtful, tal cual la guarda la BD. */
  confianza: string;
  /** Por qué se corrigió. `null` si la BD no tiene (todavía) el catálogo de la 154. */
  nota: string | null;
  fuente: string;
  licencia: string;
  /** pendiente | enviado | en_ohm | no_contribuible | retirada; `null` sin catálogo. */
  ohmEstado: string | null;
}

export const PREFIJO_SRC_REF_EDITORIAL = "editorial:";

/** ¿El `src_ref` de una linde es el de una editorial (`editorial:<clave>`)? */
export function esSrcRefEditorial(srcRef: string | null | undefined): boolean {
  return !!srcRef && srcRef.startsWith(PREFIJO_SRC_REF_EDITORIAL) && srcRef.length > PREFIJO_SRC_REF_EDITORIAL.length;
}

/** La clave de catálogo de un `src_ref` editorial, o `null` si no lo es. */
export function claveDeSrcRef(srcRef: string | null | undefined): string | null {
  return esSrcRefEditorial(srcRef) ? (srcRef as string).slice(PREFIJO_SRC_REF_EDITORIAL.length) : null;
}

const CONFIANZA: Record<string, ClaveI18n> = {
  certain: "nucleo.lindeEditorial.nivel.cierta",
  probable: "nucleo.lindeEditorial.nivel.probable",
  possible: "nucleo.lindeEditorial.nivel.posible",
  doubtful: "nucleo.lindeEditorial.nivel.dudosa",
};

/** La confianza con palabras; un valor que no conoce se deja tal cual. */
export function etiquetaConfianza(confianza: string, locale: Locale = "es"): string {
  const clave = CONFIANZA[confianza];
  return clave ? t(clave, undefined, locale) : confianza;
}

const ESTADO_OHM: Record<string, ClaveI18n> = {
  pendiente: "nucleo.lindeEditorial.pendiente",
  enviado: "nucleo.lindeEditorial.enviada",
};

/**
 * El estado respecto a OHM, solo cuando dice algo al lector: `pendiente` y `enviado`.
 * `en_ohm` y `retirada` no tienen linde viva (la BD lo impide), así que no se dan
 * aquí; `no_contribuible` es una decisión interna que no hay que enseñar.
 */
export function textoEstadoOhm(ohmEstado: string | null, locale: Locale = "es"): string | null {
  const clave = ohmEstado ? ESTADO_OHM[ohmEstado] : undefined;
  return clave ? t(clave, undefined, locale) : null;
}

/** «Linde editorial · confianza probable · nota», sin partes vacías. */
export function textoLindeEditorial(l: Pick<LindeEditorialFicha, "confianza" | "nota">, locale: Locale = "es"): string {
  const partes = [
    t("nucleo.lindeEditorial.titulo", undefined, locale),
    t("nucleo.lindeEditorial.confianza", { confianza: etiquetaConfianza(l.confianza, locale) }, locale),
  ];
  const nota = l.nota?.trim();
  if (nota) partes.push(nota);
  return partes.join(" · ");
}
