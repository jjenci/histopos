// ─────────────────────────────────────────────────────────────────────────────
// Lógica pura de la gestión de territorios (/admin/territorios): vigencias como
// rangos de fechas, nombre y orden de las fuentes (desde el catálogo de cartografías
// de la BD), detección de descendientes y validación de GeoJSON subido. Las reglas
// que cambian datos viven en SQL (`geo.gestion_*`, migración 132); aquí solo lo que
// la interfaz necesita para presentar y para no mandar al servidor lo que va a
// rechazar.
// ─────────────────────────────────────────────────────────────────────────────

import { esClaveI18n, t, type Locale } from "@/lib/i18n";
import { etiquetaCatalogo } from "@/lib/i18n/catalogo";
import { formatearNumero } from "@/lib/i18n/formato";

/** Rango de fechas de Postgres en forma de interfaz. `hasta` es EXCLUSIVO. */
export interface Vigencia {
  desde: string | null;
  hasta: string | null;
}

const FECHA = /^\d{4}-\d{2}-\d{2}$/;

/**
 * Texto de `daterange` (`[2020-01-01,2025-01-01)`, `(,)`, `[2020-01-01,)`) a
 * `{desde, hasta}`. Postgres canoniza los `daterange` a `[)`; si llegara un límite
 * inferior exclusivo o superior inclusivo se ajusta un día para conservar el mismo
 * conjunto de días. `empty` → null.
 */
export function parseVigencia(texto: string | null | undefined): Vigencia | null {
  if (texto == null) return null;
  const t = texto.trim();
  if (t === "empty") return null;
  const m = /^([[(])\s*"?([^,"]*)"?\s*,\s*"?([^\])"]*)"?\s*([\])])$/.exec(t);
  if (!m) return null;
  const [, abre, li, ls, cierra] = m;
  let desde = li === "" || li === "-infinity" ? null : li;
  let hasta = ls === "" || ls === "infinity" ? null : ls;
  if (desde && !FECHA.test(desde)) return null;
  if (hasta && !FECHA.test(hasta)) return null;
  if (desde && abre === "(") desde = sumarDias(desde, 1);
  if (hasta && cierra === "]") hasta = sumarDias(hasta, 1);
  return { desde, hasta };
}

/** `{desde, hasta}` a texto de `daterange` canónico `[)`. */
export function formatVigencia(v: Vigencia): string {
  return `[${v.desde ?? ""},${v.hasta ?? ""})`;
}

/** Lectura humana: «siempre», «desde 2020-01-01», «hasta 2024-12-31», «2020-01-01 → 2024-12-31». */
export function textoVigencia(v: Vigencia | null, locale: Locale = "es"): string {
  if (!v) return t("nucleo.territorios.vacia", undefined, locale);
  const ultimo = v.hasta ? sumarDias(v.hasta, -1) : null;
  if (!v.desde && !ultimo) return t("nucleo.territorios.siempre", undefined, locale);
  if (!v.desde) return t("nucleo.comun.hasta", { anio: ultimo as string }, locale);
  if (!ultimo) return t("nucleo.comun.desde", { anio: v.desde }, locale);
  return `${v.desde} → ${ultimo}`;
}

export function vigenteEn(v: Vigencia | null, fecha: string): boolean {
  if (!v) return false;
  return (v.desde == null || v.desde <= fecha) && (v.hasta == null || fecha < v.hasta);
}

/** Valida una vigencia antes de mandarla: el fin tiene que ir después del inicio. */
export function vigenciaValida(v: Vigencia): boolean {
  if (v.desde && !FECHA.test(v.desde)) return false;
  if (v.hasta && !FECHA.test(v.hasta)) return false;
  return !(v.desde && v.hasta && v.hasta <= v.desde);
}

export function sumarDias(fecha: string, dias: number): string {
  const d = new Date(`${fecha}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + dias);
  return d.toISOString().slice(0, 10);
}

export function hoy(): string {
  return new Date().toISOString().slice(0, 10);
}

// ── Cartografías ────────────────────────────────────────────────────────────

/**
 * Una cartografía del catálogo (`geo.cartografia`, migración 167 de la ingesta) con las fuentes
 * de jerarquía y contornos que la componen (`geo.cartografia_fuente`), de la menos profunda a la
 * más. El nombre llega en español, como en la BD; el de otro idioma sale de `meta.traduccion`
 * (ámbito `cartografia`, clave = `id`, campo `nombre`) al pintarlo.
 */
export interface Cartografia {
  id: string;
  nombre: string;
  proveedor: string;
  licencia: string | null;
  orden: number;
  conFecha: boolean;
  /** La cartografía en la que se apoya fuera de su cobertura (`reserva_id`). */
  reservaId: string | null;
  fuentes: string[];
}

/**
 * La cartografía a la que da nombre una fuente: la que tiene su mismo id (`geoboundaries_cgaz`,
 * `un_m49`, `openhistoricalmap`) o la que la declara como su primera fuente (`ign_es` con
 * `ign_cnig_lineas_limite`). Las demás fuentes de una cartografía (gbOpen bajo CGAZ, las
 * secciones del INE bajo el IGN) conservan su nombre propio.
 */
export function cartografiaDeFuente(f: string, catalogo: readonly Cartografia[]): Cartografia | null {
  return catalogo.find((c) => c.id === f) ?? catalogo.find((c) => c.fuentes[0] === f) ?? null;
}

/**
 * El nombre de una fuente: el de su cartografía si da nombre a una; si no, el del diccionario
 * (`nucleo.territorios.fuente.<id>`: las secundarias de una cartografía y las fuentes de jerarquía
 * sin cartografía, como mesas, nomenclátor, asentamientos u OHM en puntos) o su id. No hay en la
 * BD un catálogo de fuentes con nombre corto y traducido: los de `raw.raw_sources` son
 * descripciones del conjunto de datos («Nomenclator geografico») y no se traducen.
 */
export function nombreFuente(f: string, catalogo: readonly Cartografia[], locale: Locale = "es"): string {
  const c = cartografiaDeFuente(f, catalogo);
  if (c) return etiquetaCatalogo("cartografia", c.id, "nombre", c.nombre, locale);
  const clave = `nucleo.territorios.fuente.${f}`;
  return esClaveI18n(clave) ? t(clave, undefined, locale) : f;
}

/**
 * Orden en que se ofrecen las fuentes: las que dan nombre a una cartografía, por el `orden` del
 * catálogo (la de defecto de España primero: es la que pinta su mapa); el resto, alfabético.
 */
export function ordenarFuentes(fuentes: Iterable<string>, catalogo: readonly Cartografia[]): string[] {
  const rango = (f: string) => cartografiaDeFuente(f, catalogo)?.orden ?? Number.MAX_SAFE_INTEGER;
  return [...new Set(fuentes)].sort((a, b) => rango(a) - rango(b) || a.localeCompare(b));
}

/**
 * La fuente con la que abrir una entidad: la pedida si la entidad está en ella; si no, la primera
 * por el orden del catálogo. Sin el catálogo todavía (`undefined`) no se elige ninguna: una
 * elegida a ciegas cambiaría al llegar y pediría el mapa dos veces.
 */
export function fuenteEfectiva(
  pedida: string | null,
  deLaEntidad: Iterable<string>,
  catalogo: readonly Cartografia[] | undefined,
): string | null {
  const propias = [...new Set(deLaEntidad)];
  if (pedida && propias.includes(pedida)) return pedida;
  if (propias.length === 0) return pedida;
  if (!catalogo) return null;
  return ordenarFuentes(propias, catalogo)[0];
}

// ── Jerarquía ───────────────────────────────────────────────────────────────

export interface Arista {
  padre: number;
  hijo: number;
}

/**
 * ¿Es `candidato` el propio `ancestro` o uno de sus descendientes? Es lo que hace
 * inválido un destino al mover `ancestro` (crearía un ciclo). Tolera ciclos en los
 * datos: cada nodo se visita una vez.
 */
export function esDescendiente(aristas: readonly Arista[], ancestro: number, candidato: number): boolean {
  if (ancestro === candidato) return true;
  const hijos = new Map<number, number[]>();
  for (const a of aristas) {
    const l = hijos.get(a.padre);
    if (l) l.push(a.hijo);
    else hijos.set(a.padre, [a.hijo]);
  }
  const vistos = new Set<number>([ancestro]);
  const pila = [ancestro];
  while (pila.length) {
    const n = pila.pop()!;
    for (const h of hijos.get(n) ?? []) {
      if (h === candidato) return true;
      if (!vistos.has(h)) {
        vistos.add(h);
        pila.push(h);
      }
    }
  }
  return false;
}

// ── GeoJSON subido ──────────────────────────────────────────────────────────

type Posicion = number[];
type Anillo = Posicion[];
type Poligono = Anillo[];

export interface GeoJSONMultiPoligono {
  type: "MultiPolygon";
  coordinates: Poligono[];
}

export type ResultadoGeoJSON =
  | { ok: true; geometria: GeoJSONMultiPoligono; poligonos: number; vertices: number }
  | { ok: false; error: string };

/** Tope de vértices de una subida: más que esto es un fichero sin simplificar. */
export const MAX_VERTICES = 1_500_000;
/** Tope de tamaño del fichero (la petición pasa por el proxy, que lo lee entero). */
export const MAX_BYTES = 9 * 1024 * 1024;

/**
 * Acepta Polygon, MultiPolygon, Feature o FeatureCollection de polígonos y devuelve
 * un único MultiPolygon. Comprueba lo que el servidor no puede arreglar: tipos,
 * anillos cerrados de al menos 4 posiciones, coordenadas en grados (lon/lat). La
 * validez topológica (autointersecciones) la repara `ST_MakeValid` en el servidor.
 */
export function validarGeoJSON(entrada: unknown, locale: Locale = "es"): ResultadoGeoJSON {
  const poligonos: Poligono[] = [];
  const err = recoger(entrada, poligonos, locale);
  if (err) return { ok: false, error: err };
  if (poligonos.length === 0) return { ok: false, error: t("nucleo.territorios.geojson.sinPoligonos", undefined, locale) };
  let vertices = 0;
  for (const p of poligonos) {
    if (!Array.isArray(p) || p.length === 0) return { ok: false, error: t("nucleo.territorios.geojson.poligonoSinAnillos", undefined, locale) };
    for (const anillo of p) {
      if (!Array.isArray(anillo) || anillo.length < 4) {
        return { ok: false, error: t("nucleo.territorios.geojson.anilloCorto", undefined, locale) };
      }
      for (const pos of anillo) {
        if (!Array.isArray(pos) || pos.length < 2 || !Number.isFinite(pos[0]) || !Number.isFinite(pos[1])) {
          return { ok: false, error: t("nucleo.territorios.geojson.coordenadaInvalida", undefined, locale) };
        }
        if (Math.abs(pos[0]) > 180 || Math.abs(pos[1]) > 90) {
          return { ok: false, error: t("nucleo.territorios.geojson.noGrados", undefined, locale) };
        }
      }
      const a = anillo[0];
      const z = anillo[anillo.length - 1];
      if (a[0] !== z[0] || a[1] !== z[1]) return { ok: false, error: t("nucleo.territorios.geojson.anilloAbierto", undefined, locale) };
      vertices += anillo.length;
    }
  }
  if (vertices > MAX_VERTICES) {
    return {
      ok: false,
      error: t("nucleo.territorios.geojson.demasiadosVertices", { vertices: formatearNumero(vertices, undefined, locale) }, locale),
    };
  }
  return {
    ok: true,
    geometria: { type: "MultiPolygon", coordinates: poligonos.map((p) => p.map((r) => r.map((pos) => [pos[0], pos[1]]))) },
    poligonos: poligonos.length,
    vertices,
  };
}

function recoger(g: unknown, out: Poligono[], locale: Locale): string | null {
  if (!g || typeof g !== "object") return t("nucleo.territorios.geojson.noObjeto", undefined, locale);
  const o = g as { type?: unknown; coordinates?: unknown; geometry?: unknown; features?: unknown; geometries?: unknown };
  switch (o.type) {
    case "FeatureCollection":
      if (!Array.isArray(o.features)) return t("nucleo.territorios.geojson.coleccionSinFeatures", undefined, locale);
      for (const f of o.features) {
        const e = recoger(f, out, locale);
        if (e) return e;
      }
      return null;
    case "Feature":
      return o.geometry == null ? null : recoger(o.geometry, out, locale);
    case "GeometryCollection":
      if (!Array.isArray(o.geometries)) return t("nucleo.territorios.geojson.coleccionSinGeometrias", undefined, locale);
      for (const sub of o.geometries) {
        const e = recoger(sub, out, locale);
        if (e) return e;
      }
      return null;
    case "Polygon":
      if (!Array.isArray(o.coordinates)) return t("nucleo.territorios.geojson.poligonoSinCoordenadas", undefined, locale);
      out.push(o.coordinates as Poligono);
      return null;
    case "MultiPolygon":
      if (!Array.isArray(o.coordinates)) return t("nucleo.territorios.geojson.multiSinCoordenadas", undefined, locale);
      out.push(...(o.coordinates as Poligono[]));
      return null;
    default:
      return t("nucleo.territorios.geojson.tipoNoAdmitido", { tipo: String(o.type) }, locale);
  }
}

// ── Resultado de una operación ──────────────────────────────────────────────

export interface AvisoGestion {
  codigo: string;
  mensaje: string;
}

/** Lo que devuelve cualquier `geo.gestion_*` (y la ruta que la llama). */
export interface ResultadoGestion {
  id: number | null;
  avisos: AvisoGestion[];
  espejo: string[];
  refrescar_subregiones?: boolean;
  frontera_id?: number;
  transferido_km2?: number;
  /** true si fue una previsualización (la transacción se deshizo). */
  simulado?: boolean;
}

/** Avisos sin repetir (una operación en cascada repite el mismo aviso por cada hijo). */
export function avisosUnicos(avisos: readonly AvisoGestion[]): AvisoGestion[] {
  const vistos = new Set<string>();
  return avisos.filter((a) => {
    const k = `${a.codigo}\u0000${a.mensaje}`;
    if (vistos.has(k)) return false;
    vistos.add(k);
    return true;
  });
}

// ── Fronteras de OpenHistoricalMap: solo lectura ────────────────────────────

/** `origen_modelo` de las filas de geo.entidad_frontera que espejan una linde de OHM. */
export const ORIGEN_OHM = "hist.territory_shape";

/** Procedimiento para corregir una linde de OHM sin que el sync la pise (repo de la ingesta, rama main). */
export const URL_PROCEDIMIENTO_EDITORIAL =
  "https://github.com/jjenci/histopos-ingest/blob/main/docs/ingesta-ohm.md#lindes-editoriales-corregir-sin-que-el-sync-lo-pise";

export function textoSoloLectura(locale: Locale = "es"): string {
  return t("nucleo.territorios.soloLectura", undefined, locale);
}

export function textoComoCorregir(locale: Locale = "es"): string {
  return t("nucleo.territorios.comoCorregir", undefined, locale);
}

export function avisoFuenteSoloLectura(locale: Locale = "es"): string {
  return t("nucleo.territorios.avisoFuente", undefined, locale);
}

export function mensajeSoloLectura(locale: Locale = "es"): string {
  return t("nucleo.territorios.mensajeSoloLectura", { url: URL_PROCEDIMIENTO_EDITORIAL }, locale);
}

/** @deprecated usa mensajeSoloLectura(locale) */
export const MENSAJE_SOLO_LECTURA = mensajeSoloLectura("es");

/** ¿La fila es el espejo de una linde de OHM (hist.territory_shape)? */
export function esFronteraOhm(origenModelo: string | null | undefined): boolean {
  return origenModelo === ORIGEN_OHM;
}

/** Fuentes en las que la entidad tiene contornos espejados de OHM: no admiten escrituras. */
export function fuentesSoloLectura(fronteras: readonly { fuente_id: string; origen_modelo: string | null }[]): Set<string> {
  const s = new Set<string>();
  for (const f of fronteras) if (esFronteraOhm(f.origen_modelo)) s.add(f.fuente_id);
  return s;
}

const URL_EN_TEXTO = /https?:\/\/[^\s<>"']+/g;

/** Parte un texto en trozos de texto y de URL; la puntuación final no entra en el enlace. */
export function conEnlaces(texto: string): { texto: string; url: boolean }[] {
  const out: { texto: string; url: boolean }[] = [];
  let i = 0;
  for (const m of texto.matchAll(URL_EN_TEXTO)) {
    const ini = m.index ?? 0;
    const url = m[0].replace(/[.,;:!?)\]]+$/, "");
    if (ini > i) out.push({ texto: texto.slice(i, ini), url: false });
    out.push({ texto: url, url: true });
    i = ini + url.length;
  }
  if (i < texto.length) out.push({ texto: texto.slice(i), url: false });
  return out;
}
