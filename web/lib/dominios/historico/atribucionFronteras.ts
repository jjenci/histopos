// ─────────────────────────────────────────────────────────────────────────────
// La atribución de las fuentes históricas de fronteras: qué hay que decir de cada una,
// allá donde el mapa vaya (leyenda, créditos, PNG, CSV, GeoJSON).
//
// Vive en un módulo puro porque esas cinco salidas tienen que contar lo mismo: si cada
// una compusiera su texto, bastaría con que una se olvidara del aviso de la NC-SA para
// exportar un fichero que incumple la licencia sin que nadie se enterase.
//
// El texto `atribucion` es LITERAL (lo fija cada fuente: `hist.v_interpretacion_licencia`)
// y no se traduce ni se recorta. Lo que sí sale del diccionario son los avisos que escribe
// la propia app sobre lo exportado.
// ─────────────────────────────────────────────────────────────────────────────

import { esCartografiaDelModelo } from "@/lib/core/cartografias";
import {
  anioDeAsOf,
  esFuenteHistInterpretacion,
  type CamposFuenteHistorica,
  type ModoTemporal,
} from "@/lib/core/asOf";
import { textoAnio } from "@/lib/core/historico";
import { t, type ClaveI18n, type Locale } from "@/lib/i18n";

/** Lo que hace falta de una entrada del catálogo de fronteras (`useFuentesFronteras`). */
export interface FuenteAtribuible extends CamposFuenteHistorica {
  sourceId: string;
  nombre: string;
  licencia: string;
  licenciaUrl: string | null;
  atribucion: string;
  urlOficial: string | null;
}

/** La principal es la capa pintada; la segunda, los contornos punteados de encima. */
export type RolFronteras = "principal" | "segunda";

export interface CreditoFronteras {
  sourceId: string;
  nombre: string;
  rol: RolFronteras;
  /** Texto literal de la fuente: se enseña y se exporta tal cual. */
  atribucion: string;
  licencia: string;
  licenciaUrl: string | null;
  origenUrl: string | null;
  codigoUrl: string | null;
  /** Aviso literal de la fuente; `null` si no tiene condiciones. */
  aviso: string | null;
  noComercial: boolean;
  shareAlike: boolean;
  copyleft: boolean;
  /** Año de la instantánea que se está viendo, si la fuente es de instantáneas. */
  instantanea: number | null;
}

/**
 * Una entrada del catálogo como crédito. `aviso` llega de la BD como `""` cuando la fuente
 * no tiene condiciones (Cliopatria): se normaliza a `null` para que nadie pinte un párrafo
 * vacío ni exporte una línea en blanco.
 */
export function creditoDeFuente(
  f: FuenteAtribuible,
  rol: RolFronteras = "principal",
  instantanea: number | null = null,
): CreditoFronteras {
  return {
    sourceId: f.sourceId,
    nombre: f.nombre,
    rol,
    atribucion: f.atribucion,
    licencia: f.licencia,
    licenciaUrl: f.licenciaUrl || null,
    origenUrl: f.origenUrl || f.urlOficial || null,
    codigoUrl: f.codigoUrl || null,
    aviso: f.aviso?.trim() || null,
    noComercial: f.noComercial === true,
    shareAlike: f.shareAlike === true,
    copyleft: f.copyleft === true,
    instantanea,
  };
}

/**
 * Las fuentes de lindes que hay que acreditar aparte, en su orden.
 *
 * OHM sola no entra: sigue acreditándose como siempre (`componerCreditos`, con la ficha de
 * procedencia), y su salida no debe cambiar por esto. Con una segunda opinión sí entra,
 * porque el fichero exportado tiene dos fuentes de lindes y debe decirlo de las dos.
 */
export function creditosDeFronteras(
  principal: FuenteAtribuible | null | undefined,
  segunda: FuenteAtribuible | null | undefined,
  instantaneas: { principal?: number | null; segunda?: number | null } = {},
): CreditoFronteras[] {
  const out: CreditoFronteras[] = [];
  if (principal && (esFuenteHistInterpretacion(principal.sourceId) || segunda)) {
    out.push(creditoDeFuente(principal, "principal", instantaneas.principal ?? null));
  }
  if (segunda) out.push(creditoDeFuente(segunda, "segunda", instantaneas.segunda ?? null));
  return out;
}

/**
 * Las líneas de crédito de esas fuentes: su texto literal. La cartografía del modelo (OHM) como
 * principal no repite, porque ya la nombra la línea «Geometrías: …» de `componerCreditos`.
 */
export function lineasDeFronteras(creditos: readonly CreditoFronteras[]): string[] {
  return creditos
    .filter((c) => !(c.rol === "principal" && esCartografiaDelModelo(c.sourceId)))
    .map((c) => c.atribucion);
}

/**
 * El aviso que escribe la app sobre lo EXPORTADO, o `null` si la licencia no pide nada.
 *
 * Un fichero se separa de la interfaz, así que tiene que decir él mismo qué se puede hacer
 * con él: una NC-SA, que es no comercial y que lo exportado hereda esa licencia; una GPL,
 * dónde están el origen y el código.
 */
export function avisoExportacion(c: CreditoFronteras, locale: Locale = "es"): string | null {
  if (c.shareAlike) {
    return t(
      c.noComercial ? "fronterasHist.exportar.avisoNcSa" : "fronterasHist.exportar.avisoSa",
      { fuente: c.nombre, licencia: c.licencia, url: c.licenciaUrl ?? "" },
      locale,
    );
  }
  if (c.copyleft) {
    return t(
      "fronterasHist.exportar.avisoCopyleft",
      { fuente: c.nombre, licencia: c.licencia, origen: c.origenUrl ?? "", codigo: c.codigoUrl ?? "" },
      locale,
    );
  }
  return null;
}

/**
 * Lo que un fichero añade a sus créditos por cada fuente de lindes activa: licencia, enlace,
 * origen, instantánea y avisos. Son los textos del PNG y de la cabecera del CSV; el texto
 * literal no va aquí porque ya está en `creditos` (`lineasDeFronteras`).
 */
export function lineasDeExportacion(creditos: readonly CreditoFronteras[], locale: Locale = "es"): string[] {
  const out: string[] = [];
  for (const c of creditos) {
    if (c.rol === "segunda") out.push(t("fronterasHist.exportar.segunda", { fuente: c.nombre }, locale));
    out.push(
      c.licenciaUrl
        ? t("fronterasHist.exportar.licenciaConEnlace", { fuente: c.nombre, licencia: c.licencia, url: c.licenciaUrl }, locale)
        : t("fronterasHist.exportar.licencia", { fuente: c.nombre, licencia: c.licencia }, locale),
    );
    if (c.origenUrl) out.push(t("fronterasHist.exportar.origen", { fuente: c.nombre, url: c.origenUrl }, locale));
    if (c.instantanea !== null) {
      out.push(
        t("fronterasHist.exportar.instantanea", { fuente: c.nombre, anio: textoAnio(c.instantanea, locale) }, locale),
      );
    }
    const aviso = avisoExportacion(c, locale);
    if (aviso) out.push(aviso);
    if (c.aviso) out.push(c.aviso);
  }
  return out;
}

/**
 * Las líneas de comentario con que abre un CSV de lo que se ve sobre estas lindes (la Tabla, una
 * consulta, una serie): el texto literal y lo demás que obliga la licencia. Vacío sin fuentes
 * propias, y esos ficheros salen como siempre.
 */
export function filasCsvDeFronteras(creditos: readonly CreditoFronteras[], locale: Locale = "es"): string[][] {
  return [...lineasDeFronteras(creditos), ...lineasDeExportacion(creditos, locale)].map((l) => [`# ${l}`]);
}

/** Lo mismo para el `metadata` de un GeoJSON, en campos que se pueden leer sin parsear frases. */
export function metadatosDeFronteras(creditos: readonly CreditoFronteras[], locale: Locale = "es") {
  return creditos.map((c) => ({
    fuente: c.sourceId,
    nombre: c.nombre,
    rol: c.rol,
    atribucion: c.atribucion,
    licencia: c.licencia,
    licencia_url: c.licenciaUrl,
    origen_url: c.origenUrl,
    codigo_url: c.codigoUrl,
    aviso: c.aviso,
    aviso_exportacion: avisoExportacion(c, locale),
    instantanea: c.instantanea,
  }));
}

/**
 * Lo que la respuesta de `/api/geom` de una interpretación dice de su propia fuente. Son los
 * textos de `hist.v_interpretacion_licencia`, los mismos que el catálogo.
 */
export interface CreditoEnGeom {
  sourceId: string;
  nombre: string;
  atribucion: string;
  licencia: string;
  licenciaUrl: string | null;
  origenUrl: string | null;
  codigoUrl: string | null;
  aviso: string | null;
  noComercial: boolean;
  shareAlike: boolean;
  copyleft: boolean;
  modoTemporal: ModoTemporal;
}

/** Lo que dice la respuesta de `/api/geom` de una fuente histórica sobre su fecha y sus condiciones. */
export interface MetaGeomHist {
  fecha_efectiva?: string | null;
  credito?: CreditoEnGeom | null;
  features?: ReadonlyArray<{ properties?: Record<string, unknown> | null }>;
}

/**
 * El año de la instantánea que se está viendo, o `null` si la fuente no es de instantáneas.
 *
 * Primero el `instantanea` de las features, que es un entero en la grafía de año de la web;
 * `fecha_efectiva` es texto de la BD y solo se usa si no hay ninguna feature que preguntar.
 * Nunca se calcula a partir del año pedido: `hist.shape_de` elige la anterior más reciente,
 * y la gracia del rótulo es decir que lo que se ve NO es del año de la cinta.
 */
export function instantaneaDe(fc: MetaGeomHist | null | undefined, modo: string | null | undefined): number | null {
  if (modo !== "instantanea" || !fc) return null;
  for (const f of fc.features ?? []) {
    const v = f.properties?.instantanea;
    if (typeof v === "number" && Number.isInteger(v)) return v;
  }
  return anioDeAsOf(fc.fecha_efectiva);
}

/**
 * La fuente que dice la respuesta de `/api/geom`, como una entrada del catálogo, o `null` si
 * no dice ninguna (o una que no es la pedida: no se acredita a otra fuente lo que se ve).
 */
export function fuenteDeGeom(fc: MetaGeomHist | null | undefined, fuente: string | null | undefined): FuenteAtribuible | null {
  const c = fc?.credito;
  if (!c || c.sourceId !== fuente || !c.atribucion?.trim()) return null;
  return { ...c, urlOficial: null, historica: true, interpretacion: c.sourceId };
}

const VALORES_HIST = {
  certeza: {
    exact: "fronterasHist.valores.certeza.exact",
    approximate: "fronterasHist.valores.certeza.approximate",
    schematic: "fronterasHist.valores.certeza.schematic",
    unknown: "fronterasHist.valores.certeza.unknown",
  },
  relacion: {
    misma: "fronterasHist.valores.relacion.misma",
    parte_de: "fronterasHist.valores.relacion.parte_de",
    contiene: "fronterasHist.valores.relacion.contiene",
    dependencia_de: "fronterasHist.valores.relacion.dependencia_de",
    solapa: "fronterasHist.valores.relacion.solapa",
  },
  metodo: {
    qid_verificado: "fronterasHist.valores.metodo.qid_verificado",
    cruce_chronoatlas: "fronterasHist.valores.metodo.cruce_chronoatlas",
    nombre_vigencia_iou: "fronterasHist.valores.metodo.nombre_vigencia_iou",
    revision_humana: "fronterasHist.valores.metodo.revision_humana",
  },
  confianza: {
    probable: "fronterasHist.valores.confianza.probable",
    possible: "fronterasHist.valores.confianza.possible",
  },
} as const satisfies Record<string, Record<string, ClaveI18n>>;

/**
 * Un valor de la ficha de una unidad, legible en el idioma de la página. Son vocabularios
 * cerrados de `hist.*` en identificadores (`nombre_vigencia_iou`), que nadie tiene por qué saber
 * leer. Uno nuevo que no esté aquí sale crudo: mejor eso que callárselo.
 */
export function textoValorHist(
  familia: keyof typeof VALORES_HIST,
  valor: string | null | undefined,
  locale: Locale = "es",
): string | null {
  if (!valor) return null;
  const claves: Record<string, ClaveI18n> = VALORES_HIST[familia];
  return Object.hasOwn(claves, valor) ? t(claves[valor], undefined, locale) : valor;
}
