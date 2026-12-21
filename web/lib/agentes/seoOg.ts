// ─────────────────────────────────────────────────────────────────────────────
// Los datos y el servicio de la imagen OpenGraph de una ficha (`/explorador/<urn>/og.png`).
//
// La imagen lleva marca, nombre, «nivel · padre», el contorno y el crédito de los límites.
// NO lleva valores de series: así la imagen no abre otra vía de licencias de datos.
//
// Tres defensas contra el abuso, porque renderizar un PNG cuesta (wasm, CPU y unos MB):
//   1. Solo se genera para entidades de la política de indexado; el resto da 404.
//   2. Un LRU de PNG en el proceso, y las peticiones simultáneas de la misma ficha comparten
//      un solo render.
//   3. Un semáforo: como mucho `MAX_RENDERS` a la vez; el resto recibe 503 con `Retry-After`.
//
// Licencia del CONTORNO: la geometría no pasa por ninguna puerta en `/api/geom`, así que aquí
// se cierra a propósito (regla estricta de la tarea 05). El contorno sale solo si la fuente
// de la frontera consta en `raw.raw_sources` con sus flags y `puedeServir` los deja pasar.
// Una fuente sin flags (todas las de `world.source`) o `redistribuible` ≠ true: la tarjeta
// sale sin contorno, con nombre y marca. Cambiar la regla es cambiar `contornoServible`.
// ─────────────────────────────────────────────────────────────────────────────

import { sql } from "@/lib/db";
import { puedeServir, type ClasificacionLicencia, type FlagsLicencia } from "@/lib/core/licencias";
import { esLocale, type Locale } from "@/lib/i18n";
import { nombrePais } from "@/lib/i18n/catalogo";
import { monetiza } from "@/lib/datos/licencia";
import type { GeometriaContorno } from "@/lib/seo/contorno";
import { creditoDeSerie } from "@/lib/seo/credito";
import { esIndexable, esquemasIndexables, urnCanonicoPorPolitica } from "@/lib/seo/indexable";
import { elegirNivel } from "@/lib/seo/nivel";
import { LOCALE_DEFECTO } from "@/lib/seo/sitio";
import { t } from "@/lib/seo/textos";
import { etiquetaNivel } from "./etiquetas";
import { padreDe } from "./facetas";
import { sqlEtiquetaCurada } from "./nivelCurado";
import { AgenteNoEncontradoError, TIPO_ENTIDAD, TipoDesconocidoError, resolverUrn } from "./registro";
import { parsearUrn } from "./urn";

export const MAX_RENDERS = 2;
export const MAX_MEMO = 300;
export const TTL_MEMO_MS = 6 * 60 * 60 * 1000;
/** Cabeceras de una imagen servida: el CDN la guarda un día y sirve una vieja hasta una semana. */
export const CACHE_IMAGEN = "public, max-age=3600, s-maxage=86400, stale-while-revalidate=604800";

export interface DatosOg {
  urnCanonico: string;
  nombre: string;
  nivel: string | null;
  padre: string | null;
  /** Contorno ya simplificado, solo si la licencia de la frontera lo deja pasar. */
  contorno: GeometriaContorno | null;
  /** Crédito de la fuente del contorno; `null` si no hay contorno. */
  credito: string | null;
}

// ── Licencia del contorno ───────────────────────────────────────────────────

/**
 * ¿Se dibuja el contorno de una frontera de esta fuente? Regla estricta: hace falta que los
 * flags consten (`null` cierra, como en todo el núcleo) y que dejen servir. Es el único sitio
 * que decide esto; ver la cabecera del módulo.
 */
export function contornoServible(flags: FlagsLicencia | null, servir: boolean = monetiza()): boolean {
  return flags !== null && puedeServir(flags, servir);
}

interface FronteraCandidata {
  id: number;
  fuente_id: string;
  fuente_nombre: string | null;
  proveedor: string | null;
  url_oficial: string | null;
  licencia: string | null;
  atribucion_requerida: boolean | null;
  redistribuible: boolean | null;
  derivable: boolean | null;
  comercial: boolean | null;
  copyleft: boolean | null;
  licencia_clasificacion: string | null;
}

function flagsDe(c: FronteraCandidata): FlagsLicencia | null {
  // Sin fila en `raw_sources` (fuente de `world.source`): nada consta.
  if (c.licencia === null) return null;
  return {
    redistribuible: c.redistribuible,
    derivable: c.derivable,
    comercial: c.comercial,
    copyleft: c.copyleft,
    clasificacion: (c.licencia_clasificacion as ClasificacionLicencia | null) ?? null,
  };
}

/**
 * El contorno de una entidad y el crédito de su fuente, o `null` si ninguna de sus fronteras
 * se puede dibujar. Elige la frontera vigente hoy (si no, la de vigencia más reciente) entre
 * las de fuentes que la licencia deja pasar. Dos consultas: los candidatos, sin geometría, y
 * la geometría de la elegida, simplificada en la BD.
 */
export async function contornoParaOg(
  id: number,
  servir: boolean = monetiza(),
): Promise<{ geometry: GeometriaContorno; credito: string } | null> {
  const candidatas = await sql<FronteraCandidata[]>`
    SELECT fr.id, fr.fuente_id, rs.name AS fuente_nombre, rs.provider AS proveedor, rs.official_url AS url_oficial,
           rs.license AS licencia, rs.attribution_required AS atribucion_requerida,
           rs.redistribuible, rs.derivable, rs.comercial, rs.copyleft, rs.licencia_clasificacion
      FROM geo.entidad_frontera fr
      LEFT JOIN raw.raw_sources rs ON rs.source_id = fr.fuente_id
     WHERE fr.entidad_id = ${id} AND GeometryType(fr.geom) = 'MULTIPOLYGON'
     ORDER BY (fr.vigencia @> current_date) DESC,
              COALESCE(upper(fr.vigencia), 'infinity'::date) DESC, fr.id
     LIMIT 20
  `;
  const elegida = candidatas.find((c) => contornoServible(flagsDe(c), servir));
  if (!elegida) return null;

  // Tolerancia: 1/400 de la diagonal (un trazo fino basta para 500 px), con un mínimo para
  // que un municipio no se quede sin vértices. Sobre `geom_simple` si existe: simplificar la
  // geometría completa de un país cuesta segundos.
  const [g] = await sql<{ geometry: GeometriaContorno | null }[]>`
    SELECT ST_AsGeoJSON(
             ST_SimplifyPreserveTopology(
               COALESCE(fr.geom_simple, fr.geom),
               GREATEST(0.0002, sqrt(power(ST_XMax(COALESCE(fr.geom_simple, fr.geom)) - ST_XMin(COALESCE(fr.geom_simple, fr.geom)), 2)
                                   + power(ST_YMax(COALESCE(fr.geom_simple, fr.geom)) - ST_YMin(COALESCE(fr.geom_simple, fr.geom)), 2)) / 400)),
             3)::json AS geometry
      FROM geo.entidad_frontera fr
     WHERE fr.id = ${elegida.id} AND fr.entidad_id = ${id}
  `;
  if (!g?.geometry) return null;

  const credito = creditoDeSerie({
    source_id: elegida.fuente_id,
    fuente_nombre: elegida.fuente_nombre ?? elegida.fuente_id,
    licencia: elegida.licencia ?? "",
    // Como `fuenteDeRawSource`: `raw_sources` no guarda un texto de atribución propio.
    atribucion: [elegida.proveedor, elegida.fuente_nombre].filter(Boolean).join(" · ") || null,
    atribucion_requerida: elegida.atribucion_requerida ?? true,
    redistribuible: elegida.redistribuible,
    derivable: elegida.derivable,
    comercial: elegida.comercial,
    copyleft: elegida.copyleft,
    licencia_clasificacion: elegida.licencia_clasificacion,
  });
  return { geometry: g.geometry, credito: credito.credito ?? credito.fuente };
}

// ── Carga de los datos de la imagen ─────────────────────────────────────────

/**
 * Lo que la imagen necesita de una entidad, con consultas pequeñas (no las ~18 de la ficha),
 * o `null` si no hay imagen: urn inválido, otro tipo de agente, entidad inexistente o fuera
 * de la política de indexado. En otro idioma hace falta el catálogo registrado (`asegurarCatalogo`).
 */
export async function cargarDatosOg(urnTexto: string, locale: string = LOCALE_DEFECTO): Promise<DatosOg | null> {
  const idioma: Locale = esLocale(locale) ? locale : "es";
  const u = parsearUrn(urnTexto);
  if (!u || u.tipo !== TIPO_ENTIDAD) return null;
  let id: number;
  try {
    id = (await resolverUrn(urnTexto)).pk as number;
  } catch (e) {
    if (e instanceof AgenteNoEncontradoError || e instanceof TipoDesconocidoError) return null;
    throw e;
  }
  const [bases, codigos, niveles] = await Promise.all([
    sql<{ nombre: string; tiene_serie: boolean; tiene_frontera: boolean }[]>`
      SELECT e.nombre,
             EXISTS (SELECT 1 FROM indicadores.catalogo_entidad_serie s WHERE s.entidad_id = e.id) AS tiene_serie,
             EXISTS (SELECT 1 FROM geo.entidad_frontera f WHERE f.entidad_id = e.id) AS tiene_frontera
        FROM geo.entidad e WHERE e.id = ${id}
    `,
    sql<{ esquema: string; codigo: string }[]>`
      SELECT esquema, codigo FROM geo.entidad_codigo WHERE entidad_id = ${id}
    `,
    // Con la etiqueta curada: la que copió la ingesta de una fuente no nombra el nivel (NIV-73).
    sql<{ fuente_id: string; label_sing: string | null }[]>`
      SELECT n.fuente_id, ${sqlEtiquetaCurada()} AS label_sing FROM geo.etiqueta_nivel(${id}, NULL) n ORDER BY n.fuente_id
    `,
  ]);
  const base = bases[0];
  if (!base) return null;
  const lista = [...codigos].map((c) => ({ esquema: String(c.esquema), codigo: String(c.codigo) }));
  const urnCanonico = urnCanonicoPorPolitica(lista);
  if (!urnCanonico || !esIndexable(lista, { tieneSerie: base.tiene_serie, tieneFrontera: base.tiene_frontera })) return null;

  const padre = await padreDe(id, null, esquemasIndexables()).catch(() => null);
  const contorno = await contornoParaOg(id).catch((e) => {
    // Un fallo del contorno no tumba la tarjeta: sale sin él.
    console.error("[og] no se pudo obtener el contorno", e);
    return null;
  });
  const nivel = elegirNivel(
    [...niveles].map((n) => ({ fuente_id: String(n.fuente_id), label: n.label_sing })),
    padre?.fuente_id ?? null,
    idioma,
  );
  const iso3 = lista.find((c) => c.esquema === ESQUEMA_PAIS)?.codigo;
  return {
    urnCanonico,
    nombre: iso3 ? nombrePais(iso3, base.nombre, idioma) : base.nombre,
    nivel: etiquetaNivel(nivel, null, idioma),
    padre: padre ? await nombrePadre(padre, idioma) : null,
    contorno: contorno?.geometry ?? null,
    credito: contorno?.credito ?? null,
  };
}

const ESQUEMA_PAIS = "iso_3166_1_alpha3";

/** El nombre del padre: solo un país tiene otro, y en español no hace falta preguntar si lo es. */
async function nombrePadre(padre: { padre_id: number; nombre: string }, locale: Locale): Promise<string> {
  if (locale === "es") return padre.nombre;
  const [c] = await sql<{ codigo: string }[]>`
    SELECT codigo FROM geo.entidad_codigo WHERE entidad_id = ${padre.padre_id} AND esquema = ${ESQUEMA_PAIS} LIMIT 1
  `;
  return c ? nombrePais(c.codigo, padre.nombre, locale) : padre.nombre;
}

// ── Memo y semáforo ─────────────────────────────────────────────────────────

/** Un LRU mínimo con caducidad; el orden de inserción de `Map` es el de uso. */
export class MemoLru<T> {
  private readonly m = new Map<string, { en: number; valor: T }>();
  constructor(
    private readonly max: number,
    private readonly ttlMs: number,
  ) {}
  get(clave: string, ahora: number = Date.now()): T | undefined {
    const e = this.m.get(clave);
    if (!e) return undefined;
    if (ahora - e.en > this.ttlMs) {
      this.m.delete(clave);
      return undefined;
    }
    this.m.delete(clave);
    this.m.set(clave, e);
    return e.valor;
  }
  set(clave: string, valor: T, ahora: number = Date.now()): void {
    this.m.delete(clave);
    this.m.set(clave, { en: ahora, valor });
    while (this.m.size > this.max) this.m.delete(this.m.keys().next().value as string);
  }
  get size(): number {
    return this.m.size;
  }
  clear(): void {
    this.m.clear();
  }
}

/** Plazas sin cola: quien no cabe se rechaza al momento (503), no espera. */
export class Semaforo {
  private usadas = 0;
  constructor(private readonly plazas: number) {}
  intentar(): boolean {
    if (this.usadas >= this.plazas) return false;
    this.usadas++;
    return true;
  }
  liberar(): void {
    this.usadas = Math.max(0, this.usadas - 1);
  }
  get ocupadas(): number {
    return this.usadas;
  }
}

/** El PNG y si lleva contorno (para diagnosticar la cobertura de licencias desde fuera). */
interface ImagenGuardada {
  png: Uint8Array;
  contorno: boolean;
}

declare global {
  var _seoOgMemo: MemoLru<ImagenGuardada> | undefined;
  var _seoOgSemaforo: Semaforo | undefined;
  var _seoOgEnVuelo: Map<string, Promise<ImagenGuardada | null>> | undefined;
}

function memo(): MemoLru<ImagenGuardada> {
  return (globalThis._seoOgMemo ??= new MemoLru<ImagenGuardada>(MAX_MEMO, TTL_MEMO_MS));
}
function semaforo(): Semaforo {
  return (globalThis._seoOgSemaforo ??= new Semaforo(MAX_RENDERS));
}
function enVuelo(): Map<string, Promise<ImagenGuardada | null>> {
  return (globalThis._seoOgEnVuelo ??= new Map());
}

/** Solo para los tests: deja los singletons del proceso como nuevos. */
export function reiniciarEstadoOg(): void {
  globalThis._seoOgMemo = undefined;
  globalThis._seoOgSemaforo = undefined;
  globalThis._seoOgEnVuelo = undefined;
}

export type ResultadoOg =
  | { tipo: "ok"; png: Uint8Array; memo: boolean; contorno: boolean }
  | { tipo: "no_encontrada" }
  | { tipo: "ocupado" };

export interface DepsOg {
  cargar?: (urn: string, locale: string) => Promise<DatosOg | null>;
  renderizar: (d: DatosOg, locale: string) => Promise<Uint8Array>;
  locale?: string;
}

/**
 * La imagen de una ficha: del memo si está; si no, un render (compartido con quien pida lo
 * mismo a la vez) dentro del semáforo. La clave del memo es el urn tal cual llega; como el
 * render ocurre una vez por forma de urn (hay un puñado), no hace falta canonizarla antes.
 */
export async function imagenOg(urn: string, deps: DepsOg): Promise<ResultadoOg> {
  const cargar = deps.cargar ?? cargarDatosOg;
  const locale = deps.locale ?? LOCALE_DEFECTO;
  const clave = `${locale}|${urn}`;
  const guardada = memo().get(clave);
  if (guardada) return { tipo: "ok", ...guardada, memo: true };

  const previa = enVuelo().get(clave);
  if (previa) {
    const img = await previa;
    return img ? { tipo: "ok", ...img, memo: false } : { tipo: "no_encontrada" };
  }
  const sem = semaforo();
  if (!sem.intentar()) return { tipo: "ocupado" };
  const trabajo = (async () => {
    await null; // que `enVuelo().set` ocurra antes que el `finally`, aunque `cargar` falle al instante
    try {
      const datos = await cargar(urn, locale);
      if (!datos) return null;
      const img = { png: await deps.renderizar(datos, locale), contorno: datos.contorno !== null };
      memo().set(clave, img);
      return img;
    } finally {
      sem.liberar();
      enVuelo().delete(clave);
    }
  })();
  enVuelo().set(clave, trabajo);
  const img = await trabajo;
  return img ? { tipo: "ok", ...img, memo: false } : { tipo: "no_encontrada" };
}

/** La respuesta HTTP de la ruta: PNG cacheable, 404 corto o 503 con `Retry-After`. */
export async function servirOg(urn: string, deps: DepsOg): Promise<Response> {
  const locale = deps.locale ?? LOCALE_DEFECTO;
  let r: ResultadoOg;
  try {
    r = await imagenOg(urn, deps);
  } catch (e) {
    console.error("[og] error al generar la imagen", e);
    return new Response(t("seo.og.error.generar", {}, locale), { status: 500, headers: { "Cache-Control": "no-store" } });
  }
  switch (r.tipo) {
    case "ok":
      return new Response(r.png as BodyInit, {
        status: 200,
        headers: {
          "Content-Type": "image/png",
          "Content-Length": String(r.png.byteLength),
          "Cache-Control": CACHE_IMAGEN,
          "X-Og-Cache": r.memo ? "HIT" : "MISS",
          // Si la licencia de la frontera dejó dibujar el contorno (diagnóstico de cobertura).
          "X-Og-Contorno": r.contorno ? "si" : "no",
        },
      });
    case "no_encontrada":
      return new Response(t("seo.og.error.sin_imagen", {}, locale), {
        status: 404,
        headers: { "Cache-Control": "public, max-age=300, s-maxage=300" },
      });
    case "ocupado":
      return new Response(t("seo.og.error.ocupado", {}, locale), {
        status: 503,
        headers: { "Retry-After": "5", "Cache-Control": "no-store" },
      });
  }
}
