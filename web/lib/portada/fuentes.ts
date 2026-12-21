/**
 * Las fuentes que la portada enseña en «Fuentes y licencias». Nombres y licencias son
 * nombres propios: van aquí como constantes y no en el diccionario (no se traducen). La
 * descripción de cada una sí: `portada.fuentes.<id>` en `lib/i18n/{es,en}/portada.ts`.
 *
 * Es un resumen editorial de la sección «Licencia» del `README.md`; la verdad por serie
 * está en la BD (`raw.raw_sources`) y la enseña cada ficha del Explorador.
 */
export type IdFuente = "ine" | "fmi" | "interior" | "ign" | "geoboundaries" | "ohm" | "openfreemap";

import type { ClaveI18n } from "@/lib/i18n";

export interface FuentePortada {
  id: IdFuente;
  nombre: string;
  url: string;
  licencia: string;
  /** Si la licencia es texto y no un nombre propio («CC BY 4.0»): su clave en el diccionario. */
  claveLicencia?: ClaveI18n;
}

export const FUENTES: readonly FuentePortada[] = [
  { id: "ine", nombre: "INE", url: "https://www.ine.es/", licencia: "Datos abiertos · atribución", claveLicencia: "portada.fuentes.licencias.datosAbiertos" },
  { id: "fmi", nombre: "FMI", url: "https://www.imf.org/en/Data", licencia: "Atribución · uso no comercial", claveLicencia: "portada.fuentes.licencias.atribucion" },
  {
    id: "interior",
    nombre: "Ministerio del Interior",
    url: "https://infoelectoral.interior.gob.es/",
    licencia: "Uso público",
    claveLicencia: "portada.fuentes.licencias.publico",
  },
  { id: "ign", nombre: "IGN · es-atlas", url: "https://www.ign.es/", licencia: "CC BY 4.0" },
  { id: "geoboundaries", nombre: "geoBoundaries", url: "https://www.geoboundaries.org/", licencia: "CC BY 4.0" },
  { id: "ohm", nombre: "OpenHistoricalMap", url: "https://www.openhistoricalmap.org/", licencia: "CC0 1.0" },
  { id: "openfreemap", nombre: "OpenFreeMap", url: "https://openfreemap.org/", licencia: "ODbL" },
];
