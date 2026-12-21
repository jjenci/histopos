/**
 * Las elecciones de la prueba «lo de hoy = lo nuevo» de las capacidades y el vocabulario (fase 5, P5).
 *
 * - Las 10 generales REALES: la lista de `/api/elections` de producción (`fixtures/catalogo/elections-hoy.json`).
 * - Una elección SINTÉTICA de cada una de las otras 8 jurisdicciones del catálogo (con los campos que
 *   sirve `/api/elections` y los de su fila de `elections.jurisdiccion` y `regla_reparto` de la BD del PC
 *   en la 181), y variantes sin regla (las españolas) o con una regla hipotética (las de fuera: hoy no
 *   tienen ninguna sembrada) y una general sin regla.
 *
 * Lo que daba el código de antes con estas elecciones está grabado en `hoy.json` (lo grabó el código de
 * `lib/core/eleccion.ts` ANTES de P5, con `GRABAR_HOY=1`).
 */
import { readFileSync } from "node:fs";
import path from "node:path";
import type { Eleccion } from "@/lib/types";

const DIR_CATALOGO = path.join(__dirname, "../../../../../__tests__/fixtures/catalogo");

/** Las 10 generales tal como las sirve hoy `/api/elections`. */
export const GENERALES: Eleccion[] = JSON.parse(readFileSync(path.join(DIR_CATALOGO, "elections-hoy.json"), "utf8"));

const SE: Eleccion = {
  id: "senado-2019-11-10", tipo: "senado", fecha: "2019-11-10", denominacion: "Senado 10N 2019",
  jurisdiccion_id: "ES-SE", pais: "ES", vueltas: 1, escanos_totales: 208, tiers: [1], pais_iso3: "ESP",
  pais_clave: "id:281531", sistema: "voto_limitado", camara: "Senado (eleccion directa)",
  regla: { metodo: "voto_limitado", umbral_pct: null, umbral_ambito: null, magnitud_origen: "fija" },
};
const EP: Eleccion = {
  id: "europeas-2019-05-26", tipo: "europeas", fecha: "2019-05-26", denominacion: "Europeas 26M 2019",
  jurisdiccion_id: "ES-EP", pais: "ES", vueltas: 1, escanos_totales: 54, tiers: [1], pais_iso3: "ESP",
  pais_clave: "id:281531", sistema: "lista_pr", camara: "Parlamento Europeo (circunscripcion Espana)",
  regla: { metodo: "dhondt", umbral_pct: null, umbral_ambito: null, magnitud_origen: "fichero" },
};
const MU: Eleccion = {
  id: "municipales-2019-05-26", tipo: "municipales", fecha: "2019-05-26", denominacion: "Municipales 26M 2019",
  jurisdiccion_id: "ES-MU", pais: "ES", vueltas: 1, escanos_totales: null, tiers: [1], pais_iso3: "ESP",
  pais_clave: "id:281531", sistema: "lista_pr", camara: "Ayuntamientos",
  regla: { metodo: "dhondt", umbral_pct: 0.05, umbral_ambito: "circunscripcion", magnitud_origen: "poblacion" },
};
const DE: Eleccion = {
  id: "de-bundestag-2025-02-23", tipo: "generales", fecha: "2025-02-23", denominacion: "Bundestag 2025",
  jurisdiccion_id: "DE-BT", pais: "DE", vueltas: 1, escanos_totales: 630, tiers: [1, 2], pais_iso3: "DEU",
  pais_clave: "id:281570", sistema: "mmp", camara: "Bundestag", regla: null,
};
const FR: Eleccion = {
  id: "fr-assemblee-2024-06-30", tipo: "generales", fecha: "2024-06-30", denominacion: "Législatives 2024",
  jurisdiccion_id: "FR-AN", pais: "FR", vueltas: 2, escanos_totales: 577, tiers: [1], pais_iso3: "FRA",
  pais_clave: "id:281571", sistema: "dos_vueltas", camara: "Assemblée nationale", regla: null,
};
const IT: Eleccion = {
  id: "it-camera-2022-09-25", tipo: "generales", fecha: "2022-09-25", denominacion: "Camera 2022",
  jurisdiccion_id: "IT-CD", pais: "IT", vueltas: 1, escanos_totales: 400, tiers: [1, 2], pais_iso3: "ITA",
  pais_clave: "id:281535", sistema: "mixto", camara: "Camera dei deputati", regla: null,
};
const PT: Eleccion = {
  id: "pt-assembleia-2025-05-18", tipo: "generales", fecha: "2025-05-18", denominacion: "Legislativas 2025",
  jurisdiccion_id: "PT-AR", pais: "PT", vueltas: 1, escanos_totales: 230, tiers: [1], pais_iso3: "PRT",
  pais_clave: "id:281539", sistema: "lista_pr", camara: "Assembleia da República", regla: null,
};
const CZ: Eleccion = {
  id: "cz-snemovna-2025-10-04", tipo: "generales", fecha: "2025-10-04", denominacion: "Sněmovna 2025",
  jurisdiccion_id: "CZ-PS", pais: "CZ", vueltas: 1, escanos_totales: 200, tiers: [1], pais_iso3: "CZE",
  pais_clave: "id:281546", sistema: "lista_pr", camara: "Poslanecká sněmovna", regla: null,
};

/** Una regla hipotética para las de fuera (hoy ninguna tiene regla sembrada en la BD). */
const REGLA_HIPOTETICA = { metodo: "dhondt", umbral_pct: 0.05, umbral_ambito: "nacional", magnitud_origen: "fichero" };

/** Una elección de cada jurisdicción que no es el Congreso, con su regla de la BD (o sin ella). */
export const SINTETICAS: Eleccion[] = [SE, EP, MU, DE, FR, IT, PT, CZ];

/**
 * Las variantes: las españolas sin regla, las de fuera con una regla hipotética y una general sin
 * regla. Ids propios para que convivan con las de arriba.
 */
export const VARIANTES: Eleccion[] = [
  { ...GENERALES[0]!, id: "generales-sin-regla", fecha: "2030-01-01", denominacion: "Generales sin regla", regla: null },
  { ...SE, id: "senado-sin-regla", fecha: "2030-01-01", regla: null },
  { ...EP, id: "europeas-sin-regla", fecha: "2030-01-01", regla: null },
  { ...MU, id: "municipales-sin-regla", fecha: "2030-01-01", regla: null },
  ...[DE, FR, IT, PT, CZ].map((e) => ({ ...e, id: `${e.id}-con-regla`, fecha: "2030-01-01", regla: REGLA_HIPOTETICA })),
];

/** Todas: las que se miran una a una. */
export const TODAS: Eleccion[] = [...GENERALES, ...SINTETICAS, ...VARIANTES];

/** La lista de un selector con todas las jurisdicciones cargadas (una de cada, más las generales). */
export const LISTA_SELECTOR: Eleccion[] = [...SINTETICAS.slice().reverse(), ...GENERALES];
