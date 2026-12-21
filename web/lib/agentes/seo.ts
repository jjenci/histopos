// ─────────────────────────────────────────────────────────────────────────────
// Los datos de una ficha renderizada en servidor (`/explorador/[urn]`).
//
// No inventa consultas: compone las que ya sirven las rutas de `/api/agentes` (resolver el
// urn, la ficha, las facetas `relaciones`, `hijos` y `datos`) y añade una sola nueva
// (`destacadosSujeto`). La licencia NO se decide aquí: `destacadosSujeto` solo devuelve las
// series que `lib/datos/licencia.ts` deja servir, y solo de esas se pide un valor.
//
// Un fallo de caché son unas 18 consultas en paralelo; la página es ISR de una hora.
// ─────────────────────────────────────────────────────────────────────────────

import { sql } from "@/lib/db";
import { esLocale, type Locale } from "@/lib/i18n";
import { etiquetaCatalogo, etiquetaUnidad } from "@/lib/i18n/catalogo";
import { type CreditoFuente, type SerieCitable, creditosUnicos } from "@/lib/seo/credito";
import { elegirDestacados } from "@/lib/seo/destacados";
import {
  esIndexable,
  esquemasIndexables,
  urnCanonicoPorPolitica,
} from "@/lib/seo/indexable";
import { elegirNivel } from "@/lib/seo/nivel";
import { LOCALE_DEFECTO } from "@/lib/seo/sitio";
import { etiquetaNivel, etiquetaRelacionFila, nombreDeEnlace, nombreDeFicha } from "./etiquetas";
import {
  citablesDeSeries,
  datoDeEntidad,
  destacadosSujeto,
  paginaFaceta,
  padreDe,
  relacionesNoJerarquicas,
  ultimaObservacion,
  type DestacadoSujeto,
} from "./facetas";
import { fichaAgente } from "./ficha";
import { FILTROS_VACIOS } from "./filtros";
import {
  AgenteNoEncontradoError,
  TIPO_ENTIDAD,
  TipoDesconocidoError,
  resolverUrn,
  type AgenteResuelto,
} from "./registro";
import type { FichaAgente } from "./tipos";
import { parsearUrn } from "./urn";

export const MAX_HIJOS = 60;
export const MAX_HERMANOS = 40;
export const MAX_RELACIONES = 10;
export const MAX_DESTACADOS = 4;

/**
 * INTERRUPTOR (generalización, fase 4, D5). `true`: la cifra de cada dato destacado (la ficha
 * pública, su título, su descripción y su JSON-LD) es la del mapa, la misma de la vista «Dato» de
 * la faceta `datos` (`datoDeEntidad`: `servirDatos` con «lo último» de cada indicador). `false`: la
 * de hoy, la última observación (no posterior al año cerrado) de la serie que elige
 * `destacadosSujeto`. Los indicadores que se destacan son los mismos en los dos casos. Encenderlo
 * cambia cifras, años y fuentes que se ven hoy (la lista, en el informe de D5): lo decide el dueño.
 */
export const SEO_CON_LA_CIFRA_DEL_MAPA = false;
const MAX_PADRES = 10;
/** Niveles de la cadena de ancestros: más allá, la ficha ya es una miga más que un dato. */
export const MAX_ANCESTROS = 6;

/** El último año cerrado: lo posterior son proyecciones (WPP a 2100, WEO a 2031), no «el último dato». */
export function anyoTope(ahora: Date = new Date()): number {
  return ahora.getFullYear() - 1;
}

/** Una entidad enlazable: su nombre y el urn con el que se enlaza (el canónico si se conoce). */
export interface EnlaceSeo {
  nombre: string;
  urn: string;
  /** Cómo la lee la cartografía de su fuente («Provincia», «Sección censal»…). */
  nivel: string | null;
}

export interface RelacionSeo {
  etiqueta: string;
  nombre: string;
  /** `null` si el otro extremo no es una entidad con ficha. */
  urn: string | null;
  vigencia: string | null;
}

export interface DatoSeo {
  indicador: string;
  serie: string;
  valor: number;
  unidad: string;
  /** Etiqueta del periodo del último dato («2024», «2025-M12»). */
  periodo: string;
  anyo: number;
  fuente: string;
  sourceId: string;
}

export interface FichaSeo {
  /** Cómo la bautiza la cartografía con la que cuelga de su padre («Provincia»). */
  nivel: string | null;
  /** Urn por código con el que se nombra la ficha (`entidad:iso_3166_1_alpha3:ESP`); `null` si la política no la nombra. */
  urnCanonico: string | null;
  /** El urn por el que se pidió, que es el que enlazan los textos si no hay canónico. */
  urnPedido: string;
  indexable: boolean;
  ficha: FichaAgente;
  padre: EnlaceSeo | null;
  /** De la raíz al padre (el último es `padre`); vacía si no tiene. Alimenta las migas. */
  ancestros: EnlaceSeo[];
  hijos: EnlaceSeo[];
  hijosTotal: number;
  hermanos: EnlaceSeo[];
  relaciones: RelacionSeo[];
  datos: DatoSeo[];
  fuentes: CreditoFuente[];
}

export type ResultadoFichaSeo =
  /** El urn ni siquiera tiene forma de urn. */
  | { tipo: "invalida" }
  /** La forma es buena pero no existe (404 real). */
  | { tipo: "no_encontrada" }
  /** Otro tipo de agente (fuente, indicador…): sin consultas, solo la isla, `noindex`. */
  | { tipo: "otro"; urn: string }
  | { tipo: "entidad"; ficha: FichaSeo };

function faceta(a: AgenteResuelto, tipo: string, rol?: string): string | null {
  return a.tipo.facetas.find((f) => f.tipo === tipo && (rol === undefined || f.rol === rol))?.clave ?? null;
}

type Fila = Record<string, unknown>;

function aEnlace(r: Fila, urn: string, locale: Locale): EnlaceSeo {
  // El nivel de una hija: su etiqueta curada o, sin ella, su profundidad (`facetas.hijos`, NIV-73).
  const profundidad = typeof r.nivel_profundidad === "number" ? r.nivel_profundidad : null;
  return {
    nombre: nombreDeEnlace(String(r.nombre ?? r.otro_nombre ?? urn), urn, locale),
    urn,
    nivel: etiquetaNivel((r.nivel as string | null) ?? null, profundidad, locale),
  };
}

/** Un urn por código (el canónico por política, o el primario) para cada id; `entidad:id:N` si no tiene ninguno. */
export async function urnsPorCodigo(ids: readonly number[]): Promise<Map<number, string>> {
  const out = new Map<number, string>();
  const unicos = [...new Set(ids)].filter((n) => Number.isInteger(n));
  if (unicos.length === 0) return out;
  const esquemas = esquemasIndexables();
  const rows = await sql<{ entidad_id: number; esquema: string; codigo: string }[]>`
    SELECT DISTINCT ON (k.entidad_id) k.entidad_id, k.esquema, k.codigo
      FROM geo.entidad_codigo k
     WHERE k.entidad_id = ANY(${unicos}::bigint[])
     ORDER BY k.entidad_id, array_position(${esquemas}::text[], k.esquema) NULLS LAST,
              k.primario DESC, k.esquema, k.codigo
  `;
  for (const r of rows) out.set(Number(r.entidad_id), `${TIPO_ENTIDAD}:${r.esquema}:${r.codigo}`);
  for (const id of unicos) if (!out.has(id)) out.set(id, `${TIPO_ENTIDAD}:id:${id}`);
  return out;
}

function idDeUrn(urn: unknown): number | null {
  const m = /^entidad:id:(\d+)$/.exec(String(urn ?? ""));
  return m ? Number(m[1]) : null;
}

/** Quita las repeticiones (varias fuentes cuelgan la misma entidad) y a la propia ficha. */
function sinRepetidos(filas: Fila[], propio: number, idDe: (r: Fila) => unknown): Fila[] {
  const vistos = new Set<number>([propio]);
  const out: Fila[] = [];
  for (const r of filas) {
    const id = Number(idDe(r));
    if (!Number.isInteger(id) || vistos.has(id)) continue;
    vistos.add(id);
    out.push(r);
  }
  return out;
}

/**
 * Lo que devuelve es para pintar, en `locale`: los textos del catálogo van ya traducidos y los
 * países con su nombre en ese idioma, así que título, descripción, JSON-LD y HTML dicen lo mismo.
 * Hace falta el catálogo registrado antes de llamar (`asegurarCatalogo`); sin él sale en español.
 */
export async function cargarFichaSeo(
  urnTexto: string,
  locale: string = LOCALE_DEFECTO,
  opciones: { cifraDelMapa?: boolean } = {},
): Promise<ResultadoFichaSeo> {
  const idioma: Locale = esLocale(locale) ? locale : "es";
  const u = parsearUrn(urnTexto);
  if (!u) return { tipo: "invalida" };
  if (u.tipo !== TIPO_ENTIDAD) return { tipo: "otro", urn: urnTexto };

  let a: AgenteResuelto;
  try {
    a = await resolverUrn(urnTexto);
  } catch (e) {
    if (e instanceof AgenteNoEncontradoError || e instanceof TipoDesconocidoError) return { tipo: "no_encontrada" };
    throw e;
  }
  const id = a.pk as number;
  const tope = anyoTope();
  const clRel = faceta(a, "relaciones");
  const clHijos = faceta(a, "hijos");
  const clDatos = faceta(a, "datos", "sujeto");
  const clGeom = faceta(a, "geometrias");

  const [ficha, padreRows, hijosRows, relRows, destacadosBd] = await Promise.all([
    fichaAgente(a, FILTROS_VACIOS),
    clRel
      ? paginaFaceta(a, clRel, { ...FILTROS_VACIOS, relacion: "contiene" }, { limite: 30 }).then((p) => p.filas)
      : Promise.resolve([] as Fila[]),
    clHijos ? paginaFaceta(a, clHijos, FILTROS_VACIOS, { limite: 100 }).then((p) => p.filas) : Promise.resolve([] as Fila[]),
    clRel ? relacionesNoJerarquicas(id, 3 * MAX_RELACIONES) : Promise.resolve([] as Fila[]),
    clDatos ? destacadosSujeto(id, tope) : Promise.resolve([] as DestacadoSujeto[]),
  ]);

  // El padre: de los padres directos (cada cartografía cuelga el suyo), el que tiene ficha
  // indexable —un código de la política— y, si no, el primero.
  const candidatos = sinRepetidos(
    padreRows.filter((r) => r.direccion === "entrante" && idDeUrn(r.otro_urn) !== null),
    id,
    (r) => r.otro_id,
  ).slice(0, MAX_PADRES);
  const urnsPadres = await urnsPorCodigo(candidatos.map((r) => Number(r.otro_id)));
  const esquemas = esquemasIndexables();
  const enPolitica = (n: number) => esquemas.includes((urnsPadres.get(n) ?? "").split(":")[1]);
  const padreFila = candidatos.find((r) => enPolitica(Number(r.otro_id))) ?? candidatos[0] ?? null;
  const padreId = padreFila ? Number(padreFila.otro_id) : null;

  // La segunda tanda depende de la primera: los hermanos son los hijos del padre y los
  // valores se piden de los destacados, que ya son solo series servibles.
  const elegidos = elegirDestacados(destacadosBd, MAX_DESTACADOS);
  const cifraDelMapa = opciones.cifraDelMapa ?? SEO_CON_LA_CIFRA_DEL_MAPA;
  const [hermanosRows, conCifra] = await Promise.all([
    padreId !== null && clHijos
      ? paginaFaceta({ ...a, pk: padreId, urnCanonico: `${TIPO_ENTIDAD}:id:${padreId}` }, clHijos, FILTROS_VACIOS, {
          limite: 100,
        }).then((p) => p.filas)
      : Promise.resolve([] as Fila[]),
    cifraDelMapa ? cifrasDelMapa(id, elegidos) : cifrasDeHoy(id, elegidos, tope),
  ]);

  const hijosUnicos = sinRepetidos(hijosRows, id, (r) => r.id);
  const hermanosUnicos = sinRepetidos(hermanosRows, id, (r) => r.id).slice(0, MAX_HERMANOS);
  const relUnicas = relRows
    .filter((r) => r.otro_nombre != null)
    .slice(0, MAX_RELACIONES);

  // Todos los enlaces con el urn por código: el `entidad:id:N` no es estable entre entornos.
  const urns = await urnsPorCodigo([
    ...hijosUnicos.map((r) => Number(r.id)),
    ...hermanosUnicos.map((r) => Number(r.id)),
    ...relUnicas.map((r) => Number(r.otro_id)).filter((n) => Number.isInteger(n)),
  ]);
  const urnDe = (n: number) => urns.get(n) ?? urnsPadres.get(n) ?? `${TIPO_ENTIDAD}:id:${n}`;
  // Primero los hijos que tienen ficha indexable (provincias, municipios…), luego el resto
  // (secciones, divisiones del mundo), y se corta en MAX_HIJOS conservando el orden.
  const indexableEs = (r: Fila) => (esquemas.includes(urnDe(Number(r.id)).split(":")[1]) ? 0 : 1);
  const hijosOrdenados = hijosUnicos
    .map((r, i) => ({ r, i, k: indexableEs(r) }))
    .sort((a, b) => a.k - b.k || a.i - b.i)
    .map((x) => x.r)
    .slice(0, MAX_HIJOS);

  const ancestros = await cadenaAncestros(padreFila, padreId, urnDe, idioma);

  const datosOk = conCifra.map((c) => c.dato);
  const citables: SerieCitable[] = conCifra.map((c) => c.citable);
  const urnCanonico = urnCanonicoPorPolitica(ficha.codigos);
  const nivel = elegirNivel(ficha.niveles, (padreFila?.fuente_id as string | undefined) ?? null, idioma);

  return {
    tipo: "entidad",
    ficha: {
      nivel: etiquetaNivel(nivel, null, idioma),
      urnCanonico,
      urnPedido: ficha.urn,
      indexable: esIndexable(ficha.codigos, {
        tieneSerie: clDatos ? (ficha.conteos[clDatos] ?? 0) > 0 : false,
        tieneFrontera: clGeom ? (ficha.conteos[clGeom] ?? 0) > 0 : false,
      }),
      ficha: { ...ficha, nombre: nombreDeFicha(ficha, idioma) },
      padre: padreFila && padreId !== null ? aEnlace(padreFila, urnDe(padreId), idioma) : null,
      ancestros,
      hijos: hijosOrdenados.map((r) => aEnlace(r, urnDe(Number(r.id)), idioma)),
      hijosTotal: clHijos ? (ficha.conteos[clHijos] ?? hijosOrdenados.length) : 0,
      hermanos: hermanosUnicos.map((r) => aEnlace(r, urnDe(Number(r.id)), idioma)),
      relaciones: relUnicas.map((r) => {
        const urn = r.otro_id != null && Number.isInteger(Number(r.otro_id)) ? urnDe(Number(r.otro_id)) : null;
        const nombre = String(r.otro_nombre);
        return {
          etiqueta: etiquetaRelacionFila(r, idioma),
          nombre: urn ? nombreDeEnlace(nombre, urn, idioma) : nombre,
          urn,
          vigencia: (r.vigencia as string | null) ?? null,
        };
      }),
      datos: datosOk.map((d) => datoEnIdioma(d, idioma)),
      fuentes: creditosUnicos(citables, idioma),
    },
  };
}

/** El dato tal como se pinta; el código solo hace falta para buscar el nombre de su indicador. */
function datoEnIdioma(d: DatoSeo & { codigo: string }, locale: Locale): DatoSeo {
  const { codigo, ...dato } = d;
  return {
    ...dato,
    indicador: etiquetaCatalogo("indicador", codigo, "nombre", d.indicador, locale),
    unidad: etiquetaUnidad(d.unidad, locale),
  };
}

/**
 * La cadena de ancestros, de la raíz al padre. Sube de padre en padre con la cartografía del
 * escalón anterior, con tope de niveles y guarda de ciclos. Un fallo de una consulta no
 * rompe la ficha: se queda con lo que ya subió.
 */
async function cadenaAncestros(
  padreFila: Fila | null,
  padreId: number | null,
  urnDe: (n: number) => string,
  locale: Locale,
): Promise<EnlaceSeo[]> {
  if (!padreFila || padreId === null) return [];
  const esquemas = esquemasIndexables();
  const sube: { id: number; nombre: string }[] = [];
  const vistos = new Set<number>([padreId]);
  let actual = padreId;
  let fuente = (padreFila.fuente_id as string | undefined) ?? null;
  while (sube.length < MAX_ANCESTROS - 1) {
    const p = await padreDe(actual, fuente, esquemas).catch(() => null);
    if (!p || vistos.has(p.padre_id)) break;
    vistos.add(p.padre_id);
    sube.push({ id: p.padre_id, nombre: p.nombre });
    actual = p.padre_id;
    fuente = p.fuente_id;
  }
  const urns = sube.length > 0 ? await urnsPorCodigo(sube.map((x) => x.id)) : new Map<number, string>();
  return [
    ...sube.reverse().map((x) => {
      const urn = urns.get(x.id) ?? `${TIPO_ENTIDAD}:id:${x.id}`;
      return { nombre: nombreDeEnlace(x.nombre, urn, locale), urn, nivel: null };
    }),
    aEnlace(padreFila, urnDe(padreId), locale),
  ];
}

/** Un dato destacado con la serie que lo cita. */
interface ConCifra {
  dato: DatoSeo & { codigo: string };
  citable: SerieCitable;
}

/** La cifra de hoy de cada destacado: su última observación (≤ el tope). Sin número, se descarta. */
async function cifrasDeHoy(id: number, elegidos: readonly DestacadoSujeto[], tope: number): Promise<ConCifra[]> {
  const datos = await Promise.all(elegidos.map((d) => ultimoValor(id, d, tope)));
  return elegidos.flatMap((d, i) => (datos[i] ? [{ dato: datos[i]!, citable: d }] : []));
}

/**
 * La cifra del MAPA de cada destacado (`datoDeEntidad`, la de la vista «Dato»): su año, su valor y la
 * serie que lo sirve, que es la que se cita. Sin cifra (sin dato en «lo último», o bloqueada), se
 * descarta. Una petición a `servirDatos` con los destacados y una consulta para citarlos.
 */
async function cifrasDelMapa(id: number, elegidos: readonly DestacadoSujeto[]): Promise<ConCifra[]> {
  if (elegidos.length === 0) return [];
  const v = await datoDeEntidad(id, { anio: null, medidas: elegidos.map((d) => ({ indicador: d.indicador })) });
  // Si un indicador tiene cifra en dos vistas (el país en el mundo y sus series nacionales), la de la
  // primera vista: la de su posición (cuál manda es una decisión abierta; el SEO va apagado).
  const porIndicador = new Map<string, (typeof v.filas)[number]>();
  for (const f of v.filas) {
    if (f.estado === "ok" && f.valor !== null && !porIndicador.has(f.indicador)) porIndicador.set(f.indicador, f);
  }
  const ids = [...porIndicador.values()].flatMap((f) => (f.serie_id !== null ? [f.serie_id] : []));
  const citables = await citablesDeSeries(ids);
  return elegidos.flatMap((d) => {
    const f = porIndicador.get(d.indicador);
    if (!f || f.valor === null || f.anyo === null || f.periodo === null) return [];
    // La serie que sirve la cifra; sin ella (una reconstrucción), la de la ficha si es de la misma fuente.
    const citable = (f.serie_id !== null ? citables.get(f.serie_id) : undefined) ?? (d.source_id === f.fuente ? d : undefined);
    if (!citable) return [];
    return [{
      dato: {
        codigo: d.indicador,
        indicador: d.indicador_nombre,
        serie: citable.serie_nombre,
        valor: f.valor,
        unidad: citable.unidad,
        periodo: f.periodo,
        anyo: f.anyo,
        fuente: citable.fuente_nombre,
        sourceId: citable.source_id,
      },
      citable,
    }];
  });
}

/** El último valor (≤ el tope) de un destacado (servible por `destacadosSujeto`); sin número, se descarta. */
async function ultimoValor(id: number, d: DestacadoSujeto, tope: number): Promise<(DatoSeo & { codigo: string }) | null> {
  const o = await ultimaObservacion(id, d.serie_id, tope);
  if (!o) return null;
  return {
    codigo: d.indicador,
    indicador: d.indicador_nombre,
    serie: d.serie_nombre,
    valor: o.valor,
    unidad: d.unidad,
    periodo: o.periodo,
    anyo: o.anyo,
    fuente: d.fuente_nombre,
    sourceId: d.source_id,
  };
}
