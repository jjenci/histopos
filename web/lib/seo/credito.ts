// El crédito y la licencia que se imprimen en una ficha pública, compuestos con los mismos
// helpers que el resto de la app (`creditoDe`, `esCopyleft`, `licenciaConfirmada`) a partir
// de lo que dice la BD. Ningún literal de licencia: lo que no consta se dice como tal.

import { creditoDe } from "@/lib/core/linaje";
import {
  esCopyleft,
  etiquetaCopyleft,
  licenciaConfirmada,
  type ClasificacionLicencia,
  type FlagsLicencia,
} from "@/lib/core/licencias";
import { esLocale } from "@/lib/i18n";
import { etiquetaCatalogo } from "@/lib/i18n/catalogo";
import type { FuenteDataset } from "@/lib/types";
import { t } from "./textos";

/** Lo que `datosSujeto`/`destacadosSujeto` traen de una serie para citarla. */
export interface SerieCitable {
  source_id: string;
  fuente_nombre: string;
  licencia: string;
  atribucion: string | null;
  atribucion_requerida: boolean;
  redistribuible: boolean | null;
  derivable: boolean | null;
  comercial: boolean | null;
  copyleft: boolean | null;
  licencia_clasificacion: string | null;
  /** `raw.raw_sources.official_url`: la página de la fuente, si la BD la tiene. */
  official_url?: string | null;
  /** `raw.raw_sources.provider`: quién publica. */
  provider?: string | null;
}

export interface CreditoFuente {
  sourceId: string;
  /** Nombre de la fuente tal cual lo publica la BD. */
  fuente: string;
  /** Crédito exigido (con la marca copyleft si procede); `null` si la fuente no lo exige. */
  credito: string | null;
  /** Texto de la licencia: verbatim de la BD o, en otro idioma, su traducción. */
  licencia: string;
  /** El texto de la BD, que es el que prevalece, solo si `licencia` es una traducción. */
  licenciaOriginal?: string;
  /** Avisos cortos: copyleft y «por confirmar». */
  marcas: string[];
  /** Quién publica la fuente (`provider`), si consta. */
  proveedor: string | null;
  /** Página oficial de la fuente (`official_url`), si consta. */
  urlOficial: string | null;
}

export function flagsDeSerie(s: SerieCitable): FlagsLicencia {
  return {
    redistribuible: s.redistribuible,
    derivable: s.derivable,
    comercial: s.comercial,
    copyleft: s.copyleft,
    clasificacion: (s.licencia_clasificacion as ClasificacionLicencia | null) ?? null,
  };
}

export function creditoDeSerie(s: SerieCitable, locale = "es"): CreditoFuente {
  const flags = flagsDeSerie(s);
  const fuente: FuenteDataset = {
    sourceId: s.source_id,
    nombre: s.fuente_nombre,
    // El proveedor y la URL no entran en `creditoDe`: sin atribución propia, el crédito es el
    // nombre de la fuente y no debe cambiar por tener un proveedor. Van aparte, abajo.
    proveedor: null,
    urlOficial: null,
    estado: null,
    licencia: { texto: s.licencia, atribucion: s.atribucion, requerida: s.atribucion_requerida, flags },
  };
  const marcas: string[] = [];
  if (esCopyleft(flags)) marcas.push(etiquetaCopyleft(s.licencia));
  if (flags.clasificacion === null) marcas.push(t("seo.licencia.sin_clasificar", {}, locale));
  else if (!licenciaConfirmada(flags)) marcas.push(t("seo.licencia.por_confirmar", {}, locale));
  const licencia = etiquetaCatalogo("licencia", s.source_id, "license", s.licencia, esLocale(locale) ? locale : "es");
  return {
    sourceId: s.source_id,
    fuente: s.fuente_nombre,
    credito: creditoDe(fuente),
    licencia,
    ...(licencia !== s.licencia ? { licenciaOriginal: s.licencia } : {}),
    marcas,
    proveedor: s.provider ?? null,
    urlOficial: s.official_url ?? null,
  };
}

/** Una entrada por fuente, en el orden en que aparecen. */
export function creditosUnicos(series: readonly SerieCitable[], locale = "es"): CreditoFuente[] {
  const vistos = new Set<string>();
  const out: CreditoFuente[] = [];
  for (const s of series) {
    if (vistos.has(s.source_id)) continue;
    vistos.add(s.source_id);
    out.push(creditoDeSerie(s, locale));
  }
  return out;
}
