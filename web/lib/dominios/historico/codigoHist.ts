// ─────────────────────────────────────────────────────────────────────────────
// El código de una entidad del mapa histórico, en todas las grafías que circulan.
//
// La identidad vive en `geo.entidad_codigo` como (esquema, código):
// `('iso_3166_1_alpha3','ESP')`, `('wikidata','Q123')`, `('ohm_relation','4567')`,
// `('hist_polity',<uuid>)`. El mapa la nombra con un solo texto, y ese texto es:
//
//   id:282454                   la clave de su `geo.entidad`, como cualquier ubicación del
//                               mapa (generalización, fase 3, C3)
//   hist_polity:<uuid>          sin fila en `geo.entidad` (no debería pasar; red)
//
// Antes salía de `hist.polity.note` (`Q123`, `ohm:4567`), y una relación de OHM se
// escribía de cuatro formas; hasta C3, el ISO-3 si lo tenía (`ESP`) y si no el urn de su
// entidad (`entidad:id:282454`). Esas grafías son LEGADO: se siguen aceptando —hay enlaces
// compartidos con `sel=Q…` o `sel=ESP`— pero se traducen al canónico en cuanto se leen.
// También la forma `esquema:código` con la que la ingesta escribe la identidad como texto
// (`wikidata:Q123`, `ohm_relation:4567`) y la nota entera (`OHM/Q123`): el mapa no las
// emite, así que también son «legado» a efectos de reescribir un `sel=`.
//
// El prefijo canónico va en minúsculas a propósito: no puede chocar con los prefijos
// de agregado y fusión (`AGG:`, `FUS:`, ver `lib/core/ambito.ts`).
// Puro y testeado.
// ─────────────────────────────────────────────────────────────────────────────

import { claveDeEntidad, leerClave } from "@/lib/core/clave";
import { parsearUrn } from "@/lib/agentes/urn";

export type EsquemaHist =
  | "iso_3166_1_alpha3"
  | "id"
  | "wikidata"
  | "ohm_relation"
  | "hist_polity";

export interface CodigoHist {
  esquema: EsquemaHist;
  codigo: string;
  /** Una grafía vieja (`Q…`, `ohm:…`): vale para leer, no para escribir. */
  legado: boolean;
}

const RE_ID = /^\d{1,15}$/;
const RE_UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const RE_QID = /^Q[1-9]\d*$/i;
const RE_ALPHA3 = /^[A-Za-z]{3}$/;
const RE_REL = /^\d{1,15}$/;
/** `Q123`, `wikidata:Q123` (la grafía `esquema:código` de la ingesta), con `OHM/` delante o no. */
const RE_QID_LEGADO = /^(?:OHM\/)?(?:wikidata:)?(Q[1-9]\d*)$/i;
/** `ohm:N`, `ohm:relation/N`, `ohm:relation:N`, `ohm_relation:N`, con `OHM/` delante o no. */
const RE_OHM_LEGADO = /^(?:OHM\/)?(?:ohm:relation\/|ohm:relation:|ohm_relation:|ohm:)(\d{1,15})$/;

/** Normaliza el código de un esquema; `null` si no es de ese esquema. */
function codigoDeEsquema(esquema: EsquemaHist, codigo: string): string | null {
  switch (esquema) {
    case "id":
      return RE_ID.test(codigo) && Number(codigo) > 0 ? String(Number(codigo)) : null;
    case "iso_3166_1_alpha3":
      return RE_ALPHA3.test(codigo) ? codigo.toUpperCase() : null;
    case "wikidata":
      return RE_QID.test(codigo) ? codigo.toUpperCase() : null;
    case "ohm_relation":
      return RE_REL.test(codigo) ? codigo : null;
    case "hist_polity":
      return RE_UUID.test(codigo) ? codigo.toLowerCase() : null;
  }
}

const ESQUEMAS: readonly EsquemaHist[] = [
  "iso_3166_1_alpha3",
  "id",
  "wikidata",
  "ohm_relation",
  "hist_polity",
];

/**
 * Qué entidad nombra un código del mapa histórico, o `null` si no nombra ninguna
 * (`none exists`, `entidad:id:x`, vacío…). No consulta la BD: dice CÓMO buscarla.
 */
export function clasificarCodigoHist(s: string | null | undefined): CodigoHist | null {
  const t = (s ?? "").trim();
  if (!t) return null;

  // La clave de una entidad (`id:N`): la forma canónica.
  const id = leerClave(t);
  if (id && "id" in id) return id.id > 0 ? { esquema: "id", codigo: String(id.id), legado: false } : null;
  if (t.startsWith("entidad:")) {
    const u = parsearUrn(t);
    if (!u || u.tipo !== "entidad") return null;
    const esquema = ESQUEMAS.find((e) => e === u.esquema);
    if (!esquema) return null;
    const codigo = codigoDeEsquema(esquema, u.codigo);
    // `entidad:id:N` era la forma canónica hasta C3 (legado: se reescribe a `id:N`); las demás
    // (`entidad:wikidata:Q1`…), la identidad escrita como urn, que el mapa no emite.
    return codigo ? { esquema, codigo, legado: esquema === "id" } : null;
  }
  if (t.startsWith("hist_polity:")) {
    const codigo = codigoDeEsquema("hist_polity", t.slice("hist_polity:".length));
    return codigo ? { esquema: "hist_polity", codigo, legado: false } : null;
  }
  const qid = RE_QID_LEGADO.exec(t);
  if (qid) return { esquema: "wikidata", codigo: qid[1].toUpperCase(), legado: true };
  const ohm = RE_OHM_LEGADO.exec(t);
  if (ohm) return { esquema: "ohm_relation", codigo: ohm[1], legado: true };
  // El ISO-3 era el código del mapa hasta C3: legado.
  if (RE_ALPHA3.test(t)) return { esquema: "iso_3166_1_alpha3", codigo: t.toUpperCase(), legado: true };
  return null;
}

/** El código con el que el mapa nombra la entidad: la clave de su entidad, si no su polity. */
export function codigoHistCanonico(entidadId: number | null, polityUuid: string): string {
  if (entidadId !== null && entidadId > 0) return claveDeEntidad(entidadId);
  return `hist_polity:${polityUuid}`;
}

/** ¿Es una grafía vieja que hay que traducir (`Q…`, `ohm:…`)? */
export function esCodigoHistLegado(s: string | null | undefined): boolean {
  return clasificarCodigoHist(s)?.legado === true;
}
