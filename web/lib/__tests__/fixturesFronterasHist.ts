import type { FuenteFronteras } from "@/lib/query/useFuentesFronteras";

// Las entradas del catálogo, con los textos literales de `hist.v_interpretacion_licencia`
// (la semilla de la migración 160): son los que la licencia de cada fuente obliga a enseñar,
// así que los tests los comparan letra por letra.

export const ATRIBUCION_CLIOPATRIA =
  "Cliopatria, Seshat Global History Databank, v0.2.1, CC BY 4.0 — modificado: simplificado y fechas convertidas";
export const ATRIBUCION_CSHAPES =
  "CShapes 2.0 (Schvitz et al. 2022, Journal of Conflict Resolution), CC BY-NC-SA 4.0, uso no comercial";
export const ATRIBUCION_HBM = "Historical Basemaps, A. Ourednik et al., GPL-3.0";
export const AVISO_CSHAPES = "CC BY-NC-SA 4.0: solo uso no comercial, y lo derivado hereda la misma licencia.";
export const AVISO_HBM =
  "GPL-3.0: lo derivado debe ir bajo la misma licencia, con enlace al origen y al codigo. El autor pide no usarlo comercialmente.";

const comun = {
  proveedor: null,
  urlOficial: null,
  cobertura: null,
  coberturaAdm1: 0,
  profundidadMax: 0,
  notas: null,
  historica: true,
} as const;

export const CLIOPATRIA: FuenteFronteras = {
  ...comun,
  sourceId: "cliopatria",
  nombre: "Cliopatria (Seshat)",
  licencia: "CC-BY-4.0",
  licenciaSpdx: "CC-BY-4.0",
  licenciaUrl: "https://creativecommons.org/licenses/by/4.0/",
  atribucion: ATRIBUCION_CLIOPATRIA,
  version: "v0.2.1",
  interpretacion: "cliopatria",
  noComercial: false,
  shareAlike: false,
  copyleft: false,
  aviso: "",
  modoTemporal: "intervalo",
  origenUrl: "https://doi.org/10.5281/zenodo.23128623",
  codigoUrl: null,
};

export const CSHAPES: FuenteFronteras = {
  ...comun,
  sourceId: "cshapes_2_0",
  nombre: "CShapes 2.0",
  licencia: "CC-BY-NC-SA-4.0",
  licenciaSpdx: "CC-BY-NC-SA-4.0",
  licenciaUrl: "https://creativecommons.org/licenses/by-nc-sa/4.0/",
  atribucion: ATRIBUCION_CSHAPES,
  version: "2.0",
  interpretacion: "cshapes_2_0",
  noComercial: true,
  shareAlike: true,
  copyleft: true,
  aviso: AVISO_CSHAPES,
  modoTemporal: "intervalo",
  origenUrl: "https://doi.org/10.1177/00220027211013563",
  codigoUrl: null,
};

export const HBM: FuenteFronteras = {
  ...comun,
  sourceId: "historical_basemaps",
  nombre: "Historical Basemaps",
  licencia: "GPL-3.0-only",
  licenciaSpdx: "GPL-3.0-only",
  licenciaUrl: "https://www.gnu.org/licenses/gpl-3.0.html",
  atribucion: ATRIBUCION_HBM,
  version: "4b5039e",
  interpretacion: "historical_basemaps",
  noComercial: true,
  shareAlike: false,
  copyleft: true,
  aviso: AVISO_HBM,
  modoTemporal: "instantanea",
  origenUrl: "https://github.com/aourednik/historical-basemaps/tree/4b5039e50d8d2464b065bd76ad6086cd4597108d",
  codigoUrl: "https://github.com/jjenci/histopos-ingest/blob/main/ingest/datamaps_ingest/sources/historical_basemaps.py",
};

export const OHM: FuenteFronteras = {
  ...comun,
  sourceId: "openhistoricalmap",
  nombre: "OpenHistoricalMap",
  licencia: "CC0-1.0",
  licenciaUrl: "https://creativecommons.org/publicdomain/zero/1.0/",
  atribucion: "OpenHistoricalMap contributors",
  urlOficial: "https://www.openhistoricalmap.org/",
  version: null,
};

export const CGAZ: FuenteFronteras = {
  ...comun,
  historica: false,
  sourceId: "geoboundaries_cgaz",
  nombre: "geoBoundaries CGAZ",
  licencia: "CC-BY-4.0",
  licenciaUrl: null,
  atribucion: "geoBoundaries",
  version: null,
  cobertura: 198,
};
