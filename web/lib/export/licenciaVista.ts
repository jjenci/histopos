// Las fuentes citadas en un export, a partir de los créditos de la vista (`useCreditos`):
// cada `FuenteDataset` en pantalla (geometría, lo del dominio que se mira, datos) con su
// crédito (`creditoDe`), su licencia literal y su enlace, más el mapa base si se pide.
// Puro: `BotonExportar` lo llama con lo que ya tiene. Las lindes históricas con licencia
// propia no van aquí: viajan con sus textos literales (`lineasDeExportacion`).

import { URL_OSM_COPYRIGHT } from "@/lib/core/identidad";
import type { FuenteCitada } from "@/lib/core/exportLicencia";
import { creditoBasemap, creditoDe, nombreFuente } from "@/lib/core/linaje";
import type { FlagsLicencia } from "@/lib/core/licencias";
import type { Locale } from "@/lib/i18n";
import type { FuenteDataset } from "@/lib/types";

/** Flags de OpenStreetMap (ODbL): redistribuible, derivable, comercial, compartir igual. */
const FLAGS_OSM: FlagsLicencia = {
  redistribuible: true,
  derivable: true,
  comercial: true,
  copyleft: true,
  clasificacion: "evidencia",
};

/** La licencia del mapa base, como la escribe OpenStreetMap. */
const LICENCIA_OSM = "ODbL 1.0";

export function fuenteCitadaDe(f: FuenteDataset): FuenteCitada {
  return {
    credito: creditoDe(f) ?? nombreFuente(f),
    licencia: f.licencia.texto || null,
    url: f.urlOficial,
    flags: f.licencia.flags,
  };
}

/** El mapa base, que solo cuenta en el PNG (el CSV y el GeoJSON no llevan teselas). */
export function fuenteBasemap(locale: Locale = "es"): FuenteCitada {
  return { credito: creditoBasemap(locale), licencia: LICENCIA_OSM, url: URL_OSM_COPYRIGHT, flags: FLAGS_OSM };
}

/** Lo que hace falta de `Creditos` (`lib/query/useCreditos.ts`). */
export type CreditosCitables = {
  geom: FuenteDataset | null;
  dominio: readonly { fuente: FuenteDataset | null }[];
  datos: readonly FuenteDataset[];
};

export function fuentesCitadasDe(c: CreditosCitables, o: { conBasemap?: boolean; locale?: Locale } = {}): FuenteCitada[] {
  const vistas = new Set<string>();
  const out: FuenteCitada[] = [];
  for (const f of [c.geom, ...c.dominio.map((d) => d.fuente), ...c.datos]) {
    if (!f || vistas.has(f.sourceId)) continue;
    vistas.add(f.sourceId);
    out.push(fuenteCitadaDe(f));
  }
  if (o.conBasemap) out.push(fuenteBasemap(o.locale));
  return out;
}
